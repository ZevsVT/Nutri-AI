import type { PrismaClient } from "@prisma/client";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { AppError } from "../../common/errors/app-error.js";
import { successResponse } from "../../common/errors/error-handler.js";
import { createAuthenticate } from "../../common/middleware/auth.js";
import { parseOrThrow } from "../../common/middleware/request-validation.js";
import { API_PREFIX } from "../../config/constants.js";
import { assertSafeOrigin, isSecureCookie } from "../auth/auth.controller.js";
import { clearSessionCookie } from "../auth/auth.cookies.js";
import type { StorageService } from "../storage/storage.service.js";
import {
  clientEvents,
  productEventWindow,
  recordProductEvents,
  type ProductEventName,
} from "./analytics.js";
import type { BillingService } from "./billing.js";
import { consentPurposes, hasConsent } from "./consent.js";
import { entitlements } from "./entitlements.js";
import type { PrivacyService } from "./privacy.js";

const consentInput = z.strictObject({
  purpose: z.enum(consentPurposes),
  granted: z.boolean(),
  version: z.string().min(1).max(64),
});
const deleteInput = z.strictObject({
  password: z.string().min(1).max(128),
  confirm: z.literal(true),
});
const eventInput = z.strictObject({ name: z.enum(clientEvents) });
const photoParams = z.object({ id: z.uuid() });

function accountUser(request: FastifyRequest) {
  if (!request.authUser)
    throw new AppError("AUTHENTICATION_ERROR", "Authentication is required");
  return request.authUser;
}

export async function registerAccountRoutes(
  app: FastifyInstance,
  prisma: PrismaClient,
  privacy: PrivacyService,
  storage: StorageService,
  billing?: BillingService,
) {
  const authenticate = createAuthenticate(app.config, app.authService);
  const privateRoute = { preHandler: authenticate };
  const privateMutation = {
    preHandler: async (request: FastifyRequest) => {
      assertSafeOrigin(request, app.config);
      await authenticate(request);
    },
  };
  const account = `${API_PREFIX}/account`;
  const productEvents: Record<string, ProductEventName[]> = {
    [`POST ${API_PREFIX}/meals`]: ["meal_saved"],
    [`POST ${API_PREFIX}/meal-analysis/:id/confirm`]: [
      "meal_confirmed",
      "meal_saved",
    ],
  };
  app.addHook("onResponse", async (request, reply) => {
    if (!request.authUser || reply.statusCode < 200 || reply.statusCode >= 300)
      return;
    const route = `${request.method} ${request.routeOptions.url}`;
    const imageQueued =
      route === `POST ${API_PREFIX}/meal-analysis` &&
      (request.body as { inputType?: string } | undefined)?.inputType ===
        "IMAGE";
    const names: ProductEventName[] | undefined = imageQueued
      ? ["meal_analysis_started"]
      : productEvents[route];
    if (!names) return;
    await recordProductEvents(prisma, request.authUser.id, names).catch(() =>
      request.log.warn("product_event_write_failed"),
    );
  });
  app.get(`${account}/privacy`, privateRoute, async (request) =>
    successResponse(await privacy.settings(accountUser(request).id)),
  );
  app.put(`${account}/consents`, privateMutation, async (request) => {
    const { purpose, granted, version } = parseOrThrow(
      consentInput,
      request.body,
      "body",
    );
    return successResponse(
      await privacy.updateConsent(
        accountUser(request).id,
        purpose,
        granted,
        version,
      ),
    );
  });
  app.get(`${account}/export`, privateRoute, async (request, reply) => {
    const data = await privacy.export(accountUser(request).id);
    return reply
      .header(
        "content-disposition",
        'attachment; filename="nutriai-account.json"',
      )
      .send(data);
  });
  app.get(`${account}/photos/:id`, privateRoute, async (request, reply) => {
    const { id } = parseOrThrow(photoParams, request.params, "params");
    const photo = await storage.readForUser(id, accountUser(request).id);
    const extension = photo.contentType.split("/")[1];
    return reply
      .header(
        "content-disposition",
        `attachment; filename="${id}.${extension}"`,
      )
      .type(photo.contentType)
      .send(Buffer.from(photo.bytes));
  });
  app.delete(
    account,
    {
      ...privateMutation,
      config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
    },
    async (request, reply) => {
      const { password } = parseOrThrow(deleteInput, request.body, "body");
      await privacy.deleteAccount(accountUser(request).id, password);
      return reply
        .header("set-cookie", clearSessionCookie(isSecureCookie(app.config)))
        .code(204)
        .send();
    },
  );
  app.get(`${account}/entitlements`, privateRoute, async (request) => {
    const user = accountUser(request);
    const [{ plan, ai, subscription }, aiProcessingAllowed] = await Promise.all(
      [
        entitlements(prisma, user.id, app.config),
        hasConsent(prisma, user.id, "AI_PROCESSING"),
      ],
    );
    return successResponse({
      plan,
      ai,
      subscription,
      aiProcessingAllowed,
      billingAvailable: Boolean(billing),
    });
  });
  app.post(`${account}/billing/checkout`, privateMutation, async (request) => {
    const user = accountUser(request);
    if (!billing)
      throw new AppError("EXTERNAL_SERVICE_ERROR", "Billing is unavailable");
    return successResponse(await billing.checkout(user.id, user.email));
  });
  app.post(`${account}/billing/portal`, privateMutation, async (request) => {
    const user = accountUser(request);
    if (!billing)
      throw new AppError("EXTERNAL_SERVICE_ERROR", "Billing is unavailable");
    return successResponse(await billing.portal(user.id));
  });
  app.post(`${account}/events`, privateMutation, async (request, reply) => {
    const user = accountUser(request);
    const { name } = parseOrThrow(eventInput, request.body, "body");
    await recordProductEvents(prisma, user.id, [name]);
    return reply.code(204).send();
  });
  app.get(
    `${API_PREFIX}/admin/product-events`,
    privateRoute,
    async (request) => {
      if (accountUser(request).role !== "ADMIN") {
        throw new AppError(
          "AUTHORIZATION_ERROR",
          "You do not have permission to access this resource",
        );
      }
      const since = new Date(Date.now() - productEventWindow);
      const counts = await prisma.productEvent.groupBy({
        by: ["name"],
        where: { createdAt: { gte: since } },
        orderBy: { name: "asc" },
        _count: { _all: true },
      });
      return successResponse({
        since,
        events: counts.map(({ name, _count }) => ({
          name,
          count: _count._all,
        })),
      });
    },
  );
  if (billing) {
    await app.register(async (stripeRoutes) => {
      stripeRoutes.removeContentTypeParser("application/json");
      stripeRoutes.addContentTypeParser(
        "application/json",
        { parseAs: "buffer" },
        (_request, body, done) => done(null, body),
      );
      stripeRoutes.post<{ Body: Buffer }>(
        `${API_PREFIX}/billing/webhook`,
        {
          config: { rateLimit: false },
        },
        async (request, reply) => {
          const signature = request.headers["stripe-signature"];
          await billing.webhook(
            request.body,
            typeof signature === "string" ? signature : undefined,
          );
          return reply.code(204).send();
        },
      );
    });
  }
}
