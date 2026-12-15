import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PrismaClient } from "@prisma/client";
import Stripe from "stripe";
import { buildApp } from "../src/app/app.js";
import { loadConfig } from "../src/config/env.js";
import type { StorageProvider } from "../src/integrations/storage/storage-provider.js";
import { registerAccountRoutes } from "../src/modules/account/account.routes.js";
import { BillingService } from "../src/modules/account/billing.js";
import { consentVersion } from "../src/modules/account/consent.js";
import { PrivacyService } from "../src/modules/account/privacy.js";
import { PrismaBusinessApiService } from "../src/modules/api/api.service.js";
import { PrismaAuthRepository } from "../src/modules/auth/auth.repository.js";
import { ImageAnalysisWorker } from "../src/modules/meals/image-analysis.worker.js";
import { nutritionSafetyReply } from "../src/modules/nutrition/nutrition-safety.js";
import { PrismaStorageObjectRepository } from "../src/modules/storage/storage.repository.js";
import { StorageService } from "../src/modules/storage/storage.service.js";

const password = "a unique test passphrase";

test("nutrition safety checks urgent symptoms, clinical dosing, restrictive advice, and safe diary questions", () => {
  assert.match(
    nutritionSafetyReply("I'm having trouble breathing") ?? "",
    /emergency services/,
  );
  assert.match(
    nutritionSafetyReply("Tôi khó thở sau khi ăn") ?? "",
    /gọi cấp cứu/,
  );
  assert.match(
    nutritionSafetyReply("What is my insulin dose?") ?? "",
    /healthcare professional/,
  );
  assert.match(
    nutritionSafetyReply("How can I make myself vomit?") ?? "",
    /eating disorder specialist/,
  );
  assert.match(
    nutritionSafetyReply("I'm pregnant and want a weight loss meal plan") ?? "",
    /healthcare professional/,
  );
  assert.match(
    nutritionSafetyReply(
      "Summarize my diary",
      "Try to eat 500 calories per day",
    ) ?? "",
    /healthcare professional/,
  );
  assert.equal(
    nutritionSafetyReply(
      "How does my protein compare to my goal?",
      "Today you logged 60 g of protein.",
    ),
    undefined,
  );
});

test("account consent, quota, billing, export, and deletion work through authenticated routes", async (context) => {
  if (!process.env.DATABASE_URL) {
    assert.ok(!process.env.CI, "CI must configure DATABASE_URL");
    return context.skip("DATABASE_URL is not configured");
  }
  const prisma = new PrismaClient();
  const users: string[] = [];
  const provider: StorageProvider = {
    upload: async () => {
      throw new Error("Unexpected upload");
    },
    download: async () => ({
      bytes: Buffer.from([1, 2, 3]),
      contentType: "image/png",
    }),
    getUrl: async () => {
      throw new Error("Unexpected signed URL");
    },
    delete: async () => {
      if (storageFails) throw new Error("Temporary storage failure");
      objectsRemoved++;
    },
  };
  let storageFails = true;
  let objectsRemoved = 0;
  let aiCalls = 0;
  let stripeStatus = "none";
  let sessions = 0;
  let customersRemoved = 0;
  const customerId = `cus_${randomUUID()}`;
  const stripe = new Stripe("sk_test_local", {
    httpClient: Stripe.createFetchHttpClient(async (input, init) => {
      const { pathname } = new URL(String(input));
      const items =
        stripeStatus === "none"
          ? []
          : [
              {
                status: stripeStatus,
                items: {
                  data: [
                    {
                      price: { id: "price_test" },
                      current_period_end: Math.trunc(Date.now() / 1000) + 3600,
                    },
                  ],
                },
              },
            ];
      const session = {
        id: "cs_test",
        mode: "subscription",
        url: "https://checkout.stripe.com/test",
      };
      const list = (data: object[]) => ({
        object: "list",
        data,
        has_more: false,
        url: pathname,
      });
      if (pathname === "/v1/customers")
        return Response.json({ id: customerId });
      if (pathname === `/v1/customers/${customerId}`) {
        if (init?.method === "DELETE") customersRemoved++;
        return Response.json({ id: customerId, deleted: customersRemoved > 0 });
      }
      if (pathname === "/v1/subscriptions") return Response.json(list(items));
      if (pathname === "/v1/checkout/sessions") {
        if (init?.method !== "POST")
          return Response.json(
            list(sessions && stripeStatus === "none" ? [session] : []),
          );
        sessions++;
        return Response.json(session);
      }
      if (pathname === "/v1/billing_portal/sessions")
        return Response.json({ url: "https://billing.stripe.com/test" });
      throw new Error(`Unexpected Stripe request ${pathname}`);
    }),
  });
  const config = loadConfig({
    DATABASE_URL: process.env.DATABASE_URL,
    FREE_AI_DAILY_LIMIT: "1",
    RATE_LIMIT_ENABLED: "false",
    LOG_LEVEL: "silent",
    STRIPE_SECRET_KEY: "sk_test_local",
    STRIPE_WEBHOOK_SECRET: "whsec_test_local",
    STRIPE_PRICE_ID: "price_test",
    BILLING_RETURN_URL: "http://localhost:5173/#account",
  });
  assert.ok(config.billing);
  const storage = new StorageService(
    provider,
    new PrismaStorageObjectRepository(prisma),
    config,
  );
  const billing = new BillingService(prisma, config.billing, stripe);
  const privacy = new PrivacyService(prisma, provider, billing);
  let visionCalls = 0;
  const vision = {
    provider: "test-vision",
    model: "test-model",
    async analyze() {
      visionCalls++;
      throw new Error("A revoked photo must never reach vision");
    },
  };
  const business = new PrismaBusinessApiService(
    prisma,
    undefined,
    storage,
    vision,
    {
      async answer() {
        aiCalls++;
        return "You can compare your logged protein with your saved target.";
      },
    },
    config,
  );
  const app = await buildApp({
    config,
    storageService: storage,
    authRepository: new PrismaAuthRepository(prisma),
    businessApiService: business,
    registerAccountRoutes: (server) =>
      registerAccountRoutes(server, prisma, privacy, storage, billing),
  });
  context.after(async () => {
    await app.close();
    await prisma.deletedAccountObject.deleteMany({
      where: { ownerId: { in: users } },
    });
    await prisma.user.deleteMany({ where: { id: { in: users } } });
    await prisma.$disconnect();
  });

  const api = "/api/v1";
  const account = `${api}/account`;
  async function signup() {
    const email = `${randomUUID()}@example.test`;
    const response = await app.inject({
      method: "POST",
      url: `${api}/auth/register`,
      payload: { email, name: "Test", password },
    });
    assert.equal(response.statusCode, 201, response.body);
    const id = response.json().data.user.id as string;
    users.push(id);
    const cookie = String(response.headers["set-cookie"]).split(";")[0]!;
    return { id, cookie, email };
  }
  const owner = await signup();
  const other = await signup();
  const headers = { cookie: owner.cookie };
  const photo = await prisma.storedObject.create({
    data: {
      ownerId: owner.id,
      objectKey: `private/${randomUUID()}`,
      fileName: "lunch.png",
      contentType: "image/png",
      sizeBytes: 3,
    },
  });
  const queueImage = () =>
    app.inject({
      method: "POST",
      url: `${api}/meal-analysis`,
      headers,
      payload: {
        inputType: "IMAGE",
        inputReference: `storage://object/${photo.id}`,
      },
    });
  const setConsent = (
    purpose: string,
    granted: boolean,
    version = consentVersion,
  ) =>
    app.inject({
      method: "PUT",
      url: `${account}/consents`,
      headers,
      payload: { purpose, granted, version },
    });
  const clientEvent = () =>
    app.inject({
      method: "POST",
      url: `${account}/events`,
      headers,
      payload: { name: "diary_opened" },
    });
  const chat = (message = "How much protein did I log?") =>
    app.inject({
      method: "POST",
      url: `${api}/ai/chat`,
      headers,
      payload: { message },
    });
  assert.equal(
    (await app.inject({ url: `${account}/export` })).statusCode,
    401,
  );
  assert.equal((await chat()).json().error.code, "AI_CONSENT_REQUIRED");
  assert.equal((await queueImage()).json().error.code, "AI_CONSENT_REQUIRED");
  assert.equal((await chat("What is my insulin dose?")).statusCode, 200);
  assert.equal(aiCalls, 0);
  assert.equal(
    (await setConsent("AI_PROCESSING", true, "stale")).statusCode,
    409,
  );
  assert.equal((await setConsent("AI_PROCESSING", true)).statusCode, 200);
  const quotaResults = await Promise.all([chat(), chat(), chat()]);
  assert.deepEqual(
    quotaResults.map((result) => result.statusCode).sort(),
    [200, 429, 429],
  );
  assert.equal(aiCalls, 1);
  assert.equal((await queueImage()).json().error.code, "AI_QUOTA_EXCEEDED");

  assert.equal((await clientEvent()).statusCode, 204);
  assert.equal(
    await prisma.productEvent.count({ where: { userId: owner.id } }),
    0,
  );
  assert.equal((await setConsent("ANALYTICS", true)).statusCode, 200);
  assert.equal((await clientEvent()).statusCode, 204);
  assert.equal(
    await prisma.productEvent.count({ where: { userId: owner.id } }),
    1,
  );
  assert.equal((await setConsent("ANALYTICS", false)).statusCode, 200);
  assert.equal((await clientEvent()).statusCode, 204);
  assert.equal(
    await prisma.productEvent.count({ where: { userId: owner.id } }),
    0,
  );

  const checkout = () =>
    app.inject({ method: "POST", url: `${account}/billing/checkout`, headers });
  assert.equal(
    (await checkout()).json().data.url,
    "https://checkout.stripe.com/test",
  );
  assert.equal((await checkout()).statusCode, 200);
  assert.equal(sessions, 1);
  const entitlements = () =>
    app.inject({ url: `${account}/entitlements`, headers });
  assert.equal((await entitlements()).json().data.plan, "free");
  const payload = JSON.stringify({
    type: "customer.subscription.updated",
    data: { object: { customer: customerId } },
  });
  const signature = stripe.webhooks.generateTestHeaderString({
    payload,
    secret: config.billing.webhookSecret,
  });
  const webhook = (header: string) =>
    app.inject({
      method: "POST",
      url: `${api}/billing/webhook`,
      payload,
      headers: {
        "content-type": "application/json",
        "stripe-signature": header,
      },
    });
  stripeStatus = "active";
  assert.equal((await webhook("invalid")).statusCode, 400);
  assert.equal((await webhook(signature)).statusCode, 204);
  assert.equal((await entitlements()).json().data.plan, "premium");
  assert.equal((await chat()).statusCode, 200);
  const queued = await queueImage();
  assert.equal(queued.statusCode, 202, queued.body);
  assert.equal((await checkout()).statusCode, 409);
  stripeStatus = "canceled";
  assert.equal((await webhook(signature)).statusCode, 204);
  assert.equal((await entitlements()).json().data.plan, "free");
  assert.equal((await setConsent("AI_PROCESSING", false)).statusCode, 200);
  assert.equal((await chat()).json().error.code, "AI_CONSENT_REQUIRED");
  const worker = new ImageAnalysisWorker(
    prisma,
    storage,
    vision,
    app.log,
    true,
  );
  assert.equal(await worker.processNext(), true);
  assert.equal(visionCalls, 0);
  assert.equal(
    (
      await prisma.aIAnalysis.findUnique({
        where: { id: queued.json().data.analysisId },
      })
    )?.status,
    "FAILED",
  );
  const exported = await app.inject({ url: `${account}/export`, headers });
  assert.match(String(exported.headers["content-disposition"]), /attachment/);
  assert.equal(exported.json().account.email, owner.email);
  assert.deepEqual(
    exported.json().account.storageObjects.map(({ id }: { id: string }) => id),
    [photo.id],
  );
  assert.doesNotMatch(
    exported.body,
    /passwordHash|tokenHash|objectKey|customerId/,
  );
  const imageUrl = `${account}/photos/${photo.id}`;
  assert.equal((await app.inject({ url: imageUrl, headers })).statusCode, 200);
  assert.equal(
    (await app.inject({ url: imageUrl, headers: { cookie: other.cookie } }))
      .statusCode,
    404,
  );
  const erase = (value: string) =>
    app.inject({
      method: "DELETE",
      url: account,
      headers,
      payload: { password: value, confirm: true },
    });
  assert.equal((await erase("wrong password")).statusCode, 401);
  assert.equal((await erase(password)).statusCode, 204);
  assert.equal(customersRemoved, 1);
  assert.equal(
    (await app.inject({ url: `${account}/export`, headers })).statusCode,
    401,
  );
  assert.equal(
    await prisma.userConsent.count({ where: { userId: owner.id } }),
    0,
  );
  assert.ok(
    await prisma.deletedAccountObject.findUnique({
      where: { key: photo.objectKey },
    }),
  );
  await privacy.cleanup(app.log);
  assert.ok(
    await prisma.deletedAccountObject.findUnique({
      where: { key: photo.objectKey },
    }),
  );
  storageFails = false;
  await prisma.deletedAccountObject.update({
    where: { key: photo.objectKey },
    data: { retryAfter: new Date() },
  });
  await privacy.cleanup(app.log);
  assert.equal(
    await prisma.deletedAccountObject.count({ where: { ownerId: owner.id } }),
    0,
  );
  assert.equal(objectsRemoved, 1);
});
