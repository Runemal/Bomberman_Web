import Phaser from 'phaser';
import {
  TILE_SIZE, EXPLOSION_DURATION, EXPLOSION_HITBOX_INSET, HUD_HEIGHT,
} from '../config.js';

export default class Explosion extends Phaser.GameObjects.Sprite {
  /**
   * @param {Phaser.Scene} scene
   * @param {number} row
   * @param {number} col
   * @param {string} type - 'center', 'h', 'v', 'end-up', 'end-down', 'end-left', 'end-right'
   */
  constructor(scene, row, col, type = 'center') {
    const x = col * TILE_SIZE + TILE_SIZE / 2;
    const y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;

    const textureMap = {
      center: 'explosion',
      h: 'explosion-h',
      v: 'explosion-v',
      'end-up': 'explosion-end-up',
      'end-down': 'explosion-end-down',
      'end-left': 'explosion-end-left',
      'end-right': 'explosion-end-right',
    };

    super(scene, x, y, textureMap[type] || 'explosion');

    this.gridRow = row;
    this.gridCol = col;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.body.setSize(
      TILE_SIZE - EXPLOSION_HITBOX_INSET * 2,
      TILE_SIZE - EXPLOSION_HITBOX_INSET * 2,
      true,
    );
    this.body.setImmovable(true);
    this.setDepth(4);

    // Fade out
    this.scene.tweens.add({
      targets: this,
      alpha: 0,
      duration: EXPLOSION_DURATION,
      onComplete: () => {
        this.destroy();
      },
    });
  }
}
