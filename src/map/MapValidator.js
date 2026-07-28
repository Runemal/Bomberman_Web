import { CELL } from '../config.js';

const DIRECTIONS = [
  { dr: -1, dc: 0 },
  { dr: 1, dc: 0 },
  { dr: 0, dc: -1 },
  { dr: 0, dc: 1 },
];

function key(row, col) {
  return `${row},${col}`;
}

export default class MapValidator {
  static reachableCells(grid, start, { blocksPassable = false } = {}) {
    const reachable = new Set();
    if (!start || grid[start.row]?.[start.col] === undefined) return reachable;

    const isPassable = cell =>
      cell === CELL.FLOOR || (blocksPassable && cell === CELL.BLOCK);
    if (!isPassable(grid[start.row][start.col])) return reachable;

    const queue = [start];
    reachable.add(key(start.row, start.col));

    while (queue.length > 0) {
      const current = queue.shift();
      for (const { dr, dc } of DIRECTIONS) {
        const row = current.row + dr;
        const col = current.col + dc;
        if (row < 0 || row >= grid.length || col < 0 || col >= grid[row].length) continue;
        const nextKey = key(row, col);
        if (reachable.has(nextKey) || !isPassable(grid[row][col])) continue;
        reachable.add(nextKey);
        queue.push({ row, col });
      }
    }

    return reachable;
  }

  static validateGeneratedMap(grid, playerSpawns) {
    const errors = [];
    const start = playerSpawns[0];
    if (!start || grid[start.row]?.[start.col] !== CELL.FLOOR) {
      errors.push('player-spawn-not-floor');
      return { valid: false, errors };
    }

    const immediate = this.reachableCells(grid, start);
    if (immediate.size < 3) errors.push('player-has-no-escape-route');

    const eventual = this.reachableCells(grid, start, { blocksPassable: true });
    for (let row = 0; row < grid.length; row++) {
      for (let col = 0; col < grid[row].length; col++) {
        if (grid[row][col] !== CELL.WALL && !eventual.has(key(row, col))) {
          errors.push(`unreachable-cell:${row},${col}`);
        }
      }
    }

    return { valid: errors.length === 0, errors, immediate, eventual };
  }

  static validateEntities(grid, playerSpawn, enemySpawns, doorCell) {
    const errors = [];
    const eventual = this.reachableCells(grid, playerSpawn, { blocksPassable: true });

    for (const spawn of enemySpawns) {
      if (grid[spawn.row]?.[spawn.col] !== CELL.FLOOR) {
        errors.push(`enemy-not-on-floor:${spawn.row},${spawn.col}`);
      } else if (!eventual.has(key(spawn.row, spawn.col))) {
        errors.push(`enemy-unreachable:${spawn.row},${spawn.col}`);
      }
    }

    if (!doorCell || grid[doorCell.row]?.[doorCell.col] !== CELL.BLOCK) {
      errors.push('door-not-hidden-under-block');
    } else if (!eventual.has(key(doorCell.row, doorCell.col))) {
      errors.push('door-unreachable');
    }

    return { valid: errors.length === 0, errors };
  }
}
