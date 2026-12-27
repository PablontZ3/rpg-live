# CLAUDE.md — Guía del proyecto RPG Live

Este archivo es para que Claude Code (u otra IA que trabaje sobre este repo) entienda rápido cómo está montado el proyecto, sus convenciones, y dónde mirar antes de tocar nada.

## Qué es esto

Monorepo de una app de rol multijugador en tiempo real:
- `backend/` — NestJS + Prisma/PostgreSQL + Socket.IO + JWT.
- `frontend/` — Next.js (App Router) + TypeScript + Tailwind. Tres interfaces principales: `/player/[code]` (ficha de jugador con mapa), `/master/[code]` (panel de control del DM con mapa), `/lobby` (hub unificado único).
- ~~`/screen/[code]`~~ — **DEPRECATED**: pantalla grande sin actualizaciones, mantenida solo por compatibilidad (ver `frontend/src/app/screen/[code]/DEPRECATED.md`)

Lee primero `README.md` en la raíz — tiene el flujo completo de una partida y por qué está montado así.

## Punto de entrada unificado

**Todos los usuarios comienzan en `/lobby`** — una única interfaz que muestra:
- **Personajes**: crear/editar/eliminar personajes propios con wizard paso a paso
- **Mis Campañas**: campañas que el usuario ha creado como máster (si tiene alguna)
- **Unirse**: unirse a campañas públicas o por código con un personaje
- **Tus partidas**: volver a las campañas en las que juega (`GET /campaigns/playing`) o abandonarlas

**No hay registro separado por rol.** Los usuarios nuevos se registran como `PLAYER` por defecto y se auto-promocionan a `MASTER` automáticamente al crear su primera campaña. Un usuario puede ser jugador Y máster con la misma cuenta.

## Convenciones de contenido

Todo lo "de diseño" (razas, clases, enemigos, objetos, habilidades, estados alterados) vive como JSON en `backend/content/*.json`, cargado por `ContentService` (`backend/src/content/content.service.ts`). **Nunca hardcodees datos de juego en el código** — si hace falta un enemigo/habilidad/objeto nuevo, se añade al JSON correspondiente. El motor de combate consulta siempre por `id`, nunca por nombre ni por ifs de tipo.

### Contenido actual

- **13 clases** con árboles de habilidades completos (`content/classes.json`)
- **16 trasfondos** que suman atributos y cambian el equipo inicial (`content/backgrounds.json`)
- **11 razas** con flavor text y modificadores (`content/races.json`)
- **30 enemigos** en 7 categorías (Bestias, No-muertos, Humanoides, Demonios, Elementales, Dragones, Aberraciones) (`content/enemies.json`), más las criaturas que invocan los jugadores (categoría Invocaciones)
- **151 items** en 7 categorías (`content/items.json`):
  - **49 Armas**: Diversidad completa — espadas elementales (flamígera, helada, maldita), dagas especializadas, hachas variadas, mazas sagradas, lanzas y alabardas, arcos/ballestas, bastones mágicos elementales, armas exóticas (látigo, sai, chakram), 5 tipos de escudos
  - **24 Armaduras**: Desde cuero y túnicas hasta mithril y armaduras especiales (paladín, élfica, demoníaca, dragón), más variedad de yelmos desde gorros hasta coronas
  - **41 Accesorios**: 15 anillos (protección, stats, elementales, dragón, fénix), 8 amuletos poderosos, 5 capas mágicas, 5 cinturones especializados, 5 botas encantadas, 4 guantes mejorados
  - **16 Consumibles**: Pociones de vida/maná (3 niveles cada una), elixirs de buff temporal, pergaminos especiales (resurrección, teletransporte), veneno para armas, bomba de humo, agua bendita
  - **8 Materiales** de crafteo (común, raro, legendario): adamantina, cuerno de unicornio, esencia del vacío, sangre demoníaca, polvo de luz estelar
  - **7 Objetos de Misión** + **6 Tesoros** (desde bolsas de oro hasta joya de la corona)
- **Habilidades** de jugadores y enemigos (`content/skills.json`): todas las de los árboles de clase y las de cada enemigo

### Sistema de categorías dinámico

Enemigos e items usan el campo `category` para agruparse automáticamente en el frontend. Las categorías se cargan dinámicamente — añadir una nueva categoría en el JSON funciona sin cambios en el código.

```json
{
  "id": "ancient_dragon",
  "name": "Dragón Ancestral",
  "category": "Dragones",
  "description": "...",
  ...
}
```

## El motor de combate (refactorizado y completo)

`backend/src/combat/` está dividido en servicios especializados sin ciclos de dependencia:
- **`combat.service.ts`** — Fachada que expone métodos públicos al gateway/controller
- **`combat-lifecycle.service.ts`** — Inicio/fin de combate, reparto de XP, detección victoria/derrota, posicionamiento táctico inicial
- **`combat-attack.service.ts`** — Habilidades, ataques básicos, ataques de oportunidad, aplicar daño, snapshots de stats
- **`combat-movement.service.ts`** — Movimiento automático hacia objetivos, movimiento manual, detección de ataques de oportunidad, distancias Manhattan
- **`combat-turn.service.ts`** — Avance de turno, encadenamiento de turnos de IA
- **`status-effects.service.ts`** — Procesamiento de estados alterados (veneno, aturdimiento, daño por turno)
- **`enemy-ai.service.ts`** — Resolución de turnos de IA (elige objetivo, ejecuta ataque)
- **`enemy-ai.ts`** — Registro de comportamientos puros (aggressive_weakest, tank, coward, boss, spellcaster, support)

Principio de diseño clave: **las fórmulas puras viven en `combat.formulas.ts`** (sin NestJS, sin Prisma, solo matemáticas — `abilityModifier`, `rollAttack`, `rollWeaponDamage`, `cumulativeXpForLevel`, `maxResource`...). Los servicios orquestan (leen/escriben DB, deciden turnos); las fórmulas calculan. No mezclar las dos cosas en el mismo archivo.

## Sistema de combate: reglas de diseño ya decididas (no las reinventes)

- **Todo se resuelve con d20 + modificador de atributo vs Armadura** (estilo D&D clásico), no con un sistema de porcentajes. `Armadura = 10 + protección + estados`, donde protección es modificador de defensa + armadura equipada: los 5 primeros puntos cuentan enteros y, del resto, uno de cada 4 (`effectiveProtection`). Sin ese recorte, con armadura pesada solo se acierta con un 20 natural.
- Los hechizos (`school: "magic"`) van contra la defensa mágica (`magicalDefense`: Sabiduría y equipo mágico), no contra la Armadura; `defenseType` lo dice en cada tirada
- **La Armadura SOLO decide si el ataque impacta.** Una vez que impacta, el daño es el total completo de la tirada — no se resta nada más.
- **Dos tipos de habilidad**: `damageSource: "weapon"` (usa el arma equipada + dado extra propio) y `damageSource: "stat"` (solo característica + dado propio, ej. hechizos). Ver cualquier entrada de `content/skills.json` para el patrón exacto.
- **Un crítico tiene dos causas**: el 20 natural y una probabilidad que sale de la Destreza (`critChance`). El registro dice cuál ha sido (`critReason`), con todos los multiplicadores
- **El arma decide el alcance** (`equipable.range` en `items.json`): un arco dispara a 6 casillas sin acercarse
- **El movimiento en combate tiene dos modalidades**:
  - **Automático**: Al atacar, el sistema acerca al atacante si puede llegar; si no llega, informa "fuera de alcance", no se mueve y NO gasta el turno. Si para llegar tuviera que alejarse de un enemigo adyacente, se rechaza y se le explica
  - **Se anda casilla a casilla rodeando a quien está en pie** (`combat.grid.ts`); por encima de un caído se pasa, pero no se acaba. `frontend/src/lib/grid.ts` replica ese cálculo para iluminar las casillas alcanzables: si cambia uno, cambia el otro
  - **Manual**: Durante tu turno, puedes hacer clic en una celda del mapa para moverte manualmente (solo en celdas vacías, dentro de tu rango de movimiento).
- **Ataques de oportunidad**: Cuando un personaje se mueve alejándose de un enemigo adyacente (distancia Manhattan ≤1 antes, >1 después), el enemigo ejecuta un ataque gratuito (sin gastar su turno). El jugador recibe un diálogo de confirmación antes de provocarlo.
- **La puntería de un enemigo es `accuracy`** en `enemies.json`: se suma a sus tiradas y crece con su peligro (goblin 1, dragón ancestral 9).
- **El `damage` de un enemigo es su golpe máximo**: tira `1d{damage}` (un goblin con 12 tira 1d12). Con una probabilidad del 35 % (`skillChance` en `enemies.json` la cambia) usa una habilidad de su ficha que en ese momento sirva de algo; el resto de veces, ataque básico.
- **Todo lo que hace una habilidad está en `skills.json`**: `target`, `area` y la lista `effects` (estados, curas, invocaciones...). Lo que hace un estado está en `status_effects.json`. El formato completo está en `backend/content/README.md`. El backend avisa al arrancar de las habilidades mal escritas. No añadas ids de contenido en el código: si falta un tipo de efecto, añádelo de forma genérica en `combat.skills.ts` y `combat-attack.service.ts`.
- **Los estados duran N turnos de quien los lleva**, se renuevan en vez de acumularse y se borran al acabar el combate. Para aplicarlos desde otro módulo, usa `applyStatusEffect` (`status-effects.util.ts`).
- **Bandos**: `isPartySide` (`combat.sides.ts`). Las criaturas invocadas por un jugador son `EnemyInstance` con `isAlly`; las invocadas no dan XP y desaparecen al acabar el combate.
- **Se puede atacar a cualquiera menos a uno mismo**, también a un aliado (`combat.sides.ts:canStrike`), y la pantalla pide confirmación (`FriendlyFireDialog`). Un aliado solo recibe si es el objetivo elegido: las áreas, la IA y los ataques de oportunidad siguen yendo contra el enemigo (`isFoe`)
- **El objetivo se elige en un desplegable** (`TargetSelect`), con el enemigo más cercano por defecto
- **La Velocidad del equipo cuenta** en la iniciativa y el movimiento: usa `getEffectiveStats`, nunca `character.spd`
- **La vida máxima es por clase y nivel**, no una fórmula genérica: cada clase define `baseHp`/`hpPerLevel` en `content/classes.json`, más el modificador de Constitución.
- **Toda la XP pasa por `characters.service.ts:dmAdjustXp`** (máster, misiones y victorias), que da los puntos y restaura vida y recurso al subir de nivel. No levanta a un caído. La XP de una misión se entrega una sola vez aunque se reabra (`Quest.rewardGranted`).
- **Cada punto gastado se anota con el nivel que lo dio** (`PointSpend`, reglas en `characters/points.rules.ts`), empezando por el nivel más bajo con puntos sin gastar. Bajar de nivel deshace justo lo de los niveles perdidos, atributos y rangos de habilidad, y al volver a subir se reparten de nuevo. Todo lo que gaste o devuelva puntos debe escribir ahí. Los personajes anteriores (`pointsTracked: false`) reciben un historial aproximado al arrancar (`guessed`). Se ve en `PointHistory`, en la ficha del jugador y en la del máster
- **Los atributos no se reparten en pleno combate** (`allocateStatPoint`): subir Constitución curaría
- **La XP es acumulativa de verdad** (nunca se resetea a 0 al subir de nivel): `cumulativeXpForLevel(nivel) = 100 × (nivel−1)²`.

## Sistema de combate táctico (mapa 10×10)

El combate ahora se desarrolla en un mapa de cuadrícula:
- **Tamaño fijo**: 10×10 celdas (Manhattan distance)
- **Posicionamiento inicial**: El master puede colocar personajes y enemigos antes de iniciar combate (opcional, si no se usa hay auto-posicionamiento: personajes a la izquierda x=0-2, enemigos a la derecha x=7-9)
- **Schema**: `CombatParticipant.posX` y `CombatParticipant.posY` (Int?) son la ÚNICA posición en combate (la geometría pura está en `combat.grid.ts`)
- **Movimiento manual**: Click en celda vacía durante tu turno (valida distancia vs `movementLeft`)
- **Detección de oportunidades**: `combat-movement.service.ts:manualMove` busca enemigos adyacentes antes del movimiento y ejecuta ataques si te alejas
- **Visualización**: Componente `CombatGrid` (`frontend/src/components/shared/CombatGrid.tsx`) muestra el mapa con símbolos (● personajes, ◆ NPC, ▲ enemigos)

## Varios jugadores a la vez

- **Toda acción nueva que lea, decida y escriba pasa por `GameLockService`** (`backend/src/realtime/game-lock.service.ts`): `campaign(id, ...)` para lo de una campaña o su combate, `characters([ids], ...)` para lo de un personaje, que espera también a sus campañas. Se pide en el gateway, en el controlador o en `CampaignsService`, nunca en los servicios de dentro: no es reentrante y se quedaría esperándose. Las comprobaciones que dependen del estado van dentro
- La difusión por socket va dentro de la misma cola, para que nadie reciba un estado viejo después de uno nuevo
- La cola vive en memoria: vale con un solo proceso de backend, igual que las salas de Socket.IO
- `end_turn` lleva `participantId` y `round`: si ese turno ya pasó, se ignora (`isStaleTurn`)
- **Quién está presente lo decide `RoomService.isPresent`**: conectado, o ido hace menos de `ABSENT_AFTER_SECONDS` (60 si no se define). Un ausente no recibe la XP de batallas ni misiones, que se reparte entre los presentes, y su turno pasa solo si hay otro jugador en pie y conectado
- El máster mete en un combate en curso a quien llega tarde con `add_to_combat`
- **Un NPC del máster** se juega solo si el máster lleva ausente más de ese margen y hay un jugador esperando (`combat-turn.service.ts:isPlayedByAi`)
- **Si el servidor se para a mitad de un combate**, sigue al volver alguien. `Combat.turnStarted` dice si el turno actual ya había repuesto acciones y aplicado estados, para no repetirlos; `CampaignMember.leftAt` recuerda quién faltaba. Lo comprueba `combat.gateway.ts:unblockTurn` cada vez que alguien entra o sale, y lo reintenta si falla la base de datos
- La XP de una victoria se entrega en la misma transacción que cierra el combate, y la de una misión en la que la completa (`characters.service.ts:grantXp`; `announceXp` avisa después). Lo que deba ocurrir todo o nada va así
- **Peticiones repetidas**: cada petición del frontend que cambia algo lleva `Idempotency-Key` (`lib/api.ts:sendOnce`). Si la red se corta al recibir la respuesta, se repite con la misma clave y `common/idempotency.interceptor.ts` contesta lo de la primera vez sin hacerlo otra vez
- Un combate activo por campaña, y un personaje en un solo combate aunque juegue en varias
- Frontend: `useOnce` evita que un doble toque cree dos veces lo mismo. En `useCampaignSocket` los envíos usan `send`, que no guarda nada para después si no hay conexión. Al volver de un corte se piden otra vez la campaña y el chat

## Combates entre jugadores

- El máster los prepara en el mismo constructor de encuentros (`master/[code]/pvp-setup.tsx`): todos contra todos o por equipos, y las reglas (a muerte, objetos, experiencia para cada ganador). Sin enemigos ni NPC
- `Combat.pvp` guarda las reglas (`combat.pvp.ts:PvpRules`; `null` = combate normal) y `CombatParticipant.team`, el equipo. En todos contra todos cada uno es su propio equipo
- **Quién va con quién lo decide siempre `combat.sides.ts:sameSide`** (réplica en `frontend/src/lib/combat.ts`), no `isPartySide`: de ahí salen áreas, curas, ataques de oportunidad, objetos e IA de las invocaciones
- Acaba (`outcome: 'pvp'`) cuando queda un equipo con algún personaje en pie. Si no es a muerte, todos recuperan la vida y el recurso con que entraron (`startHp`, `startMp`), también si lo cierra el máster. A muerte, nadie recupera nada y los caídos se quedan a 0; el personaje nunca se borra
- Nadie entra en uno ya empezado

## NPC

- `NpcInstance.currentHp` `null` = no combate; con vida, puede entrar en un encuentro (`npcIds` en `start_combat`)
- Son siempre aliados: `combat.sides.ts` decide los bandos y el final del combate. No hay NPC hostiles; para eso están los enemigos
- `controlledByMaster`: `true` = el máster juega su turno con los mismos eventos que un jugador (`basic_attack`, `move`, `end_turn`); `false` = `enemy-ai.service.ts:resolveNpcTurn`
- `weaponDamage` (`NPC_DAMAGE_PATTERN`; `null` = desarmado, 1d4) y `accuracy` son su ataque. No guardan atributos: usan `NPC_STATS` (todo a 10)
- Los estados les afectan igual que a personajes y enemigos (`StatusEffectInstance.npcInstanceId`)
- Frontend: `frontend/src/app/master/[code]/npc-panel.tsx`. Para nombrar a un participante, usa `participantName()` de `lib/combat.ts`

## Ciclo de una campaña y sus miembros

- `Campaign.status`: `LOBBY` → `EXPLORATION` ⇄ `COMBAT`; fuera de combate el máster puede ponerla en `PAUSED` o `FINISHED` y volver (`PATCH /campaigns/:id/status`). En esos dos no se puede empezar un combate, y en `FINISHED` nadie se une
- **Una campaña `FINISHED` solo se consulta**: todo cambio del máster (misiones, NPC, enemigos, eventos, tienda, personajes) pasa por `AccessService.assertNotFinished` o `assertCharacterMaster`, dentro de la cola. En `CampaignsService`, usa `change()`. Siguen valiendo el chat, los dados, editar los datos de la campaña y expulsar. En pantalla, un `<fieldset disabled>` por sección
- `maxPlayers` no puede quedar por debajo de los jugadores que hay
- Un expulsado (`CampaignMember.kicked`) no puede volver a unirse hasta que el máster lo readmite, que borra su fila
- Expulsar, abandonar o borrar un personaje se rechaza si está en un combate activo (`AccessService.assertNotInCombat`): dejaría un hueco en los turnos
- El máster puede cambiar el personaje de un jugador por otro de los suyos (`CharacterSwitch` en su ficha, `POST /campaigns/:id/reassign-character`). `CharacterSwitchNotice` se lo dice al jugador, también si no estaba
- Borrar un personaje lo saca de sus campañas; el jugador puede volver con otro

## Chat y narración

- Las tiradas a mano (`DiceRoll`) y lo que pasa en cada combate (`CombatLogEntry`) se guardan: al entrar o recargar llegan por `GET /dice/:campaignId/rolls` y por el evento `combat_log`
- El máster contesta en privado con `recipientId` y enseña una tirada a un solo jugador con `player_only` y `targetUserId`
- El chat mezcla mensajes y tiradas; cada uno elige en su navegador si ve todas, solo las hechas a mano o ninguna (`ChatPanel`)
- Una decisión lleva al menos dos opciones distintas y se resuelve una sola vez, con una de ellas
- `ChatPanel` es el chat compartido por jugador y máster. `MASTER_PRIVATE` solo lo ven el máster y su autor, también en el historial (`GET /chat/:campaignId/messages`)
- El jugador ve la narración en `StoryPanel`. Al entrar o recargar, `hydrateEvents` y `hydrateChat` recuperan lo anterior

## Sistema de habilidades con puntos y mejoras progresivas

Cada personaje tiene un árbol de habilidades que desbloquea por niveles, con sistema de puntos para gestionar el progreso:

### Mecánica de puntos
- **4 tiers**: niveles 5, 10, 15, 20
- **3 opciones únicas por tier** (sin repeticiones de habilidades entre tiers)
- **Puntos de habilidad**: Ganas 1 punto cada 2 niveles (máximo 10 puntos a nivel 20)
- **La habilidad inicial se mejora desde el nivel 2**: si no está en el árbol, sale en el tramo 1 (`STARTING_TIER`). Lo ya aprendido se puede mejorar aunque su tramo siga cerrado
- **Quien baja de nivel pierde los rangos comprados con puntos de los niveles perdidos.** Lo que conserva de un tramo superior a su nivel no puede usarlo ni mejorarlo hasta recuperarlo (`combat.skills.ts:skillRequiredLevel`, replicada en `frontend/src/lib/skills.ts`)
- **Schema**: `Character.skillPoints: Int @default(0)` + `CharacterSkill.rank: Int @default(1)`

### Mejora progresiva (Rangos I-X)
- **95 habilidades totales**: 85 mejorables + 10 únicas de enemigos
- **Escalado hasta Rango X (10)**: Las habilidades mejorables pueden subirse hasta 10 veces
- **`skills.json` estructura**:
  - `upgradeable: true` → puede mejorarse hasta `maxRank: 10`
  - `upgradeable: false` → habilidad única que se bloquea tras aprenderla
  - `rankBonuses: { "1": {...}, "3": {...}, "5": {...}, "7": {...}, "10": {...} }` → escalado específico por rango
- **Tipos de escalado**: bonusDamageDie (1d6 → 2d6 → 3d6...), damageDie (d6 → d8 → d10...), damageMultiplier (1.0 → 1.2 → 1.5...), accuracyBonus, critBonus, reducción de coste

### Backend
- **`characters.service.ts:chooseSkill`**:
  - Valida `skillPoints > 0` antes de permitir la acción
  - Verifica `skill.upgradeable !== false` y `currentRank < maxRank`
  - Rechaza la petición si `fromRank` (el rango que veía el jugador al pulsar) ya no es el actual: así un doble toque no gasta dos puntos
  - Incrementa `rank` si ya está aprendida, o crea nueva con `rank: 1`
  - Decrementa `skillPoints`
- **`characters.service.ts:dmAdjustXp`**: Al subir de nivel, calcula `Math.floor(newLevel / 2)` y otorga puntos automáticamente
- **`characters.service.ts:getAvailableSkillChoices`**: Devuelve árbol con `skillPoints`, `maxSkillPoints`, y para cada skill: `currentRank`, `nextRank`, `isMaxed`, `canUpgrade`, `nextRankBonuses`
- **Funciones auxiliares**: `romanNumeral(1-10)` para mostrar I-X, `getSkillRankBonuses(skill, rank)` para interpolar escalado

### Frontend
- **Componente `SkillTree`** (`frontend/src/components/shared/SkillTree.tsx`):
  - Header con contador de puntos disponibles (`skillPoints / maxSkillPoints`)
  - Tarjetas de habilidad con indicadores de progreso (1/10, 5/10, etc.)
  - Color coding: gold (puntos disponibles), arcane (puede mejorar), stone (bloqueada/sin puntos)
  - Modal detallado con comparación lado a lado:
    - Stats actuales (rango actual)
    - Stats del siguiente rango (preview de mejoras)
    - Barra de progreso visual (currentRank/maxRank)
- **Display**: Las habilidades mejoradas se muestran como "Bola de Fuego II", "Tajo III", "Furia Berserker X", etc.

### Ejemplo de árbol en `classes.json`
```json
"skillTiers": {
  "5": ["cleave", "heavy_blow", "shield_bash"],
  "10": ["whirlwind", "precise_strike", "battle_cry"],
  "15": ["berserk", "execute", "shield_wall"],
  "20": ["rampage", "final_stand", "titans_grip"]
}
```

### Ejemplo de escalado en `skills.json`
```json
{
  "id": "power_strike",
  "name": "Golpe Poderoso",
  "upgradeable": true,
  "maxRank": 10,
  "bonusDamageDie": "1d6",
  "damageMultiplier": 1.0,
  "rankBonuses": {
    "1": {"bonusDamageDie": "1d6", "damageMultiplier": 1.0},
    "3": {"bonusDamageDie": "2d6", "damageMultiplier": 1.2},
    "5": {"bonusDamageDie": "3d6", "damageMultiplier": 1.4},
    "7": {"bonusDamageDie": "3d8", "damageMultiplier": 1.6},
    "10": {"bonusDamageDie": "4d8", "damageMultiplier": 1.9}
  }
}
```

## Sistema de roles unificado

`User.role` enum (`PLAYER` | `MASTER`) todavía existe por compatibilidad con datos existentes, pero ahora funciona como una **capacidad auto-otorgada**:

- **Registro**: Todos los nuevos usuarios se crean como `PLAYER` (sin elegir rol al registrarse)
- **Auto-upgrade**: Al crear su primera campaña, el usuario se promociona automáticamente a `MASTER` (`campaigns.service.ts:create`)
- **Permisos**: `role === 'MASTER'` (`DmGuard`) solo significa "dirige alguna campaña". Toda acción sobre una campaña, personaje o combate, por REST o por socket, debe comprobar además con `AccessService` (`backend/src/access/access.service.ts`) que es la suya
- **Datos de campaña**: lo que sale del servidor pasa por `withoutPassword` (`campaigns/campaign.view.ts`); nunca devuelvas el `passwordHash`
- **Backward compatible**: Usuarios existentes con `MASTER` o `PLAYER` siguen funcionando; no se necesita migración

Un usuario con role `MASTER` puede crear campañas Y jugar personajes. Un usuario con role `PLAYER` puede crear personajes, y si crea una campaña se convierte automáticamente en `MASTER`.

## Patrones de frontend

- Cada página de interfaz (`player`, `master`) usa el hook compartido `useCampaignSocket` (`frontend/src/hooks/useCampaignSocket.ts`) para todos los namespaces de Socket.IO (`/`, `/combat`, `/chat`, `/dice`, `/narrative`, `/lobby`). No crear sockets sueltos fuera de ese hook.
- Los catálogos (razas, clases, objetos, habilidades) se cargan vía `api.getContent(tipo)` y se resuelven por id→nombre en el cliente con `localizeName()` de `frontend/src/lib/stats.ts` — nunca mostrar el id interno (`"warrior"`) al usuario, siempre el nombre localizado (`"Guerrero"`).
- **Componentes compartidos reutilizables** en `frontend/src/components/shared/`:
  - `StatBar` — Barras de vida/maná con colores
  - `ActionTracker` — Indicadores de acciones usadas en turno
  - `SkillTooltip` — Tooltips para habilidades
  - `CombatGrid` — Mapa táctico de combate
  - `ChatPanel` — Chat de la campaña con canales
  - `SkillTree` — Árbol de habilidades interactivo
  - `EquipmentSlots` — Componente de equipamiento (disponible pero no usado actualmente, la UI de slots está inline en `player/[code]/page.tsx`)
  - `DetailTooltip` — Tooltips universales para mostrar detalles (razas, clases, items, enemigos)
  - `DetailModal` — Versión modal de DetailTooltip para móvil
- **Middleware deshabilitado** — `frontend/src/middleware.ts` existe pero está deshabilitado (retorna `NextResponse.next()` para todas las rutas). La autenticación se maneja a nivel de página, no en middleware. No usar middleware para auth.
- **No guardar `rpg_role` en localStorage** — solo `rpg_token`. El rol viene en el JWT y se resuelve en el backend.
- **Auto-guardado**: Los formularios de edición (nombres de personajes, configuración de campañas) guardan automáticamente al perder foco (onBlur) o al presionar Enter. "Editar campaña" guarda además al dejar de escribir. `useUnsavedWarning` pregunta antes de recargar o cerrar con algo sin guardar.
- **Salir**: `SessionButtons` en el header de cada sala: "← Lobby" no cierra la sesión, "Cerrar sesión" sí.
- **Cuenta borrada**: `JwtStrategy` comprueba en cada petición que la cuenta del token exista; si no, 401
- **Sesión**: cada página usa `useSession`. Si el servidor rechaza el token (401 o el evento `session_expired` de cualquier socket), vuelve al inicio de sesión y dice por qué
- **Quién falta**: `AbsentNotice` lo dice en todas las pestañas del jugador, máster incluido, y `OfflineTurnNotice` qué pasará con su turno
- **Al volver**, `lib/characterChanges.ts` compara el personaje con lo último que se vio en ese navegador y cuenta lo que ha cambiado
- **Listas que crecen por abajo** (chat, dados): `useScrollToLatest`
- **Avisos**: toda acción que pueda fallar enseña el motivo (`components/shared/Notices.tsx`). Los fallos de los sockets de sala y narración llegan por `actionError`, y la pérdida de conexión por `connectionLost`, del hook `useCampaignSocket`.

## Sincronización en tiempo real

El sistema emite eventos de Socket.IO para mantener todas las pantallas sincronizadas:

- **`combat_state_updated`**: Emitido después de cada acción de combate (ataque, habilidad, movimiento, fin de turno) — todas las pantallas se actualizan
- **`campaignChanged`** / **`campaignChangedAt`**: Timestamp actualizado cuando hay cambios fuera de combate (oro, XP, items, misiones)
- **`opportunity_attack`**: Emitido cuando se ejecuta un ataque de oportunidad (con detalles completos del ataque)
- **`presence_update`**: `{ connected: [{ id, displayName }] }`, la lista completa de quién está conectado, sin repetidos (`RoomService.announcePresence`)
- **`lobby_updated`**: Cambios en miembros de una campaña específica
- **`campaign_list_updated`**: Emitido globalmente a todos los clientes del lobby cuando se crea, edita o elimina una campaña — permite sincronización instantánea de las listas sin recargar
- **`combat_sync`**: El combate activo (o `null`), enviado a cada cliente al conectar — así se recupera tras recargar o perder la red
- **`combat_log`**: Justo después de `combat_sync`, el registro del combate en curso o, si no hay, del último, con su `outcome` y `summary`
- **`combat_finished`**: Fin del combate con `outcome` (`victory` | `defeat` | `pvp`) y `summary` (quién gana y quién recibe la XP); sin `outcome` si lo cierra el máster
- **`player_kicked`** / **`campaign_deleted`**: cada pantalla vuelve a pedir la campaña y descubre si ya no puede estar en ella
- **`character_hp_updated`**: Actualización de HP de un personaje (incluye `characterId`, `currentHp`, `isAlive` y, fuera de los golpes, `currentMp`) — permite que los jugadores vean su HP actualizado en tiempo real cuando reciben daño de enemigos

El hook `useCampaignSocket` escucha todos estos eventos y actualiza el estado local automáticamente.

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

Esto permite a todos los jugadores ver exactamente qué hicieron los enemigos durante sus turnos.

## Sistema de equipamiento completo

El modelo de items ha evolucionado desde un booleano `equipped` a **9 slots específicos**:
- **Cabeza**: `helmet`
- **Torso**: `armor`
- **Accesorios**: `accessory1`, `accessory2`
- **Anillos**: `ring1`, `ring2`
- **Cuello**: `necklace`
- **Armas**: `mainHand`, `offHand`

**Schema**: `InventoryItem.equippedSlot: String?` (null = no equipado)

**Migración aplicada**: `20260823160900_equipment_slots` — convirtió datos existentes del sistema viejo al nuevo

**Restricciones**:
- Armas `handedness: "two"` vacían automáticamente `offHand` al equiparse
- No se puede equipar nada en `offHand` si `mainHand` tiene un arma a dos manos
- Items con `equipable.slot` definen qué slot ocupan en `content/items.json`

- Un objeto solo cabe en su slot. Los numerados son intercambiables: un anillo `ring1` también va en `ring2`
- `armorBonus`/`equipmentBonus` suman en cualquier slot, escudos incluidos; `weaponDamage` solo en `mainHand`
- En combate, cambiar de equipo es la acción secundaria del turno propio
- Al cambiar de equipo, vida y recurso se recortan a su nuevo máximo (`characters.service.ts:clampVitals`)

## Economía: tienda, intercambio y fabricación

- `backend/src/economy/`: reglas puras en `economy.rules.ts`, operaciones en `economy.service.ts`. Precios, tiendas, recetas y equipo inicial salen de `items.json`, `shops.json`, `recipes.json` y `classes.json` (formato en `backend/content/README.md`)
- `Campaign.openShopId` es la tienda que el máster tiene abierta (`PUT /campaigns/:id/shop`; `null` = ninguna)
- Comprar, vender, dar y fabricar usan siempre el personaje con el que el usuario juega en esa campaña, y solo en `EXPLORATION`. Tirar vale para el dueño y para su máster
- **Todo lo que cambie el oro o mueva objetos** va en una transacción con `lockCharacters`, `addItem` y `takeFromStack` (`characters/inventory.util.ts`): así dos peticiones a la vez no gastan el mismo oro ni duplican objetos
- Los equipables se guardan de uno en uno; el resto se apila por `itemId`
- Frontend: `player/[code]/shop-panel.tsx`, `crafting-panel.tsx`, `item-actions.tsx` y `master/[code]/shop-control.tsx`. El hook `useAction` muestra el resultado de una acción y evita el doble toque

**Consumibles**: su efecto es el campo `usable` de `content/items.json`; el formato está en `backend/content/README.md`. Reglas en `combat/combat.items.ts`, ejecución en `combat/combat-items.service.ts`.

**Frontend**: El inventario muestra el slot equipado ("Equipado en: mainHand") y permite equipar/desequipar con click.

## Creación de personaje mejorada

La creación de personaje en `/lobby` ahora usa un wizard de 5 pasos:

1. **Nombre**: Input con validación y autoenfoque
2. **Raza**: Tarjetas visuales de 11 razas con preview de stats, flavor text y modal de detalles
3. **Clase**: Tarjetas visuales de 13 clases con HP, recurso, stats y modal de detalles
4. **Trasfondo**: Tarjetas de `content/backgrounds.json` con los atributos, objetos y oro que cambia sobre la clase elegida
5. **Apariencia**: Textarea opcional y resumen de con qué empezará (`GET /characters/preview`)

`characters.service.ts:startingState` calcula el personaje inicial y lo usan tanto ese resumen como la creación: no repitas esas cuentas en el frontend. Las reglas puras del trasfondo están en `characters/background.rules.ts` y el formato, en `backend/content/README.md`. `Character.backgroundId` es `null` en los personajes anteriores a los trasfondos.

El wizard muestra un progress indicator y permite navegar hacia atrás. Cada raza y clase tiene un botón "Ver detalles" que abre un modal completo con toda la información.

## Interfaz de master mejorada

El panel de master ahora incluye:

- **Vista de mapa**: Botón "Ver Mapa" en combate que expande el mapa táctico
- **Catálogo de enemigos categorizado**: Secciones colapsables por categoría (Bestias, No-muertos, etc.) con tooltips de detalles completos
- **Catálogo de items categorizado**: Secciones colapsables por tipo (Armas, Armaduras, Consumibles, etc.) con tooltips de detalles
- **Ajustes narrativos**: HP/oro/XP fuera de combate con feedback visual
- **Misiones con XP**: Auto-asignación de XP al completar misiones

## Migraciones

Cuando cambies `schema.prisma`:

1. **Crear la migración**, siempre contra una base de pruebas vacía: `npx prisma migrate dev --name <algo-descriptivo>`. No uses `db push`: deja la base sin historial de migraciones
2. **Actualizar una base con partidas**: `npm run update-db` (copia de seguridad, reparación del historial y `migrate deploy`). Nunca `migrate dev` sobre ella: puede proponer borrarla
3. **Nunca** uses `migrate reset` salvo que el usuario quiera borrar todos los datos a propósito
4. **Siempre** ejecuta `npx prisma generate` después de cambios al schema

Migraciones recientes importantes:
- Sistema de 9 slots de equipamiento
- Campo `rank` en CharacterSkill para habilidades mejoradas
- Campos `posX`/`posY` en CombatParticipant para mapa táctico
- `point_spends`: qué se eligió con los puntos de cada nivel

## Scripts de mantenimiento

El proyecto incluye scripts útiles en `backend/scripts/` (ejecutar desde `backend/`):

- **`npm run update-db`** — Copia de seguridad en `backups/` y actualización de una base con datos
- **`npm run clear-logs`** — Vacía `logs/errors.log` y `backend.log` después de revisar errores
- **`npm run reset-db --confirm`** — Borra TODOS los datos (usuarios, personajes, campañas, combates)
- **`npm run reset-game --confirm`** — Borra datos de juego pero mantiene usuarios (personajes, campañas, combates se eliminan)
- **`npm run check-users`** — Lista todos los usuarios con su rol y fecha de creación

Ver `backend/scripts/README.md` para detalles completos de cada script.

## Health checks y monitoreo

- **Endpoint `/api/health`** — Health check para monitoreo (no requiere autenticación)
- **Endpoint `/api/health/live`** — Liveness probe (verifica que el servidor responde)
- **Endpoint `/api/health/ready`** — Readiness probe (verifica conexión a DB)

Implementado en `backend/src/health/health.module.ts` para integración con Docker/Kubernetes.

## Testing

- **Tests unitarios de fórmulas de combate**: `backend/src/combat/combat.formulas.spec.ts`
- Ejecutar tests: `npm test` (desde `backend/`)
- Los tests cubren las fórmulas críticas: `abilityModifier`, `maxHp`, `maxResource`, `levelForXp`

## Verificación antes de dar algo por terminado

Antes de considerar un cambio hecho:

1. `npx tsc --noEmit` en frontend y backend para chequeo de tipos
2. Verificar que el backend arranca sin errores (`npm run start:dev`)
3. Probar manualmente la funcionalidad añadida/modificada
4. Si modificaste fórmulas de combate, ejecuta `npm test` en backend
5. Revisar módulos de NestJS por dependencias circulares al añadir servicios nuevos

## Conexión externa

Para permitir acceso externo sin instalación local:

1. Abre puertos **3000** y **3001** en el router (TCP)
2. No hace falta configurar la IP: `frontend/src/lib/server.ts` usa la misma máquina desde la que se abre la web, y `backend/src/common/cors.ts` acepta ese origen. Nunca escribas IPs reales en el repositorio (es público)
3. Comparte `http://TU_IP_PUBLICA:3000/lobby`

Ver `CONEXION_EXTERNA.md` para detalles completos.

## Publicación en internet

`render.yaml` publica web y servidor como un solo servicio en Render, con la base en Neon. Pasos en `PUBLICAR.md`.

- `SERVE_WEB=true`: el backend sirve también la web compilada (`common/serve-web.ts`), y `NEXT_PUBLIC_SAME_ORIGIN=true` (al compilar) hace que la web llame a su propia dirección. En el PC no se usa ninguna de las dos
- `DATABASE_KEEPALIVE_SECONDS`: consulta periódica para que Neon no se duerma y corte las conexiones durante una pausa
- `npm run deploy-db` aplica las migraciones al publicar. `common/database-url.ts` quita el `-pooler` de Neon
- El disco es temporal: no guardes nada en archivos
- `PrismaService` sale solo de `PrismaModule` (global). No lo pongas en los `providers` de otro módulo: abriría otro cliente

## Troubleshooting

Para problemas comunes (errores de conexión, Socket.IO, CORS, tokens, etc.), consultar `TROUBLESHOOTING.md` en la raíz del proyecto. Incluye:
- Problemas de autenticación y tokens
- Errores de Socket.IO y conexiones WebSocket
- Problemas de CORS en desarrollo/producción
- Errores de base de datos y Prisma
- Guía de depuración con logs

## Deprecations

- **`/screen/[code]`**: Sin actualizaciones desde agosto 2026. Toda la funcionalidad de visualización está ahora en `/player` y `/master` con sus respectivas vistas de mapa. Mantenido solo por compatibilidad con sesiones antiguas que puedan tenerlo abierto. Se abre solo con el código, salvo en campañas con contraseña, que exigen la sesión de un participante (`campaigns.service.ts:assertCanWatch`).

## Correcciones recientes (Agosto 2026)

### Bug fixes implementados

1. **Habilidad "shield_bash" faltante**
   - Añadida la habilidad "Golpe de Escudo" (`shield_bash`) que estaba referenciada en el árbol de habilidades del Guerrero pero no existía en `skills.json`
   - Stats: +1d6 daño bonus, aplica estado "stunned" por 2 turnos
   - Ubicación: `backend/content/skills.json`

2. **Sincronización del lobby al crear/editar campañas**
   - Implementado evento global `campaign_list_updated` que se emite cuando se crea, edita o elimina una campaña
   - Todos los usuarios con el lobby abierto ven los cambios instantáneamente sin recargar
   - Solución: Inyección lazy de `LobbyGateway` en `CampaignsService` para evitar dependencias circulares
   - Frontend: Hook de socket en `lobby/page.tsx` que escucha el evento y refresca automáticamente las listas

3. **Visualización de turnos de enemigos en combate**
   - Añadido panel visual en pantallas de jugador y master que muestra el log de acciones de enemigos
   - Muestra: nombre del enemigo, objetivo, si impactó/falló, daño infligido, si fue crítico
   - El `turnLog` ya se generaba correctamente en el backend, solo faltaba mostrarlo en el frontend
   - Componentes actualizados: `player/[code]/page.tsx` y `master/[code]/page.tsx`

4. **Actualización de HP del jugador en su pantalla durante combate**
   - Los jugadores ahora ven su HP actualizado en tiempo real cuando reciben daño de enemigos
   - Implementado en `combat.gateway.ts`: emite `character_hp_updated` después de procesar el `turnLog`
   - El frontend ya tenía el sistema `characterHp` preparado, solo faltaba emitir los eventos correctamente

### Expansión de contenido

- **Items expandidos de 38 a 151** objetos:
  - 49 armas (de todas las categorías con variantes elementales y especiales)
  - 24 armaduras (desde cuero hasta mithril y armaduras únicas)
  - 41 accesorios (anillos, amuletos, capas, cinturones, botas, guantes)
  - 16 consumibles (3 niveles de pociones + utilidades)
  - 8 materiales de crafteo (común a legendario)
  - 7 objetos de misión + 6 tesoros
- Todos los items equipables correctamente configurados con slots, stats y bonuses
- Categorías dinámicas funcionando sin cambios en el código

### Rediseño completo del sistema de habilidades

**Problema**: El sistema anterior permitía repetir habilidades entre tiers infinitamente sin control, sin sistema de puntos, y sin escalado definido para las mejoras.

**Solución implementada**:

1. **Sistema de puntos de habilidad**:
   - Añadido campo `Character.skillPoints: Int @default(0)` al schema
   - Mecánica: 1 punto cada 2 niveles (máximo 10 puntos a nivel 20)
   - Validación en `chooseSkill`: verifica puntos disponibles antes de permitir aprender/mejorar
   - Auto-otorgamiento al subir de nivel en `dmAdjustXp`

2. **Árboles sin duplicados + 39 habilidades nuevas**:
   - Eliminadas TODAS las repeticiones de habilidades entre tiers en `classes.json`
   - Creadas 39 habilidades nuevas (3 por clase, una para cada tier 10/15/20)
   - Ahora cada tier tiene exactamente 3 opciones únicas
   - Total: **95 habilidades** (85 mejorables + 10 únicas de enemigos)

3. **Escalado progresivo hasta Rango X**:
   - Todas las habilidades mejorables tienen `upgradeable: true`, `maxRank: 10`
   - Campo `rankBonuses` en cada habilidad con escalado específico por rango (1, 3, 5, 7, 10)
   - Tipos de escalado: daño (1d6→2d6→3d6→3d8→4d8), multiplicadores (1.0→1.2→1.5...), precisión, crítico, reducción de coste
   - Habilidades únicas tienen `upgradeable: false` y se bloquean tras aprenderse

4. **Frontend interactivo mejorado**:
   - Componente `SkillTree` completamente rediseñado
   - Contador de puntos disponibles visible en header
   - Tarjetas con progreso visual de rangos (3/10, 7/10, etc.)
   - Modal detallado con comparación antes/después al mejorar
   - Indicadores visuales: gold (puede aprender/mejorar), arcane (aprendida y mejorable), stone (bloqueada)
   - Funciones romanas I-X para mostrar rangos

5. **Backend con validaciones robustas**:
   - `getAvailableSkillChoices`: devuelve árbol completo con estado de cada habilidad (currentRank, nextRank, isMaxed, canUpgrade, nextRankBonuses)
   - `chooseSkill`: valida puntos, upgradeable, maxRank antes de ejecutar
   - Función `getSkillRankBonuses(skill, rank)` interpola valores entre rangos definidos
   - Soporte para mostrar stats específicos del rango en tooltips y modales

**Habilidades nuevas creadas**: battle_cry, shield_wall, titans_grip (Guerrero), holy_strike, blessing_of_protection, divine_shield (Paladín), reckless_assault, intimidating_roar, savage_blow (Bárbaro), ice_shard, flame_burst, arcane_barrage (Mago), curse_of_agony, life_drain, shadow_bolt (Brujo), empowered_spell, quickened_bolt, wild_magic_surge (Hechicero), hammer_of_justice, consecration, avenging_wrath (Clérigo), entangling_roots, moonfire, natures_wrath (Druida), cheap_shot, kidney_shot, eviscerate (Pícaro), roundhouse_kick, pressure_point, chi_burst (Monje), serpent_sting, volley, kill_shot (Explorador), song_of_valor, cutting_words, vicious_mockery (Bardo), drain_life, bone_spear, death_coil (Nigromante)
esta
### Correcciones adicionales (25 Agosto 2026)

1. **Manejo de errores en combate con contención**
   - **Problema**: Los errores al usar habilidades (ej. sin maná suficiente) mostraban "Internal server error" y bloqueaban todas las acciones posteriores
   - **Solución**: Añadido try-catch en `combat.gateway.ts` para `use_skill` y `basic_attack`
   - Los errores se envían solo al cliente que intentó la acción (`client.emit('exception')`)
   - El combate continúa funcionando normalmente después del error
   - Mensajes de error claros: "No tienes maná suficiente para esta habilidad"
   - Archivos modificados: `backend/src/combat/combat.gateway.ts`

2. **Restauración automática de HP/MP al subir de nivel**
   - **Problema**: Al ganar XP y subir de nivel, el HP y MP del personaje no se restauraban, dejando al jugador sin recursos hasta descansar
   - **Solución**: Modificado `dmAdjustXp` en `characters.service.ts` para restaurar automáticamente HP y MP al máximo cuando se gana un nivel
   - Calcula correctamente maxHp usando `maxHp(baseHp, hpPerLevel, level, conModifier)`
   - Calcula correctamente maxMp usando `maxResource(resourceBase, resourcePerLevel, level, statModifier)` según el recurso de la clase
   - Archivos modificados: `backend/src/characters/characters.service.ts`

3. **Visualización mejorada de habilidades con rangos**
   - **Problema**: Las habilidades no mostraban sus valores actualizados al mejorar de rango (ej. daño 1d4→2d4), mostraban "gratis" sin contexto
   - **Solución**: Implementada función `applyRankBonuses()` en el frontend que aplica los bonuses según el rango actual
   - Las habilidades ahora muestran:
     - Coste actualizado (0 MP = "Gratis", otros valores en MP)
     - Rango actual si está mejorada (ej. "Bola de Fuego Rango 5")
     - Tooltip detallado con stats completos: daño base, daño extra, multiplicador, precisión, crítico
     - Progreso visual del rango (ej. [5/10])
   - Los stats se interpolan correctamente entre rangos definidos en `rankBonuses`
   - Archivos modificados: `frontend/src/app/player/[code]/page.tsx`

4. **UI de slots de equipamiento vacíos**
   - **Problema**: Solo se mostraban items equipados, no se veían slots vacíos disponibles
   - **Solución**: Rediseñada la sección de equipamiento para mostrar SIEMPRE los 9 slots
   - Cada slot muestra:
     - Icono representativo (⛑️ Casco, 🛡️ Armadura, ⚔️ Mano Principal, etc.)
     - Nombre en español del slot
     - Estado "Vacío" si no hay nada equipado, o el item equipado con su info completa
   - Contador visual: "Equipamiento (3/9 slots)"
   - Archivos modificados: `frontend/src/app/player/[code]/page.tsx`

5. **Confirmación de sincronización en tiempo real**
   - Items, oro y XP se actualizan en tiempo real en la pantalla del jugador cuando el master los otorga
   - Implementado mediante listeners de eventos `resourceUpdate` y `itemGranted` en `useCampaignSocket`
   - No requiere F5 para ver cambios
   - Archivos involucrados: `frontend/src/app/player/[code]/page.tsx`, `frontend/src/hooks/useCampaignSocket.ts`
