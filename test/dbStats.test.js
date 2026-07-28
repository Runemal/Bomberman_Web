import test from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('stats and leaderboard are calculated only from verified runs', async () => {
  const dbPath = join(tmpdir(), `bomberman-stats-${process.pid}-${Date.now()}.db`);
  process.env.DB_PATH = dbPath;

  const dbModule = await import(`../db.js?stats-test=${Date.now()}`);
  const playerId = Number(dbModule.createPlayer('stats_tester', 'hash').lastInsertRowid);
  const now = Date.now();

  dbModule.createGameRun({
    id: 'unverified-run',
    playerId,
    seed: 'seed-one',
    difficulty: 'MEDIUM',
    startedAtMs: now - 20_000,
    expiresAtMs: now + 60_000,
  });

  let stats = dbModule.getStats(playerId);
  assert.equal(stats.games_played, 0);
  assert.equal(stats.total_score, 0);
  assert.deepEqual(dbModule.getLeaderboard(), []);

  assert.equal(dbModule.recordRunCheckpoint('unverified-run', playerId, {
    reachedLevel: 1,
    score: 400,
    bombs: 3,
    timeMs: 20_000,
  }), true);
  assert.equal(dbModule.recordRunCheckpoint('unverified-run', playerId, {
    reachedLevel: 1,
    score: 999_999,
    bombs: 0,
    timeMs: 1,
  }), false);
  assert.equal(dbModule.recordRunCheckpoint('unverified-run', playerId, {
    reachedLevel: 2,
    score: 900,
    bombs: 4,
    timeMs: 19_999,
  }), false);

  const activeProgress = dbModule.getActiveRunProgress(playerId, now);
  assert.equal(activeProgress.id, 'unverified-run');
  assert.equal(activeProgress.checkpoint_level, 1);
  assert.equal(activeProgress.checkpoint_score, 400);

  // Checkpoints are explicitly informational and never count as verified stats.
  stats = dbModule.getStats(playerId);
  assert.equal(stats.games_played, 0);
  assert.equal(stats.total_score, 0);
  assert.deepEqual(dbModule.getLeaderboard(), []);

  dbModule.createGameRun({
    id: 'verified-run',
    playerId,
    seed: 'seed-two',
    difficulty: 'HARD',
    startedAtMs: now - 30_000,
    expiresAtMs: now + 60_000,
  });
  assert.equal(dbModule.getGameRun('unverified-run', playerId).status, 'abandoned');
  assert.equal(dbModule.getActiveRunProgress(playerId, now).id, 'verified-run');

  assert.equal(dbModule.recordVerifiedRun('verified-run', playerId, {
    level: 1,
    score: 900,
    bombs: 7,
    timeMs: 30_000,
    finishedAtMs: now,
  }), true);
  assert.equal(dbModule.recordVerifiedRun('verified-run', playerId, {
    level: 9,
    score: 999999,
    bombs: 999,
    timeMs: 1,
    finishedAtMs: now,
  }), false);

  stats = dbModule.getStats(playerId);
  assert.equal(stats.games_played, 1);
  assert.equal(stats.max_level, 1);
  assert.equal(stats.max_score, 900);
  assert.equal(stats.total_score, 900);
  assert.equal(stats.total_bombs, 7);
  assert.equal(stats.total_time_ms, 30_000);

  const leaderboard = dbModule.getLeaderboard();
  assert.equal(leaderboard.length, 1);
  assert.equal(leaderboard[0].nick, 'stats_tester');
  assert.equal(leaderboard[0].max_score, 900);

  dbModule.saveGameState(playerId, {
    level: 2,
    score: 1_100,
    lives: 4,
    powerups: ['fire'],
    bombsUsed: 7,
    totalTimeMs: 30_000,
    runSeed: 'repeatable_seed',
    runId: '0123456789abcdef0123456789abcdef',
    saveVersion: 3,
    difficulty: 'HARD',
  });
  const savedState = dbModule.loadGameState(playerId);
  assert.equal(savedState.run_seed, 'repeatable_seed');
  assert.equal(savedState.run_id, '0123456789abcdef0123456789abcdef');
  assert.equal(savedState.save_version, 3);

  const savedProgress = dbModule.getSavedProgress(playerId);
  assert.equal(savedProgress.level, 2);
  assert.equal(savedProgress.score, 1_100);
  assert.equal(savedProgress.lives, 4);
  assert.equal(savedProgress.bombs_used, 7);
  assert.equal(savedProgress.difficulty, 'HARD');

  // A resumable save is visible to its owner, but cannot change verified totals.
  stats = dbModule.getStats(playerId);
  assert.equal(stats.games_played, 1);
  assert.equal(stats.total_score, 900);
  assert.equal(dbModule.getLeaderboard()[0].max_score, 900);

  dbModule.deleteGameState(playerId);
  assert.equal(dbModule.getSavedProgress(playerId), undefined);

  dbModule.default.close();
  delete process.env.DB_PATH;
  await Promise.all([
    rm(dbPath, { force: true }),
    rm(`${dbPath}-shm`, { force: true }),
    rm(`${dbPath}-wal`, { force: true }),
  ]);
});
