-- CreateTable
CREATE TABLE "GameFeedback" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "gameId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "adminNotes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "GameFeedback_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "GameFeedback_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PlatformAnnouncement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'PLATFORM',
    "gameId" TEXT,
    "version" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PlatformAnnouncement_gameId_fkey" FOREIGN KEY ("gameId") REFERENCES "Game" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "GameFeedback_gameId_status_idx" ON "GameFeedback"("gameId", "status");

-- CreateIndex
CREATE INDEX "GameFeedback_userId_createdAt_idx" ON "GameFeedback"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "GameFeedback_status_createdAt_idx" ON "GameFeedback"("status", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformAnnouncement_isPublished_createdAt_idx" ON "PlatformAnnouncement"("isPublished", "createdAt");

-- CreateIndex
CREATE INDEX "PlatformAnnouncement_gameId_idx" ON "PlatformAnnouncement"("gameId");
