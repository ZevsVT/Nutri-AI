ALTER TABLE "WaterLog" ADD COLUMN "clientEntryId" UUID;

CREATE UNIQUE INDEX "WaterLog_userId_clientEntryId_key" ON "WaterLog"("userId", "clientEntryId");

CREATE TABLE "PlantFoodLog" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "day" DATE NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "foodKey" TEXT NOT NULL,
    CONSTRAINT "PlantFoodLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PlantFoodLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PlantFoodLog_userId_day_foodKey_key" ON "PlantFoodLog"("userId", "day", "foodKey");
