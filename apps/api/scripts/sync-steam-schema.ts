import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createDatabase } from '../src/db.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_PATH = path.resolve(__dirname, '..', 'src', 'data', 'steam-achievements.json');

interface SteamSchemaAchievement {
  name: string;
  displayName?: string;
  description?: string;
  icon?: string;
  hidden?: number;
}

interface StoredAchievement {
  apiName: string;
  title: string;
  description: string;
  iconUrl?: string;
  hidden: number;
}

interface StoredGameEntry {
  steamAppId: number;
  source: string;
  syncedAt: string;
  achievements: StoredAchievement[];
}

const PILOT_GAMES = [
  { gameId: 'game-fnv', appId: 22380 },
  { gameId: 'game-re2', appId: 883710 },
  { gameId: 'game-bl1', appId: 729040 },
  { gameId: 'game-ark', appId: 2399830 },
];

async function main() {
  const apiKey = process.env.STEAM_WEB_API_KEY;
  const now = new Date().toISOString().slice(0, 10);
  const current: Record<string, StoredGameEntry> = fs.existsSync(DATA_PATH)
    ? JSON.parse(fs.readFileSync(DATA_PATH, 'utf8'))
    : {};

  for (const { gameId, appId } of PILOT_GAMES) {
    if (apiKey) {
      const url = `https://api.steampowered.com/ISteamUserStats/GetSchemaForGame/v2/?key=${encodeURIComponent(apiKey)}&appid=${appId}&l=spanish`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Error HTTP ${res.status} consultando GetSchemaForGame para AppID ${appId}`);
      }
      const data = (await res.json()) as {
        game?: { availableGameStats?: { achievements?: SteamSchemaAchievement[] } };
      };
      const list = data.game?.availableGameStats?.achievements ?? [];
      current[gameId] = {
        steamAppId: appId,
        source: 'ISteamUserStats/GetSchemaForGame/v2',
        syncedAt: now,
        achievements: list.map((a) => ({
          apiName: a.name,
          title: a.displayName ?? a.name,
          description: a.description ?? 'Logro oculto en Steam.',
          iconUrl: a.icon,
          hidden: a.hidden ?? 0,
        })),
      };
      console.log(`[GetSchemaForGame] ${gameId} (${appId}): ${list.length} logros sincronizados.`);
    } else {
      const url = `https://api.steampowered.com/ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002/?gameid=${appId}`;
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Error HTTP ${res.status} consultando porcentajes para AppID ${appId}`);
      }
      const data = (await res.json()) as {
        achievementpercentages?: { achievements?: Array<{ name: string }> };
      };
      const list = data.achievementpercentages?.achievements ?? [];
      const existingMap = new Map(
        (current[gameId]?.achievements ?? []).map((a) => [a.apiName, a])
      );
      current[gameId] = {
        steamAppId: appId,
        source: 'ISteamUserStats/GetGlobalAchievementPercentagesForApp/v0002',
        syncedAt: now,
        achievements: list.map((a) => {
          const prev = existingMap.get(a.name);
          return (
            prev ?? {
              apiName: a.name,
              title: `Logro ${a.name}`,
              description:
                'Pendiente de sincronizar descripción con STEAM_WEB_API_KEY (GetSchemaForGame).',
              hidden: 0,
            }
          );
        }),
      };
      console.log(
        `[Fallback sin STEAM_WEB_API_KEY] ${gameId} (${appId}): ${list.length} api_name oficiales verificados.`
      );
    }
  }

  fs.mkdirSync(path.dirname(DATA_PATH), { recursive: true });
  fs.writeFileSync(DATA_PATH, JSON.stringify(current, null, 2), 'utf8');

  // Sincronización idempotente en Postgres / SQLite (UNIQUE(game_id, api_name))
  const db = await createDatabase();
  const sql = `
    INSERT INTO achievements (id, game_id, api_name, title, description, icon_url, hidden)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(game_id, api_name) DO UPDATE SET
      title = excluded.title,
      description = excluded.description,
      icon_url = excluded.icon_url,
      hidden = excluded.hidden
  `;

  for (const [gameId, entry] of Object.entries(current)) {
    const game = await db.queryOne<{ cover_url: string }>('SELECT cover_url FROM games WHERE id = ?', [gameId]);
    if (!game) continue;
    for (const ach of entry.achievements) {
      await db.execute(sql, [
        crypto.randomUUID(),
        gameId,
        ach.apiName,
        ach.title,
        ach.description,
        ach.iconUrl ?? game.cover_url,
        ach.hidden ?? 0,
      ]);
    }
  }

  await db.close();
  console.log(`Sincronización idempotente completada en JSON y ${db.kind}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
