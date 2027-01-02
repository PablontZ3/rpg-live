/**
 * Un tutorial por pantalla. Cada paso señala el elemento con ese `data-tour`; si
 * no está a la vista (no hay compañeros, no hay botín...), sale en el centro.
 * Si cambia una pantalla, cambia aquí su tutorial y, en `lib/guide.ts`, su capítulo.
 */
export interface TutorialStep {
  target?: string;
  title: string;
  text: string;
}

export interface Tutorial {
  /** Cómo se llama la pantalla: "Tutorial: Inventario" */
  name: string;
  /** Capítulo de la guía que lo cuenta con más detalle (`lib/guide.ts`) */
  chapter: string;
  steps: TutorialStep[];
}

const TUTORIALS = {
  'lobby-personajes': {
    name: 'Tus personajes',
    chapter: 'empezar',
    steps: [
      { title: 'Te damos la bienvenida a RPG Live', text: 'Aquí se juega a rol por turnos con más gente: una persona dirige la historia, el máster, y las demás llevan cada una a su personaje. Con la misma cuenta puedes hacer las dos cosas.' },
      { target: 'lobby-tabs', title: 'Tres pestañas', text: 'Personajes: los tuyos. Mis Campañas: las que diriges tú. Unirse: entrar en la partida de otra persona.' },
      { target: 'create-character', title: 'Empieza por aquí', text: 'Crea un personaje. Lo necesitas para unirte a cualquier partida, y puedes tener varios.' },
      { target: 'account', title: 'Tu cuenta', text: 'Elige con qué entras, cambia tu contraseña o crea el código que te deja recuperarla. Guárdalo: no mandamos correos.' },
      { target: 'help', title: 'Si no te acuerdas de algo', text: '«Tutorial» repite la explicación de la pantalla en la que estás. «Guía» lo cuenta todo, con buscador y con la lista de clases, objetos, enemigos y demás.' },
    ],
  },
  'lobby-campanas': {
    name: 'Mis Campañas',
    chapter: 'dirigir',
    steps: [
      { target: 'create-campaign', title: 'Dirige tu propia partida', text: 'Crea una campaña y serás su máster. Puede salir en la lista de «Unirse» hasta que empieza, o que solo se entre con el código. También puedes ponerle contraseña.' },
      { target: 'create-campaign', title: 'En qué mundo se juega', text: 'En el mundo público, lo importante que haga tu grupo se oirá en las demás partidas, y tú recibirás noticias de las suyas. Si se ha dividido en ramas, eliges una: puedes leer antes la historia de cada una, y la más jugada va marcada. En el privado, el mundo es solo vuestro.' },
      { title: 'Comparte el código', text: 'Cada campaña tiene un código, como DRAGON-7248. Quien lo escriba en «Unirse» entra en tu sala de espera.' },
      { title: 'Los botones de cada campaña', text: '«Entrar» abre tu panel de máster. «Cerrar» impide que se una más gente, sin echar a nadie. «Editar» guarda los cambios sola.' },
    ],
  },
  'lobby-unirse': {
    name: 'Unirse a una partida',
    chapter: 'unirse',
    steps: [
      { target: 'join-character', title: 'Primero, tu personaje', text: 'Elige con quién vas a jugar. Una vez dentro no puedes cambiarlo tú; el máster sí puede.' },
      { target: 'join-code', title: 'Con código', text: 'Si te han pasado uno, escríbelo aquí. La contraseña solo hace falta si la campaña la tiene.' },
      { target: 'join-public', title: 'O elige una abierta', text: 'Estas todavía no han empezado y admiten jugadores. Cada una dice si se juega en el mundo público, donde vuestras hazañas pueden oírse en otras partidas, o en uno privado.' },
      { title: 'Para volver', text: 'Las partidas en las que ya juegas salen arriba, en «Tus partidas». No hace falta que recuerdes el código. Las terminadas están plegadas debajo.' },
    ],
  },
  'crear-personaje': {
    name: 'Crear un personaje',
    chapter: 'personaje',
    steps: [
      { title: 'Siete pasos', text: 'Nombre, raza, clase, trasfondo, origen y fe, aspecto y personalidad. Puedes volver atrás en cualquier momento, y no se crea nada hasta el final.' },
      { title: 'La clase es lo que más cambia', text: 'Decide tu vida, tus habilidades y el equipo con el que empiezas. Si es tu primera vez, Guerrero aguanta golpes y es fácil de llevar.' },
      { title: 'Raza y trasfondo', text: 'Suman puntos a tus atributos. Van mejor los que suben el atributo principal de tu clase: Fuerza para un Guerrero, Inteligencia para un Mago. El trasfondo también cambia tu equipo.' },
      { title: 'Origen y aspecto', text: 'Son opcionales y no dan ventaja. Podrás cambiarlos después; la raza, la clase y el trasfondo, no.' },
      { title: 'Ventajas y desventajas', text: 'El trasfondo y los tres rasgos del último paso, una virtud, un defecto y una manía, deciden en qué tiradas vas con ventaja (▲, dos dados y cuenta el mejor) o con desventaja (▼, cuenta el peor). Al final ves cómo queda y con qué empiezas.' },
    ],
  },
  espera: {
    name: 'Sala de espera',
    chapter: 'unirse',
    steps: [
      { target: 'ready', title: 'Di que estás', text: 'Márcate como preparado. El máster no puede empezar hasta que todos lo estén.' },
      { target: 'waiting-players', title: 'Quién ha llegado', text: 'Aquí ves a los demás y si están preparados.' },
      { target: 'chat', title: 'Hablad mientras tanto', text: 'Escribe al grupo o en privado al máster. Con /d20 tiras un dado.' },
    ],
  },
  personaje: {
    name: 'Tu ficha',
    chapter: 'ficha',
    steps: [
      { target: 'vitals', title: 'Vida, recurso y experiencia', text: 'Si tu vida llega a 0, caes. El recurso (maná, furia, energía...) se gasta con las habilidades. Al llenar la experiencia, subes de nivel, pero eso no te cura.' },
      { target: 'player-tabs', title: 'Todo está en estas pestañas', text: 'En el móvil están abajo y se deslizan. Cambian según lo que pase: en combate aparece «mapa», y si el máster abre una tienda, «tienda». Un número al lado son puntos sin gastar. En un monitor, el chat está siempre a la derecha. La primera vez que entres en cada una te la explicaremos.' },
      { target: 'stats', title: 'Tus atributos', text: 'El número grande es tu puntuación y, en verde azulado, lo que suma tu equipo. «mod.» es lo que se añade de verdad a tus tiradas.' },
      { target: 'proficiencies', title: 'Tus pericias', text: 'Lo que sumas en cada tirada que pida el máster, como Sigilo o Persuasión. ▲ es ventaja: dos dados y cuenta el mejor. ▼ es desventaja: cuenta el peor.' },
      { target: 'party', title: 'Tu grupo', text: 'Cuando haya compañeros, debajo de tus atributos verás su vida, su nivel y si están conectados.' },
      { target: 'turn-sound', title: 'Te avisamos cuando te toca', text: 'Suena, vibra en algunos móviles y cambia el título de la pestaña. Aquí lo silencias.' },
      { target: 'voice', title: 'Que te lo lean', text: 'Enciende la voz y oirás lo que cuenta el máster y a sus personajes. Aquí eliges cuál, y puedes descargar una menos robótica.' },
      { title: 'Lo que cuenta el máster', text: 'Su narración sale encima de las pestañas, y si te pide una tirada, también. Si plantea una decisión, toca la opción que prefieras.' },
    ],
  },
  inventario: {
    name: 'Inventario',
    chapter: 'objetos',
    steps: [
      { target: 'equipment', title: 'Lo que llevas puesto', text: 'Hay nueve huecos. Un arma a dos manos ocupa también la mano secundaria.' },
      { target: 'backpack', title: 'Tu mochila', text: 'Con la mochila llena, los objetos se pliegan por tipo: toca un título para abrirlo y un objeto para leer más. «Equipar» te lo pone y «Usar» gasta una poción o parecido, para ti o para un compañero. «Dar / tirar» sirve para pasárselo a un compañero.' },
      { target: 'give-gold', title: 'Dar oro', text: 'Cuando no hay combate, puedes pasar oro a quien esté contigo.' },
      { title: 'En combate', text: 'Usar un objeto o cambiar de equipo gasta tu acción secundaria, y solo puedes en tu turno.' },
    ],
  },
  habilidades: {
    name: 'Habilidades',
    chapter: 'niveles',
    steps: [
      { target: 'skill-tree', title: 'Tu árbol de habilidades', text: 'Tiene cuatro tramos, que se abren en los niveles 5, 10, 15 y 20, con tres opciones cada uno.' },
      { title: 'Puntos de habilidad', text: 'Ganas uno cada dos niveles. Gástalo en aprender una habilidad nueva o en subir de rango una que ya tengas.' },
      { title: 'Mira antes de gastar', text: 'Toca una que puedas aprender o mejorar: verás qué hace ahora y qué ganas. No se gasta nada hasta que confirmas.' },
      { title: 'En combate', text: 'Esta misma pestaña es desde donde atacas y usas lo aprendido.' },
    ],
  },
  nivel: {
    name: 'Nivel',
    chapter: 'niveles',
    steps: [
      { target: 'stat-points', title: 'Sube tus atributos', text: 'Cada nivel te da dos puntos. Pulsa + en el que quieras. En pleno combate no se puede.' },
      { target: 'learn-proficiency', title: 'Gana pericias', text: 'A nivel 5, 10 y 15 eliges una pericia en la que tirarás con ventaja. Piénsalo: no se cambia después.' },
      { target: 'point-history', title: 'Qué elegiste', text: 'Aquí queda en qué gastaste los puntos de cada nivel.' },
      { target: 'point-history', title: '¿Te has equivocado?', text: 'Desde el nivel 2 puedes reiniciar tus puntos y repartirlos otra vez. Hace falta estar fuera de combate, con la vida y el recurso al máximo.' },
    ],
  },
  misiones: {
    name: 'Misiones',
    chapter: 'historia',
    steps: [
      { target: 'quests', title: 'Lo que tenéis pendiente', text: 'El máster añade las misiones y las marca como completadas. Si dan recompensa, la ves aquí. Las completadas quedan plegadas debajo.' },
      { title: 'Hay que estar', text: 'La recompensa solo la recibe quien está conectado al completarla, o se ha ido hace menos de un minuto.' },
    ],
  },
  notas: {
    name: 'Tus notas',
    chapter: 'historia',
    steps: [
      { target: 'notes', title: 'Tu cuaderno', text: 'Apunta nombres, pistas o planes de esta partida. Se guarda solo, y nadie más lo lee, tampoco el máster.' },
      { target: 'group-notes', title: 'El del grupo', text: 'Lo que apuntes aquí lo leen todos, también el máster, con tu nombre. Solo tú puedes cambiarlo.' },
    ],
  },
  mundo: {
    name: 'El mapa del mundo',
    chapter: 'historia',
    steps: [
      { target: 'world-map', title: 'Dónde estáis', text: 'La marca roja con la bandera es vuestro grupo. La mueve el máster cuando viajáis. Encima tenéis cómo es el sitio y qué hay: posadas, tiendas, templos…' },
      { target: 'world-map', title: 'Mira alrededor', text: 'Arrástralo para moverte y amplíalo con dos dedos, con la rueda o con los botones. De lejos se ven los reinos; de cerca, las ciudades, los pueblos y hasta las posadas. Toca un lugar para saber cómo es y qué hay en él.' },
      { title: 'La crónica', text: 'Aquí se van guardando vuestras hazañas y las noticias de otros grupos que os cuente el máster. Si alguna te suena, a lo mejor fuiste tú.' },
    ],
  },
  chat: {
    name: 'Chat',
    chapter: 'historia',
    steps: [
      { target: 'chat', title: 'Habla con el grupo', text: 'Lo tuyo sale a la derecha y lo privado, en dorado con 🔒. Elige el canal antes de escribir: «Privado al máster» solo lo leéis tú y el máster.' },
      { title: 'Tira dados', text: 'Escribe /d20 para tirar uno, o /3d8+2 para tirar tres y sumar 2. Valen d4, d6, d8, d10, d12, d20 y d100.' },
      { title: 'Las tiradas de combate', text: 'Aquí no salen, porque ya están en el registro del combate. Cuando haya tiradas, arriba podrás elegir si las ves todas, solo las hechas a mano o ninguna.' },
    ],
  },
  tienda: {
    name: 'Tienda',
    chapter: 'objetos',
    steps: [
      { target: 'shop', title: 'Compra y vende', text: 'Cambia entre «Comprar» y «Vender». Los objetos van plegados por tipo, y puedes buscar uno o ver solo lo que mejora lo que llevas. Toca su nombre para leer más y saber para qué receta sirve.' },
      { title: 'Para vender algo que llevas puesto', text: 'Quítatelo antes en el inventario.' },
      { title: 'Cada ciudad vende lo suyo', text: 'Lo que hay cambia según dónde estéis. Lo marcado «de aquí» es típico de la región y sale más barato.' },
      { title: 'No está siempre', text: 'La tienda la abre el máster cuando llegáis a un sitio que la tiene, y se cierra al iros o al empezar un combate.' },
    ],
  },
  fabricar: {
    name: 'Fabricar',
    chapter: 'objetos',
    steps: [
      { target: 'crafting', title: 'Convierte materiales en objetos', text: 'Cada receta dice qué necesitas y cuánto tienes. A la vista están las que ya puedes hacer, con el borde dorado; las demás, plegadas debajo. También puedes buscar por objeto o por material.' },
      { title: 'De dónde salen los materiales', text: 'Del botín de los combates, de las tiendas o de lo que os dé el máster. Lo que llevas puesto no se gasta.' },
    ],
  },
  'combate-mapa': {
    name: 'El mapa de combate',
    chapter: 'combate',
    steps: [
      { target: 'combat-grid', title: 'Dónde está cada uno', text: 'Borde dorado: a quién le toca. Tu nombre va subrayado. En rojo y con ▲, los enemigos; en gris y con ✕, los caídos. Un ⚑ es un objetivo.' },
      { target: 'turn-order', title: 'Quién va después', text: 'El primero, en dorado, es quien juega ahora, y los demás van detrás en su orden. La raya separa la ronda siguiente.' },
      { target: 'combat-grid', title: 'Muévete', text: 'En tu turno, toca una casilla iluminada. Puedes hacerlo en varias veces mientras te quede movimiento. En diagonal son 2 casillas.' },
      { target: 'combat-grid', title: 'Mira el terreno', text: 'Si hay muros, agua o lava, debajo del mapa pone qué hace cada uno. Los muros también paran las flechas y los hechizos. Antes de pisar lava te preguntamos.' },
      { title: 'Cuidado al alejarte', text: 'Si te apartas de un enemigo que tienes al lado, te pega gratis. Te lo preguntamos antes.' },
      { target: 'player-tabs', title: 'Para atacar', text: 'En el ordenador tienes los botones al lado del mapa; en el móvil, en la pestaña «habilidades». Toca a un enemigo en el mapa para apuntarle. Si el objetivo está lejos, te acercas solo mientras te llegue el movimiento.' },
      { target: 'combat-now', title: 'Lo que acaba de pasar', text: 'Los turnos de los enemigos salen aquí de uno en uno. En «Ritmo» eliges lo deprisa que van y, mientras pasan, «Saltar» los enseña todos. Cuando te toca, debajo se resume qué te ha pasado.' },
      { target: 'combat-feed', title: 'El registro', text: 'Todo el combate por rondas, con lo último abajo y lo tuyo resaltado. Toca una línea para ver su tirada.' },
    ],
  },
  'combate-acciones': {
    name: 'Tu turno en combate',
    chapter: 'combate',
    steps: [
      { target: 'action-tracker', title: 'Lo que puedes hacer en un turno', text: 'Una acción principal (atacar, usar una habilidad o defenderte), una secundaria (un objeto o cambiar de equipo) y moverte. En el orden que quieras.' },
      { target: 'combat-target', title: 'Elige objetivo y ataca', text: 'Sale marcado el enemigo más cercano. El ataque básico es gratis; casi todas las habilidades gastan tu recurso. Si pasas el ratón por una, ves qué hace. Las de área te enseñan en el mapa a quién alcanzan antes de usarlas.' },
      { target: 'guard', title: 'O aguanta', text: 'Defenderte reduce el daño a la mitad. Proteger a un aliado hace que te lleves tú sus golpes. Los dos duran hasta tu próximo turno.' },
      { target: 'end-turn', title: 'Termina tu turno', text: 'No acaba solo: pulsa «Terminar turno» cuando ya no quieras hacer nada más. Sale aquí cuando te toca.' },
      { title: 'Si caes', text: 'Cada turno se tira un dado por ti. Con tres éxitos te levantas; con tres fallos tendrá que reanimarte un compañero, y mientras tanto podrás animar a los demás. En los combates entre jugadores no hay estas tiradas.' },
    ],
  },
  'master-espera': {
    name: 'Tu sala de espera',
    chapter: 'dirigir',
    steps: [
      { target: 'room-code', title: 'Invita a tus jugadores', text: 'Pásales este código. Lo escriben en «Unirse», dentro del lobby.' },
      { target: 'waiting-players', title: 'Quién ha llegado', text: 'Ves quién está preparado. Si entra alguien que no debía, puedes expulsarlo, y readmitirlo después.' },
      { target: 'start-game', title: 'Empieza', text: 'El botón se activa cuando todos se han marcado como preparados. Si alguien tarda, «Empezar sin esperar» no lo echa: podrá entrar después. Quien llegue más tarde podrá unirse con el código mientras la campaña esté abierta.' },
      { target: 'prepare-game', title: 'O déjalo todo listo', text: 'Abre tu panel antes de empezar, aunque no haya llegado nadie: elige la aventura, crea los NPC, coloca al grupo y guarda encuentros. Para luchar hay que empezar la partida.' },
    ],
  },
  master: {
    name: 'Tu panel de máster',
    chapter: 'dirigir',
    steps: [
      { title: 'Desde aquí diriges la partida', text: 'Cada recuadro es una herramienta y lo que hagas llega al momento a los jugadores. No hay un orden: usa lo que pida la historia.' },
      { target: 'm-tabs', title: 'Va por pestañas', text: 'Historia, Mundo, Combate y Grupo. Al empezar un combate se abre la suya sola. En el móvil hay una más, Chat y dados.' },
      { target: 'm-adventure', title: 'Aventura preparada', text: '¿No tienes historia? Elige una en el desplegable. Trae los textos, las tiradas, la misión y los combates, y tú los vas lanzando escena a escena.' },
      { target: 'm-narrative', title: 'Narrativa', text: 'Cuenta lo que ocurre o plantea una decisión con opciones. Los jugadores votan y tú decides. Mientras esté abierta, puedes añadirle opciones o cancelarla.' },
      { target: 'm-check', title: 'Pedir una tirada', text: '¿Consiguen abrir la puerta? Elige la pericia, la dificultad y quién tira. Ves quién va con ventaja o desventaja, y puedes dársela tú. Puedes esconder la dificultad, o que solo vean la tirada quienes la hacen. Si se enfrentan a un NPC o a un enemigo, que tire él también.' },
      { target: 'm-quests', title: 'Misiones', text: 'Apunta los objetivos y su recompensa. Se entrega al completarlas, a quien esté conectado.' },
      { target: 'm-notes', title: 'Tus notas', text: 'Un cuaderno solo para ti: secretos, nombres, ideas. Se guarda solo. Debajo está el del grupo, que escribís entre todos.' },
      { target: 'm-world', title: 'Mundo', text: 'Coloca al grupo en el mapa buscando una ciudad o tocando un punto. Después, elige adónde van: ves la ruta y los días, puedes dejarlos a medio camino y eliges si puede salirles algo al paso. Abre «Qué hay aquí» para ver los sitios de la ciudad, contarlos o abrir una de sus tiendas. También puedes poner lugares vuestros. Los jugadores ven dónde están.' },
      { target: 'm-chronicle', title: 'La crónica', text: 'Cuando el grupo cambie el mundo, como al derrocar a un rey, apúntalo aquí. En el mundo público lo oirán otras partidas, y tú eliges qué noticias suyas cuentas a tus jugadores. Si choca con lo que otra hace a la vez, el mundo se divide en dos ramas.' },
      { target: 'm-encounter', title: 'Encuentro', text: 'Prepara un combate: quién lucha, contra qué enemigos y dónde empieza cada uno. También combates entre jugadores.' },
      { target: 'm-combat', title: 'Combate activo', text: 'Mientras dura, ajustas la vida, pones estados, ves el mapa y llevas a tus NPC.' },
      { target: 'm-players', title: 'Jugadores', text: 'Pulsa un nombre para abrir su ficha y darle oro, experiencia u objetos. En una pantalla ancha los tienes siempre a la vista, igual que el chat y los dados.' },
      { target: 'm-group', title: 'Acciones del grupo', text: 'El descanso, dar experiencia y oro a todos a la vez y separar al grupo en dos escenas. El botín de cada victoria sale arriba del todo, hasta que lo repartes.' },
      { target: 'm-npc', title: 'NPC', text: 'Tus personajes. Si les pones vida, pueden luchar junto al grupo, manejados por ti o solos.' },
      { target: 'm-shop', title: 'Tienda', text: 'Primero salen las de la ciudad en la que están, con lo que se vende allí. Elige una y ábrela. Ciérrala cuando se vayan.' },
      { target: 'm-status', title: 'Pausar o terminar', text: 'En pausa no se puede empezar un combate. Una campaña terminada solo se consulta, y puedes reabrirla.' },
    ],
  },
  'master-encuentro': {
    name: 'Preparar un encuentro',
    chapter: 'encuentros',
    steps: [
      { target: 'e-type', title: 'Qué tipo de combate', text: 'Contra enemigos, o entre jugadores con tus reglas: por equipos o todos contra todos, a muerte, a primera sangre o ninguna de las dos.' },
      { target: 'e-players', title: 'Marca quién lucha', text: 'Uno a uno, o con «Marcar a todos». Quien esté a 0 de vida no puede entrar: cúralo antes. Más abajo puedes dar ventaja de iniciativa a quien deba actuar antes.' },
      { target: 'e-enemies', title: 'Enemigos', text: 'Marca los que ya has colocado. Puedes ponerles nombre y guardar el grupo para usarlo en cualquiera de tus campañas.' },
      { target: 'e-proposal', title: '¿No sabes qué poner?', text: 'Con los jugadores marcados, pide una propuesta a su medida, con los enemigos que viven por aquí o del tipo que elijas. No se coloca nada hasta que la aceptas.' },
      { target: 'e-catalog', title: 'O elígelos tú', text: 'Abre el catálogo, busca por nombre o por categoría y añádelos: quedan ya marcados arriba para luchar.' },
      { target: 'e-positions', title: 'El mapa', text: 'Es opcional. Si el grupo está en «Mundo», ya sale el de ese lugar, y si volvéis será el mismo. Si vienes de una aventura, sale el de la escena. Puedes generar otro, elegir uno hecho o pintarlo, y colocar a quien quieras.' },
      { target: 'e-start', title: 'Mira la dificultad y empieza', text: 'La estimación sale encima de estos botones cuando hay jugadores y enemigos marcados.' },
    ],
  },
  'master-combate': {
    name: 'Dirigir un combate',
    chapter: 'encuentros',
    steps: [
      { target: 'm-combat', title: 'El combate avanza solo', text: 'Cada jugador juega su turno y los enemigos actúan por su cuenta. Tú solo juegas los NPC que lleves.' },
      { target: 'combat-now', title: 'Lo que acaba de pasar', text: 'Los turnos de los enemigos salen aquí de uno en uno, al ritmo que elijas. «Saltar» los enseña todos ya. Más abajo, el registro lo guarda todo por rondas.' },
      { target: 'c-map', title: 'El mapa', text: 'Aquí lo abres y lo cierras. En el turno de un NPC tuyo, toca una casilla para moverlo.' },
      { target: 'c-terrain', title: 'Un suceso en el mapa', text: 'El mapa se prepara antes de empezar. Si en plena pelea se hunde un puente o sube la lava, escribe qué ocurre y pinta el cambio: a los jugadores les sale un aviso.' },
      { target: 'c-relocate', title: 'Cambiar a alguien de sitio', text: 'Con el mapa abierto, elige aquí a quien sea y toca una casilla libre. Vale en cualquier turno y no provoca ataques.' },
      { target: 'c-participants', title: 'Corrige lo que haga falta', text: 'Escribe una cantidad para dañar o curar a cualquiera. En «Estados» pones o quitas veneno, aturdimiento y demás. Un enemigo también puede rendirse o huir, y un jugador o un NPC, retirarse.' },
      { target: 'c-reinforcements', title: 'Refuerzos', text: 'Aquí entran más enemigos, un NPC que acude o el jugador que llega tarde, sin cortar el combate.' },
      { target: 'c-objective', title: 'Objetivos', text: 'Además de pelear, pueden tener que golpear una campana o cerrar un portal. Cada intento gasta la acción principal.' },
      { target: 'c-countdown', title: 'Cuenta atrás', text: '«El hielo se rompe en 3 rondas»: la ven todos y baja sola. Al llegar a cero avisa, y lo que ocurra lo haces tú.' },
      { target: 'c-hide-hp', title: 'Vida oculta', text: 'Si lo marcas, los jugadores leen «con heridas graves» en vez de la vida exacta de cada enemigo. Tú la sigues viendo.' },
      { target: 'c-controls', title: 'Si se atasca', text: '«Forzar avance de turno» pasa al siguiente. «Finalizar combate» lo corta sin vencedor y sin experiencia.' },
      { title: 'Al ganar', text: 'La experiencia se reparte sola entre los conectados. El botín te espera arriba del todo, encima de las pestañas, para que lo repartas.' },
      { title: 'Si pierden', text: 'En ese mismo sitio eliges qué les pasa: huir, caer presos, que alguien los recoja... La historia sigue, y ellos vuelven en sí.' },
    ],
  },
  'master-jugador': {
    name: 'La ficha de un jugador',
    chapter: 'recompensas',
    steps: [
      { target: 'p-vitals', title: 'Vida y recurso', text: 'Una trampa, una caída, una bendición: cámbialos cuando lo pida la historia, sin combate.' },
      { target: 'p-marks', title: 'Marcas', text: 'Si la historia le deja huella, como una maldición o una deuda, apúntala aquí. La ve todo el grupo junto a su nombre y no cambia ninguna regla.' },
      { target: 'p-rewards', title: 'Oro y experiencia', text: 'Escribe la cantidad y usa + o −. Si con ella sube de nivel, recibe sus puntos al momento.' },
      { target: 'p-inventory', title: 'Objetos', text: 'Abre su inventario para quitarle los que quieras, o el catálogo para darle uno. También puedes inventarte uno que no esté.' },
      { title: 'Más abajo', text: 'Puedes cambiarle el personaje por otro de los suyos o expulsarlo de la campaña.' },
    ],
  },
  'master-narrativa': {
    name: 'Narrar',
    chapter: 'historia',
    steps: [
      { target: 'n-text', title: 'Cuenta lo que ocurre', text: 'Al lanzarlo, les sale a todos los jugadores por encima de sus pestañas.' },
      { target: 'n-decision', title: 'O plantea una decisión', text: 'Añade al menos dos opciones. Cada una puede dar oro, experiencia o un objeto.' },
      { title: 'Tú decides el resultado', text: 'Los jugadores votan la que prefieren y ves quién quiere cada una. Después eliges en tu panel qué ha pasado y a quién va la recompensa.' },
    ],
  },
} satisfies Record<string, Tutorial>;

export type TutorialId = keyof typeof TUTORIALS;

export const tutorial = (id: TutorialId): Tutorial => TUTORIALS[id];
