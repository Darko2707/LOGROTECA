import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DbClient } from './db.ts';
import { hashPassword } from './auth.ts';
import {
  ARK_ACTIVITIES,
  ARK_DEPS,
  ARK_WARNINGS,
  FNV_ACTIVITIES,
  FNV_DEPS,
  FNV_WARNINGS,
  populateStructuredGuide,
  RE2_ACTIVITIES,
  RE2_DEPS,
  RE2_WARNINGS,
  VERIFIED_DATE,
  type GuideActivitySeed,
  type GuideDependencySeed,
  type GuideWarningSeed,
} from './seed-guides.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

interface SteamAchievementSeed {
  apiName: string;
  title: string;
  description: string;
  iconUrl?: string;
  hidden?: number;
}

interface SteamGameSeedMap {
  [gameId: string]: {
    steamAppId: number;
    source: string;
    syncedAt: string;
    achievements: SteamAchievementSeed[];
  };
}

function loadSteamAchievements(): SteamGameSeedMap {
  const candidates = [
    path.join(__dirname, 'data', 'steam-achievements.json'),
    path.resolve(__dirname, '..', 'src', 'data', 'steam-achievements.json'),
  ];
  const found = candidates.find((p) => fs.existsSync(p));
  if (!found) {
    throw new Error('No se encontró src/data/steam-achievements.json para poblar los logros oficiales.');
  }
  return JSON.parse(fs.readFileSync(found, 'utf8')) as SteamGameSeedMap;
}

const BORDERLANDS_ACTIVITIES: Array<{
  id: string;
  title: string;
  description: string;
  substeps: Array<{ instruction: string; apiNums: number[] }>;
  seq: number;
  minutes: number;
  spoiler: 'none' | 'mild' | 'major';
  type: 'story' | 'collectible' | 'missable' | 'farm' | 'challenge' | 'dlc';
  difficulty: number;
  extraPlaythrough: number;
  repeatable: number;
  apiNums: number[];
}> = [
  {
    id: 'act-bl-1',
    title: 'Campaña Parte 1: Arid Badlands y Fyrestone',
    description: [
      'Mapa: Arid Badlands (Fyrestone, Skags At The Gate, Skag Gully, Headstone Mine, Sledge\'s Safe House).',
      '1. En Fyrestone habla con Claptrap y el Dr. Zed para iniciar la historia; revisa el Tablón de Recompensas, a T.K. Baha y a Shep Sanders para aceptar todas las misiones secundarias (logros: "Pagado en Fyrestone" y "Hecho en Fyrestone").',
      '2. Entra en Skag Gully y derrota a Nine-Toes ("¡Ding! Recién llegado" al nivel 5).',
      '3. Avanza por Sledge\'s Safe House y entra a Headstone Mine para derrotar a Sledge (logro: "Se busca: Sledge") y alcanzar nivel 10-15 ("¡Ding! Novato").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Arid Badlands (Fyrestone, Skags At The Gate, Skag Gully, Headstone Mine, Sledge\'s Safe House).', apiNums: [] },
      { instruction: 'En Fyrestone completa las primeras 5 misiones del tablón/Dr. Zed ("Pagado en Fyrestone") y todas las secundarias de T.K. Baha, Shep Sanders y el Tablón ("Hecho en Fyrestone").', apiNums: [1, 2] },
      { instruction: 'Descubre Skag Gully ("Has descubierto el Skag Gully"), derrota a Nine-Toes y sube a nivel 5 ("¡Ding! Recién llegado").', apiNums: [14, 19] },
      { instruction: 'Descubre Sledge\'s Safe House y Headstone Mine, derrota a Sledge ("Se busca: Sledge") y alcanza nivel 10 ("¡Ding! Novato").', apiNums: [7, 15, 20, 21] },
    ],
    seq: 1,
    minutes: 180,
    spoiler: 'none',
    type: 'story',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNums: [1, 2, 7, 14, 15, 19, 20, 21],
  },
  {
    id: 'act-bl-2',
    title: 'Campaña Parte 2: New Haven, Rust Commons y Krom',
    description: [
      'Mapa: The Dahl Headlands (Ludicrous Speedway), New Haven, Rust Commons West/East, Trash Coast, Scrapyard y Krom\'s Canyon.',
      '1. Al llegar a The Dahl Headlands, toma un corredor en la estación Catch-a-Ride y da la vuelta completa al circuito Ludicrous Speedway en menos de 31 segundos (logro: "Speedy González").',
      '2. En New Haven, habla con Helena Pierce, Scooter y el Tablón de Recompensas para completar las 5 primeras misiones ("Pagado en New Haven") y todas las secundarias de Rust Commons ("Hecho en New Haven"), incluyendo las de Crazy Earl en Scrapyard.',
      '3. Atraviesa Krom\'s Canyon y derrota a Krom en su torreta con un arma de precisión o lanzacohetes (logro: "Se busca: Krom") mientras subes a nivel 20 ("¡Ding! Experto").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: The Dahl Headlands (Ludicrous Speedway), New Haven, Rust Commons West/East, Trash Coast, Scrapyard y Krom\'s Canyon.', apiNums: [] },
      { instruction: 'En The Dahl Headlands, toma un corredor y completa el circuito Ludicrous Speedway en menos de 31s ("Speedy González").', apiNums: [12] },
      { instruction: 'En New Haven y Rust Commons completa las primeras 5 misiones ("Pagado en New Haven") y todas las secundarias de Helena Pierce, Scooter y Crazy Earl ("Hecho en New Haven").', apiNums: [3, 4] },
      { instruction: 'Descubre Trash Coast, Scrapyard y Krom\'s Canyon; derrota a Krom en su torreta ("Se busca: Krom") y sube a nivel 20 ("¡Ding! Experto").', apiNums: [8, 16, 22, 23, 24] },
    ],
    seq: 2,
    minutes: 240,
    spoiler: 'mild',
    type: 'story',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNums: [3, 4, 8, 12, 16, 22, 23, 24],
  },
  {
    id: 'act-bl-3',
    title: 'Campaña Parte 3: Salt Flats, Promontory y La Destructora',
    description: [
      'Mapa: Treacher\'s Landing, The Salt Flats, Crimson Fastness, Crimson Lance Enclave, Eridian Promontory y The Vault.',
      '1. Equipa un artefacto elemental en tu ranura de acción (logro: "¿A esto lo llamas arqueología?").',
      '2. En The Salt Flats, sube al barco excavador y derrota al Barón Flynt (logro: "Se busca: Flynt").',
      '3. Cruza Crimson Fastness y destruye la Colmena Rakk ("Has destruido la colmena"), descubre Crimson Lance Enclave y Eridian Promontory, y vence a La Destructora en La Cámara (logro: "Has destruido a la Destructora") alcanzando nivel 30-40 ("¡Ding! Tipo duro" e "Insomne").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Treacher\'s Landing, The Salt Flats, Crimson Fastness, Crimson Lance Enclave, Eridian Promontory y The Vault.', apiNums: [] },
      { instruction: 'Equipa un artefacto elemental en tu ranura de habilidad de acción ("¿A esto lo llamas arqueología?").', apiNums: [13] },
      { instruction: 'En The Salt Flats sube al barco excavador y derrota al Barón Flynt ("Se busca: Flynt").', apiNums: [9] },
      { instruction: 'En Trash Coast/Crimson Fastness destruye la Colmena Rakk ("Has destruido la colmena") y descubre Crimson Lance Enclave y Eridian Promontory.', apiNums: [10, 25, 26] },
      { instruction: 'En The Vault derrota a La Destructora ("Has destruido a la Destructora", "¡Estás a bordo!") y alcanza niveles 30 y 40 ("¡Ding! Tipo duro" e "¡Ding! Insomne").', apiNums: [11, 17, 18, 39] },
    ],
    seq: 3,
    minutes: 210,
    spoiler: 'major',
    type: 'story',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNums: [9, 10, 11, 13, 17, 18, 25, 26, 39],
  },
  {
    id: 'act-bl-4',
    title: 'Desafíos de combate, armas elementales, vehículo y economía',
    description: [
      'Mapa: Arid Badlands (Skags At The Gate) y The Dahl Headlands.',
      '1. "Mi hermano se llama Mario": Ve a Skags At The Gate, debilita a un skag cachorro con un par de disparos sin matarlo y dale el golpe final saltándole encima.',
      '2. "Los más duros": En The Dahl Headlands o Arid Hills dispara a una bandada de rakks con escopeta o habilidad de área para matar 5 en menos de 10 segundos.',
      '3. "Un poco de sangre en las ruedas": Atropella 25 enemigos (skags o bandidos débiles) usando el turbo del vehículo.',
      '4. Elementales (25 bajas cada uno): Usa armas de fuego ("Amante del fuego"), eléctricas ("1,21 gigavatios"), corrosivas ("Fundecaras") y explosivas ("Dinamitero maestro"); alcanza nivel 10 de pericia con un tipo de arma ("Aficionado a las armas").',
      '5. Economía y equipo: Equipa un modificador de clase ("Algunos me llaman... Tim"), vende 50 armas en máquinas expendedoras ("Perista") y acumula 1.000.000 de créditos ("Pandora-Dog Millionaire").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Arid Badlands (Skags At The Gate) y The Dahl Headlands.', apiNums: [] },
      { instruction: '"Mi hermano se llama Mario": Ve a Skags At The Gate, debilita a un skag cachorro y dale el golpe final saltándole encima.', apiNums: [5] },
      { instruction: '"12 días de Pandora": Completa 12 bajas con fusil de asalto, 12 con subfusil, 12 con escopeta, 12 con francotirador, 12 con pistola/revólver, 12 cuerpo a cuerpo, 12 con granadas, etc.', apiNums: [6] },
      { instruction: '"Un poco de sangre en las ruedas": Atropella 25 skags o bandidos débiles usando el turbo del vehículo.', apiNums: [28] },
      { instruction: '"Los más duros": En The Dahl Headlands o Arid Hills dispara a una bandada de rakks para matar 5 en menos de 10 segundos.', apiNums: [29] },
      { instruction: 'Acumula 1.000.000 de créditos ("Pandora-Dog Millionaire") y vende 50 armas en máquinas expendedoras ("Perista").', apiNums: [30, 31] },
      { instruction: 'Sube a nivel 10 de pericia con cualquier tipo de arma ("Aficionado a las armas") y equipa un modificador de clase ("Algunos me llaman... Tim").', apiNums: [38, 45] },
      { instruction: 'Consigue 25 bajas con armas corrosivas ("Fundecaras").', apiNums: [41] },
      { instruction: 'Consigue 25 bajas con armas eléctricas ("1,21 gigavatios").', apiNums: [42] },
      { instruction: 'Consigue 25 bajas con armas incendiarias ("Amante del fuego").', apiNums: [43] },
      { instruction: 'Consigue 25 bajas con armas explosivas ("Dinamitero maestro").', apiNums: [44] },
    ],
    seq: 4,
    minutes: 120,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNums: [5, 6, 28, 29, 30, 31, 38, 41, 42, 43, 44, 45],
  },
  {
    id: 'act-bl-5',
    title: 'Rescate de Claptraps (42 ranuras) y Nivel 50',
    description: [
      'Mapa: Zonas de campaña base (Sledge\'s Safe House, Lost Cave, New Haven, Tetanus Warren, Scrapyard, Krom\'s Canyon, Trash Coast, Old Haven, Salt Flats, Crimson Fastness) + Recorrido 2 / DLCs.',
      '1. Busca cada Claptrap averiado en el suelo, recoge su kit de reparación cercano y entrega la misión para recibir un SDU de mochila (hasta alcanzar 42 ranuras de inventario: "Cargado al máximo").',
      '2. Continúa en Recorrido 2 (en Eridian Promontory o DLCs) eliminando guardianes eridianos para subir rápidamente a nivel 50 ("¡Ding! Campeón").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Zonas de campaña base + Recorrido 2 / Eridian Promontory.', apiNums: [] },
      { instruction: 'Rescata los Claptraps averiados (Sledge\'s Safe House, Lost Cave, New Haven, Tetanus Warren, Scrapyard, Krom\'s Canyon, Trash Coast, Old Haven, Salt Flats, Crimson Fastness) hasta alcanzar 42 ranuras ("Cargado al máximo").', apiNums: [46] },
      { instruction: 'En Recorrido 2 (Eridian Promontory o DLCs) derrota guardianes eridianos hasta subir a nivel 50 ("¡Ding! Campeón").', apiNums: [27] },
    ],
    seq: 5,
    minutes: 150,
    spoiler: 'none',
    type: 'collectible',
    difficulty: 2,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNums: [27, 46],
  },
  {
    id: 'act-bl-6',
    title: 'Habilidades de acción de las 4 clases (Sirena, Cazador, Bersérker, Soldado)',
    description: [
      'Mapa: Arid Badlands (Skags At The Gate / Fyrestone, nivel 5+).',
      '1. Lilith (Sirena): Sube a nivel 5, activa Phasewalk (Caminar de fase) junto a un skag débil para matarlo con la explosión ("Indignante" - 1 baja).',
      '2. Mordecai (Cazador): Sube a nivel 5 y lanza a Bloodwing contra skags y bandidos débiles hasta lograr 15 bajas ("Cuidado, muerde").',
      '3. Brick (Bersérker): Sube a nivel 5, activa Berserk y elimina 15 enemigos a puñetazos ("Abandono temerario").',
      '4. Roland (Soldado): Sube a nivel 5, despliega la torreta Scorpio frente a grupos de skags hasta sumar 15 bajas ("¡En el frente!").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Arid Badlands (Skags At The Gate / Fyrestone, nivel 5+).', apiNums: [] },
      { instruction: 'Lilith (Sirena): Sube a nivel 5 y mata 1 skag débil con la onda expansiva al activar/salir de Phasewalk ("Indignante").', apiNums: [47] },
      { instruction: 'Mordecai (Cazador): Sube a nivel 5 y lanza a Bloodwing en Skags At The Gate hasta lograr 15 bajas ("Cuidado, muerde").', apiNums: [48] },
      { instruction: 'Brick (Bersérker): Sube a nivel 5, activa Berserk y elimina 15 enemigos a puñetazos ("Abandono temerario").', apiNums: [49] },
      { instruction: 'Roland (Soldado): Sube a nivel 5 y despliega la torreta Scorpio frente a skags hasta sumar 15 bajas ("¡En el frente!").', apiNums: [50] },
    ],
    seq: 6,
    minutes: 90,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 2,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNums: [47, 48, 49, 50],
  },
  {
    id: 'act-bl-7',
    title: 'Logros cooperativos y duelos (Palestras y multijugador)',
    description: [
      'Mapa: Fyrestone Coliseum / cualquier arena o partida cooperativa en línea.',
      '1. En cooperativo (2 jugadores): Inicia un duelo golpeando cuerpo a cuerpo a tu compañero y gánalo sin recibir daño ("Duelicioso" y "Duelinator").',
      '2. Deja que un compañero entre en "Lucha por tu vida" y revívelo ("Curandero colectivo").',
      '3. Completa 15 misiones en grupo ("Esto es un equipo"), derrota a un jefe principal en co-op ("Unidos venceremos") y gana una partida en la Palestra ("MÁS ALLÁ de la Cúpula del Trueno").',
      '4. Únete a una sala con al menos otros 2 jugadores (3 en total) para desbloquear "Y se lo dirán a dos amigos".',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Fyrestone Coliseum / cualquier arena o partida cooperativa en línea.', apiNums: [] },
      { instruction: 'Ve a Fyrestone Coliseum (o cualquier arena de Palestra) en co-op/pantalla dividida y gana una partida ("MÁS ALLÁ de la Cúpula del Trueno").', apiNums: [32] },
      { instruction: 'Golpea cuerpo a cuerpo a un compañero para iniciar un duelo y gánalo sin recibir daño ("Duelicioso" y "Duelinator").', apiNums: [33, 40] },
      { instruction: 'Deja que un compañero caiga en "Lucha por tu vida" y revívelo ("Curandero colectivo").', apiNums: [34] },
      { instruction: 'Completa 15 misiones en cooperativo ("Esto es un equipo") y derrota a un jefe principal en co-op ("Unidos venceremos").', apiNums: [35, 36] },
      { instruction: 'Únete a una sala en línea con al menos otros 2 jugadores (3 en total) para desbloquear "Y se lo dirán a dos amigos".', apiNums: [37] },
    ],
    seq: 7,
    minutes: 75,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 2,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNums: [32, 33, 34, 35, 36, 37, 40],
  },
  {
    id: 'act-bl-8',
    title: 'DLC 1: The Zombie Island of Dr. Ned (Jakobs Cove)',
    description: [
      'Mapa: Viaje rápido a Jakobs Cove -> Hallowed Hollow -> Lumber Yard -> Dead Haven.',
      '1. Antes de avanzar por la isla, habla con T.K. Baha (zombi) en Hallowed Hollow para activar la cadena de misiones "¡Seeeeeeeeeesoooos!" y que los zombis suelten cerebros desde el principio.',
      '2. Completa la historia principal: "House of the Ned", "Carne de cañón de Jakobs", derrota al Dr. Ned en Lumber Yard ("La noche del Ned viviente") y a su forma final Undead Ned ("Ned no está muerto, nena").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Jakobs Cove -> Hallowed Hollow -> Lumber Yard -> Dead Haven.', apiNums: [] },
      { instruction: 'En Hallowed Hollow habla con T.K. Baha zombi antes de limpiar la isla para activar "¡Seeeeeeeeeesoooos!" y recoger los cerebros de zombis.', apiNums: [55] },
      { instruction: 'Completa las misiones iniciales "House of the Ned" y "Carne de cañón de Jakobs".', apiNums: [51, 52] },
      { instruction: 'Derrota al Dr. Ned en Lumber Yard ("La noche del Ned viviente") y a Undead Ned ("Ned no está muerto, nena").', apiNums: [53, 54] },
    ],
    seq: 8,
    minutes: 210,
    spoiler: 'mild',
    type: 'dlc',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 0,
    apiNums: [51, 52, 53, 54, 55],
  },
  {
    id: 'act-bl-9',
    title: "DLC 2: Mad Moxxi's Underdome Riot (Torneo Pequeño y Gran Torneo)",
    description: [
      'Mapa: Viaje rápido a The Underdome (coliseos: Hell-Burbia, The Angelic Ruins y The Gully).',
      '1. Completa primero los 3 desafíos menores (5 rondas de 5 oleadas cada una) para desbloquear "Pequeño Torneo".',
      '2. Con el mismo personaje, supera los 3 desafíos mayores (20 rondas cada coliseo: "Hell-Burbia", "The Angelic Ruins", "The Gully") para obtener "Gran Torneo". Consejo: usa un anfitrión de nivel bajo en co-op o equipo con regeneración de munición.',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: The Underdome (Hell-Burbia, The Angelic Ruins y The Gully).', apiNums: [] },
      { instruction: 'Completa los 3 desafíos menores (5 rondas en cada coliseo) para "Pequeño Torneo".', apiNums: [56] },
      { instruction: 'Completa el desafío mayor (20 rondas) en Hell-Burbia con el mismo personaje ("Hell-Burbia").', apiNums: [57] },
      { instruction: 'Completa el desafío mayor (20 rondas) en The Angelic Ruins con el mismo personaje ("The Angelic Ruins").', apiNums: [58] },
      { instruction: 'Completa el desafío mayor (20 rondas) en The Gully con el mismo personaje ("The Gully" y "Gran Torneo").', apiNums: [59, 60] },
    ],
    seq: 9,
    minutes: 300,
    spoiler: 'none',
    type: 'dlc',
    difficulty: 4,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNums: [56, 57, 58, 59, 60],
  },
  {
    id: 'act-bl-10',
    title: 'DLC 3: The Secret Armory of General Knoxx (Historia, Nivel 61 y Concluyente)',
    description: [
      'Mapa: Viaje rápido a T-Bone Junction -> Tollway -> Lockdown Palace -> Crimson Armory.',
      '1. Construye el vehículo Monster ("Garaje del monstruo") y destruye un Lancer enemigo usando un Corredor ("Rápido y furioso").',
      '2. Rescata a Athena en Lockdown Palace ("Athena libre"), derrota al General Knoxx y destruye el Arsenal de la Lanza ("Demolición de arsenales").',
      '3. Completa todas las misiones secundarias ("Concluyente"), elimina los 5 tipos de enanos ("Puñeteros enanos") y alcanza los niveles 51 ("Cabestro") y 61 ("Pedazo de animal").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: T-Bone Junction -> Tollway -> Lockdown Palace -> Crimson Armory.', apiNums: [] },
      { instruction: 'En T-Bone Junction construye el vehículo Monster ("Garaje del monstruo") y destruye un Lancer enemigo con un Corredor ("Rápido y furioso").', apiNums: [61, 66] },
      { instruction: 'Rescata a Athena en Lockdown Palace ("Athena libre") y destruye el Arsenal de la Lanza ("Demolición de arsenales").', apiNums: [62, 63] },
      { instruction: 'Completa todas las misiones secundarias de Knoxx incluida Super-Marcus Sweep ("Concluyente") y elimina los 5 tipos de enanos ("Puñeteros enanos").', apiNums: [65, 69] },
      { instruction: 'Sube a nivel 51 ("Cabestro") y nivel 61 ("Pedazo de animal").', apiNums: [67, 68] },
    ],
    seq: 10,
    minutes: 270,
    spoiler: 'mild',
    type: 'dlc',
    difficulty: 3,
    extraPlaythrough: 1,
    repeatable: 0,
    apiNums: [61, 62, 63, 65, 66, 67, 68, 69],
  },
  {
    id: 'act-bl-11',
    title: 'DLC 3 Jefe de Incursión: Bucherax (Crawmerax) el Invencible',
    description: [
      'Mapa: Crawmerax\'s Lair (accesible desde The Deep Fathoms tras completar la historia de Knoxx).',
      '1. Acepta la misión "You. Will. Die." en el tablón de T-Bone Junction.',
      '2. Sube en el ascensor de Crawmerax\'s Lair con armas elementales (ácido para gusanos verdes, fuego para larvas, rayo para los blindados) o usa el punto seguro en el saliente izquierdo junto al pilar para romper sus puntos débiles morados y rematar su espalda (logro: "Vencible").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Crawmerax\'s Lair (desde The Deep Fathoms).', apiNums: [] },
      { instruction: 'Acepta "You. Will. Die." en T-Bone Junction, sube al ascensor de Crawmerax\'s Lair y destruye los puntos débiles morados de Bucherax el Invencible ("Vencible").', apiNums: [64] },
    ],
    seq: 11,
    minutes: 45,
    spoiler: 'none',
    type: 'challenge',
    difficulty: 5,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNums: [64],
  },
  {
    id: 'act-bl-12',
    title: "DLC 4: Claptrap's New Robot Revolution (Historia, estatuas y coleccionables)",
    description: [
      'Mapa: Viaje rápido a Tartarus Station -> Hyperion Dump -> Sanders Gorge -> Dividing Faults -> Scorched Snake Canyon -> Wayward Pass.',
      '1. Avanza en la historia derrotando a Knoxx-Trap, Steele-Trap, Ned-Trap y al Interplanetary Ninja Assassin Claptrap ("Muerte a la Robolución").',
      '2. Lee las 6 placas de estatuas de Claptrap repartidas por el DLC ("Turista") y completa las misiones de Marcus/Tannis.',
      '3. En la batalla final contra MINAC (Wayward Pass), escóndete tras la roca/autobús y deja que MINAC siga generando Claptraps kamikazes para farmear las 25 latas de aceite ("El lubricador") y los coleccionables de Tannis ("El coleccionista", "Cabezón-trap", "¡Qué realista!", "¡Menudo fiestón!").',
    ].join('\n'),
    substeps: [
      { instruction: 'Mapa: Tartarus Station -> Hyperion Dump -> Sanders Gorge -> Dividing Faults -> Scorched Snake Canyon -> Wayward Pass.', apiNums: [] },
      { instruction: 'Lee las 6 placas de estatuas de Claptrap repartidas por el DLC ("Turista") y completa los encargos iniciales ("Un imbécil cada minuto").', apiNums: [70, 71] },
      { instruction: 'Derrota a Knoxx-Trap ("Knoxx-Trap"), Steele-Trap ("Steele-Trap"), Ned-Trap ("Ned-Trap") y al Ninja Claptrap ("Muerte a la Robolución").', apiNums: [72, 73, 74, 75] },
      { instruction: 'En Wayward Pass deja vivo a MINAC mientras genera Claptraps para farmear 25 latas de aceite ("El lubricador") y los coleccionables de Tannis ("El coleccionista", "Cabezón-trap", "¡Qué realista!", "¡Menudo fiestón!").', apiNums: [76, 77, 78, 79, 80] },
    ],
    seq: 12,
    minutes: 240,
    spoiler: 'major',
    type: 'dlc',
    difficulty: 3,
    extraPlaythrough: 0,
    repeatable: 1,
    apiNums: [70, 71, 72, 73, 74, 75, 76, 77, 78, 79, 80],
  },
];

const BL_GUIDE_ACTIVITIES: GuideActivitySeed[] = BORDERLANDS_ACTIVITIES.map((a) => ({
  id: a.id,
  title: a.title,
  description: a.description,
  substeps: a.substeps.map((s) => ({
    instruction: s.instruction,
    apiNames: s.apiNums.map((n) => `Achievement_${n}`),
  })),
  seq: a.seq,
  minutes: a.minutes,
  spoiler: a.spoiler,
  type: a.type,
  difficulty: a.difficulty,
  extraPlaythrough: a.extraPlaythrough,
  repeatable: a.repeatable,
  apiNames: a.apiNums.map((n) => `Achievement_${n}`),
}));

const BL_DEPS: GuideDependencySeed[] = [
  { activityId: 'act-bl-2', prerequisiteId: 'act-bl-1', type: 'hard', rationale: 'Avanza de Arid Badlands hacia New Haven y Rust Commons.' },
  { activityId: 'act-bl-3', prerequisiteId: 'act-bl-2', type: 'hard', rationale: 'Completa la zona intermedia antes de entrar a Salt Flats y La Cámara.' },
  { activityId: 'act-bl-5', prerequisiteId: 'act-bl-3', type: 'recommended', rationale: 'La mayoría de Claptraps y experiencia hasta nivel 50 se completan tras la campaña y Recorrido 2.' },
  { activityId: 'act-bl-8', prerequisiteId: 'act-bl-3', type: 'recommended', rationale: 'Se recomienda terminar la campaña principal antes de iniciar los DLCs.' },
  { activityId: 'act-bl-9', prerequisiteId: 'act-bl-3', type: 'recommended', rationale: 'Los coliseos largos son más manejables con buen equipo y nivel.' },
  { activityId: 'act-bl-10', prerequisiteId: 'act-bl-5', type: 'hard', rationale: 'El DLC de Knoxx escala mejor en Recorrido 2/nivel 50+ para llegar a nivel 61.' },
  { activityId: 'act-bl-11', prerequisiteId: 'act-bl-10', type: 'hard', rationale: 'Bucherax/Crawmerax escala por encima del nivel 61 y requiere completar la historia de Knoxx.' },
  { activityId: 'act-bl-12', prerequisiteId: 'act-bl-3', type: 'recommended', rationale: 'La historia de la Robolución parodia jefes previos de la campaña y los DLCs anteriores.' },
];

const BL_WARNINGS: GuideWarningSeed[] = [
  { id: 'warn-bl-1', activityId: 'act-bl-10', warningType: 'buggy', severity: 'medium', description: 'En el DLC de General Knoxx la misión "Super-Marcus Sweep" puede bloquear permanentemente la puerta de la armería si se completan objetivos fuera de orden o en co-op.', consequence: 'Bloquea completar todas las misiones ("Concluyente") en ese recorrido.', confidence: 'high' },
  { id: 'warn-bl-2', activityId: 'act-bl-8', warningType: 'missable', severity: 'low', description: 'La misión "¡Seeeeeeeeeesoooos!" requiere entregar decenas de cerebros en múltiples fases; actívala antes de limpiar Jakobs Cove para no repetir zonas.', consequence: 'Obliga a farmear zombis adicionales si se acepta al final.', confidence: 'high' },
  { id: 'warn-bl-3', activityId: 'act-bl-9', warningType: 'multi_playthrough', severity: 'medium', description: 'El logro "Gran Torneo" exige completar los 3 coliseos largos (20 rondas cada uno) con el mismo personaje.', consequence: 'No cuenta si repartes los coliseos entre personajes distintos.', confidence: 'high' },
  { id: 'warn-bl-4', activityId: 'act-bl-12', warningType: 'missable', severity: 'medium', description: 'Los coleccionables aleatorios de "El coleccionista" (bragas, pizzas, bobbleheads) y latas de aceite se farmean mucho más rápido dejando vivo al jefe final MINAC para que genere Claptraps infinitos.', consequence: 'Si matas a MINAC antes de tiempo tendrás que farmear más lento en otras zonas.', confidence: 'high' },
];

async function populateBorderlandsGuide(db: DbClient, blVerId: string, blSrcId: string): Promise<void> {
  await populateStructuredGuide(db, 'game-bl1', blVerId, blSrcId, BL_GUIDE_ACTIVITIES, BL_DEPS, BL_WARNINGS);
}

export async function seedDatabase(db: DbClient): Promise<void> {
  const existingGames = await db.queryOne<{ count: number | string }>('SELECT COUNT(*) as count FROM games');
  if (Number(existingGames?.count ?? 0) > 0) {
    // Actualización idempotente para bases existentes (conserva usuarios y progreso como Darko)
    const blCountRow = await db.queryOne<{ count: number | string }>(
      'SELECT COUNT(*) as count FROM activities WHERE guide_version_id = ?',
      ['gver-bl1-1']
    );
    const blCount = Number(blCountRow?.count ?? 0);
    if (blCount < 12) {
      await db.execute('DELETE FROM activities WHERE guide_version_id = ?', ['gver-bl1-1']);
      await populateBorderlandsGuide(db, 'gver-bl1-1', 'src-bl1-1');
    } else {
      const firstAct = await db.queryOne<{ description: string }>(
        'SELECT description FROM activities WHERE id = ?',
        ['act-bl-1']
      );
      if (firstAct && !firstAct.description.startsWith('Mapa:')) {
        for (const act of BORDERLANDS_ACTIVITIES) {
          await db.execute('UPDATE activities SET description = ? WHERE id = ?', [act.description, act.id]);
        }
      }
      const subCountRow = await db.queryOne<{ count: number | string }>(
        "SELECT COUNT(*) as count FROM activity_substeps WHERE activity_id LIKE 'act-bl-%'"
      );
      if (Number(subCountRow?.count ?? 0) === 0) {
        const existingAchs = await db.queryAll<{ id: string; api_name: string }>(
          'SELECT id, api_name FROM achievements WHERE game_id = ?',
          ['game-bl1']
        );
        const achByApi = new Map(existingAchs.map((a) => [a.api_name, a.id]));
        for (const act of BORDERLANDS_ACTIVITIES) {
          for (let idx = 0; idx < act.substeps.length; idx++) {
            const sub = act.substeps[idx];
            const achIds = sub.apiNums
              .map((n) => achByApi.get(`Achievement_${n}`))
              .filter((id): id is string => Boolean(id));
            await db.execute(
              `INSERT INTO activity_substeps (id, activity_id, step_order, instruction, achievement_ids)
               VALUES (?, ?, ?, ?, ?)
               ON CONFLICT (id) DO UPDATE SET step_order = excluded.step_order, instruction = excluded.instruction, achievement_ids = excluded.achievement_ids`,
              [`${act.id}-sub-${idx + 1}`, act.id, idx + 1, sub.instruction, JSON.stringify(achIds)]
            );
          }
        }
      }
    }

    // Migración idempotente para FNV, RE2 y ARK si la base ya existía sin substeps
    const ensureStructured = async (
      gameId: string,
      verId: string,
      srcId: string,
      prefix: string,
      acts: typeof FNV_ACTIVITIES,
      deps: typeof FNV_DEPS,
      warnings: typeof FNV_WARNINGS
    ) => {
      const subCntRow = await db.queryOne<{ count: number | string }>(
        'SELECT COUNT(*) as count FROM activity_substeps WHERE activity_id LIKE ?',
        [`${prefix}%`]
      );
      if (Number(subCntRow?.count ?? 0) === 0) {
        await db.execute('DELETE FROM activities WHERE guide_version_id = ?', [verId]);
        await populateStructuredGuide(db, gameId, verId, srcId, acts, deps, warnings);
      }
    };

    await ensureStructured('game-fnv', 'gver-fnv-1', 'src-fnv-1', 'act-fnv-', FNV_ACTIVITIES, FNV_DEPS, FNV_WARNINGS);
    await ensureStructured('game-re2', 'gver-re2-1', 'src-re2-1', 'act-re2-', RE2_ACTIVITIES, RE2_DEPS, RE2_WARNINGS);
    await ensureStructured('game-ark', 'gver-ark-1', 'src-ark-1', 'act-ark-', ARK_ACTIVITIES, ARK_DEPS, ARK_WARNINGS);
    return;
  }

  const now = new Date().toISOString();
  const steamData = loadSteamAchievements();

  const playerId = 'usr-player-demo';
  const modId = 'usr-mod-demo';
  const collabId = 'usr-collab-demo';

  await db.execute(
    `INSERT INTO users (id, username, email, password_hash, auth_provider, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'local', ?, 'active', ?, ?)`,
    [playerId, 'CazadorDemo', 'jugador@logroteca.dev', hashPassword('Logroteca2026!'), 'user', now, now]
  );
  await db.execute(
    `INSERT INTO user_preferences (user_id, spoiler_mode, optimizer_weights, language, theme)
     VALUES (?, ?, ?, 'es', 'dark')`,
    [playerId, 'hide', JSON.stringify({ time: 1, playthroughs: 30, repetition: 10, spoilers: 20, difficulty: 5 })]
  );

  await db.execute(
    `INSERT INTO users (id, username, email, password_hash, auth_provider, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'local', ?, 'active', ?, ?)`,
    [collabId, 'GuiaColaborador', 'colaborador@logroteca.dev', hashPassword('Colaborador2026!'), 'collaborator', now, now]
  );
  await db.execute(
    `INSERT INTO user_preferences (user_id, spoiler_mode, optimizer_weights, language, theme)
     VALUES (?, ?, ?, 'es', 'dark')`,
    [collabId, 'show', JSON.stringify({ time: 1, playthroughs: 30, repetition: 10, spoilers: 5, difficulty: 5 })]
  );

  await db.execute(
    `INSERT INTO users (id, username, email, password_hash, auth_provider, role, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'local', ?, 'active', ?, ?)`,
    [modId, 'ModeradorLogroteca', 'moderador@logroteca.dev', hashPassword('Moderador2026!'), 'moderator', now, now]
  );
  await db.execute(
    `INSERT INTO user_preferences (user_id, spoiler_mode, optimizer_weights, language, theme)
     VALUES (?, ?, ?, 'es', 'dark')`,
    [modId, 'show', JSON.stringify({ time: 1, playthroughs: 30, repetition: 10, spoilers: 5, difficulty: 5 })]
  );

  const insertGame = (id: string, appId: number, title: string, desc: string, cover: string, releaseDate: string) =>
    db.execute(
      `INSERT INTO games (id, steam_app_id, title, description, cover_url, release_date, platform, catalog_status)
       VALUES (?, ?, ?, ?, ?, ?, 'Steam (Windows)', 'published')`,
      [id, appId, title, desc, cover, releaseDate]
    );

  const insertDlc = (id: string, gameId: string, appId: number | null, title: string, isReq: number, isBase: number) =>
    db.execute(
      `INSERT INTO game_dlc (id, game_id, steam_app_id, title, is_required, is_included_in_base)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [id, gameId, appId, title, isReq, isBase]
    );

  const insertGuide = (id: string, gameId: string, creatorId: string, title: string, ver: string) =>
    db.execute(
      `INSERT INTO guides (id, game_id, creator_id, title, language, game_version, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'es', ?, 'published', ?, ?)`,
      [id, gameId, creatorId, title, ver, now, now]
    );

  const insertGuideVer = (id: string, guideId: string, editorId: string, reviewerId: string) =>
    db.execute(
      `INSERT INTO guide_versions (id, guide_id, version_number, change_summary, editor_id, reviewed_by, published_at, status)
       VALUES (?, ?, 1, 'Versión inicial auditada contra Steam y guías verificadas', ?, ?, ?, 'published')`,
      [id, guideId, editorId, reviewerId, VERIFIED_DATE]
    );

  const insertSource = (id: string, verId: string, url: string, title: string, author: string) =>
    db.execute(
      `INSERT INTO guide_sources (id, guide_version_id, url, source_title, author_name, license_note, verified_at, source_type)
       VALUES (?, ?, ?, ?, ?, 'Referencia documentada con atribución', ?, 'community')`,
      [id, verId, url, title, author, VERIFIED_DATE]
    );

  const seedGameAchievements = async (gameId: string, prefix: string, coverUrl: string): Promise<string[]> => {
    const entries = steamData[gameId]?.achievements ?? [];
    const createdIds = entries.map((ach) => `ach-${prefix}-${ach.apiName}`);
    await Promise.all(
      entries.map((ach, idx) =>
        db.execute(
          `INSERT INTO achievements (id, game_id, api_name, title, description, icon_url, hidden)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
          [createdIds[idx], gameId, ach.apiName, ach.title, ach.description, ach.iconUrl ?? coverUrl, ach.hidden ?? 0]
        )
      )
    );
    return createdIds;
  };

  // =========================================================================
  // 1. FALLOUT: NEW VEGAS (22380) — 75 logros reales + 5 DLCs
  // =========================================================================
  const fnvId = 'game-fnv';
  const fnvCover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/header.jpg';
  await insertGame(
    fnvId,
    22380,
    'Fallout: New Vegas',
    'RPG de mundo abierto en el Yermo de Mojave donde las decisiones de facción definen múltiples finales y logros mutuamente excluyentes.',
    fnvCover,
    '2010-10-19'
  );
  await insertDlc('dlc-fnv-1', fnvId, 72730, 'Dead Money', 1, 0);
  await insertDlc('dlc-fnv-2', fnvId, 72740, 'Honest Hearts', 1, 0);
  await insertDlc('dlc-fnv-3', fnvId, 72750, 'Old World Blues', 1, 0);
  await insertDlc('dlc-fnv-4', fnvId, 72760, 'Lonesome Road', 1, 0);
  await insertDlc('dlc-fnv-5', fnvId, 22470, "Gun Runners' Arsenal", 1, 0);

  const fnvAchIds = await seedGameAchievements(fnvId, 'fnv', fnvCover);

  const fnvGuideId = 'guide-fnv-1';
  const fnvVerId = 'gver-fnv-1';
  const fnvSrcId = 'src-fnv-1';
  await insertGuide(fnvGuideId, fnvId, collabId, 'Guía 100% Completa: Facciones, Hardcore, GRA y 4 DLCs (75 logros)', '1.4.0.525');
  await insertGuideVer(fnvVerId, fnvGuideId, collabId, modId);
  await insertSource(fnvSrcId, fnvVerId, 'https://fallout.fandom.com/wiki/Fallout:_New_Vegas_achievements', 'Fallout Wiki - Achievements & Faction Cutoffs', 'Equipo Logroteca');

  await populateStructuredGuide(db, fnvId, fnvVerId, fnvSrcId, FNV_ACTIVITIES, FNV_DEPS, FNV_WARNINGS);

  // =========================================================================
  // 2. RESIDENT EVIL 2 (883710) — 44 logros reales + actividades separadas
  // =========================================================================
  const re2Id = 'game-re2';
  const re2Cover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/header.jpg';
  await insertGame(
    re2Id,
    883710,
    'Resident Evil 2',
    'Survival horror con campañas paralelas de Leon y Claire, rangos por tiempo, coleccionables y desafíos sin curación ni baúl.',
    re2Cover,
    '2019-01-25'
  );
  await insertDlc('dlc-re2-1', re2Id, null, 'The Ghost Survivors (Actualización gratuita)', 1, 1);

  await seedGameAchievements(re2Id, 're2', re2Cover);

  const re2GuideId = 'guide-re2-1';
  const re2VerId = 'gver-re2-1';
  const re2SrcId = 'src-re2-1';
  await insertGuide(re2GuideId, re2Id, collabId, 'Guía 100% Completa: Leon/Claire, Rango S, Frugal+Minimalista y Modos Extra (44 logros)', 'Build 2023-DX12');
  await insertGuideVer(re2VerId, re2GuideId, collabId, modId);
  await insertSource(re2SrcId, re2VerId, 'https://residentevil.fandom.com/wiki/Resident_Evil_2_(2019)_achievements', 'RE2 Remake Achievement & S-Rank Requirements', 'Equipo Logroteca');

  await populateStructuredGuide(db, re2Id, re2VerId, re2SrcId, RE2_ACTIVITIES, RE2_DEPS, RE2_WARNINGS);

  // =========================================================================
  // 3. BORDERLANDS GAME OF THE YEAR ENHANCED (729040) — 80 logros reales
  // =========================================================================
  const blId = 'game-bl1';
  const blCover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/729040/header.jpg';
  await insertGame(
    blId,
    729040,
    'Borderlands Game of the Year Enhanced',
    'Looter-shooter cooperativo con logros acumulables de nivel, habilidades de clase, arenas y 4 expansiones incluidas en el juego base.',
    blCover,
    '2019-04-03'
  );
  await insertDlc('dlc-bl1-1', blId, null, 'The Zombie Island of Dr. Ned (Integrado)', 1, 1);
  await insertDlc('dlc-bl1-2', blId, null, "Mad Moxxi's Underdome Riot (Integrado)", 1, 1);
  await insertDlc('dlc-bl1-3', blId, null, 'The Secret Armory of General Knoxx (Integrado)', 1, 1);
  await insertDlc('dlc-bl1-4', blId, null, "Claptrap's New Robot Revolution (Integrado)", 1, 1);

  await seedGameAchievements(blId, 'bl1', blCover);

  const blGuideId = 'guide-bl1-1';
  const blVerId = 'gver-bl1-1';
  const blSrcId = 'src-bl1-1';
  await insertGuide(blGuideId, blId, collabId, 'Guía 100% Completa: Campaña + 4 Expansiones (80 logros)', 'Enhanced 1.1');
  await insertGuideVer(blVerId, blGuideId, collabId, modId);
  await insertSource(blSrcId, blVerId, 'https://borderlands.fandom.com/wiki/Borderlands_achievements', 'Borderlands Wiki - GOTY Enhanced Achievements', 'Equipo Logroteca');

  await populateBorderlandsGuide(db, blVerId, blSrcId);

  // =========================================================================
  // 4. ARK: SURVIVAL ASCENDED (2399830) — 32 logros reales + advertencia cruzada
  // =========================================================================
  const arkId = 'game-ark';
  const arkCover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2399830/header.jpg';
  await insertGame(
    arkId,
    2399830,
    'ARK: Survival Ascended',
    'Supervivencia con dinosaurios donde los logros dependen de jefes, notas de explorador, ascensión y configuración de servidor/partida.',
    arkCover,
    '2023-10-25'
  );

  await seedGameAchievements(arkId, 'ark', arkCover);

  const arkGuideId = 'guide-ark-1';
  const arkVerId = 'gver-ark-1';
  const arkSrcId = 'src-ark-1';
  await insertGuide(arkGuideId, arkId, collabId, 'Guía 100% Completa: The Island, Cuevas, Guardianes y Ascensión (32 logros)', 'UE5.4');
  await insertGuideVer(arkVerId, arkGuideId, collabId, modId);
  await insertSource(arkSrcId, arkVerId, 'https://ark.wiki.gg/wiki/Achievements', 'ARK Wiki - Achievements & Bosses', 'Equipo Logroteca');

  await populateStructuredGuide(db, arkId, arkVerId, arkSrcId, ARK_ACTIVITIES, ARK_DEPS, ARK_WARNINGS);

  // Biblioteca inicial de demostración para CazadorDemo
  await db.execute(
    `INSERT INTO user_games (id, user_id, game_id, status, added_at, started_at)
     VALUES ('ug-demo-1', ?, ?, 'playing', ?, ?)`,
    [playerId, fnvId, now, now]
  );

  if (fnvAchIds.length > 0) {
    await db.execute(
      `INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
       VALUES ('ap-demo-1', ?, ?, 'unlocked', ?, 'manual', ?)`,
      [playerId, fnvAchIds[0], now, now]
    );
  }

  await db.execute(
    `INSERT INTO guide_contributions (id, guide_id, user_id, contribution_type, proposed_content, status, submitted_at)
     VALUES (?, ?, ?, 'warning', ?, 'pending', ?)`,
    [
      'contrib-demo-1',
      fnvGuideId,
      collabId,
      JSON.stringify({
        activityId: 'act-fnv-2',
        title: 'Advertencia de reputación en The Tops',
        description: 'Evita atacar a miembros de la RNC antes de recibir el indulto al salir del casino The Tops.',
        sourceUrl: 'https://fallout.fandom.com/wiki/Render_Unto_Caesar',
      }),
      now,
    ]
  );

  await db.execute(
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, created_at)
     VALUES (?, ?, 'seed_initialized', 'system', 'logroteca', '{"pilotGames":4,"achievements":231}', ?)`,
    [crypto.randomUUID(), modId, now]
  );
}
