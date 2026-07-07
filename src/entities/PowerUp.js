import Phaser from 'phaser';
import { TILE_SIZE, HUD_HEIGHT } from '../config.js';

export default class PowerUp extends Phaser.Physics.Arcade.Sprite {
  /**
   * @param {Phaser.Scene} scene
   * @param {number} row
   * @param {number} col
   * @param {string} type - 'bomb', 'fire', 'speed', 'pass'
   */
  constructor(scene, row, col, type) {
    const x = col * TILE_SIZE + TILE_SIZE / 2;
    const y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    super(scene, x, y, `powerup-${type}`);

    this.powerType = type;
    this.gridRow = row;
    this.gridCol = col;

    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.body.setImmovable(true);
    this.setDepth(2);

    // Bob animation
    this.scene.tweens.add({
      targets: this,
      y: y - 4,
      duration: 800,
      repeat: -1,
      yoyo: true,
      ease: 'Sine.easeInOut',
    });
  }
}
