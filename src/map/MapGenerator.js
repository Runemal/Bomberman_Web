import { GRID_COLS, GRID_ROWS, CELL } from '../config.js';

export default class MapGenerator {
  /**
   * Generate a map grid.
   * @param {number} blockDensity - 0..1, chance a free cell becomes a block
   * @param {number} playerCount - number of players (for spawn clearing)
   * @returns {number[][]} 2D array of CELL types
   */
  static generate(blockDensity = 0.5, playerCount = 1, random = Math.random) {
    const grid = [];

    for (let row = 0; row < GRID_ROWS; row++) {
      grid[row] = [];
      for (let col = 0; col < GRID_COLS; col++) {
        // Border walls
        if (row === 0 || row === GRID_ROWS - 1 || col === 0 || col === GRID_COLS - 1) {
          grid[row][col] = CELL.WALL;
        }
        // Interior pillars (every even row & col)
        else if (row % 2 === 0 && col % 2 === 0) {
          grid[row][col] = CELL.WALL;
        }
        // Random blocks
        else if (random() < blockDensity) {
          grid[row][col] = CELL.BLOCK;
        }
        else {
          grid[row][col] = CELL.FLOOR;
        }
      }
    }

    // Clear spawn zones (top-left corners for each player)
    const spawns = [
      { row: 1, col: 1 },
      { row: 1, col: GRID_COLS - 2 },
      { row: GRID_ROWS - 2, col: 1 },
      { row: GRID_ROWS - 2, col: GRID_COLS - 2 },
    ];

    for (let i = 0; i < Math.min(playerCount, spawns.length); i++) {
      const { row, col } = spawns[i];
      grid[row][col] = CELL.FLOOR;
      // Clear adjacent cells for escape route
      if (row + 1 < GRID_ROWS - 1) grid[row + 1][col] = CELL.FLOOR;
      if (col + 1 < GRID_COLS - 1) grid[row][col + 1] = CELL.FLOOR;
      if (row - 1 > 0) grid[row - 1][col] = CELL.FLOOR;
      if (col - 1 > 0) grid[row][col - 1] = CELL.FLOOR;
    }

    return grid;
  }

  /**
   * Get spawn positions for players.
   * @param {number} count
   * @returns {{row:number, col:number}[]}
   */
  static getSpawns(count) {
    const all = [
      { row: 1, col: 1 },
      { row: 1, col: GRID_COLS - 2 },
      { row: GRID_ROWS - 2, col: 1 },
      { row: GRID_ROWS - 2, col: GRID_COLS - 2 },
    ];
    return all.slice(0, count);
  }

  /**
   * Get random floor cells for enemy spawning.
   * @param {number[][]} grid
   * @param {number} count
   * @param {number} playerCount
   * @returns {{row:number, col:number}[]}
   */
  static getEnemySpawns(grid, count, playerCount, random = Math.random) {
    const safeSpawns = this.getSpawns(playerCount);
    const safeSet = new Set();

    // Mark spawn zones and their neighbors as unsafe
    safeSpawns.forEach(({ row, col }) => {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          safeSet.add(`${row + dr},${col + dc}`);
        }
      }
    });

    const candidates = [];
    for (let row = 1; row < GRID_ROWS - 1; row++) {
      for (let col = 1; col < GRID_COLS - 1; col++) {
        if (grid[row][col] === CELL.FLOOR && !safeSet.has(`${row},${col}`)) {
          candidates.push({ row, col });
        }
      }
    }

    // Fisher-Yates shuffle
    for (let i = candidates.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
    }
    return candidates.slice(0, count);
  }
}
