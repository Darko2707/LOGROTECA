import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createDatabase(dbPath?: string): DatabaseSync {
  const resolvedPath =
    dbPath ?? process.env.LOGROTECA_DB_PATH ?? path.join(__dirname, '..', 'logroteca.sqlite');
  const db = new DatabaseSync(resolvedPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  initSchema(db);
  return db;
}

export function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      auth_provider TEXT NOT NULL DEFAULT 'local',
      role TEXT NOT NULL DEFAULT 'user', -- visitor | user | collaborator | moderator | admin
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_preferences (
      user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      spoiler_mode TEXT NOT NULL DEFAULT 'hide', -- hide | show | on_demand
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
      status TEXT NOT NULL DEFAULT 'planning', -- planning | playing | completed
      added_at TEXT NOT NULL,
      started_at TEXT,
      completed_at TEXT,
      UNIQUE(user_id, game_id)
    );

    CREATE TABLE IF NOT EXISTS achievement_progress (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      achievement_id TEXT NOT NULL REFERENCES achievements(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'locked', -- locked | unlocked
      unlocked_at TEXT,
      source TEXT NOT NULL DEFAULT 'manual', -- manual | steam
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
      status TEXT NOT NULL DEFAULT 'published', -- draft | pending_review | published | rejected | archived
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
      spoiler_level TEXT NOT NULL DEFAULT 'none', -- none | mild | major
      activity_type TEXT NOT NULL DEFAULT 'story',
      difficulty INTEGER NOT NULL DEFAULT 2,
      requires_extra_playthrough INTEGER NOT NULL DEFAULT 0,
      is_repeatable INTEGER NOT NULL DEFAULT 0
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
      warning_type TEXT NOT NULL, -- missable | point_of_no_return | buggy | multi_playthrough
      severity TEXT NOT NULL DEFAULT 'high', -- low | medium | high | critical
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
      status TEXT NOT NULL DEFAULT 'pending', -- pending | in_progress | completed | skipped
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
      contribution_type TEXT NOT NULL, -- correction | warning | source | activity
      proposed_content TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected | changes_requested
      submitted_at TEXT NOT NULL,
      resolved_at TEXT
    );

    CREATE TABLE IF NOT EXISTS moderation_actions (
      id TEXT PRIMARY KEY,
      contribution_id TEXT NOT NULL REFERENCES guide_contributions(id) ON DELETE CASCADE,
      moderator_id TEXT NOT NULL REFERENCES users(id),
      action TEXT NOT NULL, -- approve | reject | request_changes
      reason TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS content_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL, -- guide | activity | warning | source
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open', -- open | resolved | dismissed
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

  // Migración segura para bases existentes sin perder datos
  const routeStepCols = db.prepare('PRAGMA table_info(route_steps)').all() as Array<{ name: string }>;
  if (!routeStepCols.some((c) => c.name === 'actionable_steps')) {
    db.exec("ALTER TABLE route_steps ADD COLUMN actionable_steps TEXT NOT NULL DEFAULT '[]';");
  }
}
