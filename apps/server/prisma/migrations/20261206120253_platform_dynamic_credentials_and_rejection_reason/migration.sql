-- AlterTable
ALTER TABLE "UserSubscription" ADD COLUMN "rejectionReason" TEXT;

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
INSERT INTO "new_PlatformSetting" ("createdAt", "id", "socialLinksJson", "termsAndConditions", "termsUpdatedAt", "updatedAt") SELECT "createdAt", "id", "socialLinksJson", "termsAndConditions", "termsUpdatedAt", "updatedAt" FROM "PlatformSetting";
DROP TABLE "PlatformSetting";
ALTER TABLE "new_PlatformSetting" RENAME TO "PlatformSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
