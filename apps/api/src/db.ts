import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export type SqlParam = string | number | null | boolean | Buffer;

export interface DbClient {
  readonly kind: 'postgres' | 'sqlite';
  queryOne<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T | undefined>;
  queryAll<T = Record<string, unknown>>(sql: string, params?: SqlParam[]): Promise<T[]>;
  execute(sql: string, params?: SqlParam[]): Promise<{ changes: number }>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/**
 * Convierte placeholders `?` (SQLite) a `$1, $2, ...` (PostgreSQL).
 */
function toPostgresParams(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

class SqliteDbClient implements DbClient {
  readonly kind = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    return stmt.get(...(params as SQLInputValue[])) as T | undefined;
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...(params as SQLInputValue[])) as T[];
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const res = stmt.run(...(params as SQLInputValue[]));
    return { changes: Number(res.changes ?? 0) };
  }

  async exec(sql: string): Promise<void> {
    this.db.exec(sql);
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PostgresDbClient implements DbClient {
  readonly kind = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({
      connectionString,
      max: 10,
      idleTimeoutMillis: 30000,
    });
  }

  async queryOne<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T | undefined> {
    const res = await this.pool.query(toPostgresParams(sql), params);
    return (res.rows[0] as T | undefined) ?? undefined;
  }

  async queryAll<T = Record<string, unknown>>(sql: string, params: SqlParam[] = []): Promise<T[]> {
    const res = await this.pool.query(toPostgresParams(sql), params);
    return res.rows as T[];
  }

  async execute(sql: string, params: SqlParam[] = []): Promise<{ changes: number }> {
    const res = await this.pool.query(toPostgresParams(sql), params);
    return { changes: res.rowCount ?? 0 };
  }

  async exec(sql: string): Promise<void> {
    await this.pool.query(sql);
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export interface CreateDatabaseOptions {
  dbPath?: string;
  databaseUrl?: string;
  directDatabaseUrl?: string;
}

export async function createDatabase(options: string | CreateDatabaseOptions = {}): Promise<DbClient> {
  const opts: CreateDatabaseOptions = typeof options === 'string' ? { dbPath: options } : options;

  // Si se solicita explícitamente :memory: o un dbPath específico (pruebas unitarias), usar SQLite.
  // Si hay DATABASE_URL configurada (Neon Postgres), usar pg.Pool con conexiones pooled y directas para DDL.
  const databaseUrl = opts.dbPath ? undefined : (opts.databaseUrl ?? process.env.DATABASE_URL);

  if (databaseUrl) {
    const directUrl = opts.directDatabaseUrl ?? process.env.DATABASE_URL_UNPOOLED ?? databaseUrl;
    const migrationClient = new PostgresDbClient(directUrl);
    await initSchema(migrationClient);
    await migrationClient.close();

    return new PostgresDbClient(databaseUrl);
  }

  const resolvedPath =
    opts.dbPath ?? process.env.LOGROTECA_DB_PATH ?? path.join(__dirname, '..', 'logroteca.sqlite');
  const rawDb = new DatabaseSync(resolvedPath);
  rawDb.exec('PRAGMA foreign_keys = ON;');
  rawDb.exec('PRAGMA journal_mode = WAL;');
  const client = new SqliteDbClient(rawDb);
  await initSchema(client);
  return client;
}

export async function initSchema(db: DbClient): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      role TEXT NOT NULL DEFAULT 'user',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      spoiler_mode TEXT NOT NULL DEFAULT 'hide',
      optimizer_weights TEXT NOT NULL DEFAULT '{"time":1,"playthroughs":30,"repetition":10,"spoilers":15,"difficulty":5}',
      language TEXT NOT NULL DEFAULT 'es',
      theme TEXT NOT NULL DEFAULT 'dark'
    );

    CREATE TABLE IF NOT EXISTS steam_accounts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      steam_id TEXT NOT NULL UNIQUE,
      persona_name TEXT,
      linked_at TEXT NOT NULL,
      sync_status TEXT NOT NULL DEFAULT 'linked',
      last_sync_at TEXT
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      steam_app_id INTEGER NOT NULL UNIQUE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      cover_url TEXT NOT NULL,
      release_date TEXT NOT NULL,
      platform TEXT NOT NULL DEFAULT 'Steam (Windows)',
      catalog_status TEXT NOT NULL DEFAULT 'published'
    );

    -- Decisión 14.2: los DLCs integrados en ediciones base (p. ej. Borderlands GOTY Enhanced)
    -- o actualizaciones gratuitas (p. ej. The Ghost Survivors) se modelan aquí con
    -- steam_app_id = NULL e is_included_in_base = 1, nunca como juegos separados en games.
    CREATE TABLE IF NOT EXISTS game_dlc (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      steam_app_id INTEGER,
      title TEXT NOT NULL,
      is_required INTEGER NOT NULL DEFAULT 0,
      is_included_in_base INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS achievements (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      api_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon_url TEXT NOT NULL,
      hidden INTEGER NOT NULL DEFAULT 0,
      UNIQUE(game_id, api_name)
    );

    CREATE TABLE IF NOT EXISTS user_games (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'planning',
      added_at TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT,
      UNIQUE(user_id, game_id)
    );

    CREATE TABLE IF NOT EXISTS achievement_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'locked',
      unlocked_at TEXT,
      source TEXT NOT NULL DEFAULT 'manual',
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, achievement_id)
    );

    CREATE TABLE IF NOT EXISTS guides (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      creator_id TEXT NOT NULL REFERENCES users(id),
      title TEXT NOT NULL,
      language TEXT NOT NULL DEFAULT 'es',
      game_version TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'published',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guide_versions (
      id TEXT PRIMARY KEY,
      guide_id TEXT NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      change_summary TEXT NOT NULL,
      editor_id TEXT NOT NULL REFERENCES users(id),
      reviewed_by TEXT REFERENCES users(id),
      published_at TEXT,
      status TEXT NOT NULL DEFAULT 'published'
    );

    CREATE TABLE IF NOT EXISTS guide_sources (
      id TEXT PRIMARY KEY,
      guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE,
      url TEXT NOT NULL,
      source_title TEXT NOT NULL,
      author_name TEXT NOT NULL,
      license_note TEXT NOT NULL,
      verified_at TEXT NOT NULL,
      source_type TEXT NOT NULL DEFAULT 'community'
    );

    CREATE TABLE IF NOT EXISTS activities (
      id TEXT PRIMARY KEY,
      guide_version_id TEXT NOT NULL REFERENCES guide_versions(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      sequence_hint INTEGER NOT NULL DEFAULT 1,
      estimated_minutes INTEGER NOT NULL DEFAULT 30,
      spoiler_level TEXT NOT NULL DEFAULT 'none',
      activity_type TEXT NOT NULL DEFAULT 'story',
      difficulty INTEGER NOT NULL DEFAULT 2,
      requires_extra_playthrough INTEGER NOT NULL DEFAULT 0,
      is_repeatable INTEGER NOT NULL DEFAULT 0,
      image_url TEXT,
      image_caption TEXT,
      image_file_id TEXT REFERENCES uploaded_files(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS activity_achievements (
      activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
      PRIMARY KEY (activity_id, achievement_id)
    );

    CREATE TABLE IF NOT EXISTS activity_substeps (
      id TEXT PRIMARY KEY,
      activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      step_order INTEGER NOT NULL,
      instruction TEXT NOT NULL,
      achievement_ids TEXT NOT NULL DEFAULT '[]'
    );

    CREATE TABLE IF NOT EXISTS activity_dependencies (
      activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      prerequisite_activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      dependency_type TEXT NOT NULL DEFAULT 'hard',
      rationale TEXT,
      PRIMARY KEY (activity_id, prerequisite_activity_id),
      CHECK (activity_id != prerequisite_activity_id)
    );

    CREATE TABLE IF NOT EXISTS activity_warnings (
      id TEXT PRIMARY KEY,
      activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      warning_type TEXT NOT NULL,
      severity TEXT NOT NULL DEFAULT 'high',
      description TEXT NOT NULL,
      consequence TEXT,
      source_id TEXT REFERENCES guide_sources(id),
      confidence TEXT NOT NULL DEFAULT 'high',
      verified_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS routes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      guide_version_id TEXT NOT NULL REFERENCES guide_versions(id),
      title TEXT NOT NULL,
      objective TEXT NOT NULL,
      weights_config TEXT NOT NULL,
      estimated_minutes INTEGER NOT NULL DEFAULT 0,
      tradeoffs TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS route_steps (
      id TEXT PRIMARY KEY,
      route_id TEXT NOT NULL REFERENCES routes(id) ON DELETE CASCADE,
      activity_id TEXT NOT NULL REFERENCES activities(id) ON DELETE CASCADE,
      step_order INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      rationale TEXT NOT NULL,
      actionable_steps TEXT NOT NULL DEFAULT '[]',
      UNIQUE(route_id, step_order)
    );

    CREATE TABLE IF NOT EXISTS user_notes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_id TEXT NOT NULL REFERENCES games(id) ON DELETE CASCADE,
      activity_id TEXT REFERENCES activities(id) ON DELETE SET NULL,
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS guide_contributions (
      id TEXT PRIMARY KEY,
      guide_id TEXT NOT NULL REFERENCES guides(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      contribution_type TEXT NOT NULL,
      proposed_content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      submitted_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS moderation_actions (
      id TEXT PRIMARY KEY,
      contribution_id TEXT NOT NULL REFERENCES guide_contributions(id) ON DELETE CASCADE,
      moderator_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL,
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS uploaded_files (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      bucket TEXT NOT NULL,
      object_key TEXT NOT NULL UNIQUE,
      filename TEXT NOT NULL,
      content_type TEXT NOT NULL,
      size_bytes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id TEXT PRIMARY KEY,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id TEXT NOT NULL,
      metadata TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
  `);

  if (db.kind === 'sqlite') {
    const routeStepCols = await db.queryAll<{ name: string }>('PRAGMA table_info(route_steps)');
    if (!routeStepCols.some((c) => c.name === 'actionable_steps')) {
      await db.exec("ALTER TABLE route_steps ADD COLUMN actionable_steps TEXT NOT NULL DEFAULT '[]';");
    }
    const actCols = await db.queryAll<{ name: string }>('PRAGMA table_info(activities)');
    if (!actCols.some((c) => c.name === 'image_url')) {
      await db.exec('ALTER TABLE activities ADD COLUMN image_url TEXT;');
    }
    if (!actCols.some((c) => c.name === 'image_caption')) {
      await db.exec('ALTER TABLE activities ADD COLUMN image_caption TEXT;');
    }
    if (!actCols.some((c) => c.name === 'image_file_id')) {
      await db.exec('ALTER TABLE activities ADD COLUMN image_file_id TEXT;');
    }
  } else {
    await db.exec("ALTER TABLE route_steps ADD COLUMN IF NOT EXISTS actionable_steps TEXT NOT NULL DEFAULT '[]';");
    await db.exec('ALTER TABLE activities ADD COLUMN IF NOT EXISTS image_url TEXT;');
    await db.exec('ALTER TABLE activities ADD COLUMN IF NOT EXISTS image_caption TEXT;');
    await db.exec('ALTER TABLE activities ADD COLUMN IF NOT EXISTS image_file_id TEXT;');
  }
}
