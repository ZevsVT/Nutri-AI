import type { Prisma } from "@prisma/client";
import { AppError } from "../../common/errors/app-error.js";

export const consentPurposes = ["AI_PROCESSING", "ANALYTICS"] as const;
export type ConsentPurpose = (typeof consentPurposes)[number];
export const consentVersion = "2026-12-15";

export async function lockAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  const users = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM "User" WHERE id = ${userId}::uuid AND status = 'ACTIVE' FOR UPDATE
  `;
  return users.length !== 0;
}

export async function requireActiveAccount(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  if (!(await lockAccount(tx, userId))) {
    throw new AppError("AUTHENTICATION_ERROR", "Authentication is required");
  }
}

export async function latestConsent(
  tx: Prisma.TransactionClient,
  userId: string,
  purpose: ConsentPurpose,
) {
  return tx.userConsent.findFirst({
    where: { userId, consentType: purpose },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { status: true, version: true, createdAt: true, grantedAt: true },
  });
}

export async function hasConsent(
  tx: Prisma.TransactionClient,
  userId: string,
  purpose: ConsentPurpose,
) {
  const latest = await latestConsent(tx, userId, purpose);
  return latest?.status === "GRANTED" && latest.version === consentVersion;
}

export async function requireAiConsent(
  tx: Prisma.TransactionClient,
  userId: string,
) {
  if (!(await hasConsent(tx, userId, "AI_PROCESSING"))) {
    throw new AppError(
      "AI_CONSENT_REQUIRED",
      "Enable AI processing in Profile & settings to use this feature.",
    );
  }
}
