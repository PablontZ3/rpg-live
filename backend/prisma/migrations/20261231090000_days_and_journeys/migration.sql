-- Los días que han pasado en cada campaña, y el viaje que tiene a medias
-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "days" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "journey" JSONB;

-- CreateTable
CREATE TABLE "days_passed" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "days" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "days_passed_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "days_passed_campaignId_createdAt_idx" ON "days_passed"("campaignId", "createdAt");

-- AddForeignKey
ALTER TABLE "days_passed" ADD CONSTRAINT "days_passed_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
