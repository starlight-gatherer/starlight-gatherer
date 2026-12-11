-- CreateTable
CREATE TABLE "MessageMeta" (
    "id" INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
    "walineId" TEXT NOT NULL,
    "color" TEXT,
    "joinYear" INTEGER,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "MessageMeta_walineId_key" ON "MessageMeta"("walineId");
