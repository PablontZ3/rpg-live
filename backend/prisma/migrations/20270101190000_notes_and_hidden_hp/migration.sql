-- Los jugadores no ven la vida exacta de los enemigos, si el máster quiere
-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "hideEnemyHp" BOOLEAN NOT NULL DEFAULT false;

-- El cuaderno de cada uno en cada campaña
-- CreateTable
CREATE TABLE "campaign_notes" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "text" TEXT NOT NULL,

    CONSTRAINT "campaign_notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "campaign_notes_campaignId_userId_key" ON "campaign_notes"("campaignId", "userId");

-- AddForeignKey
ALTER TABLE "campaign_notes" ADD CONSTRAINT "campaign_notes_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "campaign_notes" ADD CONSTRAINT "campaign_notes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
