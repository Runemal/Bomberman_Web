import { resolveExplosion } from './explosionResolver.js';

export default class BombManager {
  constructor({ registry, group, createBomb }) {
    this.registry = registry;
    this.group = group;
    this.createBomb = createBomb;
    this._handledExplosions = new WeakSet();
    this._nextPlacementOrder = 0;
  }

  getAt(row, col) {
    return this.registry.get('bomb', row, col);
  }

  hasAt(row, col) {
    return this.registry.has('bomb', row, col);
  }

  activeForOwner(owner) {
    return this.group.getChildren().filter(bomb => bomb.active && bomb.owner === owner);
  }

  place({ row, col, range, owner, manual }) {
    const existing = this.getAt(row, col);
    if (existing) return { bomb: existing, created: false };

    const bomb = this.createBomb({ row, col, range, owner, manual });
    bomb.placedBy = owner;
    bomb.placementOrder = this._nextPlacementOrder++;

    const registration = this.registry.register('bomb', row, col, bomb);
    if (!registration.created) {
      if (bomb.destroySilently) bomb.destroySilently();
      return { bomb: registration.object, created: false };
    }

    this.group.add(bomb);
    owner.insideBomb = bomb;
    return { bomb, created: true };
  }

  unregister(bomb) {
    return this.registry.unregister(
      'bomb',
      bomb.gridRow,
      bomb.gridCol,
      bomb,
    );
  }

  detonateOldest(owner) {
    const bombs = this.activeForOwner(owner)
      .sort((a, b) => a.placementOrder - b.placementOrder);
    if (bombs.length === 0) return null;

    bombs[0].manualDetonate();
    return bombs[0];
  }

  resolve(payload, grid) {
    const { row, col, range, bomb } = payload;
    if (bomb && this._handledExplosions.has(bomb)) return null;
    if (bomb) this._handledExplosions.add(bomb);

    const result = resolveExplosion(
      grid,
      bomb || { gridRow: row, gridCol: col, range },
      this.group.getChildren(),
    );

    for (const chainedBomb of result.bombsToChain) {
      chainedBomb.destroySilently();
    }
    return result;
  }

  destroyOwnerBombs(owner) {
    for (const bomb of this.activeForOwner(owner)) bomb.destroySilently();
  }
}
