import Phaser from 'phaser';
import { BOARD_WIDTH, BOARD_HEIGHT, HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT } from '../config.js';
import api from '../api.js';

export default class GameOverScene extends Phaser.Scene {
  constructor() {
    super('GameOverScene');
  }

  init(data) {
    this.finalScore = data.score || 0;
    this.finalLevel = data.level || 0;
    this.difficulty = data.difficulty || 'MEDIUM';
  }

  create() {
    const cx = GAME_WIDTH / 2;

    // Background
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1a2e);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Title
    this.add.text(cx, 100, '💀 GAME OVER', {
      fontSize: '36px', fontFamily: 'monospace',
      color: '#ff4444', stroke: '#000', strokeThickness: 4,
    }).setOrigin(0.5);

    this.add.text(cx, 160, `Уровень: ${this.finalLevel + 1}`, {
      fontSize: '20px', fontFamily: 'monospace', color: '#aaaaaa',
    }).setOrigin(0.5);

    this.add.text(cx, 200, `Счёт: ${this.finalScore}`, {
      fontSize: '24px', fontFamily: 'monospace', color: '#ffffff',
    }).setOrigin(0.5);

    // Menu items
    const items = [
      { text: '[ ЗАНОВО ]', color: '#44ff44', action: () => this._restartGame() },
      { text: '[ МЕНЮ ]', color: '#aaaaff', action: () => this.scene.start('MenuScene') },
    ];

    this.selected = 0;
    this.menuTexts = [];

    items.forEach((item, i) => {
      const txt = this.add.text(cx, 300 + i * 50, item.text, {
        fontSize: i === 0 ? '22px' : '18px', fontFamily: 'monospace',
        color: item.color, stroke: '#000', strokeThickness: 3,
      }).setOrigin(0.5).setInteractive();

      txt.on('pointerover', () => { this.selected = i; this._updateMenu(items); });
      txt.on('pointerdown', () => item.action());
      this.menuTexts.push(txt);
    });

    // Keyboard navigation
    this.input.keyboard.on('keydown-UP', () => {
      this.selected = Math.max(0, this.selected - 1);
      this._updateMenu(items);
    });
    this.input.keyboard.on('keydown-DOWN', () => {
      this.selected = Math.min(items.length - 1, this.selected + 1);
      this._updateMenu(items);
    });
    this.input.keyboard.on('keydown-ENTER', () => items[this.selected].action());
    this.input.keyboard.on('keydown-SPACE', () => items[this.selected].action());
    this.input.keyboard.on('keydown-ESC', () => this.scene.start('MenuScene'));

    this._updateMenu(items);
  }

  async _restartGame() {
    if (this.isStartingGame) return;
    this.isStartingGame = true;

    let run = null;
    if (api.isLoggedIn()) {
      try {
        run = await api.startRun(this.difficulty);
      } catch (error) {
        console.error('Failed to start verified run:', error);
      }
    }

    this.scene.start('GameScene', {
      level: 0,
      score: 0,
      lives: 3,
      savedPowerUps: [],
      difficulty: this.difficulty,
      runSeed: run?.seed,
      runId: run?.id || null,
    });
  }

  _updateMenu(items) {
    this.menuTexts.forEach((txt, i) => {
      if (i === this.selected) {
        txt.setScale(1.1).setColor('#ffcc00');
      } else {
        txt.setScale(1).setColor(items[i].color);
      }
    });
  }
}
