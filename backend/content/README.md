# Contenido del juego

Todo se amplía editando estos JSON y reiniciando el backend; no hace falta tocar código. Al arrancar, el backend avisa en el log de las habilidades mal escritas y de los ids que no existen.

Cada archivo es una lista, y cada elemento lleva un `id` único, un `name` y, casi siempre, una `description`. **No cambies ni borres un `id` que ya se haya usado**: los personajes y partidas guardados lo buscan por él.

| Archivo | Contenido |
| --- | --- |
| `classes.json` | [Clases](#clases-classesjson) |
| `races.json` | [Razas](#razas-racesjson) |
| `backgrounds.json` | [Trasfondos](#trasfondos-backgroundsjson) |
| `origins.json`, `faiths.json` | [Origen y fe](#origen-y-fe-originsjson-y-faithsjson) |
| `proficiencies.json` | [Pericias](#pericias-proficienciesjson) |
| `customization.json` | [Personalización](#personalización-customizationjson) |
| `skills.json` | [Habilidades](#habilidades-skillsjson) |
| `status_effects.json` | [Estados](#estados-status_effectsjson) |
| `enemies.json` | [Enemigos](#enemigos-enemiesjson) |
| `icons.json` | [Iconos](#iconos-iconsjson) |
| `items.json` | [Objetos](#objetos-itemsjson) |
| `shops.json` y `markets.json` | [Tiendas](#tiendas-shopsjson-y-marketsjson) |
| `sites.json` | [Sitios de las ciudades](#sitios-de-las-ciudades-sitesjson) |
| `recipes.json` | [Recetas](#recetas-recipesjson) |
| `loot.json` | [Botín](#botín-lootjson) |
| `adventures.json` | [Aventuras](#aventuras-adventuresjson) |
| `companions.json` | [Compañeros](#compañeros-companionsjson) |
| `voices.json` | [Voces](#voces-voicesjson) |
| `terrain.json` | [Terreno](#terreno-terrainjson) |
| `maps.json` | [Mapas](#mapas-mapsjson) |
| `floors.json` | [Suelos](#suelos-floorsjson) |
| `zones.json`, `places.json` | [Mapas generados](#mapas-generados-zonesjson-y-placesjson) |
| `world.json` | [El mundo](#el-mundo-worldjson) |
| `calendar.json` | [Calendario](#calendario-calendarjson) |
| `defeats.json` | [Salidas tras una derrota](#salidas-tras-una-derrota-defeatsjson) |
| `travel_events.json` | [Sucesos de viaje](#sucesos-de-viaje-travel_eventsjson) |
| `figures.json`, `outcomes.json` | [La crónica](#la-crónica-figuresjson-y-outcomesjson) |

Los atributos son `str`, `dex`, `con`, `int`, `wis`, `cha` y `spd` (Fuerza, Destreza, Constitución, Inteligencia, Sabiduría, Carisma y Velocidad). Todo personaje parte de 10 en cada uno.

## Clases (`classes.json`)

| Campo | Qué hace |
| --- | --- |
| `flavor` | Frase de ambientación |
| `mainStat` | Atributo principal: el que se enseña al elegirla y el que usan sus habilidades `"stat"` |
| `statModifiers` | Se suman a los 10 de partida |
| `accuracyBonus` | Se suma a todas sus tiradas para acertar |
| `heavyArmor` | `true` si sabe llevar lo pesado (`equipable.heavy`) |
| `movementBonus` | Casillas de más por turno: 1 en las que pelean de cerca |
| `baseHp`, `hpPerLevel` | Vida a nivel 1 y la que gana en cada nivel. A las dos se les suma el modificador de Constitución |
| `resourceName` | Cómo se llama su recurso: Maná, Furia... |
| `resourceStat`, `resourceBaseAtLevel1`, `resourcePerLevel` | Recurso a nivel 1 y el que gana en cada nivel. El modificador del atributo indicado se suma una sola vez |
| `startingSkills` | Habilidades con las que empieza |
| `startingItems`, `startingGold` | [Equipo inicial](#equipo-inicial-classesjson) |
| `skillTiers` | Habilidades que puede aprender en los niveles `"5"`, `"10"`, `"15"` y `"20"` |

## Razas (`races.json`)

`description`, `flavor` y `statModifiers`, que se suman a los de la clase y el trasfondo.

## Habilidades (`skills.json`)

Una habilidad hace daño (`damageSource`), tiene `effects`, o las dos cosas.

| Campo | Qué hace |
| --- | --- |
| `damageSource` | `"weapon"` (arma equipada + `bonusDamageDie`) o `"stat"` (`damageDie` + `mainStat`). Un enemigo usa siempre el `damage` de su ficha |
| `damageMultiplier`, `accuracyBonus`, `critBonus` | Ajustes del golpe. `critBonus` es una fracción: `0.2` es +20 % |
| `target` | `"enemy"` (se puede apuntar también a un aliado, con confirmación), `"ally"` o `"self"`. Si falta: enemigo si hace daño, uno mismo si no |
| `range` | Alcance en casillas. Si falta: con arma, hasta donde llegue el arma equipada; en el resto, 3 |
| `area` | Casillas alrededor del objetivo que también reciben el golpe, o `"all"` para todos los enemigos |
| `school` | `"magic"` se compara con la defensa mágica; las demás, con la Armadura. Un silencio impide todas menos las `"physical"` y las que no tienen `school` |
| `cost` | Recurso que gasta un personaje. Los enemigos no pagan |
| `mainStat` | Atributo con el que acierta y suma daño una habilidad `"stat"`. Si falta, el principal de la clase |
| `type` | `"main"` o `"secondary"`. Solo informa: toda habilidad gasta la acción principal |
| `owner` | De quién es (`"class:warrior"`). Solo informa: la reparten `classes.json` y `enemies.json` |
| `upgradeable`, `maxRank` | Si se puede mejorar y hasta qué rango |
| `rankBonuses` | Valores que sustituyen a los anteriores según el rango aprendido, incluido `effects`. Si falta un rango, vale el mayor definido por debajo |

### Efectos

`"effects"` es una lista. Cada efecto lleva `type` y, si quieres:

- `on`: `"target"` (por defecto), `"self"`, `"allies"` (el bando de quien la usa, incluido él) o `"enemies"`.
- `chance`: probabilidad de 0 a 1.

| `type` | Campos | Qué hace |
| --- | --- | --- |
| `status` | `statusId`, `duration` | Aplica un estado de `status_effects.json` |
| `heal` | `dice`, `stat`, `multiplier`, o bien `maxHpRatio` | Cura |
| `revive` | `maxHpRatio` | Levanta a un aliado caído |
| `lose_hp` | `maxHpRatio` | Sacrifica vida, sin llegar a derribar |
| `life_steal` | `ratio` | Cura esa fracción del daño hecho |
| `movement` | `amount` | Movimiento extra este turno |
| `summon` | `enemyId`, `count`, `duration` | Invoca criaturas de `enemies.json` en su bando. Sin `duration`, hasta que caigan |

En una habilidad de daño, los efectos sobre el objetivo se aplican solo si impacta. En las demás, un enemigo puede resistirse: se usa `chance` si está definida y, si no, una tirada contra su defensa mágica.

```json
{
  "id": "blood_rite",
  "name": "Rito de Sangre",
  "target": "self",
  "cost": 10,
  "effects": [
    { "type": "lose_hp", "maxHpRatio": 0.1 },
    { "type": "status", "statusId": "bloodlust", "duration": 3 }
  ],
  "description": "..."
}
```

## Estados (`status_effects.json`)

Una duración de N son N turnos de quien lo lleva. Repetir un estado renueva su duración, no lo acumula. Todos se van al acabar el combate. `defaultDuration` es la que se usa cuando un objeto no indica la suya.

| Campo | Qué hace |
| --- | --- |
| `numericEffect` | `damage_per_turn`, `heal_per_turn`, `skip_turn` (pierde el turno entero) o `cannot_use_main_action` (no puede atacar, pero sí moverse y usar un objeto), con su `value`. En los dos primeros, `maxHpRatio` lo hace crecer con la vida máxima y `maxValue` le pone tope |
| `thenImmune` | `{ "statusId", "turns" }`: al aplicarlo pone también ese otro estado, que dura `turns` turnos más. Mientras lo lleve, no se le puede repetir. Lo usan los que quitan el turno |
| `modifiers` | `stats` (`{"str": 4}`), `armor`, `magicArmor`, `accuracy` (puntos de d20), `crit` (puntos de %), `movement`, `damageMultiplier`, `damageTakenMultiplier` y `weaponDamage` (sustituye al arma, para transformaciones). CON no cambia la vida máxima |
| `absorb` | Daño que absorbe antes de perder vida |
| `defendAction` | Es el estado que pone la acción «Defenderse». Solo uno lo lleva |
| `cheerAction` | Es el estado que da a un compañero quien ha caído y ya no tira para levantarse. Solo uno lo lleva |
| `reflectDamage` | Fracción del daño recibido que vuelve al atacante |
| `onWeaponHit` | `{ "statusId", "duration" }` que aplica al golpear con el arma |
| `evadeNextAttack` | Esquiva el próximo ataque y se gasta |
| `repeatNextSpell` | El próximo hechizo de daño se lanza dos veces y se gasta |
| `blocksMagic` | Impide las habilidades con `school` mágica |
| `turnsAgainstAllies` | Un enemigo ataca a los suyos |

## Enemigos (`enemies.json`)

| Campo | Qué hace |
| --- | --- |
| `icon` | Su dibujo en el mapa y en las listas: un id de [`icons.json`](#iconos-iconsjson). Si falta, sale una calavera |
| `category` | Sección del catálogo del máster. Una nueva aparece sola |
| `level` | Nivel del grupo para el que está pensado. Lo ve el máster |
| `habitats` | Dónde vive: ids de `zones.json` y los `habitat` de `places.json` (`street`, `dungeon`, `underground`, `sea`). De ahí salen «Los de por aquí» y las peleas de los viajes. Obligatorio, menos en las invocaciones |
| `hp` | Vida |
| `damage` | Su golpe máximo: con 12 tira 2d6, también en sus hechizos y sus curas. Mejor par: con 13 también tira 2d6 |
| `defense` | Su protección. Los 5 primeros puntos cuentan enteros y, del resto, uno de cada 4 |
| `accuracy` | Lo que suma a cada tirada para acertar (0 si falta) |
| `speed` | Iniciativa. Se mueve la mitad en casillas por turno, hacia arriba |
| `range` | Casillas a las que llega su ataque básico y sus habilidades de arma (1 si falta) |
| `ignoresTerrain` | Ids de `terrain.json` que no le afectan: vuela, nada o vive en la lava. No le deja atravesar muros |
| `skills` | Ids de `skills.json` |
| `skillChance` | Probabilidad de usar una habilidad en vez del ataque básico (0.35 si falta) |
| `xpReward` | Experiencia que da, a repartir entre los jugadores presentes |
| `behavior` | A quién ataca (tabla siguiente) |

| `behavior` | A quién ataca de los que tiene a su alcance |
| --- | --- |
| `aggressive_weakest` | Al que menos vida tiene |
| `spellcaster` | Al que menos vida tiene, desde lo más lejos que le deje su alcance. Con un enemigo pegado no se aparta. También sirve para arqueros |
| `support` | Cura al aliado más malherido, luego refuerza a los suyos, y ataca si nadie lo necesita. Guarda la distancia como `spellcaster`. Si se queda solo, lucha como los demás |
| `tank` | Al más cercano |
| `berserker` | Al más cercano. Cuanta menos vida le queda, más habilidades usa |
| `pack` | Al que ya tiene pegado a otro de los suyos |
| `assassin` | Al que menos Armadura tiene |
| `guardian` | Al que está más cerca de su aliado más malherido |
| `erratic` | A cualquiera, al azar |
| `boss` | Al que más vida tiene |
| `coward` | Al que menos vida tiene; con menos del 30 % de la suya, huye |

### Cuántos poner en un combate

Un combate equilibrado suma, entre todos los enemigos, unos `jugadores × 100 × (2 × nivel − 1) ÷ 6` de `xpReward`, y con unos seis así se sube de nivel. Por ejemplo, para 5 jugadores: 750 a nivel 5, 1.580 a nivel 10 y 3.250 a nivel 20. A nivel 1 el grupo aguanta el doble de esa cuenta: unos 170 para 5. Con la mitad más, un grupo con poco equipo suele perder. Un jefe da la experiencia de varios enemigos de su nivel y vale por ellos.

El constructor de encuentros hace esta cuenta y la enseña como dificultad: fácil, equilibrado, difícil (desde 1,15 veces) o muy peligroso (desde 1,4). También propone enemigos, de una sola categoría y hasta dos niveles por encima del grupo, así que basta con poner bien `level`, `category` y `xpReward`.

La IA no repite mejoras activas, se cura solo si está herida e invoca solo si no le quedan invocados.

## Iconos (`icons.json`)

Los dibujos de enemigos e invocaciones. Cada uno lleva `id` y `path`, el atributo `d` de un SVG de 512×512 de un solo trazado. El color lo pone la pantalla según el bando. `default` es el de quien no tiene `icon`: no lo borres.

Para un enemigo nuevo, reutiliza un id o copia otro dibujo de [game-icons.net](https://game-icons.net), de donde salen todos (licencia CC BY 3.0, como los [retratos](#personalización-customizationjson)). `npm test` comprueba que cada enemigo tenga el suyo, sin repetir.

```json
{ "id": "wolf_head", "path": "M..." }
```

## Objetos (`items.json`)

`equipable.slot` es la única ranura en la que cabe; los anillos y accesorios valen para sus dos ranuras. `armorBonus` y `equipmentBonus` (defensa mágica) suman en cualquiera (los 5 primeros puntos cuentan enteros y, del resto, uno de cada 4); `weaponDamage`, solo en `mainHand`. `statModifiers`, fuera de `equipable`, cambia los atributos de quien lo lleva puesto.

El daño de un arma se escribe `"2d6+FUE"`: los dados y el atributo que usa para acertar y para el daño (`FUE`, `DES`, `CON`, `INT`, `SAB`, `CAR` o `VEL`), o un número fijo. `handedness` es `"one"` o `"two"`; a dos manos no deja llevar nada en la otra.

Además, `equipable` admite estos efectos, que solo funcionan con el objeto puesto:

| Campo | Efecto |
|---|---|
| `range` | Casillas a las que llega el arma. Si falta, 1 |
| `onWeaponHit` | Lista de `{ "statusId", "duration" }` que aplica al golpear con el arma |
| `heavy` | `true` si es pesado: quien no es de una clase con `heavyArmor` se mueve 1 casilla menos y tiene −1 para acertar, lleve una pieza o varias |
| `lifeSteal` | Fracción del daño hecho que se recupera como vida (`0.15` = 15 %) |
| `regeneration` | Vida que recupera al empezar cada turno de combate |

La descripción de un objeto no hace nada por sí sola: si promete un efecto, tiene que estar en sus campos.

Un consumible lleva `usable`, con uno de estos efectos:

| `effect` | Campos | Qué hace |
|---|---|---|
| `heal`, `restore_mana` | `value`, `target` | Cura vida o recurso. Con `target: "ally"` se puede dar también a un compañero en pie; en combate, si está al lado |
| `cure_status` | `statusId`, `target` | Quita un estado, también a un compañero con `target: "ally"` |
| `apply_status` | `statusId`, `duration`, `target` | Aplica un estado de `status_effects.json` a uno mismo (sin `target`), a un `enemy` o a los `enemies_in_range` |
| `revive` | `target: "fallen_ally"`, `hpPercent` | Levanta a un compañero caído |
| `teleport` | — | Lleva a la casilla libre más lejana de los enemigos |
| `damage` | `value`, `target` | Daño fijo a un `enemy` o a los `enemies_in_range` |

Los que apuntan a enemigos admiten `range` (casillas) y `targetCategories` (categorías de `enemies.json`). En combate, usar un objeto o cambiar de equipo es la acción secundaria del propio turno; si no fuera a tener efecto, no se gasta.

### Precios

`price` es lo que cuesta en una tienda; sin él, ninguna lo vende. Al venderlo se cobra `sellPrice` o, si falta, la mitad de `price`. Sin ninguno de los dos, nadie lo compra (objetos de misión).

Un jugador junta unos 12.000 de oro hasta el nivel 20, y el mejor equipo completo para su atributo cuesta entre 4.800 y 7.200. Para poner precio a un objeto, compáralo con los de su ranura: por encima de 110, el precio sube más deprisa que lo que da.

## Tiendas (`shops.json` y `markets.json`)

El máster abre una de estas cuando el grupo llega a un sitio con tienda. De cada objeto hay unidades de sobra, y toda tienda compra cualquier objeto con precio.

| Campo | Qué hace |
| --- | --- |
| `items` | Ids sueltos de `items.json` |
| `categories` | Todo lo que tenga precio de esas categorías |
| `maxPrice` | Tope de precio para lo que entra por `categories` |
| `always` | De todo eso, lo que no falta en ningún lugar |
| `share` | Qué parte de lo demás tiene en cada lugar, de 0 a 1. Cuál le toca sale del lugar: en el mismo, siempre lo mismo |
| `localUpTo` | Vende también lo típico de la región que cueste hasta eso, sea del tipo que sea |

Si el grupo no está en el mapa del mundo, cada tienda vende todo lo suyo.

`markets.json` dice qué cambia en cada territorio, que da el `id`: `description`, `local` (lo típico: no falta en las tiendas de su tipo, se salta `maxPrice` y cuesta un 20 % menos) y `refused` (lo que allí no se vende). Cada cosa de `local` tiene que venderse en alguna tienda de sus ciudades: lo comprueba `npm test`.

## Sitios de las ciudades (`sites.json`)

Lo que hay dentro de cada ciudad y cada pueblo: `place` (id de `world.json`), `kind` (qué es, tal y como se lee), `name` y `text`. Con `shop`, el id de una tienda, se puede comprar en él; en un lugar no puede haber dos de la misma. Con `hidden` solo lo ve el máster en pantalla, aunque el archivo es público. Los textos no nombran a quien gobierna: puede cambiar en cada rama del mundo.

## Recetas (`recipes.json`)

```json
{
  "id": "frost_blade",
  "itemId": "frost_blade",
  "quantity": 1,
  "gold": 170,
  "ingredients": [{ "itemId": "longsword" }, { "itemId": "moonstone", "quantity": 2 }]
}
```

`itemId` es lo que se fabrica; `quantity` es 1 si falta, y `gold` es opcional. Cualquier objeto sirve de ingrediente. El backend avisa al arrancar si lo fabricado se vende por más de lo que cuesta hacerlo. En el equipo caro, `gold` está puesto para que comprar todos los ingredientes ahorre alrededor del 20 % frente a la tienda.

## Botín (`loot.json`)

Lo que sueltan los enemigos al ganar. El máster lo reparte después. Un enemigo nuevo no necesita ficha: usa la de su categoría.

| Campo | Qué hace |
| --- | --- |
| `enemyId` o `category` | De quién es: un enemigo concreto o todos los de una categoría. La del enemigo gana, campo a campo |
| `gold` | Oro medio |
| `goldPerXp` | Si no hay `gold`, oro medio por cada punto de `xpReward`. En los dos casos varía un 25 % arriba o abajo |
| `items` | Lista de `{ itemId, chance, quantity }`: `chance` va de 0 a 1 y `quantity` es 1 si falta |

```json
{ "id": "lich", "enemyId": "lich", "items": [{ "itemId": "necromancer_staff", "chance": 0.35 }] }
```

## Aventuras (`adventures.json`)

Historias ya escritas que el máster dirige desde su panel. `levels` son el nivel mínimo y el máximo del grupo (`[4, 6]`), `cast`, los personajes de la historia, y `scenes`, las escenas en orden. Con `players` (`[1, 2]`: mínimo y máximo de jugadores) la aventura va suelta, fuera de las que se juegan seguidas. `at` (`{ "x": 43, "y": 66 }`) es dónde pasa en el [mapa del mundo](#el-mundo-worldjson). En cada una solo `title` y `text` son obligatorios.

| Campo de la escena | Qué hace |
| --- | --- |
| `text` | Lo que se cuenta a los jugadores |
| `hint` | Nota que solo ve el máster |
| `cast` | Quién aparece, por su `id` en el `cast` de la aventura: el máster lo crea como NPC con un botón |
| `options` | Decisión: dos opciones o más, con `label`, `text` (qué ocurre, para contarlo) y `changes` |
| `check` | Tirada: `label`, `proficiency` (id de `proficiencies.json`), `stat` (el de esa pericia), `difficulty` (de 1 a 40) y qué pasa en `success` y `failure`, que el máster lee a los jugadores con un botón: háblales de «vosotros». `onSuccess` y `onFailure` son listas de cambios. La hace quien más fácil lo tiene, contando su ventaja, salvo con `everyone: true`. `lifeLost` es la parte de la vida máxima que pierde quien falla (`0.25`), con un botón del máster |
| `quest` | Misión: `title`, `description` y, si se quiere, `xpReward`, `goldReward` e `itemRewards`. Con `deed` (`text`, `subjectId`, `outcome`), al completarla propone esa hazaña para [la crónica](#la-crónica-figuresjson-y-outcomesjson) |
| `reward` | Lo que se da a cada uno: `text` (de dónde sale) y `xpReward`, `goldReward` o `itemRewards` |
| `shopId` | Tienda de `shops.json` que se abre |
| `encounter` | Combate: `difficulty` (`easy`, `balanced` o `hard`), `enemies` (los que pueden salir) y `leader` (sale siempre, una vez) y `leaderName` (cómo se llama en esta historia) |
| `duel` | Combate entre jugadores, nunca a muerte: `mode` (`ffa`, todos contra todos, o `teams`), `allowItems` y `xpPrize` (experiencia para cada ganador). Solo si `players` empieza en 2 o más |
| `map` | Dónde se pelea, en una escena con `encounter` o `duel`; sin él, en llano. `name`, `description`, `floor`, `rows` (como en [`maps.json`](#mapas-mapsjson)) y la `zone` y el `place` que se proponen si el máster quiere generar otro |

```json
{ "difficulty": "balanced", "enemies": ["goblin", "goblin_archer"], "leader": "goblin_shaman" }
```

En el mapa, el grupo sale por la izquierda y los enemigos, por la derecha. No dejes pasos de una sola casilla: un caído ahí separaría a los demás mientras tira para levantarse. `npm test` lo comprueba.

Cada personaje del `cast` lleva `id`, `name`, `description` (notas del máster), `portraitId` y, si puede luchar junto al grupo, `hp`, `weaponDamage` y `accuracy`.

Un cambio dice qué pasa en esa escena o en una posterior por lo que decidieron o consiguieron. Lleva `scene` (contando desde 1) y `note` (para el máster) y, si se quiere:

| Campo del cambio | Qué hace |
| --- | --- |
| `text` | Se añade a lo que se cuenta en esa escena |
| `difficulty` | Dificultad con la que se prepara el combate |
| `initiative` | `"party"` o `"enemies"`: quién sale con ventaja |
| `skipEncounter` | El combate se puede saltar |
| `withoutLeader` | Quien manda no pelea |

```json
{ "scene": 4, "note": "Llegan sin que los vean: el grupo sale con ventaja de iniciativa.", "initiative": "party" }
```

### Continuaciones (`after`)

Con `after` (el `id` de otra aventura), es lo que se juega en un mundo donde esa ya ocurrió. Solo se escribe la historia: `levels`, `at` y `players` son los de la original, y en cada escena, lo que falte de `shopId`, `quest`, `reward`, `encounter`, `duel` y `map`, también. No se heredan `hint`, `cast`, `options` ni `check`.

- Tiene las mismas escenas y en el mismo orden, para que cada combate caiga en la suya
- Necesita su propio `title` en `quest`, `text` en cada `reward`, `leaderName` donde lo hubiera, y un `deed` con otro `subjectId`
- La original pudo acabar de varias formas y vivirla otro grupo: que el texto valga para todas y diga «alguien»

```json
{ "id": "singing_flour", "after": "mill_lights", "name": "La harina que canta", "scenes": [{ "title": "Zarza", "text": "…", "reward": { "text": "…" }, "encounter": { "leaderName": "Zarza, la de los milagros" } }] }
```

La experiencia de la misión y las recompensas debe dejar a un grupo del nivel mínimo con nivel para la aventura siguiente, aunque se salte los combates. `npm test` lo comprueba jugándolas seguidas.

## Compañeros (`companions.json`)

Quienes acompañan en las aventuras a los grupos de uno o dos jugadores, hasta ser tres. Cada uno lleva `id`, `name`, `description` (notas del máster) y `portraitId`, y puede llevar `voiceId`. El máster los crea como NPC con un botón, en el orden de la lista. Su vida, su daño y su puntería salen del nivel del grupo (`frontend/src/lib/companions.ts`).

Cuántos enemigos salen depende del tamaño y del nivel del grupo. Pon en `enemies` algunos cercanos al nivel mínimo y otros al máximo; si no, a un grupo grande le sabrá a poco. `npm test` lo comprueba.

Un combate `balanced` ya cuesta, y uno `hard` contra enemigos de más nivel que el grupo se pierde casi siempre: con el nivel mínimo, mídelo con `npm run balance` en modo `novatos`. En `hint`, nombra los botones como salen en pantalla y no pidas nada que no se pueda hacer desde ella.

## Voces (`voices.json`)

Cómo suena un NPC o un enemigo cuando se lee en voz alta lo que el máster escribe con su nombre. El `voiceId` de los personajes de `adventures.json` y de `companions.json` es un `id` de aquí; sin él, se elige una de hombre o de mujer según el nombre.

| Campo | Qué hace |
| --- | --- |
| `name` | Lo que elige el máster en el NPC |
| `gender` | `female` o `male`: qué voz del dispositivo se busca |
| `pitch`, `rate` | Tono y velocidad, de 0.5 a 2; 1 es lo normal, y con menos suena más grave o más lento |
| `neural` | Cuáles de la voz descargable valen: 0 a 4 son de mujer y 5 a 9, de hombre. Con varias, cada nombre conserva siempre la misma |
| `enemyCategories` | Los enemigos de esas categorías hablan con esta |

## Terreno (`terrain.json`)

Lo que puede haber en una casilla del mapa de combate.

| Campo | Qué hace |
| --- | --- |
| `symbol` | El carácter con el que se escribe en los mapas. Uno por terreno; el punto es el suelo |
| `blocksMovement` | No se puede pisar |
| `blocksSight` | Corta los disparos y las explosiones que lo crucen |
| `moveCost` | Movimiento que cuesta entrar en la casilla (1 si falta) |
| `disadvantage` | Quien ataca desde ella tira dos veces y se queda con la peor |
| `damage` | Vida que quita por cada casilla pisada y al empezar el turno en ella: `value` o `maxHpRatio` de la vida máxima, lo que sea más, sin pasar de `maxValue` |

Uno nuevo funciona sin tocar código, pero en pantalla sale con un color y su inicial hasta que tenga dibujo en `frontend/src/components/shared/TerrainTile.tsx`.

## Mapas (`maps.json`)

`rows` son las filas del mapa, de 6 a 16, todas igual de largas y de 6 a 16 símbolos; la primera es la de arriba. Si nadie los coloca, los personajes salen en las tres columnas de la izquierda y los enemigos en las tres de la derecha: deja sitio ahí y un camino sin lava entre los dos lados. `npm test` lo comprueba.

```json
{ "id": "river_bridge", "name": "Río con puente", "description": "…", "rows": ["....~~....", "..."] }
```

## Suelos (`floors.json`)

Con qué se pinta el suelo del mapa. Solo es dibujo. `color` es el fondo y `accent`, el de las marcas; que sean apagados, porque encima van nombres. `pattern` es el dibujo: `tufts`, `dots`, `cracks`, `bricks`, `slabs` o `planks`. Los mapas, las zonas y los sitios eligen el suyo con `floor`; en uno generado, el del sitio gana al de la zona.

## Calendario (`calendar.json`)

Un solo elemento: `year`, el año en que empiezan las campañas, y `seasons`, las estaciones en orden, cada una con `name` y `days`.

## Sucesos de viaje (`travel_events.json`)

Lo que puede salirle al grupo por el camino. En cada viaje se evita repetir, y se para tres veces como mucho. El servidor comprueba al arrancar que hay al menos uno para cada zona y forma de viajar.

| Campo | Qué hace |
| --- | --- |
| `text` | Lo que se lee a los jugadores |
| `hint` | Opcional. Nota para el máster |
| `by` | Por dónde van: `road` (camino), `field` (campo a través) o `sea` (barco). Si falta, por tierra |
| `zones` | Ids de `zones.json` en las que puede salir. Si falta, en todas |
| `check` | Opcional. Tirada: `label`, `proficiency`, `stat`, `difficulty`, y `success` y `failure`, lo que ocurre |
| `fight` | Opcional. Dificultad del combate (`easy`, `balanced` o `hard`), con enemigos de ese lugar |
| `site` | Opcional. Dónde se pelea, si no es donde dice el mapa del mundo: `place`, un id de `places.json` (`{ "place": "deck" }`), y, si hace falta, `zone`, uno de `zones.json` |
| `foes` | Opcional. De qué categorías de `enemies.json`, si el texto lo da a entender. Si ahí no hay de esas para el nivel del grupo, vienen de otro sitio |
| `enemies` | Opcional. O solo de estos, por su id en `enemies.json`, en lugar de `foes`: lo que sube del fondo del mar. Pon de todos los niveles, de 1 a 20; lo comprueba `npm test` |

## Salidas tras una derrota (`defeats.json`)

Qué puede pasarle al grupo cuando caen todos. El máster elige una y puede cambiar el texto, los días y el oro.

| Campo | Qué hace |
| --- | --- |
| `description` | Una frase para el máster |
| `text` | Lo que se lee a los jugadores |
| `hint` | Opcional. Nota para el máster, para después |
| `foes` | Tras qué categorías de `enemies.json` encaja. Si falta, tras cualquiera; tiene que haber al menos una sin `foes`, `zones` ni `places` |
| `zones`, `places` | Opcional. Solo encaja si se luchó en una de esas zonas (`zones.json`) o de esos sitios (`places.json`): un naufragio, en `deck` |
| `check` | Opcional. Tirada para seguir: `label`, `proficiency`, `stat`, `difficulty`, `success` y `failure` |
| `recovery` | Con qué parte de la vida y del recurso vuelven en sí, hasta 1 |
| `days` | Días que pasan, de 0 a 90 |
| `goldLoss` | Qué parte de su oro pierde cada uno, de 0 a 1. Se guarda por si lo recuperan |
| `refuge` | `true` = despiertan en el lugar habitado más cercano, si están en el mapa del mundo |

## Mapas generados (`zones.json` y `places.json`)

El máster elige una zona y un sitio, y sale un mapa al azar; si el grupo está en el mapa del mundo, salen de su posición. La zona pone el terreno que hay por allí; el sitio, el tamaño, las paredes y cuánto se nota la zona. Los dos llevan `name`, `description` y `features`, que se colocan en orden: primero las del sitio y luego las de la zona.

| Campo de `places.json` | Qué hace |
| --- | --- |
| `width`, `height` | Casillas que mide, de 6 a 16 |
| `zoneShare` | De 0 (dentro no se nota la zona) a 1 |
| `habitat` | Qué enemigos hay ahí, sea cual sea la zona. Si falta, los de la zona |
| `habitatName` | Opcional. Cómo se llama ese `habitat` en la guía, si no es como el sitio: «Mar» para la cubierta de un barco |

| Campo de cada `features` | Qué hace |
| --- | --- |
| `terrain` | Id de `terrain.json` |
| `shape` | `scatter` (casillas sueltas), `patch` (manchas), `river` (de arriba abajo, con dos pasos), `shore` (el borde de arriba o el de abajo), `rooms` (paredes con puertas), `sides` (casas y callejones arriba y abajo), `edges` (los bordes de arriba y abajo enteros) o `ring` (todo el borde) |
| `amount` | En `scatter` y `patch`, qué parte del mapa ocupa, de 0 a 1 |
| `size` | `[mínimo, máximo]`: casillas de cada mancha, ancho del río o la orilla, o fondo de las casas |
| `rooms` | Cuántas salas |
| `chance` | Con qué probabilidad sale, de 0 a 1 (siempre si falta) |

El generador descarta cada casilla que partiría el mapa, lo llenaría demasiado o dejaría un paso de una sola, así que puede salir algo menos de lo pedido.

## El mundo (`world.json`)

El mapa en el que se coloca al grupo. **Se genera junto con su dibujo**, así que no conviene editarlo a mano: `rows` y los caminos dejarían de coincidir con la imagen. Las distancias van en días a caballo; `x` crece hacia el este e `y`, hacia el sur.

| Campo | Qué es |
| --- | --- |
| `width`, `height` | Lo que mide, en días |
| `territories` | Reinos y regiones: `symbol` (su letra en `rows`), `name`, `people`, `zone` (de `zones.json`: el terreno de sus peleas) y `label` (dónde va su nombre) |
| `places` | Lugares: `kind` (`capital`, `city`, `village`, `hamlet`, `inn`, `tower`, `ruin` o `site`), `territory`, `x`, `y` y, si se quiere, `text`: qué tiene de particular, en una frase. `name` y `text` sí se pueden cambiar a mano; el `id`, no: puede estar en la crónica de alguna partida |
| `routes` | Caminos (`road`) y barcos (`sea`) entre dos lugares: `days` y `path`, por dónde van |
| `seas` | Nombres del mar, con su `angle` |
| `rows` | De quién es cada casilla, de norte a sur, con `cellsPerDay` por unidad: `12.3a` son doce de mar y tres del territorio `a` |

Todo lo que se escriba aquí es público: nada que los jugadores no deban saber.

## La crónica (`figures.json` y `outcomes.json`)

`figures.json`: los personajes y grupos conocidos a los que les puede pasar algo. Los lugares y territorios salen solos de `world.json`, y el máster puede inventarse a otros. **No pongas aquí nada secreto de la biblia del mundo.**

| Campo | Qué hace |
| --- | --- |
| `id` | No lo cambies ni lo quites si ya hay hazañas suyas en alguna partida |
| `name` | Como va en mitad de una frase: `"el rey Rodrik el Joven"` |
| `kind` | `person`, `group`, `place` o `thing` |
| `territory`, `place` | De dónde es, con ids de `world.json` |
| `rules` | Gobierna ese territorio mientras la crónica no diga otra cosa. Uno por territorio |

`outcomes.json`: qué le puede pasar.

| Campo | Qué hace |
| --- | --- |
| `name` | En el desplegable del máster: `"Muere"` |
| `noun` | En los rumores, seguido de «de» y el nombre: `"la muerte"` |
| `kinds` | A qué tipos les puede pasar |
| `ends` | Después no le puede pasar nada más, salvo algo con `restores` |
| `leaves` | Cómo lo deja. Dos partidas que lo dejan igual no chocan (`returns` y `saved` lo dejan a salvo): si no, el mundo público se divide |
| `crowns` | Con esto puede pasar a gobernar un territorio |
| `dethrones` | Si gobernaba, deja de hacerlo |
| `denies` | «Aquí no ha pasado»: lo pone la web al seguir en otra rama y no sale en el desplegable. Solo uno |
| `restores` | Vale aunque lo anterior fuera un final. Cada tipo con un `ends` necesita uno |

En un `deed` de `adventures.json`, `subjectId` lleva el tipo delante: `figure:rodrik`, `place:valtor` o `territory:castrania`.

## Equipo inicial (`classes.json`)

`startingItems` (`[{ "itemId", "quantity" }]`) y `startingGold`. Lo equipable va puesto en su ranura si está libre; el resto, a la mochila. Solo afecta a los personajes nuevos. Todas las clases llevan una poción de vida, y equipo y oro suman unos 190.

## Trasfondos (`backgrounds.json`)

El jugador elige uno al crear el personaje, y antes de confirmar ve con qué empezará.

| Campo | Qué hace |
| --- | --- |
| `name`, `description`, `flavor` | Lo que se lee al elegirlo |
| `statModifiers` | Se suman a los de raza y clase |
| `items` | `[{ "itemId", "quantity" }]` que se añaden al equipo de la clase. Se colocan antes que él: si los dos dan un yelmo, el del trasfondo va puesto y el otro a la mochila |
| `replaceItems` | `[{ "itemId", "with" }]`: si la clase da `itemId`, se cambia por `with`, que debe ir en la misma ranura. Con las demás clases no hace nada |
| `gold` | Se suma al `startingGold` de la clase |
| `advantages`, `disadvantages` | En qué [pericias](#pericias-proficienciesjson) tira con ventaja y en cuáles con desventaja. Todos dan dos y una |

```json
{
  "id": "hunter",
  "name": "Cazador",
  "description": "...",
  "statModifiers": { "dex": 1, "wis": 1 },
  "items": [{ "itemId": "health_potion" }],
  "replaceItems": [{ "itemId": "shortbow", "with": "longbow" }],
  "gold": 20
}
```

Para cambiar un arma usa `replaceItems`, no `items`, y elige otra que use el mismo atributo: un mago con un arma de Fuerza apenas haría daño. Los que vienen con el juego suman 2 puntos de atributo y entre 50 y 75 de oro en objetos y monedas; `npm test` lo comprueba.

## Origen y fe (`origins.json` y `faiths.json`)

De dónde viene el personaje y en qué cree. **Son solo historia**: si algo debe dar ventaja, va en los trasfondos o en los rasgos. Los dos llevan `name`, `region` (agrupa en pantalla) y `description`. Los orígenes, además:

| Campo | Qué hace |
| --- | --- |
| `id` | El de un territorio de `world.json`: así se puede tocar en el mapa. Con otro, solo sale en la lista. Todos los territorios necesitan el suyo |
| `faiths` | Ids de lo que más se cree allí: sale primero al elegir la fe, pero se puede elegir cualquiera |
| `races` | (opcional) De qué razas es la tierra: les sale primero |

Todo esto es público. Cuenta lo que cree la gente, no lo que ocurrió de verdad, y no nombres a quien gobierna: puede cambiar durante las partidas.

## Pericias (`proficiencies.json`)

De qué es cada tirada que pide el máster: Acrobacias, Historia, Persuasión… Cada una lleva `name`, `description` y `stat`, el atributo que suma. `opposedBy`, opcional, es la que se le propone al otro en una tirada enfrentada: al Sigilo, Percepción. En pantalla se llaman «pericias» porque «Habilidades» son las de combate. Los trasfondos y los rasgos dicen en cuáles hay ventaja (dos dados y cuenta el mejor) o desventaja (cuenta el peor).

Una nueva sale sola en los desplegables y en la ficha. `npm test` comprueba que alguna tirada ya escrita la use.

## Personalización (`customization.json`)

Lo que el jugador elige para dar carácter a su personaje, al crearlo o después. Solo los rasgos cambian algo: dan ventaja o desventaja en las tiradas. Cada opción lleva un `type`:

| `type` | Campos propios |
| --- | --- |
| `portrait` | `category` agrupa en pantalla. `path` es el atributo `d` de un SVG de 512×512 de un solo trazado, que se pinta con el color del personaje. `suggestedFor` (opcional) son ids de clase o de raza: salen los primeros, y el primero que tenga la clase es el retrato de quien no ha elegido ninguno. `"npc"` marca el de los NPC a los que el máster no les ha puesto otro |
| `color` | `hex`, claro para que se lea sobre fondo oscuro |
| `title` | `minLevel` (opcional): desde qué nivel se puede elegir. Quien ya lo lleva no lo pierde si baja de nivel. Mejor sin género: "Voluntad de Hierro" |
| `trait` | `description` y `category`, que debe ser `Virtudes`, `Defectos` o `Manías`: cada personaje elige uno de cada. `advantages` y `disadvantages` son ids de [pericias](#pericias-proficienciesjson): una virtud da una ventaja; un defecto, una desventaja, y una manía, una de cada |

```json
{ "id": "title_dragons", "type": "title", "name": "Matadragones", "minLevel": 15 }
```

Los retratos son de [game-icons.net](https://game-icons.net) (Lorc, Delapouite y otros autores), con licencia [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Al usar cualquiera de sus más de 4000 iconos hay que mantener ese crédito, que también sale bajo la lista de retratos.
