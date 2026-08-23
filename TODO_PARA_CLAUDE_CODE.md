# TODO para Claude Code — retomar donde se quedó

Este zip contiene el proyecto **hasta el punto estable anterior a un refactor que se quedó a medias** (el entorno de la IA se reinició dos veces seguidas a mitad de trabajo y se perdieron los archivos nuevos, aunque el diseño ya estaba decidido). Este documento describe exactamente qué construir para retomarlo, en el orden que pidió el usuario.

## Petición original del usuario (pendiente, en este orden de prioridad)

1. **Refactorizar `combat.service.ts` primero** (estaba muy crecido: turnos, ataques, movimiento, IA, todo junto).
2. Confirmar/dejar el registro de "quién atacó a quién y cuánto daño" para los enemigos **sin necesidad de mostrar la tirada de dado** (ya lo pidió explícitamente simplificado — no hace falta retransmitir cada roll de un enemigo, basta un log tipo "Goblin atacó a Thalor: 8 de daño").
3. **Implementar de verdad los estados alterados** (veneno, aturdido...) — hoy se crean en `StatusEffectInstance` pero nunca se procesan.
4. **Ampliar y asignar arquetipos de IA de enemigo** — hoy solo existe `aggressive_weakest`.
5. **Sistema de recurso de clase** (maná/furia/etc.): que crezca con el nivel según la clase, con un modificador de la estadística que mejor encaje por clase (ej. Guerrero: "Furia" en vez de "Maná", escalando con Fuerza o Constitución en vez de Inteligencia).
6. **Aplicar de verdad los slots de equipamiento ampliados** (casco, armadura, accesorio 1/2, anillo 1/2, colgante, arma principal, arma secundaria) — se preguntó "¿los slots no los aplicaste?" porque en la vuelta anterior solo se implementó equipar arma/armadura/accesorio de forma genérica (un booleano `equipped`, sin slots específicos). Hace falta el sistema de slots real.
7. **Más categorías de armas** (a una mano / a dos manos como mínimo, para poder validar combos de mano principal + secundaria).

## Diseño ya decidido para el refactor (paso 1) — implementar exactamente así

Se estaba dividiendo `backend/src/combat/combat.service.ts` (monolítico) en servicios especializados, con este árbol de dependencias **sin ciclos** (importante: verificarlo al implementar, NestJS falla en arranque si hay una dependencia circular entre módulos):

```
CombatMovementService     (Prisma)                           — hoja, sin dependencias de otros combat-*
StatusEffectsService      (Prisma, Content)                  — hoja
CombatLifecycleService    (Prisma, Content, CharactersService) — hoja
CombatAttackService       (Prisma, Content, CharactersService, CombatMovementService, CombatLifecycleService)
EnemyAiService            (Prisma, Content, CombatAttackService, CombatMovementService)
CombatTurnService         (Prisma, CombatLifecycleService, StatusEffectsService, EnemyAiService)
CombatService (fachada)   (CombatLifecycleService, CombatAttackService, CombatMovementService, CombatTurnService)
```

`CombatService` debe mantener **exactamente los mismos métodos públicos que ya usan `combat.gateway.ts` y `combat.controller.ts`** (no tocar esos dos archivos): `startCombat`, `getCombatState`, `findActiveByCampaign`, `finishCombat`, `useSkill`, `basicAttack`, `dmAdjustHp`, `move`, `endTurn`. Cada uno simplemente delega al servicio correspondiente.

### Responsabilidades de cada servicio nuevo

- **`combat-movement.service.ts`**: `moveIntoRange(actorParticipantId, actorSnapshot, targetSnapshot, range)` — mueve automáticamente hacia el objetivo hasta quedar a `range` casillas o hasta gastar el movimiento disponible, actualiza posición en BD y descuenta `movementLeft`. Devuelve `{inRange, moved, distanceRemaining}`. También `distanceBetween(a, b)` (Manhattan) y `manualMove(participantId, toX, toY)` (legado, ya no se usa desde el flujo normal pero se mantiene por si el gateway lo llama).

- **`combat-lifecycle.service.ts`**: `startCombat`, `getCombatState` (con `sortByInitiative`), `findActiveByCampaign`, `finishCombat`, `checkAndFinishCombat` (detecta derrota/victoria y reparte XP de victoria vía `CharactersService.dmAdjustXp`). Es la única pieza de la que depende `CombatAttackService` para saber "¿se acabó el combate tras este golpe?" — así se evita el ciclo Attack↔Turn.

- **`combat-attack.service.ts`**: `snapshot(participantId)` (construye stats efectivas + posición + arma equipada), `assertMainAction`/`consumeMainAction` (economía de turno), `useSkill`, `basicAttack`, `applyDamageToParticipant` (acota en 0, marca `isAlive`), `dmAdjustHp` (ajuste libre del máster, acotado a la vida máxima real). Aquí vive el modelo d20+modificador vs Armadura ya implementado — no rediseñarlo, solo moverlo.

- **`status-effects.service.ts`** *(nuevo, no migrado — hay que escribirlo)*: `processTurnStart(characterId, enemyInstanceId)`. Al empezar el turno de alguien: busca sus `StatusEffectInstance` activas, para cada una consulta `content/status_effects.json` por `numericEffect.type` (`"damage_per_turn"` → aplica daño; `"skip_turn"` / `"cannot_use_main_action"` → marca `skipTurn: true`), descuenta `remainingTurns`, borra las que lleguen a 0. Devuelve `{ticks: [...], skipTurn, hpAfter}`.

- **`enemy-ai.service.ts`**: `resolveEnemyTurn(combatId, enemyParticipantId)` — reúne objetivos alcanzables (personajes vivos a distancia ≤ movimiento+1), pide a `enemy-ai.ts` (registro de comportamientos puros) a quién atacar según el `behavior` de la plantilla del enemigo, y ejecuta la acción llamando a `CombatAttackService.basicAttack` (o `.useSkill` si el comportamiento es `spellcaster` y la criatura tiene una habilidad propia en `content/skills.json` con `owner === <id de la criatura>`). Debe devolver un resumen ligero `{actorName, targetName, hit, damage, isCritical}` — **sin la tirada completa**, tal y como pidió el usuario en este mensaje.

- **`combat-turn.service.ts`**: `endTurn(combatId)` — avanza el puntero de turno, procesa estados alterados del nuevo participante actual (`StatusEffectsService`), si es un enemigo y no está aturdido/congelado llama a `EnemyAiService.resolveEnemyTurn` y sigue encadenando hasta que le toque a un jugador o el combate termine. Devuelve `{...estadoDeCombate, turnLog: [...], statusLog: [...]}` — `turnLog` son los resúmenes de ataque de cada enemigo en la cadena (sin dados), `statusLog` son los ticks de estado alterado aplicados.

### Frontend a actualizar tras el refactor

- `useCampaignSocket.ts`: el evento `turn_advanced` ahora trae también `turnLog`/`statusLog` — mostrarlos como líneas de texto simples (sin dados) en el panel de combate del máster y quizá en la Pantalla General ("Goblin atacó a Thalor: 8 de daño").
- Nada más debería cambiar en el frontend si la fachada de `CombatService` mantiene la misma forma de respuesta que antes para `skill_resolved`/`combat_started`/`hp_updated`.

## Paso 4 — Arquetipos de IA (diseño ya decidido, solo falta escribir el archivo)

`backend/src/combat/enemy-ai.ts` — registro de funciones puras `EnemyBehaviorFn = (candidates, context) => participantId | null`:

- `aggressive_weakest` (ya existía): ataca al de menos vida actual entre los alcanzables.
- `tank`: ataca al más CERCANO entre los alcanzables (sin táctica).
- `coward`: si `context.selfHpRatio < 0.3`, no ataca (huye); si no, se comporta como `aggressive_weakest`.
- `boss`: ataca al de MÁS vida actual entre los alcanzables (va a por la amenaza grande).
- `spellcaster`: decide el objetivo igual que `aggressive_weakest`, pero `EnemyAiService` es quien decide lanzar su habilidad propia en vez de golpe básico (ver arriba).
- `support`: de momento cae en `aggressive_weakest` — construir cuando haga falta un motor de "aliado más herido" (no existe todavía apuntar a otro enemigo como objetivo).

Asignación sugerida en `content/enemies.json` (por tema, no solo por mecánica):
```
goblin       → coward           (huye al 30% de vida, encaja con el arquetipo clásico)
wild_wolf    → aggressive_weakest (caza en manada al más débil)
skeleton     → tank              (sin instinto de supervivencia, ataca al más cercano)
dark_shaman  → spellcaster       (lanza "Bola Oscura" en vez de golpear)
ogre         → boss              (va a por la amenaza más grande)
```

## Paso 5 — Recurso de clase (maná/furia) por clase y nivel

Extender `content/classes.json` con algo como:
```json
{
  "id": "warrior",
  "resourceName": "Furia",
  "resourceStat": "str",
  "resourceBaseAtLevel1": 20,
  "resourcePerLevel": 3
}
```
```json
{
  "id": "mage",
  "resourceName": "Maná",
  "resourceStat": "int",
  "resourceBaseAtLevel1": 50,
  "resourcePerLevel": 8
}
```
Nueva fórmula en `combat.formulas.ts`, análoga a `maxHp`:
```ts
export function maxResource(base: number, perLevel: number, level: number, statModifier: number): number {
  const extraLevels = Math.max(0, level - 1);
  return base + statModifier + extraLevels * (perLevel + statModifier);
}
```
Sustituir el `maxMana` plano (`50 + INT×10`) por esto en todos los sitios donde se usa (igual que se hizo con `maxHp` — buscar `maxMana(` en `characters.service.ts` y `combat-attack.service.ts`/`combat.service.ts`).

**Frontend**: la barra de "Maná" debe mostrar el `resourceName` de la clase del personaje (ej. "Furia" para un guerrero), no el texto fijo "Maná". Necesita el catálogo de clases ya cargado en la página de jugador (`classTemplates`, ya existe desde la localización de nombres).

## Paso 6 — Slots de equipamiento reales

**Esto es un cambio de esquema real** (avisar al usuario que hace falta `npx prisma migrate dev`).

`InventoryItem.equipped Boolean` → sustituir por `equippedSlot String?` con valores: `"helmet" | "armor" | "accessory1" | "accessory2" | "ring1" | "ring2" | "necklace" | "mainHand" | "offHand"` (o `null` si no está equipado).

`content/items.json` — el campo `equipable.slot` pasa de `"weapon"|"armor"|"accessory"` a la lista ampliada de arriba, más para armas: `equipable.handedness: "one" | "two"`.

Lógica a actualizar en `characters.service.ts` (`equipItem`): en vez de "desequipar cualquier cosa del mismo slot genérico", ahora se especifica el slot exacto al equipar (ej. `equipItem(characterId, inventoryItemId, "ring1")`), y:
- Si el objeto es un arma a dos manos y se equipa en `mainHand`, forzar `offHand` a vacío automáticamente (no se puede llevar nada más).
- Si `offHand` ya tiene un arma a dos manos y se intenta equipar algo en `mainHand`, rechazar o vaciar `offHand` primero (decidir cuál con el usuario si hay dudas).

`equipment.util.ts` (`resolveEquippedEffects`): ahora sí puede sumar de verdad los bonificadores de casco+armadura+2 accesorios+2 anillos+colgante+arma principal (+arma secundaria si es un arma, no un escudo) sin colisión, porque cada uno tiene su propio slot.

**Frontend**: la pestaña de Inventario del jugador necesita 9 "huecos" visuales (no una lista genérica de equipados) para que sea evidente qué va en cada slot. El máster no necesita UI de equipar (eso es cosa del jugador), pero si muestra el inventario del jugador debería reflejar los slots igual.

## Paso 7 — Categorías de arma

Con `handedness: "one" | "two"` ya cubre lo mínimo pedido. Para "preparar el sistema para futuras categorías" sin sobre-construir ahora, basta con que `equipable` para armas acepte un campo `weaponCategory` libre (`"sword" | "dagger" | "bow" | "staff" | "shield"...) sin que el motor de combate dependa de él todavía — es metadato para futuras reglas (ej. "esta clase no puede usar arcos") sin bloquear nada hoy.

## Verificación antes de dar por terminado cualquiera de estos pasos

Cada archivo nuevo/tocado: `npx esbuild <archivo> --bundle=false --outfile=/tmp/check.js` (no necesita `node_modules`, solo pilla errores de sintaxis, no de tipos — mejor que nada). Si se puede instalar `node_modules`, mejor aún un intento de `tsc --noEmit`.
