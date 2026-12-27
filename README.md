# RPG Live — Plataforma de rol multijugador en tiempo real

Monorepo con dos aplicaciones:

- **backend/** — API REST + WebSockets (NestJS + Prisma/PostgreSQL + Socket.IO + JWT)
- **frontend/** — Next.js (App Router) + TypeScript + Tailwind, con 3 interfaces principales:
  - `/lobby`  → Hub unificado (personajes + campañas + unirse)
  - `/player/[code]`  → Interfaz de Jugador durante la partida (con mapa táctico integrado)
  - `/master/[code]`  → Interfaz del Máster (DM) durante la partida (con vista de mapa)
  - ~~`/screen/[code]`~~  → **DEPRECATED** — Pantalla grande sin actualizaciones (mantenido solo por compatibilidad)

## Arquitectura y decisiones clave

**Contenido modular basado en JSON** (`backend/content/*.json`): razas, clases, enemigos,
objetos y habilidades viven como datos, no como código. `ContentService` los carga e indexa
al arrancar. Añadir una raza nueva = añadir un objeto al JSON, sin tocar el núcleo del motor
de combate.

**Contenido actual**:
- **13 clases**: Guerrero, Paladín, Bárbaro, Mago, Brujo, Hechicero, Clérigo, Druida, Pícaro, Monje, Explorador, Bardo, Nigromante
- **11 razas**: Humano, Elfo, Elfo Oscuro, Enano, Orco, Mediano, Gnomo, Draconiano, Tiefling, Semielfo, Goliat
- **30 enemigos** en 7 categorías: Bestias, No-muertos, Humanoides, Demonios, Elementales, Dragones, Aberraciones
- **151 items** en 7 categorías:
  - **49 Armas**: Espadas (flamígera, helada, maldita, katana, mandoble), dagas, hachas, mazas, lanzas, arcos/ballestas, bastones mágicos, armas exóticas, escudos
  - **24 Armaduras**: Desde túnicas hasta armadura de mithril y paladín, más 11 tipos de yelmos
  - **41 Accesorios**: 15 anillos, 8 amuletos, 5 capas, 5 cinturones, 5 botas, 4 guantes
  - **16 Consumibles**: Pociones de vida/maná (3 niveles), elixirs, pergaminos, venenos
  - **8 Materiales**: Comunes, raros y legendarios (adamantina, cuerno de unicornio, esencia del vacío)
  - **7 Objetos de Misión**: Llaves, tomos, sellos, cristales
  - **6 Tesoros**: Desde bolsas de oro hasta joyas legendarias

**Núcleo de combate refactorizado** (`combat/`): El motor está dividido en servicios especializados:
- `combat.formulas.ts` — Funciones puras (d20, daño, XP, maxHp, maxResource)
- `combat-lifecycle.service.ts` — Inicio/fin de combate, reparto de XP, posicionamiento táctico
- `combat-attack.service.ts` — Resolución de ataques, habilidades y ataques de oportunidad
- `combat-movement.service.ts` — Movimiento automático, manual y detección de oportunidades
- `combat-turn.service.ts` — Avance de turnos, encadenamiento de IA
- `status-effects.service.ts` — Estados alterados (veneno, aturdimiento)
- `enemy-ai.service.ts` + `enemy-ai.ts` — IA con 6 arquetipos (aggressive_weakest, tank, coward, boss, spellcaster, support)

**Sistema de combate táctico**:
- Mapa 10×10 con posicionamiento en cuadrícula
- Movimiento manual por clic en el mapa (solo durante tu turno)
- Ataques de oportunidad cuando te alejas de enemigos adyacentes (distancia Manhattan ≤1)
- Diálogo de confirmación antes de provocar ataques de oportunidad
- Distancias y alcances calculados automáticamente
- Posicionamiento pre-combate opcional (master puede colocar personajes, NPC y enemigos antes de iniciar)

**NPC**: el máster los crea en su panel, con nombre y descripción. Si les pone vida, pueden entrar en un encuentro
como aliados del grupo, y sus turnos los juega el máster o se juegan solos. El máster elige su daño (`1d8`, `2d6+3`...; sin nada, 1d4)
y su puntería. La victoria
depende solo de los enemigos y la derrota solo de los personajes. Para alguien hostil, usa el catálogo de enemigos.

**Sistema de equipamiento**: 9 slots específicos (`helmet`, `armor`, `accessory1/2`, `ring1/2`, `necklace`, `mainHand`, `offHand`). Las armas tienen `handedness: "one"|"two"` y categoría (`sword`, `dagger`, `bow`, etc.).

**Sistema de habilidades con puntos y mejoras progresivas**:
- Árbol de habilidades por niveles (5/10/15/20), cada tier con **3 opciones únicas**
- **Puntos de habilidad**: 1 punto cada 2 niveles (máximo 10 puntos a nivel 20)
- **Mejora progresiva**: Todas las habilidades mejorables pueden subirse hasta **Rango X** (10)
- **Escalado dinámico**: Cada rango aumenta daño, precisión, reduce coste o mejora efectos
- **95 habilidades totales** (85 mejorables + 10 únicas de enemigos)
- **Habilidades únicas no mejorables**: Algunas habilidades especiales se bloquean tras aprenderse (sin escalado)
- Visualización interactiva del árbol completo con progreso de rangos, comparación antes/después y sistema de puntos

**Tiempo real por salas**: cada campaña tiene un `code` (código de sala). Los sockets se unen
a rooms de Socket.IO (`campaign:<code>`). Los namespaces están separados por dominio (`/`, `/combat`, `/chat`, `/dice`, `/narrative`, `/lobby`).

**Autenticación**: JWT para usuarios vía HTTP y WS (guard `WsJwtGuard` que valida el token
en el `handshake.auth.token`).

**Sistema de roles unificado**: `User.role` (`PLAYER` | `MASTER`) funciona como capacidad auto-otorgada:
- Registro → todos empiezan como `PLAYER`
- Primera campaña → auto-promoción a `MASTER` (`campaigns.service.ts:create`)
- Un usuario `MASTER` puede dirigir campañas Y jugar personajes
- `AccessService` (`backend/src/access/`) comprueba en cada acción que la campaña, el personaje o el combate es tuyo: ser `MASTER` no da acceso a campañas ajenas

## Cómo arrancar (desarrollo)

```bash
# Backend
cd backend
cp .env.example .env      # configura DATABASE_URL y JWT_SECRET
npm install --legacy-peer-deps
npx prisma migrate deploy # crea las tablas en una base de datos nueva
npx prisma generate
npm run start:dev         # http://localhost:3001

# Frontend
cd frontend
npm install
npm run dev                # http://localhost:3000
```

**Si ya tienes una base de datos con partidas**, cambia `npx prisma migrate deploy` por:

```bash
npm run update-db         # copia de seguridad en backend/backups/ y después actualiza la base
```

Conserva todos los datos y, si no puede hacer la copia (necesita `pg_dump`, que viene con PostgreSQL), se para sin tocar nada.
No uses `prisma migrate dev` ni `prisma migrate reset` con esa base: pueden borrarla entera.

## Punto de entrada unificado

**Todos los usuarios comienzan en `/lobby`** — una única interfaz estilo "character select" de WoW que muestra:
- **Personajes**: Crear/editar/eliminar tus personajes (independientes de campañas)
  - Wizard paso a paso con preview de stats y habilidades
  - Tooltips detallados para todas las razas y clases
- **Mis Campañas**: Gestionar campañas que diriges como máster (si tienes alguna)
- **Unirse**: Unirse a campañas públicas o por código con uno de tus personajes
- **Tus partidas**: Volver a las campañas en las que juegas, o abandonarlas

**Sin registro por rol:** Los usuarios nuevos se registran simplemente con email/contraseña/nombre. Empiezan como jugadores y se convierten automáticamente en másters al crear su primera campaña. Una misma cuenta puede dirigir campañas Y jugar personajes.

## Flujo de una partida

1. Un usuario crea una campaña desde `/lobby` → recibe `code` de sala y se auto-promociona a MASTER.
2. El máster abre `/master/<code>` y comparte el código con los jugadores.
3. Otros jugadores desde `/lobby` → tab "Unirse" → introducen el código con uno de sus personajes
   → entran a la sala de espera.
4. El máster inicia un encuentro:
   - Selecciona jugadores, enemigos y, si quiere, NPC aliados
   - (Opcional) Posiciona tácicamente a todos los participantes en el mapa pre-combate
   - Confirma → se calcula iniciativa y se difunde el estado a todas las interfaces
5. Durante combate:
   - Jugadores actúan en su turno: atacar, usar habilidades, moverse manualmente en el mapa
   - Sistema detecta automáticamente ataques de oportunidad al alejarse de enemigos
   - Enemigos resuelven sus turnos con IA
   - Todas las pantallas se sincronizan en tiempo real (`combat_state_updated`)
6. El máster puede:
   - Narrar eventos y decisiones (los jugadores los ven en su pantalla y se conservan al recargar)
   - Hablar por el chat de la campaña; los jugadores también pueden escribirle en privado
   - Dar recompensas (oro, XP, items) con catálogos categorizados
   - Ajustar vida y maná (o furia, energía...) fuera de combate, por ejemplo tras un descanso
   - Pausar, terminar o reabrir la campaña
   - Expulsar a un jugador, que no puede volver hasta que lo readmita
   - Ver el mapa táctico expandido desde su panel

## Mejoras de UX implementadas

**Creación de personaje mejorada**:
- Wizard de 5 pasos: Nombre → Raza → Clase → Trasfondo → Apariencia
- Tarjetas visuales para razas y clases con preview de stats
- Modales de detalles completos con flavor text y estadísticas
- Progress indicator visual

**Sistema de categorías dinámico**:
- Enemigos agrupados automáticamente por categoría (Bestias, No-muertos, etc.)
- Items agrupados por tipo (Armas, Armaduras, Consumibles, etc.)
- Secciones colapsables para navegación rápida
- Tooltips con descripciones completas para todo

**Árbol de habilidades visual**:
- Componente interactivo mostrando todos los tiers
- Indicadores visuales de habilidades aprendidas con su rango actual
- Botones de mejora cuando la habilidad ya está aprendida
- Modal de confirmación con detalles completos de cada habilidad
- Disponible en pestaña "Habilidades" fuera de combate

**Login/Registro unificado**:
- Dos pestañas visibles ("Iniciar sesión" | "Crear cuenta")
- Validación HTML5 (`required`, `minLength`, `type="email"`)

**Salir de una partida**:
- "← Lobby" vuelve al lobby sin cerrar la sesión; "Cerrar sesión" la cierra
- Confirmación antes de salir si hay cambios pendientes

**Auto-guardado**:
- La edición de personajes y campañas guarda automáticamente al presionar **Enter** o al salir del campo
- Presionar **Escape** cancela sin guardar
- Hook `useAutoSave` disponible para otros componentes

**Sincronización en tiempo real**:
- Evento `combat_state_updated` después de cada acción de combate
- Evento `campaignChanged` para cambios fuera de combate
- Evento `campaign_list_updated` cuando se crean/editan/eliminan campañas (sincroniza lobby en todos los clientes)
- Evento `character_hp_updated` para actualizar HP de jugadores en tiempo real
- Visualización de turnos de enemigos con log detallado (quién ataca a quién, daño infligido)
- Todas las pantallas se actualizan instantáneamente sin recargar

## Publicar gratis en internet

Con Render y Neon, sin tener tu PC encendido: ver [`PUBLICAR.md`](PUBLICAR.md).

## Conexión externa

Para permitir que usuarios externos se conecten sin instalar nada:

1. Abre puertos **3000** (frontend) y **3001** (backend) en tu router (TCP)
2. No hace falta configurar tu IP: la web llama a la misma máquina desde la que se abre
3. Comparte `http://TU_IP_PUBLICA:3000/lobby` con tus jugadores

Ver `CONEXION_EXTERNA.md` para detalles completos.

## Extender contenido sin tocar el núcleo

Para añadir contenido nuevo: edita el JSON correspondiente en `backend/content/`.

**Ejemplo de clase con árbol de habilidades**:
```json
{
  "id": "warrior",
  "name": "Guerrero",
  "description": "Maestro del combate cuerpo a cuerpo...",
  "flavor": "La guerra es tu hogar. El sonido del metal chocando, tu himno.",
  "mainStat": "str",
  "statModifiers": { "str": 3, "con": 2 },
  "baseHp": 14,
  "hpPerLevel": 7,
  "resourceName": "Furia",
  "resourceStat": "str",
  "resourceBaseAtLevel1": 20,
  "resourcePerLevel": 3,
  "skillTiers": {
    "5": ["cleave", "heavy_blow", "shield_bash"],
    "10": ["whirlwind", "precise_strike", "cleave"],
    "15": ["berserk", "execute", "shield_bash"],
    "20": ["rampage", "final_stand", "berserk"]
  }
}
```

**Ejemplo de enemigo con categoría**:
```json
{
  "id": "ancient_dragon",
  "name": "Dragón Ancestral",
  "category": "Dragones",
  "description": "Wyrm milenario. Calamidad con alas.",
  "hp": 150,
  "damage": 70,
  "defense": 15,
  "speed": 14,
  "skills": ["inferno_breath", "wing_buffet", "ancient_roar", "tail_crush"],
  "xpReward": 500,
  "behavior": "boss"
}
```

**Ejemplo de item equipable con stats**:
```json
{
  "id": "dragon_scale_armor",
  "name": "Armadura de Escamas de Dragón",
  "category": "Armaduras",
  "description": "Escamas auténticas de wyrm. Ligera como cuero, dura como acero.",
  "equipable": {
    "slot": "armor",
    "armorBonus": 14,
    "equipmentBonus": 5
  },
  "statModifiers": { "con": 2 }
}
```

Las categorías se cargan dinámicamente — añadir una nueva categoría funciona sin cambios en el código.

## Estructura del proyecto

```
rpg-live/
├── backend/
│   ├── src/
│   │   ├── combat/           # Motor de combate modular
│   │   ├── characters/       # Gestión de personajes
│   │   ├── campaigns/        # Campañas y misiones
│   │   ├── content/          # Servicio de contenido JSON
│   │   ├── realtime/         # WebSockets (gateways)
│   │   └── auth/             # JWT y autenticación
│   ├── content/
│   │   ├── classes.json      # 13 clases con árboles de habilidades
│   │   ├── races.json        # 11 razas con flavor text
│   │   ├── enemies.json      # 31 enemigos categorizados
│   │   ├── items.json        # 151 items categorizados (49 armas, 24 armaduras, 41 accesorios)
│   │   └── skills.json       # Habilidades de jugadores y enemigos
│   └── prisma/
│       └── schema.prisma     # Modelo de datos completo
├── frontend/
│   └── src/
│       ├── app/
│       │   ├── lobby/        # Hub unificado
│       │   ├── player/       # Interfaz de jugador (con mapa)
│       │   ├── master/       # Panel de máster (con mapa)
│       │   └── screen/       # DEPRECATED - sin actualizaciones
│       ├── components/
│       │   └── shared/       # Componentes reutilizables
│       │       ├── CombatGrid.tsx      # Mapa táctico
│       │       ├── SkillTree.tsx       # Árbol de habilidades
│       │       ├── DetailTooltip.tsx   # Tooltips universales
│       │       └── ...
│       ├── hooks/
│       │   └── useCampaignSocket.ts   # Hook principal de Socket.IO
│       └── lib/
│           ├── api.ts        # Cliente REST
│           └── stats.ts      # Utilidades de cálculo
└── CLAUDE.md                 # Guía completa para Claude Code
```

## Reglas de combate (resumen)

- **Sistema d20**: Ataque = 1d20 + modificador vs Armadura
- **Armadura solo decide impacto**: Una vez impacta, el daño es total (no se resta más)
- **Dos tipos de habilidad**: `damageSource: "weapon"` (arma + dado extra) y `damageSource: "stat"` (solo stat + dado)
- **Movimiento táctico**: Automático al atacar, manual por clic en mapa
- **Ataques de oportunidad**: Ejecutados cuando te alejas de enemigos adyacentes
- **Vida máxima por clase**: `baseHp` + (`hpPerLevel` × nivel) + modificador CON
- **XP acumulativa**: Nunca se resetea, `cumulativeXpForLevel(nivel) = 100 × (nivel−1)²`
- **Restauración automática**: HP y MP se restauran al máximo al subir de nivel
- **Manejo de errores**: Los errores en combate (ej. sin maná) no bloquean acciones posteriores

## Mejoras recientes

- **Sistema de habilidades completo**: 95 habilidades con rangos I-X, escalado progresivo, y puntos de habilidad (1 cada 2 niveles)
- **Equipamiento visual**: Los 9 slots se muestran siempre (vacíos o equipados) con iconos y nombres en español
- **Sincronización en tiempo real**: Items, oro, XP y HP se actualizan instantáneamente sin recargar
- **UI mejorada**: Tooltips detallados, visualización de rangos de habilidades, feedback visual de stats

Para detalles completos de implementación y correcciones, ver `CLAUDE.md`.
