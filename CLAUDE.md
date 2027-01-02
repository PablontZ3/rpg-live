# CLAUDE.md — Guía del proyecto RPG Live

Este archivo es para que Claude Code (u otra IA que trabaje sobre este repo) entienda rápido cómo está montado el proyecto, sus convenciones, y dónde mirar antes de tocar nada.

## Qué es esto

Monorepo de una app de rol multijugador en tiempo real:
- `backend/` — NestJS + Prisma/PostgreSQL + Socket.IO + JWT.
- `frontend/` — Next.js (App Router) + TypeScript + Tailwind. Tres interfaces principales: `/player/[code]` (ficha de jugador con mapa), `/master/[code]` (panel de control del DM con mapa), `/lobby` (hub unificado único).
- ~~`/screen/[code]`~~ — **DEPRECATED**: pantalla grande sin actualizaciones, mantenida solo por compatibilidad (ver `frontend/src/app/screen/[code]/DEPRECATED.md`)

Lee primero `README.md` en la raíz — tiene el flujo completo de una partida y por qué está montado así.

La app está publicada en internet y **lo que entra en `main` puede publicarse solo y reiniciar el servidor** (ver "Publicación en internet").

## Punto de entrada unificado

**Todos los usuarios comienzan en `/lobby`** — una única interfaz que muestra:
- **Personajes**: crear/editar/eliminar personajes propios con wizard paso a paso
- **Mis Campañas**: campañas que el usuario ha creado como máster (si tiene alguna)
- **Unirse**: unirse a campañas públicas o por código con un personaje
- **Tus partidas**: volver a las campañas en las que juega (`GET /campaigns/playing`) o abandonarlas

Se abre en Personajes o, para quien dirige y no tiene ninguno, en Mis Campañas.

**No hay registro separado por rol.** Los usuarios nuevos se registran como `PLAYER` por defecto y se auto-promocionan a `MASTER` automáticamente al crear su primera campaña. Un usuario puede ser jugador Y máster con la misma cuenta.

## Convenciones de contenido

Todo lo "de diseño" (razas, clases, enemigos, objetos, habilidades, estados alterados) vive como JSON en `backend/content/*.json`, cargado por `ContentService` (`backend/src/content/content.service.ts`). **Nunca hardcodees datos de juego en el código** — si hace falta un enemigo/habilidad/objeto nuevo, se añade al JSON correspondiente. El motor de combate consulta siempre por `id`, nunca por nombre ni por ifs de tipo. **Un `id` no se repite dentro de su archivo**, ni entre una clase y un enemigo: valdría solo el último (lo comprueban `npm test` y el arranque).

### Contenido actual

| Archivo | Cuántos | Qué |
| --- | --- | --- |
| `classes.json` | 17 | Clases, con equipo inicial y árbol de habilidades |
| `races.json` | 16 | Razas |
| `backgrounds.json` | 24 | Trasfondos: suman atributos, cambian el equipo inicial y dan ventaja o desventaja en las tiradas |
| `proficiencies.json` | 20 | Pericias: de qué es cada tirada que pide el máster, y su atributo |
| `customization.json` | 145 | 77 retratos, 13 colores, 25 títulos, solo narrativos, y 30 rasgos, que dan ventaja o desventaja en las tiradas |
| `origins.json` | 31 | De dónde viene un personaje: los 27 territorios del mapa y cuatro que no salen en él. Solo historia |
| `faiths.json` | 24 | En qué cree. Solo historia |
| `icons.json` | 186 | Dibujo de cada enemigo e invocación (campo `icon`), y el de por defecto |
| `enemies.json` | 185 | 176 enemigos en 10 categorías (Humanoides, Humanos, Bestias, No-muertos, Demonios, Elementales, Dragones, Aberraciones, Plantas, Constructos) y 9 criaturas que invocan los jugadores (categoría Invocaciones) |
| `items.json` | 292 | 102 armas (con 17 escudos y otros objetos de mano secundaria), 50 armaduras (con 21 yelmos), 63 accesorios, 34 consumibles, 21 materiales, 12 objetos de misión y 10 tesoros |
| `skills.json` | 317 | 205 de las clases (166 mejorables y 39 únicas) y 112 solo de enemigos |
| `status_effects.json` | 43 | Estados alterados |
| `shops.json` | 8 | Tiendas que abre el máster |
| `markets.json` | 27 | Qué se vende más barato y qué no se vende en cada territorio |
| `sites.json` | 419 | Los sitios de dentro de las ciudades y los pueblos: posadas, templos, tiendas… |
| `recipes.json` | 69 | Recetas de fabricación |
| `loot.json` | 55 | Botín: 10 categorías y 45 enemigos con ficha propia |
| `adventures.json` | 24 | Aventuras preparadas para el máster, de seis escenas cada una: doce originales (ocho que se encadenan y cuatro sueltas) y una continuación de cada una |
| `companions.json` | 3 | Compañeros para los grupos de uno o dos en las aventuras |
| `voices.json` | 10 | Voces con las que se lee a los NPC y a los enemigos |
| `terrain.json` | 6 | Lo que puede haber en una casilla del mapa: muro, roca, árbol, mueble, agua y lava |
| `maps.json` | 12 | Mapas de combate ya hechos |
| `floors.json` | 10 | Suelos con los que se pinta el mapa: solo dibujo |
| `zones.json` | 10 | Zonas para generar mapas: qué terreno hay en cada una |
| `places.json` | 8 | Tipos de sitio para generar mapas: casa, calle, puente, cubierta de un barco… |
| `world.json` | 1 | El mundo, Velmara: 27 territorios, 176 lugares (110 son pueblos, aldeas, posadas, torres y ruinas), 91 rutas y de quién es cada casilla. Es generado: no se edita a mano |
| `calendar.json` | 1 | El calendario: en qué año empiezan las campañas y las estaciones |
| `travel_events.json` | 59 | Lo que puede salirle al paso al grupo en un viaje, 22 con pelea |
| `defeats.json` | 12 | Qué le pasa al grupo tras perder un combate: tres valen siempre, siete según el enemigo y dos según el sitio (en un barco y en el hielo) |
| `figures.json` | 43 | Personajes y grupos conocidos a los que les pueden pasar cosas en la crónica |
| `outcomes.json` | 12 | Qué les puede pasar: muere, pierde su poder, vuelve… |

El formato de cada archivo está en `backend/content/README.md`. Si añades o quitas contenido, actualiza esta tabla y la de `README.md`.

### Sistema de categorías dinámico

Enemigos y objetos usan el campo `category` para agruparse en el frontend. Añadir una nueva categoría en el JSON funciona sin cambios en el código.

## El motor de combate

`backend/src/combat/` está dividido en servicios especializados sin ciclos de dependencia:
- **`combat.service.ts`** — Fachada que expone métodos públicos al gateway/controller
- **`combat-lifecycle.service.ts`** — Inicio/fin de combate, reparto de XP, detección victoria/derrota, posicionamiento táctico inicial
- **`combat-attack.service.ts`** — Habilidades, ataques básicos, ataques de oportunidad, aplicar daño, snapshots de stats
- **`combat-items.service.ts`** — Consumibles en combate y fuera de él
- **`combat-objectives.service.ts`** — Objetivos del combate y animar desde el suelo
- **`field-healing.service.ts`** — Curar y reanimar con habilidades fuera de combate
- **`combat-log.service.ts`** — Guarda y recupera lo que pasa en cada combate
- **`combat-movement.service.ts`** — Movimiento automático hacia objetivos, movimiento manual, detección de ataques de oportunidad, distancias Manhattan
- **`combat-turn.service.ts`** — Avance de turno, encadenamiento de turnos de IA
- **`status-effects.service.ts`** — Procesamiento de estados alterados (veneno, aturdimiento, daño por turno)
- **`enemy-ai.service.ts`** — Turnos de la IA: enemigos, criaturas invocadas y NPC que no lleva el máster
- **`enemy-ai.ts`** — Registro de comportamientos puros (a quién ataca cada `behavior`, quién guarda la distancia y quién cuida de los suyos; la tabla está en `backend/content/README.md`)

**El combate se lee una vez por acción** (`combat.field.ts:loadField`) y se pasa a los servicios como `Field`; quien cambia algo lo cambia también ahí. No leas a los participantes de uno en uno: eran cientos de consultas por turno, y Render tiene muy poca CPU. Si se recorren para elegir o repartir algo, usa `inReadingOrder`, porque el orden decide los desempates.

Principio de diseño clave: **las fórmulas puras viven en `combat.formulas.ts`** (sin NestJS, sin Prisma, solo matemáticas — `abilityModifier`, `rollAttack`, `rollWeaponDamage`, `cumulativeXpForLevel`, `maxResource`...). También son puros `combat.grid.ts` (mapa), `combat.terrain.ts` (terreno), `combat.sides.ts` (bandos), `combat.skills.ts`, `combat.status.ts`, `combat.items.ts`, `combat.objectives.ts` y `combat.log.ts`. Los servicios orquestan (leen/escriben DB, deciden turnos); las fórmulas calculan. No mezclar las dos cosas en el mismo archivo.

## Sistema de combate: reglas de diseño ya decididas (no las reinventes)

- **Todo se resuelve con d20 + modificador de atributo vs Armadura** (estilo D&D clásico), no con un sistema de porcentajes. `Armadura = 10 + protección + estados`, donde protección es modificador de defensa + armadura equipada: los 5 primeros puntos cuentan enteros y, del resto, uno de cada 4 (`effectiveProtection`). Sin ese recorte, con armadura pesada solo se acierta con un 20 natural.
- Los hechizos (`school: "magic"`) van contra la defensa mágica (`magicalDefense`: Sabiduría y equipo mágico), no contra la Armadura; `defenseType` lo dice en cada tirada
- **La Armadura SOLO decide si el ataque impacta.** Una vez que impacta, no resta nada al daño. Lo único que lo cambia son los multiplicadores, los estados (`damageTakenMultiplier`, `absorb`) y el aguante.
- **Dos tipos de habilidad**: `damageSource: "weapon"` (usa el arma equipada + dado extra propio) y `damageSource: "stat"` (solo característica + dado propio, ej. hechizos). Ver cualquier entrada de `content/skills.json` para el patrón exacto.
- **Un crítico hace x1,5 de daño y tiene dos causas**: el 20 natural y una probabilidad que sale de la Destreza (`critChance`). El registro dice cuál ha sido (`critReason`), con todos los multiplicadores
- **El arma decide el alcance** (`equipable.range` en `items.json`): un arco dispara a 6 casillas sin acercarse
- **El movimiento en combate tiene dos modalidades**:
  - **Automático**: Al atacar, el sistema acerca al atacante si puede llegar; si no llega, informa "fuera de alcance", no se mueve y NO gasta el turno. Si para llegar tuviera que alejarse de un enemigo adyacente, se rechaza y se le explica
  - **Se anda casilla a casilla rodeando a quien está en pie** (`combat.grid.ts`); por encima de un personaje caído que aún tira para levantarse se pasa, pero no se acaba. Los demás caídos no estorban (`combat.sides.ts:holdsCell`): dos en una puerta dejaban el combate sin fin. Quien vuelve en pie con su casilla ocupada sale en la libre más cercana (`makeRoom`). `frontend/src/lib/grid.ts` replica ese cálculo para iluminar las casillas alcanzables: si cambia uno, cambia el otro
  - **Manual**: Durante tu turno, puedes hacer clic en una celda del mapa para moverte manualmente (solo en celdas vacías, dentro de tu rango de movimiento).
- **Ataques de oportunidad**: Cuando un personaje se mueve alejándose de un enemigo adyacente (distancia Manhattan ≤1 antes, >1 después), el enemigo ejecuta un ataque gratuito (sin gastar su turno). El jugador recibe un diálogo de confirmación antes de provocarlo.
- **La puntería de un enemigo es `accuracy`** en `enemies.json`: se suma a sus tiradas y crece con su nivel.
- **El `damage` de un enemigo es su golpe máximo**: tira `2d{damage/2}` (con 12, 2d6). Con una probabilidad del 35 % (`skillChance` en `enemies.json` la cambia) usa una habilidad de su ficha que en ese momento sirva de algo; el resto de veces, ataque básico.
- **Todo lo que hace una habilidad está en `skills.json`**: `target`, `area` y la lista `effects` (estados, curas, invocaciones...). Lo que hace un estado está en `status_effects.json`. El formato completo está en `backend/content/README.md`. El backend avisa al arrancar de las habilidades mal escritas. No añadas ids de contenido en el código: si falta un tipo de efecto, añádelo de forma genérica en `combat.skills.ts` y `combat-attack.service.ts`.
- **Los estados duran N turnos de quien los lleva**, se renuevan en vez de acumularse y se borran al acabar el combate. Para aplicarlos desde otro módulo, usa `applyStatusEffect` (`status-effects.util.ts`).
- **El máster pone y quita estados** con `dm_set_status` (turnos justos; 0 lo quita). En pantalla, `StatusEditor`
- **Defenderse y proteger** (`guard`, acción principal): defenderse pone el estado marcado con `defendAction` en `status_effects.json`; proteger coloca al actor junto a un aliado (`CombatParticipant.guardedById`) y se lleva los golpes que le dirijan, salvo los de área (`combat-attack.service.ts:interceptedBy`). Los dos duran hasta su próximo turno. La IA no los usa
- **Tirada de salvación** (`combat.death.ts`): un personaje a 0 tira 1d20 solo, al llegar su turno. Tres éxitos o un 20 lo levantan con el 10 % de la vida y actúa a partir del turno siguiente; tres fallos y solo lo levanta otro. No hay en los combates entre jugadores, y si caen todos sigue siendo derrota
- **Aguante** (`combat.formulas.ts:endure`): cuando un personaje ha perdido media vida desde su último turno (`CombatParticipant.damageSinceTurn`), lo que le quiten de más cuenta la mitad. Entre jugadores no se aplica
- **Animar** (`cheer`): quien ha fallado las tres salvaciones puede dar, una vez por ronda y sin esperar su turno, el estado marcado con `cheerAction`
- **El máster cambia de casilla a cualquiera** con `dm_move`, en cualquier turno: no gasta movimiento ni provoca ataques. La lava sí quema. En pantalla, bajo el mapa (`freeCells` en `lib/grid.ts`)
- **Una habilidad que solo cura se rechaza sin gastar nada** si nadie de los que alcanza ha perdido vida (`combat-attack.service.ts:assertHealsSomeone`)
- **Rendirse o huir** (`dm_enemy_leaves`): lo decide el máster y no se deshace. El enemigo cuenta como vencido (da XP; botín solo si se rinde), sale del mapa con `leftAs` y recupera su vida al acabar el combate
- **Retirarse** (`retreat`): un jugador en su turno, con la acción principal y sin enemigos al lado (`assertCanRetreat`); el máster saca a cualquier personaje o NPC cuando quiera. Se borra su fila de `CombatParticipant` (`combat-lifecycle.service.ts:retreat`), así que conserva su vida, no gana experiencia y puede volver como refuerzo. Sin ningún personaje, el combate se cierra sin vencedor; si los que quedan han caído, es derrota. En un duelo no se puede
- **Cuenta atrás** (`Combat.countdown`, `combat.objectives.ts:Countdown`): qué ocurre y al empezar qué ronda. Solo avisa, una vez; el efecto lo hace el máster. En pantalla, `CombatCountdown` y `countdown-form.tsx`
- **Objetivos** (`Combat.objectives`, reglas en `combat.objectives.ts`): los pone el máster, y cada intento gasta la acción principal. Cumplirlos no acaba el combate
- **Bandos**: `isPartySide` (`combat.sides.ts`). Las criaturas invocadas por un jugador son `EnemyInstance` con `isAlly`; las invocadas no dan XP y desaparecen al acabar el combate.
- **Vida oculta** (`Campaign.hideEnemyHp`): los jugadores leen cómo está un enemigo (`lib/combat.ts:healthText`) y no su vida. Solo cambia la pantalla: el servidor la sigue mandando. En la del jugador, escribe la vida de un participante con `useHealthText`, nunca con `currentHp`
- **Se puede atacar a cualquiera menos a uno mismo**, también a un aliado (`combat.sides.ts:canStrike`), y la pantalla pide confirmación (`FriendlyFireDialog`). Un aliado solo recibe si es el objetivo elegido: las áreas, la IA y los ataques de oportunidad siguen yendo contra el enemigo (`isFoe`)
- **El objetivo se elige en un desplegable** (`TargetSelect`) o tocándolo en el mapa (`CombatGrid.onPick`), con el enemigo más cercano por defecto
- **Una habilidad de área se enseña antes de usarla**: el botón dice el tamaño y a quién más alcanza, y `AreaPreviewDialog` ilumina las casillas y pide confirmar. `frontend/src/lib/combat.ts:alsoStruck` replica a quién golpea `resolveDamageSkill`: si cambia uno, cambia el otro. Las de `area: "all"` se usan sin ese paso
- **La Velocidad del equipo cuenta** en la iniciativa y el movimiento: usa `equippedEffects` (`stats.spd` y `movement`), nunca `character.spd`
- **Se mueven la mitad de su Velocidad** (`combat.formulas.ts:movementFor`, replicada en `frontend/src/lib/stats.ts`), también los enemigos: con la Velocidad entera se llegaba a cualquiera en la primera ronda. Las clases de cuerpo a cuerpo tienen una casilla más (`movementBonus` en `classes.json`), porque son las que más turnos pierden acercándose
- **Lo pesado** (`equipable.heavy`) lo puede llevar cualquiera, pero a las clases sin `heavyArmor` les quita 1 casilla y 1 de puntería (`BURDEN`, replicado en `BURDEN_TEXT` de `frontend/src/lib/itemComparison.ts`), lleven una pieza o varias
- **La vida máxima es por clase y nivel**, no una fórmula genérica: cada clase define `baseHp`/`hpPerLevel` en `content/classes.json`, más el modificador de Constitución.
- **Toda la XP pasa por `characters.service.ts:dmAdjustXp`** (máster, misiones y victorias), que al subir de nivel da los puntos y suma la vida y el recurso que gana el máximo, sin curar lo demás: una misión no debe valer por un descanso largo. No levanta a un caído. La recompensa de una misión se entrega una sola vez aunque se reabra (`Quest.rewardGranted`).
- **Cada punto gastado se anota con el nivel que lo dio** (`PointSpend`, reglas en `characters/points.rules.ts`), empezando por el nivel más bajo con puntos sin gastar. Bajar de nivel deshace justo lo de los niveles perdidos, atributos y rangos de habilidad, y al volver a subir se reparten de nuevo. Todo lo que gaste o devuelva puntos debe escribir ahí. Los personajes anteriores (`pointsTracked: false`) reciben un historial aproximado al arrancar (`guessed`). Se ve en `PointHistory`, en la ficha del jugador y en la del máster
- **Reiniciar puntos** (`resetPoints`): el jugador recupera todos los gastados. Solo fuera de combate y con vida y recurso al máximo; si no, serviría para curarse
- **Descanso del grupo** (`POST /campaigns/:id/rest`, reglas en `characters/rest.rules.ts`): el corto devuelve la mitad y no levanta a los caídos; el largo lo devuelve todo, los levanta y hace pasar los días que diga el máster. También a los NPC. No se puede en combate
- **Dar experiencia, oro y objetos a todo el grupo** (`POST /campaigns/:id/award`, `PartyAward`): lo recibe quien está presente, igual que una misión, y sale en la narración
- **Los atributos no se reparten en pleno combate** (`allocateStatPoint`): subir Constitución curaría
- **El modificador de atributo se frena por encima de 20** (+1 cada 4 puntos): los atributos no tienen tope y sin eso, a nivel 20, el principal acertaría siempre
- **Los estados que quitan el turno no se encadenan** (`thenImmune` en `status_effects.json`), y el veneno y similares crecen con la vida máxima, con tope
- **La fuerza de los enemigos sale de su `level`**, y su `xpReward`, de cuánto aportan a un combate de ese nivel. La cuenta para repartir enemigos está en `backend/content/README.md`
- **Para medir el equilibrio**, `npm run balance` juega miles de combates con el motor real en memoria. Junta muchos cambios antes de medir; no lo ejecutes por cada uno
- **La XP es acumulativa de verdad** (nunca se resetea a 0 al subir de nivel): `cumulativeXpForLevel(nivel) = 100 × (nivel−1)²`.

## Sistema de combate táctico

El combate se desarrolla en un mapa de cuadrícula:
- **Tamaño**: 10×10 celdas sin terreno; con él, lo que midan sus filas, de 6 a 16 por lado (`Ground.width` y `height`: no escribas un 10). No cambia en mitad del combate. Distancia Manhattan (en diagonal son 2). `Campaign.mapWidth`/`mapHeight` solo los usa la Pantalla General, obsoleta
- **Posicionamiento inicial**: El master puede colocar personajes y enemigos antes de iniciar combate (opcional, si no se usa hay auto-posicionamiento: personajes en las tres columnas de la izquierda, enemigos en las tres de la derecha)
- **Schema**: `CombatParticipant.posX` y `CombatParticipant.posY` (Int?) son la ÚNICA posición en combate; las de `Character`, `EnemyInstance` y `NpcInstance` no intervienen (la geometría pura está en `combat.grid.ts`)
- **Terreno** (`Combat.terrain`: filas de símbolos, `null` = llano de 10×10; qué hace cada uno está en `terrain.json`): lo elige o lo pinta el máster (`TerrainPicker`) al preparar el combate. En mitad de él solo cambia por un suceso de la historia (`dm_set_terrain`, con `event` obligatorio: qué ocurre), y a cada jugador que lucha le sale `TerrainChangeNotice` con las casillas que cambian. Reglas en `combat.terrain.ts:Ground`, que se crea con `groundOf` y lleva dentro lo que ese combatiente ignora (`ignoresTerrain` en `enemies.json`). `frontend/src/lib/terrain.ts` la replica: si cambia una, cambia la otra
  - Los muros cortan el paso, los disparos y las áreas con radio (no las de `area: "all"`). Se busca siempre el camino que menos quema de los que llegan
  - A un jugador no se le lleva nunca por la lava al atacar, y si toca una casilla que la cruza se le pregunta. La IA solo la cruza si no hay otro camino, y sale del agua y de la lava antes de atacar si puede
  - La IA solo elige entre aquellos a los que llega ese turno, también en llano (`enemy-ai.service.ts:withinReach`): el daño de los jefes cuenta con que no pierden golpes
  - El daño pasa por `combat-attack.service.ts:handleTerrainHarm` (evento interno `combat.terrainHarm`), que resuelve caídas y final del combate
- **Suelo** (`Combat.floor`, id de `floors.json`; `null` = liso): solo es dibujo. Lo pone la zona o el sitio al generar, y el máster lo cambia en `TerrainPicker`. Lo dibuja `CellBackground`
- **Mapas generados** (`combat.mapgen.ts`, `GET /encounters/map`; en pantalla, `map-generator.tsx`): la zona (`zones.json`) pone el terreno y el sitio (`places.json`), el tamaño, las paredes y cuánto entra de la zona
  - La misma semilla da siempre el mismo mapa. Con el grupo en el mapa del mundo, la zona, el sitio y la semilla salen de su posición; «Otro mapa» es al azar. Cambiar el generador o esos JSON cambia los mapas de cada semilla
  - Nunca deja un paso de una sola casilla (`hasBottleneck`): un personaje caído ahí separaría a los que quedan hasta que dejara de tirar para levantarse. `npm test` lo comprueba con todas las combinaciones
- **Movimiento manual**: Click en celda vacía durante tu turno (valida distancia vs `movementLeft`)
- **Detección de oportunidades**: `combat-movement.service.ts:manualMove` busca enemigos adyacentes antes del movimiento y ejecuta ataques si te alejas
- **Visualización**: Componente `CombatGrid` (`frontend/src/components/shared/CombatGrid.tsx`) muestra el mapa con el dibujo de cada uno (`ParticipantIcon`) y, en la esquina, el símbolo de su bando: ◆ NPC y criaturas aliadas, ▲ enemigos, nada en los personajes. Los caídos salen en gris con ✕. Como solo caben unas letras, `lib/combat.ts:mapNames` quita lo que comparten dos nombres («Eco de Lúcia» y «Eco de Kesh»)

## Varios jugadores a la vez

- **Toda acción nueva que lea, decida y escriba pasa por `GameLockService`** (`backend/src/realtime/game-lock.service.ts`): `campaign(id, ...)` para lo de una campaña o su combate, `characters([ids], ...)` para lo de un personaje, que espera también a sus campañas. Se pide en el gateway, en el controlador o en `CampaignsService`, nunca en los servicios de dentro: no es reentrante y se quedaría esperándose. Las comprobaciones que dependen del estado van dentro
- La difusión por socket va dentro de la misma cola, para que nadie reciba un estado viejo después de uno nuevo
- La cola vive en memoria: vale con un solo proceso de backend, igual que las salas de Socket.IO
- `end_turn` lleva `participantId` y `round`: si ese turno ya pasó, se ignora (`isStaleTurn`)
- **Quién está presente lo decide `RoomService.isPresent`**: conectado, o ido hace menos de `ABSENT_AFTER_SECONDS` (60 si no se define). Un ausente no recibe la XP de batallas ni misiones, que se reparte entre los presentes, y su turno pasa solo si hay otro jugador en pie y conectado
  - En su turno se usa `RoomService.keepsTurn`, que suma los cortes seguidos: entrar y salir sin parar no lo retiene. La suma se olvida tras ese mismo tiempo conectado, o al gastarse
  - Si al acabar un combate no está ninguno de los que luchaban, la experiencia es de todos (`combat.log.ts:xpReceivers`): se les suma en el momento y la ven al volver
- El máster mete en un combate en curso a quien llega con `add_to_combat`: un personaje, NPC (`npcIds`) o enemigos ya colocados (`enemyInstanceIds`). Actúan los últimos de la ronda; los enemigos entran por el borde (`combat.grid.ts:cellToEnter`). En pantalla, `reinforcements.tsx`, que antes los coloca con `/encounters/place`
- **Un NPC del máster** se juega solo si el máster lleva ausente más de ese margen y hay un jugador esperando (`combat-turn.service.ts:isPlayedByAi`)
- **Si el servidor se para a mitad de un combate**, sigue al volver alguien. `Combat.turnStarted` dice si el turno actual ya había repuesto acciones y aplicado estados, para no repetirlos; `CampaignMember.leftAt` recuerda quién faltaba. Lo comprueba `combat.gateway.ts:unblockTurn` cada vez que alguien entra o sale, y lo reintenta si falla la base de datos
- La XP de una victoria se entrega en la misma transacción que cierra el combate, y la de una misión en la que la completa (`characters.service.ts:grantXp`; `announceXp` avisa después). Lo que deba ocurrir todo o nada va así
- **Peticiones repetidas**: cada petición del frontend que cambia algo lleva `Idempotency-Key` (`lib/api.ts:sendOnce`). Si la red se corta al recibir la respuesta, se repite con la misma clave y `common/idempotency.interceptor.ts` contesta lo de la primera vez sin hacerlo otra vez
- Un combate activo por campaña, y un personaje en un solo combate aunque juegue en varias
- Frontend: `useOnce` evita que un doble toque cree dos veces lo mismo. Ni él ni `useAction` dejan repetir antes de lo que dura un doble clic (`lib/doubleClick.ts`), aunque el servidor ya haya contestado; en `send`, `TOLD_ONCE` hace lo mismo con la narración y las tiradas pedidas. En `useCampaignSocket` los envíos usan `send`, que no guarda nada para después si no hay conexión. Al volver de un corte se piden otra vez la campaña y el chat

## El mapa del mundo

- `content/world.json` y el dibujo (`frontend/src/assets/velmara.webp`, sin nombres ni caminos: los pone la web encima) salen del mismo generador, que no está en el repositorio. Si cambia uno, cambian los dos. **El repositorio es público: lo que la biblia del mundo marca como secreto no se escribe en ningún archivo de aquí**
- Una unidad es un día a caballo; `x` crece hacia el este e `y`, hacia el sur. La altura (`z`) va aparte: 0, -1 bajo tierra y 1 en un piso alto
- Reglas puras en `world/world.rules.ts` (`World`): qué hay en cada punto (`describe`), con qué zona y sitio se pelea ahí, y el viaje más corto por caminos, campo a través y en barco (`journey`). A menos de 0,6 de un lugar se está justo en él (`settle`), para que al volver sea el mismo punto
- **Los pueblos** y demás sitios pequeños son los `places` que no son `capital` ni `city`. De ellos no sale ninguna ruta: se llega como a un punto cualquiera (`World.journey`), y por eso no alargan los viajes ni cambian los días entre ciudades
- **Qué hay dentro de cada lugar** (`sites.json`, `world/sites.rules.ts`): en pantalla, `PlaceSites`, al que el máster le pone los botones de contar y abrir la tienda. Ni los sitios ni las descripciones nombran a quien gobierna, porque cambia en cada rama. Los lugares de los másteres no tienen sitios
- **Lugares de los másteres** (`CampaignPlace`, `campaigns/places.service.ts`): los ve solo su campaña o, si juega en el mundo público y su máster lo comparte, las de su rama (`CampaignPlace.branches`, que `split` y `settle` llevan igual que `Deed.branches`). Con lugares compartidos no se cambia de mundo ni de rama. Cualquier cosa de una campaña que mire el mapa usa `PlacesService.worldOf` (o `seenBy`), nunca `WorldService.world`. Van en `GameLockService.chronicle`. La web los pide con `usePlaces` al cambiar `campaign.placesKey`, y `useWorld` los junta con el catálogo. A otras partidas no se les dice de quién son
- `Campaign.worldX`, `worldY` y `worldZ` (`null` = sin colocar) solo los cambia `campaigns/position.service.ts`: colocar, viajar o quitar del mapa, solo el máster, nunca en combate ni con la campaña terminada. Viajar se narra y cierra la tienda abierta; colocar, no, salvo que la tienda sea de la ciudad que dejan. Es una sola posición para todo el grupo, también con dos escenas. A la web le llega como `campaign.position`, ya con su texto
- **Viajar gasta días** (`Campaign.days`), justo los que se cuentan (`journeyDays`), y, si el máster lo marca, descansan (`rests`) y puede salirles algo al paso (`encounters`). Qué día y qué suceso lo deciden las reglas puras de `world/travel.rules.ts`; el grupo se para ahí, y lo que falta queda en `Campaign.journey`, que solo recibe el máster. Paran `MAX_INCIDENTS` veces como mucho por viaje. Colocar al grupo en otro punto lo borra; cambiar de altura, no. En pantalla, `journey-box.tsx`
- **El calendario** (`calendar.json`, `world/calendar.rules.ts`): los días pasan solo por `TimeService.pass` (viajes y descansos largos, que duran los días que elija el máster), que además los apunta en `DayPassed` con su momento de verdad, porque de ahí salen las noticias. A la web le llega ya escrito, como `campaign.date`
- **El mapa de pelea de cada punto** (`GET /campaigns/:id/battlefield`): el del último combate que hubo ahí (`Combat.worldX…`, `mapZone`, `mapPlace`, `terrain`) o, si no hubo, uno generado que en ese punto sale siempre igual. Con un suceso del viaje sin resolver, el del `site` de ese suceso (`travel_events.json`). Un suceso con `enemies` solo saca a esos (`among` en `/encounters/propose`): bajo el hielo no hay osos. `EncounterModal` lo pone de entrada; el de la escena de una aventura va por delante
- `at`, en las aventuras, es dónde pasan: `AdventurePlace` ofrece llevar allí al grupo
- En pantalla, `WorldMap` (compartido; se mueve y se amplía, y enseña más nombres cuanto más cerca), `master/[code]/world-panel.tsx` (con `place-form.tsx`) y la pestaña Mundo del jugador, que no sale en combate

## La crónica: mundo público o privado

- `Campaign.sharedWorld`: `true` = mundo público, compartido por todas las que lo son; `false` = uno solo para esa campaña. No tiene que ver con `visibility`, que es quién puede unirse. Se elige al crearla y no cambia si la crónica ya tiene algo (`changeWorld`)
- **`Deed` es la ficha de una hazaña**: a quién (`subjectId`), qué (`outcomeId`), dónde y quién estuvo, como era ese día. Con el mismo `subjectId` se sabe si dos partidas chocan. Reglas puras en `world/chronicle.rules.ts`; lo demás, en `campaigns/chronicle.service.ts`
- **Nada cambia una partida por sí solo**: cada hazaña la da por hecha su máster y cada noticia la cuenta el suyo (`tell`, que la guarda en `DeedNews`). Después de un desenlace con `ends`, solo vale otro con `restores`
- La noticia corre 3 unidades del mapa por día de la partida mientras juega, y 5 por hora de verdad mientras no (`newsReach`), para que al volver haya novedades. A 30 o menos llega con nombres; más lejos, como un rumor que describe a los personajes. Sin saber la distancia, rumor inmediato
- **A otras partidas nunca les llega la campaña ni la cuenta de nadie.** El jugador ve solo lo suyo y lo que le han contado; el máster, además, qué personajes de una noticia son de alguien de su mesa (`knownHere`)
- Las hazañas públicas sobreviven a su campaña (`campaignId` queda `null`); las privadas se borran con ella
- **Las ramas del mundo público** (`world/branches.rules.ts`, puro, y `campaigns/branches.service.ts`): `Campaign.branchId` dice en cuál juega (`main`, el mundo original, no tiene fila en `Branch`) y `Deed.branches`, en cuáles ha pasado cada hazaña. Para leer lo que ve una campaña, usa siempre `worldScope`
  - Se separan solo cuando el máster apunta algo que choca con lo que otra partida ha hecho desde que esta juega (`Campaign.playingSince`, `play-sessions.service.ts`) y no ha contado. `record` no apunta nada: devuelve `clash`, y el máster contesta si pasó después (`after`) o en su lugar (`instead`). Lo de antes de sentarse a jugar es el pasado
  - La rama nueva se queda sin lo que choca y sin lo que esas mismas partidas hicieron después (`withConsequences`): puede venir de ahí, como la sucesora de un rey que aquí sigue vivo. Vale para `instead` y para `deny`
  - Chocan si alguien acaba distinto (`leaves` en `outcomes.json`) o si un territorio tiene dos gobernantes nuevos. Todo cambio en la crónica pública llama a `settle`, que une las que ya no chocan y avisa solo a los másteres de la rama que deja de existir (un `GameEvent` `SYSTEM` con `recipientIds`)
  - Al unirse pueden juntarse dos finales del mismo (`afterlives`): el que no puede ser, como salvarse después de muerto, no se enseña, y el que acaba igual llega como otra versión y no se puede dejar fuera con `deny`
  - Al unirse, si una rama tenía el trono vacío y la otra no, la coronación que ya no cuenta pasa de `Deed.rulesId` a `Deed.ruledId`: así no vuelve a salir el gobernante de siempre
  - `Campaign.awaySince` es cuándo lo dejaron la última vez: de ahí sale «Mientras no jugabais» y lo que `deny` puede dejar fuera de su historia
  - Quién gobierna cada territorio sale de `rulerOf`: el último que subió al trono en esa rama (`Deed.rulesId`) o, si no, el de `figures.json` (`rules`). Un gobernante nuevo no le sale al máster hasta que la noticia llega a donde está el grupo, ni a los jugadores hasta que se la cuenta
  - `GET /chronicle/branches/:id` (`BranchesService.story`) cuenta una rama a quien va a elegirla: qué se decidió en ella y no en las demás (`decisionsOf`), sus últimas 100 hazañas y quién gobierna. La ve cualquiera con cuenta y sin esperar a que lleguen las noticias; nunca dice de qué partida ni de qué personajes es cada cosa
  - En pantalla, `BranchTree` (al crear la campaña y en la crónica del máster; las que no juega nadie, plegadas), con `BranchStory` dentro de cada rama y en «Unirse», y `RulerLine`
- Todo cambio va en `GameLockService.chronicle`, que además pone en fila a las campañas del mundo público
- `quest.deed`, en las aventuras, es la hazaña que se propone al completar esa misión
- En pantalla, `master/[code]/chronicle-panel.tsx` y `player/[code]/chronicle-tab.tsx`, con `useChronicle`

## Encuentros guardados

- `SavedEncounter` es del máster, no de la campaña: guarda `enemyId` y, solo si se lo puso él, el nombre (`campaigns/encounters.service.ts`, `/encounters`). Al colocarlo salen con toda la vida y marcados para el combate
- A un enemigo que está luchando no se le cambia el nombre ni se le quita; "Quitar todos" lo respeta
- Los números de los repetidos (Goblin 2), también entre las invocaciones, salen de `campaigns/enemy-names.ts`; los vencidos en combates ya acabados no cuentan (`ON_STAGE`). En pantalla, `encounter-enemies.tsx`
- **Dificultad según el grupo** (`campaigns/encounter.rules.ts`): compara lo que suma el `xpReward` de los enemigos con `jugadores × 100 × (2 × nivel − 1) ÷ 6` (el doble a nivel 1), por `0,6 + 0,4 × parte de vida que les queda` (`healthFactor`, medido con el simulador). `/encounters/propose` busca enemigos de una categoría para esa cuenta, mezclando hasta cuatro tipos y dos curanderos (`behavior: "support"`) y sin enemigos por debajo de la mitad del nivel del grupo si hay tres tipos a su altura, sin colocarlos, y `/encounters/place` los coloca. Con `zone` y `place` solo salen los que viven ahí (`habitats` en `enemies.json`, `encounter.rules.ts:habitatOf`; en la cubierta de un barco, los de `sea`): es lo que propone de entrada, «Los de por aquí», si se sabe dónde pelean. `frontend/src/lib/encounters.ts` replica la estimación: si cambia uno, cambia el otro. En pantalla, `encounter-proposal.tsx`

## Aventuras preparadas

- `content/adventures.json`: historias por escenas (texto, nota del máster, personajes, decisión, tirada, misión, recompensa, tienda y combate). En pantalla, `master/[code]/adventure-panel.tsx`. Usa los mismos eventos y peticiones que hacerlo a mano
- El combate de una escena es una dificultad y una lista de enemigos posibles; `/encounters/propose` elige cuántos con `enemyIds` y `leaderId`, y `EncounterModal` se abre con ellos marcados (`placedEnemies`)
- **Las decisiones y tiradas cambian escenas** con `changes`, `onSuccess` y `onFailure` (`SceneChange`): dificultad, ventaja de iniciativa, saltarse el combate o texto añadido. Lo calcula `lib/adventures.ts:changesIn`. Si los dos bandos ganan la ventaja, se anula (`advantageIn`)
- **Las que llevan `players` van sueltas**: fuera de la cadena, y para ese número de jugadores («El velatorio de Casilda», para uno o dos; «El torneo de la espada prestada», con duelos; «El faro que se fue», en el mar, desde dos; «La carta más lenta», de nivel 15 a 18, desde dos). Una escena con `duel` abre el encuentro «Entre jugadores» con sus reglas puestas
- **Cada una tiene su continuación** (`after`): lo que se juega en un mundo donde la original ya ocurrió. Solo trae la historia; niveles, sitio, combates, mapas y recompensas los hereda al cargarse (`adventures.rules.ts:withSequels`). Quien lea `adventures.json` sin pasar por `ContentService` debe usar `withSequels` o saltárselas
  - La web propone la que toca según la crónica (`lib/adventures.ts:alreadyHappened`) o las misiones de la campaña, y el máster puede elegir la otra
  - Su texto vale para cualquier final de la original, y no dice quién la vivió («alguien»). Su `deed` es de otra persona, para saber cuál de las dos ha pasado ya
- **Las otras ocho se encadenan**: la experiencia de la misión y las recompensas de escena, sin contar los combates, deja al grupo con nivel para la siguiente (`chainLevels`, lo comprueba `npm test`)
- De entrada tira quien más fácil lo tiene, contando su ventaja (`usualRollers`), o todos con `everyone`. `lifeLost` pone el botón que quita vida a quien falla
- El máster elige en la escena quién tira y con qué dificultad se prepara el combate. Al prepararlo otra vez se quitan los enemigos de la anterior
- **Cada escena con combate o duelo lleva su mapa dibujado** (`map`: filas como las de `maps.json`, suelo, y la zona y el sitio con que se genera otro parecido). `EncounterModal` lo pone de entrada (`sceneMap`) y el máster puede cambiarlo. `npm test` comprueba que no falta, que no tiene pasos de una casilla y que nadie sale en el agua ni en la lava; `npm run balance … aventuras` juega esos combates en su mapa
- **Que una nota (`hint`) pida solo lo que se puede hacer desde la pantalla**, con el nombre real del botón, y que el combate más duro lo gane un grupo novato del nivel mínimo (`npm run balance … novatos`): el simulador se construye mejor que mucha gente
- Por dónde va el máster y qué ha pasado en cada escena se guarda en `Campaign.adventure` (`campaigns/adventure.rules.ts`, `PUT /campaigns/:id/adventure`), y solo lo recibe él. Lo lee y escribe `useAdventureProgress`; `rev` decide cuál es más nuevo. `lib/adventures.ts` saca los resultados de las decisiones, tiradas y combates, y con ellos el resumen final
- **Con uno o dos jugadores**, las escenas con combate ofrecen crear compañeros (`content/companions.json`, NPC que juegan solos) hasta ser tres. Su fuerza sale del nivel del grupo (`lib/companions.ts`), se actualiza al preparar cada combate, y salen ya marcados
- El desplegable propone la primera que va con el nivel del grupo y cuya misión no se ha completado en esa campaña
- `npm test` comprueba que cada combate sale con su dificultad para tres, cinco y siete jugadores en los dos extremos de `levels`

## Combates entre jugadores

- El máster los prepara en el mismo constructor de encuentros (`master/[code]/pvp-setup.tsx`): todos contra todos o por equipos, y las reglas (a muerte, objetos, experiencia para cada ganador). Sin enemigos ni NPC
- `Combat.pvp` guarda las reglas (`combat.pvp.ts:PvpRules`; `null` = combate normal) y `CombatParticipant.team`, el equipo. En todos contra todos cada uno es su propio equipo
- **Quién va con quién lo decide siempre `combat.sides.ts:sameSide`** (réplica en `frontend/src/lib/combat.ts`), no `isPartySide`: de ahí salen áreas, curas, ataques de oportunidad, objetos e IA de las invocaciones
- Con `firstBlood` acaba en cuanto alguien pierde vida (`combat.sides.ts:teamsAhead`): pierde su equipo y ganan los demás, que pueden ser varios. No se junta con `lethal`
- Acaba (`outcome: 'pvp'`) cuando queda un equipo con algún personaje en pie. Si no es a muerte, todos recuperan la vida y el recurso con que entraron (`startHp`, `startMp`), también si lo cierra el máster o borra la campaña (`duel.util.ts:restoreDuelists`). A muerte, nadie recupera nada y los caídos se quedan a 0; el personaje nunca se borra
- Nadie entra en uno ya empezado

## Dos escenas a la vez

- El máster separa al grupo con `POST /campaigns/:id/scenes` (`SplitParty`). Quien se va lleva el nombre de la otra escena en `CampaignMember.scene`; `null` es la principal. Reglas puras en `campaigns/scenes.ts`
- La narración (`audience`), el canal Grupo, los dados de los jugadores y las tiradas pedidas (`sceneIdsOf`) llegan solo a una escena. Cada `GameEvent`, `ChatMessage`, `DiceRoll` y `AbilityCheck` guarda a quién le llegó (`recipientIds`; vacío = a todos), y eso filtra también el historial (`receivedBy`). Se difunde con `RoomService.emitToAudience`
- Sigue habiendo un combate por campaña, y quien lucha en él no puede irse a la otra escena (`splitParty`). A quien está en la otra escena no le afecta (`AccessService.isFightElsewhere`, replicada en `frontend/src/lib/combat.ts`): puede comprar, fabricar y curarse. Los objetos y las curas solo pasan entre quienes están en la misma escena (`AccessService.isTogether`)

## NPC

- `NpcInstance.currentHp` `null` = no combate; con vida, puede entrar en un encuentro (`npcIds` en `start_combat`)
- Son siempre aliados: `combat.sides.ts` decide los bandos y el final del combate. No hay NPC hostiles; para eso están los enemigos
- `controlledByMaster`: `true` = el máster juega su turno con los mismos eventos que un jugador (`basic_attack`, `move`, `end_turn`); `false` = `enemy-ai.service.ts:resolveNpcTurn`
- `maxHp` es a lo que vuelven con los descansos del grupo (`campaigns/npc.rules.ts:npcVitals`)
- `weaponDamage` (`NPC_DAMAGE_PATTERN`; `null` = desarmado, 1d4) y `accuracy` son su ataque. No guardan atributos: usan `NPC_STATS` (todo a 10)
- Los estados les afectan igual que a personajes y enemigos (`StatusEffectInstance.npcInstanceId`)
- Frontend: `frontend/src/app/master/[code]/npc-panel.tsx`. Para nombrar a un participante, usa `participantName()` de `lib/combat.ts`

## Ciclo de una campaña y sus miembros

- `Campaign.status`: `LOBBY` → `EXPLORATION` ⇄ `COMBAT`; fuera de combate el máster puede ponerla en `PAUSED` o `FINISHED` y volver (`PATCH /campaigns/:id/status`). En esos dos no se puede empezar un combate, y en `FINISHED` nadie se une
- **Una campaña `FINISHED` solo se consulta**: todo cambio del máster (misiones, NPC, enemigos, eventos, tienda, personajes) pasa por `AccessService.assertNotFinished` o `assertCharacterMaster`, dentro de la cola. En `CampaignsService`, usa `change()`. Siguen valiendo el chat, los dados, editar los datos de la campaña y expulsar. En pantalla, un `<fieldset disabled>` por sección
- El máster puede empezar sin que todos estén preparados («Empezar sin esperar»): nadie sale de la campaña. Con «Preparar la partida» abre su panel sin salir de `LOBBY`, aunque no haya nadie; ahí no se puede empezar un combate (`startCombat`)
- `maxPlayers` no puede quedar por debajo de los jugadores que hay
- Un expulsado (`CampaignMember.kicked`) no puede volver a unirse hasta que el máster lo readmite, que borra su fila
- Expulsar, abandonar o borrar un personaje se rechaza si está en un combate activo (`AccessService.assertNotInCombat`): dejaría un hueco en los turnos
- El máster puede cambiar el personaje de un jugador por otro de los suyos (`CharacterSwitch` en su ficha, `POST /campaigns/:id/reassign-character`). `CharacterSwitchNotice` se lo dice al jugador, también si no estaba. El nuevo hereda las misiones sin pagar y las tiradas pendientes del anterior (`CampaignsService.inheritPending`)
- Borrar un personaje lo saca de sus campañas; el jugador puede volver con otro

## Chat y narración

- Las tiradas a mano (`DiceRoll`) y lo que pasa en cada combate (`CombatLogEntry`) se guardan: al entrar o recargar llegan por `GET /dice/:campaignId/rolls` y por el evento `combat_log`
- Las tiradas a mano salen con el nombre del personaje (`rolledBy`) y admiten varios dados y suma, `/3d8+2` (`dice/dice.rules.ts`)
- El máster contesta en privado con `recipientId` y enseña una tirada a un solo jugador con `player_only` y `targetUserId`
- **Pericias** (`proficiencies.json`, reglas en `dice/proficiency.rules.ts`, replicadas en `frontend/src/lib/proficiencies.ts`): Acrobacias, Historia… cada una con su atributo. En pantalla no se llaman «habilidades» porque esas son las de combate. El trasfondo y los rasgos dan ventaja (dos dados, cuenta el mejor) o desventaja (el peor), y el máster puede dar otra a cada uno (`AbilityCheck.edges`). No se acumulan, y una de cada se anulan. Valen también para los objetivos de un combate; no para los ataques. A nivel 5, 10 y 15 cada uno gana ventaja en una pericia más, a su elección y para siempre (`Character.learnedProficiencies`, `learnProblem`; `POST /characters/:id/proficiencies`; en pantalla, `learn-proficiency.tsx`): quien baja de nivel deja de contar con las últimas. `CheckRoll` guarda el dado descartado y el motivo. En pantalla, `RollerPicker` (máster) y `Proficiencies.tsx`
- **Tirada contra una dificultad** (`AbilityCheck`): el máster la pide a uno o a varios (`request_check`, en `/dice`), cada jugador tira una vez con su atributo ya con el equipo (`roll_check`, reglas en `dice/check.rules.ts`) y se cierra sola cuando han tirado todos. Con `hidden`, los jugadores no reciben la dificultad (`publicCheck`); con `secret`, solo la ven quienes tiran y el máster (`recipientIds`). **Enfrentada** (`AbilityCheck.opponent`, `OpponentFields`): en vez de una dificultad, un NPC, un enemigo o quien escriba el máster, con lo que suma; el servidor tira su dado al pedirla (`rollOpponent`), lo que saca es la dificultad (empate, gana el personaje) y a los jugadores no les llega hasta que han tirado todos (`publicCheck`). Si alguien se va de la campaña, deja de esperársele (`lobby.memberLeft`, `releaseAbsent`). En pantalla, `check-panel.tsx` y `check-notice.tsx`, que se queda fijo arriba mientras la tirada espera, para que lo vea quien ha bajado por la página
- El chat mezcla mensajes y tiradas; cada uno elige en su navegador si ve todas, solo las hechas a mano (de entrada) o ninguna (`ChatPanel`)
- Los jugadores votan las decisiones (`vote_event`, `GameEvent.votes`): solo orienta, el resultado lo pone el máster
- El máster puede escribir con el nombre de otro (`ChatMessage.speaker`): un NPC, un enemigo o el que ponga. De los enemigos repetidos sale uno solo, sin número (`lib/names.ts:sharedNames`), también en las tiradas enfrentadas
- Una decisión lleva al menos dos opciones distintas y se resuelve una sola vez, con una de ellas. Mientras está abierta, el máster le añade opciones (`add_event_option`, siempre detrás: las aventuras la reconocen por las primeras) o la retira (`cancel_event`, `GameEvent.cancelled`)
- **«El máster está escribiendo»** (`master_typing`, en `/chat`, `{ writing, audience?, recipientId? }`): solo lo enciende el máster y solo lo ve quien va a recibirlo. No se guarda: hay que repetirlo cada 3 segundos (`lib/masterTyping.ts`), y cada pantalla lo quita a los 10 sin renovar; el servidor lo quita si el máster se desconecta. En pantalla, `MasterTyping`
- **Voz**: `useNarration` (solo en la pantalla del jugador) lee en voz alta lo que llega en directo, narración y mensajes del máster, nunca lo privado ni el historial. `hooks/useVoice.ts` lleva la cola y los ajustes de cada navegador (`rpg_voice`); en pantalla, `VoiceButton`. Con qué voz habla cada uno sale de `content/voices.json` y `NpcInstance.voiceId`: el servidor la añade a `new_message` sin guardarla (`voiceOfSpeaker`)
- **La voz descargable** (`lib/voice/`) funciona dentro del navegador, en `neural.worker.ts`, y se baja de jsDelivr o unpkg, **nunca de Render** (140 MB por persona). Cada archivo va con versión fija y huella en `files.ts`; si cambias uno, cambia también `CACHE`. Va con un solo hilo porque aislar la página rompería las imágenes de fuera. Si falla o el navegador se cierra al arrancarla, vuelve a la del dispositivo
- `ChatPanel` es el chat compartido por jugador y máster. En la pantalla del jugador, desde 1280 px de ancho va fijo a la derecha (`chatAside`) y deja de ser una pestaña, salvo que lo pliegue (`rpg_chat_folded`). `MASTER_PRIVATE` solo lo ven el máster y su autor, también en el historial (`GET /chat/:campaignId/messages`)
- El jugador ve la narración en `StoryPanel`. Al entrar o recargar, `hydrateEvents` y `hydrateChat` recuperan lo último (20 textos, 100 mensajes); `OlderButton` pide lo anterior por tandas (`common/history.ts`) hasta el principio, también con la campaña terminada

- **Lo que escribe el juego** (descansos, premios, misiones, repartos, viajes…) se guarda con `GameEvent.automatic`: el máster puede ocultarlo de su lista (`EventLog`). Quien cree un `GameEvent` así debe ponerlo; lo que el máster redacta o elige contar (una derrota, una noticia) no lo lleva
- **Buscar y guardar la historia** (`StoryBook`, `lib/storyBook.ts`): pide todas las tandas del historial, así que cada uno ve solo lo que le llegó
- **Marcas** (`CharacterMark`, `campaigns/marks.service.ts`, `/campaigns/:id/marks`): lo que la historia le ha hecho a un personaje en esa campaña. Las pone el máster, las leen todos (`campaign.marks`, `MarkList`) y no cambian ninguna regla
- **Notas** (`CampaignNotes`, `GET` y `PUT /campaigns/:id/notes`): un cuaderno por persona y campaña, que no lee nadie más. No lo lleves a `Campaign` ni a `CampaignMember`: sus datos los reciben todos. `useNotes` va en la página, no en la pestaña, para no perder lo escrito al cambiar. Cada guardado lleva lo que había antes (`before`): si otro dispositivo de la misma persona ha escrito entretanto, el servidor responde 409 y la web junta los dos textos (`lib/notes.ts:mergeNotes`)
- **Cuaderno del grupo** (`GroupNote`, `/campaigns/:id/group-notes`, `GroupNotes`): apuntes sueltos y firmados, que leen todos, también con dos escenas. Lo cambia quien lo escribió, y el máster puede borrarlo. Cada cambio avisa con `group_notes_changed`

## Sistema de habilidades con puntos y mejoras progresivas

Cada personaje tiene un árbol de habilidades que desbloquea por niveles, con sistema de puntos para gestionar el progreso:

### Mecánica de puntos
- **4 tramos** (`skillTiers`): niveles 5, 10, 15 y 20, con 3 opciones cada uno
- **Cada clase tiene 12 habilidades distintas en el árbol**, y cada rango cambia alguna cifra. Lo comprueba `npm test`
- **Puntos de habilidad**: 1 cada 2 niveles (10 a nivel 20). Aprender una habilidad o subirle un rango cuesta uno
- **La habilidad inicial se mejora desde el nivel 2**: si no está en el árbol, sale en el tramo 1 (`STARTING_TIER`). Lo ya aprendido se puede mejorar aunque su tramo siga cerrado
- **Quien baja de nivel pierde los rangos comprados con puntos de los niveles perdidos.** Lo que conserva de un tramo superior a su nivel no puede usarlo ni mejorarlo hasta recuperarlo (`combat.skills.ts:skillRequiredLevel`, replicada en `frontend/src/lib/skills.ts`)
- **Schema**: `Character.skillPoints` (los que quedan por gastar) y `CharacterSkill.rank`

### Rangos I a X
- `upgradeable: true` → se mejora hasta `maxRank` (10). `upgradeable: false` → se aprende y no se mejora
- `rankBonuses` da los valores de cada rango, que **sustituyen** a los de la habilidad: daño, multiplicador, precisión, crítico, coste o `effects`
- **No se interpola**: si falta el rango, vale el mayor definido por debajo (`combat.skills.ts:applySkillRank`, replicada en `frontend/src/lib/skills.ts:skillAtRank`). Las del juego definen los 10; si una nueva se salta alguno, el árbol avisa de que es un paso intermedio

```json
{
  "id": "power_strike",
  "name": "Golpe Poderoso",
  "damageSource": "weapon",
  "upgradeable": true,
  "maxRank": 10,
  "bonusDamageDie": "1d6",
  "damageMultiplier": 1,
  "rankBonuses": {
    "1": { "bonusDamageDie": "1d6", "damageMultiplier": 1 },
    "2": { "bonusDamageDie": "1d6", "damageMultiplier": 1.05 },
    "3": { "bonusDamageDie": "2d6", "damageMultiplier": 1.1 }
  }
}
```

### Backend
- **`characters.service.ts:chooseSkill`** comprueba puntos, tramo, nivel, `upgradeable` y `maxRank`, y gasta el punto, lo anota en `PointSpend` y sube el rango en una sola transacción. Rechaza la petición si `fromRank` (el rango que veía el jugador al pulsar) ya no es el actual: así un doble toque no gasta dos puntos
- **`characters.service.ts:getAvailableSkillChoices`** devuelve el árbol con `skillPoints`, `maxSkillPoints` y, por habilidad, `currentRank`, `nextRank`, `isMaxed`, `canUpgrade`, `unlocked` y `requiredLevel`
- Los puntos los da `grantXp` al subir de nivel (`combat.formulas.ts:xpProgress`)

### Frontend
- **`SkillTree`** (`frontend/src/components/shared/SkillTree.tsx`): puntos disponibles, tramos y rangos (3/10). Al tocar una habilidad enseña el rango actual y el siguiente, y pide confirmar. Colores: dorado (se puede aprender), verde azulado (aprendida), gris (bloqueada)
- **`lib/skills.ts`** decide qué cifras se enseñan (`rankStats`) y los avisos de penalización y área (`skillWarnings`)
- En el botón, el nombre lleva el rango a partir del 2: "Bola de Fuego Rango 2"

## Sistema de roles unificado

`User.role` enum (`PLAYER` | `MASTER`) todavía existe por compatibilidad con datos existentes, pero ahora funciona como una **capacidad auto-otorgada**:

- **Registro**: Todos los nuevos usuarios se crean como `PLAYER` (sin elegir rol al registrarse)
- **Auto-upgrade**: Al crear su primera campaña, el usuario se promociona automáticamente a `MASTER` (`campaigns.service.ts:create`) y la respuesta trae `newToken`. Los demás dispositivos siguen con el token antiguo, así que `JwtStrategy` toma el rol de la base, no del JWT
- **Permisos**: `role === 'MASTER'` (`DmGuard`) solo significa "dirige alguna campaña". Toda acción sobre una campaña, personaje o combate, por REST o por socket, debe comprobar además con `AccessService` (`backend/src/access/access.service.ts`) que es la suya
- **Datos de campaña**: lo que sale del servidor pasa por `withoutPassword` (`campaigns/campaign.view.ts`); nunca devuelvas el `passwordHash`. A los jugadores no les llegan los enemigos ya colocados, que son sorpresa, ni las notas de los NPC (`findForUser`)

Un usuario con role `MASTER` puede crear campañas Y jugar personajes. Un usuario con role `PLAYER` puede crear personajes, y si crea una campaña se convierte automáticamente en `MASTER`.

## Cuentas y contraseñas

- No hay correo: la contraseña se recupera con un código (`User.recoveryCodeHash`, reglas en `auth/credentials.ts`). Se enseña una sola vez, al registrarse, al usarlo (se cambia por otro) o al crearlo en "Mi cuenta". Las cuentas anteriores no tienen, y el lobby se lo recuerda
- El correo no distingue mayúsculas: se guarda en minúsculas y se busca con `AuthService.findByEmail`
- Equivocarse en la contraseña actual es un 400: un 401 cerraría la sesión
- `AuthGate` es la única pantalla de entrada, para el lobby y las salas
- **Entrar con otra plataforma** (Google, Discord, Twitch): la lista está en `auth/oauth.providers.ts`; cada una sale si están `<ID>_CLIENT_ID` y `<ID>_CLIENT_SECRET`. Para añadir otra, su entrada ahí y su logo en `ProviderButtons`
- El viaje va firmado en una cookie `httpOnly` (`oauth.service.ts`), y se vuelve a `/entrar`, que crea la cuenta, la une o abre sesión. La dirección pública sale de `PUBLIC_URL` o de `RENDER_EXTERNAL_URL`
- **Que coincida el correo nunca une dos cuentas**: los correos no se verifican, y alguien pudo registrarse antes con el de otro. Hace falta la contraseña, o añadirla desde «Mi cuenta»
- `User.email` y `User.passwordHash` pueden ser `null` en las cuentas creadas así. No se puede quitar la última forma de entrar

## Guía y tutoriales

- **Guía**: `frontend/src/lib/guide.ts` (capítulos y buscador). Se abre con el botón «Guía», encima de la partida para no cortar la conexión, y en `/guia` sin iniciar sesión (`/guia#combate`)
- **Catálogos de la guía** (clases, razas, trasfondos, pericias, rasgos, orígenes, creencias, habilidades, enemigos, objetos, recetas y estados): `frontend/src/lib/compendium.ts` los monta con los JSON, así que el contenido nuevo sale solo. Un campo nuevo en un JSON sí hay que contarlo ahí, y un tipo de estado, en `lib/statusText.ts`. Las cifras, habilidades y botín de los enemigos van ocultos (`secrets`) hasta que se piden, para no destripar la partida
- **Tutoriales**: `frontend/src/lib/tutorials.ts`, uno por pantalla. Cada paso señala el elemento con ese `data-tour`; si no está, sale en el centro
- **Si cambias una pantalla o una regla, cambia su tutorial y su capítulo.** Una pantalla nueva necesita los suyos: `useTutorial(id)` y `HelpButtons` o `TutorialButton`
- Se abren solos la primera vez, y nunca en combate (`quiet`): ahí se ofrecen con `TutorialOffer`, para no tapar el turno. Si la pantalla cambia a medias, vuelven a salir
- Lo visto se guarda por cuenta en el navegador (`rpg_tutorials_<userId>`, `hooks/useHelp.ts`). `HelpHost`, en `layout.tsx`, los dibuja todos

## Patrones de frontend

- Cada página de interfaz (`player`, `master`) usa el hook compartido `useCampaignSocket` (`frontend/src/hooks/useCampaignSocket.ts`) para todos los namespaces de Socket.IO (`/`, `/combat`, `/chat`, `/dice`, `/narrative`, `/lobby`). No crear sockets sueltos fuera de ese hook.
- `useCatalog(tipo)` descarga un catálogo una sola vez para todos los componentes que lo pidan; lo usan los iconos y la personalización.
- **La campaña se vuelve a pedir con `useCampaignRefresh`**, en las pantallas del jugador y del máster: los avisos de un mismo cambio comparten petición. No llames a `api.getCampaign` suelto
- Los catálogos (razas, clases, objetos, habilidades) se cargan vía `api.getContent(tipo)` y se resuelven por id→nombre en el cliente con `localizeName()` de `frontend/src/lib/stats.ts` — nunca mostrar el id interno (`"warrior"`) al usuario, siempre el nombre localizado (`"Guerrero"`).
- **Componentes compartidos reutilizables** en `frontend/src/components/shared/`:
  - `StatBar` — Barras de vida/maná con colores
  - `CombatObjectives` y `CheerControls` — Objetivos del combate y animar desde el suelo
  - `ActionTracker` — Indicadores de acciones usadas en turno
  - `SkillTooltip` — Descripción de una habilidad al pasar el ratón
  - `CombatGrid` — Mapa táctico de combate
  - `TerrainTile` y `TerrainLegend` — Dibujo de un terreno y qué hace cada uno. Lo que hace se cuenta en `lib/terrain.ts:describeTerrain`
  - `WorldMap` — El mapa del mundo, con el grupo, la ruta y las peleas anteriores
  - `ChatPanel` — Chat de la campaña con canales
  - `SkillTree` — Árbol de habilidades interactivo
  - `VoiceButton` — Encender y elegir la voz que lee al máster
  - `UnreadBadge` — Mensajes sin leer, en la pestaña del chat (`unreadMessages` del hook). `PointsBadge`, puntos sin gastar en Nivel y Habilidades, fuera de combate
  - `CombatNow`, `CombatFeed` y `CombatOutcomeBanner` — Lo que acaba de pasar, registro por rondas y final del combate
  - `Logo` — El logo de la web. La pestaña y el móvil usan `app/icon.svg`, `favicon.ico` y `apple-icon.png`: si cambia uno, cambian todos
  - `CharacterPortrait` y `PortraitIcon` — Retrato de un personaje, con y sin recuadro
  - `ParticipantIcon`, `EnemyIcon` y `NpcIcon` — Dibujo de cualquiera que participe en un combate, de un enemigo o de un NPC (`NpcInstance.portraitId`)
  - `PortraitPicker` — Elegir un retrato, para personajes y NPC
  - `OriginFields` — Elegir el origen, en el mapa o en la lista, y la fe
  - `CharacterBio` y `CharacterTitle` — Origen, fe, rasgos, apariencia, historia y título
  - `CharacterEditModal` — Cambiar nombre, aspecto y personalidad, solo desde el lobby: dentro de la partida no hay botón
  - `EdgeList`, `EdgeNote`, `EdgeSummary`, `ProficiencySheet` y `CheckOptions` (`Proficiencies.tsx`) — Ventajas y desventajas de las tiradas, la lista de pericias de la ficha y las opciones del desplegable
  - `StartingSummary` — Con qué empieza un personaje
  - `PointHistory` — En qué se gastaron los puntos de cada nivel
  - `Fold` y `SearchBox` — Sección plegable y buscador, para que una lista larga no llene la pantalla. Los objetos se agrupan con `lib/itemGroups.ts` y se busca con `lib/search.ts`
  - `ItemStatsLine` — Efectos reales de un objeto (`lib/itemStats.ts`)
  - `TurnOrder` — Quién va después en el combate
  - `StoryBook` y `NotesPanel` — La historia entera, para buscar o guardarla, y el cuaderno de notas
  - `PlaceSites` — Los sitios de una ciudad o un pueblo
  - `CraftingUse` — Para qué recetas sirve un objeto
  - `ItemComparisonLine` — Qué cambia frente a lo que se lleva puesto (`lib/itemComparison.ts`)
  - `Notices`, `AbsentNotice`, `OfflineTurnNotice`, `CharacterSwitchNotice` — Avisos
  - `Working` — La rueda de carga: `WorkingNotice` (abajo, en `layout.tsx`) y `LoadingText` (dentro de una sección)
  - `EquipmentSlots`, `DetailTooltip` y `DetailModal` existen pero **no se usan**: los huecos del equipo y las ventanas de detalle están escritos dentro de cada página
- **Middleware deshabilitado** — `frontend/src/middleware.ts` existe pero está deshabilitado (retorna `NextResponse.next()` para todas las rutas). La autenticación se maneja a nivel de página, no en middleware. No usar middleware para auth.
- **No guardar `rpg_role` en localStorage** — la sesión es solo `rpg_token`. El rol viene en el JWT y se resuelve en el backend.
- **Auto-guardado**: Los formularios de edición (personajes y campañas) guardan al salir del campo o al pulsar Enter; "Cancelar" o Escape descartan los cambios de un personaje. "Editar campaña" guarda además al dejar de escribir. `useUnsavedWarning` pregunta antes de recargar o cerrar con algo sin guardar.
- **Cerrar a medias**: crear personaje, un evento narrativo o un encuentro preguntan antes de perder lo puesto (`lib/discard.ts:canDiscard`)
- **Salir**: `SessionButtons` en el header de cada sala: "← Lobby" no cierra la sesión, "Cerrar sesión" sí.
- **Cuenta borrada**: `JwtStrategy` comprueba en cada petición que la cuenta del token exista; si no, 401
- **Sesión**: cada página usa `useSession`. Si el servidor rechaza el token (401 o el evento `session_expired` de cualquier socket), vuelve al inicio de sesión y dice por qué
- **Quién falta**: `AbsentNotice` lo dice en todas las pestañas del jugador, máster incluido, y `OfflineTurnNotice` qué pasará con su turno
- **Al volver**, `lib/characterChanges.ts` compara el personaje con lo último que se vio en ese navegador y cuenta lo que ha cambiado
- **Aviso de turno**: `useTurnAlert` hace sonar, vibrar y cambia el título de la pestaña; `TurnSoundButton` lo silencia
- **Compañeros**: `PartyPanel` enseña su vida y nivel; los miembros de una campaña traen `maxHp` y `maxMp` (`findByCode`)
- **Listas que crecen por abajo** (chat, dados): `useScrollToLatest`
- **Datos imposibles**: lo que la base de datos rechaza (el carácter nulo, medio emoji) es un 400 con `common/bad-input.ts`, que también quita los avisos en inglés de `class-validator`
- **Avisos**: toda acción que pueda fallar enseña el motivo (`components/shared/Notices.tsx`). Los fallos de los sockets de sala y narración llegan por `actionError`, y la pérdida de conexión por `connectionLost`, del hook `useCampaignSocket`.
- **Rueda de carga**: lo que tarda más de 0,3 segundos la enseña sola. Las peticiones que cambian algo la activan en `lib/api.ts` y las acciones de combate, en `useCampaignSocket` (`acting`, que además apaga los botones hasta que contesta el servidor). Para otra cosa lenta, `startActivity` de `lib/activity.ts`; una sección que carga usa `LoadingText`, nunca el texto de lista vacía

## Sincronización en tiempo real

El sistema emite eventos de Socket.IO para mantener todas las pantallas sincronizadas:

- **`combat_state_updated`**: Emitido después de cada acción de combate (ataque, habilidad, movimiento, fin de turno) — todas las pantallas se actualizan
- **`turns_resolving`**: `true` al empezar a resolver un fin de turno y `false` al acabar, para enseñar la rueda de carga a toda la sala
- **`combat_started`**: Empieza un combate, con el estado completo
- **`campaign_changed`**: Algo de la campaña ha cambiado fuera de combate (misiones, enemigos, tienda...). El hook lo refleja en `campaignChangedAt` y cada pantalla vuelve a pedir la campaña
- **`group_notes_changed`**: Alguien ha tocado el cuaderno del grupo (`groupNotesChangedAt` en el hook)
- **`character_resource_updated`** / **`character_item_granted`**: Oro o XP, y objetos dados por el máster (`resourceUpdate` e `itemGranted` en el hook)
- **`hp_updated`**: El máster ajusta la vida de un participante del combate
- **`opportunity_attack`**: Emitido cuando se ejecuta un ataque de oportunidad (con detalles completos del ataque)
- **`presence_update`**: `{ connected: [{ id, displayName }] }`, la lista completa de quién está conectado, sin repetidos (`RoomService.announcePresence`)
- **`lobby_updated`**: Cambios en miembros de una campaña específica
- **`game_started`**: El máster empieza la partida
- **`narrative_event`** también llega de lo que narra el propio juego, como un descanso (evento interno `narrative.raised`)
- **`new_message`**, **`dice_result`**, **`narrative_event`**, **`narrative_voted`**, **`narrative_resolved`**, **`narrative_updated`** (cancelada, o con otra opción): Chat, dados y narración
- **`master_typing`**: `{ writing }`, el máster escribe o ha dejado de hacerlo
- **`checks`** / **`check_updated`**: Tiradas pedidas por el máster: las abiertas al conectar, y cada cambio
- **`campaign_list_updated`**: Emitido globalmente a todos los clientes del lobby cuando se crea, edita o elimina una campaña — permite sincronización instantánea de las listas sin recargar
- **`combat_sync`**: El combate activo (o `null`), enviado a cada cliente al conectar — así se recupera tras recargar o perder la red
- **`combat_log`**: Justo después de `combat_sync`, el registro del combate en curso o, si no hay, del último, con su `outcome` y `summary`
- **`combat_finished`**: Fin del combate con `outcome` (`victory` | `defeat` | `pvp`) y `summary` (quién gana y quién recibe la XP); sin `outcome` si lo cierra el máster
- **`player_kicked`** / **`campaign_deleted`**: cada pantalla vuelve a pedir la campaña y descubre si ya no puede estar en ella
- **`character_hp_updated`**: Actualización de HP de un personaje (incluye `characterId`, `currentHp`, `isAlive` y, fuera de los golpes, `currentMp`) — permite que los jugadores vean su HP actualizado en tiempo real cuando reciben daño de enemigos

El hook `useCampaignSocket` escucha todos estos eventos salvo `campaign_list_updated`, que lo escucha `lobby/page.tsx`. Los errores vuelven como `exception`, solo a quien intentó la acción.

### Visualización de turnos de enemigos

Durante el combate, cuando se avanza el turno (`end_turn`), el sistema procesa automáticamente los turnos de todos los enemigos en cadena y devuelve un `turnLog` con el resumen de acciones:

```typescript
{
  turnLog: [
    { actorName: "Goblin", targetName: "Héroe", hit: true, damage: 15, isCritical: false },
    { actorName: "Orco", targetName: "Mago", hit: false }
  ]
}
```

`frontend/src/lib/combatLog.ts` convierte `lastAction` (`{ type, result }`), `turnLog` y `statusLog` en frases, y `CombatFeed` las muestra igual al jugador y al máster. Un tipo de acción nuevo se añade ahí, no en cada pantalla.

**Se enseñan de uno en uno**: junto a `turnLog` llegan `steps` (`TurnStep`: vida y posición de todos tras cada turno; no se guardan en el registro). `useCampaignSocket` los pone en fila (`lib/combatPace.ts:Playback`) y va cambiando `combatState`, vida y registro a la vez. Mientras duran, `acting` es verdadero y `replay` dice por cuál va; no es el turno de nadie, aunque se esté enseñando el suyo (una tirada de salvación), así que no se avisa de «¡Tu turno!». **Todo evento de combate que cambie lo que se ve pasa por `playback.current.add`**: si no, se adelantaría a los turnos que aún se están enseñando. El ritmo se guarda en cada navegador (`rpg_combat_pace`), y con la pestaña oculta no se espera

Esto permite a todos los jugadores ver exactamente qué hicieron los enemigos durante sus turnos.

## Sistema de equipamiento completo

Hay **9 slots**:
- **Cabeza**: `helmet`
- **Torso**: `armor`
- **Accesorios**: `accessory1`, `accessory2`
- **Anillos**: `ring1`, `ring2`
- **Cuello**: `necklace`
- **Armas**: `mainHand`, `offHand`

**Schema**: `InventoryItem.equippedSlot: String?` (null = no equipado)

**Restricciones**:
- Armas `handedness: "two"` vacían automáticamente `offHand` al equiparse
- No se puede equipar nada en `offHand` si `mainHand` tiene un arma a dos manos
- Items con `equipable.slot` definen qué slot ocupan en `content/items.json`

- Un objeto solo cabe en su slot. Los numerados son intercambiables: un anillo `ring1` también va en `ring2`
- `armorBonus`/`equipmentBonus` suman en cualquier slot, escudos incluidos; `weaponDamage` solo en `mainHand`
- En combate, cambiar de equipo es la acción secundaria del turno propio
- Al cambiar de equipo, vida y recurso conservan la parte que quedaba de su máximo (`equipment.util.ts:rescaleVital`): si solo se recortaran, quitarse y ponerse algo de Constitución curaría

## Economía: tienda, intercambio y fabricación

- `backend/src/economy/`: reglas puras en `economy.rules.ts`, operaciones en `economy.service.ts`. Precios, tiendas, recetas y equipo inicial salen de `items.json`, `shops.json`, `recipes.json` y `classes.json` (formato en `backend/content/README.md`)
- `Campaign.openShopId` es la tienda que el máster tiene abierta (`PUT /campaigns/:id/shop`; `null` = ninguna): un id de `shops.json` o, si es de una ciudad, de `sites.json`. Al abrir una suelta donde la ciudad ya tiene una de esas, se abre la suya (`setShop`)
- **El surtido y los precios dependen del lugar** (`economy.rules.ts:shopStock`, con `ShopSpot`): sale del id del lugar, así que en el mismo es siempre igual. Lo típico del territorio (`markets.json`) no falta y cuesta un 20 % menos. Sin el grupo en el mapa, la tienda vende todo al precio normal. La web nunca lo calcula: usa `prices` de `GET /campaigns/:id/shops` (máster) y `/shop` (la abierta), con `shopOffers`
- `Campaign.shopAudience`: con el grupo separado, en qué escena está la tienda (`main`, `apart` o `null`, en las dos). Si el máster no lo dice, en la principal, y ahí se queda al separar al grupo. A la otra no le sale ni puede comprar (`scenes.ts:isInAudience`, replicada en `frontend/src/lib/scenes.ts`)
- Comprar, vender, dar (objetos u oro) y fabricar usan siempre el personaje con el que el usuario juega en esa campaña, y solo en `EXPLORATION`. Tirar vale para el dueño y para su máster
- **Todo lo que cambie el oro o mueva objetos** va en una transacción con `lockCharacters`, `addItem` y `takeFromStack` (`characters/inventory.util.ts`): así dos peticiones a la vez no gastan el mismo oro ni duplican objetos
- **Objetos inventados**: el máster da uno con nombre propio (`InventoryItem.itemId` `null` y `definition`), que puede copiar los efectos de otro del catálogo (`characters/invented-item.rules.ts`). Lee siempre los objetos con `resolveItemDefinition` o, en la web, `itemDefinition`
- Los equipables se guardan de uno en uno; el resto se apila por `itemId`
- Frontend: `player/[code]/shop-panel.tsx`, `crafting-panel.tsx`, `item-actions.tsx` y `master/[code]/shop-control.tsx`. El hook `useAction` muestra el resultado de una acción y evita el doble toque

**Botín y recompensas**: al ganar, `combat-lifecycle.service.ts` tira `content/loot.json` (reglas en `economy/loot.rules.ts`) y lo deja en `Combat.loot` hasta que el máster lo reparte, una sola vez (`loot.service.ts`, `POST /campaigns/:id/loot/:combatId`; en pantalla, `loot-panel.tsx`, encima de las pestañas, que propone un reparto entre los conectados y puede hacer descansar al grupo después). Las misiones dan XP, oro y objetos a cada uno (`grantQuestReward`). Los dos entregan con `characters.service.ts:grantSpoils`

**Tras una derrota**: al cerrar el combate, `Campaign.defeat` guarda que hay una por resolver (solo la recibe el máster). Él elige una salida de `defeats.json` y retoca texto, días y oro (`campaigns/defeat.service.ts`, reglas en `defeat.rules.ts`, `POST` y `DELETE /campaigns/:id/defeat`; en pantalla, `defeat-panel.tsx`, encima de las pestañas)
- Se aplica una sola vez y solo a quienes lucharon, NPC incluidos. `recovery` nunca quita vida. Empezar otro combate borra la derrota pendiente
- Con `zones` o `places`, una salida solo encaja si se luchó ahí (`Combat.mapZone`, `mapPlace`), y es la que se propone
- El oro perdido se queda en `Combat.loot` de esa derrota, con `owners`, hasta que el máster lo devuelve desde `LootPanel` («Lo que les quitaron»)
- Con `refuge` despiertan en el lugar habitado más cercano (`World.refuge`), salvo con el grupo en dos escenas

**Curar fuera de combate**: `POST /characters/:id/skills/:skillId/use` gasta el recurso y aplica solo las curas de la habilidad, a quien esté en la misma escena y a los NPC con vida, que no están en ninguna. Las pociones, igual. En pantalla, `healing-panel.tsx`

**Consumibles**: su efecto es el campo `usable` de `content/items.json`; el formato está en `backend/content/README.md`. Con `target: "ally"` valen para uno mismo o para un compañero en pie; en combate, al lado. Reglas en `combat/combat.items.ts`, ejecución en `combat/combat-items.service.ts`. La web apaga «Usar» y dice por qué si no haría nada (`lib/itemUse.ts:uselessNow`): si cambia una regla en `plan`, mírala también ahí.

## Creación de personaje

La creación de personaje en `/lobby` usa un asistente de 7 pasos:

1. **Nombre**: Input con validación y autoenfoque
2. **Raza**: Tarjetas visuales de 16 razas con preview de stats, flavor text y modal de detalles
3. **Clase**: Tarjetas visuales de 17 clases con HP, recurso, stats y modal de detalles
4. **Trasfondo**: Tarjetas de `content/backgrounds.json` con los atributos, objetos y oro que cambia sobre la clase elegida
5. **Origen y fe** (opcional): el territorio, en el mapa o en la lista, y la creencia (`OriginFields`)
6. **Aspecto** (opcional): retrato, color, título y apariencia
7. **Personalidad**: una virtud, un defecto y una manía, obligatorios (`customization.rules.ts:traitsError`), historia opcional y resumen de con qué empezará (`GET /characters/preview`)

`characters.service.ts:startingState` calcula el personaje inicial y lo usan tanto ese resumen como la creación: no repitas esas cuentas en el frontend. Las reglas puras del trasfondo están en `characters/background.rules.ts` y el formato, en `backend/content/README.md`. `Character.backgroundId` es `null` en los personajes anteriores a los trasfondos.

**Origen y fe** (`Character.originId` y `faithId`; `null` = sin decidir, como los personajes anteriores): solo historia, sin ventajas, y se cambian con «Personalizar». Salen en `CharacterBio`. Las reglas están en `characters/origin.rules.ts`. Si el generador del mapa añade un territorio a `world.json`, necesita su origen (lo comprueba `npm test`)

**Personalización**: las opciones están en `content/customization.json` y, menos los rasgos, no cambian ninguna regla. Con una campaña en marcha no se cambian los rasgos que ya cuentan, solo se eligen los que falten (`assertTraitsCanChange`). Los personajes anteriores pueden tener menos de tres, que no dan nada hasta elegirlos, o dos del mismo tipo: cuenta el primero (`countedTraits`). Quien no tiene trasfondo puede elegirlo una vez, sin recibir sus atributos ni su equipo. El servidor las comprueba en `characters/customization.rules.ts` (tipo, máximo de rasgos y nivel de los títulos); la web las carga con `useCustomization` (`frontend/src/lib/customization.ts`). Quien no ha elegido retrato lleva el sugerido para su clase.

El wizard muestra un progress indicator y permite navegar hacia atrás. Cada raza y clase tiene un botón "Ver detalles" que abre un modal completo con toda la información.

## Pantallas de la partida

- **Jugador** (`/player/[code]`), por pestañas: personaje, inventario, habilidades, nivel, misiones, notas, mundo (con el grupo colocado en el mapa o algo en la crónica) y chat. En combate se añade Mapa y se abre sola, y en el móvil el turno, la vida y el contenido de la pestaña pasan por delante de lo demás (`UP_FRONT`); en su turno, los botones van antes que lo que ha pasado (`LAST`). Allí las pestañas son una fila fija abajo, y `openTab` lleva hasta su contenido. **En el ordenador (desde `lg`), Mapa lleva al lado los botones de atacar y terminar el turno** (`skillsTab`, que es el mismo contenido de Habilidades), la narración pasa al final y el mapa se encoge para caber a lo alto (`CombatGrid`): se juega el turno entero sin cambiar de pestaña ni bajar; fuera del combate, Fabricar y, si el máster la abre, Tienda
- **Máster** (`/master/[code]`), por pestañas (`TABS`): Historia (aventura preparada, narrativa, tiradas, misiones y notas), Mundo, Combate y Grupo (descanso, premios, NPC y tienda). En pantallas anchas, jugadores, chat y dados van siempre a la derecha; en el móvil, en Grupo y en Chat y dados. Si el tutorial señala algo de otra pestaña, `TOUR_TABS` la abre. Las aventuras y las tiendas se eligen en un desplegable. Los catálogos de enemigos y objetos van en secciones plegables por categoría, con un botón de detalles
- En combate, el máster tiene el mapa junto a los participantes; en el móvil lo despliega con "Ver Mapa"

## Migraciones

Cuando cambies `schema.prisma`:

1. **Crear la migración**, siempre contra una base de pruebas vacía: `npx prisma migrate dev --name <algo-descriptivo>`. No uses `db push`: deja la base sin historial de migraciones
2. **Actualizar una base con partidas**: `npm run update-db` (copia de seguridad, reparación del historial y `migrate deploy`). Nunca `migrate dev` sobre ella: puede proponer borrarla
3. **Nunca** uses `migrate reset` salvo que el usuario quiera borrar todos los datos a propósito
4. **Siempre** ejecuta `npx prisma generate` después de cambios al schema

En una migración, no rellenes fechas con `CURRENT_TIMESTAMP`: las columnas no guardan zona horaria, PostgreSQL escribe su hora local y Prisma la lee como UTC.

## Scripts de mantenimiento

El proyecto incluye scripts útiles en `backend/scripts/` (ejecutar desde `backend/`):

- **`npm run update-db`** — Copia de seguridad en `backups/` y actualización de una base con datos
- **`npm run clear-logs`** — Vacía `logs/errors.log` y `backend.log` después de revisar errores
- **`npm run reset-db -- --confirm`** — Borra TODOS los datos (usuarios, personajes, campañas, combates)
- **`npm run reset-game -- --confirm`** — Borra datos de juego pero mantiene usuarios (personajes, campañas, combates se eliminan)
- **`npm run check-users`** — Lista todos los usuarios con su rol y fecha de creación
- **`npm run balance`** — Simula combates para medir el equilibrio, sin base de datos
- **`npm run prisma:seed`** — Crea la sala `DEMO-01` con dos cuentas de contraseña pública. Solo en una base de pruebas

Ver `backend/scripts/README.md` para detalles completos de cada script.

## Health checks y monitoreo

- **Endpoint `/api/health`** — Comprueba la base de datos (no requiere autenticación)
- **Endpoint `/api/health/live`** — Solo comprueba que el servidor responde, sin tocar la base. Es el que usa Render
- **Endpoint `/api/health/ready`** — Igual que `/api/health`
- **`/api/docs`** — Documentación de la API REST (Swagger)
- **Errores**: los del backend y los que manda el frontend (`POST /api/logging/frontend-error`) van a `backend/logs/errors.log`; los graves, también a la consola

## Testing

- `npm test` desde `backend/`: tests unitarios (`*.spec.ts`, junto a lo que prueban). Cubren las reglas puras (fórmulas, mapa, bandos, habilidades, objetos, economía, trasfondos, puntos), el contenido de los JSON y partes de los servicios, sin base de datos
- El frontend no tiene tests: `npx tsc --noEmit` y `npm run build`
- GitHub ejecuta todo eso en cada PR (`.github/workflows/`), y Render no publica si falla

## Verificación antes de dar algo por terminado

Antes de considerar un cambio hecho:

1. `npx tsc --noEmit` en frontend y backend para chequeo de tipos
2. Verificar que el backend arranca sin errores (`npm run start:dev`)
3. Probar manualmente la funcionalidad añadida/modificada
4. Ejecuta `npm test` en backend, también si solo cambiaste los JSON de contenido
5. Si cambia una regla, un comando o el contenido, actualiza este archivo, `README.md` y la guía que lo cuente
6. Revisar módulos de NestJS por dependencias circulares al añadir servicios nuevos

## Conexión externa

Para jugar desde fuera con el servidor en tu PC. Publicada en Render no hace falta nada de esto:

1. Abre puertos **3000** y **3001** en el router (TCP)
2. No hace falta configurar la IP: `frontend/src/lib/server.ts` usa la misma máquina desde la que se abre la web, y `backend/src/common/cors.ts` acepta ese origen. Nunca escribas IPs reales en el repositorio (es público)
3. Comparte `http://TU_IP_PUBLICA:3000/lobby`

Ver `CONEXION_EXTERNA.md` para detalles completos.

## Publicación en internet

`render.yaml` publica web y servidor como un solo servicio en Render, con la base en Neon. Pasos en `PUBLICAR.md`.

- `SERVE_WEB=true`: el backend sirve también la web compilada (`common/serve-web.ts`), y `NEXT_PUBLIC_SAME_ORIGIN=true` (al compilar) hace que la web llame a su propia dirección. En el PC no se usa ninguna de las dos
- **Render da 5 GB de salida al mes** y para la web si se agotan. Los sockets van comprimidos (`realtime/compressed-io.adapter.ts`), que es la cuarta parte. Las pruebas largas, mejor en local
- `DATABASE_KEEPALIVE_SECONDS`: consulta periódica para que Neon no se duerma y corte las conexiones durante una pausa
- `npm run deploy-db` aplica las migraciones al publicar. `common/database-url.ts` quita el `-pooler` de Neon
- Está configurado para publicar cada cambio de `main` cuando pasan las comprobaciones de GitHub. No des por hecho que ha ocurrido: míralo en Render, y si no, **Manual Deploy**
- El disco es temporal: no guardes nada en archivos
- **Copias de la base**: Neon deja volver 6 horas atrás, y `.github/workflows/backup-database.yml` guarda una copia diaria durante 7 días. Cómo recuperar, en `PUBLICAR.md`
- `PrismaService` sale solo de `PrismaModule` (global). No lo pongas en los `providers` de otro módulo: abriría otro cliente

## Troubleshooting

Para problemas comunes (errores de conexión, Socket.IO, CORS, tokens, etc.), consultar `TROUBLESHOOTING.md` en la raíz del proyecto. Incluye:
- Problemas de autenticación y tokens
- Errores de Socket.IO y conexiones WebSocket
- Problemas de CORS en desarrollo/producción
- Errores de base de datos y Prisma
- Fallos de la versión publicada
- Guía de depuración con logs

## Deprecations

- **`/screen/[code]`**: Sin actualizaciones desde agosto 2026. Toda la funcionalidad de visualización está ahora en `/player` y `/master` con sus respectivas vistas de mapa. Mantenido solo por compatibilidad con sesiones antiguas que puedan tenerlo abierto. Se abre solo con el código, salvo en campañas con contraseña, que exigen la sesión de un participante (`campaigns.service.ts:assertCanWatch`).
