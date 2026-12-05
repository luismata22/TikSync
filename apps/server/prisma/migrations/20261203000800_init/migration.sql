-- CreateTable
CREATE TABLE "Game" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "thumbnailUrl" TEXT,
    "robloxUniverseId" TEXT,
    "robloxPlaceId" TEXT,
    "apiKey" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "deliveryMode" TEXT NOT NULL DEFAULT 'POLLING',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "GameAction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "actionKey" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "description" TEXT,
    "category" TEXT NOT NULL DEFAULT 'General',
    "defaultParamsJson" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GameAction_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EventMapping" (
    "id" TEXT NOT NULL PRIMARY KEY,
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
    CONSTRAINT "EventMapping_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "EventMapping_gameActionId_fkey" FOREIGN KEY ("gameActionId") REFERENCES "GameAction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "EventLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "gameId" TEXT NOT NULL,
    "tiktokUser" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "actionKey" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventLog_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "TikTokGift" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "giftId" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "coinValue" INTEGER NOT NULL DEFAULT 1,
    "imageUrl" TEXT,
    "isCustom" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Game_slug_key" ON "Game"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Game_apiKey_key" ON "Game"("apiKey");

-- CreateIndex
CREATE INDEX "GameAction_gameId_idx" ON "GameAction"("gameId");

-- CreateIndex
CREATE UNIQUE INDEX "GameAction_gameId_actionKey_key" ON "GameAction"("gameId", "actionKey");

-- CreateIndex
CREATE INDEX "EventMapping_gameId_eventType_isEnabled_idx" ON "EventMapping"("gameId", "eventType", "isEnabled");

-- CreateIndex
CREATE INDEX "EventMapping_gameId_tiktokGiftId_idx" ON "EventMapping"("gameId", "tiktokGiftId");

-- CreateIndex
CREATE INDEX "EventLog_gameId_createdAt_idx" ON "EventLog"("gameId", "createdAt");

-- CreateIndex
CREATE INDEX "EventLog_gameId_status_idx" ON "EventLog"("gameId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TikTokGift_giftId_key" ON "TikTokGift"("giftId");

-- CreateIndex
CREATE INDEX "TikTokGift_name_idx" ON "TikTokGift"("name");
