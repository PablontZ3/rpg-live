-- De qué territorio viene un personaje y en qué cree. null = sin decidir, como los personajes que ya hay
ALTER TABLE "characters" ADD COLUMN "originId" TEXT, ADD COLUMN "faithId" TEXT;
