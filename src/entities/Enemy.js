import Phaser from 'phaser';
import { TILE_SIZE, ENEMY_TYPES, HUD_HEIGHT } from '../config.js';
import EnemyNavigator from '../game/EnemyNavigator.js';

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
    this.visualPhase = (gridRow * 97 + gridCol * 53) % 360;
    this.moveFrame = false;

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

    this._updateMovementVisual(time);
  }

  _updateMovementVisual(time) {
    const moving = this.state === 'moving';
    const nextFrame = moving && Math.floor((time + this.visualPhase) / 170) % 2 === 1;
    if (nextFrame !== this.moveFrame) {
      this.moveFrame = nextFrame;
      this.setTexture(`enemy-${this.cfg.label}${nextFrame ? '-move' : ''}`);
    }

    if (this.direction === 2) this.setFlipX(true);
    else if (this.direction === 3) this.setFlipX(false);

    const pulse = Math.sin((time + this.visualPhase) / 190);
    this.setScale(1 + pulse * 0.025, 1 - pulse * 0.018);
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
      const awayDir = EnemyNavigator.directionToSafety(
        this.grid,
        { row, col },
        this.scene.bombs.getChildren().filter(bomb => bomb.active),
        { allowBlocks: this.canPassWalls },
      );
      this.direction = awayDir !== null ? awayDir : this._pickRandom(dirs);
    } else if (this.cfg.chasesPlayer && Math.random() < 0.65) {
      const target = this._findNearestPlayer(row, col);
      const pathDirection = target
        ? EnemyNavigator.directionTowards(
          this.grid,
          { row, col },
          target,
          {
            allowBlocks: this.canPassWalls,
            blockedCells: new Set(
              this.scene.bombs.getChildren()
                .filter(bomb => bomb.active)
                .map(bomb => `${bomb.gridRow},${bomb.gridCol}`),
            ),
          },
        )
        : null;
      this.direction = pathDirection !== null ? pathDirection : this._pickRandom(dirs);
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
    const blockedCells = new Set(
      this.scene.bombs.getChildren()
        .filter(bomb => bomb.active)
        .map(bomb => `${bomb.gridRow},${bomb.gridCol}`),
    );
    return EnemyNavigator.availableDirections(this.grid, row, col, {
      allowBlocks: includeBlocks,
      blockedCells,
    });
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
