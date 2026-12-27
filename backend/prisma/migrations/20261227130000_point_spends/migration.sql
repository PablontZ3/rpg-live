-- CreateEnum
CREATE TYPE "PointKind" AS ENUM ('ATTRIBUTE', 'SKILL');

-- AlterTable
ALTER TABLE "characters" ADD COLUMN     "pointsTracked" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "point_spends" (
    "id" SERIAL NOT NULL,
    "kind" "PointKind" NOT NULL,
    "target" TEXT NOT NULL,
    "level" INTEGER NOT NULL,
    "guessed" BOOLEAN NOT NULL DEFAULT false,
    "characterId" TEXT NOT NULL,

    CONSTRAINT "point_spends_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "point_spends_characterId_kind_level_idx" ON "point_spends"("characterId", "kind", "level");

-- AddForeignKey
ALTER TABLE "point_spends" ADD CONSTRAINT "point_spends_characterId_fkey" FOREIGN KEY ("characterId") REFERENCES "characters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

