import crypto from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

export function seedDatabase(db: DatabaseSync): void {
  const existingGames = db.prepare('SELECT COUNT(*) as count FROM games').get() as { count: number };
  if (existingGames.count > 0) {
    return;
  }

  const now = new Date().toISOString();

  // Usuarios iniciales: jugador demo, colaborador y moderador
  const playerId = 'usr-player-demo';
  const modId = 'usr-mod-demo';
  const collabId = 'usr-collab-demo';

  const insertUser = db.prepare(`
    INSERT INTO users (id, username, email, password_hash, auth_provider, role, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'local', ?, 'active', ?, ?)
  `);
  const insertPrefs = db.prepare(`
    INSERT INTO user_preferences (user_id, spoiler_mode, optimizer_weights, language, theme)
    VALUES (?, ?, ?, 'es', 'dark')
  `);

  insertUser.run(playerId, 'CazadorDemo', 'jugador@logroteca.dev', hashPassword('Logroteca2026!'), 'user', now, now);
  insertPrefs.run(playerId, 'hide', JSON.stringify({ time: 1, playthroughs: 30, repetition: 10, spoilers: 20, difficulty: 5 }));

  insertUser.run(collabId, 'GuiaColaborador', 'colaborador@logroteca.dev', hashPassword('Colaborador2026!'), 'collaborator', now, now);
  insertPrefs.run(collabId, 'show', JSON.stringify({ time: 1, playthroughs: 30, repetition: 10, spoilers: 5, difficulty: 5 }));

  insertUser.run(modId, 'ModeradorLogroteca', 'moderador@logroteca.dev', hashPassword('Moderador2026!'), 'moderator', now, now);
  insertPrefs.run(modId, 'show', JSON.stringify({ time: 1, playthroughs: 30, repetition: 10, spoilers: 5, difficulty: 5 }));

  const insertGame = db.prepare(`
    INSERT INTO games (id, steam_app_id, title, description, cover_url, release_date, platform, catalog_status)
    VALUES (?, ?, ?, ?, ?, ?, 'Steam (Windows)', 'published')
  `);
  const insertDlc = db.prepare(`
    INSERT INTO game_dlc (id, game_id, steam_app_id, title, is_required)
    VALUES (?, ?, ?, ?, ?)
  `);
  const insertAch = db.prepare(`
    INSERT INTO achievements (id, game_id, api_name, title, description, icon_url, hidden)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const insertGuide = db.prepare(`
    INSERT INTO guides (id, game_id, creator_id, title, language, game_version, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, 'es', ?, 'published', ?, ?)
  `);
  const insertGuideVer = db.prepare(`
    INSERT INTO guide_versions (id, guide_id, version_number, change_summary, editor_id, reviewed_by, published_at, status)
    VALUES (?, ?, 1, 'Versión inicial verificada para juego piloto', ?, ?, ?, 'published')
  `);
  const insertSource = db.prepare(`
    INSERT INTO guide_sources (id, guide_version_id, url, source_title, author_name, license_note, verified_at, source_type)
    VALUES (?, ?, ?, ?, ?, 'Referencia documentada con atribución', ?, 'community')
  `);
  const insertAct = db.prepare(`
    INSERT INTO activities (id, guide_version_id, title, description, sequence_hint, estimated_minutes, spoiler_level, activity_type, difficulty, requires_extra_playthrough, is_repeatable)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertActAch = db.prepare(`
    INSERT INTO activity_achievements (activity_id, achievement_id) VALUES (?, ?)
  `);
  const insertDep = db.prepare(`
    INSERT INTO activity_dependencies (activity_id, prerequisite_activity_id, dependency_type, rationale)
    VALUES (?, ?, ?, ?)
  `);
  const insertWarn = db.prepare(`
    INSERT INTO activity_warnings (id, activity_id, warning_type, severity, description, consequence, source_id, confidence, verified_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  // =========================================================================
  // 1. FALLOUT: NEW VEGAS (22380)
  // =========================================================================
  const fnvId = 'game-fnv';
  insertGame.run(
    fnvId,
    22380,
    'Fallout: New Vegas',
    'RPG de mundo abierto en el Yermo de Mojave donde las decisiones de facción definen múltiples finales y logros mutuamente excluyentes.',
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/header.jpg',
    '2010-10-19'
  );
  insertDlc.run('dlc-fnv-1', fnvId, 72730, 'Dead Money', 1);
  insertDlc.run('dlc-fnv-2', fnvId, 72740, 'Honest Hearts', 1);
  insertDlc.run('dlc-fnv-3', fnvId, 72750, 'Old World Blues', 1);
  insertDlc.run('dlc-fnv-4', fnvId, 72760, 'Lonesome Road', 1);

  const fnvAchs = [
    ['ach-fnv-1', 'FNV_AIN_T_THAT', '¿No es eso una patada en la cabeza?', 'Completa "¿No es eso una patada en la cabeza?".', 0],
    ['ach-fnv-2', 'FNV_RING_A_DING', '¡Ring-a-Ding-Ding!', 'Completa "¡Ring-a-Ding-Ding!" en el Strip de New Vegas.', 0],
    ['ach-fnv-3', 'FNV_EUREKA', '¡Eureka!', 'Completa la batalla de la Presa Hoover del lado de la RNC.', 1],
    ['ach-fnv-4', 'FNV_VENI_VIDI', 'Veni, Vidi, Vici', 'Completa la batalla de la Presa Hoover del lado de la Legión de César.', 1],
    ['ach-fnv-5', 'FNV_ALL_OR_NOTHING', 'Todo o nada', 'Completa la batalla de la Presa Hoover del lado del Sr. House.', 1],
    ['ach-fnv-6', 'FNV_NO_GODS', 'Ni dioses ni amos', 'Completa la batalla de la Presa Hoover con Yes Man (ruta independiente).', 1],
    ['ach-fnv-7', 'FNV_HARDCORE', 'Modo Difícil (Hardcore)', 'Completa el juego de principio a fin con el modo Hardcore activado.', 0],
  ] as const;

  for (const [id, api, title, desc, hidden] of fnvAchs) {
    insertAch.run(id, fnvId, api, title, desc, 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/header.jpg', hidden);
  }

  const fnvGuideId = 'guide-fnv-1';
  const fnvVerId = 'gver-fnv-1';
  const fnvSrcId = 'src-fnv-1';
  insertGuide.run(fnvGuideId, fnvId, collabId, 'Ruta 100% con guardado estratégico de facciones (Mojave + Hardcore)', '1.4.0.525', now, now);
  insertGuideVer.run(fnvVerId, fnvGuideId, collabId, modId, now);
  insertSource.run(fnvSrcId, fnvVerId, 'https://fallout.fandom.com/wiki/Fallout:_New_Vegas_achievements', 'Fallout Wiki - Achievements & Faction Cutoffs', 'Equipo Logroteca', now);

  insertAct.run('act-fnv-1', fnvVerId, 'Activar Modo Hardcore al salir de casa de Doc Mitchell', 'Selecciona "Sí" al salir de Goodsprings y no lo desactives hasta ver los créditos finales.', 1, 25, 'none', 'missable', 2, 0, 0);
  insertAct.run('act-fnv-2', fnvVerId, 'Llegar al Strip y completar ¡Ring-a-Ding-Ding!', 'Sigue la pista de Benny hasta The Tops; al salir recibirás indultos de RNC y Legión.', 2, 120, 'mild', 'story', 2, 0, 0);
  insertAct.run('act-fnv-3', fnvVerId, 'Crear guardado maestro antes del punto de no retorno de facciones', 'Antes de avanzar demasiado en "Para la República (Parte 2)", "César te llama" o "La Casa siempre gana III", crea un guardado separado.', 3, 15, 'mild', 'missable', 1, 0, 0);
  insertAct.run('act-fnv-4', fnvVerId, 'Final Independiente (Yes Man) + Hardcore', 'Completa "Comodín" y la Presa Hoover para desbloquear Ni dioses ni amos y Hardcore en la misma partida.', 4, 90, 'major', 'story', 3, 0, 0);
  insertAct.run('act-fnv-5', fnvVerId, 'Recargar guardado maestro: Finales RNC, Legión y Sr. House', 'Carga el guardado maestro del paso 3 para completar las ramas excluyentes sin empezar desde cero.', 5, 180, 'major', 'missable', 3, 1, 1);

  insertActAch.run('act-fnv-1', 'ach-fnv-1');
  insertActAch.run('act-fnv-1', 'ach-fnv-7');
  insertActAch.run('act-fnv-2', 'ach-fnv-2');
  insertActAch.run('act-fnv-4', 'ach-fnv-6');
  insertActAch.run('act-fnv-4', 'ach-fnv-7');
  insertActAch.run('act-fnv-5', 'ach-fnv-3');
  insertActAch.run('act-fnv-5', 'ach-fnv-4');
  insertActAch.run('act-fnv-5', 'ach-fnv-5');

  insertDep.run('act-fnv-2', 'act-fnv-1', 'hard', 'El modo Hardcore debe estar activo desde Goodsprings para contar.');
  insertDep.run('act-fnv-3', 'act-fnv-2', 'hard', 'Los indultos de facción ocurren tras ¡Ring-a-Ding-Ding!.');
  insertDep.run('act-fnv-4', 'act-fnv-3', 'hard', 'Asegura el guardado maestro antes de cerrar las demás facciones.');
  insertDep.run('act-fnv-5', 'act-fnv-3', 'hard', 'Requiere el guardado previo al punto de no retorno.');

  insertWarn.run('warn-fnv-1', 'act-fnv-1', 'missable', 'critical', 'Si desactivas el modo Hardcore aunque sea un segundo, perderás el logro para toda la partida.', 'Tendrás que iniciar una nueva campaña completa.', fnvSrcId, 'high', now);
  insertWarn.run('warn-fnv-2', 'act-fnv-3', 'point_of_no_return', 'critical', 'Avanzar en misiones de una facción vuelve hostiles a las demás ("No pises al oso" / "Cuidado con la ira de César").', 'Bloquea 3 de los 4 logros de final en esa partida.', fnvSrcId, 'high', now);

  // =========================================================================
  // 2. RESIDENT EVIL 2 REMAKE (883710)
  // =========================================================================
  const re2Id = 'game-re2';
  insertGame.run(
    re2Id,
    883710,
    'Resident Evil 2',
    'Survival horror con campañas paralelas de Leon y Claire, rangos por tiempo, coleccionables y desafíos sin curación ni baúl.',
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/header.jpg',
    '2019-01-25'
  );
  insertDlc.run('dlc-re2-1', re2Id, 920560, 'The Ghost Survivors', 0);

  const re2Achs = [
    ['ach-re2-1', 'RE2_LEON_S', 'Leon "S." Kennedy', 'Completa la historia de Leon con rango S.', 0],
    ['ach-re2-2', 'RE2_CLAIRE_S', 'Una heroína con todas las letras', 'Completa la historia de Claire con rango S.', 0],
    ['ach-re2-3', 'RE2_FRUGALIST', 'Frugalista', 'Completa el juego sin usar ningún objeto curativo.', 0],
    ['ach-re2-4', 'RE2_MINIMALIST', 'Minimalista', 'Completa el juego sin abrir el baúl de objetos.', 0],
    ['ach-re2-5', 'RE2_LORE_EXPLORER', 'Ratón de biblioteca', 'Lee todos los archivos del juego.', 0],
    ['ach-re2-6', 'RE2_RACCOON', 'Exterminio total', 'Destruye todos los Mr. Raccoon.', 0],
  ] as const;

  for (const [id, api, title, desc, hidden] of re2Achs) {
    insertAch.run(id, re2Id, api, title, desc, 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/header.jpg', hidden);
  }

  const re2GuideId = 'guide-re2-1';
  const re2VerId = 'gver-re2-1';
  const re2SrcId = 'src-re2-1';
  insertGuide.run(re2GuideId, re2Id, collabId, 'Plan de 3 vueltas: Coleccionables + Rango S + Desafíos', 'Build 2023-DX12', now, now);
  insertGuideVer.run(re2VerId, re2GuideId, collabId, modId, now);
  insertSource.run(re2SrcId, re2VerId, 'https://residentevil.fandom.com/wiki/Resident_Evil_2_(2019)_achievements', 'RE2 Remake Achievement & S-Rank Requirements', 'Equipo Logroteca', now);

  insertAct.run('act-re2-1', re2VerId, 'Leon A (Estándar): Archivos y Mr. Raccoon', 'Primera pasada tranquila explorando toda la comisaría, alcantarillas y laboratorio.', 1, 240, 'mild', 'collectible', 2, 0, 0);
  insertAct.run('act-re2-2', re2VerId, 'Claire B (2º Escenario): Archivos exclusivos y Rango S', 'Recoge los archivos propios de Claire/2º escenario manteniendo tiempo menor a 3:00h para Rango S.', 2, 160, 'major', 'story', 3, 1, 0);
  insertAct.run('act-re2-3', re2VerId, 'Leon A (Asistido): Frugalista + Minimalista + Rango S', 'En dificultad Asistido la salud regenera parcialmente; evita el baúl y objetos curativos.', 3, 130, 'none', 'challenge', 4, 1, 0);

  insertActAch.run('act-re2-1', 'ach-re2-5');
  insertActAch.run('act-re2-1', 'ach-re2-6');
  insertActAch.run('act-re2-2', 'ach-re2-2');
  insertActAch.run('act-re2-2', 'ach-re2-5');
  insertActAch.run('act-re2-3', 'ach-re2-1');
  insertActAch.run('act-re2-3', 'ach-re2-3');
  insertActAch.run('act-re2-3', 'ach-re2-4');

  insertDep.run('act-re2-2', 'act-re2-1', 'hard', 'Desbloquea el 2º escenario tras completar Leon A.');
  insertDep.run('act-re2-3', 'act-re2-1', 'recommended', 'Conocer el mapa en la primera vuelta facilita no abrir el baúl.');

  insertWarn.run('warn-re2-1', 'act-re2-1', 'point_of_no_return', 'high', 'Al tomar el teleférico al laboratorio NEST no podrás regresar a la comisaría ni alcantarillas.', 'Archivos o Mr. Raccoon omitidos obligan a cargar guardado previo.', re2SrcId, 'high', now);
  insertWarn.run('warn-re2-2', 'act-re2-3', 'missable', 'high', 'Las hierbas azules solas no curan salud, pero las mezclas con roja/verde sí invalidan Frugalista.', 'Invalida el logro Frugalista en esa vuelta.', re2SrcId, 'high', now);

  // =========================================================================
  // 3. BORDERLANDS GOTY ENHANCED (729040)
  // =========================================================================
  const blId = 'game-bl1';
  insertGame.run(
    blId,
    729040,
    'Borderlands GOTY Enhanced',
    'Looter-shooter cooperativo con logros acumulables de nivel, habilidades de clase, arenas y 4 expansiones incluidas.',
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/729040/header.jpg',
    '2019-04-03'
  );
  insertDlc.run('dlc-bl1-1', blId, 729041, 'The Zombie Island of Dr. Ned', 1);
  insertDlc.run('dlc-bl1-2', blId, 729042, "Mad Moxxi's Underdome Riot", 1);
  insertDlc.run('dlc-bl1-3', blId, 729043, 'The Secret Armory of General Knoxx', 1);
  insertDlc.run('dlc-bl1-4', blId, 729044, "Claptrap's New Robot Revolution", 1);

  const blAchs = [
    ['ach-bl-1', 'BL_LEVEL_50', 'Ding! Campeón', 'Alcanza el nivel 50.', 0],
    ['ach-bl-2', 'BL_CRAWAMERAX', 'Vencer al invencible', 'Derrota a Crawmerax el Invencible (DLC General Knoxx).', 0],
    ['ach-bl-3', 'BL_UNDERDOME', 'Gran torneo de Moxxi', 'Completa los 3 coliseos largos en Underdome Riot.', 0],
    ['ach-bl-4', 'BL_MADE_IN_FYRESTONE', 'Hecho en Fyrestone', 'Completa todas las misiones en Arid Badlands.', 0],
  ] as const;

  for (const [id, api, title, desc, hidden] of blAchs) {
    insertAch.run(id, blId, api, title, desc, 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/729040/header.jpg', hidden);
  }

  const blGuideId = 'guide-bl1-1';
  const blVerId = 'gver-bl1-1';
  const blSrcId = 'src-bl1-1';
  insertGuide.run(blGuideId, blId, collabId, 'Progresión Campaña + DLC Knoxx y Underdome', 'Enhanced 1.1', now, now);
  insertGuideVer.run(blVerId, blGuideId, collabId, modId, now);
  insertSource.run(blSrcId, blVerId, 'https://borderlands.fandom.com/wiki/Borderlands_achievements', 'Borderlands Wiki - GOTY Enhanced Achievements', 'Equipo Logroteca', now);

  insertAct.run('act-bl-1', blVerId, 'Completar misiones de Arid Badlands y campaña principal', 'Limpia todas las misiones secundarias de Fyrestone para Hecho en Fyrestone.', 1, 210, 'none', 'story', 2, 0, 0);
  insertAct.run('act-bl-2', blVerId, 'Subir a nivel 50-61 en Recorrido 2 + DLC Knoxx', 'Escala experiencia rápidamente en The Secret Armory of General Knoxx.', 2, 180, 'mild', 'dlc', 3, 1, 0);
  insertAct.run('act-bl-3', blVerId, 'Derrotar a Crawmerax el Invencible', 'Requiere nivel alto y equipo elemental o estrategia en el borde de la arena.', 3, 45, 'none', 'challenge', 5, 0, 1);
  insertAct.run('act-bl-4', blVerId, 'Coliseos largos de Mad Moxxi Underdome', 'Completa las 20 rondas de cada coliseo largo.', 4, 240, 'none', 'farm', 3, 0, 1);

  insertActAch.run('act-bl-1', 'ach-bl-4');
  insertActAch.run('act-bl-2', 'ach-bl-1');
  insertActAch.run('act-bl-3', 'ach-bl-2');
  insertActAch.run('act-bl-4', 'ach-bl-3');

  insertDep.run('act-bl-2', 'act-bl-1', 'hard', 'Necesitas nivel suficiente de la campaña base antes de escalar en Knoxx.');
  insertDep.run('act-bl-3', 'act-bl-2', 'hard', 'Crawmerax escala por encima del nivel 61.');

  insertWarn.run('warn-bl-1', 'act-bl-2', 'buggy', 'medium', 'En el DLC de General Knoxx la misión "Super-Marcus Sweep" puede buguearse si entras a la armería fuera de objetivo.', 'Bloquea el progreso de la misión en ese recorrido.', blSrcId, 'high', now);

  // =========================================================================
  // 4. ARK: SURVIVAL ASCENDED (2399830)
  // =========================================================================
  const arkId = 'game-ark';
  insertGame.run(
    arkId,
    2399830,
    'ARK: Survival Ascended',
    'Supervivencia con dinosaurios donde los logros dependen de jefes, notas de explorador, ascensión y configuración de servidor/partida.',
    'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2399830/header.jpg',
    '2023-10-25'
  );

  const arkAchs = [
    ['ach-ark-1', 'ARK_FIRST_DINO', 'Tu primer dinosaurio', 'Domestica tu primera criatura.', 0],
    ['ach-ark-2', 'ARK_BETA_ASCENSION', 'Ascensión Beta', 'Supera la Cueva Tek y derrota al Supervisor en dificultad Beta.', 1],
    ['ach-ark-3', 'ARK_EXPLORER_NOTES', 'Explorador perfecto', 'Encuentra el 100% de las notas de explorador en The Island.', 0],
  ] as const;

  for (const [id, api, title, desc, hidden] of arkAchs) {
    insertAch.run(id, arkId, api, title, desc, 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2399830/header.jpg', hidden);
  }

  const arkGuideId = 'guide-ark-1';
  const arkVerId = 'gver-ark-1';
  const arkSrcId = 'src-ark-1';
  insertGuide.run(arkGuideId, arkId, collabId, 'The Island: Domesticación, Notas y Ascensión', 'UE5.4', now, now);
  insertGuideVer.run(arkVerId, arkGuideId, collabId, modId, now);
  insertSource.run(arkSrcId, arkVerId, 'https://ark.wiki.gg/wiki/Achievements', 'ARK Wiki - Achievements & Bosses', 'Equipo Logroteca', now);

  insertAct.run('act-ark-1', arkVerId, 'Supervivencia inicial y primera domesticación', 'Recolecta bayas/narcoberries y domestica un Parasaurio o Triceratops.', 1, 40, 'none', 'story', 1, 0, 0);
  insertAct.run('act-ark-2', arkVerId, 'Recolección de Notas de Explorador en The Island', 'Recorre ruinas y cuevas con montura voladora para completar las notas.', 2, 180, 'mild', 'collectible', 3, 0, 0);
  insertAct.run('act-ark-3', arkVerId, 'Derrotar guardianes y completar Cueva Tek (Ascensión Beta)', 'Obtén trofeos Alfa/Beta de Broodmother, Megapithecus y Dragon antes de abrir la Cueva Tek.', 3, 300, 'major', 'challenge', 5, 0, 0);

  insertActAch.run('act-ark-1', 'ach-ark-1');
  insertActAch.run('act-ark-2', 'ach-ark-3');
  insertActAch.run('act-ark-3', 'ach-ark-2');

  insertDep.run('act-ark-2', 'act-ark-1', 'recommended', 'Tener monturas agiliza las notas de explorador.');
  insertDep.run('act-ark-3', 'act-ark-1', 'hard', 'Requiere ejército de criaturas criadas y artefactos de cuevas.');

  insertWarn.run('warn-ark-1', 'act-ark-3', 'point_of_no_return', 'high', 'Al entrar en la Cueva Tek hay un temporizador estricto; si mueres dentro pierdes el equipo y criaturas no rescatadas.', 'Pérdida de inventario y dinos de combate.', arkSrcId, 'high', now);

  // Biblioteca inicial de demostración para CazadorDemo
  db.prepare(`
    INSERT INTO user_games (id, user_id, game_id, status, added_at, started_at)
    VALUES ('ug-demo-1', ?, ?, 'playing', ?, ?)
  `).run(playerId, fnvId, now, now);

  db.prepare(`
    INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
    VALUES ('ap-demo-1', ?, 'ach-fnv-1', 'unlocked', ?, 'manual', ?)
  `).run(playerId, now, now);

  // Aporte comunitario pendiente de ejemplo para probar el flujo de moderación
  db.prepare(`
    INSERT INTO guide_contributions (id, guide_id, user_id, contribution_type, proposed_content, status, submitted_at)
    VALUES (?, ?, ?, 'warning', ?, 'pending', ?)
  `).run(
    'contrib-demo-1',
    fnvGuideId,
    collabId,
    JSON.stringify({
      activityId: 'act-fnv-2',
      title: 'Advertencia de reputación en The Tops',
      description: 'Evita atacar a miembros de la RNC antes de recibir el indulto al salir del casino The Tops.',
      sourceUrl: 'https://fallout.fandom.com/wiki/Render_Unto_Caesar',
    }),
    now
  );

  db.prepare(`
    INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, created_at)
    VALUES (?, ?, 'seed_initialized', 'system', 'logroteca', '{"pilotGames":4}', ?)
  `).run(crypto.randomUUID(), modId, now);
}
