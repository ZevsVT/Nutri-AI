import type { Prisma, PrismaClient } from "@prisma/client";
import { hasConsent, lockAccount } from "./consent.js";

export const clientEvents = [
  "diary_opened",
  "insight_opened",
  "meal_review_opened",
  "meal_review_discarded",
  "premium_viewed",
  "food_selected",
  "food_search_started",
  "meal_corrected",
] as const;

export type ProductEventName =
  | (typeof clientEvents)[number]
  | "meal_analysis_started"
  | "meal_analysis_completed"
  | "meal_analysis_failed"
  | "meal_analysis_low_confidence"
  | "meal_analysis_unmatched"
  | "meal_confirmed"
  | "meal_saved"
  | "trial_started"
  | "subscription_started"
  | "subscription_cancelled";

export async function writeProductEvent(
  tx: Prisma.TransactionClient,
  userId: string,
  name: ProductEventName,
) {
  if (await hasConsent(tx, userId, "ANALYTICS")) {
    await tx.productEvent.create({ data: { userId, name } });
  }
}

export async function recordProductEvents(
  prisma: PrismaClient,
  userId: string,
  names: ProductEventName[],
) {
  await prisma.$transaction(async (tx) => {
    if (!(await lockAccount(tx, userId))) return;
    for (const name of names) await writeProductEvent(tx, userId, name);
  });
}

export const productEventWindow = 90 * 24 * 60 * 60_000;
