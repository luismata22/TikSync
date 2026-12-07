-- CreateTable
CREATE TABLE "EmailTemplate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "subject" TEXT NOT NULL,
    "bodyHtml" TEXT NOT NULL,
    "defaultSubject" TEXT NOT NULL,
    "defaultBodyHtml" TEXT NOT NULL,
    "availableVariables" TEXT NOT NULL DEFAULT '[]',
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_PlatformSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "termsAndConditions" TEXT NOT NULL,
    "termsUpdatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "socialLinksJson" TEXT NOT NULL DEFAULT '[]',
    "smtpHost" TEXT,
    "smtpPort" INTEGER,
    "smtpSecure" BOOLEAN NOT NULL DEFAULT false,
    "smtpUser" TEXT,
    "smtpPass" TEXT,
    "smtpFrom" TEXT,
    "adminNotificationEmail" TEXT,
    "trialWarningDaysBefore" INTEGER NOT NULL DEFAULT 2,
    "googleClientId" TEXT,
    "googleClientSecret" TEXT,
    "discordClientId" TEXT,
    "discordClientSecret" TEXT,
    "paypalClientId" TEXT,
    "paypalClientSecret" TEXT,
    "paypalMode" TEXT NOT NULL DEFAULT 'SANDBOX',
    "binancePayApiKey" TEXT,
    "binancePaySecretKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_PlatformSetting" ("adminNotificationEmail", "binancePayApiKey", "binancePaySecretKey", "createdAt", "discordClientId", "discordClientSecret", "googleClientId", "googleClientSecret", "id", "paypalClientId", "paypalClientSecret", "paypalMode", "smtpFrom", "smtpHost", "smtpPass", "smtpPort", "smtpSecure", "smtpUser", "socialLinksJson", "termsAndConditions", "termsUpdatedAt", "updatedAt") SELECT "adminNotificationEmail", "binancePayApiKey", "binancePaySecretKey", "createdAt", "discordClientId", "discordClientSecret", "googleClientId", "googleClientSecret", "id", "paypalClientId", "paypalClientSecret", "paypalMode", "smtpFrom", "smtpHost", "smtpPass", "smtpPort", "smtpSecure", "smtpUser", "socialLinksJson", "termsAndConditions", "termsUpdatedAt", "updatedAt" FROM "PlatformSetting";
DROP TABLE "PlatformSetting";
ALTER TABLE "new_PlatformSetting" RENAME TO "PlatformSetting";
CREATE TABLE "new_User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'STREAMER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "emailVerified" BOOLEAN NOT NULL DEFAULT false,
    "emailVerificationCode" TEXT,
    "emailVerificationExpiresAt" DATETIME,
    "resetPasswordCode" TEXT,
    "resetPasswordExpiresAt" DATETIME,
    "resetPasswordAttempts" INTEGER NOT NULL DEFAULT 0,
    "resetPasswordVerified" BOOLEAN NOT NULL DEFAULT false,
    "acceptedTermsAt" DATETIME,
    "oauthProvider" TEXT,
    "oauthId" TEXT,
    "subscriptionStatus" TEXT NOT NULL DEFAULT 'FREE',
    "allowedMenus" TEXT NOT NULL DEFAULT '["dashboard","games","configurator","profile","subscriptions"]',
    "tiktokUsername" TEXT,
    "robloxUsername" TEXT,
    "countryCode" TEXT DEFAULT 'VE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_User" ("acceptedTermsAt", "allowedMenus", "countryCode", "createdAt", "email", "emailVerificationCode", "emailVerificationExpiresAt", "emailVerified", "id", "isActive", "name", "oauthId", "oauthProvider", "passwordHash", "robloxUsername", "role", "subscriptionStatus", "tiktokUsername", "updatedAt", "username") SELECT "acceptedTermsAt", "allowedMenus", "countryCode", "createdAt", "email", "emailVerificationCode", "emailVerificationExpiresAt", "emailVerified", "id", "isActive", "name", "oauthId", "oauthProvider", "passwordHash", "robloxUsername", "role", "subscriptionStatus", "tiktokUsername", "updatedAt", "username" FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");
CREATE INDEX "User_robloxUsername_idx" ON "User"("robloxUsername");
CREATE UNIQUE INDEX "User_oauthProvider_oauthId_key" ON "User"("oauthProvider", "oauthId");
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
    "trialWarningSent" BOOLEAN NOT NULL DEFAULT false,
    "startsAt" DATETIME,
    "expiresAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "UserSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "UserSubscription_planId_fkey" FOREIGN KEY ("planId") REFERENCES "SubscriptionPlan" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "UserSubscription_paymentMethodId_fkey" FOREIGN KEY ("paymentMethodId") REFERENCES "PaymentMethod" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);
INSERT INTO "new_UserSubscription" ("amountPaid", "bonusDaysGranted", "createdAt", "expiresAt", "externalSubscriptionId", "externalTransactionId", "gatewayMetadataJson", "id", "isTrial", "paymentMethodId", "paymentReference", "planId", "rejectionReason", "startsAt", "status", "updatedAt", "userId") SELECT "amountPaid", "bonusDaysGranted", "createdAt", "expiresAt", "externalSubscriptionId", "externalTransactionId", "gatewayMetadataJson", "id", "isTrial", "paymentMethodId", "paymentReference", "planId", "rejectionReason", "startsAt", "status", "updatedAt", "userId" FROM "UserSubscription";
DROP TABLE "UserSubscription";
ALTER TABLE "new_UserSubscription" RENAME TO "UserSubscription";
CREATE INDEX "UserSubscription_userId_status_idx" ON "UserSubscription"("userId", "status");
CREATE INDEX "UserSubscription_status_createdAt_idx" ON "UserSubscription"("status", "createdAt");
CREATE INDEX "UserSubscription_externalTransactionId_idx" ON "UserSubscription"("externalTransactionId");
CREATE INDEX "UserSubscription_externalSubscriptionId_idx" ON "UserSubscription"("externalSubscriptionId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "EmailTemplate_key_key" ON "EmailTemplate"("key");
