import { CELL } from '../config.js';
import { resolveExplosion } from './explosionResolver.js';

export const GRID_DIRECTIONS = [
  { dir: 0, dr: -1, dc: 0 },
  { dir: 1, dr: 1, dc: 0 },
  { dir: 2, dr: 0, dc: -1 },
  { dir: 3, dr: 0, dc: 1 },
];

const key = (row, col) => `${row},${col}`;

function isPassable(grid, row, col, allowBlocks, blockedCells, goal = null) {
  if (row < 0 || row >= grid.length || col < 0 || col >= grid[row].length) return false;
  const cell = grid[row][col];
  if (cell !== CELL.FLOOR && !(allowBlocks && cell === CELL.BLOCK)) return false;
  return !blockedCells.has(key(row, col)) || (goal && row === goal.row && col === goal.col);
}

export default class EnemyNavigator {
  static availableDirections(grid, row, col, {
    allowBlocks = false,
    blockedCells = new Set(),
  } = {}) {
    return GRID_DIRECTIONS
      .filter(({ dr, dc }) => isPassable(
        grid, row + dr, col + dc, allowBlocks, blockedCells,
      ))
      .map(({ dir }) => dir);
  }

  static directionTowards(grid, start, goal, {
    allowBlocks = false,
    blockedCells = new Set(),
  } = {}) {
    if (!goal || (start.row === goal.row && start.col === goal.col)) return null;

    const visited = new Set([key(start.row, start.col)]);
    const queue = [{ ...start, firstDir: null }];

    while (queue.length > 0) {
      const current = queue.shift();
      for (const { dir, dr, dc } of GRID_DIRECTIONS) {
        const row = current.row + dr;
        const col = current.col + dc;
        const nextKey = key(row, col);
        if (visited.has(nextKey) || !isPassable(
          grid, row, col, allowBlocks, blockedCells, goal,
        )) continue;

        const firstDir = current.firstDir ?? dir;
        if (row === goal.row && col === goal.col) return firstDir;
        visited.add(nextKey);
        queue.push({ row, col, firstDir });
      }
    }

    return null;
  }

  static dangerCells(grid, bombs) {
    const danger = new Set();
    for (const bomb of bombs) {
      if (!bomb.active) continue;
      const result = resolveExplosion(grid, bomb, bombs);
      for (const cell of result.allCells) danger.add(cell);
    }
    return danger;
  }

  static directionToSafety(grid, start, bombs, {
    allowBlocks = false,
    maxDepth = 8,
  } = {}) {
    const danger = this.dangerCells(grid, bombs);
    if (!danger.has(key(start.row, start.col))) return null;

    const blockedCells = new Set(
      bombs.filter(bomb => bomb.active).map(bomb => key(bomb.gridRow, bomb.gridCol)),
    );
    blockedCells.delete(key(start.row, start.col));

    const visited = new Set([key(start.row, start.col)]);
    const queue = [{ ...start, firstDir: null, depth: 0 }];

    while (queue.length > 0) {
      const current = queue.shift();
      if (current.depth > 0 && !danger.has(key(current.row, current.col))) {
        return current.firstDir;
      }
      if (current.depth >= maxDepth) continue;

      for (const { dir, dr, dc } of GRID_DIRECTIONS) {
        const row = current.row + dr;
        const col = current.col + dc;
        const nextKey = key(row, col);
        if (visited.has(nextKey) || !isPassable(
          grid, row, col, allowBlocks, blockedCells,
        )) continue;
        visited.add(nextKey);
        queue.push({
          row,
          col,
          firstDir: current.firstDir ?? dir,
          depth: current.depth + 1,
        });
      }
    }

    return null;
  }
}
