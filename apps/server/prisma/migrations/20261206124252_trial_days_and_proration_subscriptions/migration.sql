-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_SubscriptionPlan" (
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
    "trialDays" INTEGER NOT NULL DEFAULT 0,
    "trialCondition" TEXT NOT NULL DEFAULT 'NONE',
    "trialStartDate" DATETIME,
    "trialEndDate" DATETIME,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "externalPayPalPlanId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_SubscriptionPlan" ("createdAt", "description", "discountPercent", "durationDays", "externalPayPalPlanId", "freeDays", "freeDaysCondition", "freeDaysEndDate", "freeDaysStartDate", "id", "isActive", "name", "price", "updatedAt") SELECT "createdAt", "description", "discountPercent", "durationDays", "externalPayPalPlanId", "freeDays", "freeDaysCondition", "freeDaysEndDate", "freeDaysStartDate", "id", "isActive", "name", "price", "updatedAt" FROM "SubscriptionPlan";
DROP TABLE "SubscriptionPlan";
ALTER TABLE "new_SubscriptionPlan" RENAME TO "SubscriptionPlan";
CREATE UNIQUE INDEX "SubscriptionPlan_name_key" ON "SubscriptionPlan"("name");
CREATE INDEX "SubscriptionPlan_isActive_price_idx" ON "SubscriptionPlan"("isActive", "price");
CREATE TABLE "new_UserSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "paymentMethodId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "paymentReference" TEXT,
    "rejectionReason" TEXT,
    "externalTransactionId" TEXT,
    "externalSubscriptionId" TEXT,
    "gatewayMetadataJson" TEXT,
    "amountPaid" REAL NOT NULL,
    "bonusDaysGranted" INTEGER NOT NULL DEFAULT 0,
    "isTrial" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" DATETIME,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "UserSubscription_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "PaymentMethod" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_UserSubscription" ("amountPaid", "bonusDaysGranted", "createdAt", "expiresAt", "externalSubscriptionId", "externalTransactionId", "gatewayMetadataJson", "id", "paymentMethodId", "paymentReference", "planId", "rejectionReason", "startsAt", "status", "updatedAt", "userId") SELECT "amountPaid", "bonusDaysGranted", "createdAt", "expiresAt", "externalSubscriptionId", "externalTransactionId", "gatewayMetadataJson", "id", "paymentMethodId", "paymentReference", "planId", "rejectionReason", "startsAt", "status", "updatedAt", "userId" FROM "UserSubscription";
DROP TABLE "UserSubscription";
ALTER TABLE "new_UserSubscription" RENAME TO "UserSubscription";
CREATE INDEX "UserSubscription_userId_status_idx" ON "UserSubscription"("userId", "status");
CREATE INDEX "UserSubscription_status_createdAt_idx" ON "UserSubscription"("status", "createdAt");
CREATE INDEX "UserSubscription_externalTransactionId_idx" ON "UserSubscription"("externalTransactionId");
CREATE INDEX "UserSubscription_externalSubscriptionId_idx" ON "UserSubscription"("externalSubscriptionId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
