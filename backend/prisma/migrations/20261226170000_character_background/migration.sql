-- Trasfondo del personaje (id de content/backgrounds.json; null = creado antes de que existieran)
ALTER TABLE "characters" ADD COLUMN IF NOT EXISTS "backgroundId" TEXT;
