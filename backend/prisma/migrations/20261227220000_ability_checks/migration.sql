-- Tiradas de atributo contra una dificultad que pide el máster
CREATE TABLE "ability_checks" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "stat" TEXT NOT NULL,
    "difficulty" INTEGER NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "characterIds" TEXT[],
    "isOpen" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ability_checks_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "check_rolls" (
    "id" TEXT NOT NULL,
    "checkId" TEXT NOT NULL,
    "characterId" TEXT NOT NULL,
    "characterName" TEXT NOT NULL,
    "die" INTEGER NOT NULL,
    "modifier" INTEGER NOT NULL,
    "success" BOOLEAN NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "check_rolls_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ability_checks_campaignId_createdAt_idx" ON "ability_checks"("campaignId", "createdAt");
CREATE UNIQUE INDEX "check_rolls_checkId_characterId_key" ON "check_rolls"("checkId", "characterId");

ALTER TABLE "ability_checks" ADD CONSTRAINT "ability_checks_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "campaigns"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "check_rolls" ADD CONSTRAINT "check_rolls_checkId_fkey" FOREIGN KEY ("checkId") REFERENCES "ability_checks"("id") ON DELETE CASCADE ON UPDATE CASCADE;
