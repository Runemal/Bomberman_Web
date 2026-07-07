import Phaser from 'phaser';
import { BOARD_WIDTH, BOARD_HEIGHT, HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT } from '../config.js';

export default class AboutScene extends Phaser.Scene {
  constructor() {
    super('AboutScene');
  }

  create() {
    const cx = GAME_WIDTH / 2;

    // Background
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1a2e);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    // Title
    this.add.text(cx, 40, '💣 BOMBERMAN', {
      fontSize: '28px', fontFamily: 'monospace',
      color: '#ff6600', stroke: '#000', strokeThickness: 4,
    }).setOrigin(0.5);

    this.add.text(cx, 70, 'Web Edition', {
      fontSize: '14px', fontFamily: 'monospace', color: '#888',
    }).setOrigin(0.5);

    // About text
    const lines = [
      'Классический Бомбермен в вашем браузере!',
      '',
      'Управляйте героем, закладывайте бомбы,',
      'уничтожайте врагов и собирайте призы.',
      '',
      'Проходите уровни, каждый сложнее предыдущего.',
      'Призы сохраняются между уровнями.',
      '',
      '6 типов врагов с уникальным поведением:',
      '  ● Обычный — базовый враг',
      '  ● Быстрый — высокая скорость',
      '  ● Умный — преследует игрока',
      '  ● Трус — убегает от бомб',
      '  ● Призрак — проходит сквозь стены',
      '  ● Охотник — быстрый + преследует',
      '',
      'Управление:',
      '  WASD — движение | Space — бомба',
      '  E — ручной подрыв | Esc — пауза',
    ];

    lines.forEach((line, i) => {
      this.add.text(cx, 100 + i * 16, line, {
        fontSize: '11px', fontFamily: 'monospace',
        color: line.startsWith('  ●') ? '#aaa' : '#ccc',
      }).setOrigin(0.5);
    });

    // Donate section
    const donateY = 100 + lines.length * 16 + 15;
    this.add.text(cx, donateY, '─── Поддержать проект ───', {
      fontSize: '13px', fontFamily: 'monospace', color: '#ffaa00',
    }).setOrigin(0.5);

    this.add.text(cx, donateY + 25, 'Если вам нравится игра,', {
      fontSize: '11px', fontFamily: 'monospace', color: '#aaa',
    }).setOrigin(0.5);

    this.add.text(cx, donateY + 42, 'вы можете поддержать разработчика:', {
      fontSize: '11px', fontFamily: 'monospace', color: '#aaa',
    }).setOrigin(0.5);

    // Donate button
    const donateBtn = this.add.text(cx, donateY + 70, '☕ Поддержать разработчика', {
      fontSize: '14px', fontFamily: 'monospace',
      color: '#ffdd44', stroke: '#000', strokeThickness: 2,
      backgroundColor: '#332200',
      padding: { x: 10, y: 5 },
    }).setOrigin(0.5).setInteractive();

    donateBtn.on('pointerover', () => donateBtn.setColor('#ffffff'));
    donateBtn.on('pointerout', () => donateBtn.setColor('#ffdd44'));
    donateBtn.on('pointerdown', () => {
      window.open('https://github.com/Runemal', '_blank');
    });

    // Version
    this.add.text(cx, GAME_HEIGHT - 40, 'v1.0.0 | Phaser 3', {
      fontSize: '10px', fontFamily: 'monospace', color: '#444',
    }).setOrigin(0.5);

    // Back button
    const back = this.add.text(cx, GAME_HEIGHT - 20, '[ НАЗАД ]', {
      fontSize: '14px', fontFamily: 'monospace',
      color: '#aaaaff', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5).setInteractive();

    back.on('pointerover', () => back.setColor('#ffffff'));
    back.on('pointerout', () => back.setColor('#aaaaff'));
    back.on('pointerdown', () => this.scene.start('MenuScene'));

    this.input.keyboard.on('keydown-ESC', () => this.scene.start('MenuScene'));
  }
}
