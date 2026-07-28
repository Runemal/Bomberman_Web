import { getLevelConfig } from './src/config.js';

const SCORE_PER_ENEMY = 100;
const BOMB_COOLDOWN_MS = 250;
const RESULT_CLOCK_TOLERANCE_MS = 10_000;
const FIRST_EXPLOSION_MIN_MS = 3_000;
const MIN_COMPLETED_LEVEL_MS = 500;

export function enemyCountForLevel(level) {
  return getLevelConfig(level).enemies.reduce((sum, group) => sum + group.count, 0);
}

export function scoreBoundsForLevel(level) {
  let minimum = 0;
  for (let index = 0; index < level; index++) {
    minimum += enemyCountForLevel(index) * SCORE_PER_ENEMY;
  }
  const maximum = minimum + enemyCountForLevel(level) * SCORE_PER_ENEMY;
  return { minimum, maximum };
}

export function validateRunResult(run, result, nowMs = Date.now()) {
  const errors = [];
  const { level, score, bombs, timeMs } = result;

  if (!Number.isInteger(level) || level < 0 || level > 999) errors.push('invalid-level');
  if (!Number.isInteger(score) || score < 0 || score > 999999) errors.push('invalid-score');
  if (!Number.isInteger(bombs) || bombs < 0 || bombs > 99999) errors.push('invalid-bombs');
  if (!Number.isInteger(timeMs) || timeMs < 1 || timeMs > 999999999) errors.push('invalid-time');
  if (errors.length > 0) return { valid: false, errors };

  const bounds = scoreBoundsForLevel(level);
  if (score % SCORE_PER_ENEMY !== 0) errors.push('score-not-aligned');
  if (score < bounds.minimum) errors.push('score-too-low-for-level');
  if (score > bounds.maximum) errors.push('score-exceeds-level-maximum');
  if (score > 0 && bombs < 1) errors.push('score-without-bombs');

  const minimumRunTime = score > 0
    ? Math.max(FIRST_EXPLOSION_MIN_MS, level * MIN_COMPLETED_LEVEL_MS)
    : 1;
  if (timeMs < minimumRunTime) errors.push('run-faster-than-physical-minimum');

  const wallElapsed = Math.max(0, nowMs - run.started_at_ms);
  if (timeMs > wallElapsed + RESULT_CLOCK_TOLERANCE_MS) errors.push('time-exceeds-run-lifetime');

  const maximumBombs = Math.floor(timeMs / BOMB_COOLDOWN_MS) + 1;
  if (bombs > maximumBombs) errors.push('bomb-count-exceeds-cooldown');

  return {
    valid: errors.length === 0,
    errors,
    bounds,
    maximumBombs,
    minimumRunTime,
  };
}
