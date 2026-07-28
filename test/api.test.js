import test from 'node:test';
import assert from 'node:assert/strict';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('backend persists sessions, filters saves and invalidates tokens on logout', async () => {
  const dbPath = join(tmpdir(), `bomberman-api-${process.pid}-${Date.now()}.db`);
  process.env.DB_PATH = dbPath;
  process.env.CORS_ORIGINS = 'http://allowed.test';
  process.env.SESSION_TTL_MS = '60000';

  const dbModule = await import('../db.js');
  const serverModule = await import(`../server.js?api-test=${Date.now()}`);

  try {
    const playerId = Number(dbModule.createPlayer('api_tester', 'hash').lastInsertRowid);
    const token = serverModule.issueToken(playerId);
    assert.match(token, /^[a-f0-9]{64}$/);
    assert.equal(serverModule.sessionForToken(token).player_id, playerId);

    const powerups = serverModule.filterPowerUps(['fire', 'not-a-real-power']);
    assert.deepEqual(powerups, ['fire']);
    dbModule.saveGameState(playerId, {
      level: 3,
      score: 700,
      lives: 4,
      powerups,
      runSeed: 'api_seed',
    });
    assert.deepEqual(dbModule.loadGameState(playerId).powerups, ['fire']);
    assert.equal(dbModule.loadGameState(playerId).run_seed, 'api_seed');

    assert.equal(serverModule.isOriginAllowed('http://allowed.test'), true);
    assert.equal(serverModule.isOriginAllowed('http://evil.test'), false);

    const routes = serverModule.default.router.stack
      .filter(layer => layer.route)
      .map(layer => layer.route.path);
    assert.equal(routes.includes('/api/stats/update'), false);
    assert.equal(routes.includes('/api/stats/level'), false);
    assert.equal(routes.includes('/api/runs'), true);
    assert.equal(routes.includes('/api/runs/:runId/checkpoint'), true);
    assert.equal(routes.includes('/api/runs/:runId/finish'), true);

    dbModule.deleteSession(serverModule.hashToken(token));
    assert.equal(serverModule.sessionForToken(token), null);

    dbModule.createSession(playerId, 'expired-token-hash', Date.now() - 1);
    dbModule.cleanupExpiredSessions();
    assert.equal(dbModule.getSession('expired-token-hash'), undefined);
  } finally {
    dbModule.default.close();
    delete process.env.DB_PATH;
    delete process.env.CORS_ORIGINS;
    delete process.env.SESSION_TTL_MS;
    await Promise.all([
      rm(dbPath, { force: true }),
      rm(`${dbPath}-shm`, { force: true }),
      rm(`${dbPath}-wal`, { force: true }),
    ]);
  }
});
