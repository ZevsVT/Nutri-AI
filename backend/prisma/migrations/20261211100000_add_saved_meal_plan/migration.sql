CREATE TABLE "MealPlan" (
    "userId" UUID NOT NULL,
    "snapshot" JSONB NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "MealPlan_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "MealPlan_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
