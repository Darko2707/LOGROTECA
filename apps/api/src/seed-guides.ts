import type { DbClient } from './db.ts';

export const VERIFIED_DATE = '2026-12-31T00:00:00.000Z';

export interface GuideActivitySeed {
  id: string;
  title: string;
  description: string;
  substeps: Array<{ instruction: string; apiNames: string[] }>;
  seq: number;
  minutes: number;
  spoiler: 'none' | 'mild' | 'major';
  type: 'story' | 'collectible' | 'missable' | 'farm' | 'challenge' | 'dlc';
  difficulty: number;
  extraPlaythrough: number;
  repeatable: number;
  apiNames: string[];
}

export interface GuideDependencySeed {
  activityId: string;
  prerequisiteId: string;
  type: 'hard' | 'recommended';
  rationale: string;
}

export interface GuideWarningSeed {
  id: string;
  activityId: string;
  warningType: 'missable' | 'point_of_no_return' | 'buggy' | 'multi_playthrough';
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  consequence: string;
  confidence: 'high' | 'medium' | 'low';
}

export const FNV_ACTIVITIES: GuideActivitySeed[] = [
  {
    id: 'act-fnv-1',
    title: 'Inicio en Goodsprings, Modo Hardcore y ruta hacia Primm/Novac',
    description: [
      'Mapa: Goodsprings (Casa de Doc Mitchell) -> Primm -> Puesto de avanzada del Mojave -> Nipton -> Novac -> Boulder City.',
      '1. Al salir de la casa de Doc Mitchell en Goodsprings activa el Modo Difícil (Hardcore) y no lo desactives en toda la partida ("Difícil").',
      '2. Completa la misión inicial "Menudo patadón en la cabeza" y sigue la pista de los atacantes hasta Novac y Boulder City ("Se fueron por allí").',
      '3. Recluta a tu primer acompañante (ED-E en Primm o Boone en Novac) ("Viejos amigos"), descubre 50 ubicaciones ("Caminando por el Mojave") y alcanza el nivel 10 ("Recién llegado").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Goodsprings (Casa de Doc Mitchell) -> Primm -> Puesto del Mojave -> Nipton -> Novac -> Boulder City.', apiNames: [] },
      { instruction: 'Al salir de la casa de Doc Mitchell en Goodsprings activa el Modo Difícil (Hardcore) y mantenlo activo hasta los créditos finales ("Difícil").', apiNames: ['A30'] },
      { instruction: 'Completa "Menudo patadón en la cabeza" en Goodsprings y sigue la ruta Primm -> Novac -> Boulder City para completar "Se fueron por allí".', apiNames: ['A31', 'A32'] },
      { instruction: 'Recluta a ED-E en Primm o Boone en Novac ("Viejos amigos"), descubre 50 ubicaciones ("Caminando por el Mojave") y alcanza el nivel 10 ("Recién llegado").', apiNames: ['A01', 'A04', 'A08'] },
    ],
    seq: 1,
    minutes: 150,
    spoiler: 'none',
    type: 'story',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A01', 'A04', 'A08', 'A30', 'A31', 'A32'],
  },
  {
    id: 'act-fnv-2',
    title: 'Llegada al Strip, casinos y guardado maestro antes de puntos de no retorno',
    description: [
      'Mapa: Freeside -> The Strip (Casino The Tops, Gomorrah, Ultra-Luxe, Lucky 38) -> El Fuerte.',
      '1. Entra en The Tops, resuelve el asunto con Benny y completa "¡Ring-a-Ding-Ding!"; al salir recibirás los indultos de la RNC y la Legión. Crea aquí un GUARDADO MAESTRO separado.',
      '2. Con Suerte 7+, juega en The Tops, Gomorrah y Ultra-Luxe (10 rondas de tragaperras, ruleta y blackjack) hasta que te veten en todos los casinos del Strip ("Bandido manco", "La rueda de la fortuna", "Doble o nada", "El mensajero que quebró la banca").',
      '3. Recoge todas las bolas de nieve del Mojave (Goodsprings, Hoover Dam, Test Site, Jacobstown, Nellis, Mormon Fort, Lucky 38) ("Trotamundos") y descubre 125 lugares ("Maestro del Mojave").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Freeside -> The Strip (The Tops, Gomorrah, Ultra-Luxe, Lucky 38) -> El Fuerte.', apiNames: [] },
      { instruction: 'Completa "¡Ring-a-Ding-Ding!" en The Tops y crea tu GUARDADO MAESTRO justo al salir (antes de avanzar en facciones y disparar "Don\'t Tread on the Bear!" o "Beware the Wrath of Caesar!").', apiNames: ['A33'] },
      { instruction: 'Juega 10 rondas de tragaperras ("Bandido manco"), 10 de ruleta ("La rueda de la fortuna"), 10 manos de Blackjack ("Doble o nada") y haz que te veten en los 3 casinos del Strip y Atomic Wrangler ("El mensajero que quebró la banca").', apiNames: ['A25', 'A26', 'A27', 'A29'] },
      { instruction: 'Recoge las 7 bolas de nieve del Mojave ("Trotamundos") y descubre 125 lugares ("Maestro del Mojave").', apiNames: ['A09', 'A10'] },
    ],
    seq: 2,
    minutes: 150,
    spoiler: 'mild',
    type: 'missable',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A09', 'A10', 'A25', 'A26', 'A27', 'A29', 'A33'],
  },
  {
    id: 'act-fnv-3',
    title: 'Acompañantes y misiones secundarias del Mojave',
    description: [
      'Mapa: REPCONN Test Site, Base Aérea de Nellis, Campamento Forlorn Hope, Helios Uno, Freeside y Sede de Sunset Sarsaparilla.',
      '1. Recluta a los 8 acompañantes del Mojave ("Ya estamos todos") y sube a nivel 20-30 ("Advenedizo", "Aquí mando yo").',
      '2. Completa las misiones secundarias clave antes de volver hostiles a las facciones: "Vuela conmigo" (REPCONN), "Lista de talentos" (The Tops), "Devolver al destinatario" (Campamento Forlorn Hope), "G.I. Blues" (Freeside), "El sol de la fortuna" (Helios Uno), "¡Volare!" (Base Aérea Nellis) y "La leyenda de la estrella" (50 chapas estrella para la sede de Sunset Sarsaparilla).',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: REPCONN Test Site, Nellis, Campamento Forlorn Hope, Helios Uno, Freeside y Sunset Sarsaparilla.', apiNames: [] },
      { instruction: 'Recluta a todos los acompañantes (ED-E, Rex, Boone, Veronica, Cass, Arcade, Raul, Lily) ("Ya estamos todos") y sube a niveles 20 y 30 ("Advenedizo", "Aquí mando yo").', apiNames: ['A02', 'A03', 'A05'] },
      { instruction: 'Completa "Vuela conmigo" en REPCONN Test Site y "Lista de talentos" hablando con Tommy Torini en The Tops.', apiNames: ['A42', 'A43'] },
      { instruction: 'Completa "Devolver al destinatario" en Campamento Forlorn Hope (recorriendo las estaciones de radio de la RNC) y "G.I. Blues" con El Rey en Freeside.', apiNames: ['A44', 'A47'] },
      { instruction: 'Completa "El sol de la fortuna" en Helios Uno, "¡Volare!" con los Boomers en Nellis y "La leyenda de la estrella" entregando 50 chapas estrella a Festus.', apiNames: ['A48', 'A49', 'A50'] },
    ],
    seq: 3,
    minutes: 240,
    spoiler: 'mild',
    type: 'story',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A02', 'A03', 'A05', 'A42', 'A43', 'A44', 'A47', 'A48', 'A49', 'A50'],
  },
  {
    id: 'act-fnv-4',
    title: 'Final Independiente (Yes Man) + Modo Difícil (Hardcore)',
    description: [
      'Mapa: The Tops / Lucky 38 -> El Fuerte -> Subestación El Dorado -> Presa Hoover.',
      '1. Desde tu guardado maestro, colabora con Servibot (Yes Man) para completar "Comodín".',
      '2. Lucha en la Segunda Batalla de la Presa Hoover y completa "Sin dioses no hay maestros" con el modo Hardcore activo desde el inicio.',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: The Strip (The Tops / Lucky 38) -> El Fuerte -> Presa Hoover.', apiNames: [] },
      { instruction: 'Completa la cadena de misiones de Servibot ("Comodín").', apiNames: ['A37'] },
      { instruction: 'Completa la batalla final de la Presa Hoover del lado independiente ("Sin dioses no hay maestros") manteniendo Hardcore activo.', apiNames: ['A41'] },
    ],
    seq: 4,
    minutes: 90,
    spoiler: 'major',
    type: 'story',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A37', 'A41'],
  },
  {
    id: 'act-fnv-5',
    title: 'Recargar guardado maestro: Final RNC (¡Por la república!)',
    description: [
      'Mapa: Embajada de la RNC (The Strip) -> Presa Hoover.',
      '1. Carga el guardado maestro, habla con el Embajador Crocker y la Coronela Moore para completar "¡Por la república!".',
      '2. Protege al Presidente Kimball en "Cuando suceda, lo sabrás" y vence a la Legión en la Presa Hoover ("¡Eureka!").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Embajada de la RNC en The Strip -> Presa Hoover.', apiNames: [] },
      { instruction: 'Completa "¡Por la república!" con la Embajada de la RNC y la Coronela Moore, y protege al Presidente Kimball en "Cuando suceda, lo sabrás".', apiNames: ['A35', 'A46'] },
      { instruction: 'Completa la batalla de la Presa Hoover del lado de la RNC ("¡Eureka!").', apiNames: ['A40'] },
    ],
    seq: 5,
    minutes: 110,
    spoiler: 'major',
    type: 'missable',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 1,
    apiNames: ['A35', 'A40', 'A46'],
  },
  {
    id: 'act-fnv-6',
    title: 'Recargar guardado maestro: Final Legión de César (Veni, Vidi, Vici)',
    description: [
      'Mapa: El Fuerte (Cottonwood Cove) -> Presa Hoover.',
      '1. Carga el guardado maestro, viaja a El Fuerte y completa las órdenes de César ("Al César lo que es del César").',
      '2. Sabotea la visita del Presidente Kimball en "El asesino de Arizona" y toma la Presa Hoover para la Legión ("Veni, Vidi, Vici").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Cottonwood Cove -> El Fuerte -> Presa Hoover.', apiNames: [] },
      { instruction: 'Completa "Al César lo que es del César" en El Fuerte y asesina al Presidente Kimball en "El asesino de Arizona".', apiNames: ['A36', 'A45'] },
      { instruction: 'Completa la batalla de la Presa Hoover del lado de la Legión ("Veni, Vidi, Vici").', apiNames: ['A39'] },
    ],
    seq: 6,
    minutes: 110,
    spoiler: 'major',
    type: 'missable',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 1,
    apiNames: ['A36', 'A39', 'A45'],
  },
  {
    id: 'act-fnv-7',
    title: 'Recargar guardado maestro: Final Sr. House (Todo o nada)',
    description: [
      'Mapa: Ático del Lucky 38 -> El Fuerte -> Presa Hoover.',
      '1. Carga el guardado maestro, entrega la Ficha de Platino al Sr. House y completa "La casa siempre gana".',
      '2. Asegura el control de la Presa Hoover para el Sr. House ("Todo o nada").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Lucky 38 (The Strip) -> El Fuerte -> Presa Hoover.', apiNames: [] },
      { instruction: 'Completa la cadena de misiones "La casa siempre gana" para el Sr. House.', apiNames: ['A34'] },
      { instruction: 'Completa la batalla final de la Presa Hoover del lado del Sr. House ("Todo o nada").', apiNames: ['A38'] },
    ],
    seq: 7,
    minutes: 90,
    spoiler: 'major',
    type: 'missable',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 1,
    apiNames: ['A34', 'A38'],
  },
  {
    id: 'act-fnv-8',
    title: "Desafíos de combate, Caravana, habilidades y Gun Runners' Arsenal",
    description: [
      'Mapa: Todo el Mojave, Gun Runners (afueras de Freeside) y mesas de trabajo.',
      '1. Combate: Haz 10.000 de daño con cada categoría: armas ("Jugando con plomo"), energía ("Maestro de la explosión"), explosivos ("Ama a la bomba"), cuerpo a cuerpo ("Samurái de New Vegas"), sin armas ("Camorrista"), armas únicas ("Reliquias y otras curiosidades") y armas GRA ("Amo del arsenal").',
      '2. Desafíos GRA: Completa 1 desafío de una estrella (*), uno de dos estrellas (**) y uno de tres estrellas (***) ("Un desafío a mi altura", "Veterano de guerra", "Solo para profesionales").',
      '3. Utilidad y Caravana: Crea 20 objetos ("Mañoso"), instala 20 mods ("Complementos a mí"), vende 10.000 chapas ("Amo y maestro del trueque"), fuerza 25 cerraduras ("Al grano"), hackea 25 terminales ("Pirata del Mojave"), repara 30 objetos ("Manitas"), roba 50 bolsillos ("Chorizo con clase"), supera 50 desafíos de diálogo ("Orador cum laude"), cura 10.000 con estimulantes y 10.000 con comida, y gana 3 y 30 partidas de Caravana ("Jugador avezado", "Maestro de la caravana").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Todo el Mojave y tienda Gun Runners (afueras de Freeside).', apiNames: [] },
      { instruction: 'Crea 20 objetos en hogueras/bancos ("Mañoso"), instala 20 mods de armas ("Complementos a mí"), repara 30 objetos ("Manitas") y vende 10.000 chapas ("Amo y maestro del trueque").', apiNames: ['A06', 'A07', 'A11', 'A18'] },
      { instruction: 'Fuerza 25 cerraduras ("Al grano"), hackea 25 terminales ("Pirata del Mojave"), roba 50 bolsillos ("Chorizo con clase") y supera 50 desafíos conversacionales ("Orador cum laude").', apiNames: ['A15', 'A19', 'A20', 'A21'] },
      { instruction: 'Cura 10.000 PV con estimulantes ("Todo estímulos") y 10.000 PV con comida ("Superviviente del desierto").', apiNames: ['A16', 'A22'] },
      { instruction: 'Gana 3 partidas de Caravana ("Jugador avezado") y 30 partidas ("Maestro de la caravana") contra Ringo, No-bark o el Embajador Crocker.', apiNames: ['A24', 'A28'] },
      { instruction: 'Inflige 10.000 de daño con energía ("Maestro de la explosión"), explosivos ("Ama a la bomba"), armas ("Jugando con plomo"), cuerpo a cuerpo ("Samurái de New Vegas") y sin armas ("Camorrista").', apiNames: ['A12', 'A13', 'A14', 'A17', 'A23'] },
      { instruction: 'Inflige 10.000 de daño con armas únicas ("Reliquias y otras curiosidades") y con armas GRA ("Amo del arsenal"), y completa un desafío GRA de *, ** y *** estrellas.', apiNames: ['A71', 'A72', 'A73', 'A74', 'A75'] },
    ],
    seq: 8,
    minutes: 210,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNames: ['A06', 'A07', 'A11', 'A12', 'A13', 'A14', 'A15', 'A16', 'A17', 'A18', 'A19', 'A20', 'A21', 'A22', 'A23', 'A24', 'A28', 'A71', 'A72', 'A73', 'A74', 'A75'],
  },
  {
    id: 'act-fnv-9',
    title: 'DLC 1: Dead Money (Casino Sierra Madre)',
    description: [
      'Mapa: Búnker abandonado de la Hermandad del Acero -> Villa del Sierra Madre -> Casino -> Refugio.',
      '1. Recluta a Dean Domino, Christine y Dog ("Reúne a tu equipo") y activa el acto de la gala ("Pásarselo en grande").',
      '2. Dentro del casino acumula 500 fichas del Sierra Madre ("Entusiasta de los souvenires del Sierra Madre").',
      '3. En el refugio final, haz un guardado antes de enfrentar al Padre Elijah para sacar ambos logros: matarlo ("Consigue efectivo") y encerrarlo sigilosamente en el refugio ("Caja de seguridad").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Búnker abandonado de la Hermandad -> Villa del Sierra Madre -> Casino y Refugio.', apiNames: [] },
      { instruction: 'Recluta a Dean Domino, Christine y Dog ("Reúne a tu equipo") y completa el evento de la gala en la torre ("Pásarselo en grande").', apiNames: ['A51', 'A53'] },
      { instruction: 'Dentro del Casino Sierra Madre consigue 500 fichas del Sierra Madre ("Entusiasta de los souvenires del Sierra Madre").', apiNames: ['A55'] },
      { instruction: 'Guarda antes de entrar al Refugio del Sierra Madre: vence al Padre Elijah ("Consigue efectivo") y recarga para encerrarlo sigilosamente dentro ("Caja de seguridad").', apiNames: ['A52', 'A54'] },
    ],
    seq: 9,
    minutes: 180,
    spoiler: 'major',
    type: 'dlc',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A51', 'A52', 'A53', 'A54', 'A55'],
  },
  {
    id: 'act-fnv-10',
    title: 'DLC 2: Honest Hearts (Cañón de Zion)',
    description: [
      'Mapa: Paso del Norte -> Parque Nacional Zion (Cueva Ángel, Campamento de los Pesarosos, Caballos Muertos).',
      '1. Llega al Cañón de Zion ("Cuando nos acordábamos de Zion") y explora signos de los Piernas Blancas ("En tierra extraña").',
      '2. Reabastece a Daniel y los Pesarosos ("Restaurar nuestras fortunas") y haz un guardado antes de elegir final: evacuar Zion con Daniel ("Pierda mi diestra su destreza") o aplastar a los Piernas Blancas con Joshua Graham ("Oh, hija de Babilonia").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Paso del Norte -> Cañón de Zion -> Cueva Ángel.', apiNames: [] },
      { instruction: 'Inicia el DLC llegando a Zion ("Cuando nos acordábamos de Zion"), explora signos de los Piernas Blancas ("En tierra extraña") y reabastece a Daniel ("Restaurar nuestras fortunas").', apiNames: ['A57', 'A59', 'A60'] },
      { instruction: 'Guarda antes de hablar con Daniel/Joshua: elige evacuar Zion ("Pierda mi diestra su destreza") y recarga para aplastar a los Piernas Blancas ("Oh, hija de Babilonia").', apiNames: ['A56', 'A58'] },
    ],
    seq: 10,
    minutes: 150,
    spoiler: 'mild',
    type: 'dlc',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A56', 'A57', 'A58', 'A59', 'A60'],
  },
  {
    id: 'act-fnv-11',
    title: 'DLC 3: Old World Blues (Big MT / La Cloaca)',
    description: [
      'Mapa: Autocine Mojave -> Big MT (La Cloaca / The Sink, Centro de Investigación X-8, X-13, Zona Prohibida).',
      '1. Reactiva todas las personalidades robóticas de La Cloaca ("Haciendo amigos") y recupera la frecuencia de vértebras en X-8 ("Espina dorsal absorbida").',
      '2. Completa la historia de tu corazón y cerebro ("¡Parada cardiaca!", "Decídete") y derrota al Dr. Mobius / escorpión gigante ("Superado").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Autocine Mojave -> Big MT (La Cloaca, X-8, Zona Prohibida).', apiNames: [] },
      { instruction: 'Encuentra todos los holodiscos de personalidad en Big MT y reactiva los ayudantes de La Cloaca ("Haciendo amigos").', apiNames: ['A62'] },
      { instruction: 'Completa las pruebas de X-8 ("Espina dorsal absorbida"), recupera tu corazón ("¡Parada cardiaca!"), decide sobre tu cerebro ("Decídete") y termina la historia ("Superado").', apiNames: ['A61', 'A63', 'A64', 'A65'] },
    ],
    seq: 11,
    minutes: 180,
    spoiler: 'mild',
    type: 'dlc',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A61', 'A62', 'A63', 'A64', 'A65'],
  },
  {
    id: 'act-fnv-12',
    title: 'DLC 4: Lonesome Road (La Divisoria / The Divide)',
    description: [
      'Mapa: Restos del Cañón -> Hopeville -> Ashton -> Milla del Mensajero -> Templo de Ulysses.',
      '1. Encuentra las 5 mejoras de ED-E repartidas por La Divisoria ("ED-Ecado") y todas las mejoras del lanzacohetes Red Glare ("El fogonazo del cohete").',
      '2. Detona todas las cabezas nucleares de La Divisoria con el detonador láser ("Cazador de cabezas nucleares").',
      '3. Enfrenta a Ulysses y decide el destino de los misiles ("Condenados a repetirlo", "Héroe local").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Restos del Cañón -> Hopeville -> Ashton -> Templo de Ulysses.', apiNames: [] },
      { instruction: 'Recoge los 5 circuitos de mejora para ED-E ("ED-Ecado") y compra/equipa todas las modificaciones del lanzacohetes Red Glare ("El fogonazo del cohete").', apiNames: ['A66', 'A69'] },
      { instruction: 'Usa el detonador láser para explotar todas las cabezas nucleares repartidas por Hopeville y Ashton ("Cazador de cabezas nucleares").', apiNames: ['A70'] },
      { instruction: 'Completa el enfrentamiento final en el Templo de Ulysses y decide el destino de la Divisoria ("Condenados a repetirlo", "Héroe local").', apiNames: ['A67', 'A68'] },
    ],
    seq: 12,
    minutes: 180,
    spoiler: 'major',
    type: 'dlc',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['A66', 'A67', 'A68', 'A69', 'A70'],
  },
];

export const RE2_ACTIVITIES: GuideActivitySeed[] = [
  {
    id: 'act-re2-1',
    title: 'Leon A (Estándar): Campaña, mecánicas de combate, cajas fuertes y secretos',
    description: [
      'Mapa: Gasolinera -> Comisaría RPD -> Garaje/Perreras -> Alcantarillas -> Laboratorio NEST.',
      '1. Completa la introducción en la gasolinera ("Bienvenido a la ciudad de los muertos"), resuelve los 3 medallones de la estatua ("El camino de la diosa") y escapa de la RPD ("Lluvia interminable").',
      '2. Realiza logros de combate/acción: combina dos objetos ("Manual de supervivencia"), personaliza un arma ("Esto es personal"), tapa una ventana ("En lista de espera"), mata un enemigo con cuchillo ("Ni pistola ni pistolo"), contraataca ("¡Llévate esto!"), haz tragar una granada ("¡Que aproveche!"), mata 3 con un arma secundaria ("Redada zombi"), dispara en el aire a un perro o licker ("Tiro al plato"), aturde a un licker ("¿Oyes ese pitido?") y quítale el sombrero a Mr. X ("No te va a hacer falta").',
      '3. Expande tu inventario al máximo con las 6 riñoneras ("Bolsillos extra", "Insondable"), abre cajas fuertes portátiles ("Una mente abierta"), cajas fuertes ("Aprendiz de ladrón") y encuentra los 2 tesoros fotográficos ("Cazatesoros").',
      '4. Completa la sección de Ada ("Pirateo completado"), vence a Birkin G3 ("Necesitas una ducha") y termina la historia de Leon ("Nace un héroe", "¡Te tengo!").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Gasolinera -> Comisaría RPD -> Alcantarillas -> Laboratorio NEST.', apiNames: [] },
      { instruction: 'Supera la gasolinera ("Bienvenido a la ciudad de los muertos"), consigue los 3 medallones en la RPD ("El camino de la diosa") y sal de la comisaría hacia el garaje ("Lluvia interminable").', apiNames: ['NEW_ACHIEVEMENT_1_1', 'NEW_ACHIEVEMENT_1_2', 'NEW_ACHIEVEMENT_1_3'] },
      { instruction: 'Combina dos objetos ("Manual de supervivencia"), personaliza un arma ("Esto es personal"), tapa una ventana ("En lista de espera") y recoge todas las riñoneras ("Bolsillos extra", "Insondable").', apiNames: ['NEW_ACHIEVEMENT_1_10', 'NEW_ACHIEVEMENT_1_11', 'NEW_ACHIEVEMENT_1_12', 'NEW_ACHIEVEMENT_1_15', 'NEW_ACHIEVEMENT_1_26'] },
      { instruction: 'Abre una caja fuerte portátil ("Una mente abierta"), una caja fuerte ("Aprendiz de ladrón"), rompe tu primer Mr. Raccoon ("Mapachicidio") y encuentra los 2 tesoros de los rollos de película ("Cazatesoros").', apiNames: ['NEW_ACHIEVEMENT_1_16', 'NEW_ACHIEVEMENT_1_17', 'NEW_ACHIEVEMENT_1_18', 'NEW_ACHIEVEMENT_1_25'] },
      { instruction: 'Combate: mata con cuchillo ("Ni pistola ni pistolo"), contraataca ("¡Llévate esto!"), haz tragar una granada ("¡Que aproveche!"), mata 3 a la vez ("Redada zombi"), dispara en el aire a perro/licker ("Tiro al plato"), deja sordo a un licker con granada cegadora ("¿Oyes ese pitido?") y dispara al sombrero de Mr. X ("No te va a hacer falta").', apiNames: ['NEW_ACHIEVEMENT_1_13', 'NEW_ACHIEVEMENT_1_14', 'NEW_ACHIEVEMENT_1_19', 'NEW_ACHIEVEMENT_1_20', 'NEW_ACHIEVEMENT_1_21', 'NEW_ACHIEVEMENT_1_22', 'NEW_ACHIEVEMENT_1_23'] },
      { instruction: 'Completa la parte de Ada con el EMF ("Pirateo completado"), vence a Birkin G3 ("Necesitas una ducha") y derrota al jefe final de Leon ("Nace un héroe", "¡Te tengo!").', apiNames: ['NEW_ACHIEVEMENT_1_4', 'NEW_ACHIEVEMENT_1_6', 'NEW_ACHIEVEMENT_1_7', 'NEW_ACHIEVEMENT_1_24'] },
    ],
    seq: 1,
    minutes: 240,
    spoiler: 'mild',
    type: 'collectible',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: [
      'NEW_ACHIEVEMENT_1_1', 'NEW_ACHIEVEMENT_1_2', 'NEW_ACHIEVEMENT_1_3', 'NEW_ACHIEVEMENT_1_4',
      'NEW_ACHIEVEMENT_1_6', 'NEW_ACHIEVEMENT_1_7', 'NEW_ACHIEVEMENT_1_10', 'NEW_ACHIEVEMENT_1_11',
      'NEW_ACHIEVEMENT_1_12', 'NEW_ACHIEVEMENT_1_13', 'NEW_ACHIEVEMENT_1_14', 'NEW_ACHIEVEMENT_1_15',
      'NEW_ACHIEVEMENT_1_16', 'NEW_ACHIEVEMENT_1_17', 'NEW_ACHIEVEMENT_1_18', 'NEW_ACHIEVEMENT_1_19',
      'NEW_ACHIEVEMENT_1_20', 'NEW_ACHIEVEMENT_1_21', 'NEW_ACHIEVEMENT_1_22', 'NEW_ACHIEVEMENT_1_23',
      'NEW_ACHIEVEMENT_1_24', 'NEW_ACHIEVEMENT_1_25', 'NEW_ACHIEVEMENT_1_26',
    ],
  },
  {
    id: 'act-re2-2',
    title: 'Claire B / A (Estándar): Campaña de Claire, archivos, cerraduras y Mr. Raccoons',
    description: [
      'Mapa: Comisaría RPD (2º escenario) -> Orfanato -> Alcantarillas -> Laboratorio NEST (Carta de Jill en tienda de armas Kendo).',
      '1. Completa la sección de Sherry ("Juguemos al escondite"), derrota a Birkin G4 en <4 min ("El tiempo es oro") y termina la campaña de Claire ("Nace una heroína", "Joven prófuga", "Paraguas con agujeros").',
      '2. Mata a Super Tyrant (con Leon) o a G3/G4 rápido ("En un santiamén", "Espía escurridiza") y lee todos los archivos ("Bibliotecario"), incluidos los exclusivos de 2º escenario.',
      '3. Destruye los 15 Mr. Raccoons ("Mapachicidio total"), abre todas las cerraduras/cajas fuertes ("Master of Unlocking") y lee la nota "Firmado, Jill" en la armería de Kendo.',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Comisaría RPD (2º escenario) -> Armería de Kendo -> Orfanato -> Alcantarillas -> NEST.', apiNames: [] },
      { instruction: 'Escapa del Orfanato con Sherry ("Juguemos al escondite", "Joven prófuga"), vence a Birkin en menos de 4 minutos ("El tiempo es oro") y completa la historia de Claire ("Nace una heroína", "Paraguas con agujeros").', apiNames: ['NEW_ACHIEVEMENT_1_5', 'NEW_ACHIEVEMENT_1_8', 'NEW_ACHIEVEMENT_1_9', 'NEW_ACHIEVEMENT_1_28', 'NEW_ACHIEVEMENT_1_29'] },
      { instruction: 'Completa la sección de Ada sin usar armas en el incinerador / vence rápido a Super Tyrant ("Espía escurridiza", "En un santiamén").', apiNames: ['NEW_ACHIEVEMENT_1_27', 'NEW_ACHIEVEMENT_1_30'] },
      { instruction: 'Lee los 58 archivos entre Leon A/B y Claire A/B ("Bibliotecario"), destruye los 15 Mr. Raccoons ("Mapachicidio total"), abre todas las cerraduras/cajas ("Master of Unlocking") y lee la carta en la tienda de Kendo ("Firmado, Jill").', apiNames: ['NEW_ACHIEVEMENT_1_31', 'NEW_ACHIEVEMENT_1_32', 'NEW_ACHIEVEMENT_1_33', 'NEW_ACHIEVEMENT_1_44'] },
    ],
    seq: 2,
    minutes: 210,
    spoiler: 'major',
    type: 'collectible',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNames: [
      'NEW_ACHIEVEMENT_1_5', 'NEW_ACHIEVEMENT_1_8', 'NEW_ACHIEVEMENT_1_9', 'NEW_ACHIEVEMENT_1_27',
      'NEW_ACHIEVEMENT_1_28', 'NEW_ACHIEVEMENT_1_29', 'NEW_ACHIEVEMENT_1_30', 'NEW_ACHIEVEMENT_1_31',
      'NEW_ACHIEVEMENT_1_32', 'NEW_ACHIEVEMENT_1_33', 'NEW_ACHIEVEMENT_1_44',
    ],
  },
  {
    id: 'act-re2-3',
    title: 'Leon A (Estándar o Hardcore): Rango S',
    description: [
      'Mapa: Comisaría RPD -> Alcantarillas -> Laboratorio NEST.',
      '1. Completa la campaña de Leon en Estándar (<3:30h) o Hardcore (<2:30h) usando baúl y curación libremente. (Rango S no está disponible en Asistido).',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Comisaría RPD -> Alcantarillas -> Laboratorio NEST (dificultad Estándar o Hardcore).', apiNames: [] },
      { instruction: 'Termina Leon A en menos de 3:30h en Estándar (o 2:30h en Hardcore), saliendo al menú principal al morir para no sumar tiempo ("Leon "S." Kennedy").', apiNames: ['NEW_ACHIEVEMENT_1_34'] },
    ],
    seq: 3,
    minutes: 140,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNames: ['NEW_ACHIEVEMENT_1_34'],
  },
  {
    id: 'act-re2-4',
    title: 'Claire A/B (Estándar o Hardcore): Rango S',
    description: [
      'Mapa: Comisaría RPD -> Orfanato -> Alcantarillas -> Laboratorio NEST.',
      '1. Completa la campaña de Claire en Estándar (<3:30h en A / <3:00h en B) para obtener "La heroína escarlata".',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Comisaría RPD -> Orfanato -> Alcantarillas -> NEST (dificultad Estándar o Hardcore).', apiNames: [] },
      { instruction: 'Termina la campaña de Claire bajo el tiempo límite de Rango S ("La heroína escarlata").', apiNames: ['NEW_ACHIEVEMENT_1_35'] },
    ],
    seq: 4,
    minutes: 140,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNames: ['NEW_ACHIEVEMENT_1_35'],
  },
  {
    id: 'act-re2-5',
    title: 'Leon A (Hardcore): Un primer día nefasto',
    description: [
      'Mapa: Comisaría RPD -> Alcantarillas -> Laboratorio NEST (Modo Hardcore).',
      '1. Completa la campaña de Leon en dificultad Hardcore gestionando cintas de tinta en cada máquina de escribir ("Un primer día nefasto").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Comisaría RPD -> Alcantarillas -> Laboratorio NEST (Modo Hardcore).', apiNames: [] },
      { instruction: 'Completa el escenario de Leon en dificultad Hardcore ("Un primer día nefasto").', apiNames: ['NEW_ACHIEVEMENT_1_36'] },
    ],
    seq: 5,
    minutes: 180,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 4,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNames: ['NEW_ACHIEVEMENT_1_36'],
  },
  {
    id: 'act-re2-6',
    title: 'Claire A (Hardcore): Viaje de ida y vuelta',
    description: [
      'Mapa: Comisaría RPD -> Orfanato -> Alcantarillas -> Laboratorio NEST (Modo Hardcore).',
      '1. Completa la campaña de Claire en dificultad Hardcore ("Viaje de ida y vuelta").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Comisaría RPD -> Orfanato -> Alcantarillas -> NEST (Modo Hardcore).', apiNames: [] },
      { instruction: 'Completa el escenario de Claire en dificultad Hardcore ("Viaje de ida y vuelta").', apiNames: ['NEW_ACHIEVEMENT_1_37'] },
    ],
    seq: 6,
    minutes: 180,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 4,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNames: ['NEW_ACHIEVEMENT_1_37'],
  },
  {
    id: 'act-re2-7',
    title: 'Leon A (Asistido): Frugal + Minimalista + Pasito a pasito',
    description: [
      'Mapa: Comisaría RPD -> Alcantarillas -> Laboratorio NEST (Dificultad Asistido).',
      '1. En dificultad Asistido la salud regenera parcialmente; no consumas ninguna hierba ni spray en toda la partida ("Frugal").',
      '2. No abras ningún baúl azul de objetos ("Minimalista"); recoge todas las riñoneras y descarta llaves con marca roja.',
      '3. Evita desvíos innecesarios para terminar con 14.000 pasos o menos ("Pasito a pasito").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Comisaría RPD -> Alcantarillas -> NEST (Dificultad Asistido).', apiNames: [] },
      { instruction: 'No consumas ninguna hierba (ni verde, ni roja, ni azul sola, ni mezclas) ni spray de primeros auxilios en toda la vuelta ("Frugal").', apiNames: ['NEW_ACHIEVEMENT_1_38'] },
      { instruction: 'No interactúes con ningún baúl azul en toda la partida ("Minimalista"); usa riñoneras y descarta objetos clave usados.', apiNames: ['NEW_ACHIEVEMENT_1_39'] },
      { instruction: 'Sigue la ruta directa sin dar vueltas innecesarias para terminar con 14.000 pasos o menos ("Pasito a pasito").', apiNames: ['NEW_ACHIEVEMENT_1_40'] },
    ],
    seq: 7,
    minutes: 130,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 4,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNames: ['NEW_ACHIEVEMENT_1_38', 'NEW_ACHIEVEMENT_1_39', 'NEW_ACHIEVEMENT_1_40'],
  },
  {
    id: 'act-re2-8',
    title: 'Modo Extra: El 4º Superviviente (HUNK)',
    description: [
      'Mapa: Alcantarillas -> Comisaría RPD (Puerta principal).',
      '1. Desbloqueado tras completar un 2º escenario; atraviesa las alcantarillas y la RPD con HUNK evitando combates innecesarios y reservando granadas/escopeta para los cruces cerrados ("Mr. Death").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Alcantarillas -> Comisaría RPD (Puerta principal).', apiNames: [] },
      { instruction: 'Completa el modo extra "El 4º Superviviente" con HUNK ("Mr. Death").', apiNames: ['NEW_ACHIEVEMENT_1_41'] },
    ],
    seq: 8,
    minutes: 30,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNames: ['NEW_ACHIEVEMENT_1_41'],
  },
  {
    id: 'act-re2-9',
    title: 'Modo Extra: Los Otros Supervivientes (The Ghost Survivors)',
    description: [
      'Mapa: Armería de Kendo, Calles de Raccoon, Orfanato y Gasolinera (Sin escapatoria).',
      '1. Completa "Sin escapatoria" (100 zombis en la gasolinera) y los 3 capítulos de Ghost Survivors ("Un sheriff de primera").',
      '2. Destruye los 10 Mr. Raccoons ocultos repartidos en los escenarios de Ghost Survivors ("Pillados").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Armería de Kendo -> Calles -> Orfanato -> Gasolinera ("Sin escapatoria").', apiNames: [] },
      { instruction: 'Completa el escenario "Sin escapatoria" (100 bajas en la gasolinera) en modo estándar ("Un sheriff de primera").', apiNames: ['NEW_ACHIEVEMENT_1_42'] },
      { instruction: 'Destruye los 10 Mr. Raccoons ocultos de los escenarios de "Los otros supervivientes" ("Pillados").', apiNames: ['NEW_ACHIEVEMENT_1_43'] },
    ],
    seq: 9,
    minutes: 90,
    spoiler: 'none',
    type: 'dlc',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNames: ['NEW_ACHIEVEMENT_1_42', 'NEW_ACHIEVEMENT_1_43'],
  },
];

export const ARK_ACTIVITIES: GuideActivitySeed[] = [
  {
    id: 'act-ark-1',
    title: 'Supervivencia inicial, primer día y primera domesticación',
    description: [
      'Mapa: The Island (Playas del Sur / Zona inicial).',
      '1. Sobrevive un ciclo completo de día y noche ("Tu primer día...").',
      '2. Domestica tu primer dinosaurio (ej. Parasaurio o Triceratops con boleadora/narcoberries) ("Tu primer Dino..."), fabrica su montura y móntalo ("Tu primera Montura...").',
      '3. Cúrate de la Fiebre del Pantano usando Antídoto Menor en el pantano ("Curandero").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: The Island (Playas del Sur / Pantano).', apiNames: [] },
      { instruction: 'Sobrevive un ciclo completo de día y noche en The Island ("Tu primer día...").', apiNames: ['ACHIEVEMENT_8'] },
      { instruction: 'Domestica tu primer dinosaurio ("Tu primer Dino...") y equípale una montura para montarlo ("Tu primera Montura...").', apiNames: ['ACHIEVEMENT_9', 'ACHIEVEMENT_10'] },
      { instruction: 'Contrae Fiebre del Pantano con sanguijuelas enfermas y cúrate con un Antídoto Menor ("Curandero").', apiNames: ['ACHIEVEMENT_18'] },
    ],
    seq: 1,
    minutes: 60,
    spoiler: 'none',
    type: 'story',
    difficulty: 1,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['ACHIEVEMENT_8', 'ACHIEVEMENT_9', 'ACHIEVEMENT_10', 'ACHIEVEMENT_18'],
  },
  {
    id: 'act-ark-2',
    title: 'Exploración de The Island, biomas extremos y monturas Apex (Rex/Giga)',
    description: [
      'Mapa: The Island (Volcán / Pico más alto, Océano profundo y Tierras altas).',
      '1. Recorre The Island con un Pteranodon o Argentavis hasta descubrir más del 80% del minimapa ("Cartógrafo").',
      '2. Llega a la cima de la montaña más alta (Volcán o Pico Azul) ("Pico más alto") y sumérgete hasta el fondo oceánico con equipo de buceo ("La mayor profundidad").',
      '3. Domestica y monta un T-Rex ("Jinete de Rex") y un Giganotosaurio ("Jinete de Giga").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: The Island (Volcán, Océano profundo y Llanuras del Norte).', apiNames: [] },
      { instruction: 'Vuela por toda la isla hasta revelar más del 80% del minimapa ("Cartógrafo").', apiNames: ['ACHIEVEMENT_15'] },
      { instruction: 'Aterriza en la cima de la montaña más alta ("Pico más alto") y desciende hasta el lecho marino ("La mayor profundidad").', apiNames: ['ACHIEVEMENT_16', 'ACHIEVEMENT_17'] },
      { instruction: 'Domestica y monta un T-Rex ("Jinete de Rex") y un Giganotosaurio ("Jinete de Giga").', apiNames: ['ACHIEVEMENT_13', 'ACHIEVEMENT_14'] },
    ],
    seq: 2,
    minutes: 150,
    spoiler: 'none',
    type: 'collectible',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['ACHIEVEMENT_13', 'ACHIEVEMENT_14', 'ACHIEVEMENT_15', 'ACHIEVEMENT_16', 'ACHIEVEMENT_17'],
  },
  {
    id: 'act-ark-3',
    title: 'Cuevas de The Island, Artefactos, Dosieres y Zoólogo Maestro',
    description: [
      'Mapa: The Island (Cuevas Inferior Sur, Noroeste, Central, Pantano, Hielo y Submarinas).',
      '1. Recoge personalmente los 10 artefactos de las cuevas de The Island ("Arqueólogo de Artefactos").',
      '2. Consigue los Dosieres de las criaturas iniciales ("Paleontólogo Veterano") y domestica todas las criaturas domesticables ("Zoólogo Maestro").',
      '3. Lleva a un dinosaurio y a tu superviviente al nivel máximo ("Dinosaurio Máximo", "Superviviente Máximo").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Cuevas de The Island (Sur, Central, Noroeste, Pantano, Nieve y Océano).', apiNames: [] },
      { instruction: 'Recoge personalmente todos los artefactos en las cuevas de The Island ("Arqueólogo de Artefactos").', apiNames: ['NEW_ACHIEVEMENT_4'] },
      { instruction: 'Reúne los Dosieres de todas las criaturas iniciales ("Paleontólogo Veterano") y domestica todas las especies domesticables ("Zoólogo Maestro").', apiNames: ['ACHIEVEMENT_1', 'ACHIEVEMENT_32'] },
      { instruction: 'Alcanza el nivel máximo con un dinosaurio ("Dinosaurio Máximo") y con tu superviviente ("Superviviente Máximo").', apiNames: ['ACHIEVEMENT_11', 'ACHIEVEMENT_12'] },
    ],
    seq: 3,
    minutes: 240,
    spoiler: 'mild',
    type: 'collectible',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['ACHIEVEMENT_1', 'ACHIEVEMENT_11', 'ACHIEVEMENT_12', 'ACHIEVEMENT_32', 'NEW_ACHIEVEMENT_4'],
  },
  {
    id: 'act-ark-4',
    title: 'Notas de Explorador en superficie y cuevas (10% al 90%)',
    description: [
      'Mapa: Ruinas, obeliscos y cuevas de The Island (superficie y subsuelo).',
      '1. Recorre ruinas y cuevas recogiendo notas de Helena, Rockwell, Mei-Yin y Nerva del 10% al 90%.',
      '2. Nota: las últimas notas necesarias para el 100% están dentro de la Cueva Tek (act-ark-6).',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Ruinas y cuevas de The Island (superficie y cuevas de artefactos).', apiNames: [] },
      { instruction: 'Alcanza el 10%, 20% y 30% de Notas del Explorador ("Explorador Principiante", "Experimentado", "Aventurero").', apiNames: ['ACHIEVEMENT_22', 'ACHIEVEMENT_23', 'ACHIEVEMENT_24'] },
      { instruction: 'Alcanza el 40%, 50% y 60% de Notas del Explorador ("Explorador Estudioso", "Veterano", "Adepto").', apiNames: ['ACHIEVEMENT_25', 'ACHIEVEMENT_26', 'ACHIEVEMENT_27'] },
      { instruction: 'Alcanza el 70%, 80% y 90% de Notas del Explorador ("Explorador Profesional", "Experto", "Maestro").', apiNames: ['ACHIEVEMENT_28', 'ACHIEVEMENT_29', 'ACHIEVEMENT_30'] },
    ],
    seq: 4,
    minutes: 180,
    spoiler: 'mild',
    type: 'collectible',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: [
      'ACHIEVEMENT_22', 'ACHIEVEMENT_23', 'ACHIEVEMENT_24', 'ACHIEVEMENT_25',
      'ACHIEVEMENT_26', 'ACHIEVEMENT_27', 'ACHIEVEMENT_28', 'ACHIEVEMENT_29', 'ACHIEVEMENT_30',
    ],
  },
  {
    id: 'act-ark-5',
    title: 'Los 3 Guardianes de The Island (Broodmother, Megapithecus y Dragon)',
    description: [
      'Mapa: Obeliscos Verde, Azul y Rojo de The Island -> Arenas de los Guardianes.',
      '1. Lleva ejército de Megatheriums/Rexes + Yutyrannus y derrota a la Broodmother Lysrix ("Superviviente Veterano").',
      '2. Derrota al Megapithecus ("Superviviente Experto") y al Dragon ("Superviviente Maestro") para completar los tres Guardianes ("Superviviente Evolucionado").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Obeliscos Verde, Azul y Rojo -> Arenas de Broodmother, Megapithecus y Dragon.', apiNames: [] },
      { instruction: 'Invoca y derrota al primer Guardián (Broodmother Lysrix) ("Superviviente Veterano").', apiNames: ['ACHIEVEMENT_2'] },
      { instruction: 'Invoca y derrota al segundo Guardián (Megapithecus) ("Superviviente Experto").', apiNames: ['ACHIEVEMENT_5'] },
      { instruction: 'Invoca y derrota al tercer Guardián (Dragon) ("Superviviente Maestro", "Superviviente Evolucionado").', apiNames: ['ACHIEVEMENT_6', 'ACHIEVEMENT_7'] },
    ],
    seq: 5,
    minutes: 210,
    spoiler: 'major',
    type: 'challenge',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['ACHIEVEMENT_2', 'ACHIEVEMENT_5', 'ACHIEVEMENT_6', 'ACHIEVEMENT_7'],
  },
  {
    id: 'act-ark-6',
    title: 'Cueva Tek, Notas de Explorador 100% y Ascensión (Gamma, Beta, Alpha)',
    description: [
      'Mapa: Volcán (Puerta de la Cueva Tek) -> Cueva Tek -> Arena del Overseer.',
      '1. Abre la Cueva Tek con los trofeos de los 3 Guardianes y recoge las notas finales escondidas en el descenso y antes del portal al Overseer ("Explorador Perfecto").',
      '2. Derrota al Overseer en dificultad Alpha para desbloquear simultáneamente Gamma, Beta y Alpha ("Ascensión Gamma", "Ascensión Beta", "Ascensión Alpha").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Volcán -> Cueva Tek -> Arena del Overseer.', apiNames: [] },
      { instruction: 'Recoge las últimas Notas del Explorador dentro de la Cueva Tek y junto a la entrada al Overseer ("Explorador Perfecto").', apiNames: ['ACHIEVEMENT_31'] },
      { instruction: 'Derrota al Overseer en dificultad Alpha (desbloquea Gamma, Beta y Alpha) ("Ascensión Gamma", "Ascensión Beta", "Ascensión Alpha").', apiNames: ['ACHIEVEMENT_19', 'ACHIEVEMENT_20', 'ACHIEVEMENT_21'] },
    ],
    seq: 6,
    minutes: 180,
    spoiler: 'major',
    type: 'challenge',
    difficulty: 5,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNames: ['ACHIEVEMENT_19', 'ACHIEVEMENT_20', 'ACHIEVEMENT_21', 'ACHIEVEMENT_31'],
  },
  {
    id: 'act-ark-7',
    title: 'Mapa adicional: Guardianes de The Center',
    description: [
      'Mapa: The Center (Obeliscos -> Arena conjunta de Broodmother y Megapithecus).',
      '1. Transfiere tu equipo/criaturas a The Center y derrota a los guardianes del mapa en la arena ("Superviviente de The Center").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: The Center -> Arena de los Guardianes.', apiNames: [] },
      { instruction: 'Derrota a los guardianes en la arena de The Center ("Superviviente de The Center").', apiNames: ['ACHIEVEMENT_33'] },
    ],
    seq: 7,
    minutes: 90,
    spoiler: 'none',
    type: 'dlc',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNames: ['ACHIEVEMENT_33'],
  },
];

export const FNV_DEPS: GuideDependencySeed[] = [
  { activityId: 'act-fnv-2', prerequisiteId: 'act-fnv-1', type: 'hard', rationale: 'El modo Hardcore debe activarse desde Goodsprings y continuar hasta el Strip.' },
  { activityId: 'act-fnv-3', prerequisiteId: 'act-fnv-2', type: 'recommended', rationale: 'Completa las secundarias tras recibir los indultos de facción en The Tops.' },
  { activityId: 'act-fnv-4', prerequisiteId: 'act-fnv-2', type: 'hard', rationale: 'Requiere el guardado maestro previo al punto de no retorno.' },
  { activityId: 'act-fnv-5', prerequisiteId: 'act-fnv-2', type: 'hard', rationale: 'Requiere el guardado maestro en The Tops.' },
  { activityId: 'act-fnv-6', prerequisiteId: 'act-fnv-2', type: 'hard', rationale: 'Requiere el guardado maestro en The Tops.' },
  { activityId: 'act-fnv-7', prerequisiteId: 'act-fnv-2', type: 'hard', rationale: 'Requiere el guardado maestro en The Tops.' },
  { activityId: 'act-fnv-9', prerequisiteId: 'act-fnv-2', type: 'recommended', rationale: 'Se recomienda nivel 20+ antes de entrar al Sierra Madre.' },
  { activityId: 'act-fnv-10', prerequisiteId: 'act-fnv-1', type: 'recommended', rationale: 'Honest Hearts es accesible desde el norte del Mojave tras el inicio.' },
  { activityId: 'act-fnv-11', prerequisiteId: 'act-fnv-2', type: 'recommended', rationale: 'Se recomienda nivel 15-20+ para Big MT.' },
  { activityId: 'act-fnv-12', prerequisiteId: 'act-fnv-2', type: 'recommended', rationale: 'Lonesome Road es contenido de nivel alto (25+).' },
];

export const FNV_WARNINGS: GuideWarningSeed[] = [
  {
    id: 'warn-fnv-1',
    activityId: 'act-fnv-1',
    warningType: 'missable',
    severity: 'critical',
    description: 'Si desactivas el modo Hardcore aunque sea un segundo, perderás el logro "Difícil" para toda la partida.',
    consequence: 'Tendrás que iniciar una nueva campaña completa.',
    confidence: 'high',
  },
  {
    id: 'warn-fnv-2',
    activityId: 'act-fnv-2',
    warningType: 'point_of_no_return',
    severity: 'critical',
    description: 'Avanzar en misiones de una facción vuelve hostiles a las demás ("Don\'t Tread on the Bear!" / "Beware the Wrath of Caesar!").',
    consequence: 'Bloquea 3 de los 4 logros de final en esa partida.',
    confidence: 'high',
  },
  {
    id: 'warn-fnv-3',
    activityId: 'act-fnv-9',
    warningType: 'point_of_no_return',
    severity: 'high',
    description: 'No puedes salir del Sierra Madre hasta completar Dead Money y al regresar no podrás volver a entrar al casino ni al refugio.',
    consequence: 'Las 500 fichas y encerrar/enfrentar al Padre Elijah deben hacerse antes de salir.',
    confidence: 'high',
  },
  {
    id: 'warn-fnv-4',
    activityId: 'act-fnv-10',
    warningType: 'missable',
    severity: 'medium',
    description: 'Al llegar a Zion, no dispares por error a Follows-Chalk (aliado) o fracasarás la historia principal y solo quedará evacuar el cañón.',
    consequence: 'Bloquea las misiones de Daniel y Joshua Graham.',
    confidence: 'high',
  },
];

export const RE2_DEPS: GuideDependencySeed[] = [
  { activityId: 'act-re2-2', prerequisiteId: 'act-re2-1', type: 'hard', rationale: 'Desbloquea el 2º escenario tras completar Leon A.' },
  { activityId: 'act-re2-3', prerequisiteId: 'act-re2-1', type: 'recommended', rationale: 'Conocer las rutas agiliza el tiempo para Rango S.' },
  { activityId: 'act-re2-4', prerequisiteId: 'act-re2-2', type: 'recommended', rationale: 'Conocer el escenario de Claire facilita el Rango S.' },
  { activityId: 'act-re2-5', prerequisiteId: 'act-re2-3', type: 'recommended', rationale: 'Dominar la ruta rápida de Leon facilita Hardcore.' },
  { activityId: 'act-re2-6', prerequisiteId: 'act-re2-4', type: 'recommended', rationale: 'Dominar la ruta rápida de Claire facilita Hardcore.' },
  { activityId: 'act-re2-7', prerequisiteId: 'act-re2-1', type: 'recommended', rationale: 'Conocer el mapa evita abrir el baúl por error en Minimalista.' },
  { activityId: 'act-re2-8', prerequisiteId: 'act-re2-2', type: 'hard', rationale: 'El 4º Superviviente se desbloquea tras completar un 2º escenario.' },
];

export const RE2_WARNINGS: GuideWarningSeed[] = [
  {
    id: 'warn-re2-1',
    activityId: 'act-re2-1',
    warningType: 'point_of_no_return',
    severity: 'high',
    description: 'Al tomar el teleférico al laboratorio NEST no podrás regresar a la comisaría ni alcantarillas.',
    consequence: 'Archivos, riñoneras o Mr. Raccoons omitidos obligan a cargar guardado previo.',
    confidence: 'high',
  },
  {
    id: 'warn-re2-2',
    activityId: 'act-re2-7',
    warningType: 'missable',
    severity: 'critical',
    description: 'Cualquier objeto curativo invalida "Frugal": no consumas hierbas verdes, rojas, azules (ni siquiera solas), mezclas ni sprays de primeros auxilios.',
    consequence: 'Invalida el logro Frugal durante toda esa partida.',
    confidence: 'high',
  },
];

export const ARK_DEPS: GuideDependencySeed[] = [
  { activityId: 'act-ark-2', prerequisiteId: 'act-ark-1', type: 'recommended', rationale: 'Tener monturas agiliza la exploración de The Island.' },
  { activityId: 'act-ark-3', prerequisiteId: 'act-ark-2', type: 'recommended', rationale: 'Explorar biomas y tener monturas prepara el asalto a cuevas.' },
  { activityId: 'act-ark-4', prerequisiteId: 'act-ark-1', type: 'recommended', rationale: 'Las notas de superficie y cuevas se recogen durante la exploración.' },
  { activityId: 'act-ark-5', prerequisiteId: 'act-ark-3', type: 'hard', rationale: 'Los obeliscos exigen los artefactos obtenidos en las cuevas.' },
  { activityId: 'act-ark-6', prerequisiteId: 'act-ark-5', type: 'hard', rationale: 'La Cueva Tek requiere los trofeos de los 3 Guardianes.' },
  { activityId: 'act-ark-6', prerequisiteId: 'act-ark-4', type: 'recommended', rationale: 'Las notas finales para el 100% están dentro de la Cueva Tek.' },
];

export const ARK_WARNINGS: GuideWarningSeed[] = [
  {
    id: 'warn-ark-2',
    activityId: 'act-ark-4',
    warningType: 'missable',
    severity: 'high',
    description: 'Las últimas Notas de Explorador de The Island están dentro de la Cueva Tek y junto a la entrada a la arena del Overseer.',
    consequence: 'No podrás alcanzar el 100% de notas sin entrar en la Cueva Tek (act-ark-6).',
    confidence: 'high',
  },
  {
    id: 'warn-ark-1',
    activityId: 'act-ark-6',
    warningType: 'point_of_no_return',
    severity: 'high',
    description: 'Al entrar en la Cueva Tek hay un temporizador estricto; si mueres dentro pierdes el equipo y criaturas no rescatadas.',
    consequence: 'Pérdida de inventario y dinos de combate.',
    confidence: 'high',
  },
];

export async function populateStructuredGuide(
  db: DbClient,
  gameId: string,
  verId: string,
  srcId: string,
  activities: GuideActivitySeed[],
  deps: GuideDependencySeed[],
  warnings: GuideWarningSeed[]
): Promise<void> {
  const existingAchs = await db.queryAll<{ id: string; api_name: string }>(
    'SELECT id, api_name FROM achievements WHERE game_id = ?',
    [gameId]
  );
  const achByApi = new Map(existingAchs.map((a) => [a.api_name, a.id]));

  for (const act of activities) {
    await db.execute(
      `INSERT INTO activities (id, guide_version_id, title, description, sequence_hint, estimated_minutes, spoiler_level, activity_type, difficulty, requires_extra_playthrough, is_repeatable)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        act.id,
        verId,
        act.title,
        act.description,
        act.seq,
        act.minutes,
        act.spoiler,
        act.type,
        act.difficulty,
        act.extraPlaythrough,
        act.repeatable,
      ]
    );
  }

  await Promise.all([
    ...activities.flatMap((act) =>
      act.apiNames
        .map((apiName) => achByApi.get(apiName))
        .filter((achId): achId is string => Boolean(achId))
        .map((achId) =>
          db.execute(
            `INSERT INTO activity_achievements (activity_id, achievement_id) VALUES (?, ?) ON CONFLICT DO NOTHING`,
            [act.id, achId]
          )
        )
    ),
    ...activities.flatMap((act) =>
      act.substeps.map((sub, idx) => {
        const achIds = sub.apiNames
          .map((api) => achByApi.get(api))
          .filter((id): id is string => Boolean(id));
        return db.execute(
          `INSERT INTO activity_substeps (id, activity_id, step_order, instruction, achievement_ids)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET step_order = excluded.step_order, instruction = excluded.instruction, achievement_ids = excluded.achievement_ids`,
          [`${act.id}-sub-${idx + 1}`, act.id, idx + 1, sub.instruction, JSON.stringify(achIds)]
        );
      })
    ),
    ...deps.map((d) =>
      db.execute(
        `INSERT INTO activity_dependencies (activity_id, prerequisite_activity_id, dependency_type, rationale)
         VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`,
        [d.activityId, d.prerequisiteId, d.type, d.rationale]
      )
    ),
    ...warnings.map((w) =>
      db.execute(
        `INSERT INTO activity_warnings (id, activity_id, warning_type, severity, description, consequence, source_id, confidence, verified_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET description = excluded.description, consequence = excluded.consequence, verified_at = excluded.verified_at`,
        [
          w.id,
          w.activityId,
          w.warningType,
          w.severity,
          w.description,
          w.consequence,
          srcId,
          w.confidence,
          VERIFIED_DATE,
        ]
      )
    ),
  ]);
}
