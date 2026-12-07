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
    "robloxOpenCloudKey" TEXT,
    "robloxCreatorType" TEXT NOT NULL DEFAULT 'USER',
    "robloxCreatorId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);
INSERT INTO "new_PlatformSetting" ("adminNotificationEmail", "binancePayApiKey", "binancePaySecretKey", "createdAt", "discordClientId", "discordClientSecret", "googleClientId", "googleClientSecret", "id", "paypalClientId", "paypalClientSecret", "paypalMode", "smtpFrom", "smtpHost", "smtpPass", "smtpPort", "smtpSecure", "smtpUser", "socialLinksJson", "termsAndConditions", "termsUpdatedAt", "trialWarningDaysBefore", "updatedAt") SELECT "adminNotificationEmail", "binancePayApiKey", "binancePaySecretKey", "createdAt", "discordClientId", "discordClientSecret", "googleClientId", "googleClientSecret", "id", "paypalClientId", "paypalClientSecret", "paypalMode", "smtpFrom", "smtpHost", "smtpPass", "smtpPort", "smtpSecure", "smtpUser", "socialLinksJson", "termsAndConditions", "termsUpdatedAt", "trialWarningDaysBefore", "updatedAt" FROM "PlatformSetting";
DROP TABLE "PlatformSetting";
ALTER TABLE "new_PlatformSetting" RENAME TO "PlatformSetting";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- Limpieza inicial de IDs genéricos de prueba anteriores en el catálogo de regalos
-- para permitir la carga automática real desde Roblox Open Cloud Assets API.
UPDATE "GiftCatalog" SET "robloxAssetId" = NULL;
