import test from 'node:test';
import assert from 'node:assert/strict';

import { createRandom, deriveSeed, randomInt } from '../src/game/SeededRandom.js';
import MapGenerator from '../src/map/MapGenerator.js';

test('the same run seed recreates the same map, spawns and door choice', () => {
  const runSeed = 'repeatable-run';
  const mapA = MapGenerator.generate(0.58, 1, createRandom(deriveSeed(runSeed, 4, 'map')));
  const mapB = MapGenerator.generate(0.58, 1, createRandom(deriveSeed(runSeed, 4, 'map')));
  assert.deepEqual(mapA, mapB);

  const spawnsA = MapGenerator.getEnemySpawns(
    mapA, 8, 1, createRandom(deriveSeed(runSeed, 4, 'spawns')),
  );
  const spawnsB = MapGenerator.getEnemySpawns(
    mapB, 8, 1, createRandom(deriveSeed(runSeed, 4, 'spawns')),
  );
  assert.deepEqual(spawnsA, spawnsB);

  const doorA = randomInt(createRandom(deriveSeed(runSeed, 4, 'door')), 0, 1000);
  const doorB = randomInt(createRandom(deriveSeed(runSeed, 4, 'door')), 0, 1000);
  assert.equal(doorA, doorB);
});

test('different levels use independent deterministic streams', () => {
  const seed = 'campaign';
  const levelOne = Array.from({ length: 5 }, createRandom(deriveSeed(seed, 1, 'map')));
  const levelTwo = Array.from({ length: 5 }, createRandom(deriveSeed(seed, 2, 'map')));
  assert.notDeepEqual(levelOne, levelTwo);
});
