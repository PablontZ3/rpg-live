-- CreateTable
CREATE TABLE "character_marks" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "character_marks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "character_marks_campaignId_characterId_idx" ON "character_marks"("campaignId", "characterId");

-- AddForeignKey
ALTER TABLE "character_marks" ADD CONSTRAINT "character_marks_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "character_marks" ADD CONSTRAINT "character_marks_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;
