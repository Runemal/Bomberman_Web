// Game constants
export const TILE_SIZE = 48;
export const GRID_COLS = 19;  // was 15
export const GRID_ROWS = 15;  // was 13
export const BOARD_WIDTH = GRID_COLS * TILE_SIZE;
export const BOARD_HEIGHT = GRID_ROWS * TILE_SIZE;

// UI offsets
export const HUD_HEIGHT = 48;
export const GAME_WIDTH = Math.min(BOARD_WIDTH, 768);  // Viewport width (scrollable)
export const GAME_HEIGHT = Math.min(BOARD_HEIGHT + HUD_HEIGHT, 624);  // Viewport height

// Cell types
export const CELL = {
  FLOOR: 0,
  WALL: 1,
  BLOCK: 2,
};

// Timing (ms)
export const BOMB_TIMER = 3000;
export const EXPLOSION_DURATION = 500;
export const EXPLOSION_HITBOX_INSET = 4;
export const INVINCIBLE_DURATION = 3000;
export const SHIELD_DURATION = 8000;

// Player defaults
export const DEFAULT_BOMB_COUNT = 1;
export const DEFAULT_FIRE_RANGE = 1;
export const DEFAULT_SPEED = 150;
export const MAX_BOMBS = 8;
export const MAX_FIRE = 8;
export const MAX_SPEED = 300;

// Enemy types
export const ENEMY_TYPES = {
  NORMAL:  { speed: 60,  color: 0x4488ff, label: 'normal',  canPassWalls: false, runsFromBombs: false, chasesPlayer: false },
  FAST:    { speed: 120, color: 0xff4444, label: 'fast',    canPassWalls: false, runsFromBombs: false, chasesPlayer: false },
  SMART:   { speed: 80,  color: 0x44ff44, label: 'smart',   canPassWalls: false, runsFromBombs: false, chasesPlayer: true },
  COWARD:  { speed: 90,  color: 0xffaa00, label: 'coward',  canPassWalls: false, runsFromBombs: true,  chasesPlayer: false },
  GHOST:   { speed: 70,  color: 0xaa44ff, label: 'ghost',   canPassWalls: true,  runsFromBombs: false, chasesPlayer: false },
  HUNTER:  { speed: 110, color: 0xff0066, label: 'hunter',  canPassWalls: false, runsFromBombs: false, chasesPlayer: true },
};

// Power-up types
export const POWERUP_TYPES = ['bomb', 'fire', 'speed', 'kick', 'detonate', 'shield', 'wall_pass'];
export const POWERUP_DROP_CHANCE = 0.35;

// Difficulty settings
export const DIFFICULTY = {
  EASY:   { label: 'Лёгкий', maxPowerUps: 3, enemySpeedMul: 0.8, color: '#44ff44' },
  MEDIUM: { label: 'Средний', maxPowerUps: 2, enemySpeedMul: 1.0, color: '#ffaa00' },
  HARD:   { label: 'Сложный', maxPowerUps: 1, enemySpeedMul: 1.3, color: '#ff4444' },
};

// Player colors & sprite styles
export const PLAYER_COLORS = [0x00aaff, 0xff4444, 0x44cc44, 0xffaa00, 0xaa44ff];
export const PLAYER_SPRITES = [
  { index: 0, name: 'Бомбер', color: '#00aaff', style: 'helmet' },
  { index: 1, name: 'Худи', color: '#ff4444', style: 'cap' },
  { index: 2, name: 'Рейдер', color: '#44cc44', style: 'visor' },
  { index: 3, name: 'Король', color: '#ffaa00', style: 'crown' },
  { index: 4, name: 'Рыцарь', color: '#aa44ff', style: 'armor' },
];

// Key bindings per player
export const PLAYER_KEYS = [
  { up: 'W', down: 'S', left: 'A', right: 'D', bomb: 'SPACE', detonate: 'E' },
];

// Level configs — enemy composition per level (more enemies for bigger map)
const LEVEL_DEFS = [
  { enemies: [{ type: 'NORMAL', count: 4 }], blockDensity: 0.5 },
  { enemies: [{ type: 'NORMAL', count: 3 }, { type: 'FAST', count: 2 }], blockDensity: 0.52 },
  { enemies: [{ type: 'FAST', count: 3 }, { type: 'SMART', count: 2 }], blockDensity: 0.55 },
  { enemies: [{ type: 'FAST', count: 2 }, { type: 'COWARD', count: 2 }, { type: 'SMART', count: 2 }], blockDensity: 0.57 },
  { enemies: [{ type: 'FAST', count: 3 }, { type: 'GHOST', count: 2 }, { type: 'SMART', count: 1 }], blockDensity: 0.58 },
  { enemies: [{ type: 'FAST', count: 2 }, { type: 'GHOST', count: 2 }, { type: 'COWARD', count: 2 }, { type: 'HUNTER', count: 2 }], blockDensity: 0.6 },
  { enemies: [{ type: 'HUNTER', count: 3 }, { type: 'GHOST', count: 2 }, { type: 'COWARD', count: 2 }], blockDensity: 0.62 },
  { enemies: [{ type: 'HUNTER', count: 4 }, { type: 'GHOST', count: 2 }, { type: 'SMART', count: 2 }], blockDensity: 0.65 },
];

const ENEMY_POOL = ['NORMAL', 'FAST', 'SMART', 'COWARD', 'GHOST', 'HUNTER'];

/**
 * Get level config. For levels beyond predefined, generates dynamically.
 * Enemies increase by 1 every 2 levels, types rotate from the pool.
 */
export function getLevelConfig(levelIndex) {
  if (levelIndex < LEVEL_DEFS.length) {
    return LEVEL_DEFS[levelIndex];
  }

  // Dynamic generation for unlimited levels
  const baseLevel = LEVEL_DEFS[LEVEL_DEFS.length - 1];
  const extraLevels = levelIndex - LEVEL_DEFS.length + 1;
  const extraEnemies = Math.floor(extraLevels / 2) + 1; // +1 enemy every 2 levels

  const totalEnemies = baseLevel.enemies.reduce((s, e) => s + e.count, 0) + extraEnemies;
  const density = Math.min(0.75, baseLevel.blockDensity + extraLevels * 0.005);

  // Distribute enemies across types, rotating through pool
  const enemies = [];
  const typesCount = Math.min(ENEMY_POOL.length, 2 + Math.floor(levelIndex / 3));
  const perType = Math.floor(totalEnemies / typesCount);
  const remainder = totalEnemies % typesCount;

  for (let i = 0; i < typesCount; i++) {
    const typeIdx = (levelIndex + i) % ENEMY_POOL.length;
    enemies.push({
      type: ENEMY_POOL[typeIdx],
      count: perType + (i < remainder ? 1 : 0),
    });
  }

  return { enemies, blockDensity: density };
}

// Legacy export for backward compatibility
export const LEVELS = LEVEL_DEFS;
