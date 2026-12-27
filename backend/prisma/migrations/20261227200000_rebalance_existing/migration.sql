-- Toque de Muerte pasa al tramo de nivel 20 y Explosión de Chi, al de nivel 5. Quien
-- aprendió la primera antes del nivel 20 la cambia por la segunda, con el mismo
-- rango: si no, se quedaría bloqueada hasta el 20.
UPDATE "point_spends" p
SET "target" = 'chi_burst'
FROM "characters" c
WHERE c."id" = p."characterId" AND c."level" < 20 AND p."kind" = 'SKILL' AND p."target" = 'touch_of_death'
  AND NOT EXISTS (SELECT 1 FROM "character_skills" s WHERE s."characterId" = c."id" AND s."skillId" = 'chi_burst');

UPDATE "character_skills" t
SET "skillId" = 'chi_burst'
FROM "characters" c
WHERE c."id" = t."characterId" AND c."level" < 20 AND t."skillId" = 'touch_of_death'
  AND NOT EXISTS (SELECT 1 FROM "character_skills" s WHERE s."characterId" = c."id" AND s."skillId" = 'chi_burst');

-- Los enemigos que ya estaban puestos y sin heridas pasan a la vida nueva de su
-- ficha: si no, un dragón ancestral seguiría con los 150 de antes.
UPDATE "enemy_instances" e
SET "currentHp" = v.new_hp
FROM (VALUES
  ('goblin', 12, 16),
  ('goblin_shaman', 15, 22),
  ('orc_warrior', 30, 45),
  ('bandit', 18, 20),
  ('cultist', 20, 29),
  ('wild_wolf', 15, 18),
  ('dire_wolf', 35, 50),
  ('giant_spider', 22, 32),
  ('bear', 40, 60),
  ('skeleton', 18, 26),
  ('zombie', 25, 35),
  ('ghoul', 28, 41),
  ('wraith', 30, 45),
  ('lich', 60, 405),
  ('imp', 12, 14),
  ('hellhound', 32, 48),
  ('succubus', 35, 60),
  ('pit_fiend', 80, 735),
  ('fire_elemental', 30, 55),
  ('ice_elemental', 35, 70),
  ('earth_elemental', 50, 105),
  ('storm_elemental', 28, 55),
  ('young_dragon', 70, 295),
  ('ancient_dragon', 150, 1810),
  ('beholder', 65, 265),
  ('mind_flayer', 50, 165),
  ('dark_shaman', 25, 35),
  ('ogre', 45, 100),
  ('troll', 55, 80),
  ('vampire_lord', 90, 570),
  ('xuen', 45, 150)
) AS v(enemy_id, old_hp, new_hp)
WHERE e."enemyId" = v.enemy_id AND e."currentHp" = v.old_hp;
