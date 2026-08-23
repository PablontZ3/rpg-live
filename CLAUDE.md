# CLAUDE.md — Guía del proyecto RPG Live

Este archivo es para que Claude Code (u otra IA que trabaje sobre este repo) entienda rápido cómo está montado el proyecto, sus convenciones, y dónde mirar antes de tocar nada.

## Qué es esto

Monorepo de una app de rol multijugador en tiempo real:
- `backend/` — NestJS + Prisma/PostgreSQL + Socket.IO + JWT.
- `frontend/` — Next.js (App Router) + TypeScript + Tailwind. Tres interfaces: `/screen/[code]` (pantalla pasiva de TV), `/player/[code]` (ficha de jugador), `/master/[code]` (panel de control del DM), más `/lobby` (stand-by de personajes) y `/master` (dashboard de campañas).

Lee primero `README.md` en la raíz — tiene el flujo completo de una partida y por qué está montado así.

## Convenciones de contenido

Todo lo "de diseño" (razas, clases, enemigos, objetos, habilidades, estados alterados) vive como JSON en `backend/content/*.json`, cargado por `ContentService` (`backend/src/content/content.service.ts`). **Nunca hardcodees datos de juego en el código** — si hace falta un enemigo/habilidad/objeto nuevo, se añade al JSON correspondiente. El motor de combate consulta siempre por `id`, nunca por nombre ni por ifs de tipo.

## El motor de combate (en plena refactorización)

`backend/src/combat/` estaba siendo dividido de un único `combat.service.ts` monolítico a servicios especializados. **Este refactor se quedó a medias** — ver `TODO_PARA_CLAUDE_CODE.md` en la raíz para el estado exacto y qué falta. Antes de tocar combate, lee ese archivo.

Principio de diseño clave: **las fórmulas puras viven en `combat.formulas.ts`** (sin NestJS, sin Prisma, solo matemáticas — `abilityModifier`, `rollAttack`, `rollWeaponDamage`, `cumulativeXpForLevel`...). Los servicios orquestan (leen/escriben DB, deciden turnos); las fórmulas calculan. No mezclar las dos cosas en el mismo archivo.

## Sistema de combate: reglas de diseño ya decididas (no las reinventes)

- **Todo se resuelve con d20 + modificador de atributo vs Armadura** (estilo D&D clásico), no con un sistema de porcentajes. `Armadura = 10 + modificador de defensa + armadura equipada`.
- **La Armadura SOLO decide si el ataque impacta.** Una vez que impacta, el daño es el total completo de la tirada — no se resta nada más.
- **Dos tipos de habilidad**: `damageSource: "weapon"` (usa el arma equipada + dado extra propio) y `damageSource: "stat"` (solo característica + dado propio, ej. hechizos). Ver cualquier entrada de `content/skills.json` para el patrón exacto.
- **El movimiento en combate es automático**, no manual: al atacar, el sistema acerca al atacante si puede llegar; si no llega, informa "fuera de alcance" y NO gasta el turno.
- **La vida máxima es por clase y nivel**, no una fórmula genérica: cada clase define `baseHp`/`hpPerLevel` en `content/classes.json`, más el modificador de Constitución.
- **La XP es acumulativa de verdad** (nunca se resetea a 0 al subir de nivel): `cumulativeXpForLevel(nivel) = 100 × (nivel−1)²`.

## Patrones de frontend

- Cada página de interfaz (`player`, `master`, `screen`) usa el hook compartido `useCampaignSocket` (`frontend/src/hooks/useCampaignSocket.ts`) para todos los namespaces de Socket.IO (`/`, `/combat`, `/chat`, `/dice`, `/narrative`, `/lobby`). No crear sockets sueltos fuera de ese hook.
- Los catálogos (razas, clases, objetos, habilidades) se cargan vía `api.getContent(tipo)` y se resuelven por id→nombre en el cliente con `localizeName()` de `frontend/src/lib/stats.ts` — nunca mostrar el id interno (`"warrior"`) al usuario, siempre el nombre localizado (`"Guerrero"`).
- Componentes compartidos reutilizables están en `frontend/src/components/shared/` (`StatBar`, `ActionTracker`, `SkillTooltip`) — mirar ahí antes de crear un componente nuevo que probablemente ya exista en otra forma.

## Migraciones

Cuando cambies `schema.prisma`, usa **`npx prisma migrate dev --name <algo-descriptivo>`**, nunca `migrate reset` salvo que el usuario quiera borrar todos los datos a propósito. `migrate reset` solo reaplica migraciones ya existentes — no genera una nueva a partir de cambios en el schema.

## Verificación antes de dar algo por terminado

Este proyecto no tiene tests automatizados todavía. Antes de considerar un cambio hecho:
1. `npx esbuild <archivo> --bundle=false --outfile=/tmp/check.js` por cada archivo tocado (chequeo de sintaxis rápido, no necesita `node_modules`).
2. Si es viable, `npm install` + intento de `npx tsc --noEmit` para chequeo de tipos real (nota: `npx prisma generate` puede fallar en sandboxes con red restringida por bloqueo a `binaries.prisma.sh` — no es un fallo del código).
3. Revisar módulos de NestJS por dependencias circulares al añadir servicios nuevos (ver el árbol de dependencias documentado en `TODO_PARA_CLAUDE_CODE.md`).
