-- Pericias, ventaja y desventaja en las tiradas que pide el máster
ALTER TABLE "ability_checks" ADD COLUMN "proficiencyId" TEXT,
ADD COLUMN "edges" JSONB;

ALTER TABLE "check_rolls" ADD COLUMN "otherDie" INTEGER,
ADD COLUMN "edge" TEXT,
ADD COLUMN "reason" TEXT;
