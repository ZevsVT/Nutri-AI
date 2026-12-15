ALTER TABLE "UserConsent" DROP CONSTRAINT "UserConsent_userId_fkey";
ALTER TABLE "UserConsent" ADD CONSTRAINT "UserConsent_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "FoodReview" DROP CONSTRAINT "FoodReview_authorId_fkey", ALTER COLUMN "authorId" DROP NOT NULL;
ALTER TABLE "FoodReview" ADD CONSTRAINT "FoodReview_authorId_fkey"
  FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "FoodReviewAudit" DROP CONSTRAINT "FoodReviewAudit_actorId_fkey", ALTER COLUMN "actorId" DROP NOT NULL;
ALTER TABLE "FoodReviewAudit" ADD CONSTRAINT "FoodReviewAudit_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "Subscription" (
  "userId" UUID PRIMARY KEY REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "customerId" TEXT NOT NULL,
  "checkoutSessionId" TEXT,
  "status" TEXT NOT NULL DEFAULT 'none',
  "accessUntil" TIMESTAMPTZ(3),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL
);
CREATE UNIQUE INDEX "Subscription_customerId_key" ON "Subscription"("customerId");

CREATE TABLE "AiDailyUsage" (
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "day" DATE NOT NULL,
  "count" INTEGER NOT NULL,
  PRIMARY KEY ("userId", "day")
);

CREATE TABLE "ProductEvent" (
  "id" UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" VARCHAR(64) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ProductEvent_createdAt_name_idx" ON "ProductEvent"("createdAt", "name");
CREATE INDEX "ProductEvent_userId_idx" ON "ProductEvent"("userId");

CREATE TABLE "DeletedAccountObject" (
  "key" TEXT PRIMARY KEY,
  "ownerId" UUID NOT NULL,
  "retryAfter" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "DeletedAccountObject_retryAfter_idx" ON "DeletedAccountObject"("retryAfter");
