import crypto from 'node:crypto';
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
import { createDatabase, type DbClient } from './db.ts';
import { seedDatabase } from './seed.ts';
import { getOptionalUser, hashPassword, requireAuth, signToken, verifyPassword } from './auth.ts';
import { createStorageService, type StorageService } from './storage.ts';

export interface BuildAppOptions {
  db?: DbClient;
  dbPath?: string;
  storage?: StorageService;
}

export async function buildApp(options: BuildAppOptions = {}) {
  const db = options.db ?? (await createDatabase({ dbPath: options.dbPath }));
  const storage = options.storage ?? createStorageService();
  await seedDatabase(db);

  const app = Fastify({ logger: false, bodyLimit: 10 * 1024 * 1024 });

  const envOrigins = (process.env.CORS_ORIGIN ?? '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = new Set([
    ...envOrigins,
    'http://tauri.localhost',
    'tauri://localhost',
  ]);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin || envOrigins.length === 0 || allowedOrigins.has(origin)) {
        cb(null, true);
        return;
      }
      cb(new Error(`Origen no permitido por CORS: ${origin}`), false);
    },
  });

  app.addHook('onClose', async () => {
    await db.close();
  });

  const logAudit = async (
    actorId: string | null,
    action: string,
    entityType: string,
    entityId: string,
    metadata: Record<string, unknown> = {}
  ) => {
    await db.execute(
      `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, metadata, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        actorId,
        action,
        entityType,
        entityId,
        JSON.stringify(metadata),
        new Date().toISOString(),
      ]
    );
  };

  const resolveImageUrl = async (
    imageUrl: string | null | undefined,
    imageFileId: string | null | undefined
  ): Promise<string | null> => {
    if (imageFileId && storage.enabled) {
      const file = await db.queryOne<{ object_key: string }>(
        'SELECT object_key FROM uploaded_files WHERE id = ?',
        [imageFileId]
      );
      if (file) {
        return storage.getPresignedUrl(file.object_key, 3600);
      }
    }
    return imageUrl ?? null;
  };

  app.get('/health', async () => {
    const ping = await db.queryOne<{ ok: number }>('SELECT 1 as ok');
    return {
      ok: Number(ping?.ok ?? 0) === 1,
      service: 'logroteca-api',
      db: db.kind,
      storage: storage.enabled ? `neon-object-storage (${storage.bucket})` : 'disabled',
      timestamp: new Date().toISOString(),
    };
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
      const existing = await db.queryOne('SELECT id FROM users WHERE email = ?', [normalizedEmail]);
      if (existing) {
        return reply.code(409).send({ error: 'El correo ya está registrado en Logroteca.' });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO users (id, username, email, password_hash, auth_provider, role, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'local', 'user', 'active', ?, ?)`,
        [id, username.trim(), normalizedEmail, hashPassword(password), now, now]
      );

      await db.execute(
        `INSERT INTO user_preferences (user_id, spoiler_mode, optimizer_weights, language, theme)
         VALUES (?, 'hide', '{"time":1,"playthroughs":30,"repetition":10,"spoilers":15,"difficulty":5}', 'es', 'dark')`,
        [id]
      );

      const user = { id, username: username.trim(), email: normalizedEmail, role: 'user' };
      await logAudit(id, 'user_registered', 'user', id);
      return reply.code(201).send({ token: signToken(user), user });
    }
  );

  app.post<{ Body: { email: string; password: string } }>('/auth/login', async (request, reply) => {
    const { email, password } = request.body ?? {};
    if (!email || !password) {
      return reply.code(400).send({ error: 'Correo y contraseña requeridos.' });
    }

    const row = await db.queryOne<{
      id: string;
      username: string;
      email: string;
      password_hash: string;
      role: string;
      status: string;
    }>('SELECT id, username, email, password_hash, role, status FROM users WHERE email = ?', [
      email.trim().toLowerCase(),
    ]);

    if (!row || row.status !== 'active' || !verifyPassword(password, row.password_hash)) {
      return reply.code(401).send({ error: 'Credenciales inválidas.' });
    }

    const user = { id: row.id, username: row.username, email: row.email, role: row.role };
    return { token: signToken(user), user };
  });

  app.get('/me', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const prefs = await db.queryOne<{
      spoiler_mode: string;
      optimizer_weights: string;
      language: string;
      theme: string;
    }>('SELECT spoiler_mode, optimizer_weights, language, theme FROM user_preferences WHERE user_id = ?', [
      authUser.id,
    ]);

    const steam = await db.queryOne(
      'SELECT steam_id, persona_name, linked_at, sync_status, last_sync_at FROM steam_accounts WHERE user_id = ?',
      [authUser.id]
    );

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
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const current = await db.queryOne<{ spoiler_mode: string; optimizer_weights: string }>(
        'SELECT spoiler_mode, optimizer_weights FROM user_preferences WHERE user_id = ?',
        [authUser.id]
      );

      const nextSpoiler = request.body?.spoilerMode ?? current?.spoiler_mode ?? 'hide';
      const currentWeights = current ? JSON.parse(current.optimizer_weights) : {};
      const nextWeights = { ...currentWeights, ...(request.body?.optimizerWeights ?? {}) };

      await db.execute(
        'UPDATE user_preferences SET spoiler_mode = ?, optimizer_weights = ? WHERE user_id = ?',
        [nextSpoiler, JSON.stringify(nextWeights), authUser.id]
      );

      return { spoilerMode: nextSpoiler, optimizerWeights: nextWeights };
    }
  );

  // =========================================================================
  // STEAM OPTIONAL LINK & SYNC (RF-06, RF-07, RF-23, RN-04)
  // =========================================================================
  app.post<{ Body: { steamId: string; personaName?: string } }>(
    '/me/steam/link',
    async (request, reply) => {
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const steamId = request.body?.steamId?.trim();
      if (!steamId || !/^\d{17}$/.test(steamId)) {
        return reply.code(400).send({
          error: 'SteamID64 inválido. Debe ser un identificador numérico de 17 dígitos (nunca ingreses tu contraseña de Steam).',
        });
      }

      const now = new Date().toISOString();
      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM steam_accounts WHERE user_id = ?',
        [authUser.id]
      );

      if (existing) {
        await db.execute(
          'UPDATE steam_accounts SET steam_id = ?, persona_name = ?, sync_status = ?, linked_at = ? WHERE user_id = ?',
          [steamId, request.body?.personaName?.trim() ?? `Steam_${steamId.slice(-4)}`, 'linked', now, authUser.id]
        );
      } else {
        await db.execute(
          `INSERT INTO steam_accounts (id, user_id, steam_id, persona_name, linked_at, sync_status)
           VALUES (?, ?, ?, ?, ?, 'linked')`,
          [crypto.randomUUID(), authUser.id, steamId, request.body?.personaName?.trim() ?? `Steam_${steamId.slice(-4)}`, now]
        );
      }

      await logAudit(authUser.id, 'steam_linked', 'steam_account', steamId);
      return { ok: true, steamId, linkedAt: now };
    }
  );

  app.post<{ Body: { gameId?: string; unlockedApiNames?: string[] } }>(
    '/me/steam/sync',
    async (request, reply) => {
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const steam = await db.queryOne<{ id: string; steam_id: string }>(
        'SELECT id, steam_id FROM steam_accounts WHERE user_id = ?',
        [authUser.id]
      );

      if (!steam) {
        return reply.code(400).send({ error: 'No tienes una cuenta de Steam vinculada.' });
      }

      const now = new Date().toISOString();
      const apiKey = process.env.STEAM_WEB_API_KEY;
      let importedCount = 0;
      const discrepancies: string[] = [];
      const importedAchievements: Array<{ id: string; title: string; iconUrl: string }> = [];

      const targetGames = request.body?.gameId
        ? await db.queryAll<{ id: string; steam_app_id: number; title: string }>(
            'SELECT id, steam_app_id, title FROM games WHERE id = ?',
            [request.body.gameId]
          )
        : await db.queryAll<{ id: string; steam_app_id: number; title: string }>(
            "SELECT id, steam_app_id, title FROM games WHERE catalog_status = 'published'"
          );

      for (const game of targetGames) {
        const unlockedApiNames = new Set<string>(
          request.body?.gameId === game.id ? (request.body?.unlockedApiNames ?? []) : []
        );

        if (apiKey) {
          try {
            const url = `https://api.steampowered.com/ISteamUserStats/GetPlayerAchievements/v0001/?appid=${game.steam_app_id}&key=${apiKey}&steamid=${steam.steam_id}`;
            const res = await fetch(url);
            const data = (await res.json().catch(() => null)) as {
              playerstats?: {
                success?: boolean;
                error?: string;
                achievements?: Array<{ apiname: string; achieved: number }>;
              };
            } | null;

            if (!res.ok || data?.playerstats?.success === false) {
              const rawErr = data?.playerstats?.error ?? `HTTP ${res.status}`;
              const friendly = rawErr.toLowerCase().includes('not public')
                ? 'Tu perfil o los "Detalles de juegos" de Steam están en privado. Cámbialos a Público en Steam -> Editar perfil -> Configuración de privacidad.'
                : rawErr.toLowerCase().includes('no stats') || res.status === 400
                  ? 'No se encontraron estadísticas de este juego en esa cuenta de Steam (o aún no se ha iniciado).'
                  : rawErr;
              discrepancies.push(`${game.title}: ${friendly}`);
            } else {
              for (const ach of data?.playerstats?.achievements ?? []) {
                if (ach.achieved === 1) unlockedApiNames.add(ach.apiname);
              }
            }
          } catch {
            discrepancies.push(`${game.title}: No se pudo conectar con Steam Web API; se conservó el progreso manual.`);
          }
        }

        if (unlockedApiNames.size > 0) {
          const gameAchievements = await db.queryAll<{
            id: string;
            api_name: string;
            title: string;
            icon_url: string;
          }>('SELECT id, api_name, title, icon_url FROM achievements WHERE game_id = ?', [game.id]);

          let gameImported = 0;
          for (const ach of gameAchievements) {
            if (!unlockedApiNames.has(ach.api_name)) continue;
            const existingProg = await db.queryOne<{ id: string; status: string; source: string }>(
              'SELECT id, status, source FROM achievement_progress WHERE user_id = ? AND achievement_id = ?',
              [authUser.id, ach.id]
            );

            if (existingProg?.source === 'manual') {
              if (existingProg.status === 'locked') {
                discrepancies.push(
                  `"${ach.title}" aparece desbloqueado en Steam pero marcado pendiente manualmente; se conservó tu registro manual.`
                );
              }
              continue;
            }

            if (!existingProg) {
              await db.execute(
                `INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
                 VALUES (?, ?, ?, 'unlocked', ?, 'steam', ?)`,
                [crypto.randomUUID(), authUser.id, ach.id, now, now]
              );
              importedCount++;
              gameImported++;
              importedAchievements.push({ id: ach.id, title: ach.title, iconUrl: ach.icon_url });
            } else if (existingProg.status !== 'unlocked') {
              await db.execute(
                `UPDATE achievement_progress SET status = 'unlocked', unlocked_at = ?, source = 'steam', updated_at = ? WHERE id = ?`,
                [now, now, existingProg.id]
              );
              importedCount++;
              gameImported++;
              importedAchievements.push({ id: ach.id, title: ach.title, iconUrl: ach.icon_url });
            }
          }

          // Si se importaron logros en este juego, marcar como completados los pasos de ruta cuyos logros ya estén al 100%
          if (gameImported > 0) {
            const pendingSteps = await db.queryAll<{ id: string; activity_id: string }>(
              `SELECT rs.id, rs.activity_id
               FROM route_steps rs
               JOIN routes r ON r.id = rs.route_id
               WHERE r.user_id = ? AND r.game_id = ? AND rs.status IN ('pending', 'in_progress')`,
              [authUser.id, game.id]
            );

            for (const step of pendingSteps) {
              const pendingForStep = await db.queryOne<{ cnt: number | string }>(
                `SELECT COUNT(*) as cnt
                 FROM activity_achievements aa
                 LEFT JOIN achievement_progress ap
                   ON ap.achievement_id = aa.achievement_id AND ap.user_id = ?
                 WHERE aa.activity_id = ? AND COALESCE(ap.status, 'locked') != 'unlocked'`,
                [authUser.id, step.activity_id]
              );
              const totalForStep = await db.queryOne<{ cnt: number | string }>(
                'SELECT COUNT(*) as cnt FROM activity_achievements WHERE activity_id = ?',
                [step.activity_id]
              );
              if (Number(totalForStep?.cnt ?? 0) > 0 && Number(pendingForStep?.cnt ?? 0) === 0) {
                await db.execute("UPDATE route_steps SET status = 'completed' WHERE id = ?", [step.id]);
              }
            }
          }
        }
      }

      await db.execute('UPDATE steam_accounts SET sync_status = ?, last_sync_at = ? WHERE user_id = ?', [
        'synced',
        now,
        authUser.id,
      ]);

      await logAudit(authUser.id, 'steam_synced', 'steam_account', steam.steam_id, { importedCount });
      return {
        ok: true,
        lastSyncAt: now,
        importedCount,
        importedAchievements,
        discrepancies,
        note: apiKey
          ? 'Sincronización ejecutada contra Steam Web API.'
          : 'Modo sin clave STEAM_WEB_API_KEY: el seguimiento manual permanece activo y funcional.',
      };
    }
  );

  app.delete('/me/steam', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    await db.execute('DELETE FROM steam_accounts WHERE user_id = ?', [authUser.id]);
    await logAudit(authUser.id, 'steam_unlinked', 'user', authUser.id);
    return { ok: true, message: 'Cuenta de Steam desvinculada. Tu progreso manual se conserva intacto.' };
  });

  // =========================================================================
  // CATALOG & GAME DETAILS (RF-01, RF-02, RF-04, RF-21)
  // =========================================================================
  app.get<{ Querystring: { q?: string } }>('/games', async (request) => {
    const q = request.query?.q?.trim() ?? '';
    const rows = q
      ? await db.queryAll<Record<string, unknown>>(
          `SELECT g.*,
            (SELECT COUNT(*) FROM achievements a WHERE a.game_id = g.id) as achievement_count,
            (SELECT COUNT(*) FROM guides gu WHERE gu.game_id = g.id AND gu.status = 'published') as guide_count
           FROM games g
           WHERE g.catalog_status = 'published' AND (LOWER(g.title) LIKE LOWER(?) OR CAST(g.steam_app_id AS TEXT) = ?)
           ORDER BY g.title ASC`,
          [`%${q}%`, q]
        )
      : await db.queryAll<Record<string, unknown>>(
          `SELECT g.*,
            (SELECT COUNT(*) FROM achievements a WHERE a.game_id = g.id) as achievement_count,
            (SELECT COUNT(*) FROM guides gu WHERE gu.game_id = g.id AND gu.status = 'published') as guide_count
           FROM games g
           WHERE g.catalog_status = 'published'
           ORDER BY g.title ASC`
        );

    return { games: rows };
  });

  app.get<{ Params: { id: string } }>('/games/:id', async (request, reply) => {
    const authUser = await getOptionalUser(request, db);
    const game = await db.queryOne('SELECT * FROM games WHERE id = ?', [request.params.id]);
    if (!game) {
      return reply.code(404).send({ error: 'Juego no encontrado en el catálogo de Logroteca.' });
    }

    const dlcs = await db.queryAll('SELECT * FROM game_dlc WHERE game_id = ?', [request.params.id]);
    const achievements = await db.queryAll<Record<string, unknown>>(
      'SELECT * FROM achievements WHERE game_id = ? ORDER BY title ASC',
      [request.params.id]
    );

    const progressMap = new Map<string, { status: string; source: string; unlocked_at: string | null }>();
    let inLibrary = false;
    let libraryStatus: string | null = null;

    if (authUser) {
      const ug = await db.queryOne<{ status: string }>(
        'SELECT status FROM user_games WHERE user_id = ? AND game_id = ?',
        [authUser.id, request.params.id]
      );
      if (ug) {
        inLibrary = true;
        libraryStatus = ug.status;
      }

      const progRows = await db.queryAll<{
        achievement_id: string;
        status: string;
        source: string;
        unlocked_at: string | null;
      }>(
        `SELECT ap.achievement_id, ap.status, ap.source, ap.unlocked_at
         FROM achievement_progress ap
         JOIN achievements a ON a.id = ap.achievement_id
         WHERE ap.user_id = ? AND a.game_id = ?`,
        [authUser.id, request.params.id]
      );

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

    const guides = await db.queryAll(
      `SELECT g.*, u.username as creator_name,
        (SELECT gv.id FROM guide_versions gv WHERE gv.guide_id = g.id AND gv.status = 'published' ORDER BY gv.version_number DESC LIMIT 1) as latest_version_id,
        (SELECT gv.version_number FROM guide_versions gv WHERE gv.guide_id = g.id AND gv.status = 'published' ORDER BY gv.version_number DESC LIMIT 1) as version_number
       FROM guides g
       JOIN users u ON u.id = g.creator_id
       WHERE g.game_id = ? AND g.status = 'published'`,
      [request.params.id]
    );

    let steamAccount: { steamId: string; lastSyncAt: string | null } | null = null;
    if (authUser) {
      const steamRow = await db.queryOne<{ steam_id: string; last_sync_at: string | null }>(
        'SELECT steam_id, last_sync_at FROM steam_accounts WHERE user_id = ?',
        [authUser.id]
      );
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
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const rows = await db.queryAll(
      `SELECT ug.*, g.title, g.steam_app_id, g.cover_url, g.platform,
        (SELECT COUNT(*) FROM achievements a WHERE a.game_id = g.id) as total_achievements,
        (SELECT COUNT(*) FROM achievement_progress ap
         JOIN achievements a ON a.id = ap.achievement_id
         WHERE ap.user_id = ug.user_id AND a.game_id = g.id AND ap.status = 'unlocked') as unlocked_achievements
       FROM user_games ug
       JOIN games g ON g.id = ug.game_id
       WHERE ug.user_id = ?
       ORDER BY ug.added_at DESC`,
      [authUser.id]
    );

    return { library: rows };
  });

  app.post<{ Params: { gameId: string }; Body: { status?: 'planning' | 'playing' | 'completed' } }>(
    '/me/library/:gameId',
    async (request, reply) => {
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const game = await db.queryOne('SELECT id FROM games WHERE id = ?', [request.params.gameId]);
      if (!game) return reply.code(404).send({ error: 'Juego no encontrado.' });

      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM user_games WHERE user_id = ? AND game_id = ?',
        [authUser.id, request.params.gameId]
      );

      const status = request.body?.status ?? 'planning';
      const now = new Date().toISOString();

      if (existing) {
        await db.execute('UPDATE user_games SET status = ? WHERE id = ?', [status, existing.id]);
        return { ok: true, id: existing.id, status, deduplicated: true };
      }

      const id = crypto.randomUUID();
      await db.execute(
        `INSERT INTO user_games (id, user_id, game_id, status, added_at, started_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [id, authUser.id, request.params.gameId, status, now, status === 'playing' ? now : null]
      );

      return reply.code(201).send({ ok: true, id, status });
    }
  );

  app.delete<{ Params: { gameId: string } }>('/me/library/:gameId', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    await db.execute('DELETE FROM user_games WHERE user_id = ? AND game_id = ?', [
      authUser.id,
      request.params.gameId,
    ]);
    return { ok: true };
  });

  app.put<{ Params: { achievementId: string }; Body: { status: 'locked' | 'unlocked' } }>(
    '/me/achievements/:achievementId',
    async (request, reply) => {
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const ach = await db.queryOne('SELECT id FROM achievements WHERE id = ?', [request.params.achievementId]);
      if (!ach) return reply.code(404).send({ error: 'Logro no encontrado.' });

      const status = request.body?.status === 'unlocked' ? 'unlocked' : 'locked';
      const now = new Date().toISOString();
      const existing = await db.queryOne<{ id: string }>(
        'SELECT id FROM achievement_progress WHERE user_id = ? AND achievement_id = ?',
        [authUser.id, request.params.achievementId]
      );

      if (existing) {
        await db.execute(
          `UPDATE achievement_progress SET status = ?, unlocked_at = ?, source = 'manual', updated_at = ? WHERE id = ?`,
          [status, status === 'unlocked' ? now : null, now, existing.id]
        );
      } else {
        await db.execute(
          `INSERT INTO achievement_progress (id, user_id, achievement_id, status, unlocked_at, source, updated_at)
           VALUES (?, ?, ?, ?, ?, 'manual', ?)`,
          [crypto.randomUUID(), authUser.id, request.params.achievementId, status, status === 'unlocked' ? now : null, now]
        );
      }

      return { ok: true, achievementId: request.params.achievementId, status, source: 'manual', updatedAt: now };
    }
  );

  // =========================================================================
  // GUIDES & VERSIONS (RF-08, RF-09, RF-10, RF-11, RF-20)
  // =========================================================================
  app.get<{ Params: { id: string } }>('/guides/:id', async (request, reply) => {
    const guide = await db.queryOne<Record<string, unknown>>(
      `SELECT g.*, u.username as creator_name
       FROM guides g JOIN users u ON u.id = g.creator_id
       WHERE g.id = ? AND g.status = 'published'`,
      [request.params.id]
    );

    if (!guide) {
      return reply.code(404).send({ error: 'Guía no encontrada o no publicada.' });
    }

    const version = await db.queryOne<Record<string, unknown>>(
      `SELECT gv.*, e.username as editor_name, r.username as reviewer_name
       FROM guide_versions gv
       JOIN users e ON e.id = gv.editor_id
       LEFT JOIN users r ON r.id = gv.reviewed_by
       WHERE gv.guide_id = ? AND gv.status = 'published'
       ORDER BY gv.version_number DESC LIMIT 1`,
      [request.params.id]
    );

    if (!version) {
      return reply.code(404).send({ error: 'No hay versión publicada para esta guía.' });
    }

    const sources = await db.queryAll('SELECT * FROM guide_sources WHERE guide_version_id = ?', [
      version.id as string,
    ]);

    const activities = await db.queryAll<Record<string, unknown>>(
      'SELECT * FROM activities WHERE guide_version_id = ? ORDER BY sequence_hint ASC',
      [version.id as string]
    );

    const dependencies = await db.queryAll(
      `SELECT d.* FROM activity_dependencies d
       JOIN activities a ON a.id = d.activity_id
       WHERE a.guide_version_id = ?`,
      [version.id as string]
    );

    const enrichedActivities = await Promise.all(
      activities.map(async (act) => {
        const achs = await db.queryAll(
          `SELECT a.* FROM achievements a
           JOIN activity_achievements aa ON aa.achievement_id = a.id
           WHERE aa.activity_id = ?`,
          [act.id as string]
        );

        const warnings = await db.queryAll(
          `SELECT w.*, s.source_title, s.url as source_url
           FROM activity_warnings w
           LEFT JOIN guide_sources s ON s.id = w.source_id
           WHERE w.activity_id = ?`,
          [act.id as string]
        );

        const resolvedImageUrl = await resolveImageUrl(
          act.image_url as string | null,
          act.image_file_id as string | null
        );

        return {
          ...act,
          imageUrl: resolvedImageUrl,
          imageCaption: (act.image_caption as string | null) ?? null,
          achievements: achs,
          warnings,
        };
      })
    );

    return {
      guide,
      version,
      sources,
      activities: enrichedActivities,
      dependencies,
    };
  });

  app.get<{ Params: { id: string } }>('/guides/:id/versions', async (request) => {
    const versions = await db.queryAll(
      `SELECT gv.*, e.username as editor_name, r.username as reviewer_name
       FROM guide_versions gv
       JOIN users e ON e.id = gv.editor_id
       LEFT JOIN users r ON r.id = gv.reviewed_by
       WHERE gv.guide_id = ?
       ORDER BY gv.version_number DESC`,
      [request.params.id]
    );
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
    const authUser = await getOptionalUser(request, db);
    const { gameId, guideId, targetAchievementIds = [], weights, avoidSpoilers, save = true } =
      request.body ?? {};

    if (!gameId) {
      return reply.code(400).send({ error: 'Debes indicar gameId para generar una ruta.' });
    }

    const guideRow = guideId
      ? await db.queryOne<{ id: string }>(
          `SELECT id FROM guides WHERE id = ? AND game_id = ? AND status = 'published'`,
          [guideId, gameId]
        )
      : await db.queryOne<{ id: string }>(
          `SELECT id FROM guides WHERE game_id = ? AND status = 'published' LIMIT 1`,
          [gameId]
        );

    if (!guideRow) {
      return reply.code(404).send({ error: 'No hay guía publicada disponible para este juego.' });
    }

    const versionRow = await db.queryOne<{ id: string }>(
      `SELECT id FROM guide_versions WHERE guide_id = ? AND status = 'published' ORDER BY version_number DESC LIMIT 1`,
      [guideRow.id]
    );

    if (!versionRow) {
      return reply.code(404).send({ error: 'No hay versión publicada de la guía.' });
    }

    const rawActivities = await db.queryAll<Record<string, unknown>>(
      'SELECT * FROM activities WHERE guide_version_id = ? ORDER BY sequence_hint ASC',
      [versionRow.id]
    );

    const activityNodes: ActivityNode[] = await Promise.all(
      rawActivities.map(async (act) => {
        const achs = await db.queryAll<{ achievement_id: string }>(
          'SELECT achievement_id FROM activity_achievements WHERE activity_id = ?',
          [act.id as string]
        );

        const warns = await db.queryAll<Record<string, unknown>>(
          `SELECT w.*, s.source_title FROM activity_warnings w
           LEFT JOIN guide_sources s ON s.id = w.source_id
           WHERE w.activity_id = ?`,
          [act.id as string]
        );

        const rawSubsteps = await db.queryAll<{ id: string; instruction: string; achievement_ids: string }>(
          `SELECT id, instruction, achievement_ids FROM activity_substeps
           WHERE activity_id = ? ORDER BY step_order ASC`,
          [act.id as string]
        );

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
      })
    );

    const rawDeps = await db.queryAll<Record<string, unknown>>(
      `SELECT d.* FROM activity_dependencies d
       JOIN activities a ON a.id = d.activity_id
       WHERE a.guide_version_id = ?`,
      [versionRow.id]
    );

    const dependencies: ActivityDependencyEdge[] = rawDeps.map((d) => ({
      activityId: d.activity_id as string,
      prerequisiteActivityId: d.prerequisite_activity_id as string,
      dependencyType: d.dependency_type as 'hard' | 'recommended',
      rationale: (d.rationale as string) ?? undefined,
    }));

    let completedAchievementIds: string[] = [];
    if (authUser) {
      const completedRows = await db.queryAll<{ achievement_id: string }>(
        `SELECT ap.achievement_id FROM achievement_progress ap
         JOIN achievements a ON a.id = ap.achievement_id
         WHERE ap.user_id = ? AND a.game_id = ? AND ap.status = 'unlocked'`,
        [authUser.id, gameId]
      );
      completedAchievementIds = completedRows.map((r) => r.achievement_id);
    }

    const achTitleRows = await db.queryAll<{ id: string; title: string }>(
      'SELECT id, title FROM achievements WHERE game_id = ?',
      [gameId]
    );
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

      await db.execute(
        `INSERT INTO routes (id, user_id, game_id, guide_version_id, title, objective, weights_config, estimated_minutes, tradeoffs, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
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
          now,
        ]
      );

      for (const step of result.steps) {
        await db.execute(
          `INSERT INTO route_steps (id, route_id, activity_id, step_order, status, rationale, actionable_steps)
           VALUES (?, ?, ?, ?, 'pending', ?, ?)`,
          [
            crypto.randomUUID(),
            savedRouteId,
            step.activity.id,
            step.stepOrder,
            step.rationale,
            JSON.stringify(step.actionableSteps),
          ]
        );
      }
    }

    const imageMetaByActivity = new Map<string, { imageUrl: string | null; imageCaption: string | null }>();
    for (const act of rawActivities) {
      const resolvedUrl = await resolveImageUrl(
        act.image_url as string | null,
        act.image_file_id as string | null
      );
      imageMetaByActivity.set(act.id as string, {
        imageUrl: resolvedUrl,
        imageCaption: (act.image_caption as string | null) ?? null,
      });
    }

    const enrichedResultSteps = result.steps.map((s) => {
      const meta = imageMetaByActivity.get(s.activity.id);
      return {
        ...s,
        imageUrl: meta?.imageUrl ?? null,
        imageCaption: meta?.imageCaption ?? null,
      };
    });

    return { ...result, steps: enrichedResultSteps, savedRouteId };
  });

  app.get('/me/routes', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const routes = await db.queryAll(
      `SELECT r.*, g.title as game_title,
        (SELECT COUNT(*) FROM route_steps rs WHERE rs.route_id = r.id) as total_steps,
        (SELECT COUNT(*) FROM route_steps rs WHERE rs.route_id = r.id AND rs.status = 'completed') as completed_steps
       FROM routes r
       JOIN games g ON g.id = r.game_id
       WHERE r.user_id = ?
       ORDER BY r.created_at DESC`,
      [authUser.id]
    );

    return { routes };
  });

  app.get<{ Params: { id: string } }>('/me/routes/:id', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const route = await db.queryOne(
      `SELECT r.*, g.title as game_title
       FROM routes r JOIN games g ON g.id = r.game_id
       WHERE r.id = ? AND r.user_id = ?`,
      [request.params.id, authUser.id]
    );

    if (!route) return reply.code(404).send({ error: 'Ruta no encontrada.' });

    const steps = await db.queryAll<Record<string, unknown>>(
      `SELECT rs.*, a.title, a.description, a.estimated_minutes, a.spoiler_level, a.activity_type, a.image_url, a.image_caption, a.image_file_id
       FROM route_steps rs
       JOIN activities a ON a.id = rs.activity_id
       WHERE rs.route_id = ?
       ORDER BY rs.step_order ASC`,
      [request.params.id]
    );

    const enrichedSteps = await Promise.all(
      steps.map(async (s) => {
        const warnings = await db.queryAll('SELECT * FROM activity_warnings WHERE activity_id = ?', [
          s.activity_id as string,
        ]);
        const parsedActionable = JSON.parse((s.actionable_steps as string) || '[]') as string[];
        const actionableSteps =
          parsedActionable.length > 0
            ? parsedActionable
            : ((s.description as string) ?? '')
                .split('\n')
                .map((l) => l.trim())
                .filter(Boolean);
        const imageUrl = await resolveImageUrl(
          s.image_url as string | null,
          s.image_file_id as string | null
        );
        const pendingAchievements = await db.queryAll<{ id: string; title: string; icon_url: string }>(
          `SELECT a.id, a.title, a.icon_url
           FROM activity_achievements aa
           JOIN achievements a ON a.id = aa.achievement_id
           LEFT JOIN achievement_progress ap
             ON ap.achievement_id = a.id AND ap.user_id = ?
           WHERE aa.activity_id = ? AND COALESCE(ap.status, 'locked') != 'unlocked'
           ORDER BY a.title ASC`,
          [authUser.id, s.activity_id as string]
        );
        return {
          ...s,
          actionableSteps,
          imageUrl,
          imageCaption: (s.image_caption as string | null) ?? null,
          pendingAchievements: pendingAchievements.map((p) => ({
            id: p.id,
            title: p.title,
            iconUrl: p.icon_url,
          })),
          warnings,
        };
      })
    );

    return { route, steps: enrichedSteps };
  });

  app.patch<{
    Params: { routeId: string; stepId: string };
    Body: { status: 'pending' | 'in_progress' | 'completed' | 'skipped' };
  }>('/me/routes/:routeId/steps/:stepId', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const route = await db.queryOne('SELECT id FROM routes WHERE id = ? AND user_id = ?', [
      request.params.routeId,
      authUser.id,
    ]);
    if (!route) return reply.code(404).send({ error: 'Ruta no encontrada o sin permisos.' });

    const allowed = new Set(['pending', 'in_progress', 'completed', 'skipped']);
    if (!allowed.has(request.body?.status)) {
      return reply.code(400).send({ error: 'Estado de paso inválido.' });
    }

    const res = await db.execute(
      'UPDATE route_steps SET status = ? WHERE id = ? AND route_id = ?',
      [request.body.status, request.params.stepId, request.params.routeId]
    );

    if (res.changes === 0) {
      return reply.code(404).send({ error: 'Paso de ruta no encontrado.' });
    }

    return { ok: true, stepId: request.params.stepId, status: request.body.status };
  });

  const deleteRouteHandler = async (
    request: { params: { id: string } } & Parameters<typeof requireAuth>[0],
    reply: Parameters<typeof requireAuth>[1]
  ) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const existing = await db.queryOne<{ id: string; user_id: string }>(
      'SELECT id, user_id FROM routes WHERE id = ?',
      [request.params.id]
    );

    if (!existing) {
      return reply.code(404).send({ error: 'Ruta no encontrada.' });
    }
    if (existing.user_id !== authUser.id) {
      return reply.code(403).send({ error: 'No tienes permisos para eliminar esta ruta.' });
    }

    await db.execute('DELETE FROM route_steps WHERE route_id = ?', [existing.id]);
    await db.execute('DELETE FROM routes WHERE id = ? AND user_id = ?', [existing.id, authUser.id]);
    await logAudit(authUser.id, 'route_deleted', 'route', existing.id);
    return { ok: true, id: existing.id };
  };

  app.delete<{ Params: { id: string } }>('/routes/:id', deleteRouteHandler);
  app.delete<{ Params: { id: string } }>('/me/routes/:id', deleteRouteHandler);

  app.patch<{
    Params: { id: string };
    Body: { imageUrl?: string | null; imageCaption?: string | null; imageFileId?: string | null };
  }>('/activities/:id/image', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;
    if (authUser.role !== 'collaborator' && authUser.role !== 'moderator' && authUser.role !== 'admin') {
      return reply.code(403).send({ error: 'Solo colaboradores o moderadores pueden asociar imágenes a pasos de guía.' });
    }

    const act = await db.queryOne('SELECT id FROM activities WHERE id = ?', [request.params.id]);
    if (!act) return reply.code(404).send({ error: 'Actividad no encontrada.' });

    const { imageUrl = null, imageCaption = null, imageFileId = null } = request.body ?? {};
    if (imageFileId) {
      const file = await db.queryOne('SELECT id FROM uploaded_files WHERE id = ?', [imageFileId]);
      if (!file) return reply.code(404).send({ error: 'Archivo subido no encontrado.' });
    }

    await db.execute(
      'UPDATE activities SET image_url = ?, image_caption = ?, image_file_id = ? WHERE id = ?',
      [imageUrl, imageCaption, imageFileId, request.params.id]
    );

    const resolvedUrl = await resolveImageUrl(imageUrl, imageFileId);
    return { ok: true, id: request.params.id, imageUrl: resolvedUrl, imageCaption, imageFileId };
  });

  // =========================================================================
  // PERSONAL NOTES (RF-17)
  // =========================================================================
  app.get<{ Querystring: { gameId?: string } }>('/me/notes', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const rows = request.query?.gameId
      ? await db.queryAll(
          `SELECT n.*, g.title as game_title FROM user_notes n
           JOIN games g ON g.id = n.game_id
           WHERE n.user_id = ? AND n.game_id = ?
           ORDER BY n.updated_at DESC`,
          [authUser.id, request.query.gameId]
        )
      : await db.queryAll(
          `SELECT n.*, g.title as game_title FROM user_notes n
           JOIN games g ON g.id = n.game_id
           WHERE n.user_id = ?
           ORDER BY n.updated_at DESC`,
          [authUser.id]
        );

    return { notes: rows };
  });

  app.post<{ Body: { gameId: string; activityId?: string; content: string } }>(
    '/me/notes',
    async (request, reply) => {
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const { gameId, activityId, content } = request.body ?? {};
      if (!gameId || !content?.trim()) {
        return reply.code(400).send({ error: 'Se requiere gameId y contenido para la nota.' });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO user_notes (id, user_id, game_id, activity_id, content, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [id, authUser.id, gameId, activityId ?? null, content.trim(), now, now]
      );

      return reply.code(201).send({ id, gameId, activityId: activityId ?? null, content: content.trim(), createdAt: now });
    }
  );

  app.delete<{ Params: { id: string } }>('/me/notes/:id', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    await db.execute('DELETE FROM user_notes WHERE id = ? AND user_id = ?', [request.params.id, authUser.id]);
    return { ok: true };
  });

  // =========================================================================
  // NEON OBJECT STORAGE (UPLOADS / EVIDENCIAS / AVATARES)
  // =========================================================================
  app.post<{
    Body: { filename: string; contentType?: string; dataBase64: string };
  }>('/storage/upload', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    if (!storage.enabled) {
      return reply.code(503).send({ error: 'Neon Object Storage no está configurado.' });
    }

    const { filename, contentType = 'application/octet-stream', dataBase64 } = request.body ?? {};
    if (!filename?.trim() || !dataBase64) {
      return reply.code(400).send({ error: 'Se requiere filename y dataBase64.' });
    }

    const safeName = filename.trim().replace(/[^a-zA-Z0-9._-]/g, '_');
    const id = crypto.randomUUID();
    const objectKey = `uploads/${authUser.id}/${id}-${safeName}`;
    const buffer = Buffer.from(dataBase64, 'base64');
    const now = new Date().toISOString();

    await storage.uploadObject(objectKey, buffer, contentType);
    await db.execute(
      `INSERT INTO uploaded_files (id, user_id, bucket, object_key, filename, content_type, size_bytes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, authUser.id, storage.bucket, objectKey, safeName, contentType, buffer.length, now]
    );

    const url = await storage.getPresignedUrl(objectKey, 3600);
    await logAudit(authUser.id, 'file_uploaded', 'uploaded_file', id, { bucket: storage.bucket, objectKey });
    return reply.code(201).send({
      id,
      bucket: storage.bucket,
      objectKey,
      filename: safeName,
      sizeBytes: buffer.length,
      url,
    });
  });

  app.get<{ Params: { id: string } }>('/storage/files/:id', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    if (!storage.enabled) {
      return reply.code(503).send({ error: 'Neon Object Storage no está configurado.' });
    }

    const file = await db.queryOne<{
      id: string;
      user_id: string;
      bucket: string;
      object_key: string;
      filename: string;
      content_type: string;
      size_bytes: number;
    }>('SELECT * FROM uploaded_files WHERE id = ? AND user_id = ?', [request.params.id, authUser.id]);

    if (!file) {
      return reply.code(404).send({ error: 'Archivo no encontrado.' });
    }

    const url = await storage.getPresignedUrl(file.object_key, 3600);
    return { ...file, url };
  });

  app.delete<{ Params: { id: string } }>('/storage/files/:id', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    if (!storage.enabled) {
      return reply.code(503).send({ error: 'Neon Object Storage no está configurado.' });
    }

    const file = await db.queryOne<{ id: string; object_key: string }>(
      'SELECT id, object_key FROM uploaded_files WHERE id = ? AND user_id = ?',
      [request.params.id, authUser.id]
    );

    if (!file) {
      return reply.code(404).send({ error: 'Archivo no encontrado.' });
    }

    await storage.deleteObject(file.object_key);
    await db.execute('DELETE FROM uploaded_files WHERE id = ? AND user_id = ?', [file.id, authUser.id]);
    await logAudit(authUser.id, 'file_deleted', 'uploaded_file', file.id);
    return { ok: true, id: file.id };
  });

  // =========================================================================
  // COMMUNITY CONTRIBUTIONS, MODERATION & REPORTS (RF-18, RF-19, RF-24, RN-06)
  // =========================================================================
  app.get('/contributions', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const isMod = authUser.role === 'moderator' || authUser.role === 'admin';
    const rows = isMod
      ? await db.queryAll(
          `SELECT gc.*, u.username as author_name, g.title as guide_title
           FROM guide_contributions gc
           JOIN users u ON u.id = gc.user_id
           JOIN guides g ON g.id = gc.guide_id
           ORDER BY gc.submitted_at DESC`
        )
      : await db.queryAll(
          `SELECT gc.*, u.username as author_name, g.title as guide_title
           FROM guide_contributions gc
           JOIN users u ON u.id = gc.user_id
           JOIN guides g ON g.id = gc.guide_id
           WHERE gc.user_id = ?
           ORDER BY gc.submitted_at DESC`,
          [authUser.id]
        );

    return { contributions: rows };
  });

  app.post<{
    Body: {
      guideId: string;
      contributionType: 'correction' | 'warning' | 'source' | 'activity';
      proposedContent: Record<string, unknown>;
    };
  }>('/contributions', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    const { guideId, contributionType, proposedContent } = request.body ?? {};
    if (!guideId || !contributionType || !proposedContent) {
      return reply.code(400).send({ error: 'Datos de aportación incompletos.' });
    }

    const guide = await db.queryOne('SELECT id FROM guides WHERE id = ?', [guideId]);
    if (!guide) return reply.code(404).send({ error: 'Guía no encontrada.' });

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    await db.execute(
      `INSERT INTO guide_contributions (id, guide_id, user_id, contribution_type, proposed_content, status, submitted_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
      [id, guideId, authUser.id, contributionType, JSON.stringify(proposedContent), now]
    );

    await logAudit(authUser.id, 'contribution_submitted', 'guide_contribution', id, { guideId, contributionType });
    return reply.code(201).send({ id, status: 'pending', submittedAt: now });
  });

  app.post<{
    Params: { id: string };
    Body: { action: 'approve' | 'reject' | 'request_changes'; reason: string };
  }>('/contributions/:id/moderate', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    if (authUser.role !== 'moderator' && authUser.role !== 'admin') {
      return reply.code(403).send({ error: 'Solo moderadores o administradores pueden moderar aportaciones.' });
    }

    const { action, reason } = request.body ?? {};
    if (!action || !reason?.trim()) {
      return reply.code(400).send({ error: 'Debes indicar acción y motivo de moderación.' });
    }

    const contrib = await db.queryOne<{ id: string; guide_id: string; user_id: string; status: string }>(
      'SELECT * FROM guide_contributions WHERE id = ?',
      [request.params.id]
    );

    if (!contrib) return reply.code(404).send({ error: 'Aportación no encontrada.' });

    const nextStatus =
      action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'changes_requested';
    const now = new Date().toISOString();

    await db.execute('UPDATE guide_contributions SET status = ?, resolved_at = ? WHERE id = ?', [
      nextStatus,
      now,
      contrib.id,
    ]);

    await db.execute(
      `INSERT INTO moderation_actions (id, contribution_id, moderator_id, action, reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [crypto.randomUUID(), contrib.id, authUser.id, action, reason.trim(), now]
    );

    if (action === 'approve') {
      const prevVer = await db.queryOne<{ id: string; version_number: number }>(
        'SELECT id, version_number FROM guide_versions WHERE guide_id = ? ORDER BY version_number DESC LIMIT 1',
        [contrib.guide_id]
      );
      const nextVer = (prevVer?.version_number ?? 1) + 1;
      const newVerId = crypto.randomUUID();
      await db.execute(
        `INSERT INTO guide_versions (id, guide_id, version_number, change_summary, editor_id, reviewed_by, published_at, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'published')`,
        [newVerId, contrib.guide_id, nextVer, `Aportación aprobada: ${reason.trim()}`, contrib.user_id, authUser.id, now]
      );

      if (prevVer) {
        const sourceIdMap = new Map<string, string>();
        const prevSources = await db.queryAll<{
          id: string;
          url: string;
          source_title: string;
          author_name: string;
          license_note: string;
          verified_at: string;
          source_type: string;
        }>('SELECT * FROM guide_sources WHERE guide_version_id = ?', [prevVer.id]);

        for (const s of prevSources) {
          const newSrcId = crypto.randomUUID();
          sourceIdMap.set(s.id, newSrcId);
          await db.execute(
            `INSERT INTO guide_sources (id, guide_version_id, url, source_title, author_name, license_note, verified_at, source_type)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [newSrcId, newVerId, s.url, s.source_title, s.author_name, s.license_note, s.verified_at, s.source_type]
          );
        }

        const actIdMap = new Map<string, string>();
        const prevActs = await db.queryAll<{
          id: string;
          title: string;
          description: string;
          sequence_hint: number;
          estimated_minutes: number;
          spoiler_level: string;
          activity_type: string;
          difficulty: number;
          requires_extra_playthrough: number;
          is_repeatable: number;
        }>('SELECT * FROM activities WHERE guide_version_id = ?', [prevVer.id]);

        for (const a of prevActs) {
          const newActId = crypto.randomUUID();
          actIdMap.set(a.id, newActId);
          await db.execute(
            `INSERT INTO activities (id, guide_version_id, title, description, sequence_hint, estimated_minutes, spoiler_level, activity_type, difficulty, requires_extra_playthrough, is_repeatable)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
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
              a.is_repeatable,
            ]
          );

          const achs = await db.queryAll<{ achievement_id: string }>(
            'SELECT achievement_id FROM activity_achievements WHERE activity_id = ?',
            [a.id]
          );
          for (const aa of achs) {
            await db.execute('INSERT INTO activity_achievements (activity_id, achievement_id) VALUES (?, ?)', [
              newActId,
              aa.achievement_id,
            ]);
          }

          const subs = await db.queryAll<{ step_order: number; instruction: string; achievement_ids: string }>(
            'SELECT step_order, instruction, achievement_ids FROM activity_substeps WHERE activity_id = ?',
            [a.id]
          );
          for (const sub of subs) {
            await db.execute(
              'INSERT INTO activity_substeps (id, activity_id, step_order, instruction, achievement_ids) VALUES (?, ?, ?, ?, ?)',
              [crypto.randomUUID(), newActId, sub.step_order, sub.instruction, sub.achievement_ids]
            );
          }

          const warns = await db.queryAll<{
            warning_type: string;
            severity: string;
            description: string;
            consequence: string | null;
            source_id: string | null;
            confidence: string;
            verified_at: string;
          }>('SELECT * FROM activity_warnings WHERE activity_id = ?', [a.id]);

          for (const w of warns) {
            await db.execute(
              `INSERT INTO activity_warnings (id, activity_id, warning_type, severity, description, consequence, source_id, confidence, verified_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [
                crypto.randomUUID(),
                newActId,
                w.warning_type,
                w.severity,
                w.description,
                w.consequence,
                w.source_id ? sourceIdMap.get(w.source_id) ?? null : null,
                w.confidence,
                w.verified_at,
              ]
            );
          }
        }

        const prevDeps = await db.queryAll<{
          activity_id: string;
          prerequisite_activity_id: string;
          dependency_type: string;
          rationale: string | null;
        }>(
          `SELECT d.* FROM activity_dependencies d
           JOIN activities a ON a.id = d.activity_id
           WHERE a.guide_version_id = ?`,
          [prevVer.id]
        );
        for (const d of prevDeps) {
          const newActId = actIdMap.get(d.activity_id);
          const newPrereqId = actIdMap.get(d.prerequisite_activity_id);
          if (newActId && newPrereqId) {
            await db.execute(
              `INSERT INTO activity_dependencies (activity_id, prerequisite_activity_id, dependency_type, rationale)
               VALUES (?, ?, ?, ?)`,
              [newActId, newPrereqId, d.dependency_type, d.rationale]
            );
          }
        }
      }

      await db.execute('UPDATE guides SET updated_at = ? WHERE id = ?', [now, contrib.guide_id]);
    }

    await logAudit(authUser.id, `contribution_${action}`, 'guide_contribution', contrib.id, { reason });
    return { ok: true, id: contrib.id, status: nextStatus, resolvedAt: now };
  });

  app.post<{ Body: { targetType: string; targetId: string; reason: string } }>(
    '/reports',
    async (request, reply) => {
      const authUser = await requireAuth(request, reply, db);
      if (!authUser) return;

      const { targetType, targetId, reason } = request.body ?? {};
      if (!targetType || !targetId || !reason?.trim()) {
        return reply.code(400).send({ error: 'Completa tipo, objetivo y motivo del reporte.' });
      }

      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.execute(
        `INSERT INTO content_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
         VALUES (?, ?, ?, ?, ?, 'open', ?)`,
        [id, authUser.id, targetType, targetId, reason.trim(), now]
      );

      await logAudit(authUser.id, 'content_reported', targetType, targetId, { reportId: id });
      return reply.code(201).send({ id, status: 'open', createdAt: now });
    }
  );

  app.get('/reports', async (request, reply) => {
    const authUser = await requireAuth(request, reply, db);
    if (!authUser) return;

    if (authUser.role !== 'moderator' && authUser.role !== 'admin') {
      return reply.code(403).send({ error: 'Acceso restringido a moderadores.' });
    }

    const reports = await db.queryAll(
      `SELECT r.*, u.username as reporter_name
       FROM content_reports r JOIN users u ON u.id = r.reporter_id
       ORDER BY r.created_at DESC`
    );
    return { reports };
  });

  return app;
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isEntrypoint) {
  const port = Number(process.env.PORT ?? 4000);
  const host = '0.0.0.0';
  const app = await buildApp();
  await app.listen({ port, host });
  console.log(`Logroteca API escuchando en http://${host}:${port}`);
}
