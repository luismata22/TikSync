-- CreateTable
CREATE TABLE "SubscriptionPlan" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "price" REAL NOT NULL,
    "discountPercent" INTEGER NOT NULL DEFAULT 0,
    "durationDays" INTEGER NOT NULL DEFAULT 30,
    "freeDays" INTEGER NOT NULL DEFAULT 0,
    "freeDaysCondition" TEXT NOT NULL DEFAULT 'NONE',
    "freeDaysStartDate" DATETIME,
    "freeDaysEndDate" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "externalPayPalPlanId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "PaymentMethod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "providerType" TEXT NOT NULL DEFAULT 'MANUAL',
    "details" TEXT NOT NULL,
    "iconType" TEXT NOT NULL DEFAULT 'wallet',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "UserSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "paymentMethodId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paymentReference" TEXT,
    "externalTransactionId" TEXT,
    "externalSubscriptionId" TEXT,
    "gatewayMetadataJson" TEXT,
    "amountPaid" REAL NOT NULL,
    "bonusDaysGranted" INTEGER NOT NULL DEFAULT 0,
    "startsAt" DATETIME,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "UserSubscription_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "PaymentMethod" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "_SubscriptionPlanGames" (
    "A" TEXT NOT NULL,
    "B" TEXT NOT NULL,
    CONSTRAINT "_SubscriptionPlanGames_A_fkey" FOREIGN KEY ("A") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "_SubscriptionPlanGames_B_fkey" FOREIGN KEY ("B") REFERENCES "SubscriptionPlan" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Game" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "imageUrl" TEXT,
    "isBeta" BOOLEAN NOT NULL DEFAULT false,
    "robloxUniverseId" TEXT,
    "robloxPlaceId" TEXT,
    "apiKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deliveryMode" TEXT NOT NULL DEFAULT 'POLLING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_Game" ("apiKey", "createdAt", "deliveryMode", "description", "id", "isActive", "name", "robloxPlaceId", "robloxUniverseId", "slug", "thumbnailUrl", "updatedAt") SELECT "apiKey", "createdAt", "deliveryMode", "description", "id", "isActive", "name", "robloxPlaceId", "robloxUniverseId", "slug", "thumbnailUrl", "updatedAt" FROM "Game";
DROP TABLE "Game";
ALTER TABLE "new_Game" RENAME TO "Game";
CREATE UNIQUE INDEX "Game_slug_key" ON "Game"("slug");
CREATE UNIQUE INDEX "Game_apiKey_key" ON "Game"("apiKey");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "SubscriptionPlan_name_key" ON "SubscriptionPlan"("name");

-- CreateIndex
CREATE INDEX "SubscriptionPlan_isActive_price_idx" ON "SubscriptionPlan"("isActive", "price");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentMethod_name_key" ON "PaymentMethod"("name");

-- CreateIndex
CREATE INDEX "PaymentMethod_isActive_providerType_idx" ON "PaymentMethod"("isActive", "providerType");

-- CreateIndex
CREATE INDEX "UserSubscription_userId_status_idx" ON "UserSubscription"("userId", "status");

-- CreateIndex
CREATE INDEX "UserSubscription_status_createdAt_idx" ON "UserSubscription"("status", "createdAt");

-- CreateIndex
CREATE INDEX "UserSubscription_externalTransactionId_idx" ON "UserSubscription"("externalTransactionId");

-- CreateIndex
CREATE INDEX "UserSubscription_externalSubscriptionId_idx" ON "UserSubscription"("externalSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "_SubscriptionPlanGames_AB_unique" ON "_SubscriptionPlanGames"("A", "B");

-- CreateIndex
CREATE INDEX "_SubscriptionPlanGames_B_index" ON "_SubscriptionPlanGames"("B");
