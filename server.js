import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import {
  createPlayer, getPlayerByNick,
  getStats, saveGameState, loadGameState, getSavedProgress,
  deleteGameState, getLeaderboard, createSession, getSession, deleteSession,
  cleanupExpiredSessions, createGameRun, getGameRun, expireGameRun,
  recordVerifiedRun, cleanupExpiredGameRuns,
  recordRunCheckpoint, getActiveRunProgress,
} from './db.js';
import { validateRunResult } from './runValidation.js';

const app = express();
const PORT = Number(process.env.PORT || 3001);
const SESSION_TTL_MS = Number(process.env.SESSION_TTL_MS || 7 * 24 * 60 * 60 * 1000);
const RUN_TTL_MS = Number(process.env.RUN_TTL_MS || 7 * 24 * 60 * 60 * 1000);
const VALID_POWERUPS = new Set(['bomb', 'fire', 'speed', 'kick', 'detonate', 'shield', 'wall_pass']);
const VALID_DIFFICULTIES = new Set(['EASY', 'MEDIUM', 'HARD']);
const corsOrigins = new Set(
  (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
    .split(',')
    .map(value => value.trim())
    .filter(Boolean),
);

export function isOriginAllowed(origin) {
  return !origin || corsOrigins.has(origin);
}

export function filterPowerUps(powerups) {
  return Array.isArray(powerups)
    ? powerups.filter(type => VALID_POWERUPS.has(type)).slice(0, 50)
    : [];
}

app.set('trust proxy', process.env.TRUST_PROXY === '1' ? 1 : false);
app.use(cors({
  origin(origin, callback) {
    if (isOriginAllowed(origin)) return callback(null, true);
    const error = new Error('Источник запроса не разрешён');
    error.status = 403;
    return callback(error);
  },
}));
app.use(express.json({ limit: '10kb' }));

// ─── Rate Limiter ─────────────────────────────────

const rateLimits = new Map(); // key → { count, resetAt }

function rateLimit(key, maxRequests, windowMs) {
  const now = Date.now();
  let entry = rateLimits.get(key);

  if (!entry || now > entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    rateLimits.set(key, entry);
  }

  entry.count++;
  return entry.count <= maxRequests;
}

// Clean up old entries every 5 minutes
const cleanupTimer = setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimits) {
    if (now > entry.resetAt) rateLimits.delete(key);
  }
  cleanupExpiredSessions(now);
  cleanupExpiredGameRuns(now);
}, 300_000);
cleanupTimer.unref();

// ─── Input Validation ─────────────────────────────

function sanitizeNick(nick) {
  if (typeof nick !== 'string') return null;
  const clean = nick.trim().replace(/[^a-zA-Z0-9а-яА-ЯёЁ_\-]/g, '');
  return clean.length >= 2 && clean.length <= 16 ? clean : null;
}

function sanitizeNumber(val, min, max, fallback) {
  const n = parseInt(val, 10);
  if (isNaN(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeSeed(value) {
  if (typeof value !== 'string') return null;
  return /^[a-zA-Z0-9_-]{1,64}$/.test(value) ? value : null;
}

function strictInteger(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function sanitizeRunId(value) {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value) ? value : null;
}

function generateToken() {
  return randomBytes(32).toString('hex');
}

export function hashToken(token) {
  return createHash('sha256').update(token).digest('hex');
}

export function issueToken(playerId) {
  const token = generateToken();
  createSession(playerId, hashToken(token), Date.now() + SESSION_TTL_MS);
  return token;
}

export function sessionForToken(token) {
  return typeof token === 'string' ? (getSession(hashToken(token)) || null) : null;
}

function authMiddleware(req, res, next) {
  const token = req.headers['x-token'];
  const session = sessionForToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  req.playerId = session.player_id;
  req.tokenHash = session.token_hash;
  next();
}

// ─── Auth ─────────────────────────────────────────

app.post('/api/register', (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!rateLimit(`reg:${ip}`, 5, 60_000)) {
    return res.status(429).json({ error: 'Слишком много попыток. Подождите минуту.' });
  }

  const nick = sanitizeNick(req.body?.nick);
  const password = req.body?.password;

  if (!nick || !password) {
    return res.status(400).json({ error: 'Ник и пароль обязательны' });
  }

  if (typeof password !== 'string' || password.length < 3 || password.length > 64) {
    return res.status(400).json({ error: 'Пароль: 3-64 символа' });
  }

  const existing = getPlayerByNick(nick);
  if (existing) {
    return res.status(409).json({ error: 'Такой ник уже занят' });
  }

  const hash = bcrypt.hashSync(password, 10);
  let result;
  try {
    result = createPlayer(nick, hash);
  } catch (error) {
    if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ error: 'Такой ник уже занят' });
    }
    throw error;
  }
  const token = issueToken(result.lastInsertRowid);

  res.json({ token, player: { id: result.lastInsertRowid, nick }, message: 'Регистрация успешна!' });
});

app.post('/api/login', (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!rateLimit(`login:${ip}`, 10, 60_000)) {
    return res.status(429).json({ error: 'Слишком много попыток. Подождите минуту.' });
  }

  const nick = sanitizeNick(req.body?.nick);
  const password = req.body?.password;

  if (!nick || !password) {
    return res.status(400).json({ error: 'Ник и пароль обязательны' });
  }

  const player = getPlayerByNick(nick);
  if (!player) {
    return res.status(401).json({ error: 'Неверный ник или пароль' });
  }

  if (!bcrypt.compareSync(password, player.password_hash)) {
    return res.status(401).json({ error: 'Неверный ник или пароль' });
  }

  const token = issueToken(player.id);

  res.json({ token, player: { id: player.id, nick: player.nick }, message: 'Вход выполнен!' });
});

app.post('/api/logout', authMiddleware, (req, res) => {
  deleteSession(req.tokenHash);
  res.json({ message: 'Сессия завершена' });
});

// ─── Game State ───────────────────────────────────

app.get('/api/state', authMiddleware, (req, res) => {
  const state = loadGameState(req.playerId);
  res.json({ state });
});

app.post('/api/state', authMiddleware, (req, res) => {
  const {
    level, score, lives, powerups, bombsUsed, totalTimeMs, runSeed,
    saveVersion, difficulty, runId,
  } = req.body || {};

  saveGameState(req.playerId, {
    level: sanitizeNumber(level, 0, 999, 0),
    score: sanitizeNumber(score, 0, 999999, 0),
    lives: sanitizeNumber(lives, 0, 99, 3),
    powerups: filterPowerUps(powerups),
    bombsUsed: sanitizeNumber(bombsUsed, 0, 99999, 0),
    totalTimeMs: sanitizeNumber(totalTimeMs, 0, 999999999, 0),
    runSeed: sanitizeSeed(runSeed),
    saveVersion: sanitizeNumber(saveVersion, 1, 3, 3),
    difficulty: VALID_DIFFICULTIES.has(difficulty) ? difficulty : 'MEDIUM',
    runId: sanitizeRunId(runId),
  });

  res.json({ message: 'Игра сохранена' });
});

app.delete('/api/state', authMiddleware, (req, res) => {
  deleteGameState(req.playerId);
  res.json({ message: 'Сохранение удалено' });
});

// ─── Verified runs and stats ──────────────────────

app.post('/api/runs', authMiddleware, (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!rateLimit(`run-start:${req.playerId}:${ip}`, 10, 60_000)) {
    return res.status(429).json({ error: 'Слишком много новых забегов' });
  }

  const difficulty = VALID_DIFFICULTIES.has(req.body?.difficulty)
    ? req.body.difficulty
    : 'MEDIUM';
  const now = Date.now();
  const run = createGameRun({
    id: randomBytes(16).toString('hex'),
    playerId: req.playerId,
    seed: randomBytes(16).toString('hex'),
    difficulty,
    startedAtMs: now,
    expiresAtMs: now + RUN_TTL_MS,
  });

  res.json({
    run: {
      id: run.id,
      seed: run.seed,
      difficulty: run.difficulty,
      expiresAtMs: run.expires_at_ms,
    },
  });
});

app.post('/api/runs/:runId/finish', authMiddleware, (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!rateLimit(`run-finish:${req.playerId}:${ip}`, 10, 60_000)) {
    return res.status(429).json({ error: 'Слишком много попыток завершения' });
  }

  const runId = sanitizeRunId(req.params.runId);
  if (!runId) return res.status(400).json({ error: 'Некорректный runId' });

  const run = getGameRun(runId, req.playerId);
  if (!run) return res.status(404).json({ error: 'Забег не найден' });
  if (run.status !== 'active') {
    return res.status(409).json({ error: 'Забег уже завершён или отменён' });
  }

  const now = Date.now();
  if (run.expires_at_ms <= now) {
    expireGameRun(runId, req.playerId);
    return res.status(410).json({ error: 'Срок действия забега истёк' });
  }

  const result = {
    level: strictInteger(req.body?.level, 0, 999),
    score: strictInteger(req.body?.score, 0, 999999),
    bombs: strictInteger(req.body?.bombs, 0, 99999),
    timeMs: strictInteger(req.body?.timeMs, 1, 999999999),
  };
  const validation = validateRunResult(run, result, now);
  if (!validation.valid) {
    return res.status(422).json({
      error: 'Результат не прошёл проверку',
      details: validation.errors,
    });
  }

  const recorded = recordVerifiedRun(runId, req.playerId, {
    ...result,
    finishedAtMs: now,
  });
  if (!recorded) return res.status(409).json({ error: 'Забег уже обработан' });

  deleteGameState(req.playerId);
  return res.json({ verified: true });
});

app.post('/api/runs/:runId/checkpoint', authMiddleware, (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!rateLimit(`run-checkpoint:${req.playerId}:${ip}`, 30, 60_000)) {
    return res.status(429).json({ error: 'Слишком много checkpoint-запросов' });
  }

  const runId = sanitizeRunId(req.params.runId);
  if (!runId) return res.status(400).json({ error: 'Некорректный runId' });

  const run = getGameRun(runId, req.playerId);
  if (!run) return res.status(404).json({ error: 'Забег не найден' });
  if (run.status !== 'active') return res.status(409).json({ error: 'Забег не активен' });

  const now = Date.now();
  if (run.expires_at_ms <= now) {
    expireGameRun(runId, req.playerId);
    return res.status(410).json({ error: 'Срок действия забега истёк' });
  }

  const completedLevel = strictInteger(req.body?.completedLevel, 0, 998);
  const reachedLevel = strictInteger(req.body?.reachedLevel, 1, 999);
  const result = {
    level: completedLevel,
    score: strictInteger(req.body?.score, 0, 999999),
    bombs: strictInteger(req.body?.bombs, 0, 99999),
    timeMs: strictInteger(req.body?.timeMs, 1, 999999999),
  };
  const validation = validateRunResult(run, result, now);
  if (!validation.valid || reachedLevel !== completedLevel + 1 ||
      result.score !== validation.bounds.maximum) {
    return res.status(422).json({ error: 'Checkpoint не прошёл проверку' });
  }

  const recorded = recordRunCheckpoint(runId, req.playerId, {
    reachedLevel,
    score: result.score,
    bombs: result.bombs,
    timeMs: result.timeMs,
  });
  if (!recorded) return res.status(409).json({ error: 'Checkpoint уже записан' });
  return res.json({ accepted: true });
});

app.get('/api/stats', authMiddleware, (req, res) => {
  const stats = getStats(req.playerId);
  stats.active_run = getActiveRunProgress(req.playerId) || null;
  stats.saved_progress = getSavedProgress(req.playerId) || null;
  res.json({ stats });
});

// ─── Leaderboard ──────────────────────────────────

app.get('/api/leaderboard', (req, res) => {
  const board = getLeaderboard(10);
  res.json({ leaderboard: board });
});

app.use((req, res) => {
  res.status(404).json({ error: 'Маршрут не найден' });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.status || (error.type === 'entity.parse.failed' ? 400 : 500);
  if (status >= 500) console.error(error);
  return res.status(status).json({
    error: status >= 500 ? 'Внутренняя ошибка сервера' : error.message,
  });
});

// ─── Start ────────────────────────────────────────

const isMainModule = process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1]);
if (isMainModule) {
  app.listen(PORT, () => {
    console.log(`🎮 Bomberman API server running on http://localhost:${PORT}`);
  });
}

export default app;
