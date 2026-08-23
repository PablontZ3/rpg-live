-- AlterTable: Cambiar sistema de equipamiento de boolean a slots específicos
-- De: equipped Boolean
-- A: equippedSlot String? con valores: helmet, armor, accessory1/2, ring1/2, necklace, mainHand, offHand

-- Paso 1: Agregar nueva columna equippedSlot
ALTER TABLE "inventory_items" ADD COLUMN "equippedSlot" TEXT;

-- Paso 2: Migrar datos existentes (equipped=true → slot genérico según tipo de item)
-- NOTA: Como no tenemos forma de saber el slot exacto del item viejo,
-- asignamos slots por defecto razonables. Los usuarios deberán re-equipar.
UPDATE "inventory_items"
SET "equippedSlot" = 'mainHand'
WHERE "equipped" = true
AND "itemId" IN (
  SELECT DISTINCT "itemId"
  FROM "inventory_items"
  WHERE "itemId" IS NOT NULL
  -- Asumimos que si equipped=true, probablemente sea arma o armadura
  LIMIT 100
);

-- Paso 3: Eliminar columna antigua
ALTER TABLE "inventory_items" DROP COLUMN "equipped";
