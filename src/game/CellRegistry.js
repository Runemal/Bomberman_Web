export function cellKey(row, col) {
  return `${row},${col}`;
}

/**
 * Stores one object of each kind per grid cell.
 * Different kinds may share a cell (for example, a player can stand on a
 * power-up), while duplicate bombs or blocks are rejected atomically.
 */
export default class CellRegistry {
  constructor() {
    this._kinds = new Map();
  }

  _objects(kind) {
    if (!this._kinds.has(kind)) this._kinds.set(kind, new Map());
    return this._kinds.get(kind);
  }

  get(kind, row, col) {
    return this._kinds.get(kind)?.get(cellKey(row, col)) || null;
  }

  has(kind, row, col) {
    return this._kinds.get(kind)?.has(cellKey(row, col)) || false;
  }

  register(kind, row, col, object) {
    const objects = this._objects(kind);
    const key = cellKey(row, col);
    const existing = objects.get(key);
    if (existing) return { object: existing, created: false };

    objects.set(key, object);
    return { object, created: true };
  }

  unregister(kind, row, col, expectedObject = null) {
    const objects = this._kinds.get(kind);
    if (!objects) return false;

    const key = cellKey(row, col);
    if (expectedObject && objects.get(key) !== expectedObject) return false;
    return objects.delete(key);
  }

  values(kind) {
    return [...(this._kinds.get(kind)?.values() || [])];
  }

  clear(kind = null) {
    if (kind === null) this._kinds.clear();
    else this._kinds.delete(kind);
  }
}
