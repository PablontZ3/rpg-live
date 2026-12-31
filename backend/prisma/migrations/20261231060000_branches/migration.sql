-- Ramas del mundo público. Lo que ya hay sigue todo en la principal
-- AlterTable
ALTER TABLE "campaigns" ADD COLUMN     "awaySince" TIMESTAMP(3),
ADD COLUMN     "branchId" TEXT NOT NULL DEFAULT 'main',
ADD COLUMN     "masterLeftAt" TIMESTAMP(3),
ADD COLUMN     "playingSince" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "deeds" ADD COLUMN     "branches" TEXT[],
ADD COLUMN     "rulesId" TEXT;

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "subjectName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mergedIntoId" TEXT,
    "mergedAt" TIMESTAMP(3),

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "branches_mergedIntoId_idx" ON "branches"("mergedIntoId");

-- Las hazañas públicas de antes han pasado en la línea principal
UPDATE "deeds" SET "branches" = CASE WHEN "shared" THEN ARRAY['main'] ELSE ARRAY[]::TEXT[] END;
