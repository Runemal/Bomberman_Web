import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CURRENT_SAVE_VERSION, normalizeSaveState, serializeSaveState,
} from '../src/game/SaveState.js';

test('legacy version-one saves are migrated to current scene data', () => {
  const migrated = normalizeSaveState({
    level: 4,
    score: 1200,
    lives: 2,
    powerups: ['fire'],
    bombs_used: 9,
    total_time_ms: 45_000,
  });

  assert.equal(migrated.saveVersion, 1);
  assert.equal(migrated.difficulty, 'MEDIUM');
  assert.equal(migrated.runSeed, null);
  assert.deepEqual(migrated.savedPowerUps, ['fire']);
  assert.equal(migrated.bombsUsed, 9);
});

test('serialized saves always use the latest version and stable field names', () => {
  const serialized = serializeSaveState({
    level: 2,
    score: 500,
    lives: 4,
    savedPowerUps: ['speed'],
    bombsUsed: 3,
    totalTimeMs: 15_000,
    runSeed: 'stable_seed',
    runId: '0123456789abcdef0123456789abcdef',
    difficulty: 'HARD',
  });

  assert.equal(serialized.saveVersion, CURRENT_SAVE_VERSION);
  assert.deepEqual(serialized.powerups, ['speed']);
  assert.equal(serialized.runSeed, 'stable_seed');
  assert.equal(serialized.runId, '0123456789abcdef0123456789abcdef');
  assert.equal(serialized.difficulty, 'HARD');
});
