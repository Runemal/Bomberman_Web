import Phaser from 'phaser';
import {
  TILE_SIZE, DEFAULT_BOMB_COUNT, DEFAULT_FIRE_RANGE, DEFAULT_SPEED,
  MAX_BOMBS, MAX_FIRE, MAX_SPEED, INVINCIBLE_DURATION, SHIELD_DURATION,
  PLAYER_KEYS, HUD_HEIGHT, CELL,
} from '../config.js';
import InvincibilityState from '../game/InvincibilityState.js';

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
    this.invincibilityState = new InvincibilityState();
    this._shieldInvincible = false;
    this._respawnInvincible = false;
    this.score = 0;
    this._walkElapsed = 0;
    this._walkFrame = 0;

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
    this._updateMovementVisual(vx, vy, delta || 16);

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
    // Can only place bomb on floor (not wall, not block)
    if (row < 0 || row >= this.scene.grid.length ||
        col < 0 || col >= this.scene.grid[0].length) return;
    if (this.scene.grid[row][col] !== CELL.FLOOR) return;

    // Count actual active bombs on field (reliable, no counter desync)
    const myActiveBombs = this.scene.bombManager.activeForOwner(this).length;
    if (myActiveBombs >= this.bombCount) return;

    // Check if cell is already occupied by any bomb
    if (this.scene.bombManager.hasAt(row, col)) return;

    // Also check active bombs as backup
    const existing = this.scene.bombs.getChildren().find(
      b => b.active && b.gridRow === row && b.gridCol === col
    );
    if (existing) return;

    this._bombCooldown = 250;

    this.scene.events.emit('place-bomb', {
      row, col, range: this.fireRange, owner: this,
      manual: this.canDetonate,
    });
  }

  _detonateOldestBomb() {
    this.scene.bombManager.detonateOldest(this);
  }

  _updateMovementVisual(vx, vy, delta) {
    const moving = vx !== 0 || vy !== 0;
    if (!moving) {
      this._walkElapsed = 0;
      if (this._walkFrame !== 0) {
        this._walkFrame = 0;
        this.setTexture(`player${this.playerIndex}`);
      }
      return;
    }

    if (vx < 0) this.setFlipX(true);
    else if (vx > 0) this.setFlipX(false);

    this._walkElapsed += delta;
    const nextFrame = Math.floor(this._walkElapsed / 130) % 2 + 1;
    if (nextFrame !== this._walkFrame) {
      this._walkFrame = nextFrame;
      this.setTexture(`player${this.playerIndex}-walk${nextFrame}`);
    }
  }

  /**
   * Check if player is standing on one of their own bombs.
   */
  isStandingOnOwnBomb() {
    const col = Math.floor(this.x / TILE_SIZE);
    const row = Math.floor((this.y - HUD_HEIGHT) / TILE_SIZE);
    const bomb = this.scene.bombManager.getAt(row, col);
    return Boolean(bomb?.active && bomb.owner === this);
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

    // Recompute stackable/capability powers from history. Directly decrementing
    // breaks at caps and disabling a boolean power breaks duplicate pickups.
    const count = powerType => this.powerUpHistory.filter(item => item === powerType).length;
    this.bombCount = Math.min(DEFAULT_BOMB_COUNT + count('bomb'), MAX_BOMBS);
    this.fireRange = Math.min(DEFAULT_FIRE_RANGE + count('fire'), MAX_FIRE);
    this.moveSpeed = Math.min(DEFAULT_SPEED + count('speed') * 30, MAX_SPEED);
    this.canKickBombs = this.powerUpHistory.includes('kick');
    this.canPassBombs = this.canKickBombs;
    this.canDetonate = this.powerUpHistory.includes('detonate');
    this.canPassWalls = this.powerUpHistory.includes('wall_pass');

    if (type === 'shield' && !this.powerUpHistory.includes('shield')) {
        this.hasShield = false;
        this._shieldInvincible = false;
        this._syncInvincibility();
        if (this.shieldTimer) this.shieldTimer.remove();
        if (this.shieldGfx) this.shieldGfx.clear();
    }

    if (this.scene.acquiredPowerUps) {
      const idx = this.scene.acquiredPowerUps.lastIndexOf(type);
      if (idx >= 0) this.scene.acquiredPowerUps.splice(idx, 1);
    }

    return type;
  }

  _activateShield() {
    this.hasShield = true;
    this._shieldInvincible = true;
    this._syncInvincibility();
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
      this._shieldInvincible = false;
      this._syncInvincibility();
      if (this.shieldGfx) this.shieldGfx.clear();
      this.scene.tweens.killTweensOf(this);
    });
  }

  _syncInvincibility() {
    this.invincibilityState.set('shield', this._shieldInvincible);
    this.invincibilityState.set('respawn', this._respawnInvincible);
    this.invincible = this.invincibilityState.active;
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
    this._respawnInvincible = true;
    this._syncInvincibility();
    this.insideBomb = null;
    this.setActive(true);
    this.setVisible(true);
    this.body.enable = true;
    this.setAlpha(1);
    this.setScale(1);
    this.setAngle(0);
    this._walkElapsed = 0;
    this._walkFrame = 0;
    this.setTexture(`player${this.playerIndex}`);

    this.scene.tweens.add({
      targets: this,
      alpha: { from: 1, to: 0.3 },
      duration: 150,
      repeat: Math.floor(INVINCIBLE_DURATION / 300),
      yoyo: true,
      onComplete: () => {
        this._respawnInvincible = false;
        this._syncInvincibility();
        this.setAlpha(1);
      },
    });
  }
}
