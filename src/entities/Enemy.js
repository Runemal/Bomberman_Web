import Phaser from 'phaser';
import { TILE_SIZE, CELL, ENEMY_TYPES, HUD_HEIGHT } from '../config.js';

export default class Enemy extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, type, gridRow, gridCol, grid) {
    const x = gridCol * TILE_SIZE + TILE_SIZE / 2;
    const y = gridRow * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    const cfg = ENEMY_TYPES[type];

    super(scene, x, y, `enemy-${cfg.label}`);

    this.scene = scene;
    this.enemyType = type;
    this.cfg = cfg;
    this.speed = cfg.speed;
    this.grid = grid;
    this.alive = true;
    this.canPassWalls = cfg.canPassWalls;

    // Movement state
    this.direction = -1; // no direction yet
    this.state = 'idle'; // 'idle' | 'moving'
    this.targetX = x;
    this.targetY = y;
    this.moveTimer = 0;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.body.setSize(TILE_SIZE - 12, TILE_SIZE - 12);
    this.setCollideWorldBounds(true);
    this.setDepth(5);
  }

  update(time, delta) {
    if (!this.alive) return;

    if (this.state === 'moving') {
      this._moveTowardsTarget(delta);
    } else {
      if (time >= this.moveTimer) {
        const row = this._gridRow();
        const col = this._gridCol();
        this._chooseDirection(row, col, time);
      }
    }
  }

  _gridRow() {
    return Math.floor((this.y - HUD_HEIGHT) / TILE_SIZE);
  }

  _gridCol() {
    return Math.floor(this.x / TILE_SIZE);
  }

  _moveTowardsTarget(delta) {
    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const distSq = dx * dx + dy * dy;

    // Close enough to target — snap and stop
    if (distSq < 9) { // 3px tolerance
      this.x = this.targetX;
      this.y = this.targetY;
      this.body.setVelocity(0);
      this.state = 'idle';
      this.moveTimer = this.scene.time.now + 60;
      return;
    }

    // If blocked by wall/bomb, snap to current tile center and stop
    if (this.body.blocked.left || this.body.blocked.right ||
        this.body.blocked.up || this.body.blocked.down) {
      const row = this._gridRow();
      const col = this._gridCol();
      this.x = col * TILE_SIZE + TILE_SIZE / 2;
      this.y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
      this.body.setVelocity(0);
      this.state = 'idle';
      this.moveTimer = this.scene.time.now + 60;
      return;
    }

    // Move toward target using velocity
    const dist = Math.sqrt(distSq);
    const vx = (dx / dist) * this.speed;
    const vy = (dy / dist) * this.speed;
    this.body.setVelocity(vx, vy);
  }

  _chooseDirection(row, col, time) {
    // Snap to grid center
    this.x = col * TILE_SIZE + TILE_SIZE / 2;
    this.y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;

    const dirs = this._getAvailableDirections(row, col, this.canPassWalls);

    if (dirs.length === 0) {
      this.body.setVelocity(0);
      this.moveTimer = time + 400;
      return;
    }

    // Pick direction based on AI type
    if (this.cfg.runsFromBombs) {
      const awayDir = this._directionAwayFromBombs(row, col, dirs);
      this.direction = awayDir !== null ? awayDir : this._pickRandom(dirs);
    } else if (this.cfg.chasesPlayer && Math.random() < 0.65) {
      const target = this._findNearestPlayer(row, col);
      this.direction = target
        ? this._directionTowards(row, col, target.row, target.col, dirs)
        : this._pickRandom(dirs);
    } else {
      this.direction = this._pickRandom(dirs);
    }

    // Set target cell
    const deltas = [
      { dr: -1, dc: 0 }, { dr: 1, dc: 0 },
      { dr: 0, dc: -1 }, { dr: 0, dc: 1 },
    ];
    const d = deltas[this.direction];
    this.targetX = (col + d.dc) * TILE_SIZE + TILE_SIZE / 2;
    this.targetY = (row + d.dr) * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    this.state = 'moving';
  }

  _pickRandom(dirs) {
    // Prefer same direction if available
    if (this.direction >= 0 && dirs.includes(this.direction) && Math.random() < 0.6) {
      return this.direction;
    }
    return dirs[Phaser.Math.Between(0, dirs.length - 1)];
  }

  _getAvailableDirections(row, col, includeBlocks = false) {
    const dirs = [];
    const checks = [
      { dir: 0, dr: -1, dc: 0 },
      { dir: 1, dr: 1, dc: 0 },
      { dir: 2, dr: 0, dc: -1 },
      { dir: 3, dr: 0, dc: 1 },
    ];

    for (const { dir, dr, dc } of checks) {
      const nr = row + dr;
      const nc = col + dc;
      if (nr >= 0 && nr < this.grid.length && nc >= 0 && nc < this.grid[0].length) {
        const cell = this.grid[nr][nc];
        if (cell === CELL.FLOOR) {
          dirs.push(dir);
        } else if (includeBlocks && cell === CELL.BLOCK) {
          dirs.push(dir);
        }
      }
    }
    return dirs;
  }

  _directionAwayFromBombs(row, col, available) {
    const bombs = this.scene.bombs.getChildren().filter(b => b.active);
    if (bombs.length === 0) return null;

    let nearestBomb = null;
    let minDist = Infinity;
    bombs.forEach(b => {
      const dist = Math.abs(b.gridRow - row) + Math.abs(b.gridCol - col);
      if (dist < minDist) {
        minDist = dist;
        nearestBomb = { row: b.gridRow, col: b.gridCol };
      }
    });

    if (!nearestBomb || minDist > 5) return null;

    const dr = row - nearestBomb.row;
    const dc = col - nearestBomb.col;
    const dirPriority = [];

    if (Math.abs(dr) >= Math.abs(dc)) {
      dirPriority.push(dr > 0 ? 0 : 1);
      dirPriority.push(dc > 0 ? 2 : 3);
    } else {
      dirPriority.push(dc > 0 ? 2 : 3);
      dirPriority.push(dr > 0 ? 0 : 1);
    }

    for (const d of dirPriority) {
      if (available.includes(d)) return d;
    }
    return available[Phaser.Math.Between(0, available.length - 1)];
  }

  _findNearestPlayer(row, col) {
    let nearest = null;
    let minDist = Infinity;

    this.scene.players.forEach(p => {
      if (!p.alive) return;
      const pr = Math.floor((p.y - HUD_HEIGHT) / TILE_SIZE);
      const pc = Math.floor(p.x / TILE_SIZE);
      const dist = Math.abs(pr - row) + Math.abs(pc - col);
      if (dist < minDist) {
        minDist = dist;
        nearest = { row: pr, col: pc };
      }
    });

    return nearest;
  }

  _directionTowards(fromRow, fromCol, toRow, toCol, available) {
    const dr = toRow - fromRow;
    const dc = toCol - fromCol;

    if (Math.abs(dr) > Math.abs(dc)) {
      const pref = dr > 0 ? 1 : 0;
      if (available.includes(pref)) return pref;
    } else {
      const pref = dc > 0 ? 3 : 2;
      if (available.includes(pref)) return pref;
    }

    return available[Phaser.Math.Between(0, available.length - 1)];
  }

  die() {
    if (!this.alive) return;
    this.alive = false;
    this.body.setVelocity(0);
    this.body.enable = false;

    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      scaleX: 0.2,
      scaleY: 0.2,
      angle: 720,
      duration: 400,
      onComplete: () => {
        this.destroy();
      },
    });

    this.scene.events.emit('enemy-killed', this);
  }
}
