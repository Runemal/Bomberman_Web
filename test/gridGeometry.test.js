import test from 'node:test';
import assert from 'node:assert/strict';

import { HUD_HEIGHT, TILE_SIZE } from '../src/config.js';
import { entityIntersectsCells } from '../src/game/GridGeometry.js';

function entityBody(x, y, width = 36, height = 36) {
  return { body: { x, y, width, height } };
}

test('an entity safely outside the inset flame hitbox is not hit by edge contact', () => {
  const row = 2;
  const col = 2;
  const flameRight = (col + 1) * TILE_SIZE - 4;
  const entity = entityBody(flameRight, row * TILE_SIZE + HUD_HEIGHT + 8);

  assert.equal(entityIntersectsCells(entity, new Set([`${row},${col}`])), false);
});

test('crossing into the flame hitbox by one pixel is detected immediately', () => {
  const row = 2;
  const col = 2;
  const flameRight = (col + 1) * TILE_SIZE - 4;
  const entity = entityBody(flameRight - 1, row * TILE_SIZE + HUD_HEIGHT + 8);

  assert.equal(entityIntersectsCells(entity, new Set([`${row},${col}`])), true);
});

test('fallback bounds work for non-physics objects', () => {
  const entity = {
    x: TILE_SIZE * 1.5,
    y: HUD_HEIGHT + TILE_SIZE * 1.5,
    displayWidth: 20,
    displayHeight: 20,
  };
  assert.equal(entityIntersectsCells(entity, new Set(['1,1'])), true);
});
