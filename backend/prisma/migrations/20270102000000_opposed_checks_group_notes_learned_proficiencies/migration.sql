-- AlterTable
ALTER TABLE "characters" ADD COLUMN     "learnedProficiencies" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "ability_checks" ADD COLUMN     "opponent" JSONB;

-- CreateTable
CREATE TABLE "group_notes" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT,
    "author" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "group_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "group_notes_campaignId_createdAt_idx" ON "group_notes"("campaignId", "createdAt");

-- AddForeignKey
ALTER TABLE "group_notes" ADD CONSTRAINT "group_notes_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "group_notes" ADD CONSTRAINT "group_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

