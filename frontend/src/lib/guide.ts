import { BURDEN_TEXT } from './itemComparison';
import { plain } from './search';

/**
 * La guía de la web (`/guia` y el botón «Guía»). Cuenta las reglas como están en
 * el juego: si cambia una, cambia aquí su apartado. No pongas aquí cuántas clases
 * u objetos hay ni qué hacen: de eso se encargan los catálogos (`lib/compendium.ts`),
 * que salen de los JSON.
 */
export interface GuideSection {
  title: string;
  /** Otras palabras con las que alguien buscaría esto y que el texto no usa */
  keywords?: string;
  text?: string[];
  list?: string[];
}

export interface GuideChapter {
  id: string;
  title: string;
  audience: 'Para todos' | 'Si juegas' | 'Si diriges';
  sections: GuideSection[];
}

export const GUIDE: GuideChapter[] = [
  {
    id: 'empezar',
    title: 'Empezar',
    audience: 'Para todos',
    sections: [
      {
        title: 'Qué es RPG Live',
        text: [
          'Un juego de rol por turnos para varias personas a la vez. Una dirige la historia, el máster: cuenta lo que pasa, prepara los combates y reparte premios. Las demás llevan cada una a un personaje.',
          'No hay cuentas de jugador y de máster: con la misma puedes jugar en unas partidas y dirigir otras.',
        ],
      },
      {
        title: 'Para jugar',
        list: [
          'Crea un personaje en la pestaña «Personajes» del lobby.',
          'Ve a «Unirse», elige ese personaje y escribe el código que te haya pasado el máster, o entra en una de la lista.',
          'En la sala de espera, márcate como preparado. El máster empieza cuando lo estén todos, o antes si no quiere esperar.',
        ],
      },
      {
        title: 'Para dirigir',
        list: [
          'Crea una campaña en «Mis Campañas».',
          'Pasa su código a tus jugadores y entra en ella.',
          'Cuando estén todos preparados, pulsa «Iniciar partida».',
        ],
      },
      {
        title: 'Tu cuenta y el código de recuperación',
        text: [
          'Puedes entrar con Google, Discord o Twitch si ves sus botones: así no hace falta contraseña. La primera vez eliges el nombre que verán los demás.',
          'Si ya tenías cuenta, no crees otra: entra con tu correo y añade la plataforma en «Mi cuenta», o elige «Ya tengo una cuenta» al volver de ella. Tus personajes se quedan donde están.',
          'Al registrarte con tu correo recibes un código de recuperación. Guárdalo: es la única forma de entrar si olvidas la contraseña, porque la web no manda correos. Se enseña una sola vez, y cuando lo usas se cambia por otro.',
          'En «Mi cuenta», dentro del lobby, añades o quitas plataformas, cambias la contraseña y creas un código nuevo si has perdido el anterior.',
          'La sesión dura 7 días. Si caduca, vuelves a entrar y sigues donde estabas.',
        ],
      },
      {
        title: 'Los tutoriales',
        text: ['La primera vez que entras en una pantalla te la explicamos. Para repetirlo, pulsa «Tutorial». Si no quieres que salgan solos, pulsa «No mostrar más tutoriales» en cualquiera de ellos. Lo que ya has visto se recuerda en cada navegador, así que en otro dispositivo volverán a salir.'],
      },
    ],
  },
  {
    id: 'personaje',
    title: 'Crear tu personaje',
    audience: 'Si juegas',
    sections: [
      {
        title: 'Los siete pasos',
        list: [
          'Nombre.',
          'Raza: suma y a veces resta atributos.',
          'Clase: decide tu vida, tu recurso, tus habilidades y tu equipo inicial.',
          'Trasfondo: lo que hacías antes. Suma atributos, cambia parte del equipo o del oro y da ventaja en dos pericias y desventaja en una.',
          'Origen y fe: de qué territorio de Velmara viene y en qué cree. Puedes tocarlo en el mapa. Opcional, y solo es historia: no da ventajas.',
          'Aspecto: retrato, color, título y descripción. Opcional.',
          'Personalidad: una virtud, un defecto y una manía, los tres obligatorios. También dan ventaja o desventaja. La historia es opcional. Aquí ves además con qué empezarás.',
        ],
        text: ['Si quieres comparar con calma, esta guía tiene catálogos de clases, razas, trasfondos, pericias, rasgos, orígenes y creencias.'],
      },
      {
        title: 'Qué hace cada atributo',
        list: [
          'Fuerza (FUE): acertar y hacer daño con las armas pesadas.',
          'Destreza (DES): lo mismo con arcos, dagas y otras armas ligeras. También te hace más difícil de alcanzar y te da más golpes críticos.',
          'Constitución (CON): más vida, y más cada nivel.',
          'Inteligencia (INT), Sabiduría (SAB) y Carisma (CAR): los hechizos, según tu clase. La Sabiduría, además, te defiende de la magia.',
          'Velocidad (VEL): lo pronto que te toca en combate y cuánto te mueves, una casilla por cada 2 puntos.',
        ],
        text: ['Lo que se suma a las tiradas no es la puntuación, sino su modificador: con 10 es 0 y sube uno cada 2 puntos. A partir de 20, uno cada 4.'],
      },
      {
        title: 'Qué puedes cambiar después',
        text: [
          'El nombre, el origen, la fe, el aspecto y la personalidad, siempre que quieras, con «Personalizar», en la lista de personajes del lobby. Dentro de una partida no se cambian. Algunos títulos se consiguen al subir de nivel. Nada de esto da ventaja, menos los rasgos: por eso, con una campaña en marcha, solo puedes elegir los que te falten.',
          'La raza, la clase y el trasfondo no se cambian. Si te arrepientes, crea otro personaje: puedes tener varios.',
        ],
      },
    ],
  },
  {
    id: 'unirse',
    title: 'Entrar en una partida',
    audience: 'Si juegas',
    sections: [
      {
        title: 'Unirse',
        text: [
          'En «Unirse», elige primero el personaje. Luego escribe el código, o pega el enlace que te hayan pasado, o elige una de la lista; si tiene contraseña, sale ahí mismo dónde ponerla. Si se juega en el mundo público, dice en qué rama, y puedes leer su historia antes de entrar. Solo salen ahí hasta que empiezan; después se entra con el código, si el máster la mantiene abierta.',
          'Cada campaña dice en qué mundo se juega. En el público, lo que haga tu personaje puede contarse en otras partidas, y no se te pregunta antes. En el privado, se queda en la vuestra.',
          'Una vez dentro, no puedes cambiar de personaje. El máster sí puede cambiártelo por otro de los tuyos.',
        ],
      },
      {
        title: 'Un personaje en varias partidas',
        text: ['Puedes llevar el mismo a varias. Conserva en todas su nivel, su experiencia, su oro y sus objetos. Lo único que no puede es estar en dos combates a la vez.'],
      },
      {
        title: 'Salir y volver',
        text: [
          '«← Lobby» te saca de la sala sin abandonar la partida. Para volver, entra desde «Tus partidas».',
          '«Abandonar» sí te quita de la campaña. Tu personaje sigue siendo tuyo, pero tendrías que unirte otra vez.',
        ],
      },
      {
        title: 'Si se te va la conexión',
        keywords: 'internet desconectarse',
        text: [
          'Tienes un minuto para volver sin perder nada. Después, tu turno pasa solo si hay otro jugador esperando, y no recibes la experiencia de los combates ni las recompensas de las misiones que terminen mientras faltas.',
          'Si te cortas varias veces seguidas, ese minuto es la suma de todos los cortes; vuelve a estar entero cuando aguantas un minuto conectado. Y si al ganar un combate no queda ningún jugador conectado, la experiencia es para todos los que luchabais: la tendrás al volver.',
          'Al volver recuperas tu sitio, y te contamos qué ha cambiado en tu personaje.',
        ],
      },
    ],
  },
  {
    id: 'ficha',
    title: 'Tu ficha',
    audience: 'Si juegas',
    sections: [
      {
        title: 'Lo que ves arriba',
        list: [
          'Vida: a 0, caes.',
          'Recurso: maná, furia, energía o como se llame en tu clase. Se gasta con las habilidades.',
          'Experiencia: no se pierde al subir de nivel; se va acumulando.',
          'Debajo de tu nombre, las marcas que te ponga el máster: lo que la historia te ha hecho.',
          'Los avisos: quién falta, la narración del máster, las tiradas que te pide y los regalos.',
        ],
      },
      {
        title: 'Las pestañas',
        list: [
          'Personaje: tus atributos y cómo están tus compañeros.',
          'Inventario: lo que llevas puesto y tu mochila.',
          'Habilidades: tu árbol y, en combate, tus ataques.',
          'Nivel: repartir puntos de atributo.',
          'Notas: tu cuaderno de esta partida, que solo lees tú, y el del grupo, que leéis todos.',
          'Misiones y chat. En un monitor, el chat está siempre a la derecha; con «Pasar a pestaña» lo quitas de ahí.',
          'Un número junto a «nivel» o «habilidades» son los puntos que te quedan por gastar.',
          'Mapa: solo en combate. En el ordenador lleva al lado los botones de atacar y terminar el turno, así que juegas el turno entero sin salir de ahí.',
          'Mundo: dónde estáis, qué hay en esa ciudad, vuestras hazañas y las noticias que os han contado. Sale cuando hay algo de eso.',
          'Fabricar: cuando no hay combate. Tienda: solo si el máster ha abierto una.',
          'En el móvil están abajo, en una fila que se desliza hacia los lados.',
        ],
      },
      {
        title: 'Recuperar vida y recurso',
        keywords: 'curar descansar maná',
        list: [
          'Con pociones, tuyas o de un compañero que esté a tu lado, y habilidades de curación. En «habilidades», «Curar ahora» sirve también fuera de combate. Los NPC que luchan con vosotros se curan igual.',
          'Al subir de nivel ganas la vida y el recurso nuevos, pero no te cura lo que te falte.',
          'Con un descanso, que lo da el máster. El corto devuelve la mitad y no levanta a los caídos. El largo lo devuelve todo y los levanta.',
        ],
      },
    ],
  },
  {
    id: 'combate',
    title: 'Combate',
    audience: 'Para todos',
    sections: [
      {
        title: 'De quién es el turno',
        keywords: 'orden de turnos iniciativa quién va primero',
        text: [
          'Al empezar, cada uno tira un dado de 20 y le suma su Velocidad. Ese es el orden durante todo el combate.',
          'Encima del mapa sale quién va después: el primero, en dorado, es quien juega ahora. La raya separa esta ronda de la siguiente.',
          'Cuando te toca, suena un aviso, sale «¡Tu turno!» y cambia el título de la pestaña del navegador. Los navegadores no dejan que suene hasta que tocas la página una vez.',
        ],
      },
      {
        title: 'Qué puedes hacer en tu turno',
        list: [
          'Una acción principal: ataque básico, una habilidad, defenderte, proteger a alguien o intentar un objetivo.',
          'Una acción secundaria: usar un objeto o cambiar de equipo, en «inventario».',
          'Moverte la mitad de tu Velocidad en casillas, en una o en varias veces, antes o después de atacar.',
        ],
        text: ['El turno no se acaba solo: pulsa «Terminar turno».'],
      },
      {
        title: 'El mapa',
        text: [
          'Cada uno sale con su retrato o su dibujo. Los enemigos van en rojo y con ▲; los NPC y las criaturas de vuestro bando, con ◆; los personajes, sin símbolo. Los caídos están en gris y con ✕: sobre quien aún tira para levantarse se pasa, pero no se para; a los demás se les pasa y se para por encima. El borde dorado marca de quién es el turno.',
          'Las distancias se cuentan en horizontal y en vertical, así que en diagonal son 2 casillas. Se rodea a quien está en pie: no se le atraviesa.',
          'Para moverte, toca una casilla iluminada. Para elegir a quién atacas o curas, tócalo en el mapa o búscalo en el desplegable de los ataques. Al atacar a alguien que está lejos te acercas solo; si no te llega el movimiento, te avisa y no gastas nada. Las armas a distancia, como los arcos, disparan sin acercarse.',
          'Con 10 de Velocidad son 5 casillas, y las clases que pelean de cerca tienen una más. Tu ficha dice cuántas son las tuyas. Si no llegas a nadie, acércate en el mapa y aprovecha la acción para defenderte o proteger a alguien.',
          'Los enemigos tampoco cruzan el mapa de una vez: poneos delante de quien aguanta menos y tardarán más en alcanzarlo.',
        ],
      },
      {
        title: 'Muros, agua y lava',
        text: [
          'El mapa no siempre mide lo mismo: una casa es pequeña y un campo abierto, grande. El máster puede ponerle terreno. Debajo sale lo que hace cada casilla, y en «Terreno», entre los catálogos de esta guía, está todo.',
          'Un muro o una roca cortan el paso y también los disparos: si hay uno en medio, al atacar te acercas hasta tener tiro. En el agua se avanza despacio y se ataca peor. La lava quita vida al pisarla y si empiezas tu turno en ella.',
          'Al atacar nunca te llevamos por la lava. Si tocas una casilla a la que solo llegas pisándola, te lo preguntamos antes. Los enemigos también la rodean, menos los que viven en ella o vuelan.',
          'El mapa no cambia durante la pelea, salvo que ocurra algo en la historia. Si pasa, te sale un aviso con lo que ha cambiado.',
        ],
      },
      {
        title: 'Ataques de oportunidad',
        keywords: 'huir escapar retirarse',
        text: ['Si te alejas de un enemigo que tienes al lado, te ataca gratis. Antes de moverte te lo preguntamos. A los enemigos les pasa lo mismo al alejarse de ti.'],
      },
      {
        title: 'Cómo se decide si aciertas',
        keywords: 'fallar golpear puntería armadura',
        text: [
          'Se tira un dado de 20 y se le suma tu modificador y los bonos de tu clase o de la habilidad. Si iguala o supera la Armadura del objetivo, aciertas. Los hechizos van contra su defensa mágica.',
          'La Armadura solo sirve para que fallen: no reduce el daño del golpe que acierta.',
          `Las armaduras de placas, el Gran Yelmo y el Escudo Torre son pesados. Cualquiera puede ponérselos, pero si tu clase no está hecha a ellos, ${BURDEN_TEXT}, lleves una pieza o varias. La tienda y el inventario te avisan.`,
          'Un golpe crítico hace un 50 % más de daño. Lo es siempre que sale un 20 en el dado y, si no, con una probabilidad que sube con la Destreza.',
          'En el registro del combate, toca una línea para ver su tirada con todas las cuentas.',
        ],
      },
      {
        title: 'Seguir lo que pasa',
        text: [
          'Los turnos de los enemigos salen de uno en uno, encima del mapa o a su lado. En «Ritmo» eliges si van tranquilos, normales, rápidos o todos de golpe: es solo para ti y no hace esperar a los demás. «Saltar» enseña ya los que quedan.',
          'Cuando te toca, «Desde tu último turno» dice quién ha ido a por ti, cuánta vida has perdido y quién ha caído.',
          'El registro lo guarda todo por rondas, con lo último abajo. «Solo lo mío» deja lo que has hecho tú y lo que te han hecho.',
        ],
      },
      {
        title: 'Objetivos',
        text: ['A veces no basta con pelear: hay que golpear una campana o cerrar un portal. Los objetivos salen con ⚑ en el mapa y en «habilidades». Intentarlo gasta tu acción principal; algunos piden una tirada o estar junto a una casilla.'],
      },
      {
        title: 'Aguante',
        text: ['Si desde tu último turno ya has perdido la mitad de tu vida, lo que te quiten de más cuenta la mitad. Así es difícil caer de golpe sin haber podido hacer nada. En los combates entre jugadores no se aplica.'],
      },
      {
        title: 'Defenderse y proteger',
        text: [
          'Defenderte reduce a la mitad el daño que recibes. Proteger a un aliado te coloca a su lado y hace que recibas tú los golpes que le dirijan, salvo los de área.',
          'Los dos gastan la acción principal y duran hasta tu próximo turno.',
        ],
      },
      {
        title: 'Estados',
        text: ['Veneno, quemaduras, aturdimiento, escudos... Duran un número de turnos de quien los lleva. Si te ponen otra vez el mismo, se renueva en vez de acumularse. Al acabar el combate se quitan todos. En «Estados», entre los catálogos de esta guía, está lo que hace cada uno.'],
      },
      {
        title: 'Si caes a 0',
        keywords: 'morir muerte muerto reanimar resucitar',
        text: [
          'En cada turno tuyo se hace sola una tirada de salvación, con un dado de 20. Con 10 o más es un éxito; con menos, un fallo. Un 1 cuenta como dos fallos, y un 20 te levanta en el acto.',
          'Con tres éxitos te levantas con un 10 % de tu vida y actúas a partir del turno siguiente. Con tres fallos dejas de tirar, y un compañero tiene que reanimarte con una habilidad o un objeto. Mientras tanto puedes animar a uno de los tuyos una vez por ronda, aunque no sea tu turno: acertará mejor en su próximo turno.',
          'El personaje nunca se borra. Si caéis todos, habéis perdido el combate, pero la historia sigue: el máster cuenta qué os pasa y con cuánta vida volvéis en sí. Puede costaros días u oro, que quizá podáis recuperar.',
        ],
      },
      {
        title: 'Habilidades de área',
        text: [
          'Golpean al objetivo que eliges y a los enemigos que tenga cerca. «Área 1» llega a los que están pegados a él, sin contar las diagonales; «área 2», a los que están a dos casillas, diagonales incluidas. «A todos» alcanza a todos los enemigos.',
          'El botón dice a quién más dará, y al pulsarlo ves en el mapa las casillas que alcanza, con «Usar» y «Cancelar». Se tira aparte contra cada uno. Un muro protege a quien está detrás, salvo de las que golpean «a todos».',
        ],
      },
      {
        title: 'Atacar a un aliado',
        text: ['Se puede: elígelo en el desplegable de objetivos y confirma. Las habilidades de área solo alcanzan a los enemigos.'],
      },
      {
        title: 'Cómo termina',
        keywords: 'huir rendirse retirada ganar perder',
        text: [
          'Ganáis cuando caen, se rinden o huyen todos los enemigos. La experiencia se reparte entre los que están conectados, también los caídos (o entre todos, si no queda nadie conectado), y el máster reparte el botín.',
          'Si llegas con el combate empezado, el máster puede meterte.',
        ],
      },
      {
        title: 'Retirarse',
        keywords: 'huir escapar salir abandonar',
        text: [
          'En tu turno, con la acción principal sin gastar y sin ningún enemigo al lado, puedes pulsar «Retirarte del combate». Sales con la vida que tienes y no ganas la experiencia de ese combate. Si tienes un enemigo pegado, aléjate antes: le darás un ataque de oportunidad.',
          'Si os retiráis todos, el combate acaba sin vencedor. Si quien queda en pie se va y deja a otros en el suelo, es una derrota. En los combates entre jugadores no se puede.',
        ],
      },
      {
        title: 'Cuenta atrás',
        text: ['A veces va a ocurrir algo: «El hielo se rompe en 3 rondas». Lo pone el máster, sale con ⏳ junto a los turnos y baja sola al empezar cada ronda.'],
      },
    ],
  },
  {
    id: 'niveles',
    title: 'Niveles y habilidades',
    audience: 'Si juegas',
    sections: [
      {
        title: 'Subir de nivel',
        keywords: 'experiencia xp',
        text: ['El nivel máximo es el 20. Subir no te cura. Cada nivel te da más vida, más recurso y 2 puntos de atributo, y cada dos niveles, un punto de habilidad.'],
      },
      {
        title: 'El árbol de habilidades',
        text: [
          'Tiene cuatro tramos, en los niveles 5, 10, 15 y 20, con tres opciones cada uno. Un punto sirve para aprender una habilidad o para subir un rango a una que ya tienes. Muchas llegan al rango X; las únicas se aprenden y no mejoran.',
          'La habilidad con la que empiezas se puede mejorar desde el nivel 2. Tendrás 10 puntos en total, así que no da para todo: elige.',
        ],
      },
      {
        title: 'Cambiar de idea',
        keywords: 'reiniciar puntos resetear',
        text: ['En la pestaña «nivel», «Reiniciar mis puntos» te devuelve todos los gastados. Tienes que estar fuera de combate, con la vida y el recurso al máximo.'],
      },
      {
        title: 'Bajar de nivel',
        text: ['Pasa si el máster te quita experiencia. Pierdes solo lo que elegiste con los puntos de esos niveles, y al volver a subir los repartes de nuevo.'],
      },
    ],
  },
  {
    id: 'objetos',
    title: 'Objetos, tienda y fabricación',
    audience: 'Si juegas',
    sections: [
      {
        title: 'Equiparte',
        keywords: 'armadura ponerse',
        text: ['Hay nueve huecos: cabeza, torso, dos accesorios, dos anillos, cuello y las dos manos. Con un arma a dos manos no puedes llevar nada en la otra.'],
      },
      {
        title: 'Usar, dar y tirar',
        text: [
          'Fuera de combate usas los objetos cuando quieras. En combate gastan tu acción secundaria, y algunos, como las bombas, solo sirven ahí. Si ahora no harían nada, «Usar» sale apagado y debajo pone por qué.',
          'Las pociones, el antídoto y las vendas también valen para un compañero en pie: elígelo antes de pulsar «Usar». En combate tienes que estar a su lado.',
          'Puedes dar objetos y oro a tus compañeros cuando no hay combate. Lo que tiras no se recupera.',
        ],
      },
      {
        title: 'Tienda',
        text: ['Aparece cuando el máster la abre. Con el grupo en el mapa del mundo, cada ciudad vende cosas distintas: lo básico no falta nunca, y lo típico de la región, marcado «de aquí», sale más barato. Si no encuentras algo, prueba en otra ciudad. Los materiales dicen para qué recetas sirven, y cada objeto, qué ganas o pierdes frente a lo que llevas puesto. También avisa si un arma se usa con un atributo que no es el fuerte de tu clase. Lo normal es que un objeto se venda por la mitad de lo que cuesta. Para vender o dar algo que llevas puesto, quítatelo antes.'],
      },
      {
        title: 'Fabricar',
        text: ['En «fabricar» están todas las recetas, con lo que necesitas y lo que tienes. A la vista salen las que ya puedes hacer; las demás están plegadas, y puedes buscar por objeto o por material. Algunas piden también oro.'],
      },
      {
        title: 'Botín',
        text: ['Al ganar un combate, el registro dice qué habéis encontrado. Lo reparte el máster y te llega un aviso con lo tuyo.'],
      },
    ],
  },
  {
    id: 'historia',
    title: 'Historia, tiradas y chat',
    audience: 'Para todos',
    sections: [
      {
        title: 'La narración',
        text: ['Lo que cuenta el máster sale en grande encima de las pestañas de los jugadores. Si plantea una decisión, toca la opción que prefieras: se ve qué ha votado cada uno y puedes cambiarla. El resultado lo marca el máster, que también puede añadir lo que se os ocurra o retirarla. Debajo puedes desplegar lo anterior y leer la historia desde el principio, también cuando la campaña ha terminado.']
      },
      {
        title: 'Buscar en la historia y guardarla',
        text: ['«Buscar o guardar la historia», debajo de la narración, la abre entera. Escribe un nombre o una frase para encontrar cuándo salió, marca «Incluir también el chat» si no sabes dónde se dijo, y con «Guardar en un archivo» te la llevas en un texto. Solo sale lo que te llegó a ti.'],
      },
      {
        title: 'Tus notas',
        text: ['Cada uno tiene un cuaderno en cada partida: los jugadores, en la pestaña «notas»; el máster, en «Historia». Se guarda solo y nadie más lo lee. Si escribes desde dos dispositivos a la vez, se juntan los dos textos.'],
      },
      {
        title: 'El cuaderno del grupo',
        text: ['En el mismo sitio, al lado de tus notas. Cada apunte va firmado y lo leéis todos, también el máster y quien esté en otra escena. Lo cambia quien lo escribió, y lo puede borrar además el máster.'],
      },
      {
        title: 'La voz del máster',
        text: [
          'Con el botón «Voz», arriba, se lee en voz alta lo que cuenta el máster y lo que dice por sus personajes, cada uno con su voz. Lo que te escribe en privado no se lee. Lo que hablan los jugadores y las tiradas tampoco. Cada uno la enciende en su dispositivo. Mientras lee puedes pausar, saltar al mensaje siguiente o callarla, y «Escuchar lo último» lo repite.',
          'Usa la voz que trae tu dispositivo, y puedes elegir cuál, la velocidad y el volumen. En ordenador, las de Microsoft Edge suelen sonar más naturales que las de Chrome.',
          'Si te suena robótica, toca «¿Quieres una mejora en la voz?» y descarga otra una sola vez, sin instalar nada. Es grande, mejor con wifi, y en un móvil o un ordenador con poca potencia puede ir a tirones: entonces usa la del dispositivo.',
        ],
      },
      {
        title: 'Tiradas contra una dificultad',
        text: [
          'El máster pide una tirada, por ejemplo de Sigilo para no hacer ruido, y a los jugadores que elige les sale arriba el botón «Tirar», estén donde estén en la página. Es un dado de 20 más el modificador de su atributo, contando el equipo, y se supera si iguala o pasa la dificultad.',
          'Hay veinte pericias, como Acrobacias, Historia o Persuasión, y cada una usa un atributo. Tu trasfondo y tus rasgos te dan ventaja en unas y desventaja en otras: las ves en tu ficha, en «Pericias». El máster también puede darte una, por una buena idea o por ir a oscuras.',
          'Con ventaja tiras dos dados y cuenta el mejor; con desventaja, el peor. Tener varias no suma más, y si tienes de las dos clases se anulan y tiras normal.',
          'A nivel 5, 10 y 15 ganas ventaja en una pericia más, la que tú elijas en «Nivel». No se puede cambiar después. Si en esa tenías desventaja, se anulan y tiras normal.',
          'A veces tiras contra alguien: tu Sigilo contra la Percepción de un guardia, por ejemplo. Él también saca su dado y lo suma, y gana quien llegue más alto. Si empatáis, ganas tú. Lo que ha sacado no se ve hasta que habéis tirado todos.',
          'Con el grupo separado, solo la ven los de tu escena. El máster también puede pedirla en secreto: entonces solo la veis quienes tiráis y él.',
          'Si la dificultad es secreta, solo ves si lo has conseguido.',
        ],
      },
      {
        title: 'Si el grupo se separa',
        text: ['El máster puede llevar dos escenas a la vez. Mientras dura, el canal del grupo y parte de la narración llegan solo a quienes están contigo. Si los otros luchan, tú puedes comprar, fabricar o curarte, pero solo puedes dar cosas o curar a quien esté contigo. Si hay una tienda, está en una de las dos escenas o en las dos, según diga el máster. Al reuniros, cada uno conserva lo que vivió.'],
      },
      {
        title: 'Chat y dados',
        keywords: 'susurrar privado',
        list: [
          'Grupo, Global y Combate los leen todos los de la partida.',
          '«Privado al máster» solo lo leéis tú y el máster, que puede contestarte también en privado.',
          'Escribe /d20 para tirar un dado, o /3d8+2 para tirar tres y sumar 2. Valen d4, d6, d8, d10, d12, d20 y d100, hasta 20 a la vez.',
          'Tus tiradas salen con el nombre de tu personaje.',
          'Con el desplegable «Tiradas» eliges cuáles se mezclan con los mensajes.',
          '«Ver mensajes anteriores», arriba del todo, recupera los más antiguos.',
          'Abajo sale «El máster está escribiendo» mientras prepara un mensaje o una narración para ti, estés en la pestaña que estés.',
        ],
      },
      {
        title: 'Misiones',
        text: ['Las crea el máster y las ves en su pestaña. Pueden dar experiencia, oro y objetos: cada uno recibe la recompensa entera, si está conectado cuando se completa o se ha ido hace menos de un minuto.'],
      },
    ],
  },
  {
    id: 'dirigir',
    title: 'Dirigir una campaña',
    audience: 'Si diriges',
    sections: [
      {
        title: 'Crearla',
        text: [
          'En «Mis Campañas» le pones nombre, descripción, imagen y máximo de jugadores. Eliges si sale en la lista de «Unirse» hasta que empieza o si solo se entra con el código. La contraseña es opcional.',
          'También eliges el mundo, y no se puede cambiar cuando la crónica ya tiene algo. Si el mundo público se ha dividido, ves sus ramas y eliges en cuál jugáis. En cada una, «Su historia y quién gobierna» cuenta qué se decidió, por dónde va y quién manda en cada territorio. Las campañas creadas antes de que existiera la crónica son privadas.',
          '«Cerrar» impide que entre más gente sin echar a nadie. «Eliminar» la borra para siempre.',
        ],
      },
      {
        title: 'El mapa del mundo',
        list: [
          'En «Mundo», busca una ciudad por su nombre o toca un punto del mapa, y pulsa «Colocar aquí». Los jugadores verán dónde están en su pestaña «mundo».',
          'Se arrastra y se amplía con el ratón o con dos dedos. De lejos se ven los reinos; más cerca, las ciudades y los caminos, y de cerca, los pueblos, las aldeas, las posadas, las torres y las ruinas.',
          'Debajo sale cómo es el lugar en el que están y, en las ciudades y los pueblos, «Qué hay aquí»: posadas, templos, tiendas y otros sitios. Con «Contar a los jugadores» lo leen en la narración, y con «Abrir su tienda» pueden comprar en él. Los jugadores ven la misma lista en su pestaña «mundo», menos los mercados negros.',
          'Para poner un lugar vuestro, toca un punto en tierra y pulsa «Poner un lugar aquí»: nombre, qué es y qué tiene de particular. Sale en verde azulado, y lo cambias o lo quitas tocándolo.',
          'En el mundo público eliges si ese lugar es «Solo en esta partida» o si quieres «Compartirlo con todos»: entonces sale en el mapa de las demás partidas de vuestra rama, sin decir de quién es. Si la rama se divide, el lugar queda en las dos.',
          'Para viajar, elige el destino: ves la ruta y cuántos días tardan a caballo o a pie, con los barcos que haga falta coger. Con la barra los dejas a medio camino. El viaje sale en la narración, hace pasar esos días y cierra la tienda que estuviera abierta.',
          'Con «Duermen por el camino», si viajan un día o más llegan con toda la vida y los caídos se levantan. Quítalo si quieres que lleguen cansados.',
          'Con «Con encuentros por el camino», puede salirles algo al paso: entonces se paran ahí y te sale una escena corta, que solo ves tú hasta que la cuentas. Unas llevan una tirada, y otras, un combate con los enemigos que pegan con lo que pasa, en su propio mapa si toca: en el mar salen criaturas marinas y se lucha en la cubierta del barco. Paran tres veces como mucho en cada viaje. Viene marcado, y si lo quitas se queda quitado para la próxima.',
          'Un viaje a medias se queda encima del mapa: «Seguir el viaje» lo continúa, y «Dejar el viaje aquí» lo da por acabado.',
          '«Colocar ahí sin viajar» los pone en el sitio sin contarlo.',
          'Debajo eliges si están en la superficie, bajo tierra o en un piso alto. Cambia el mapa de sus peleas.',
          'Las espadas ⚔ marcan dónde han luchado. Toca una para volver justo a ese punto.',
          'En mitad de un combate no se puede mover al grupo.',
        ],
      },
      {
        title: 'El calendario',
        list: [
          'Cada partida empieza el día 1 de primavera de 1150. El año tiene cuatro estaciones de 90 días.',
          'Los días pasan al viajar y con los descansos largos. En «Grupo» eliges cuántos dura el descanso, por si se quedan una temporada en un sitio.',
          'La fecha sale en «Mundo», para ti y para los jugadores, y en cada hazaña vuestra.',
        ],
      },
      {
        title: 'La crónica: mundo público o privado',
        list: [
          'Está en «Mundo», debajo del mapa. Cuando el grupo haga algo que cambie el mundo, pulsa «Apuntar una hazaña»: a quién o a qué le ha pasado, qué, cómo se contará y quién estuvo. Nada cuenta hasta que pulsas «Dar por hecho».',
          'Al completar la misión de una aventura preparada, te propone la hazaña ya escrita.',
          'En el mundo público, las demás partidas la irán sabiendo. Cerca de donde pasó llega pronto y con nombres; lejos tarda más días de vuestra partida, así que viajar o descansar la acerca, y llega como un rumor que describe a los personajes sin nombrarlos.',
          'Las noticias de otros grupos te llegan solo a ti. «Contar a los jugadores» las lee en la narración y las guarda en su pestaña «mundo». Si quien las protagonizó juega en tu mesa, te avisa.',
          'Nada de lo que hacen otros cambia tu partida por sí solo: si el rey ha muerto en otra mesa, tú decides cuándo y cómo se nota.',
          'Si alguien sube al poder, di qué territorio gobierna. Desde entonces es quien manda allí para todos los que juegan en vuestra rama.',
          'Quien ha muerto, o una ciudad en ruinas, ya no admite otra hazaña en ese mundo, salvo que vuelva.',
          '«Retirar» quita una hazaña apuntada por error. Lo que otra partida ya haya contado, allí se queda.',
          'En el mundo privado la crónica funciona igual, pero solo con lo vuestro.',
        ],
      },
      {
        title: 'Las ramas del mundo público',
        list: [
          'Lo que hacen otras partidas mientras no jugáis es el pasado de vuestro mundo. Al volver, «Mientras no jugabais» te lo resume.',
          'Se deja de jugar al poner la campaña en pausa o cuando el máster lleva media hora sin estar conectado.',
          'Si dos partidas juegan a la vez y hacen algo que choca, como matar a un rey y salvarlo, el mundo se divide. Antes de apuntarlo te avisa y tú decides. Si puede haber pasado después, también puedes contarlo así, sin dividir nada.',
          'En vuestra rama no ha pasado lo que choca ni lo que esa partida hizo después, porque puede venir de ahí.',
          'Si una noticia dice que ha pasado mientras jugabais, contarla la hace parte de vuestra historia. Si vuestro grupo aún puede cambiarlo, el máster hace bien en esperar.',
          'Si no choca, no pasa nada: cada uno en su punta del mapa sigue en el mismo mundo. Tampoco si las dos hacen lo mismo; correrán dos versiones de quién fue.',
          'En cada rama solo se sabe y se oye lo que ha pasado en ella, y cada una puede tener su propio rey. Los jugadores no ven un gobernante nuevo hasta que les cuentas la noticia.',
          'Las ramas en las que no juega nadie salen plegadas, debajo de la que vienen.',
          'Si algo de «Mientras no jugabais» rompe vuestra historia, pulsa «En nuestra historia no ha pasado» y seguís en una rama aparte. Ya no vale si se lo has contado a los jugadores.',
          'Dos ramas se unen solas cuando dejan de chocar, por ejemplo si el rey acaba muriendo también en la otra. Entonces cada una recibe lo que pasó en la otra.',
          'Las ves en «Ramas del mundo», debajo de la crónica. Ahí también puedes leer la historia de las otras.',
        ],
      },
      {
        title: 'Tu panel',
        list: [
          'Historia: la aventura preparada, contar lo que pasa y plantear decisiones, pedir una tirada, las misiones y tus notas.',
          'Mundo: dónde está el grupo, adónde viaja y la crónica.',
          'Combate: preparar un encuentro y dirigirlo, con el mapa. Se abre sola al empezar.',
          'Grupo: el descanso, lo que das a todos a la vez, separar al grupo, los NPC y la tienda.',
          'A la derecha, siempre a la vista: los jugadores, el chat y los dados. Pulsa un nombre para abrir su ficha.',
          'En el móvil, los jugadores están en «Grupo», y el chat y los dados tienen su propia pestaña, que avisa de los mensajes sin leer.',
          'Los dados: uno o varios, con lo que quieras sumar, a la vista de todos, solo para ti o para un jugador.',
        ],
      },
      {
        title: 'Aventuras preparadas',
        text: [
          'Si es tu primera vez, o no has tenido tiempo de inventar nada, elige una en el desplegable de «Aventura preparada», que ya sale con la de vuestro nivel, y pulsa «Dirigir esta». Cada escena trae el texto que lees a los jugadores, una nota solo para ti y los botones de lo que pasa en ella: contar, preguntar qué hacen, pedir una tirada, crear a quien aparece, dar la recompensa, abrir la tienda o preparar el combate.',
          'Ocho de ellas, de nivel 1 a 20, se pueden jugar seguidas: al acabar una, el grupo tiene nivel para la siguiente. Otras cuatro van sueltas: «El velatorio de Casilda», para uno o dos jugadores; «El torneo de la espada prestada», donde pelean entre ellos; «El faro que se fue», en alta mar, de nivel 5 a 8, y «La carta más lenta», dentro de un volcán, de nivel 15 a 18.',
          'Las once tienen continuación, con los mismos mapas y combates y otra historia. Si en vuestro mundo la primera ya ocurrió, porque la vivisteis vosotros o porque otro grupo la apuntó en la crónica, sale elegida «Lo que vino después». Puedes cambiar de una a otra con los dos botones de debajo del desplegable.',
          'Los enemigos se eligen según cuántos sois y vuestro nivel, así que la misma aventura vale para tres que para siete. «Preparar el combate» lo deja todo marcado, con el mapa de esa escena ya puesto, y tú pulsas «Iniciar combate» cuando quieras.',
          'Si sois uno o dos, las escenas de combate te ofrecen añadir compañeros hasta ser tres. Luchan solos, crecen con el grupo y salen ya marcados al preparar el combate. Quedan en «NPC», y ahí los puedes quitar.',
          'Cada una pasa en un lugar del mapa del mundo. Si el grupo no está allí, un botón lo lleva.',
          'En una tirada sale marcado quien mejor la hace, contando su ventaja, o todos si les toca a todos, y puedes cambiarlo. Cuando han tirado todos, «Contar lo que ocurre» les lee el resultado. Si es una trampa, otro botón quita la vida a quienes fallan. Si el grupo pierde un combate, elige qué les pasa y prepáralo otra vez cuando estén listos, con menos dificultad si quieres.',
          'Cuando preguntas qué hacen, sus votos salen en la misma escena y ahí pulsas lo que ocurre. Lo que deciden y lo que consiguen en las tiradas cambia las escenas siguientes: te lo dice una nota y el combate se prepara ya con ello. En la última puedes completar la misión y contar un resumen con lo que decidieron, lo que intentaron y los combates que ganaron.',
          'Nada es obligatorio: sáltate escenas, repítelas o inventa por el medio. Por dónde vas se guarda en la campaña, así que puedes seguir desde otro dispositivo. Al dejarla te pregunta si quitas también a sus personajes.',
        ],
      },
      {
        title: 'Una sesión, paso a paso',
        list: [
          'Cuenta dónde están y qué ven, con «Nuevo evento narrativo». Debajo queda todo lo narrado; marca «Ver solo lo que has narrado» para quitar de la vista los descansos, premios y viajes que apunta el juego.',
          'Cuando intenten algo que pueda salir mal, pide una tirada de la pericia que toque. Junto a cada jugador ves si va con ventaja o desventaja, y en el desplegable puedes darle tú una. Con «Que solo la vean quienes tiran», los demás no se enteran.',
          'Si hay alguien enfrente, como un guardia que vigila, elige «Contra alguien que también tira»: un NPC, un enemigo o el nombre que escribas, con qué pericia se opone y cuánto suma. Su dado lo tira el juego.',
          'Si se les ocurre algo que no estaba en la decisión, añádelo en ella con «Añadir opción». Si ya no viene a cuento, «Cancelar decisión».',
          'Si llega la pelea, prepara un encuentro.',
          'Al ganar, reparte el botín y, si quieres, descansad a la vez. En «Grupo» puedes dar experiencia y oro a todo el grupo cuando se lo gane de otra forma.',
          'Si pierden, elige cómo sigue la historia en el aviso que sale arriba del todo.',
          'Dales un descanso, abre una tienda si llegan a un pueblo y completa la misión.',
        ],
      },
      {
        title: 'Hablar como un personaje',
        text: ['En el chat, el desplegable «Hablas tú» te deja escribir como uno de tus NPC, como un enemigo o con el nombre que quieras. Quien tenga la voz encendida lo oye con la de ese personaje: la eliges al crear o editar el NPC, en «Voz», y ahí puedes escucharla. Lo demás que narras y escribes lo lee el narrador.'],
      },
      {
        title: 'Separar al grupo',
        text: ['En «Grupo», «Separar al grupo» manda a algunos a otro sitio. Desde entonces, al narrar o escribir al grupo eliges a qué escena. Una tienda queda en la escena principal; en «Tienda» la pasas a la otra o a las dos. Solo puede haber un combate a la vez, y quien lucha no puede irse hasta que acabe. «Reunir al grupo» los junta de nuevo.'],
      },
      {
        title: 'Pausar y terminar',
        text: ['En pausa no se puede empezar un combate. Terminada, la campaña solo se consulta: se puede hablar y tirar dados, pero para cambiar algo hay que reabrirla. No se pierde nada.'],
      },
      {
        title: 'Problemas con un jugador',
        keywords: 'echar expulsar molestar',
        text: [
          'Desde su ficha puedes expulsarlo; no podrá volver hasta que lo readmitas. En combate no se puede expulsar a quien está luchando.',
          'También puedes cambiarle el personaje por otro de los suyos. El nuevo se queda con sus misiones y tiradas pendientes.',
        ],
      },
    ],
  },
  {
    id: 'encuentros',
    title: 'Preparar y dirigir combates',
    audience: 'Si diriges',
    sections: [
      {
        title: 'Montar un encuentro',
        list: [
          'Pulsa «Nuevo encuentro» y marca qué jugadores luchan, o «Marcar a todos». Quien esté a 0 de vida no puede entrar.',
          'Pon enemigos: del catálogo, de un encuentro guardado o de una propuesta a la medida del grupo. De entrada propone a «Los de por aquí»: en un palacio, guardias; en un pantano, lo que viva en él.',
          'Solo entran los marcados. Los que añades desde esa ventana quedan ya marcados; desmarca a los que guardes para luego.',
          'Si quieres, abre «Mapa y posiciones»: genera uno según dónde esté el grupo, elige uno hecho o píntalo tú, y coloca a quien quieras. Lo que no toques se reparte solo.',
          'Si has colocado al grupo en «Mundo», ya sale puesto el mapa de ese lugar. Si volvéis, saldrá el mismo en el que luchasteis. Puedes cambiarlo por otro.',
          'Para generarlo, elige la zona (bosque, selva, hielo, volcán…), que pone el terreno, y el sitio (casa, calle, campo abierto…), que pone el tamaño y las paredes. «Otro mapa» saca uno distinto, y encima puedes pintar lo que quieras. «Suelo» cambia solo el dibujo: hierba, arena, madera…',
          'En las aventuras preparadas, cada combate trae su mapa. Si pruebas otro, vuelves al suyo en el desplegable «Mapa»: es el primero, «el de la escena».',
          'Pulsa «Iniciar combate».',
        ],
      },
      {
        title: 'La dificultad',
        text: ['Con jugadores y enemigos marcados sale una estimación: fácil, equilibrado, difícil o muy peligroso. Cuenta con la vida que les queda en ese momento, no con el maná ni con la ayuda de los NPC. Lo que se propone «a la medida del grupo» también: a un grupo herido le salen menos enemigos. Un jefe solo suele salir más fácil de lo que dice, porque actúa una vez por ronda: ponle compañía.'],
      },
      {
        title: 'Encuentros guardados',
        text: ['Marca un grupo de enemigos, ponle nombre y guárdalo. Podrás colocarlo en cualquiera de tus campañas, con los nombres que les pusieras y toda la vida.'],
      },
      {
        title: 'Durante el combate',
        keywords: 'huir refuerzos',
        list: [
          'Los enemigos juegan solos. Cada uno tiene su forma de luchar.',
          'Puedes dañar, curar y poner o quitar estados a cualquiera.',
          'Debajo del mapa, «Cambiar de sitio a» pone a cualquiera en la casilla que toques, sea de quien sea el turno: un empujón, una caída, una puerta. No gasta movimiento ni provoca ataques, pero la lava quema igual.',
          'El mapa se prepara antes de empezar. Para algo de la historia, como que se hunda un puente o suba la lava, está «Suceso que cambia el terreno», debajo del mapa: escribes qué ocurre, pintas el cambio y pulsas «Que ocurra». A los jugadores les sale un aviso con las casillas que cambian.',
          '«Se rinde» y «Huye» sacan a un enemigo del combate. Cuenta como vencido y da su experiencia; si huye, se lleva su botín. Sigue vivo en la campaña y no se puede deshacer.',
          '«Se retira» saca del combate a un personaje o a un NPC cuando tú quieras, también a uno que ha caído. Conserva su vida y no gana la experiencia. Después puedes volver a meterlo.',
          '«Poner una cuenta atrás» enseña a todos qué va a ocurrir y en cuántas rondas. Al llegar a cero avisa, y lo que pase lo haces tú: cambiar el terreno, traer refuerzos, quitar vida…',
          '«Añadir un objetivo» pone algo que conseguir: cuántas veces, con qué tirada y junto a qué casilla. Cumplirlo no acaba el combate; si quieres que acabe, haz que los enemigos huyan.',
          'Con «Ocultar a los jugadores la vida exacta de los enemigos», en vez de la cifra leen cómo están: «con heridas leves», «a punto de caer»… Tú la ves siempre. El daño de cada golpe sigue saliendo en el registro.',
          'Si un jugador llega tarde, sale un botón para meterlo.',
          'En «Refuerzos» metes más enemigos, o a un NPC que acude a ayudar, sin cortar el combate. Actúan los últimos de la ronda. Dan experiencia y botín como los demás. En los combates entre jugadores no entra nadie.',
          '«Forzar avance de turno» pasa al siguiente si alguien se ha quedado parado.',
          '«Finalizar combate» lo corta: nadie gana y no hay experiencia.',
        ],
      },
      {
        title: 'NPC',
        text: [
          'Son personajes tuyos. Sin vida, solo están en la historia. Con vida, los marcas en un encuentro y luchan junto al grupo, jugando tú sus turnos o solos. Los descansos del grupo también les curan, hasta su vida máxima.',
          'Puedes elegirles un retrato. Su daño se escribe con dados: 1d8 es una espada normal, y 2d6+3, un golpe fuerte. Para alguien hostil, usa un enemigo del catálogo y cámbiale el nombre.',
        ],
      },
      {
        title: 'Combates entre jugadores',
        text: [
          'En «Nuevo encuentro», elige «Entre jugadores» y marca al menos a dos. Pueden ir todos contra todos o por equipos, hasta cuatro. Gana el último en pie o el último equipo.',
          'Si no es a muerte, al acabar todos recuperan la vida y el recurso con que entraron. Si es a muerte, nadie recupera nada y los caídos se quedan a 0 hasta que los cures. El personaje no se borra nunca.',
          'A primera sangre acaba en cuanto alguien pierde vida: pierde quien la recibe, o su equipo, y ganan los demás. Al acabar, todos recuperan lo que tenían.',
          'También decides si se pueden usar objetos, que no se devuelven, y cuánta experiencia se lleva cada ganador. No hay tiradas para levantarse, y nadie entra una vez empezado.',
        ],
      },
    ],
  },
  {
    id: 'recompensas',
    title: 'Premios, descanso y tiendas',
    audience: 'Si diriges',
    sections: [
      {
        title: 'La ficha de un jugador',
        text: ['Pulsa su nombre en «Jugadores». Ahí cambias su vida, su recurso, su oro, su experiencia y sus objetos, y ves qué eligió en cada nivel. Con «Darle un objeto inventado» le pones nombre y descripción a algo que no está en el catálogo: puede ser solo un recuerdo o funcionar como otro objeto.', 'Con «Marcas» apuntas lo que la historia le ha hecho, como «maldita por la bruja». La ve todo el grupo junto a su nombre y no cambia ninguna regla.'],
      },
      {
        title: 'Botín',
        text: ['Tras una victoria aparece «Botín por repartir» encima de todo, con una propuesta a partes iguales entre los conectados. Los objetos iguales van en una línea: repártelos, dáselos todos a uno o elige uno a uno. Elige también si luego descansáis y pulsa «Repartir». Lo que no asignes a nadie se pierde.'],
      },
      {
        title: 'Si pierden el combate',
        keywords: 'morir derrota',
        text: [
          'Cuando caen todos, arriba del todo eliges qué pasa: huyen, los recoge alguien, caen presos, les roban... Salen primero las que van con los enemigos que los han vencido. Cambia el texto, los días que pasan y el oro que pierden, y pulsa «Contarlo y seguir».',
          'Vuelven en sí quienes han luchado, NPC incluidos, con la parte de la vida que diga cada salida. Si los recoge alguien y el grupo está en el mapa del mundo, despiertan en el pueblo o la ciudad más cercana. Con el grupo separado en dos escenas, no se mueven.',
          'Después te queda una idea para seguir y, a veces, una tirada. El oro perdido se guarda en «Lo que les quitaron»: devuélveselo si lo recuperan.',
          'Si prefieres contarlo tú, pulsa «Lo cuento a mi manera». El aviso también se va al empezar otro combate.',
        ],
      },
      {
        title: 'Descanso',
        text: ['Corto: la mitad de la vida y del recurso, sin levantar a los caídos. Largo: todo, los levanta y pasan los días que elijas. Es para todo el grupo, NPC incluidos, y no se puede en combate.'],
      },
      {
        title: 'Misiones',
        text: ['En «Historia», «Añadir una misión». Abre «Recompensa» para añadir experiencia, oro u objetos, y elige quién la recibe. Se entrega al pulsar «Completar», una sola vez aunque la reabras. Solo llega a quien está conectado o se ha ido hace menos de un minuto; te decimos quién se la ha perdido.'],
      },
      {
        title: 'Tiendas',
        text: ['Con el grupo en el mapa del mundo, en el desplegable salen primero las tiendas de esa ciudad, con su nombre. Lo que venden cambia según el lugar y en cada uno es siempre lo mismo; lo típico de la región no falta y cuesta un 20 % menos. Las demás tiendas siguen ahí por si la historia las pide. Sin el grupo en el mapa, cada una vende todo lo suyo. Elige una, mira qué tiene y ábrela. Solo puede haber una abierta. Se comercia mientras no haya combate y la partida no esté en pausa.'],
      },
    ],
  },
  {
    id: 'problemas',
    title: 'Si algo no va',
    audience: 'Para todos',
    sections: [
      {
        title: 'La web tarda en abrirse',
        text: ['Si nadie la usa durante un rato, el servidor se duerme. La primera visita puede tardar cerca de un minuto en despertarlo; después va normal.'],
      },
      {
        title: 'Sale una rueda girando',
        text: ['El servidor está trabajando en lo que has pedido, o resolviendo los turnos de los enemigos. No recargues ni vuelvas a pulsar: los botones del combate se encienden solos al terminar. Mientras te enseña los turnos también están apagados; «Saltar» los adelanta.'],
      },
      {
        title: 'Pone «sin conexión»',
        text: ['Espera unos segundos: vuelve sola y se pone al día. Si no, recarga la página. No pierdes nada: el combate, el chat y la historia están guardados.'],
      },
      {
        title: 'No me deja atacar',
        list: [
          'Mira si es tu turno y si ya has gastado la acción principal.',
          '«Fuera de alcance»: no te llega el movimiento. Acércate y ataca en el siguiente turno.',
          'Una habilidad apagada pide más recurso del que tienes o un nivel más alto.',
          'El miedo y otros estados te quitan el ataque, pero no el movimiento.',
        ],
      },
      {
        title: 'El combate está parado',
        text: ['Arriba pone de quién es el turno. Si esa persona se ha ido, pasa solo al cabo de un minuto si hay otro jugador esperando, también si entra y sale sin parar. El máster también puede forzarlo.'],
      },
      {
        title: 'No suena cuando me toca',
        text: ['Toca la página una vez al entrar, mira que no ponga «Turno en silencio» y sube el volumen. En algunos móviles no vibra.'],
      },
      {
        title: 'He olvidado la contraseña',
        text: ['En la pantalla de entrada, «He olvidado mi contraseña» te pide el código de recuperación. Sin él no podemos recuperar la cuenta. Si la añadiste a Google, Discord o Twitch, entra con su botón.'],
      },
    ],
  },
];

export const AUDIENCES: GuideChapter['audience'][] = ['Para todos', 'Si juegas', 'Si diriges'];


/** Apartados que contienen todas las palabras, sin mirar tildes ni mayúsculas. Primero los que las llevan en el título */
export function searchGuide(query: string): { chapter: GuideChapter; section: GuideSection }[] {
  const words = plain(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const inTitle = (r: { section: GuideSection }) => words.every((w) => plain(r.section.title).includes(w));
  return GUIDE
    .flatMap((chapter) => chapter.sections.map((section) => ({ chapter, section })))
    .filter(({ chapter, section }) => {
      const all = plain([chapter.title, section.title, section.keywords ?? '', ...(section.text ?? []), ...(section.list ?? [])].join(' '));
      return words.every((w) => all.includes(w));
    })
    .sort((a, b) => Number(inTitle(b)) - Number(inTitle(a)));
}
