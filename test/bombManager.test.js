import test from 'node:test';
import assert from 'node:assert/strict';

import BombManager from '../src/game/BombManager.js';
import CellRegistry from '../src/game/CellRegistry.js';

function createHarness() {
  const children = [];
  const group = {
    add(bomb) { children.push(bomb); },
    getChildren() { return children; },
  };
  const registry = new CellRegistry();
  let manager;
  const createBomb = ({ row, col, range, owner, manual }) => ({
    gridRow: row,
    gridCol: col,
    range,
    owner,
    manual,
    active: true,
    exploding: false,
    manualDetonate() {
      this.detonated = true;
    },
    destroySilently() {
      manager.unregister(this);
      this.active = false;
      this.exploding = true;
      this.destroyed = true;
    },
  });
  manager = new BombManager({ registry, group, createBomb });
  return { manager, group, registry };
}

test('duplicate placement creates one bomb and manual detonation uses oldest', () => {
  const { manager, group } = createHarness();
  const owner = {};

  const first = manager.place({ row: 2, col: 2, range: 1, owner, manual: true });
  const duplicate = manager.place({ row: 2, col: 2, range: 5, owner, manual: true });
  const second = manager.place({ row: 2, col: 3, range: 1, owner, manual: true });

  assert.equal(first.created, true);
  assert.equal(duplicate.created, false);
  assert.equal(duplicate.bomb, first.bomb);
  assert.equal(second.created, true);
  assert.equal(group.getChildren().length, 2);

  assert.equal(manager.detonateOldest(owner), first.bomb);
  assert.equal(first.bomb.detonated, true);
  assert.equal(second.bomb.detonated, undefined);
});

test('chain resolution destroys reached bombs once and keeps block shielding', () => {
  const { manager } = createHarness();
  const owner = {};
  const grid = Array.from({ length: 7 }, () => Array(9).fill(0));
  grid[3][4] = 2;

  const origin = manager.place({ row: 3, col: 1, range: 5, owner, manual: false }).bomb;
  const chained = manager.place({ row: 3, col: 3, range: 5, owner, manual: true }).bomb;
  origin.exploding = true;

  const result = manager.resolve({
    row: origin.gridRow,
    col: origin.gridCol,
    range: origin.range,
    bomb: origin,
  }, grid);

  assert.equal(chained.destroyed, true);
  assert.equal(result.allCells.has('3,4'), true);
  assert.equal(result.allCells.has('3,5'), false);
  assert.equal(manager.resolve({ bomb: origin }, grid), null);
});
