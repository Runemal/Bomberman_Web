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
db.pragma('foreign_keys = ON');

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
    run_seed TEXT,
    save_version INTEGER DEFAULT 1,
    difficulty TEXT DEFAULT 'MEDIUM',
    run_id TEXT,
    saved_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(player_id) REFERENCES players(id)
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    player_id INTEGER NOT NULL,
    expires_at_ms INTEGER NOT NULL,
    created_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY(player_id) REFERENCES players(id)
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at_ms);

  CREATE TABLE IF NOT EXISTS game_runs (
    id TEXT PRIMARY KEY,
    player_id INTEGER NOT NULL,
    seed TEXT NOT NULL,
    difficulty TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    started_at_ms INTEGER NOT NULL,
    expires_at_ms INTEGER NOT NULL,
    finished_at_ms INTEGER,
    level INTEGER,
    score INTEGER,
    bombs INTEGER,
    time_ms INTEGER,
    checkpoint_level INTEGER,
    checkpoint_score INTEGER,
    checkpoint_bombs INTEGER,
    checkpoint_time_ms INTEGER,
    verified INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY(player_id) REFERENCES players(id)
  );

  CREATE INDEX IF NOT EXISTS idx_game_runs_player_status
    ON game_runs(player_id, status);
  CREATE INDEX IF NOT EXISTS idx_game_runs_verified_score
    ON game_runs(verified, score DESC);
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
try { db.exec('ALTER TABLE game_state ADD COLUMN run_seed TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE game_state ADD COLUMN save_version INTEGER DEFAULT 1'); } catch (e) {}
try { db.exec("ALTER TABLE game_state ADD COLUMN difficulty TEXT DEFAULT 'MEDIUM'"); } catch (e) {}
try { db.exec('ALTER TABLE game_state ADD COLUMN run_id TEXT'); } catch (e) {}
try { db.exec('ALTER TABLE game_runs ADD COLUMN checkpoint_level INTEGER'); } catch (e) {}
try { db.exec('ALTER TABLE game_runs ADD COLUMN checkpoint_score INTEGER'); } catch (e) {}
try { db.exec('ALTER TABLE game_runs ADD COLUMN checkpoint_bombs INTEGER'); } catch (e) {}
try { db.exec('ALTER TABLE game_runs ADD COLUMN checkpoint_time_ms INTEGER'); } catch (e) {}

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

// ─── Session queries ──────────────────────────────

export function createSession(playerId, tokenHash, expiresAtMs) {
  return db.prepare(`
    INSERT INTO sessions (token_hash, player_id, expires_at_ms)
    VALUES (?, ?, ?)
  `).run(tokenHash, playerId, expiresAtMs);
}

export function getSession(tokenHash, nowMs = Date.now()) {
  return db.prepare(`
    SELECT token_hash, player_id, expires_at_ms
    FROM sessions
    WHERE token_hash = ? AND expires_at_ms > ?
  `).get(tokenHash, nowMs);
}

export function deleteSession(tokenHash) {
  return db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
}

export function deletePlayerSessions(playerId) {
  return db.prepare('DELETE FROM sessions WHERE player_id = ?').run(playerId);
}

export function cleanupExpiredSessions(nowMs = Date.now()) {
  return db.prepare('DELETE FROM sessions WHERE expires_at_ms <= ?').run(nowMs);
}

// ─── Verified game runs ───────────────────────────

export function createGameRun({
  id, playerId, seed, difficulty, startedAtMs, expiresAtMs,
}) {
  const transaction = db.transaction(() => {
    db.prepare(`
      UPDATE game_runs SET status = 'abandoned'
      WHERE player_id = ? AND status = 'active'
    `).run(playerId);
    db.prepare(`
      INSERT INTO game_runs
        (id, player_id, seed, difficulty, status, started_at_ms, expires_at_ms)
      VALUES (?, ?, ?, ?, 'active', ?, ?)
    `).run(id, playerId, seed, difficulty, startedAtMs, expiresAtMs);
  });
  transaction();
  return getGameRun(id, playerId);
}

export function getGameRun(id, playerId) {
  return db.prepare(`
    SELECT * FROM game_runs WHERE id = ? AND player_id = ?
  `).get(id, playerId);
}

export function expireGameRun(id, playerId) {
  return db.prepare(`
    UPDATE game_runs SET status = 'expired'
    WHERE id = ? AND player_id = ? AND status = 'active'
  `).run(id, playerId);
}

export function cleanupExpiredGameRuns(nowMs = Date.now()) {
  return db.prepare(`
    UPDATE game_runs SET status = 'expired'
    WHERE status = 'active' AND expires_at_ms <= ?
  `).run(nowMs);
}

export function recordVerifiedRun(id, playerId, {
  level, score, bombs, timeMs, finishedAtMs,
}) {
  const result = db.prepare(`
    UPDATE game_runs SET
      status = 'finished', finished_at_ms = ?, level = ?, score = ?,
      bombs = ?, time_ms = ?, verified = 1
    WHERE id = ? AND player_id = ? AND status = 'active'
  `).run(finishedAtMs, level, score, bombs, timeMs, id, playerId);
  return result.changes === 1;
}

export function recordRunCheckpoint(id, playerId, {
  reachedLevel, score, bombs, timeMs,
}) {
  const result = db.prepare(`
    UPDATE game_runs SET
      checkpoint_level = ?, checkpoint_score = ?, checkpoint_bombs = ?,
      checkpoint_time_ms = ?
    WHERE id = ? AND player_id = ? AND status = 'active'
      AND (checkpoint_level IS NULL OR checkpoint_level < ?)
      AND (checkpoint_score IS NULL OR checkpoint_score <= ?)
      AND (checkpoint_bombs IS NULL OR checkpoint_bombs <= ?)
      AND (checkpoint_time_ms IS NULL OR checkpoint_time_ms <= ?)
  `).run(
    reachedLevel, score, bombs, timeMs, id, playerId,
    reachedLevel, score, bombs, timeMs,
  );
  return result.changes === 1;
}

export function getActiveRunProgress(playerId, nowMs = Date.now()) {
  return db.prepare(`
    SELECT id, difficulty, started_at_ms, expires_at_ms,
           checkpoint_level, checkpoint_score, checkpoint_bombs,
           checkpoint_time_ms
    FROM game_runs
    WHERE player_id = ? AND status = 'active' AND expires_at_ms > ?
    ORDER BY started_at_ms DESC
    LIMIT 1
  `).get(playerId, nowMs);
}

// ─── Stats queries (verified runs only) ───────────

export function getStats(playerId) {
  return db.prepare(`
    SELECT p.nick,
           COUNT(r.id) AS games_played,
           COALESCE(MAX(r.level), 0) AS max_level,
           COALESCE(MAX(r.score), 0) AS max_score,
           COALESCE(SUM(r.score), 0) AS total_score,
           COALESCE(SUM(r.bombs), 0) AS total_bombs,
           COALESCE(SUM(r.time_ms), 0) AS total_time_ms,
           0 AS fastest_level_ms,
           0 AS fastest_level_num
    FROM players p
    LEFT JOIN game_runs r
      ON r.player_id = p.id AND r.verified = 1 AND r.status = 'finished'
    WHERE p.id = ?
    GROUP BY p.id, p.nick
  `).get(playerId);
}

// ─── Game state queries ───────────────────────────

export function saveGameState(playerId, {
  level, score, lives, powerups, bombsUsed = 0, totalTimeMs = 0, runSeed = null,
  saveVersion = 3, difficulty = 'MEDIUM', runId = null,
}) {
  const powerupsJson = JSON.stringify(powerups);
  db.prepare(`
    INSERT OR REPLACE INTO game_state
      (player_id, level, score, lives, powerups, bombs_used, total_time_ms,
       run_seed, save_version, difficulty, run_id, saved_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
  `).run(
    playerId, level, score, lives, powerupsJson, bombsUsed, totalTimeMs,
    runSeed, saveVersion, difficulty, runId,
  );
}

export function loadGameState(playerId) {
  const state = db.prepare('SELECT * FROM game_state WHERE player_id = ?').get(playerId);
  if (state) {
    state.powerups = JSON.parse(state.powerups);
  }
  return state;
}

export function getSavedProgress(playerId) {
  return db.prepare(`
    SELECT level, score, lives, bombs_used, total_time_ms,
           difficulty, saved_at
    FROM game_state
    WHERE player_id = ?
  `).get(playerId);
}

export function deleteGameState(playerId) {
  db.prepare('DELETE FROM game_state WHERE player_id = ?').run(playerId);
}

// ─── Leaderboard ──────────────────────────────────

export function getLeaderboard(limit = 10) {
  return db.prepare(`
    SELECT p.nick,
           MAX(r.level) AS max_level,
           MAX(r.score) AS max_score,
           SUM(r.score) AS total_score,
           COUNT(r.id) AS games_played,
           SUM(r.bombs) AS total_bombs,
           SUM(r.time_ms) AS total_time_ms,
           0 AS fastest_level_ms,
           0 AS fastest_level_num
    FROM game_runs r
    JOIN players p ON p.id = r.player_id
    WHERE r.verified = 1 AND r.status = 'finished'
    GROUP BY p.id, p.nick
    ORDER BY max_score DESC, max_level DESC, total_time_ms ASC
    LIMIT ?
  `).all(limit);
}

export default db;
