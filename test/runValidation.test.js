import test from 'node:test';
import assert from 'node:assert/strict';

import {
  scoreBoundsForLevel, validateRunResult,
} from '../runValidation.js';

const now = 1_000_000;
const run = { started_at_ms: now - 60_000 };

test('a plausible result inside level score bounds is accepted', () => {
  assert.deepEqual(scoreBoundsForLevel(1), { minimum: 400, maximum: 900 });
  const validation = validateRunResult(run, {
    level: 1,
    score: 900,
    bombs: 10,
    timeMs: 30_000,
  }, now);
  assert.equal(validation.valid, true);
});

test('direct level and score inflation is rejected', () => {
  const validation = validateRunResult(run, {
    level: 999,
    score: 999999,
    bombs: 1,
    timeMs: 30_000,
  }, now);
  assert.equal(validation.valid, false);
  assert.equal(validation.errors.includes('score-not-aligned'), true);
  assert.equal(validation.errors.includes('score-too-low-for-level'), true);
});

test('impossible score, bomb frequency and client clock are rejected', () => {
  const validation = validateRunResult(run, {
    level: 0,
    score: 500,
    bombs: 1000,
    timeMs: 80_000,
  }, now);
  assert.equal(validation.valid, false);
  assert.equal(validation.errors.includes('score-exceeds-level-maximum'), true);
  assert.equal(validation.errors.includes('time-exceeds-run-lifetime'), true);
  assert.equal(validation.errors.includes('bomb-count-exceeds-cooldown'), true);
});

test('enemy score cannot be submitted before any possible bomb explosion', () => {
  const validation = validateRunResult(run, {
    level: 0,
    score: 400,
    bombs: 0,
    timeMs: 1,
  }, now);
  assert.equal(validation.valid, false);
  assert.equal(validation.errors.includes('score-without-bombs'), true);
  assert.equal(validation.errors.includes('run-faster-than-physical-minimum'), true);
});
