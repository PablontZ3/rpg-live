-- Antes de la cola por personaje (GameLockService), pulsar varias veces seguidas
-- gastaba puntos que ya no quedaban y el saldo acababa en negativo. Se perdona la
-- deuda: vuelve a 0 y el personaje conserva sus atributos y habilidades.
UPDATE "characters" SET "skillPoints" = 0 WHERE "skillPoints" < 0;
UPDATE "characters" SET "unspentStatPoints" = 0 WHERE "unspentStatPoints" < 0;
