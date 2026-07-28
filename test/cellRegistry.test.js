import test from 'node:test';
import assert from 'node:assert/strict';

import CellRegistry, { cellKey } from '../src/game/CellRegistry.js';

test('cell registry rejects duplicate objects of the same kind atomically', () => {
  const registry = new CellRegistry();
  const first = { id: 1 };
  const second = { id: 2 };

  assert.deepEqual(registry.register('bomb', 3, 4, first), {
    object: first,
    created: true,
  });
  assert.deepEqual(registry.register('bomb', 3, 4, second), {
    object: first,
    created: false,
  });
  assert.equal(registry.get('bomb', 3, 4), first);
  assert.equal(cellKey(3, 4), '3,4');
});

test('different object kinds can share a cell and guarded removal is safe', () => {
  const registry = new CellRegistry();
  const bomb = { id: 'bomb' };
  const powerUp = { id: 'power-up' };

  registry.register('bomb', 1, 2, bomb);
  registry.register('powerup', 1, 2, powerUp);

  assert.equal(registry.unregister('bomb', 1, 2, {}), false);
  assert.equal(registry.get('bomb', 1, 2), bomb);
  assert.equal(registry.unregister('bomb', 1, 2, bomb), true);
  assert.equal(registry.get('powerup', 1, 2), powerUp);
});
