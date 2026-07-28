import { CELL } from '../config.js';

/**
 * Resolve a complete chain reaction against one immutable grid snapshot.
 *
 * Destructible blocks are intentionally not removed while the chain is being
 * resolved. Otherwise a chained bomb can see a block destroyed by an earlier
 * bomb in the same reaction and incorrectly send fire through it.
 */
export function resolveExplosion(grid, origin, bombs = []) {
  const cells = new Set();
  const blocks = new Map();
  const bombsToChain = [];
  const queuedBombs = new Set([origin]);
  const resolvedBombs = new Set();
  const queue = [origin];
  const bombsByCell = new Map();

  for (const bomb of bombs) {
    if (!bomb?.active || bomb.exploding) continue;
    const key = `${bomb.gridRow},${bomb.gridCol}`;
    const cellBombs = bombsByCell.get(key) || [];
    cellBombs.push(bomb);
    bombsByCell.set(key, cellBombs);
  }

  const directions = [
    { dr: -1, dc: 0 },
    { dr: 1, dc: 0 },
    { dr: 0, dc: -1 },
    { dr: 0, dc: 1 },
  ];

  while (queue.length > 0) {
    const bomb = queue.shift();
    if (!bomb || resolvedBombs.has(bomb)) continue;
    resolvedBombs.add(bomb);

    const row = bomb.gridRow;
    const col = bomb.gridCol;
    const range = Math.max(0, Number(bomb.range) || 0);
    cells.add(`${row},${col}`);

    for (const { dr, dc } of directions) {
      for (let distance = 1; distance <= range; distance++) {
        const nextRow = row + dr * distance;
        const nextCol = col + dc * distance;

        if (nextRow < 0 || nextRow >= grid.length ||
            nextCol < 0 || nextCol >= grid[nextRow].length) {
          break;
        }

        const cell = grid[nextRow][nextCol];

        // Indestructible walls never receive fire and stop it completely.
        if (cell === CELL.WALL) break;

        const key = `${nextRow},${nextCol}`;
        cells.add(key);

        // Destructible blocks receive fire, but nothing behind them does.
        if (cell === CELL.BLOCK) {
          blocks.set(key, { row: nextRow, col: nextCol });
          break;
        }

        for (const chainedBomb of bombsByCell.get(key) || []) {
          if (queuedBombs.has(chainedBomb)) continue;
          queuedBombs.add(chainedBomb);
          bombsToChain.push(chainedBomb);
          queue.push(chainedBomb);
        }
      }
    }
  }

  return {
    allCells: cells,
    blocksToDestroy: [...blocks.values()],
    bombsToChain,
  };
}
