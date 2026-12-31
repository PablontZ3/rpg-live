-- En qué mundo juega cada campaña, y la crónica con lo que hacen. Las que ya hay se quedan en un mundo solo suyo: nada de lo jugado sale en otras
-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "sharedWorld" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "deeds" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "shared" BOOLEAN NOT NULL,
    "text" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "subjectKind" TEXT NOT NULL,
    "outcomeId" TEXT NOT NULL,
    "worldX" DOUBLE PRECISION,
    "worldY" DOUBLE PRECISION,
    "heroes" JSONB NOT NULL,
    "questId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deeds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deed_news" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "deedId" TEXT,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deed_news_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deeds_shared_createdAt_idx" ON "deeds"("shared", "createdAt");

-- CreateIndex
CREATE INDEX "deeds_subjectId_idx" ON "deeds"("subjectId");

-- CreateIndex
CREATE INDEX "deeds_campaignId_idx" ON "deeds"("campaignId");

-- CreateIndex
CREATE UNIQUE INDEX "deed_news_campaignId_deedId_key" ON "deed_news"("campaignId", "deedId");

-- AddForeignKey
ALTER TABLE "deeds" ADD CONSTRAINT "deeds_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deed_news" ADD CONSTRAINT "deed_news_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deed_news" ADD CONSTRAINT "deed_news_deedId_fkey" FOREIGN KEY ("deedId") REFERENCES "deeds"("id") ON DELETE SET NULL ON UPDATE CASCADE;

