-- Aspecto y personalidad del personaje. Los que ya existen se quedan sin elegir nada
ALTER TABLE "characters" ADD COLUMN "portraitId" TEXT,
ADD COLUMN "colorId" TEXT,
ADD COLUMN "titleId" TEXT,
ADD COLUMN "traitIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "backstory" TEXT;
