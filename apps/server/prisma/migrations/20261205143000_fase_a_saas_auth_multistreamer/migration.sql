-- DropIndex
DROP INDEX "TikTokGift_name_idx";

-- DropIndex
DROP INDEX "TikTokGift_giftId_key";

-- DropTable
PRAGMA foreign_keys=off;
DROP TABLE "TikTokGift";
PRAGMA foreign_keys=on;

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'STREAMER',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "tiktokUsername" TEXT,
    "robloxUsername" TEXT,
    "countryCode" TEXT DEFAULT 'VE',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "StreamerGameConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "sabotageColumnTitle" TEXT NOT NULL DEFAULT 'SABOTAJES',
    "helpColumnTitle" TEXT NOT NULL DEFAULT 'AYUDAS',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "StreamerGameConfig_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "StreamerGameConfig_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GiftCatalog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "giftId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "diamondCount" INTEGER NOT NULL DEFAULT 1,
    "imageUrl" TEXT,
    "countryCode" TEXT NOT NULL DEFAULT 'VE',
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_EventLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT,
    "gameId" TEXT NOT NULL,
    "targetRobloxUsername" TEXT,
    "tiktokUser" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "actionKey" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventLog_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "EventLog_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_EventLog" ("actionKey", "createdAt", "eventType", "gameId", "id", "payloadJson", "status", "tiktokUser") SELECT "actionKey", "createdAt", "eventType", "gameId", "id", "payloadJson", "status", "tiktokUser" FROM "EventLog";
DROP TABLE "EventLog";
ALTER TABLE "new_EventLog" RENAME TO "EventLog";
CREATE INDEX "EventLog_gameId_createdAt_idx" ON "EventLog"("gameId", "createdAt");
CREATE INDEX "EventLog_userId_gameId_createdAt_idx" ON "EventLog"("userId", "gameId", "createdAt");
CREATE INDEX "EventLog_gameId_status_idx" ON "EventLog"("gameId", "status");
CREATE TABLE "new_EventMapping" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "gameActionId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "tiktokGiftId" INTEGER,
    "tiktokGiftName" TEXT,
    "giftCoinValue" INTEGER,
    "giftImageUrl" TEXT,
    "threshold" INTEGER,
    "chatKeyword" TEXT,
    "paramsOverrideJson" TEXT,
    "cooldownMs" INTEGER NOT NULL DEFAULT 0,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "streakMode" TEXT NOT NULL DEFAULT 'ON_REPEAT_END',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "EventMapping_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EventMapping_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EventMapping_gameActionId_fkey" FOREIGN KEY ("gameActionId") REFERENCES "GameAction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
DROP TABLE "EventMapping";
ALTER TABLE "new_EventMapping" RENAME TO "EventMapping";
CREATE INDEX "EventMapping_userId_gameId_eventType_isEnabled_idx" ON "EventMapping"("userId", "gameId", "eventType", "isEnabled");
CREATE INDEX "EventMapping_userId_gameId_tiktokGiftId_idx" ON "EventMapping"("userId", "gameId", "tiktokGiftId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_role_isActive_idx" ON "User"("role", "isActive");

-- CreateIndex
CREATE INDEX "User_robloxUsername_idx" ON "User"("robloxUsername");

-- CreateIndex
CREATE INDEX "StreamerGameConfig_gameId_idx" ON "StreamerGameConfig"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "StreamerGameConfig_userId_gameId_key" ON "StreamerGameConfig"("userId", "gameId");

-- CreateIndex
CREATE INDEX "GiftCatalog_countryCode_diamondCount_idx" ON "GiftCatalog"("countryCode", "diamondCount");

-- CreateIndex
CREATE INDEX "GiftCatalog_countryCode_name_idx" ON "GiftCatalog"("countryCode", "name");

-- CreateIndex
CREATE UNIQUE INDEX "GiftCatalog_giftId_countryCode_key" ON "GiftCatalog"("giftId", "countryCode");
