# RPG Live — Plataforma de rol multijugador en tiempo real

Partidas de rol por turnos para varios jugadores a la vez: cada uno lleva su personaje desde el navegador y un máster dirige la campaña.

- **Jugar por internet sin tener el PC encendido**: [`PUBLICAR.md`](PUBLICAR.md)
- **Arrancarlo en tu PC**: [Cómo arrancar](#cómo-arrancar-desarrollo)
- **Añadir clases, enemigos u objetos**: [`backend/content/README.md`](backend/content/README.md)
- **Si algo falla**: [`TROUBLESHOOTING.md`](TROUBLESHOOTING.md)

Monorepo con dos aplicaciones:

- **backend/** — API REST + WebSockets (NestJS + Prisma/PostgreSQL + Socket.IO + JWT)
- **frontend/** — Next.js (App Router) + TypeScript + Tailwind, con estas pantallas:
  - `/lobby`  → Hub unificado (personajes + campañas + unirse)
  - `/player/[code]`  → Interfaz de Jugador durante la partida (con mapa táctico integrado)
  - `/master/[code]`  → Interfaz del Máster (DM) durante la partida (con vista de mapa)
  - `/guia`  → Guía de cómo funciona todo, sin iniciar sesión
  - ~~`/screen/[code]`~~  → **DEPRECATED** — Pantalla grande sin actualizaciones (mantenido solo por compatibilidad)

## Arquitectura y decisiones clave

**Contenido modular basado en JSON** (`backend/content/*.json`): razas, clases, trasfondos, enemigos,
objetos, habilidades, estados, tiendas y recetas viven como datos, no como código. `ContentService` los carga e indexa
al arrancar. Añadir una raza nueva = añadir un objeto al JSON, sin tocar el núcleo del motor
de combate.

**Contenido actual**:
- **17 clases**: Guerrero, Paladín, Bárbaro, Mago, Brujo, Hechicero, Clérigo, Druida, Pícaro, Monje, Explorador, Bardo, Nigromante, Caballero Oscuro, Artífice, Chamán, Ilusionista
- **16 razas**: Humano, Elfo, Elfo Oscuro, Enano, Orco, Mediano, Gnomo, Draconiano, Tiefling, Semielfo, Goliat, Aasimar, Firbolg, Tabaxi, Hombre Lagarto, Mestizo de Bestia
- **24 trasfondos**, que suman atributos, cambian el equipo inicial y dan ventaja o desventaja en las tiradas
- **31 orígenes y 24 creencias** del mundo de Velmara, solo como historia
- **43 personajes y grupos conocidos** del mundo, y 12 cosas que les pueden pasar en la crónica
- **Personalización**: 77 retratos, 13 colores, 25 títulos (algunos se consiguen al subir de nivel) sin efecto en las reglas, y 30 rasgos
- **20 pericias** (Acrobacias, Historia, Persuasión…) para las tiradas que pide el máster, con ventaja y desventaja según el trasfondo y los rasgos: una virtud, un defecto y una manía. A nivel 5, 10 y 15 cada uno gana ventaja en una más
- **176 enemigos**, cada uno con su nivel, su icono y los sitios donde vive, en 10 categorías: Bestias, No-muertos, Humanoides, Humanos, Demonios, Elementales, Dragones, Aberraciones, Plantas, Constructos; y 9 criaturas que invocan los jugadores
- **292 objetos** en 7 categorías: 102 armas, 50 armaduras, 63 accesorios, 34 consumibles, 21 materiales, 12 objetos de misión y 10 tesoros
- **317 habilidades**: 205 de las clases y 112 solo de enemigos
- **43 estados alterados**, **8 tiendas**, 419 sitios en las ciudades y pueblos, y **69 recetas**
- **12 salidas tras una derrota**: huir, caer presos, naufragar, que alguien los recoja...
- **59 sucesos de viaje**, veintidós con pelea, y el calendario de Velmara
- **24 aventuras preparadas**, de seis escenas: doce historias y lo que vino después de cada una, para los mundos donde ya se jugó; una para uno o dos jugadores, otra con duelos entre ellos y otra en el mar y otra de nivel alto, para dirigir sin escribir nada, con un mapa para cada combate y compañeros para quien juega a solas o en pareja

**Mapa del mundo** (`world/` y `campaigns/position.*`): el máster coloca al grupo en Velmara, elige adónde va y ve la ruta y los días, a caballo, a pie o en barco. Al viajar pasan los días en el calendario de la partida (`world/calendar.rules.ts`) y, si el máster quiere, duermen por el camino y puede salirles algo al paso (`world/travel.rules.ts`). Los jugadores ven dónde están y qué día es. Al preparar un combate sale solo el mapa de ese lugar, y si vuelven, el mismo. Hay 110 pueblos, aldeas, posadas, torres y ruinas entre las ciudades, y cada máster puede poner los suyos, para su partida o para las de su rama del mundo público (`campaigns/places.*`).

**Crónica** (`world/chronicle.rules.ts` y `campaigns/chronicle.*`): una campaña se juega en el mundo público o en uno privado. El máster apunta lo que cambia el mundo, y en el público las demás partidas lo oyen: cerca, con nombres; lejos, más días de juego después y como un rumor que describe a los personajes. Si dos partidas hacen a la vez cosas que chocan, el mundo público se divide en ramas, y se unen cuando dejan de chocar. Al elegir rama se puede leer qué se decidió en cada una, por dónde va su historia y quién gobierna (`world/branches.rules.ts` y `campaigns/branches.*`).

**Núcleo de combate** (`combat/`): El motor está dividido en servicios especializados:
- `combat.formulas.ts` — Funciones puras (d20, daño, XP, maxHp, maxResource)
- `combat-lifecycle.service.ts` — Inicio/fin de combate, reparto de XP, posicionamiento táctico
- `combat-attack.service.ts` — Resolución de ataques, habilidades y ataques de oportunidad
- `combat-movement.service.ts` — Movimiento automático, manual y detección de oportunidades
- `combat-turn.service.ts` — Avance de turnos, encadenamiento de IA, turnos de quien se ha desconectado
- `combat-items.service.ts` — Consumibles
- `combat-log.service.ts` — Registro del combate, para recuperarlo al recargar
- `status-effects.service.ts` — Estados alterados (veneno, aturdimiento)
- `enemy-ai.service.ts` + `enemy-ai.ts` — IA con 6 arquetipos (aggressive_weakest, tank, coward, boss, spellcaster, support)

**Sistema de combate táctico**:
- Mapa en cuadrícula, de 10×10 si el máster no elige otro
- Mapas generados según la zona (bosque, selva, hielo, volcán…) y el sitio (casa, calle, campo abierto…), que decide el tamaño
- Movimiento manual por clic en el mapa (solo durante tu turno)
- Ataques de oportunidad cuando te alejas de enemigos adyacentes (distancia Manhattan ≤1)
- Diálogo de confirmación antes de provocar ataques de oportunidad
- Terreno: muros, rocas y árboles que cortan el paso y los disparos, agua que frena y estorba, y lava que quema. El máster genera un mapa, elige uno hecho o pinta las casillas antes de empezar; en combate solo cambia por un suceso, con aviso a los jugadores. Y los enemigos rodean lo peligroso
- Las distancias se cuentan en horizontal y vertical (en diagonal son 2), y no se atraviesa a quien está en pie. Un caído solo ocupa su casilla mientras puede levantarse por sí mismo
- Posicionamiento pre-combate opcional (master puede colocar personajes, NPC y enemigos antes de iniciar)

**NPC**: el máster los crea en su panel, con nombre y descripción. Si les pone vida, pueden entrar en un encuentro
como aliados del grupo, y sus turnos los juega el máster o se juegan solos. El máster elige su daño (`1d8`, `2d6+3`...; sin nada, 1d4)
y su puntería. La victoria
depende solo de los enemigos y la derrota solo de los personajes. Para alguien hostil, usa el catálogo de enemigos.

**Sistema de equipamiento**: 9 slots específicos (`helmet`, `armor`, `accessory1/2`, `ring1/2`, `necklace`, `mainHand`, `offHand`). Las armas tienen `handedness: "one"|"two"` y categoría (`sword`, `dagger`, `bow`, etc.).

**Sistema de habilidades con puntos y mejoras progresivas**:
- Árbol de habilidades por niveles (5/10/15/20), con 3 opciones en cada tramo. Ninguna se repite
- **Puntos de habilidad**: 1 punto cada 2 niveles (10 a nivel 20), para aprender una habilidad o subirle un rango
- **Mejora progresiva**: 130 habilidades de clase suben hasta el **Rango X** (10), con más daño, precisión, menos coste o mejores efectos; las otras 23 son únicas y no se mejoran
- Cada punto gastado, de habilidad o de atributo, se guarda con el nivel que lo dio. Bajar de nivel quita justo los de los niveles perdidos

**Economía**: el máster abre una tienda cuando el grupo llega a un sitio que la tenga. Lo que vende y a cuánto cambia según la ciudad. Los jugadores compran, venden, se dan objetos y fabrican con recetas, siempre fuera de combate.

**Desconexiones**: quien falta más de un minuto pierde el turno, si hay otro jugador esperando, y no recibe la experiencia de batallas ni misiones. En su turno, los cortes seguidos se suman. Si al ganar un combate no queda ningún jugador conectado, la experiencia se reparte entre todos los que luchaban. Al volver recupera su sitio, y si el servidor se reinicia el combate sigue donde estaba.

**Tiempo real por salas**: cada campaña tiene un `code` (código de sala). Los sockets se unen
a rooms de Socket.IO (`campaign:<code>`). Los namespaces están separados por dominio (`/`, `/combat`, `/chat`, `/dice`, `/narrative`, `/lobby`).

**Autenticación**: JWT para usuarios vía HTTP y WS (guard `WsJwtGuard` que valida el token
en el `handshake.auth.token`). La contraseña se cambia en "Mi cuenta", en el lobby, y si se olvida se recupera con el
código que se entrega al crear la cuenta. No se manda ningún correo: sin el código no hay forma de recuperarla.
También se puede entrar y crear la cuenta con Google, Discord o Twitch, si el servidor tiene sus claves (`PUBLICAR.md`).

**Sistema de roles unificado**: `User.role` (`PLAYER` | `MASTER`) funciona como capacidad auto-otorgada:
- Registro → todos empiezan como `PLAYER`
- Primera campaña → auto-promoción a `MASTER` (`campaigns.service.ts:create`)
- Un usuario `MASTER` puede dirigir campañas Y jugar personajes
- `AccessService` (`backend/src/access/`) comprueba en cada acción que la campaña, el personaje o el combate es tuyo: ser `MASTER` no da acceso a campañas ajenas

## Cómo arrancar (desarrollo)

Necesitas Node.js 20 o 22 y PostgreSQL, con una base de datos vacía. Cada parte va en su propia terminal, desde la raíz del repositorio.

```bash
# Backend
cd backend
cp .env.example .env      # en Windows: copy .env.example .env. Configura DATABASE_URL y JWT_SECRET
npm ci --legacy-peer-deps
npx prisma migrate deploy # crea las tablas en una base de datos nueva
npx prisma generate
npm run start:dev         # http://localhost:3001

# Frontend
cd frontend
npm ci
npm run dev                # http://localhost:3000/lobby
```

La documentación de la API queda en `http://localhost:3001/api/docs`.

**Si ya tienes una base de datos con partidas**, cambia `npx prisma migrate deploy` por:

```bash
npm run update-db         # copia de seguridad en backend/backups/ y después actualiza la base
```

Conserva todos los datos y, si no puede hacer la copia (necesita `pg_dump`, que viene con PostgreSQL), se para sin tocar nada.
No uses `prisma migrate dev` ni `prisma migrate reset` con esa base: pueden borrarla entera.

**Comprobaciones** (las mismas que hace GitHub en cada PR): `npx tsc --noEmit` en las dos carpetas, `npm test` en `backend/` y `npm run build` en `frontend/`.

## Punto de entrada unificado

**Todos los usuarios comienzan en `/lobby`** — una única interfaz estilo "character select" de WoW que muestra:
- **Personajes**: Crear/editar/eliminar tus personajes (independientes de campañas)
  - Asistente paso a paso, con el detalle de cada raza y clase y un resumen de con qué se empieza
- **Mis Campañas**: Gestionar campañas que diriges como máster (si tienes alguna)
- **Unirse**: Unirse a campañas públicas o por código con uno de tus personajes
- **Tus partidas**: Volver a las campañas en las que juegas, o abandonarlas

**Sin registro por rol:** Los usuarios nuevos se registran simplemente con email/contraseña/nombre, o con Google, Discord o Twitch. Empiezan como jugadores y se convierten automáticamente en másters al crear su primera campaña. Una misma cuenta puede dirigir campañas Y jugar personajes.

## Flujo de una partida

1. Un usuario crea una campaña desde `/lobby` → recibe `code` de sala y se auto-promociona a MASTER.
2. El máster abre `/master/<code>` y comparte el código con los jugadores.
3. Otros jugadores desde `/lobby` → tab "Unirse" → introducen el código con uno de sus personajes
   → entran a la sala de espera.
4. El máster inicia un encuentro:
   - Puede poner nombre propio a un enemigo, quitarlos todos y guardar un grupo para usarlo en cualquiera de sus campañas
   - Selecciona jugadores, enemigos y, si quiere, NPC aliados, o elige un [combate entre jugadores](#combates-entre-jugadores)
   - Ve la dificultad estimada para los jugadores marcados, y puede pedir que le propongan enemigos a su medida
   - (Opcional) Genera, elige o pinta el mapa y coloca en él a los participantes antes de empezar
   - Confirma → se calcula iniciativa y se difunde el estado a todas las interfaces
5. Durante combate:
   - Jugadores actúan en su turno: atacar o usar una habilidad, moverse por el mapa y, como acción secundaria, usar un objeto o cambiar de equipo
   - Quien ha caído y ya no puede levantarse solo puede animar a un compañero una vez por ronda
   - Sistema detecta automáticamente ataques de oportunidad al alejarse de enemigos
   - Enemigos resuelven sus turnos con IA
   - Todas las pantallas se sincronizan en tiempo real (`combat_state_updated`)
   - El máster puede meter a quien llega tarde y refuerzos (enemigos o NPC), salvo en un combate entre jugadores
6. El máster puede:
   - Colocar al grupo en el mapa del mundo y hacerlo viajar
   - Apuntar hazañas en la crónica y contar las noticias de otras partidas
   - Narrar eventos y decisiones, que los jugadores votan (se conservan al recargar). Una decisión abierta admite más opciones y se puede cancelar
   - Ocultar a los jugadores la vida exacta de los enemigos, que leen cómo están («con heridas graves»)
   - Separar al grupo en dos escenas y narrar a cada una
   - Hablar por el chat de la campaña, también como un NPC o un enemigo; los jugadores también pueden escribirle en privado
   - Dar recompensas (oro, XP, objetos) con catálogos por categoría
   - Pedir una tirada de una pericia o de un atributo contra una dificultad o contra un NPC o un enemigo que también tira, dando ventaja o desventaja a quien quiera, a la vista o secreta, y si hace falta solo para quienes tiran
   - Dar experiencia y oro a todos los jugadores conectados a la vez
   - Repartir el botín de cada victoria (oro y objetos, según `backend/content/loot.json`)
   - Crear misiones con XP, oro y objetos, y abrir tiendas
   - Elegir una aventura preparada y lanzar cada escena con sus botones: texto, tirada, misión, tienda y combate
   - Elegir qué pasa si el grupo pierde un combate, y devolverle lo que le quitaron
   - Dar un descanso corto o largo a todo el grupo
   - Ajustar vida y maná (o furia, energía...) de cada uno fuera de combate
   - Poner y quitar estados a mano en combate, añadir objetivos y hacer que un enemigo se rinda o huya
   - Cambiar el personaje de un jugador por otro de los suyos
   - Pausar, terminar o reabrir la campaña. Terminada, solo se consulta hasta que la reabra
   - Expulsar a un jugador, que no puede volver hasta que lo readmita
   - Ver el mapa táctico expandido desde su panel

### Combates entre jugadores

En "Nuevo encuentro", el máster elige "Entre jugadores", marca a dos o más y decide:

- **Quién contra quién**: todos contra todos o por equipos, hasta cuatro
- **A muerte o no**: si no lo es, al acabar todos recuperan la vida y el recurso con que entraron. Si lo es, los caídos se quedan a 0 hasta que el máster los cure. El personaje nunca se borra
- **A primera sangre**: acaba en cuanto alguien pierde vida; pierde quien la recibe, o su equipo
- **Objetos**: permitidos o prohibidos. Los que se gasten no se devuelven
- **Experiencia para cada ganador**: 0 si no se cambia

Gana el último en pie o el último equipo. No entran enemigos ni NPC.

## Detalles de uso

- **Ayuda**: cada pantalla se explica sola la primera vez. «Tutorial» lo repite y «Guía» abre la guía completa, con buscador y catálogos de clases, razas, habilidades, enemigos, objetos, recetas y estados
- **Crear personaje**: 7 pasos (nombre, raza, clase, trasfondo, origen y fe, aspecto y personalidad), con vuelta atrás
- **Auto-guardado**: personajes y campañas se guardan al pulsar **Enter** o al salir del campo. **Escape** descarta los cambios de un personaje
- **Salir de una partida**: "← Lobby" no cierra la sesión; "Cerrar sesión" sí. La sesión caduca a los 7 días
- **Curar fuera de combate**: en la pestaña de habilidades, con las que curan o reaniman
- **Chat**: `/d20` tira un dado y `/3d8+2`, varios con suma. Cada uno elige si ve todas las tiradas, solo las hechas a mano o ninguna
- **El máster está escribiendo**: los jugadores lo ven abajo, en cualquier pestaña, mientras prepara un mensaje o una narración para ellos
- **Notas**: cada jugador y el máster tienen un cuaderno por campaña, que solo lee su dueño, y hay otro del grupo, que escriben y leen todos
- **Buscar y guardar la historia**: debajo de la narración, con el chat si se quiere, en un archivo de texto
- **Voz**: cada jugador puede escuchar lo que cuenta el máster y lo que dicen sus NPC, cada uno con su tono. Usa la voz del dispositivo o una descargable que funciona en el navegador
- **Al recargar o volver de un corte** se recuperan el combate, el chat, las tiradas y la narración, y se avisa de lo que ha cambiado en el personaje

## Publicar gratis en internet

Con Render y Neon, sin tener tu PC encendido: ver [`PUBLICAR.md`](PUBLICAR.md).

## Conexión externa

Para que otros entren en una partida servida desde tu PC, sin instalar nada:

1. Abre puertos **3000** (frontend) y **3001** (backend) en tu router (TCP)
2. No hace falta configurar tu IP: la web llama a la misma máquina desde la que se abre
3. Comparte `http://TU_IP_PUBLICA:3000/lobby` con tus jugadores

Ver `CONEXION_EXTERNA.md` para detalles completos.

## Extender contenido sin tocar el núcleo

Para añadir contenido nuevo, edita el JSON correspondiente en `backend/content/` y reinicia el backend, que avisa al arrancar de los errores más habituales. Todos los campos están en [`backend/content/README.md`](backend/content/README.md).

**Ejemplo de clase con árbol de habilidades**:
```json
{
  "id": "warrior",
  "name": "Guerrero",
  "description": "Maestro del combate cuerpo a cuerpo...",
  "flavor": "La guerra es tu hogar. El sonido del metal chocando, tu himno.",
  "mainStat": "str",
  "statModifiers": { "str": 3, "con": 2 },
  "accuracyBonus": 3,
  "startingSkills": ["power_strike"],
  "startingItems": [{ "itemId": "steel_sword" }, { "itemId": "wooden_shield" }],
  "startingGold": 50,
  "baseHp": 24,
  "hpPerLevel": 8,
  "resourceName": "Furia",
  "resourceStat": "str",
  "resourceBaseAtLevel1": 20,
  "resourcePerLevel": 4,
  "skillTiers": {
    "5": ["cleave", "heavy_blow", "shield_bash"],
    "10": ["whirlwind", "precise_strike", "battle_cry"],
    "15": ["berserk", "execute", "shield_wall"],
    "20": ["rampage", "final_stand", "titans_grip"]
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
  "accuracy": 9,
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
  "price": 2100,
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
│   │   ├── access/           # Quién puede tocar qué
│   │   ├── auth/             # Registro, sesión y JWT
│   │   ├── campaigns/        # Campañas, misiones, NPC y sala de espera
│   │   ├── characters/       # Personajes, niveles, puntos y equipo
│   │   ├── chat/  dice/  narrative/
│   │   ├── combat/           # Motor de combate
│   │   ├── content/          # Carga de los JSON
│   │   ├── economy/          # Tienda, intercambio y fabricación
│   │   ├── health/  logging/ # Estado del servidor y errores
│   │   ├── realtime/         # Salas, presencia y cola de acciones
│   │   └── world/            # El mapa del mundo: lugares, rutas y días
│   ├── content/              # Contenido del juego en JSON, con su README
│   ├── prisma/               # Modelo de datos y migraciones
│   └── scripts/              # Mantenimiento de la base, con su README
├── frontend/
│   └── src/
│       ├── app/              # lobby/, player/, master/ y screen/ (obsoleta)
│       ├── components/shared/
│       ├── hooks/            # useCampaignSocket, useSession, useAction...
│       └── lib/              # Cliente REST y utilidades
├── render.yaml               # Publicación en Render
├── PUBLICAR.md               # Publicar gratis en internet
├── CONEXION_EXTERNA.md       # Jugar desde fuera con el servidor en tu PC
├── TROUBLESHOOTING.md        # Problemas comunes
└── CLAUDE.md                 # Guía para trabajar en el código
```

## Reglas de combate (resumen)

- **Sistema d20**: Ataque = 1d20 + modificador + bonos (por encima de 20 de atributo, el modificador sube +1 cada 4 puntos), contra la Armadura o, si es un hechizo, contra la defensa mágica
- **Crítico**: x1,5 de daño, con un 20 natural o por la probabilidad que da la Destreza
- **La Armadura solo decide si impacta**: no resta nada al daño. Algunos estados sí lo reducen o lo absorben
- **Dos tipos de habilidad**: `damageSource: "weapon"` (arma + dado extra) y `damageSource: "stat"` (solo stat + dado)
- **Objetivo**: se elige tocándolo en el mapa o en un desplegable, con el enemigo más cercano por defecto. También se puede atacar a un aliado, con confirmación; las áreas solo alcanzan a los enemigos
- **Movimiento táctico**: Automático al atacar, manual por clic en mapa
- **Defenderse o proteger**: en vez de atacar, recibe la mitad de daño o colócate junto a un aliado y llévate sus golpes hasta tu próximo turno
- **Caer a 0**: cada turno tiras 1d20; tres éxitos (10 o más) te levantan y tres fallos te dejan a la espera de un compañero
- **Ataques de oportunidad**: Ejecutados cuando te alejas de enemigos adyacentes
- **Turno**: una acción principal, una secundaria y el movimiento, que es la mitad de la Velocidad
- **Vida máxima por clase**: `baseHp` + CON a nivel 1, y `hpPerLevel` + CON más por cada nivel siguiente (CON es el modificador)
- **Aguante**: si desde tu último turno ya has perdido media vida, el resto del daño cuenta la mitad
- **XP acumulativa**: Nunca se resetea, `cumulativeXpForLevel(nivel) = 100 × (nivel−1)²`
- **Subir de nivel**: 2 puntos de atributo por nivel, 1 de habilidad cada 2, y la vida y el recurso que gana tu máximo, sin curar lo que te falte. No levanta a un caído. El tope es el nivel 20

El resto de reglas y decisiones de diseño están en `CLAUDE.md`.
