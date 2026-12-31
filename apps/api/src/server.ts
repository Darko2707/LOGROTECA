import crypto from 'node:crypto';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import Fastify from 'fastify';
import cors from '@fastify/cors';
import {
  generateRoute,
  type ActivityDependencyEdge,
  type ActivityNode,
  type OptimizerWeights,
  type SpoilerLevel,
  type WarningSeverity,
  type WarningType,
} from '@logroteca/route-engine';
import { createDatabase } from './db.ts';
import { seedDatabase } from './seed.ts';
import { getOptionalUser, hashPassword, requireAuth, signToken, verifyPassword } from './auth.ts';

export interface BuildAppOptions {
  db?: DatabaseSync;
  dbPath?: string;
}

export async function buildApp(options: BuildAppOptions = {}) {
  const db = options.db ?? createDatabase(options.dbPath);
  seedDatabase(db);

  const app = Fastify({ logger: false });
  await app.register(cors, { origin: true });

  const logAudit = (
    actorId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Record<string, unknown> = {}
  ) => {
    db.prepare(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      actorId,
      action,
      entityType,
      entityId,
      JSON.stringify(metadata),
      new Date().toISOString()
    );
  };

  app.get('/health', async () => {
    return { ok: true, service: 'logroteca-api', timestamp: new Date().toISOString() };
  });

  // =========================================================================
  // AUTH & PREFERENCES
  // =========================================================================
  app.post<{ Body: { username: string; email: string; password: string } }>(
    '/auth/register',
    async (request, reply) => {
      const { username, email, password } = request.body ?? {};
      if (!username || !email || !password || password.length < 6) {
        return reply.code(400).send({
          error: 'Se requiere username, email válido y contraseña de al menos 6 caracteres.',
        });
      }

      const normalizedEmail = email.trim().toLowerCase();
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
      if (existing) {
        return reply.code(409).send({ error: 'El correo ya está registrado en Logroteca.' });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, username, email, password_hash, auth_provider, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'local', 'user', 'active', ?, ?)`
      ).run(id, username.trim(), normalizedEmail, hashPassword(password), now, now);

      db.prepare(
        `INSERT INTO user_preferences (user_id, spoiler_mode, optimizer_weights, language, theme)
         VALUES (?, 'hide', '{"time":1,"playthroughs":30,"repetition":10,"spoilers":15,"difficulty":5}', 'es', 'dark')`
      ).run(id);

      const user = { id, username: username.trim(), email: normalizedEmail, role: 'user' };
      logAudit(id, 'user_registered', 'user', id);
      return reply.code(201).send({ token: signToken(user), user });
    }
  );

  app.post<{ Body: { email: string; password: string } }>('/auth/login', async (request, reply) => {
    const { email, password } = request.body ?? {};
    if (!email || !password) {
      return reply.code(400).send({ error: 'Correo y contraseña requeridos.' });
    }

    const row = db
      .prepare('SELECT id, username, email, password_hash, role, status FROM users WHERE email = ?')
      .get(email.trim().toLowerCase()) as
      | {
          id: string;
          username: string;
          email: string;
          password_hash: string;
          role: string;
          status: string;
        }
      | undefined;

    if (!row || row.status !== 'active' || !verifyPassword(password, row.password_hash)) {
      return reply.code(401).send({ error: 'Credenciales inválidas.' });
    }

    const user = { id: row.id, username: row.username, email: row.email, role: row.role };
    return { token: signToken(user), user };
  });

  app.get('/me', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const prefs = db
      .prepare('SELECT spoiler_mode, optimizer_weights, language, theme FROM user_preferences WHERE user_id = ?')
      .get(authUser.id) as
      | { spoiler_mode: string; optimizer_weights: string; language: string; theme: string }
      | undefined;

    const steam = db
      .prepare('SELECT steam_id, persona_name, linked_at, sync_status, last_sync_at FROM steam_accounts WHERE user_id = ?')
      .get(authUser.id);

    return {
      user: authUser,
      preferences: prefs
        ? {
            spoilerMode: prefs.spoiler_mode,
            optimizerWeights: JSON.parse(prefs.optimizer_weights),
            language: prefs.language,
            theme: prefs.theme,
          }
        : null,
      steamAccount: steam ?? null,
    };
  });

  app.patch<{ Body: { spoilerMode?: 'hide' | 'show' | 'on_demand'; optimizerWeights?: Partial<OptimizerWeights> } }>(
    '/me/preferences',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const current = db
        .prepare('SELECT spoiler_mode, optimizer_weights FROM user_preferences WHERE user_id = ?')
        .get(authUser.id) as { spoiler_mode: string; optimizer_weights: string } | undefined;

      const nextSpoiler = request.body?.spoilerMode ?? current?.spoiler_mode ?? 'hide';
      const currentWeights = current ? JSON.parse(current.optimizer_weights) : {};
      const nextWeights = { ...currentWeights, ...(request.body?.optimizerWeights ?? {}) };

      db.prepare(
        `UPDATE user_preferences SET spoiler_mode = ?, optimizer_weights = ? WHERE user_id = ?`
      ).run(nextSpoiler, JSON.stringify(nextWeights), authUser.id);

      return { spoilerMode: nextSpoiler, optimizerWeights: nextWeights };
    }
  );

  // =========================================================================
  // STEAM OPTIONAL LINK & SYNC (RF-06, RF-07, RF-23, RN-04)
  // =========================================================================
  app.post<{ Body: { steamId: string; personaName?: string } }>(
    '/me/steam/link',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const steamId = request.body?.steamId?.trim();
      if (!steamId || !/^\d{17}$/.test(steamId)) {
        return reply.code(400).send({
          error: 'SteamID64 inválido. Debe ser un identificador numérico de 17 dígitos (nunca ingreses tu contraseña de Steam).',
        });
      }

      const now = new Date().toISOString();
      const existing = db.prepare('SELECT id FROM steam_accounts WHERE user_id = ?').get(authUser.id) as
        | { id: string }
        | undefined;

      if (existing) {
        db.prepare(
          'UPDATE steam_accounts SET steam_id = ?, persona_name = ?, sync_status = ?, linked_at = ? WHERE user_id = ?'
        ).run(steamId, request.body?.personaName?.trim() ?? `Steam_${steamId.slice(-4)}`, 'linked', now, authUser.id);
      } else {
        db.prepare(
          `INSERT INTO steam_accounts (id, user_id, steam_id, persona_name, linked_at, sync_status)
           VALUES (?, ?, ?, ?, ?, 'linked')`
        ).run(crypto.randomUUID(), authUser.id, steamId, request.body?.personaName?.trim() ?? `Steam_${steamId.slice(-4)}`, now);
      }

      logAudit(authUser.id, 'steam_linked', 'steam_account', steamId);
      return { ok: true, steamId, linkedAt: now };
    }
  );

  app.post<{ Body: { gameId?: string; unlockedApiNames?: string[] } }>(
    '/me/steam/sync',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const steam = db.prepare('SELECT id, steam_id FROM steam_accounts WHERE user_id = ?').get(authUser.id) as
        | { id: string; steam_id: string }
        | undefined;

      if (!steam) {
        return reply.code(400).send({ error: 'No tienes una cuenta de Steam vinculada.' });
      }

      const now = new Date().toISOString();
      const apiKey = process.env.STEAM_WEB_API_KEY;
      let importedCount = 0;
      const discrepancies: string[] = [];

      const targetGames = request.body?.gameId
        ? (db
            .prepare('SELECT id, steam_app_id, title FROM games WHERE id = ?')
            .all(request.body.gameId) as Array<{ id: string; steam_app_id: number; title: string }>)
        : (db
            .prepare("SELECT id, steam_app_id, title FROM games WHERE catalog_status = 'published'")
            .all() as Array<{ id: string; steam_app_id: number; title: string }>);

      for (const game of targetGames) {
        const unlockedApiNames = new Set<string>(
          request.body?.gameId === game.id ? (request.body?.unlockedApiNames ?? []) : []
        );

        if (apiKey) {
          try {
            const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v0001/?appid=${game.steam_app_id}&key=${apiKey}&steamid=${steam.steam_id}`;
            const res = await fetch(url);
            if (res.ok) {
              const data = (await res.json()) as {
                playerstats?: {
                  success?: boolean;
                  error?: string;
                  achievements?: Array<{ apiname: string; achieved: number }>;
                };
              };
              if (data.playerstats?.success === false) {
                discrepancies.push(
                  `${game.title}: Steam devolvió "${data.playerstats.error ?? 'Perfil privado o juego sin estadísticas'}".`
                );
              } else {
                for (const ach of data.playerstats?.achievements ?? []) {
                  if (ach.achieved === 1) unlockedApiNames.add(ach.apiname);
                }
              }
            }
          } catch {
            discrepancies.push(`${game.title}: No se pudo conectar con Steam Web API; se conservó el progreso manual.`);
          }
        }

        if (unlockedApiNames.size > 0) {
          const gameAchievements = db
            .prepare('SELECT id, api_name, title FROM achievements WHERE game_id = ?')
            .all(game.id) as Array<{ id: string; api_name: string; title: string }>;

          for (const ach of gameAchievements) {
            if (!unlockedApiNames.has(ach.api_name)) continue;
            const existingProg = db
              .prepare('SELECT id, status, source FROM achievement_progress WHERE user_id = ? AND achievement_id = ?')
              .get(authUser.id, ach.id) as { id: string; status: string; source: string } | undefined;

            // RN-04: No sobrescribir silenciosamente datos manuales
            if (existingProg?.source === 'manual') {
              if (existingProg.status === 'locked') {
                discrepancies.push(
                  `"${ach.title}" aparece desbloqueado en Steam pero marcado pendiente manualmente; se conservó tu registro manual.`
                );
              }
              continue;
            }

            if (!existingProg) {
              db.prepare(
                `INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
                 VALUES (?, ?, ?, 'unlocked', ?, 'steam', ?)`
              ).run(crypto.randomUUID(), authUser.id, ach.id, now, now);
              importedCount++;
            } else if (existingProg.status !== 'unlocked') {
              db.prepare(
                `UPDATE achievement_progress SET status = 'unlocked', unlocked_at = ?, source = 'steam', updated_at = ? WHERE id = ?`
              ).run(now, now, existingProg.id);
              importedCount++;
            }
          }
        }
      }

      db.prepare('UPDATE steam_accounts SET sync_status = ?, last_sync_at = ? WHERE user_id = ?').run(
        'synced',
        now,
        authUser.id
      );

      logAudit(authUser.id, 'steam_synced', 'steam_account', steam.steam_id, { importedCount });
      return {
        ok: true,
        lastSyncAt: now,
        importedCount,
        discrepancies,
        note: apiKey
          ? 'Sincronización ejecutada contra Steam Web API.'
          : 'Modo sin clave STEAM_WEB_API_KEY: el seguimiento manual permanece activo y funcional.',
      };
    }
  );

  app.delete('/me/steam', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    db.prepare('DELETE FROM steam_accounts WHERE user_id = ?').run(authUser.id);
    logAudit(authUser.id, 'steam_unlinked', 'user', authUser.id);
    return { ok: true, message: 'Cuenta de Steam desvinculada. Tu progreso manual se conserva intacto.' };
  });

  // =========================================================================
  // CATALOG & GAME DETAILS (RF-01, RF-02, RF-04, RF-21)
  // =========================================================================
  app.get<{ Querystring: { q?: string } }>('/games', async (request) => {
    const q = request.query?.q?.trim() ?? '';
    const rows = q
      ? (db
          .prepare(
            `SELECT g.*,
              (SELECT COUNT(*) FROM achievements a WHERE a.game_id = g.id) as achievement_count,
              (SELECT COUNT(*) FROM guides gu WHERE gu.game_id = g.id AND gu.status = 'published') as guide_count
             FROM games g
             WHERE g.catalog_status = 'published' AND (g.title LIKE ? OR CAST(g.steam_app_id AS TEXT) = ?)
             ORDER BY g.title ASC`
          )
          .all(`%${q}%`, q) as Array<Record<string, unknown>>)
      : (db
          .prepare(
            `SELECT g.*,
              (SELECT COUNT(*) FROM achievements a WHERE a.game_id = g.id) as achievement_count,
              (SELECT COUNT(*) FROM guides gu WHERE gu.game_id = g.id AND gu.status = 'published') as guide_count
             FROM games g
             WHERE g.catalog_status = 'published'
             ORDER BY g.title ASC`
          )
          .all() as Array<Record<string, unknown>>);

    return { games: rows };
  });

  app.get<{ Params: { id: string } }>('/games/:id', async (request, reply) => {
    const authUser = getOptionalUser(request, db);
    const game = db.prepare('SELECT * FROM games WHERE id = ?').get(request.params.id);
    if (!game) {
      return reply.code(404).send({ error: 'Juego no encontrado en el catálogo de Logroteca.' });
    }

    const dlcs = db.prepare('SELECT * FROM game_dlc WHERE game_id = ?').all(request.params.id);
    const achievements = db
      .prepare('SELECT * FROM achievements WHERE game_id = ? ORDER BY title ASC')
      .all(request.params.id) as Array<Record<string, unknown>>;

    let progressMap = new Map<string, { status: string; source: string; unlocked_at: string | null }>();
    let inLibrary = false;
    let libraryStatus: string | null = null;

    if (authUser) {
      const ug = db
        .prepare('SELECT status FROM user_games WHERE user_id = ? AND game_id = ?')
        .get(authUser.id, request.params.id) as { status: string } | undefined;
      if (ug) {
        inLibrary = true;
        libraryStatus = ug.status;
      }

      const progRows = db
        .prepare(
          `SELECT ap.achievement_id, ap.status, ap.source, ap.unlocked_at
           FROM achievement_progress ap
           JOIN achievements a ON a.id = ap.achievement_id
           WHERE ap.user_id = ? AND a.game_id = ?`
        )
        .all(authUser.id, request.params.id) as Array<{
        achievement_id: string;
        status: string;
        source: string;
        unlocked_at: string | null;
      }>;

      for (const p of progRows) {
        progressMap.set(p.achievement_id, {
          status: p.status,
          source: p.source,
          unlocked_at: p.unlocked_at,
        });
      }
    }

    const enrichedAchievements = achievements.map((a) => {
      const prog = progressMap.get(a.id as string);
      return {
        ...a,
        userStatus: prog?.status ?? 'locked',
        source: prog?.source ?? 'manual',
        unlockedAt: prog?.unlocked_at ?? null,
      };
    });

    const guides = db
      .prepare(
        `SELECT g.*, u.username as creator_name,
          (SELECT gv.id FROM guide_versions gv WHERE gv.guide_id = g.id AND gv.status = 'published' ORDER BY gv.version_number DESC LIMIT 1) as latest_version_id,
          (SELECT gv.version_number FROM guide_versions gv WHERE gv.guide_id = g.id AND gv.status = 'published' ORDER BY gv.version_number DESC LIMIT 1) as version_number
         FROM guides g
         JOIN users u ON u.id = g.creator_id
         WHERE g.game_id = ? AND g.status = 'published'`
      )
      .all(request.params.id);

    let steamAccount: { steamId: string; lastSyncAt: string | null } | null = null;
    if (authUser) {
      const steamRow = db
        .prepare('SELECT steam_id, last_sync_at FROM steam_accounts WHERE user_id = ?')
        .get(authUser.id) as { steam_id: string; last_sync_at: string | null } | undefined;
      if (steamRow) {
        steamAccount = { steamId: steamRow.steam_id, lastSyncAt: steamRow.last_sync_at };
      }
    }

    return {
      game,
      dlcs,
      achievements: enrichedAchievements,
      guides,
      library: { inLibrary, status: libraryStatus },
      steamAccount,
    };
  });

  // =========================================================================
  // PERSONAL LIBRARY & MANUAL ACHIEVEMENT PROGRESS (RF-03, RF-05)
  // =========================================================================
  app.get('/me/library', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const rows = db
      .prepare(
        `SELECT ug.*, g.title, g.steam_app_id, g.cover_url, g.platform,
          (SELECT COUNT(*) FROM achievements a WHERE a.game_id = g.id) as total_achievements,
          (SELECT COUNT(*) FROM achievement_progress ap
           JOIN achievements a ON a.id = ap.achievement_id
           WHERE ap.user_id = ug.user_id AND a.game_id = g.id AND ap.status = 'unlocked') as unlocked_achievements
         FROM user_games ug
         JOIN games g ON g.id = ug.game_id
         WHERE ug.user_id = ?
         ORDER BY ug.added_at DESC`
      )
      .all(authUser.id);

    return { library: rows };
  });

  app.post<{ Params: { gameId: string }; Body: { status?: 'planning' | 'playing' | 'completed' } }>(
    '/me/library/:gameId',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const game = db.prepare('SELECT id FROM games WHERE id = ?').get(request.params.gameId);
      if (!game) return reply.code(404).send({ error: 'Juego no encontrado.' });

      const existing = db
        .prepare('SELECT id FROM user_games WHERE user_id = ? AND game_id = ?')
        .get(authUser.id, request.params.gameId) as { id: string } | undefined;

      const status = request.body?.status ?? 'planning';
      const now = new Date().toISOString();

      if (existing) {
        db.prepare('UPDATE user_games SET status = ? WHERE id = ?').run(status, existing.id);
        return { ok: true, id: existing.id, status, deduplicated: true };
      }

      const id = crypto.randomUUID();
      db.prepare(
        `INSERT INTO user_games (id, user_id, game_id, status, added_at, started_at)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).run(id, authUser.id, request.params.gameId, status, now, status === 'playing' ? now : null);

      return reply.code(201).send({ ok: true, id, status });
    }
  );

  app.delete<{ Params: { gameId: string } }>('/me/library/:gameId', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    db.prepare('DELETE FROM user_games WHERE user_id = ? AND game_id = ?').run(
      authUser.id,
      request.params.gameId
    );
    return { ok: true };
  });

  app.put<{ Params: { achievementId: string }; Body: { status: 'locked' | 'unlocked' } }>(
    '/me/achievements/:achievementId',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const ach = db.prepare('SELECT id FROM achievements WHERE id = ?').get(request.params.achievementId);
      if (!ach) return reply.code(404).send({ error: 'Logro no encontrado.' });

      const status = request.body?.status === 'unlocked' ? 'unlocked' : 'locked';
      const now = new Date().toISOString();
      const existing = db
        .prepare('SELECT id FROM achievement_progress WHERE user_id = ? AND achievement_id = ?')
        .get(authUser.id, request.params.achievementId) as { id: string } | undefined;

      if (existing) {
        db.prepare(
          `UPDATE achievement_progress SET status = ?, unlocked_at = ?, source = 'manual', updated_at = ? WHERE id = ?`
        ).run(status, status === 'unlocked' ? now : null, now, existing.id);
      } else {
        db.prepare(
          `INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
           VALUES (?, ?, ?, ?, ?, 'manual', ?)`
        ).run(crypto.randomUUID(), authUser.id, request.params.achievementId, status, status === 'unlocked' ? now : null, now);
      }

      return { ok: true, achievementId: request.params.achievementId, status, source: 'manual', updatedAt: now };
    }
  );

  // =========================================================================
  // GUIDES & VERSIONS (RF-08, RF-09, RF-10, RF-11, RF-20)
  // =========================================================================
  app.get<{ Params: { id: string } }>('/guides/:id', async (request, reply) => {
    const guide = db
      .prepare(
        `SELECT g.*, u.username as creator_name
         FROM guides g JOIN users u ON u.id = g.creator_id
         WHERE g.id = ? AND g.status = 'published'`
      )
      .get(request.params.id) as Record<string, unknown> | undefined;

    if (!guide) {
      return reply.code(404).send({ error: 'Guía no encontrada o no publicada.' });
    }

    const version = db
      .prepare(
        `SELECT gv.*, e.username as editor_name, r.username as reviewer_name
         FROM guide_versions gv
         JOIN users e ON e.id = gv.editor_id
         LEFT JOIN users r ON r.id = gv.reviewed_by
         WHERE gv.guide_id = ? AND gv.status = 'published'
         ORDER BY gv.version_number DESC LIMIT 1`
      )
      .get(request.params.id) as Record<string, unknown> | undefined;

    if (!version) {
      return reply.code(404).send({ error: 'No hay versión publicada para esta guía.' });
    }

    const sources = db
      .prepare('SELECT * FROM guide_sources WHERE guide_version_id = ?')
      .all(version.id as string);

    const activities = db
      .prepare('SELECT * FROM activities WHERE guide_version_id = ? ORDER BY sequence_hint ASC')
      .all(version.id as string) as Array<Record<string, unknown>>;

    const dependencies = db
      .prepare(
        `SELECT d.* FROM activity_dependencies d
         JOIN activities a ON a.id = d.activity_id
         WHERE a.guide_version_id = ?`
      )
      .all(version.id as string);

    const enrichedActivities = activities.map((act) => {
      const achs = db
        .prepare(
          `SELECT a.* FROM achievements a
           JOIN activity_achievements aa ON aa.achievement_id = a.id
           WHERE aa.activity_id = ?`
        )
        .all(act.id as string);

      const warnings = db
        .prepare(
          `SELECT w.*, s.source_title, s.url as source_url
           FROM activity_warnings w
           LEFT JOIN guide_sources s ON s.id = w.source_id
           WHERE w.activity_id = ?`
        )
        .all(act.id as string);

      return { ...act, achievements: achs, warnings };
    });

    return {
      guide,
      version,
      sources,
      activities: enrichedActivities,
      dependencies,
    };
  });

  app.get<{ Params: { id: string } }>('/guides/:id/versions', async (request) => {
    const versions = db
      .prepare(
        `SELECT gv.*, e.username as editor_name, r.username as reviewer_name
         FROM guide_versions gv
         JOIN users e ON e.id = gv.editor_id
         LEFT JOIN users r ON r.id = gv.reviewed_by
         WHERE gv.guide_id = ?
         ORDER BY gv.version_number DESC`
      )
      .all(request.params.id);
    return { versions };
  });

  // =========================================================================
  // ROUTES & OPTIMIZER (RF-13, RF-14, RF-15, RF-16)
  // =========================================================================
  app.post<{
    Body: {
      gameId: string;
      guideId?: string;
      title?: string;
      targetAchievementIds?: string[];
      weights?: Partial<OptimizerWeights>;
      avoidSpoilers?: boolean;
      save?: boolean;
    };
  }>('/routes/generate', async (request, reply) => {
    const authUser = getOptionalUser(request, db);
    const { gameId, guideId, targetAchievementIds = [], weights, avoidSpoilers, save = true } =
      request.body ?? {};

    if (!gameId) {
      return reply.code(400).send({ error: 'Debes indicar gameId para generar una ruta.' });
    }

    const guideRow = (guideId
      ? db
          .prepare(`SELECT id FROM guides WHERE id = ? AND game_id = ? AND status = 'published'`)
          .get(guideId, gameId)
      : db
          .prepare(`SELECT id FROM guides WHERE game_id = ? AND status = 'published' LIMIT 1`)
          .get(gameId)) as { id: string } | undefined;

    if (!guideRow) {
      return reply.code(404).send({ error: 'No hay guía publicada disponible para este juego.' });
    }

    const versionRow = db
      .prepare(
        `SELECT id FROM guide_versions WHERE guide_id = ? AND status = 'published' ORDER BY version_number DESC LIMIT 1`
      )
      .get(guideRow.id) as { id: string } | undefined;

    if (!versionRow) {
      return reply.code(404).send({ error: 'No hay versión publicada de la guía.' });
    }

    const rawActivities = db
      .prepare('SELECT * FROM activities WHERE guide_version_id = ? ORDER BY sequence_hint ASC')
      .all(versionRow.id) as Array<Record<string, unknown>>;

    const activityNodes: ActivityNode[] = rawActivities.map((act) => {
      const achs = db
        .prepare('SELECT achievement_id FROM activity_achievements WHERE activity_id = ?')
        .all(act.id as string) as Array<{ achievement_id: string }>;

      const warns = db
        .prepare(
          `SELECT w.*, s.source_title FROM activity_warnings w
           LEFT JOIN guide_sources s ON s.id = w.source_id
           WHERE w.activity_id = ?`
        )
        .all(act.id as string) as Array<Record<string, unknown>>;

      const rawSubsteps = db
        .prepare(
          `SELECT id, instruction, achievement_ids FROM activity_substeps
           WHERE activity_id = ? ORDER BY step_order ASC`
        )
        .all(act.id as string) as Array<{ id: string; instruction: string; achievement_ids: string }>;

      return {
        id: act.id as string,
        title: act.title as string,
        description: act.description as string,
        sequenceHint: act.sequence_hint as number,
        estimatedMinutes: act.estimated_minutes as number,
        spoilerLevel: act.spoiler_level as SpoilerLevel,
        activityType: act.activity_type as ActivityNode['activityType'],
        difficulty: (act.difficulty as number) ?? 2,
        requiresExtraPlaythrough: Boolean(act.requires_extra_playthrough),
        isRepeatable: Boolean(act.is_repeatable),
        achievementIds: achs.map((a) => a.achievement_id),
        substeps: rawSubsteps.map((sub) => ({
          id: sub.id,
          instruction: sub.instruction,
          achievementIds: JSON.parse(sub.achievement_ids || '[]') as string[],
        })),
        warnings: warns.map((w) => ({
          id: w.id as string,
          warningType: w.warning_type as WarningType,
          severity: w.severity as WarningSeverity,
          description: w.description as string,
          consequence: (w.consequence as string) ?? undefined,
          sourceTitle: (w.source_title as string) ?? undefined,
          confidence: (w.confidence as string) ?? undefined,
        })),
      };
    });

    const rawDeps = db
      .prepare(
        `SELECT d.* FROM activity_dependencies d
         JOIN activities a ON a.id = d.activity_id
         WHERE a.guide_version_id = ?`
      )
      .all(versionRow.id) as Array<Record<string, unknown>>;

    const dependencies: ActivityDependencyEdge[] = rawDeps.map((d) => ({
      activityId: d.activity_id as string,
      prerequisiteActivityId: d.prerequisite_activity_id as string,
      dependencyType: d.dependency_type as 'hard' | 'recommended',
      rationale: (d.rationale as string) ?? undefined,
    }));

    let completedAchievementIds: string[] = [];
    if (authUser) {
      const completedRows = db
        .prepare(
          `SELECT ap.achievement_id FROM achievement_progress ap
           JOIN achievements a ON a.id = ap.achievement_id
           WHERE ap.user_id = ? AND a.game_id = ? AND ap.status = 'unlocked'`
        )
        .all(authUser.id, gameId) as Array<{ achievement_id: string }>;
      completedAchievementIds = completedRows.map((r) => r.achievement_id);
    }

    const achTitleRows = db
      .prepare('SELECT id, title FROM achievements WHERE game_id = ?')
      .all(gameId) as Array<{ id: string; title: string }>;
    const achievementTitles: Record<string, string> = {};
    for (const row of achTitleRows) {
      achievementTitles[row.id] = row.title;
    }

    const result = generateRoute({
      activities: activityNodes,
      dependencies,
      targetAchievementIds,
      completedAchievementIds,
      achievementTitles,
      weights,
      avoidSpoilers,
    });

    if (!result.ok) {
      return reply.code(422).send({ error: 'No se pudo calcular la ruta.', details: result.errors });
    }

    let savedRouteId: string | null = null;
    if (authUser && save && result.steps.length > 0) {
      savedRouteId = crypto.randomUUID();
      const now = new Date().toISOString();
      const routeTitle =
        request.body?.title?.trim() ||
        `Ruta personalizada (${new Date().toLocaleDateString('es-MX')})`;

      db.prepare(
        `INSERT INTO routes (id, user_id, game_id, guide_version_id, title, objective, weights_config, estimated_minutes, tradeoffs, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        savedRouteId,
        authUser.id,
        gameId,
        versionRow.id,
        routeTitle,
        targetAchievementIds.length > 0
          ? `${targetAchievementIds.length} logro(s) objetivo`
          : 'Completismo total pendiente',
        JSON.stringify(weights ?? {}),
        result.cost.totalMinutes,
        JSON.stringify(result.tradeoffs),
        now
      );

      const insertStep = db.prepare(
        `INSERT INTO route_steps (id, route_id, activity_id, step_order, status, rationale, actionable_steps)
         VALUES (?, ?, ?, ?, 'pending', ?, ?)`
      );
      for (const step of result.steps) {
        insertStep.run(
          crypto.randomUUID(),
          savedRouteId,
          step.activity.id,
          step.stepOrder,
          step.rationale,
          JSON.stringify(step.actionableSteps)
        );
      }
    }

    return { ...result, savedRouteId };
  });

  app.get('/me/routes', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const routes = db
      .prepare(
        `SELECT r.*, g.title as game_title,
          (SELECT COUNT(*) FROM route_steps rs WHERE rs.route_id = r.id) as total_steps,
          (SELECT COUNT(*) FROM route_steps rs WHERE rs.route_id = r.id AND rs.status = 'completed') as completed_steps
         FROM routes r
         JOIN games g ON g.id = r.game_id
         WHERE r.user_id = ?
         ORDER BY r.created_at DESC`
      )
      .all(authUser.id);

    return { routes };
  });

  app.get<{ Params: { id: string } }>('/me/routes/:id', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const route = db
      .prepare(
        `SELECT r.*, g.title as game_title
         FROM routes r JOIN games g ON g.id = r.game_id
         WHERE r.id = ? AND r.user_id = ?`
      )
      .get(request.params.id, authUser.id);

    if (!route) return reply.code(404).send({ error: 'Ruta no encontrada.' });

    const steps = db
      .prepare(
        `SELECT rs.*, a.title, a.description, a.estimated_minutes, a.spoiler_level, a.activity_type
         FROM route_steps rs
         JOIN activities a ON a.id = rs.activity_id
         WHERE rs.route_id = ?
         ORDER BY rs.step_order ASC`
      )
      .all(request.params.id) as Array<Record<string, unknown>>;

    const enrichedSteps = steps.map((s) => {
      const warnings = db
        .prepare('SELECT * FROM activity_warnings WHERE activity_id = ?')
        .all(s.activity_id as string);
      const parsedActionable = JSON.parse((s.actionable_steps as string) || '[]') as string[];
      const actionableSteps =
        parsedActionable.length > 0
          ? parsedActionable
          : ((s.description as string) ?? '')
              .split('\n')
              .map((l) => l.trim())
              .filter(Boolean);
      return { ...s, actionableSteps, warnings };
    });

    return { route, steps: enrichedSteps };
  });

  app.patch<{
    Params: { routeId: string; stepId: string };
    Body: { status: 'pending' | 'in_progress' | 'completed' | 'skipped' };
  }>('/me/routes/:routeId/steps/:stepId', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const route = db
      .prepare('SELECT id FROM routes WHERE id = ? AND user_id = ?')
      .get(request.params.routeId, authUser.id);
    if (!route) return reply.code(404).send({ error: 'Ruta no encontrada o sin permisos.' });

    const allowed = new Set(['pending', 'in_progress', 'completed', 'skipped']);
    if (!allowed.has(request.body?.status)) {
      return reply.code(400).send({ error: 'Estado de paso inválido.' });
    }

    const res = db
      .prepare('UPDATE route_steps SET status = ? WHERE id = ? AND route_id = ?')
      .run(request.body.status, request.params.stepId, request.params.routeId);

    if (res.changes === 0) {
      return reply.code(404).send({ error: 'Paso de ruta no encontrado.' });
    }

    return { ok: true, stepId: request.params.stepId, status: request.body.status };
  });

  const deleteRouteHandler = async (
    request: { params: { id: string } } & Parameters<typeof requireAuth>[0],
    reply: Parameters<typeof requireAuth>[1]
  ) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const existing = db
      .prepare('SELECT id, user_id FROM routes WHERE id = ?')
      .get(request.params.id) as { id: string; user_id: string } | undefined;

    if (!existing) {
      return reply.code(404).send({ error: 'Ruta no encontrada.' });
    }
    if (existing.user_id !== authUser.id) {
      return reply.code(403).send({ error: 'No tienes permisos para eliminar esta ruta.' });
    }

    db.prepare('DELETE FROM route_steps WHERE route_id = ?').run(existing.id);
    db.prepare('DELETE FROM routes WHERE id = ? AND user_id = ?').run(existing.id, authUser.id);
    logAudit(authUser.id, 'route_deleted', 'route', existing.id);
    return { ok: true, id: existing.id };
  };

  app.delete<{ Params: { id: string } }>('/routes/:id', deleteRouteHandler);
  app.delete<{ Params: { id: string } }>('/me/routes/:id', deleteRouteHandler);

  // =========================================================================
  // PERSONAL NOTES (RF-17)
  // =========================================================================
  app.get<{ Querystring: { gameId?: string } }>('/me/notes', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const rows = request.query?.gameId
      ? db
          .prepare(
            `SELECT n.*, g.title as game_title FROM user_notes n
             JOIN games g ON g.id = n.game_id
             WHERE n.user_id = ? AND n.game_id = ?
             ORDER BY n.updated_at DESC`
          )
          .all(authUser.id, request.query.gameId)
      : db
          .prepare(
            `SELECT n.*, g.title as game_title FROM user_notes n
             JOIN games g ON g.id = n.game_id
             WHERE n.user_id = ?
             ORDER BY n.updated_at DESC`
          )
          .all(authUser.id);

    return { notes: rows };
  });

  app.post<{ Body: { gameId: string; activityId?: string; content: string } }>(
    '/me/notes',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const { gameId, activityId, content } = request.body ?? {};
      if (!gameId || !content?.trim()) {
        return reply.code(400).send({ error: 'Se requiere gameId y contenido para la nota.' });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO user_notes (id, user_id, game_id, activity_id, content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(id, authUser.id, gameId, activityId ?? null, content.trim(), now, now);

      return reply.code(201).send({ id, gameId, activityId: activityId ?? null, content: content.trim(), createdAt: now });
    }
  );

  app.delete<{ Params: { id: string } }>('/me/notes/:id', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    db.prepare('DELETE FROM user_notes WHERE id = ? AND user_id = ?').run(request.params.id, authUser.id);
    return { ok: true };
  });

  // =========================================================================
  // COMMUNITY CONTRIBUTIONS, MODERATION & REPORTS (RF-18, RF-19, RF-24, RN-06)
  // =========================================================================
  app.get('/contributions', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const isMod = authUser.role === 'moderator' || authUser.role === 'admin';
    const rows = isMod
      ? db
          .prepare(
            `SELECT gc.*, u.username as author_name, g.title as guide_title
             FROM guide_contributions gc
             JOIN users u ON u.id = gc.user_id
             JOIN guides g ON g.id = gc.guide_id
             ORDER BY gc.submitted_at DESC`
          )
          .all()
      : db
          .prepare(
            `SELECT gc.*, u.username as author_name, g.title as guide_title
             FROM guide_contributions gc
             JOIN users u ON u.id = gc.user_id
             JOIN guides g ON g.id = gc.guide_id
             WHERE gc.user_id = ?
             ORDER BY gc.submitted_at DESC`
          )
          .all(authUser.id);

    return { contributions: rows };
  });

  app.post<{
    Body: {
      guideId: string;
      contributionType: 'correction' | 'warning' | 'source' | 'activity';
      proposedContent: Record<string, unknown>;
    };
  }>('/contributions', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    const { guideId, contributionType, proposedContent } = request.body ?? {};
    if (!guideId || !contributionType || !proposedContent) {
      return reply.code(400).send({ error: 'Datos de aportación incompletos.' });
    }

    const guide = db.prepare('SELECT id FROM guides WHERE id = ?').get(guideId);
    if (!guide) return reply.code(404).send({ error: 'Guía no encontrada.' });

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    // RN-06: Toda aportación inicia en estado 'pending' y no se publica automáticamente
    db.prepare(
      `INSERT INTO guide_contributions (id, guide_id, user_id, contribution_type, proposed_content, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`
    ).run(id, guideId, authUser.id, contributionType, JSON.stringify(proposedContent), now);

    logAudit(authUser.id, 'contribution_submitted', 'guide_contribution', id, { guideId, contributionType });
    return reply.code(201).send({ id, status: 'pending', submittedAt: now });
  });

  app.post<{
    Params: { id: string };
    Body: { action: 'approve' | 'reject' | 'request_changes'; reason: string };
  }>('/contributions/:id/moderate', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    if (authUser.role !== 'moderator' && authUser.role !== 'admin') {
      return reply.code(403).send({ error: 'Solo moderadores o administradores pueden moderar aportaciones.' });
    }

    const { action, reason } = request.body ?? {};
    if (!action || !reason?.trim()) {
      return reply.code(400).send({ error: 'Debes indicar acción y motivo de moderación.' });
    }

    const contrib = db
      .prepare('SELECT * FROM guide_contributions WHERE id = ?')
      .get(request.params.id) as { id: string; guide_id: string; user_id: string; status: string } | undefined;

    if (!contrib) return reply.code(404).send({ error: 'Aportación no encontrada.' });

    const nextStatus =
      action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'changes_requested';
    const now = new Date().toISOString();

    db.prepare('UPDATE guide_contributions SET status = ?, resolved_at = ? WHERE id = ?').run(
      nextStatus,
      now,
      contrib.id
    );

    db.prepare(
      `INSERT INTO moderation_actions (id, contribution_id, moderator_id, action, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(crypto.randomUUID(), contrib.id, authUser.id, action, reason.trim(), now);

    if (action === 'approve') {
      // Crear nueva versión identificable en guide_versions (RF-20 / CA-14)
      // heredando actividades, fuentes, dependencias y advertencias de la versión previa
      const prevVer = db
        .prepare(
          'SELECT id, version_number FROM guide_versions WHERE guide_id = ? ORDER BY version_number DESC LIMIT 1'
        )
        .get(contrib.guide_id) as { id: string; version_number: number } | undefined;
      const nextVer = (prevVer?.version_number ?? 1) + 1;
      const newVerId = crypto.randomUUID();
      db.prepare(
        `INSERT INTO guide_versions (id, guide_id, version_number, change_summary, editor_id, reviewed_by, published_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'published')`
      ).run(
        newVerId,
        contrib.guide_id,
        nextVer,
        `Aportación aprobada: ${reason.trim()}`,
        contrib.user_id,
        authUser.id,
        now
      );

      if (prevVer) {
        const sourceIdMap = new Map<string, string>();
        const prevSources = db
          .prepare('SELECT * FROM guide_sources WHERE guide_version_id = ?')
          .all(prevVer.id) as Array<Record<string, SQLInputValue>>;
        for (const s of prevSources) {
          const newSrcId = crypto.randomUUID();
          sourceIdMap.set(s.id as string, newSrcId);
          db.prepare(
            `INSERT INTO guide_sources (id, guide_version_id, url, source_title, author_name, license_note, verified_at, source_type)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(newSrcId, newVerId, s.url, s.source_title, s.author_name, s.license_note, s.verified_at, s.source_type);
        }

        const actIdMap = new Map<string, string>();
        const prevActs = db
          .prepare('SELECT * FROM activities WHERE guide_version_id = ?')
          .all(prevVer.id) as Array<Record<string, SQLInputValue>>;
        for (const a of prevActs) {
          const newActId = crypto.randomUUID();
          actIdMap.set(a.id as string, newActId);
          db.prepare(
            `INSERT INTO activities (id, guide_version_id, title, description, sequence_hint, estimated_minutes, spoiler_level, activity_type, difficulty, requires_extra_playthrough, is_repeatable)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            newActId,
            newVerId,
            a.title,
            a.description,
            a.sequence_hint,
            a.estimated_minutes,
            a.spoiler_level,
            a.activity_type,
            a.difficulty,
            a.requires_extra_playthrough,
            a.is_repeatable
          );

          const achs = db
            .prepare('SELECT achievement_id FROM activity_achievements WHERE activity_id = ?')
            .all(a.id as string) as Array<{ achievement_id: string }>;
          for (const aa of achs) {
            db.prepare('INSERT INTO activity_achievements (activity_id, achievement_id) VALUES (?, ?)').run(
              newActId,
              aa.achievement_id
            );
          }

          const subs = db
            .prepare('SELECT step_order, instruction, achievement_ids FROM activity_substeps WHERE activity_id = ?')
            .all(a.id as string) as Array<{ step_order: number; instruction: string; achievement_ids: string }>;
          for (const sub of subs) {
            db.prepare(
              'INSERT INTO activity_substeps (id, activity_id, step_order, instruction, achievement_ids) VALUES (?, ?, ?, ?, ?)'
            ).run(crypto.randomUUID(), newActId, sub.step_order, sub.instruction, sub.achievement_ids);
          }

          const warns = db
            .prepare('SELECT * FROM activity_warnings WHERE activity_id = ?')
            .all(a.id as string) as Array<Record<string, SQLInputValue>>;
          for (const w of warns) {
            db.prepare(
              `INSERT INTO activity_warnings (id, activity_id, warning_type, severity, description, consequence, source_id, confidence, verified_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
            ).run(
              crypto.randomUUID(),
              newActId,
              w.warning_type,
              w.severity,
              w.description,
              w.consequence,
              w.source_id ? sourceIdMap.get(w.source_id as string) ?? null : null,
              w.confidence,
              w.verified_at
            );
          }
        }

        const prevDeps = db
          .prepare(
            `SELECT d.* FROM activity_dependencies d
             JOIN activities a ON a.id = d.activity_id
             WHERE a.guide_version_id = ?`
          )
          .all(prevVer.id) as Array<Record<string, SQLInputValue>>;
        for (const d of prevDeps) {
          const newActId = actIdMap.get(d.activity_id as string);
          const newPrereqId = actIdMap.get(d.prerequisite_activity_id as string);
          if (newActId && newPrereqId) {
            db.prepare(
              `INSERT INTO activity_dependencies (activity_id, prerequisite_activity_id, dependency_type, rationale)
               VALUES (?, ?, ?, ?)`
            ).run(newActId, newPrereqId, d.dependency_type, d.rationale);
          }
        }
      }

      db.prepare('UPDATE guides SET updated_at = ? WHERE id = ?').run(now, contrib.guide_id);
    }

    logAudit(authUser.id, `contribution_${action}`, 'guide_contribution', contrib.id, { reason });
    return { ok: true, id: contrib.id, status: nextStatus, resolvedAt: now };
  });

  app.post<{ Body: { targetType: string; targetId: string; reason: string } }>(
    '/reports',
    async (request, reply) => {
      const authUser = requireAuth(request, reply, db);
      if (!authUser) return;

      const { targetType, targetId, reason } = request.body ?? {};
      if (!targetType || !targetId || !reason?.trim()) {
        return reply.code(400).send({ error: 'Completa tipo, objetivo y motivo del reporte.' });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO content_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?)`
      ).run(id, authUser.id, targetType, targetId, reason.trim(), now);

      logAudit(authUser.id, 'content_reported', targetType, targetId, { reportId: id });
      return reply.code(201).send({ id, status: 'open', createdAt: now });
    }
  );

  app.get('/reports', async (request, reply) => {
    const authUser = requireAuth(request, reply, db);
    if (!authUser) return;

    if (authUser.role !== 'moderator' && authUser.role !== 'admin') {
      return reply.code(403).send({ error: 'Acceso restringido a moderadores.' });
    }

    const reports = db
      .prepare(
        `SELECT r.*, u.username as reporter_name
         FROM content_reports r JOIN users u ON u.id = r.reporter_id
         ORDER BY r.created_at DESC`
      )
      .all();
    return { reports };
  });

  return app;
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.ts'));

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 4000);
  const host = process.env.HOST ?? '0.0.0.0';
  const app = await buildApp();
  await app.listen({ port, host });
  console.log(`Logroteca API escuchando en http://${host}:${port}`);
}
