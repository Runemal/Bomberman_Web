export const CURRENT_SAVE_VERSION = 3;

const DIFFICULTIES = new Set(['EASY', 'MEDIUM', 'HARD']);

const numberOr = (value, fallback) => Number.isFinite(Number(value))
  ? Number(value)
  : fallback;

export function normalizeSaveState(raw) {
  if (!raw) return null;

  return {
    saveVersion: numberOr(raw.save_version ?? raw.saveVersion, 1),
    level: numberOr(raw.level, 0),
    score: numberOr(raw.score, 0),
    lives: numberOr(raw.lives, 3),
    savedPowerUps: Array.isArray(raw.powerups)
      ? raw.powerups
      : (Array.isArray(raw.savedPowerUps) ? raw.savedPowerUps : []),
    bombsUsed: numberOr(raw.bombs_used ?? raw.bombsUsed, 0),
    totalTimeMs: numberOr(raw.total_time_ms ?? raw.totalTimeMs, 0),
    runSeed: raw.run_seed ?? raw.runSeed ?? null,
    runId: raw.run_id ?? raw.runId ?? null,
    difficulty: DIFFICULTIES.has(raw.difficulty) ? raw.difficulty : 'MEDIUM',
  };
}

export function serializeSaveState(state) {
  const normalized = normalizeSaveState(state) || normalizeSaveState({});
  return {
    saveVersion: CURRENT_SAVE_VERSION,
    level: normalized.level,
    score: normalized.score,
    lives: normalized.lives,
    powerups: normalized.savedPowerUps,
    bombsUsed: normalized.bombsUsed,
    totalTimeMs: normalized.totalTimeMs,
    runSeed: normalized.runSeed,
    runId: normalized.runId,
    difficulty: normalized.difficulty,
  };
}
