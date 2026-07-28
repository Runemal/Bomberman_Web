import Phaser from 'phaser';
import { TILE_SIZE, BOMB_TIMER, HUD_HEIGHT } from '../config.js';

export default class Bomb extends Phaser.Physics.Arcade.Sprite {
  constructor(scene, row, col, range, owner, manual = false) {
    const x = col * TILE_SIZE + TILE_SIZE / 2;
    const y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    super(scene, x, y, 'bomb');

    this.scene = scene;
    this.gridRow = row;
    this.gridCol = col;
    this.range = range;
    this.owner = owner;
    this.exploding = false;
    this.manual = manual; // If true, only manual detonation works

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.body.setImmovable(true);
    this.setDepth(3);

    // Pulse animation
    this.scene.tweens.add({
      targets: this,
      scaleX: { from: 1, to: 1.15 },
      scaleY: { from: 1, to: 1.15 },
      duration: 300, repeat: -1, yoyo: true,
    });

    // Auto-explode timer (only if not manual)
    if (!manual) {
      this.timer = scene.time.delayedCall(BOMB_TIMER, () => {
        this.explode();
      });
    } else {
      // Manual bomb — no auto timer, but add visual indicator
      this.timer = null;
      this._addManualIndicator();
    }
  }

  _addManualIndicator() {
    // Red ring around manual bombs
    const gfx = this.scene.add.graphics();
    gfx.lineStyle(2, 0xff0000, 0.6);
    gfx.strokeCircle(0, 0, TILE_SIZE / 2 - 4);
    gfx.x = this.x;
    gfx.y = this.y;
    gfx.setDepth(4);
    this.manualIndicator = gfx;
  }

  explode() {
    if (this.exploding) return;
    this.exploding = true;

    this.scene.events.emit('bomb-exploded', {
      row: this.gridRow,
      col: this.gridCol,
      range: this.range,
      bomb: this,
    });

    this.destroySilently();
  }

  /** Remove a bomb without starting a second explosion (chain/death cleanup). */
  destroySilently() {
    if (this._disposed) return;
    this._disposed = true;
    this.exploding = true;

    if (this.scene.bombManager) this.scene.bombManager.unregister(this);
    this.scene.tweens.killTweensOf(this);
    this.setScale(1);

    if (this.timer) this.timer.remove();
    if (this.manualIndicator) this.manualIndicator.destroy();
    this.setActive(false);
    this.setVisible(false);
    if (this.body) this.body.enable = false;
    this.destroy();
  }

  /**
   * Manual detonation — player presses E.
   */
  manualDetonate() {
    if (this.exploding) return;
    this.explode();
  }
}
