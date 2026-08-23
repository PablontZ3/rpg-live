# RPG Live — Plataforma de rol multijugador en tiempo real

Monorepo con dos aplicaciones:

- **backend/** — API REST + WebSockets (NestJS + Prisma/PostgreSQL + Socket.IO + JWT)
- **frontend/** — Next.js (App Router) + TypeScript + Tailwind, con 4 interfaces:
  - `/lobby`  → Hub unificado (personajes + campañas + unirse)
  - `/screen/[code]`  → Pantalla General (solo lectura, para TV/proyector)
  - `/player/[code]`  → Interfaz de Jugador durante la partida
  - `/master/[code]`  → Interfaz del Máster (DM) durante la partida

## Arquitectura y decisiones clave

**Contenido modular basado en JSON** (`backend/content/*.json`): razas, clases, enemigos,
objetos y habilidades viven como datos, no como código. `ContentService` los carga e indexa
al arrancar. Añadir una raza nueva = añadir un objeto al JSON, sin tocar el núcleo del motor
de combate. En producción esto puede migrarse a tablas propias sin cambiar los consumidores,
porque todo pasa por `ContentService`.

**Núcleo de combate refactorizado** (`combat/`): El motor está dividido en servicios especializados:
- `combat.formulas.ts` — Funciones puras (d20, daño, XP, maxHp, maxResource)
- `combat-lifecycle.service.ts` — Inicio/fin de combate, reparto de XP
- `combat-attack.service.ts` — Resolución de ataques y habilidades
- `combat-movement.service.ts` — Movimiento automático hacia objetivos
- `combat-turn.service.ts` — Avance de turnos, encadenamiento de IA
- `status-effects.service.ts` — Estados alterados (veneno, aturdimiento)
- `enemy-ai.service.ts` + `enemy-ai.ts` — IA con 6 arquetipos (aggressive_weakest, tank, coward, boss, spellcaster, support)

**Sistema de equipamiento**: 9 slots específicos (`helmet`, `armor`, `accessory1/2`, `ring1/2`, `necklace`, `mainHand`, `offHand`). Las armas tienen `handedness: "one"|"two"` y categoría (`sword`, `dagger`, `bow`, etc.).

**Tiempo real por salas**: cada campaña tiene un `code` (código de sala). Los sockets se unen
a rooms de Socket.IO (`campaign:<code>`) y a subrooms de combate (`combat:<combatId>`). Los
namespaces están separados por dominio (`/combat`, `/chat`, `/narrative`) para que un cliente
(ej. Pantalla General) pueda suscribirse solo a lo que necesita.

**Autenticación**: JWT para usuarios vía HTTP y WS (guard `WsJwtGuard` que valida el token
en el `handshake.auth.token`). La Pantalla General no requiere login: se une a la room en modo
solo-lectura con un token de "espectador" de un solo uso emitido por el máster al compartir el código.

**Sistema de roles unificado**: `User.role` (`PLAYER` | `MASTER`) funciona como capacidad auto-otorgada:
- Registro → todos empiezan como `PLAYER`
- Primera campaña → auto-promoción a `MASTER` (`campaigns.service.ts:create`)
- Un usuario `MASTER` puede dirigir campañas Y jugar personajes
- `DmGuard` protege mutaciones globales (HP, enemigos, decisiones) — solo usuarios con `role === 'MASTER'`

## Cómo arrancar (desarrollo)

```bash
# Backend
cd backend
cp .env.example .env      # configura DATABASE_URL y JWT_SECRET
npm install
npx prisma migrate dev --name init
npx prisma db seed        # carga content/*.json en BD (opcional, ver prisma/seed.ts)
npm run start:dev         # http://localhost:3001

# Frontend
cd frontend
npm install
npm run dev                # http://localhost:3000
```

## Punto de entrada unificado

**Todos los usuarios comienzan en `/lobby`** — una única interfaz estilo "character select" de WoW que muestra:
- **Personajes**: Crear/editar/eliminar tus personajes (independientes de campañas)
- **Mis Campañas**: Gestionar campañas que diriges como máster (si tienes alguna)
- **Unirse**: Unirse a campañas públicas o por código con uno de tus personajes

**Sin registro por rol:** Los usuarios nuevos se registran simplemente con email/contraseña/nombre. Empiezan como jugadores y se convierten automáticamente en másters al crear su primera campaña. Una misma cuenta puede dirigir campañas Y jugar personajes.

## Flujo de una partida

1. Un usuario crea una campaña desde `/lobby` → recibe `code` de sala y se auto-promociona a MASTER.
2. El máster abre `/master/<code>` y comparte `/screen/<code>` en la TV.
3. Otros jugadores desde `/lobby` → tab "Unirse" → introducen el código con uno de sus personajes
   → entran a la sala de espera (`GET /campaigns/:code`, socket `join_campaign`).
4. El máster inicia un encuentro (`combat.gateway` → `start_combat`): se calcula iniciativa,
   se difunde el orden de turnos a las 3 interfaces.
5. Cada jugador actúa en su turno (`use_action`, `use_skill`, `move`); el motor de combate
   valida turno y recursos, aplica la fórmula de daño y difunde el resultado.
6. El máster narra eventos y decisiones (`narrative.gateway`) que llegan como opciones al jugador
   afectado; la resolución la decide el máster.

## Mejoras de UX implementadas

**Login/Registro unificado**:
- Dos pestañas visibles ("Iniciar sesión" | "Crear cuenta") en vez de link pequeño
- Validación HTML5 (`required`, `minLength`, `type="email"`)
- Presente en `/lobby`, `/player/[code]`, `/master/[code]`

**Botón de Logout**:
- Visible en header de todas las pantallas autenticadas
- Confirmación antes de salir si hay cambios pendientes
- Limpia `localStorage` y redirige a `/lobby`

**Auto-guardado**:
- Edición de nombres de personajes guarda automáticamente al presionar **Enter** o al perder foco (**onBlur**)
- Presionar **Escape** cancela sin guardar
- Hook `useAutoSave` disponible para otros componentes con debounce configurable
- Advertencia del navegador al cerrar tab si hay cambios sin guardar

## Extender contenido sin tocar el núcleo

Para añadir una clase, raza, enemigo, objeto o habilidad nueva: edita el JSON correspondiente
en `backend/content/`. `ContentService` los expone vía `GET /content/:type` y el motor de
combate los consume por `id`, nunca por lógica hardcodeada.

**Ejemplo de item con el sistema nuevo**:
```json
{
  "id": "steel_sword",
  "name": "Espada de Acero",
  "description": "Un arma equilibrada y fiable.",
  "equipable": {
    "slot": "mainHand",
    "weaponDamage": "1d8+FUE",
    "handedness": "one",
    "weaponCategory": "sword"
  }
}
```
