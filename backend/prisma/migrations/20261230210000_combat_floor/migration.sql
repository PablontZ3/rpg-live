-- Suelo con el que se pinta el mapa de combate; null = el de siempre, como los combates que ya hay
ALTER TABLE "combats" ADD COLUMN "floor" TEXT;
