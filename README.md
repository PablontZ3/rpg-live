# RPG Live — Plataforma de rol multijugador en tiempo real

Monorepo con dos aplicaciones:

- **backend/** — API REST + WebSockets (NestJS + Prisma/PostgreSQL + Socket.IO + JWT)
- **frontend/** — Next.js (App Router) + TypeScript + Tailwind, con 3 interfaces:
  - `/screen/[code]`  → Pantalla General (solo lectura, para TV/proyector)
  - `/player/[code]`  → Interfaz de Jugador
  - `/master/[code]`  → Interfaz del Máster (DM)

## Arquitectura y decisiones clave

**Contenido modular basado en JSON** (`backend/content/*.json`): razas, clases, enemigos,
objetos y habilidades viven como datos, no como código. `ContentService` los carga e indexa
al arrancar. Añadir una raza nueva = añadir un objeto al JSON, sin tocar el núcleo del motor
de combate. En producción esto puede migrarse a tablas propias sin cambiar los consumidores,
porque todo pasa por `ContentService`.

**Núcleo de combate aislado** (`combat/combat.formulas.ts`): funciones puras, sin dependencias
de NestJS ni de la base de datos, que implementan exactamente las fórmulas del diseño (vida,
maná, defensa, crítico, esquiva, precisión, daño, iniciativa). Testeable de forma aislada y
reutilizable desde el gateway de WebSockets o desde scripts de simulación.

**Tiempo real por salas**: cada campaña tiene un `code` (código de sala). Los sockets se unen
a rooms de Socket.IO (`campaign:<code>`) y a subrooms de combate (`combat:<combatId>`). Los
namespaces están separados por dominio (`/combat`, `/chat`, `/narrative`) para que un cliente
(ej. Pantalla General) pueda suscribirse solo a lo que necesita.

**Autenticación**: JWT para jugadores/DM vía HTTP y WS (guard `WsJwtGuard` que valida el token
en el `handshake.auth.token`). La Pantalla General no requiere login: se une a la room en modo
solo-lectura con un token de "espectador" de un solo uso emitido por el DM al compartir el código.

**Permisos del DM**: `DmGuard` protege todas las rutas y eventos que mutan el estado global de
la partida (vida de cualquier personaje, altas/bajas de enemigos, forzar decisiones, etc).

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

## Flujo de una partida

1. El DM crea una campaña (`POST /campaigns`) → recibe `code` de sala y su JWT de DM.
2. El DM abre `/master/<code>` y comparte `/screen/<code>` en la TV.
3. Los jugadores entran en `/join`, introducen el código, crean o recuperan su personaje
   (raza/clase) y quedan en la sala (`GET /campaigns/:code`, socket `join_campaign`).
4. El DM inicia un encuentro (`combat.gateway` → `start_combat`): se calcula iniciativa,
   se difunde el orden de turnos a las 3 interfaces.
5. Cada jugador actúa en su turno (`use_action`, `use_skill`, `move`); el motor de combate
   valida turno y recursos, aplica la fórmula de daño y difunde el resultado.
6. El DM narra eventos y decisiones (`narrative.gateway`) que llegan como opciones al jugador
   afectado; la resolución la decide el DM.

## Extender contenido sin tocar el núcleo

Para añadir una clase, raza, enemigo, objeto o habilidad nueva: edita el JSON correspondiente
en `backend/content/`. `ContentService` los expone vía `GET /content/:type` y el motor de
combate los consume por `id`, nunca por lógica hardcodeada.
