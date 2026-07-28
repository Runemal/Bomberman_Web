import Phaser from 'phaser';
import { BOARD_WIDTH, BOARD_HEIGHT, HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT, DIFFICULTY } from '../config.js';
import api from '../api.js';

export default class MenuScene extends Phaser.Scene {
  constructor() {
    super('MenuScene');
  }

  async create() {
    const cx = GAME_WIDTH / 2;

    // Background
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1a2e);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    bg.lineStyle(1, 0x2a2a4e, 0.2);
    for (let x = 0; x < GAME_WIDTH; x += 48) bg.lineBetween(x, 0, x, GAME_HEIGHT);
    for (let y = 0; y < GAME_HEIGHT; y += 48) bg.lineBetween(0, y, GAME_WIDTH, y);

    // Title
    this.add.text(cx, 40, '💣 BOMBERMAN', {
      fontSize: '32px', fontFamily: 'monospace',
      color: '#ff6600', stroke: '#000', strokeThickness: 4,
    }).setOrigin(0.5);

    // Player info
    if (api.isLoggedIn()) {
      this.add.text(cx, 72, `Игрок: ${api.nick}`, {
        fontSize: '13px', fontFamily: 'monospace', color: '#44cc44',
      }).setOrigin(0.5);
    } else {
      this.add.text(cx, 72, 'Гость', {
        fontSize: '12px', fontFamily: 'monospace', color: '#888',
      }).setOrigin(0.5);
    }

    // Load resumable progress and verified records for the authenticated home screen.
    let savedState = null;
    let myStats = null;
    let statsError = null;
    if (api.isLoggedIn()) {
      const [saveResult, statsResult] = await Promise.allSettled([
        api.loadGame(),
        api.getStats(),
      ]);
      if (saveResult.status === 'fulfilled') savedState = saveResult.value;
      if (statsResult.status === 'fulfilled') myStats = statsResult.value;
      else statsError = statsResult.reason;

      this._drawPlayerSummary(cx, savedState, myStats, statsError);
    }

    // Difficulty selection
    this.selectedDifficulty = 'MEDIUM';
    const diffY = api.isLoggedIn() ? 170 : 105;
    this.add.text(cx, diffY, 'Сложность:', {
      fontSize: '13px', fontFamily: 'monospace', color: '#888',
    }).setOrigin(0.5);

    const diffKeys = Object.keys(DIFFICULTY);
    this.diffTexts = [];
    diffKeys.forEach((key, i) => {
      const d = DIFFICULTY[key];
      const dx = cx - 100 + i * 100;
      const txt = this.add.text(dx, diffY + 20, d.label, {
        fontSize: '14px', fontFamily: 'monospace',
        color: key === this.selectedDifficulty ? '#ffffff' : '#666',
        stroke: key === this.selectedDifficulty ? d.color : '#000',
        strokeThickness: key === this.selectedDifficulty ? 2 : 0,
      }).setOrigin(0.5).setInteractive();

      txt.on('pointerdown', () => {
        this.selectedDifficulty = key;
        this._updateDiff(diffKeys);
      });
      this.diffTexts.push({ txt, key });
    });

    // Menu items
    const menuItems = [];
    let y = api.isLoggedIn() ? 240 : 175;

    if (savedState) {
      menuItems.push({
        text: `▸ ПРОДОЛЖИТЬ (Ур.${savedState.level + 1})`,
        color: '#44ff44',
        action: () => this._continueGame(savedState),
      });
      y += 5;
    }

    menuItems.push({
      text: 'НОВАЯ ИГРА',
      color: '#ffffff',
      action: () => this._newGame(),
    });

    if (api.isLoggedIn()) {
      menuItems.push({
        text: 'СТАТИСТИКА',
        color: '#aaaaff',
        action: () => this.scene.start('StatsScene', {}),
      });
    }

    menuItems.push({
      text: 'ОБ ИГРЕ',
      color: '#ffaa00',
      action: () => this.scene.start('AboutScene'),
    });

    if (api.isLoggedIn()) {
      menuItems.push({
        text: 'ВЫХОД',
        color: '#ff6666',
        action: () => { api.logout(); this.scene.start('LoginScene'); },
      });
    }

    this.menuTexts = [];
    this.selected = 0;

    menuItems.forEach((item, i) => {
      const txt = this.add.text(cx, y + i * 38, item.text, {
        fontSize: '16px', fontFamily: 'monospace',
        color: item.color, stroke: '#000', strokeThickness: 3,
      }).setOrigin(0.5).setInteractive();

      txt.on('pointerover', () => { this.selected = i; this._updateMenu(menuItems); });
      txt.on('pointerdown', () => item.action());
      this.menuTexts.push(txt);
    });

    // Keyboard nav
    this.input.keyboard.on('keydown-UP', () => {
      this.selected = Math.max(0, this.selected - 1);
      this._updateMenu(menuItems);
    });
    this.input.keyboard.on('keydown-DOWN', () => {
      this.selected = Math.min(menuItems.length - 1, this.selected + 1);
      this._updateMenu(menuItems);
    });
    this.input.keyboard.on('keydown-ENTER', () => menuItems[this.selected].action());
    this.input.keyboard.on('keydown-SPACE', () => menuItems[this.selected].action());

    // Left/Right for difficulty
    this.input.keyboard.on('keydown-LEFT', () => {
      const idx = diffKeys.indexOf(this.selectedDifficulty);
      this.selectedDifficulty = diffKeys[Math.max(0, idx - 1)];
      this._updateDiff(diffKeys);
    });
    this.input.keyboard.on('keydown-RIGHT', () => {
      const idx = diffKeys.indexOf(this.selectedDifficulty);
      this.selectedDifficulty = diffKeys[Math.min(diffKeys.length - 1, idx + 1)];
      this._updateDiff(diffKeys);
    });

    // Escape → go to login
    this.input.keyboard.on('keydown-ESC', () => {
      if (api.isLoggedIn()) { api.logout(); }
      this.scene.start('LoginScene');
    });

    this._updateMenu(menuItems);

    // Controls hint
    this.add.text(cx, GAME_HEIGHT - 20, '↑↓←→ Навигация | Enter — выбор | Esc — выход', {
      fontSize: '10px', fontFamily: 'monospace', color: '#444',
    }).setOrigin(0.5);
  }

  _drawPlayerSummary(cx, savedState, myStats, statsError) {
    const cardY = 88;
    const cardW = 430;
    const cardH = 64;
    const card = this.add.graphics();
    card.fillStyle(0x111122, 0.9);
    card.fillRoundedRect(cx - cardW / 2, cardY, cardW, cardH, 8);
    card.lineStyle(1, savedState ? 0x996622 : 0x333355);
    card.strokeRoundedRect(cx - cardW / 2, cardY, cardW, cardH, 8);

    const lines = [];
    if (savedState) {
      const seconds = Math.floor((savedState.totalTimeMs || 0) / 1000);
      const time = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
      lines.push(
        `💾 Текущий прогресс: Ур.${savedState.level + 1}  ★${savedState.score}  ` +
        `♥${savedState.lives}  ⏱${time}`,
      );
    } else {
      lines.push('💾 Сохранённого прохождения пока нет');
    }

    if (myStats?.games_played) {
      lines.push(
        `🏆 Рекорд: Ур.${myStats.max_level + 1}  ★${myStats.max_score}  ` +
        `Завершено игр: ${myStats.games_played}`,
      );
    } else if (statsError) {
      lines.push('⚠ Официальная статистика временно недоступна');
    } else {
      lines.push('🏆 Официальный рейтинг: пока без завершённых игр');
    }

    this.add.text(cx, cardY + 14, lines.join('\n'), {
      fontSize: '11px', fontFamily: 'monospace',
      color: savedState ? '#ffcc77' : '#8888aa',
      align: 'center', lineSpacing: 6,
    }).setOrigin(0.5, 0);
  }

  _updateDiff(diffKeys) {
    this.diffTexts.forEach(({ txt, key }) => {
      const d = DIFFICULTY[key];
      if (key === this.selectedDifficulty) {
        txt.setColor('#ffffff').setStroke(d.color, 2);
      } else {
        txt.setColor('#666').setStroke('#000', 0);
      }
    });
  }

  _updateMenu(menuItems) {
    this.menuTexts.forEach((txt, i) => {
      if (i === this.selected) {
        txt.setScale(1.05).setColor('#ffcc00');
      } else {
        txt.setScale(1).setColor(menuItems[i].color);
      }
    });
  }

  _continueGame(savedState) {
    this.scene.start('GameScene', {
      level: savedState.level,
      score: savedState.score,
      lives: savedState.lives,
      savedPowerUps: savedState.savedPowerUps,
      difficulty: savedState.difficulty,
      bombsUsed: savedState.bombsUsed,
      totalTimeMs: savedState.totalTimeMs,
      runSeed: savedState.runSeed || undefined,
      runId: savedState.runId || null,
    });
  }

  async _newGame() {
    if (this.isStartingGame) return;
    this.isStartingGame = true;

    let run = null;
    if (api.isLoggedIn()) {
      try {
        await api.deleteSave();
        run = await api.startRun(this.selectedDifficulty);
      } catch (error) {
        console.error('Failed to start verified run:', error);
      }
    }

    this.scene.start('GameScene', {
      level: 0, score: 0, lives: 3, savedPowerUps: [],
      difficulty: this.selectedDifficulty,
      runSeed: run?.seed,
      runId: run?.id || null,
    });
  }
}
