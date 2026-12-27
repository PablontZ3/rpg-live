-- Antes de la cola por personaje (GameLockService), dos toques a la vez cobraban
-- dos puntos de habilidad y subían un solo rango. Se devuelven los que faltan entre
-- gastados y por gastar (1 cada 2 niveles). Quien aún no tiene historial los
-- recupera al reconstruirlo (`missingSkillPoints`).
UPDATE "characters" c
SET "skillPoints" = c."level" / 2 - s.spent
FROM (
  SELECT ch."id", COUNT(p."id")::int AS spent
  FROM "characters" ch
  LEFT JOIN "point_spends" p ON p."characterId" = ch."id" AND p."kind" = 'SKILL'
  GROUP BY ch."id"
) s
WHERE s."id" = c."id" AND c."pointsTracked" AND c."skillPoints" < c."level" / 2 - s.spent;
