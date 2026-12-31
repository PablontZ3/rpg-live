-- Los lugares que ponen los másteres en el mapa del mundo
-- CreateTable
CREATE TABLE "campaign_places" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT,
    "shared" BOOLEAN NOT NULL,
    "branches" TEXT[],
    "name" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "text" TEXT,
    "territory" TEXT NOT NULL,
    "worldX" DOUBLE PRECISION NOT NULL,
    "worldY" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "campaign_places_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "campaign_places_campaignId_idx" ON "campaign_places"("campaignId");

-- CreateIndex
CREATE INDEX "campaign_places_shared_idx" ON "campaign_places"("shared");

-- AddForeignKey
ALTER TABLE "campaign_places" ADD CONSTRAINT "campaign_places_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;

