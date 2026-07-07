import express from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import {
  createPlayer, getPlayerByNick, getPlayerById,
  updateStats, getStats, saveGameState, loadGameState,
  deleteGameState, getLeaderboard,
} from './db.js';

const app = express();
const PORT = 3001;

app.set('trust proxy', 1);
app.use(cors());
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
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimits) {
    if (now > entry.resetAt) rateLimits.delete(key);
  }
}, 300_000);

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

// ─── Token Store ──────────────────────────────────

const tokens = new Map(); // token → playerId

function generateToken() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function authMiddleware(req, res, next) {
  const token = req.headers['x-token'];
  if (!token || !tokens.has(token)) {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  req.playerId = tokens.get(token);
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
  const result = createPlayer(nick, hash);
  const token = generateToken();
  tokens.set(token, result.lastInsertRowid);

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
    return res.status(404).json({ error: 'Игрок не найден' });
  }

  if (!bcrypt.compareSync(password, player.password_hash)) {
    return res.status(401).json({ error: 'Неверный пароль' });
  }

  const token = generateToken();
  tokens.set(token, player.id);

  res.json({ token, player: { id: player.id, nick: player.nick }, message: 'Вход выполнен!' });
});

// ─── Game State ───────────────────────────────────

app.get('/api/state', authMiddleware, (req, res) => {
  const state = loadGameState(req.playerId);
  res.json({ state });
});

app.post('/api/state', authMiddleware, (req, res) => {
  const { level, score, lives, powerups, bombsUsed, totalTimeMs } = req.body;

  saveGameState(req.playerId, {
    level: sanitizeNumber(level, 0, 999, 0),
    score: sanitizeNumber(score, 0, 999999, 0),
    lives: sanitizeNumber(lives, 0, 99, 3),
    powerups: Array.isArray(powerups) ? powerups.slice(0, 50) : [],
    bombsUsed: sanitizeNumber(bombsUsed, 0, 99999, 0),
    totalTimeMs: sanitizeNumber(totalTimeMs, 0, 999999999, 0),
  });

  res.json({ message: 'Игра сохранена' });
});

app.delete('/api/state', authMiddleware, (req, res) => {
  deleteGameState(req.playerId);
  res.json({ message: 'Сохранение удалено' });
});

// ─── Stats ────────────────────────────────────────

app.get('/api/stats', authMiddleware, (req, res) => {
  const stats = getStats(req.playerId);
  res.json({ stats });
});

app.post('/api/stats/update', authMiddleware, (req, res) => {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  if (!rateLimit(`stats:${ip}`, 30, 60_000)) {
    return res.status(429).json({ error: 'Слишком часто' });
  }

  const { level, score, bombs, timeMs } = req.body;

  updateStats(req.playerId, {
    level: sanitizeNumber(level, 0, 999, 0),
    score: sanitizeNumber(score, 0, 999999, 0),
    bombs: sanitizeNumber(bombs, 0, 99999, 0),
    timeMs: sanitizeNumber(timeMs, 0, 999999999, 0),
  });

  res.json({ message: 'Статистика обновлена' });
});

// ─── Leaderboard ──────────────────────────────────

app.get('/api/leaderboard', (req, res) => {
  const board = getLeaderboard(10);
  res.json({ leaderboard: board });
});

// ─── Start ────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`🎮 Bomberman API server running on http://localhost:${PORT}`);
});
