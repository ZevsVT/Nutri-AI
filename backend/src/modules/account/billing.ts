import type { Prisma, PrismaClient, Subscription } from "@prisma/client";
import Stripe from "stripe";
import { AppError } from "../../common/errors/app-error.js";
import type { AppConfig } from "../../config/env.js";
import { lockAccount, requireActiveAccount } from "./consent.js";
import { writeProductEvent } from "./analytics.js";

const handledEvents = new Set([
  "checkout.session.completed",
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

export class BillingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly settings: NonNullable<AppConfig["billing"]>,
    private readonly stripe = new Stripe(settings.secretKey, {
      timeout: 5_000,
      maxNetworkRetries: 1,
    }),
  ) {}

  async checkout(userId: string, email: string) {
    await this.prisma.$transaction(
      async (tx) => {
        await requireActiveAccount(tx, userId);
        const account = await tx.subscription.findUnique({ where: { userId } });
        if (!account) {
          const customer = await this.stripe.customers.create(
            { email },
            { idempotencyKey: `nutri-customer-${userId}` },
          );
          await tx.subscription.create({
            data: { userId, customerId: customer.id },
          });
        }
      },
      { timeout: 20_000 },
    );
    return this.prisma.$transaction(
      async (tx) => {
        await requireActiveAccount(tx, userId);
        const account = await tx.subscription.findUniqueOrThrow({
          where: { userId },
        });
        const subscriptions = await this.stripe.subscriptions.list({
          customer: account.customerId,
          status: "all",
        });
        if (
          subscriptions.data.some(
            ({ status }) =>
              status !== "canceled" && status !== "incomplete_expired",
          )
        ) {
          throw new AppError(
            "CONFLICT",
            "Manage your existing subscription in the billing portal.",
          );
        }
        // A provider session may outlive a transaction that timed out locally.
        const open = await this.stripe.checkout.sessions.list({
          customer: account.customerId,
          status: "open",
        });
        const reusable = open.data.filter(
          (session) => session.mode === "subscription" && session.url,
        );
        const existing =
          reusable.find(
            (session) => session.id === account.checkoutSessionId,
          ) ?? reusable[0];
        const successUrl = new URL(this.settings.returnUrl);
        successUrl.searchParams.set("billing", "checkout");
        const session =
          existing ??
          (await this.stripe.checkout.sessions.create({
            customer: account.customerId,
            mode: "subscription",
            line_items: [{ price: this.settings.priceId, quantity: 1 }],
            success_url: successUrl.href,
            cancel_url: this.settings.returnUrl,
          }));
        if (!session.url)
          throw new AppError(
            "EXTERNAL_SERVICE_ERROR",
            "Checkout is temporarily unavailable",
          );
        await tx.subscription.update({
          where: { userId },
          data: { checkoutSessionId: session.id },
        });
        return { url: session.url };
      },
      { timeout: 30_000 },
    );
  }

  portal(userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        await requireActiveAccount(tx, userId);
        const account = await tx.subscription.findUnique({ where: { userId } });
        if (!account)
          throw new AppError("NOT_FOUND", "No billing account exists yet");
        const session = await this.stripe.billingPortal.sessions.create({
          customer: account.customerId,
          return_url: this.settings.returnUrl,
        });
        return { url: session.url };
      },
      { timeout: 20_000 },
    );
  }

  async webhook(body: Buffer, signature: string | undefined) {
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(
        body,
        signature ?? "",
        this.settings.webhookSecret,
      );
    } catch {
      throw new AppError(
        "VALIDATION_ERROR",
        "Invalid billing webhook signature",
      );
    }
    if (!handledEvents.has(event.type)) return;
    const object = event.data.object as
      Stripe.Subscription | Stripe.Checkout.Session;
    const customerId =
      typeof object.customer === "string"
        ? object.customer
        : object.customer?.id;
    if (!customerId) return;
    const account = await this.prisma.subscription.findUnique({
      where: { customerId },
    });
    if (!account) return;
    await this.prisma.$transaction(
      async (tx) => {
        if (!(await lockAccount(tx, account.userId))) return;
        const current = await tx.subscription.findUnique({
          where: { customerId },
        });
        if (current) await this.sync(tx, current);
      },
      { timeout: 25_000 },
    );
  }

  async removeCustomer(customerId: string) {
    if ((await this.stripe.customers.retrieve(customerId)).deleted) return;
    const sessions = this.stripe.checkout.sessions.list({
      customer: customerId,
      status: "open",
    });
    for await (const session of sessions) {
      try {
        await this.stripe.checkout.sessions.expire(session.id);
      } catch (error) {
        const latest = await this.stripe.checkout.sessions.retrieve(session.id);
        if (latest.status === "open") throw error;
      }
    }
    try {
      await this.stripe.customers.del(customerId);
    } catch (error) {
      if (
        !(error instanceof Stripe.errors.StripeInvalidRequestError) ||
        error.code !== "resource_missing"
      )
        throw error;
    }
  }

  private async sync(tx: Prisma.TransactionClient, current: Subscription) {
    const list = await this.stripe.subscriptions.list({
      customer: current.customerId,
      status: "all",
      limit: 100,
    });
    const candidates = list.data.flatMap((subscription) => {
      const item = subscription.items.data.find(
        ({ price }) => price.id === this.settings.priceId,
      );
      return item
        ? [{ status: subscription.status, until: item.current_period_end }]
        : [];
    });
    const active = candidates
      .filter(({ status }) => status === "active" || status === "trialing")
      .sort((a, b) => b.until - a.until)[0];
    const status = active?.status ?? candidates[0]?.status ?? "none";
    await tx.subscription.update({
      where: { userId: current.userId },
      data: {
        status,
        accessUntil: active ? new Date(active.until * 1000) : null,
      },
    });
    if (status !== current.status) {
      if (status === "trialing")
        await writeProductEvent(tx, current.userId, "trial_started");
      if (status === "active")
        await writeProductEvent(tx, current.userId, "subscription_started");
      if (status === "canceled")
        await writeProductEvent(tx, current.userId, "subscription_cancelled");
    }
  }
}
