import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/app-error.js";
import type { AppConfig } from "../../config/env.js";
import { requireActiveAccount, requireAiConsent } from "./consent.js";

type Quotas = Pick<AppConfig, "freeAiDailyLimit" | "premiumAiDailyLimit">;

export async function entitlements(
  tx: Prisma.TransactionClient,
  userId: string,
  quotas: Quotas,
  now = new Date(),
) {
  const day = new Date(now.toISOString().slice(0, 10));
  const resetsAt = new Date(day.getTime() + 86_400_000);
  const [subscription, usage] = await Promise.all([
    tx.subscription.findUnique({ where: { userId } }),
    tx.aiDailyUsage.findUnique({ where: { userId_day: { userId, day } } }),
  ]);
  const premium = Boolean(
    subscription?.accessUntil &&
    subscription.accessUntil > now &&
    (subscription.status === "active" || subscription.status === "trialing"),
  );
  const limit = premium ? quotas.premiumAiDailyLimit : quotas.freeAiDailyLimit;
  const used = usage?.count ?? 0;
  return {
    day,
    plan: premium ? ("premium" as const) : ("free" as const),
    ai: { limit, used, remaining: Math.max(0, limit - used), resetsAt },
    subscription: subscription && {
      status: subscription.status,
      accessUntil: subscription.accessUntil,
    },
  };
}

export async function reserveAiRequest(
  tx: Prisma.TransactionClient,
  userId: string,
  quotas: Quotas,
) {
  await requireActiveAccount(tx, userId);
  await requireAiConsent(tx, userId);
  const { ai, day } = await entitlements(tx, userId, quotas);
  if (!ai.remaining) {
    throw new AppError(
      "AI_QUOTA_EXCEEDED",
      "You reached your daily AI limit.",
      {
        details: { resetsAt: ai.resetsAt },
      },
    );
  }
  await tx.aiDailyUsage.upsert({
    where: { userId_day: { userId, day } },
    create: { userId, day, count: 1 },
    update: { count: { increment: 1 } },
  });
}
