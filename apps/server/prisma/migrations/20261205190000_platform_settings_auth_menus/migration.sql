-- CreateTable
CREATE TABLE "PlatformSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "termsAndConditions" TEXT NOT NULL,
    "termsUpdatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "socialLinksJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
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
INSERT INTO "new_User" (
    "id",
    "username",
    "name",
    "email",
    "passwordHash",
    "role",
    "isActive",
    "emailVerified",
    "acceptedTermsAt",
    "subscriptionStatus",
    "allowedMenus",
    "tiktokUsername",
    "robloxUsername",
    "countryCode",
    "createdAt",
    "updatedAt"
)
SELECT
    "id",
    CASE
        WHEN lower("email") = 'admin@tiksync.local' THEN 'admin'
        WHEN lower("email") = 'streamer@tiksync.local' THEN 'streamer_demo'
        ELSE substr(lower(replace(substr("email", 1, instr("email", '@') - 1), '+', '_')), 1, 20) || '_' || substr("id", 1, 6)
    END,
    "name",
    "email",
    "passwordHash",
    "role",
    "isActive",
    true,
    "createdAt",
    'FREE',
    '["dashboard","games","configurator","profile","subscriptions"]',
    "tiktokUsername",
    "robloxUsername",
    "countryCode",
    "createdAt",
    "updatedAt"
FROM "User";
DROP TABLE "User";
ALTER TABLE "new_User" RENAME TO "User";
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "User_oauthProvider_oauthId_key" ON "User"("oauthProvider", "oauthId");
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");
CREATE INDEX "User_robloxUsername_idx" ON "User"("robloxUsername");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
