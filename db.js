import Database from 'better-sqlite3';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Allow overriding the DB location (e.g. a mounted volume in Docker) while
// keeping the project-root default for local dev.
const dbPath = process.env.DB_PATH || join(__dirname, 'bomberman.db');
const db = new Database(dbPath);

// Enable WAL mode for better concurrency
db.pragma('journal_mode = WAL');

// Initialize tables FIRST (must exist before any ALTER-based migration).
db.exec(`
  CREATE TABLE IF NOT EXISTS players (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nick TEXT UNIQUE NOT NULL,
    password_hash TEXT NOT NULL,
    games_played INTEGER DEFAULT 0,
    max_level INTEGER DEFAULT 0,
    max_score INTEGER DEFAULT 0,
    total_score INTEGER DEFAULT 0,
    total_bombs INTEGER DEFAULT 0,
    total_time_ms INTEGER DEFAULT 0,
    fastest_level_ms INTEGER DEFAULT 0,
    fastest_level_num INTEGER DEFAULT 0,
    created_at TEXT DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS game_state (
    player_id INTEGER PRIMARY KEY,
    level INTEGER DEFAULT 0,
    score INTEGER DEFAULT 0,
    lives INTEGER DEFAULT 3,
    powerups TEXT DEFAULT '[]',
    bombs_used INTEGER DEFAULT 0,
    total_time_ms INTEGER DEFAULT 0,
    saved_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(player_id) REFERENCES players(id)
  );
`);

// Migration: add columns to LEGACY databases created before these existed.
// Runs after CREATE so tables exist; throws (and is ignored) if the column is
// already present — this is expected and harmless.
try { db.exec('ALTER TABLE players ADD COLUMN total_bombs INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE players ADD COLUMN total_time_ms INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE players ADD COLUMN fastest_level_ms INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE players ADD COLUMN fastest_level_num INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE game_state ADD COLUMN bombs_used INTEGER DEFAULT 0'); } catch (e) {}
try { db.exec('ALTER TABLE game_state ADD COLUMN total_time_ms INTEGER DEFAULT 0'); } catch (e) {}

// ─── Player queries ───────────────────────────────

export function createPlayer(nick, passwordHash) {
  const stmt = db.prepare('INSERT INTO players (nick, password_hash) VALUES (?, ?)');
  return stmt.run(nick, passwordHash);
}

export function getPlayerByNick(nick) {
  return db.prepare('SELECT * FROM players WHERE nick = ?').get(nick);
}

export function getPlayerById(id) {
  return db.prepare('SELECT * FROM players WHERE id = ?').get(id);
}

// ─── Stats queries ────────────────────────────────

export function updateStats(playerId, { level, score, bombs = 0, timeMs = 0 }) {
  const player = getPlayerById(playerId);
  if (!player) return;

  const maxLevel = Math.max(player.max_level, level);
  const maxScore = Math.max(player.max_score, score);
  const totalScore = player.total_score + score;
  const totalBombs = (player.total_bombs || 0) + bombs;
  const totalTime = (player.total_time_ms || 0) + timeMs;

  // Track fastest level completion
  let fastestMs = player.fastest_level_ms || 0;
  let fastestNum = player.fastest_level_num || 0;
  if (timeMs > 0 && (fastestMs === 0 || timeMs < fastestMs)) {
    fastestMs = timeMs;
    fastestNum = level;
  }

  db.prepare(`
    UPDATE players SET
      games_played = games_played + 1,
      max_level = ?,
      max_score = ?,
      total_score = ?,
      total_bombs = ?,
      total_time_ms = ?,
      fastest_level_ms = ?,
      fastest_level_num = ?
    WHERE id = ?
  `).run(maxLevel, maxScore, totalScore, totalBombs, totalTime, fastestMs, fastestNum, playerId);
}

export function getStats(playerId) {
  return db.prepare(`
    SELECT nick, games_played, max_level, max_score, total_score, total_bombs,
           total_time_ms, fastest_level_ms, fastest_level_num
    FROM players WHERE id = ?
  `).get(playerId);
}

// ─── Game state queries ───────────────────────────

export function saveGameState(playerId, { level, score, lives, powerups, bombsUsed = 0, totalTimeMs = 0 }) {
  const powerupsJson = JSON.stringify(powerups);
  db.prepare(`
    INSERT OR REPLACE INTO game_state (player_id, level, score, lives, powerups, bombs_used, total_time_ms, saved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(playerId, level, score, lives, powerupsJson, bombsUsed, totalTimeMs);
}

export function loadGameState(playerId) {
  const state = db.prepare('SELECT * FROM game_state WHERE player_id = ?').get(playerId);
  if (state) {
    state.powerups = JSON.parse(state.powerups);
  }
  return state;
}

export function deleteGameState(playerId) {
  db.prepare('DELETE FROM game_state WHERE player_id = ?').run(playerId);
}

// ─── Leaderboard ──────────────────────────────────

export function getLeaderboard(limit = 10) {
  return db.prepare(`
    SELECT nick, max_level, max_score, total_score, games_played, total_bombs,
           total_time_ms, fastest_level_ms, fastest_level_num
    FROM players
    ORDER BY max_score DESC
    LIMIT ?
  `).all(limit);
}

export default db;
