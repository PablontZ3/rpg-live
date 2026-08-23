# CLAUDE.md — Guía del proyecto RPG Live

Este archivo es para que Claude Code (u otra IA que trabaje sobre este repo) entienda rápido cómo está montado el proyecto, sus convenciones, y dónde mirar antes de tocar nada.

## Qué es esto

Monorepo de una app de rol multijugador en tiempo real:
- `backend/` — NestJS + Prisma/PostgreSQL + Socket.IO + JWT.
- `frontend/` — Next.js (App Router) + TypeScript + Tailwind. Tres interfaces: `/screen/[code]` (pantalla pasiva de TV), `/player/[code]` (ficha de jugador), `/master/[code]` (panel de control del DM), más `/lobby` (hub unificado único).

Lee primero `README.md` en la raíz — tiene el flujo completo de una partida y por qué está montado así.

## Punto de entrada unificado

**Todos los usuarios comienzan en `/lobby`** — una única interfaz que muestra:
- **Personajes**: crear/editar/eliminar personajes propios
- **Mis Campañas**: campañas que el usuario ha creado como máster (si tiene alguna)
- **Unirse**: unirse a campañas públicas o por código con un personaje

**No hay registro separado por rol.** Los usuarios nuevos se registran como `PLAYER` por defecto y se auto-promocionan a `MASTER` automáticamente al crear su primera campaña. Un usuario puede ser jugador Y máster con la misma cuenta.

## Convenciones de contenido

Todo lo "de diseño" (razas, clases, enemigos, objetos, habilidades, estados alterados) vive como JSON en `backend/content/*.json`, cargado por `ContentService` (`backend/src/content/content.service.ts`). **Nunca hardcodees datos de juego en el código** — si hace falta un enemigo/habilidad/objeto nuevo, se añade al JSON correspondiente. El motor de combate consulta siempre por `id`, nunca por nombre ni por ifs de tipo.

## El motor de combate (refactorizado y completo)

`backend/src/combat/` está dividido en servicios especializados sin ciclos de dependencia:
- **`combat.service.ts`** — Fachada que expone métodos públicos al gateway/controller
- **`combat-lifecycle.service.ts`** — Inicio/fin de combate, reparto de XP, detección victoria/derrota
- **`combat-attack.service.ts`** — Habilidades, ataques básicos, aplicar daño, snapshots de stats
- **`combat-movement.service.ts`** — Movimiento automático hacia objetivos, distancias Manhattan
- **`combat-turn.service.ts`** — Avance de turno, encadenamiento de turnos de IA
- **`status-effects.service.ts`** — Procesamiento de estados alterados (veneno, aturdimiento, daño por turno)
- **`enemy-ai.service.ts`** — Resolución de turnos de IA (elige objetivo, ejecuta ataque)
- **`enemy-ai.ts`** — Registro de comportamientos puros (aggressive_weakest, tank, coward, boss, spellcaster, support)

Principio de diseño clave: **las fórmulas puras viven en `combat.formulas.ts`** (sin NestJS, sin Prisma, solo matemáticas — `abilityModifier`, `rollAttack`, `rollWeaponDamage`, `cumulativeXpForLevel`, `maxResource`...). Los servicios orquestan (leen/escriben DB, deciden turnos); las fórmulas calculan. No mezclar las dos cosas en el mismo archivo.

## Sistema de combate: reglas de diseño ya decididas (no las reinventes)

- **Todo se resuelve con d20 + modificador de atributo vs Armadura** (estilo D&D clásico), no con un sistema de porcentajes. `Armadura = 10 + modificador de defensa + armadura equipada`.
- **La Armadura SOLO decide si el ataque impacta.** Una vez que impacta, el daño es el total completo de la tirada — no se resta nada más.
- **Dos tipos de habilidad**: `damageSource: "weapon"` (usa el arma equipada + dado extra propio) y `damageSource: "stat"` (solo característica + dado propio, ej. hechizos). Ver cualquier entrada de `content/skills.json` para el patrón exacto.
- **El movimiento en combate es automático**, no manual: al atacar, el sistema acerca al atacante si puede llegar; si no llega, informa "fuera de alcance" y NO gasta el turno.
- **La vida máxima es por clase y nivel**, no una fórmula genérica: cada clase define `baseHp`/`hpPerLevel` en `content/classes.json`, más el modificador de Constitución.
- **La XP es acumulativa de verdad** (nunca se resetea a 0 al subir de nivel): `cumulativeXpForLevel(nivel) = 100 × (nivel−1)²`.

## Sistema de roles unificado

`User.role` enum (`PLAYER` | `MASTER`) todavía existe por compatibilidad con datos existentes, pero ahora funciona como una **capacidad auto-otorgada**:

- **Registro**: Todos los nuevos usuarios se crean como `PLAYER` (sin elegir rol al registrarse)
- **Auto-upgrade**: Al crear su primera campaña, el usuario se promociona automáticamente a `MASTER` (`campaigns.service.ts:create`)
- **Permisos**: `DmGuard` y `assertMaster` siguen comprobando `role === 'MASTER'`, pero ahora ese rol se obtiene dinámicamente al convertirse en máster de al menos una campaña
- **Backward compatible**: Usuarios existentes con `MASTER` o `PLAYER` siguen funcionando; no se necesita migración

Un usuario con role `MASTER` puede crear campañas Y jugar personajes. Un usuario con role `PLAYER` puede crear personajes, y si crea una campaña se convierte automáticamente en `MASTER`.

## Patrones de frontend

- Cada página de interfaz (`player`, `master`, `screen`) usa el hook compartido `useCampaignSocket` (`frontend/src/hooks/useCampaignSocket.ts`) para todos los namespaces de Socket.IO (`/`, `/combat`, `/chat`, `/dice`, `/narrative`, `/lobby`). No crear sockets sueltos fuera de ese hook.
- Los catálogos (razas, clases, objetos, habilidades) se cargan vía `api.getContent(tipo)` y se resuelven por id→nombre en el cliente con `localizeName()` de `frontend/src/lib/stats.ts` — nunca mostrar el id interno (`"warrior"`) al usuario, siempre el nombre localizado (`"Guerrero"`).
- Componentes compartidos reutilizables están en `frontend/src/components/shared/` (`StatBar`, `ActionTracker`, `SkillTooltip`) — mirar ahí antes de crear un componente nuevo que probablemente ya exista en otra forma.
- **No guardar `rpg_role` en localStorage** — solo `rpg_token`. El rol viene en el JWT y se resuelve en el backend.
- **Auto-guardado**: Los formularios de edición (nombres de personajes, configuración de campañas) guardan automáticamente al perder foco (onBlur) o al presionar Enter. El hook `useAutoSave` está disponible para componentes que necesiten auto-guardado con debounce.
- **Logout**: Todas las pantallas autenticadas tienen botón de "Salir" en el header que limpia localStorage y redirige a `/lobby`. El logout muestra confirmación si hay cambios pendientes.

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

**Frontend**: El inventario muestra el slot equipado ("Equipado en: mainHand") y permite equipar/desequipar con click.

## Migraciones

Cuando cambies `schema.prisma`, usa **`npx prisma migrate dev --name <algo-descriptivo>`**, nunca `migrate reset` salvo que el usuario quiera borrar todos los datos a propósito. `migrate reset` solo reaplica migraciones ya existentes — no genera una nueva a partir de cambios en el schema.

Después de una migración, siempre ejecuta `npx prisma generate` para regenerar los tipos TypeScript del cliente Prisma.

## Verificación antes de dar algo por terminado

Este proyecto no tiene tests automatizados todavía. Antes de considerar un cambio hecho:
1. `npx esbuild <archivo> --bundle=false --outfile=/tmp/check.js` por cada archivo tocado (chequeo de sintaxis rápido, no necesita `node_modules`).
2. Si es viable, `npm install` + intento de `npx tsc --noEmit` para chequeo de tipos real (nota: `npx prisma generate` puede fallar en sandboxes con red restringida por bloqueo a `binaries.prisma.sh` — no es un fallo del código).
3. Revisar módulos de NestJS por dependencias circulares al añadir servicios nuevos (ver el árbol de dependencias documentado en `TODO_PARA_CLAUDE_CODE.md`).
