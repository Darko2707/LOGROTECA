import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './auth.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const VERIFIED_DATE = '2026-12-29T00:00:00.000Z';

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

export function seedDatabase(db: DatabaseSync): void {
  const existingGames = db.prepare('SELECT COUNT(*) as count FROM games').get() as { count: number };
  if (existingGames.count > 0) {
    return;
  }

  const now = new Date().toISOString();
  const steamData = loadSteamAchievements();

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
    INSERT INTO game_dlc (id, game_id, steam_app_id, title, is_required, is_included_in_base)
    VALUES (?, ?, ?, ?, ?, ?)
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
    VALUES (?, ?, 1, 'Versión inicial auditada contra Steam y guías verificadas', ?, ?, ?, 'published')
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

  const seedGameAchievements = (gameId: string, prefix: string, coverUrl: string): string[] => {
    const entries = steamData[gameId]?.achievements ?? [];
    const createdIds: string[] = [];
    for (const ach of entries) {
      const id = `ach-${prefix}-${ach.apiName}`;
      insertAch.run(
        id,
        gameId,
        ach.apiName,
        ach.title,
        ach.description,
        ach.iconUrl ?? coverUrl,
        ach.hidden ?? 0
      );
      createdIds.push(id);
    }
    return createdIds;
  };

  // =========================================================================
  // 1. FALLOUT: NEW VEGAS (22380) — 75 logros reales + 5 DLCs
  // =========================================================================
  const fnvId = 'game-fnv';
  const fnvCover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/22380/header.jpg';
  insertGame.run(
    fnvId,
    22380,
    'Fallout: New Vegas',
    'RPG de mundo abierto en el Yermo de Mojave donde las decisiones de facción definen múltiples finales y logros mutuamente excluyentes.',
    fnvCover,
    '2010-10-19'
  );
  insertDlc.run('dlc-fnv-1', fnvId, 72730, 'Dead Money', 1, 0);
  insertDlc.run('dlc-fnv-2', fnvId, 72740, 'Honest Hearts', 1, 0);
  insertDlc.run('dlc-fnv-3', fnvId, 72750, 'Old World Blues', 1, 0);
  insertDlc.run('dlc-fnv-4', fnvId, 72760, 'Lonesome Road', 1, 0);
  insertDlc.run('dlc-fnv-5', fnvId, 22470, "Gun Runners' Arsenal", 1, 0);

  const fnvAchIds = seedGameAchievements(fnvId, 'fnv', fnvCover);

  const fnvGuideId = 'guide-fnv-1';
  const fnvVerId = 'gver-fnv-1';
  const fnvSrcId = 'src-fnv-1';
  insertGuide.run(fnvGuideId, fnvId, collabId, 'Ruta 100% con guardado estratégico de facciones (Mojave + Hardcore)', '1.4.0.525', now, now);
  insertGuideVer.run(fnvVerId, fnvGuideId, collabId, modId, VERIFIED_DATE);
  insertSource.run(fnvSrcId, fnvVerId, 'https://fallout.fandom.com/wiki/Fallout:_New_Vegas_achievements', 'Fallout Wiki - Achievements & Faction Cutoffs', 'Equipo Logroteca', VERIFIED_DATE);

  insertAct.run('act-fnv-1', fnvVerId, 'Activar Modo Hardcore al salir de casa de Doc Mitchell', 'Selecciona "Sí" al salir de Goodsprings y no lo desactives hasta ver los créditos finales.', 1, 25, 'none', 'missable', 2, 0, 0);
  insertAct.run('act-fnv-2', fnvVerId, 'Llegar al Strip y completar ¡Ring-a-Ding-Ding!', 'Sigue la pista de Benny hasta The Tops; al salir recibirás indultos de RNC y Legión.', 2, 120, 'mild', 'story', 2, 0, 0);
  insertAct.run('act-fnv-3', fnvVerId, 'Crear guardado maestro antes del punto de no retorno de facciones', 'Antes de avanzar demasiado en "Para la República (Parte 2)", "César te llama" o "La Casa siempre gana IV", crea un guardado separado.', 3, 15, 'mild', 'missable', 1, 0, 0);
  insertAct.run('act-fnv-4', fnvVerId, 'Final Independiente (Yes Man) + Hardcore', 'Completa "Comodín" y la Presa Hoover para desbloquear el final independiente y Hardcore en la misma partida.', 4, 90, 'major', 'story', 3, 0, 0);
  insertAct.run('act-fnv-5', fnvVerId, 'Recargar guardado maestro: Finales RNC, Legión y Sr. House', 'Carga el guardado maestro del paso 3 para completar las ramas excluyentes sin empezar desde cero.', 5, 180, 'major', 'missable', 3, 1, 1);

  if (fnvAchIds.length >= 6) {
    insertActAch.run('act-fnv-1', fnvAchIds[0]);
    insertActAch.run('act-fnv-2', fnvAchIds[1]);
    insertActAch.run('act-fnv-3', fnvAchIds[2]);
    insertActAch.run('act-fnv-4', fnvAchIds[3]);
    insertActAch.run('act-fnv-5', fnvAchIds[4]);
    insertActAch.run('act-fnv-5', fnvAchIds[5]);
  }

  insertDep.run('act-fnv-2', 'act-fnv-1', 'hard', 'El modo Hardcore debe estar activo desde Goodsprings para contar.');
  insertDep.run('act-fnv-3', 'act-fnv-2', 'hard', 'Los indultos de facción ocurren tras ¡Ring-a-Ding-Ding!.');
  insertDep.run('act-fnv-4', 'act-fnv-3', 'hard', 'Asegura el guardado maestro antes de cerrar las demás facciones.');
  insertDep.run('act-fnv-5', 'act-fnv-3', 'hard', 'Requiere el guardado previo al punto de no retorno.');

  insertWarn.run('warn-fnv-1', 'act-fnv-1', 'missable', 'critical', 'Si desactivas el modo Hardcore aunque sea un segundo, perderás el logro para toda la partida.', 'Tendrás que iniciar una nueva campaña completa.', fnvSrcId, 'high', VERIFIED_DATE);
  insertWarn.run('warn-fnv-2', 'act-fnv-3', 'point_of_no_return', 'critical', 'Avanzar en misiones de una facción vuelve hostiles a las demás ("Don\'t Tread on the Bear!" / "Beware the Wrath of Caesar!").', 'Bloquea 3 de los 4 logros de final en esa partida.', fnvSrcId, 'high', VERIFIED_DATE);

  // =========================================================================
  // 2. RESIDENT EVIL 2 (883710) — 44 logros reales + actividades separadas
  // =========================================================================
  const re2Id = 'game-re2';
  const re2Cover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/883710/header.jpg';
  insertGame.run(
    re2Id,
    883710,
    'Resident Evil 2',
    'Survival horror con campañas paralelas de Leon y Claire, rangos por tiempo, coleccionables y desafíos sin curación ni baúl.',
    re2Cover,
    '2019-01-25'
  );
  // The Ghost Survivors fue actualización gratuita integrada en los 44 logros base (steam_app_id = NULL)
  insertDlc.run('dlc-re2-1', re2Id, null, 'The Ghost Survivors (Actualización gratuita)', 1, 1);

  const re2AchIds = seedGameAchievements(re2Id, 're2', re2Cover);

  const re2GuideId = 'guide-re2-1';
  const re2VerId = 'gver-re2-1';
  const re2SrcId = 'src-re2-1';
  insertGuide.run(re2GuideId, re2Id, collabId, 'Plan de 4 vueltas: Coleccionables + Rango S (Estándar/Hardcore) + Desafíos (Asistido)', 'Build 2023-DX12', now, now);
  insertGuideVer.run(re2VerId, re2GuideId, collabId, modId, VERIFIED_DATE);
  insertSource.run(re2SrcId, re2VerId, 'https://residentevil.fandom.com/wiki/Resident_Evil_2_(2019)_achievements', 'RE2 Remake Achievement & S-Rank Requirements', 'Equipo Logroteca', VERIFIED_DATE);

  insertAct.run('act-re2-1', re2VerId, 'Leon A (Estándar): Archivos y Mr. Raccoon', 'Primera pasada explorando toda la comisaría, alcantarillas y laboratorio antes del punto de no retorno.', 1, 240, 'mild', 'collectible', 2, 0, 0);
  insertAct.run('act-re2-2', re2VerId, 'Claire B (2º Escenario - Estándar): Archivos exclusivos y Rango S', 'Recoge los archivos propios de Claire/2º escenario completando en menos de 3:00h (Estándar) para Rango S.', 2, 160, 'major', 'story', 3, 1, 0);
  insertAct.run('act-re2-3', re2VerId, 'Leon A (Estándar o Hardcore): Rango S', 'Completa la campaña de Leon en dificultad Estándar (<3:30h) o Hardcore (<2:00h) usando baúl y curación libremente. Nota: Rango S no está disponible en Asistido.', 3, 140, 'none', 'challenge', 3, 1, 0);
  insertAct.run('act-re2-4', re2VerId, 'Leon A (Asistido): Frugalista + Minimalista', 'En dificultad Asistido la salud regenera parcialmente; completa la partida sin abrir el baúl ni consumir ningún objeto curativo.', 4, 130, 'none', 'challenge', 4, 1, 0);

  if (re2AchIds.length >= 6) {
    insertActAch.run('act-re2-1', re2AchIds[0]);
    insertActAch.run('act-re2-2', re2AchIds[1]);
    insertActAch.run('act-re2-3', re2AchIds[2]);
    insertActAch.run('act-re2-4', re2AchIds[3]);
    insertActAch.run('act-re2-4', re2AchIds[4]);
  }

  insertDep.run('act-re2-2', 'act-re2-1', 'hard', 'Desbloquea el 2º escenario tras completar Leon A.');
  insertDep.run('act-re2-3', 'act-re2-1', 'recommended', 'Conocer las rutas agiliza el tiempo para Rango S.');
  insertDep.run('act-re2-4', 'act-re2-1', 'recommended', 'Conocer el mapa evita abrir el baúl por error en Minimalista.');

  insertWarn.run('warn-re2-1', 'act-re2-1', 'point_of_no_return', 'high', 'Al tomar el teleférico al laboratorio NEST no podrás regresar a la comisaría ni alcantarillas.', 'Archivos o Mr. Raccoon omitidos obligan a cargar guardado previo.', re2SrcId, 'high', VERIFIED_DATE);
  insertWarn.run('warn-re2-2', 'act-re2-4', 'missable', 'critical', 'Cualquier objeto curativo invalida Frugalista: no consumas hierbas verdes, rojas, azules (ni siquiera solas), mezclas ni sprays de primeros auxilios.', 'Invalida el logro Frugalista durante toda esa partida.', re2SrcId, 'high', VERIFIED_DATE);

  // =========================================================================
  // 3. BORDERLANDS GAME OF THE YEAR ENHANCED (729040) — 80 logros reales
  // =========================================================================
  const blId = 'game-bl1';
  const blCover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/729040/header.jpg';
  insertGame.run(
    blId,
    729040,
    'Borderlands Game of the Year Enhanced',
    'Looter-shooter cooperativo con logros acumulables de nivel, habilidades de clase, arenas y 4 expansiones incluidas en el juego base.',
    blCover,
    '2019-04-03'
  );
  // En Steam AppID 729040 no tiene AppIDs de DLC separados: las 4 expansiones vienen integradas
  insertDlc.run('dlc-bl1-1', blId, null, 'The Zombie Island of Dr. Ned (Integrado)', 1, 1);
  insertDlc.run('dlc-bl1-2', blId, null, "Mad Moxxi's Underdome Riot (Integrado)", 1, 1);
  insertDlc.run('dlc-bl1-3', blId, null, 'The Secret Armory of General Knoxx (Integrado)', 1, 1);
  insertDlc.run('dlc-bl1-4', blId, null, "Claptrap's New Robot Revolution (Integrado)", 1, 1);

  const blAchIds = seedGameAchievements(blId, 'bl1', blCover);

  const blGuideId = 'guide-bl1-1';
  const blVerId = 'gver-bl1-1';
  const blSrcId = 'src-bl1-1';
  insertGuide.run(blGuideId, blId, collabId, 'Progresión Campaña + DLC Knoxx y Underdome', 'Enhanced 1.1', now, now);
  insertGuideVer.run(blVerId, blGuideId, collabId, modId, VERIFIED_DATE);
  insertSource.run(blSrcId, blVerId, 'https://borderlands.fandom.com/wiki/Borderlands_achievements', 'Borderlands Wiki - GOTY Enhanced Achievements', 'Equipo Logroteca', VERIFIED_DATE);

  insertAct.run('act-bl-1', blVerId, 'Completar misiones de Arid Badlands y campaña principal', 'Limpia todas las misiones secundarias de Fyrestone para Hecho en Fyrestone.', 1, 210, 'none', 'story', 2, 0, 0);
  insertAct.run('act-bl-2', blVerId, 'Subir a nivel 50-61 en Recorrido 2 + DLC Knoxx', 'Escala experiencia rápidamente en The Secret Armory of General Knoxx.', 2, 180, 'mild', 'dlc', 3, 1, 0);
  insertAct.run('act-bl-3', blVerId, 'Derrotar a Crawmerax el Invencible', 'Requiere nivel alto y equipo elemental o estrategia en el borde de la arena.', 3, 45, 'none', 'challenge', 5, 0, 1);
  insertAct.run('act-bl-4', blVerId, 'Coliseos largos de Mad Moxxi Underdome', 'Completa las 20 rondas de cada coliseo largo.', 4, 240, 'none', 'farm', 3, 0, 1);

  if (blAchIds.length >= 4) {
    insertActAch.run('act-bl-1', blAchIds[0]);
    insertActAch.run('act-bl-2', blAchIds[1]);
    insertActAch.run('act-bl-3', blAchIds[2]);
    insertActAch.run('act-bl-4', blAchIds[3]);
  }

  insertDep.run('act-bl-2', 'act-bl-1', 'hard', 'Necesitas nivel suficiente de la campaña base antes de escalar en Knoxx.');
  insertDep.run('act-bl-3', 'act-bl-2', 'hard', 'Crawmerax escala por encima del nivel 61.');

  insertWarn.run('warn-bl-1', 'act-bl-2', 'buggy', 'medium', 'En el DLC de General Knoxx la misión "Super-Marcus Sweep" puede bloquear la puerta de la armería si se completan objetivos fuera de orden o en co-op.', 'Bloquea el progreso de la misión en ese recorrido.', blSrcId, 'high', VERIFIED_DATE);

  // =========================================================================
  // 4. ARK: SURVIVAL ASCENDED (2399830) — 32 logros reales + advertencia cruzada
  // =========================================================================
  const arkId = 'game-ark';
  const arkCover = 'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/2399830/header.jpg';
  insertGame.run(
    arkId,
    2399830,
    'ARK: Survival Ascended',
    'Supervivencia con dinosaurios donde los logros dependen de jefes, notas de explorador, ascensión y configuración de servidor/partida.',
    arkCover,
    '2023-10-25'
  );

  const arkAchIds = seedGameAchievements(arkId, 'ark', arkCover);

  const arkGuideId = 'guide-ark-1';
  const arkVerId = 'gver-ark-1';
  const arkSrcId = 'src-ark-1';
  insertGuide.run(arkGuideId, arkId, collabId, 'The Island: Domesticación, Notas y Ascensión', 'UE5.4', now, now);
  insertGuideVer.run(arkVerId, arkGuideId, collabId, modId, VERIFIED_DATE);
  insertSource.run(arkSrcId, arkVerId, 'https://ark.wiki.gg/wiki/Achievements', 'ARK Wiki - Achievements & Bosses', 'Equipo Logroteca', VERIFIED_DATE);

  insertAct.run('act-ark-1', arkVerId, 'Supervivencia inicial y primera domesticación', 'Recolecta bayas/narcoberries y domestica un Parasaurio o Triceratops.', 1, 40, 'none', 'story', 1, 0, 0);
  insertAct.run('act-ark-2', arkVerId, 'Recolección de Notas de Explorador en The Island (superficie y cuevas)', 'Recorre ruinas y cuevas con montura voladora; las últimas notas se completan al entrar en la Cueva Tek.', 2, 180, 'mild', 'collectible', 3, 0, 0);
  insertAct.run('act-ark-3', arkVerId, 'Derrotar guardianes, recoger notas finales en Cueva Tek y completar Ascensión Beta', 'Obtén trofeos de Broodmother, Megapithecus y Dragon, recoge las notas internas de la Cueva Tek/entrada al Overseer y derrota al jefe.', 3, 300, 'major', 'challenge', 5, 0, 0);

  if (arkAchIds.length >= 3) {
    insertActAch.run('act-ark-1', arkAchIds[0]);
    insertActAch.run('act-ark-2', arkAchIds[1]);
    insertActAch.run('act-ark-3', arkAchIds[2]);
  }

  insertDep.run('act-ark-2', 'act-ark-1', 'recommended', 'Tener monturas agiliza las notas de explorador.');
  insertDep.run('act-ark-3', 'act-ark-2', 'recommended', 'Completa las notas de superficie y cuevas antes de iniciar la Cueva Tek para cerrar el 100% de notas dentro.');

  insertWarn.run('warn-ark-2', 'act-ark-2', 'missable', 'high', 'Las últimas Notas de Explorador de The Island están dentro de la Cueva Tek y junto a la entrada a la arena del Overseer.', 'No podrás alcanzar el 100% de notas sin entrar en la Cueva Tek (act-ark-3).', arkSrcId, 'high', VERIFIED_DATE);
  insertWarn.run('warn-ark-1', 'act-ark-3', 'point_of_no_return', 'high', 'Al entrar en la Cueva Tek hay un temporizador estricto; si mueres dentro pierdes el equipo y criaturas no rescatadas.', 'Pérdida de inventario y dinos de combate.', arkSrcId, 'high', VERIFIED_DATE);

  // Biblioteca inicial de demostración para CazadorDemo
  db.prepare(`
    INSERT INTO user_games (id, user_id, game_id, status, added_at, started_at)
    VALUES ('ug-demo-1', ?, ?, 'playing', ?, ?)
  `).run(playerId, fnvId, now, now);

  if (fnvAchIds.length > 0) {
    db.prepare(`
      INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
      VALUES ('ap-demo-1', ?, ?, 'unlocked', ?, 'manual', ?)
    `).run(playerId, fnvAchIds[0], now, now);
  }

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
    VALUES (?, ?, 'seed_initialized', 'system', 'logroteca', '{"pilotGames":4,"achievements":231}', ?)
  `).run(crypto.randomUUID(), modId, now);
}
