-- Terreno del mapa de combate; null = suelo llano, como los combates que ya hay
ALTER TABLE "combats" ADD COLUMN "terrain" JSONB;
