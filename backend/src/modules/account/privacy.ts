import type { Prisma, PrismaClient } from "@prisma/client";
import type { FastifyBaseLogger } from "fastify";
import { AppError } from "../../common/errors/app-error.js";
import type { StorageProvider } from "../../integrations/storage/storage-provider.js";
import { verifyPassword } from "../auth/password.js";
import { productEventWindow } from "./analytics.js";
import type { BillingService } from "./billing.js";
import {
  consentVersion,
  latestConsent,
  requireActiveAccount,
  type ConsentPurpose,
} from "./consent.js";

export class PrivacyService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly storage: StorageProvider,
    private readonly billing?: BillingService,
  ) {}

  async settings(userId: string, tx: Prisma.TransactionClient = this.prisma) {
    const [aiProcessing, analytics, photos] = await Promise.all([
      latestConsent(tx, userId, "AI_PROCESSING"),
      latestConsent(tx, userId, "ANALYTICS"),
      tx.storedObject.findMany({
        where: { ownerId: userId, deletedAt: null },
        select: { id: true, fileName: true, createdAt: true },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    return {
      version: consentVersion,
      consents: { AI_PROCESSING: aiProcessing, ANALYTICS: analytics },
      photos,
    };
  }

  async updateConsent(
    userId: string,
    purpose: ConsentPurpose,
    granted: boolean,
    version: string,
  ) {
    if (version !== consentVersion) {
      throw new AppError(
        "CONFLICT",
        "The consent notice changed. Reload your privacy settings.",
      );
    }
    return this.prisma.$transaction(async (tx) => {
      await requireActiveAccount(tx, userId);
      const previous = await latestConsent(tx, userId, purpose);
      const newGrant =
        granted &&
        (previous?.status !== "GRANTED" || previous.version !== version);
      const revokedGrant =
        !granted && previous?.status === "GRANTED" ? previous : null;
      if (newGrant || revokedGrant) {
        const now = new Date(
          Math.max(Date.now(), (previous?.createdAt.getTime() ?? 0) + 1),
        );
        await tx.userConsent.create({
          data: {
            userId,
            consentType: purpose,
            version: revokedGrant?.version ?? version,
            status: granted ? "GRANTED" : "REVOKED",
            createdAt: now,
            grantedAt: revokedGrant?.grantedAt ?? now,
            revokedAt: granted ? null : now,
          },
        });
      }
      if (purpose === "ANALYTICS" && !granted) {
        await tx.productEvent.deleteMany({ where: { userId } });
      }
      return this.settings(userId, tx);
    });
  }

  async export(userId: string) {
    return this.prisma.$transaction(
      async (tx) => {
        const account = await tx.user.findFirst({
          where: { id: userId, status: "ACTIVE" },
          select: {
            id: true,
            email: true,
            name: true,
            avatarUrl: true,
            role: true,
            createdAt: true,
            updatedAt: true,
            lastLoginAt: true,
            preference: true,
            mealPlan: true,
            consents: true,
            aiUsage: true,
            waterLogs: true,
            plantFoodLogs: true,
            insights: true,
            productEvents: { select: { name: true, createdAt: true } },
            subscription: {
              select: { status: true, accessUntil: true, updatedAt: true },
            },
            storageObjects: {
              where: { deletedAt: null },
              select: {
                id: true,
                fileName: true,
                contentType: true,
                sizeBytes: true,
                createdAt: true,
                expiresAt: true,
              },
            },
            meals: {
              include: {
                items: { include: { nutritionSnapshot: true } },
                nutrition: true,
              },
            },
            aiAnalyses: { include: { predictions: true, corrections: true } },
          },
        });
        if (!account)
          throw new AppError(
            "AUTHENTICATION_ERROR",
            "Authentication is required",
          );
        return { version: 1, exportedAt: new Date(), account };
      },
      { isolationLevel: "RepeatableRead", timeout: 20_000 },
    );
  }

  async deleteAccount(userId: string, password: string) {
    await this.prisma.$transaction(
      async (tx) => {
        await requireActiveAccount(tx, userId);
        const account = await tx.user.findUniqueOrThrow({
          where: { id: userId },
          select: {
            passwordHash: true,
            subscription: { select: { customerId: true } },
            storageObjects: {
              select: { objectKey: true },
              where: { deletedAt: null },
            },
          },
        });
        if (
          !account.passwordHash ||
          !(await verifyPassword(password, account.passwordHash))
        ) {
          throw new AppError(
            "INVALID_CREDENTIALS",
            "The current password is incorrect.",
          );
        }
        await tx.deletedAccountObject.createMany({
          data: account.storageObjects.map(({ objectKey }) => ({
            key: objectKey,
            ownerId: userId,
          })),
        });
        const drafts = await tx.foodReview.updateManyAndReturn({
          where: { authorId: userId, state: "DRAFT" },
          data: { state: "WITHDRAWN", decidedAt: new Date() },
          select: { id: true, revision: true },
        });
        if (drafts.length) {
          await tx.foodReviewReservation.deleteMany({
            where: { reviewId: { in: drafts.map(({ id }) => id) } },
          });
          await tx.foodReviewAudit.createMany({
            data: drafts.map(({ id, revision }) => ({
              reviewId: id,
              revision,
              action: "WITHDRAWN",
              reason: "Author account deleted",
            })),
          });
        }
        if (account.subscription) {
          if (!this.billing)
            throw new AppError(
              "EXTERNAL_SERVICE_ERROR",
              "Billing is temporarily unavailable",
            );
          await this.billing.removeCustomer(account.subscription.customerId);
        }
        await tx.user.delete({ where: { id: userId } });
      },
      { timeout: 30_000 },
    );
  }

  async cleanup(logger: FastifyBaseLogger) {
    const pending = await this.prisma.deletedAccountObject.findMany({
      where: { retryAfter: { lte: new Date() } },
      orderBy: { retryAfter: "asc" },
      take: 100,
    });
    for (const object of pending) {
      try {
        await this.storage.delete(object);
        await this.prisma.deletedAccountObject.deleteMany({
          where: { key: object.key },
        });
      } catch {
        await this.prisma.deletedAccountObject.updateMany({
          where: { key: object.key },
          data: { retryAfter: new Date(Date.now() + 5 * 60_000) },
        });
        logger.warn("deleted_account_object_cleanup_failed");
      }
    }
    const cutoff = new Date(Date.now() - productEventWindow);
    await this.prisma.productEvent.deleteMany({
      where: { createdAt: { lt: cutoff } },
    });
    await this.prisma.aiDailyUsage.deleteMany({
      where: { day: { lt: cutoff } },
    });
  }
}
