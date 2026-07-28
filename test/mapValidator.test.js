import test from 'node:test';
import assert from 'node:assert/strict';

import { CELL } from '../src/config.js';
import { createRandom, deriveSeed } from '../src/game/SeededRandom.js';
import MapGenerator from '../src/map/MapGenerator.js';
import MapValidator from '../src/map/MapValidator.js';

test('generated maps remain completable across one hundred deterministic seeds', () => {
  for (let seedIndex = 0; seedIndex < 100; seedIndex++) {
    const seed = `validation-${seedIndex}`;
    const grid = MapGenerator.generate(
      0.65,
      1,
      createRandom(deriveSeed(seed, 7, 'map')),
    );
    const players = MapGenerator.getSpawns(1);
    const validation = MapValidator.validateGeneratedMap(grid, players);
    assert.equal(validation.valid, true, `${seed}: ${validation.errors.join(', ')}`);

    const enemies = MapGenerator.getEnemySpawns(
      grid,
      8,
      1,
      createRandom(deriveSeed(seed, 7, 'spawns')),
    );
    const doorCell = validation.eventual
      ? [...validation.eventual]
        .map(value => value.split(',').map(Number))
        .map(([row, col]) => ({ row, col }))
        .find(cell => grid[cell.row][cell.col] === CELL.BLOCK)
      : null;

    const entities = MapValidator.validateEntities(grid, players[0], enemies, doorCell);
    assert.equal(entities.valid, true, `${seed}: ${entities.errors.join(', ')}`);
  }
});

test('validator detects an isolated floor pocket behind indestructible walls', () => {
  const grid = Array.from({ length: 5 }, () => Array(5).fill(CELL.WALL));
  grid[1][1] = CELL.FLOOR;
  grid[1][2] = CELL.FLOOR;
  grid[2][1] = CELL.FLOOR;
  grid[3][3] = CELL.FLOOR;

  const validation = MapValidator.validateGeneratedMap(grid, [{ row: 1, col: 1 }]);
  assert.equal(validation.valid, false);
  assert.equal(validation.errors.includes('unreachable-cell:3,3'), true);
});
