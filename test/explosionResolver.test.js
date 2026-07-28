import test from 'node:test';
import assert from 'node:assert/strict';

import { resolveExplosion } from '../src/game/explosionResolver.js';

const FLOOR = 0;
const WALL = 1;
const BLOCK = 2;

function floorGrid(rows = 7, cols = 9) {
  return Array.from({ length: rows }, () => Array(cols).fill(FLOOR));
}

function bomb(row, col, range) {
  return { gridRow: row, gridCol: col, range, active: true, exploding: false };
}

test('an indestructible wall stops fire and shields bombs behind it', () => {
  const grid = floorGrid();
  grid[3][3] = WALL;
  const hiddenBomb = bomb(3, 4, 4);

  const result = resolveExplosion(grid, bomb(3, 1, 6), [hiddenBomb]);

  assert.equal(result.allCells.has('3,2'), true);
  assert.equal(result.allCells.has('3,3'), false);
  assert.equal(result.allCells.has('3,4'), false);
  assert.deepEqual(result.bombsToChain, []);
});

test('a destructible block is hit once and stops the whole chain snapshot', () => {
  const grid = floorGrid();
  grid[3][3] = BLOCK;
  const chainedBomb = bomb(3, 2, 5);

  const result = resolveExplosion(grid, bomb(3, 1, 5), [chainedBomb]);

  assert.deepEqual(result.bombsToChain, [chainedBomb]);
  assert.deepEqual(result.blocksToDestroy, [{ row: 3, col: 3 }]);
  assert.equal(result.allCells.has('3,3'), true);
  assert.equal(result.allCells.has('3,4'), false);
});

test('a chained bomb contributes its own range in every unblocked direction', () => {
  const grid = floorGrid();
  const chainedBomb = bomb(3, 3, 2);

  const result = resolveExplosion(grid, bomb(3, 1, 2), [chainedBomb]);

  assert.deepEqual(result.bombsToChain, [chainedBomb]);
  assert.equal(result.allCells.has('1,3'), true);
  assert.equal(result.allCells.has('5,3'), true);
  assert.equal(result.allCells.has('3,5'), true);
});

test('duplicate paths do not duplicate blocks or chained bombs', () => {
  const grid = floorGrid();
  grid[3][5] = BLOCK;
  const first = bomb(3, 3, 3);
  const second = bomb(1, 3, 4);

  const result = resolveExplosion(grid, bomb(3, 1, 4), [first, second]);

  assert.equal(result.bombsToChain.filter(item => item === first).length, 1);
  assert.equal(result.bombsToChain.filter(item => item === second).length, 1);
  assert.equal(result.blocksToDestroy.filter(item => item.row === 3 && item.col === 5).length, 1);
});
