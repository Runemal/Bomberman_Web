import Phaser from 'phaser';
import {
  TILE_SIZE, DEFAULT_BOMB_COUNT, DEFAULT_FIRE_RANGE, DEFAULT_SPEED,
  MAX_BOMBS, MAX_FIRE, MAX_SPEED, INVINCIBLE_DURATION, SHIELD_DURATION,
  PLAYER_KEYS, HUD_HEIGHT, CELL,
} from '../config.js';

export default class Player extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, playerIndex, gridRow, gridCol) {
    const x = gridCol * TILE_SIZE + TILE_SIZE / 2;
    const y = gridRow * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    super(scene, x, y, `player${playerIndex}`);

    this.scene = scene;
    this.playerIndex = playerIndex;
    this.playerName = `P${playerIndex + 1}`;

    // Stats
    this.bombCount = DEFAULT_BOMB_COUNT;
    this.fireRange = DEFAULT_FIRE_RANGE;
    this.moveSpeed = DEFAULT_SPEED;
    this.alive = true;
    this.isDying = false; // Guard against multiple death calls
    this.invincible = false;
    this.score = 0;

    // Power-up flags
    this.canKickBombs = false;
    this.canDetonate = false;
    this.hasShield = false;
    this.canPassWalls = false;
    this.canPassBombs = false;
    this.shieldTimer = null;

    // Power-up history for persistence
    this.powerUpHistory = [];

    // For bomb pass-through tracking
    this.insideBomb = null;
    this._bombCooldown = 0;

    // Track occupied bomb cells globally (shared across all players)
    if (!scene._bombCells) scene._bombCells = new Set();

    // Setup keys
    const keyMap = PLAYER_KEYS[playerIndex] || PLAYER_KEYS[0];
    this.keys = {
      up: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes[keyMap.up]),
      down: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes[keyMap.down]),
      left: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes[keyMap.left]),
      right: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes[keyMap.right]),
      bomb: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes[keyMap.bomb]),
      detonate: scene.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes[keyMap.detonate]),
    };

    // Physics
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setCollideWorldBounds(true);
    this.body.setSize(TILE_SIZE - 12, TILE_SIZE - 12);
    this.setDepth(5);
  }

  update(delta) {
    if (!this.alive || this.isDying) return;

    // Bomb placement cooldown
    if (this._bombCooldown > 0) {
      this._bombCooldown -= (delta || 16);
    }

    this.body.setVelocity(0);

    let vx = 0;
    let vy = 0;

    if (this.keys.left.isDown) vx = -this.moveSpeed;
    else if (this.keys.right.isDown) vx = this.moveSpeed;
    if (this.keys.up.isDown) vy = -this.moveSpeed;
    else if (this.keys.down.isDown) vy = this.moveSpeed;

    if (vx !== 0 && vy !== 0) {
      vx *= 0.707;
      vy *= 0.707;
    }

    this.body.setVelocity(vx, vy);

    // Check if moved off the bomb (for pass-through)
    if (this.insideBomb) {
      if (!this.insideBomb.active) {
        // Bomb was destroyed (chain/detonation) — clear reference
        this.insideBomb = null;
      } else {
        const bCol = Math.floor(this.insideBomb.x / TILE_SIZE);
        const bRow = Math.floor(this.insideBomb.y / TILE_SIZE);
        const pCol = Math.floor(this.x / TILE_SIZE);
        const pRow = Math.floor((this.y - HUD_HEIGHT) / TILE_SIZE);
        if (bCol !== pCol || bRow !== pRow) {
          this.insideBomb = null;
        }
      }
    }

    // Bomb placement
    if (Phaser.Input.Keyboard.JustDown(this.keys.bomb)) {
      this._placeBomb();
    }

    // Manual detonation
    if (this.canDetonate && Phaser.Input.Keyboard.JustDown(this.keys.detonate)) {
      this._detonateOldestBomb();
    }
  }

  _placeBomb() {
    if (this._bombCooldown > 0) return;

    const col = Math.floor(this.x / TILE_SIZE);
    const row = Math.floor((this.y - HUD_HEIGHT) / TILE_SIZE);
    const cellKey = `${row},${col}`;

    // Can only place bomb on floor (not wall, not block)
    if (row < 0 || row >= this.scene.grid.length ||
        col < 0 || col >= this.scene.grid[0].length) return;
    if (this.scene.grid[row][col] !== CELL.FLOOR) return;

    // Count actual active bombs on field (reliable, no counter desync)
    const myActiveBombs = this.scene.bombs.getChildren().filter(
      b => b.active && b.owner === this
    ).length;
    if (myActiveBombs >= this.bombCount) return;

    // Check if cell is already occupied by any bomb
    if (this.scene._bombCells.has(cellKey)) return;

    // Also check active bombs as backup
    const existing = this.scene.bombs.getChildren().find(
      b => b.active && b.gridRow === row && b.gridCol === col
    );
    if (existing) return;

    this._bombCooldown = 250;

    // Mark cell as occupied immediately
    this.scene._bombCells.add(cellKey);

    this.scene.events.emit('place-bomb', {
      row, col, range: this.fireRange, owner: this,
      manual: this.canDetonate,
    });
  }

  _detonateOldestBomb() {
    const myBombs = this.scene.bombs.getChildren().filter(
      b => b.active && b.owner === this
    );
    if (myBombs.length > 0) {
      myBombs[0].manualDetonate();
    }
  }

  /**
   * Check if player is standing on one of their own bombs.
   */
  isStandingOnOwnBomb() {
    const col = Math.floor(this.x / TILE_SIZE);
    const row = Math.floor((this.y - HUD_HEIGHT) / TILE_SIZE);
    return this.scene.bombs.getChildren().some(
      b => b.active && b.owner === this && b.gridRow === row && b.gridCol === col
    );
  }

  addPowerUp(type) {
    this._applySinglePowerUp(type);
    this.powerUpHistory.push(type);
    if (this.scene.acquiredPowerUps) {
      this.scene.acquiredPowerUps.push(type);
    }
  }

  _applySinglePowerUp(type) {
    switch (type) {
      case 'bomb':
        this.bombCount = Math.min(this.bombCount + 1, MAX_BOMBS);
        break;
      case 'fire':
        this.fireRange = Math.min(this.fireRange + 1, MAX_FIRE);
        break;
      case 'speed':
        this.moveSpeed = Math.min(this.moveSpeed + 30, MAX_SPEED);
        break;
      case 'kick':
        this.canKickBombs = true;
        this.canPassBombs = true;
        break;
      case 'detonate':
        this.canDetonate = true;
        break;
      case 'shield':
        this._activateShield();
        break;
      case 'wall_pass':
        this.canPassWalls = true;
        break;
    }
  }

  applyPowerUps(list) {
    list.forEach(type => this._applySinglePowerUp(type));
    this.powerUpHistory = [...list];
  }

  removeLastPowerUp() {
    const type = this.powerUpHistory.pop();
    if (!type) return null;

    switch (type) {
      case 'bomb':
        this.bombCount = Math.max(this.bombCount - 1, DEFAULT_BOMB_COUNT);
        break;
      case 'fire':
        this.fireRange = Math.max(this.fireRange - 1, DEFAULT_FIRE_RANGE);
        break;
      case 'speed':
        this.moveSpeed = Math.max(this.moveSpeed - 30, DEFAULT_SPEED);
        break;
      case 'kick':
        this.canKickBombs = false;
        this.canPassBombs = false;
        break;
      case 'detonate':
        this.canDetonate = false;
        break;
      case 'shield':
        this.hasShield = false;
        this.invincible = false;
        if (this.shieldTimer) this.shieldTimer.remove();
        if (this.shieldGfx) this.shieldGfx.clear();
        break;
      case 'wall_pass':
        this.canPassWalls = false;
        break;
    }

    if (this.scene.acquiredPowerUps) {
      const idx = this.scene.acquiredPowerUps.lastIndexOf(type);
      if (idx >= 0) this.scene.acquiredPowerUps.splice(idx, 1);
    }

    return type;
  }

  _activateShield() {
    this.hasShield = true;
    this.invincible = true;
    if (!this.shieldGfx) {
      this.shieldGfx = this.scene.add.graphics();
      this.shieldGfx.setDepth(6);
    }
    if (this.shieldTimer) this.shieldTimer.remove();

    this.scene.tweens.add({
      targets: this,
      shieldPulse: { from: 0.3, to: 0.8 },
      duration: 500, repeat: -1, yoyo: true,
    });

    this.shieldTimer = this.scene.time.delayedCall(SHIELD_DURATION, () => {
      this.hasShield = false;
      this.invincible = false;
      if (this.shieldGfx) this.shieldGfx.clear();
      this.scene.tweens.killTweensOf(this);
    });
  }

  die() {
    if (!this.alive || this.invincible || this.isDying) return;
    this.isDying = true;

    this.scene.tweens.add({
      targets: this,
      alpha: 0, scaleX: 0.3, scaleY: 0.3, angle: 360,
      duration: 600,
      onComplete: () => {
        this.alive = false;
        this.setActive(false);
        this.setVisible(false);
        this.body.enable = false;
        this.isDying = false;
        this.scene.events.emit('player-died', this.playerIndex);
      },
    });
  }

  respawn(row, col) {
    this.x = col * TILE_SIZE + TILE_SIZE / 2;
    this.y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    this.alive = true;
    this.isDying = false;
    this.invincible = true;
    this.insideBomb = null;
    this.setActive(true);
    this.setVisible(true);
    this.body.enable = true;
    this.setAlpha(1);
    this.setScale(1);
    this.setAngle(0);

    this.scene.tweens.add({
      targets: this,
      alpha: { from: 1, to: 0.3 },
      duration: 150,
      repeat: Math.floor(INVINCIBLE_DURATION / 300),
      yoyo: true,
      onComplete: () => {
        this.invincible = false;
        this.setAlpha(1);
      },
    });
  }
}
