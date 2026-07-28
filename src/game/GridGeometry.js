import { EXPLOSION_HITBOX_INSET, HUD_HEIGHT, TILE_SIZE } from '../config.js';

export function cellBounds(row, col, inset = EXPLOSION_HITBOX_INSET) {
  return {
    left: col * TILE_SIZE + inset,
    right: (col + 1) * TILE_SIZE - inset,
    top: row * TILE_SIZE + HUD_HEIGHT + inset,
    bottom: (row + 1) * TILE_SIZE + HUD_HEIGHT - inset,
  };
}

export function entityBounds(entity) {
  if (entity.body && Number.isFinite(entity.body.x) && Number.isFinite(entity.body.y)) {
    return {
      left: entity.body.x,
      right: entity.body.x + entity.body.width,
      top: entity.body.y,
      bottom: entity.body.y + entity.body.height,
    };
  }

  const width = entity.displayWidth || entity.width || TILE_SIZE;
  const height = entity.displayHeight || entity.height || TILE_SIZE;
  return {
    left: entity.x - width / 2,
    right: entity.x + width / 2,
    top: entity.y - height / 2,
    bottom: entity.y + height / 2,
  };
}

export function boundsOverlap(a, b) {
  return a.left < b.right && a.right > b.left &&
    a.top < b.bottom && a.bottom > b.top;
}

export function entityIntersectsCells(entity, cells) {
  const bounds = entityBounds(entity);
  for (const key of cells) {
    const [row, col] = key.split(',').map(Number);
    if (boundsOverlap(bounds, cellBounds(row, col))) return true;
  }
  return false;
}
