import test from 'node:test';
import assert from 'node:assert/strict';

import { CELL } from '../src/config.js';
import EnemyNavigator from '../src/game/EnemyNavigator.js';

test('pathfinder routes a hunter around walls instead of walking into them', () => {
  const grid = [
    [1, 1, 1, 1, 1, 1, 1],
    [1, 0, 1, 0, 0, 0, 1],
    [1, 0, 1, 0, 1, 0, 1],
    [1, 0, 0, 0, 1, 0, 1],
    [1, 1, 1, 1, 1, 1, 1],
  ];

  const direction = EnemyNavigator.directionTowards(
    grid,
    { row: 1, col: 1 },
    { row: 1, col: 5 },
  );
  assert.equal(direction, 1); // first move is down through the only corridor
});

test('coward chooses a route to a cell outside the real blast area', () => {
  const grid = Array.from({ length: 7 }, () => Array(9).fill(CELL.FLOOR));
  for (let row = 0; row < grid.length; row++) {
    grid[row][0] = CELL.WALL;
    grid[row][grid[row].length - 1] = CELL.WALL;
  }
  grid[0].fill(CELL.WALL);
  grid[grid.length - 1].fill(CELL.WALL);

  const bomb = {
    gridRow: 3,
    gridCol: 3,
    range: 4,
    active: true,
    exploding: false,
  };
  const direction = EnemyNavigator.directionToSafety(
    grid,
    { row: 3, col: 5 },
    [bomb],
  );

  assert.equal(direction, 0); // vertical escape is shortest; up wins tie deterministically
});

test('bomb cells are treated as temporary pathfinding obstacles', () => {
  const grid = Array.from({ length: 5 }, () => Array(7).fill(CELL.WALL));
  for (let col = 1; col <= 5; col++) grid[2][col] = CELL.FLOOR;

  const direction = EnemyNavigator.directionTowards(
    grid,
    { row: 2, col: 1 },
    { row: 2, col: 5 },
    { blockedCells: new Set(['2,3']) },
  );
  assert.equal(direction, null);
});
