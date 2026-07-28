import Phaser from 'phaser';
import { BOARD_WIDTH, BOARD_HEIGHT, HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT, PLAYER_SPRITES } from '../config.js';
import api from '../api.js';

export default class LoginScene extends Phaser.Scene {
  constructor() {
    super('LoginScene');
  }

  create() {
    const W = GAME_WIDTH;
    const H = GAME_HEIGHT;
    const cx = W / 2;

    // Background
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1a2e);
    bg.fillRect(0, 0, W, H);
    bg.lineStyle(1, 0x2a2a4e, 0.15);
    for (let x = 0; x < W; x += 48) bg.lineBetween(x, 0, x, H);
    for (let y = 0; y < H; y += 48) bg.lineBetween(0, y, W, y);

    // Title
    this.add.text(cx, 25, '💣 BOMBERMAN', {
      fontSize: '28px', fontFamily: 'monospace',
      color: '#ff6600', stroke: '#000', strokeThickness: 4,
    }).setOrigin(0.5);

    // ─── Form container ───
    const formW = 360;
    const formH = 100;
    const formX = cx - formW / 2;
    const formY = 55;

    // Form background
    const formBg = this.add.graphics();
    formBg.fillStyle(0x111122, 0.8);
    formBg.fillRoundedRect(formX, formY, formW, formH, 8);
    formBg.lineStyle(1, 0x333355);
    formBg.strokeRoundedRect(formX, formY, formW, formH, 8);

    const row1Y = formY + 15;
    const row2Y = formY + 40;
    const labelX = formX + 15;
    const inputX = formX + 180;
    const inputW = 230;

    this.add.text(labelX, row1Y, 'Ник:', {
      fontSize: '13px', fontFamily: 'monospace', color: '#aaa',
    }).setOrigin(0, 0.5);

    this.nickInput = this.add.dom(inputX, row1Y).createElement('input');
    this.nickInput.node.type = 'text';
    this.nickInput.node.placeholder = 'Ваш ник';
    this.nickInput.node.maxLength = 16;
    this.nickInput.node.style.cssText =
      `width:${inputW}px;padding:6px 10px;font-size:13px;font-family:monospace;` +
      'background:#1a1a2e;color:#fff;border:1px solid #444466;border-radius:4px;outline:none;';

    this.add.text(labelX, row2Y, 'Пароль:', {
      fontSize: '13px', fontFamily: 'monospace', color: '#aaa',
    }).setOrigin(0, 0.5);

    this.passInput = this.add.dom(inputX, row2Y).createElement('input');
    this.passInput.node.type = 'password';
    this.passInput.node.placeholder = 'мин. 3 символа';
    this.passInput.node.style.cssText =
      `width:${inputW}px;padding:6px 10px;font-size:13px;font-family:monospace;` +
      'background:#1a1a2e;color:#fff;border:1px solid #444466;border-radius:4px;outline:none;';

    // Error text below form
    this.errorText = this.add.text(cx, formY + formH + 8, '', {
      fontSize: '11px', fontFamily: 'monospace', color: '#ff4444',
    }).setOrigin(0.5);

    // Buttons
    const btnY = formY + formH + 28;
    this._btn(cx - 70, btnY, 'ВОЙТИ', '#44cc44', () => this._login());
    this._btn(cx + 70, btnY, 'РЕГИСТРАЦИЯ', '#4488ff', () => this._register());

    // Guest
    const guest = this.add.text(cx, btnY + 28, 'Играть без аккаунта', {
      fontSize: '11px', fontFamily: 'monospace', color: '#666',
    }).setOrigin(0.5).setInteractive();
    guest.on('pointerover', () => guest.setColor('#ccc'));
    guest.on('pointerout', () => guest.setColor('#666'));
    guest.on('pointerdown', () => { api.logout(); this.scene.start('MenuScene'); });

    // ─── Sprite selection ───
    this.selectedSprite = parseInt(localStorage.getItem('bomberman_sprite') || '0');
    const spY = btnY + 58;
    this.add.text(cx, spY, 'Выбери героя:', {
      fontSize: '11px', fontFamily: 'monospace', color: '#777',
    }).setOrigin(0.5);

    this.spriteIcons = [];
    PLAYER_SPRITES.forEach((sp, i) => {
      const sx = cx - 100 + i * 50;
      const icon = this.add.image(sx, spY + 25, `player${sp.index}`)
        .setScale(0.7).setInteractive();
      const label = this.add.text(sx, spY + 44, sp.name, {
        fontSize: '9px', fontFamily: 'monospace', color: sp.color,
      }).setOrigin(0.5);

      icon.setTint(i === this.selectedSprite ? 0xffffff : 0x888888);
      if (i === this.selectedSprite) label.setColor('#fff');

      icon.on('pointerdown', () => {
        this.selectedSprite = i;
        localStorage.setItem('bomberman_sprite', String(i));
        this._updSprite();
      });
      this.spriteIcons.push({ icon, label, color: sp.color });
    });

    // ─── Leaderboard ───
    this._leaderboard(cx, spY + 110);

    // Keyboard
    this.input.keyboard.on('keydown-ENTER', () => this._login());
    this.input.keyboard.on('keydown-TAB', (e) => {
      e.originalEvent.preventDefault();
      (document.activeElement === this.nickInput.node
        ? this.passInput.node : this.nickInput.node).focus();
    });

    if (api.isLoggedIn()) this.scene.start('MenuScene');
  }

  _updSprite() {
    this.spriteIcons.forEach((sp, i) => {
      sp.icon.setTint(i === this.selectedSprite ? 0xffffff : 0x888888);
      sp.label.setColor(i === this.selectedSprite ? '#fff' : sp.color);
    });
  }

  _btn(x, y, text, color, cb) {
    const b = this.add.text(x, y, text, {
      fontSize: '12px', fontFamily: 'monospace',
      color, stroke: '#000', strokeThickness: 2,
      padding: { x: 10, y: 4 }, backgroundColor: '#1a1a2e',
    }).setOrigin(0.5).setInteractive();
    b.on('pointerover', () => b.setColor('#fff'));
    b.on('pointerout', () => b.setColor(color));
    b.on('pointerdown', cb);
  }

  async _login() {
    const nick = this.nickInput.node.value.trim();
    const pass = this.passInput.node.value;
    if (!nick || !pass) { this.errorText.setText('Введите ник и пароль'); return; }
    try {
      this.errorText.setText('Вход...').setColor('#aaa');
      await api.login(nick, pass);
      this.scene.start('MenuScene');
    } catch (e) { this.errorText.setText(e.message).setColor('#ff4444'); }
  }

  async _register() {
    const nick = this.nickInput.node.value.trim();
    const pass = this.passInput.node.value;
    if (!nick || !pass) { this.errorText.setText('Введите ник и пароль'); return; }
    try {
      this.errorText.setText('Регистрация...').setColor('#aaa');
      await api.register(nick, pass);
      this.scene.start('MenuScene');
    } catch (e) { this.errorText.setText(e.message).setColor('#ff4444'); }
  }

  async _leaderboard(cx, y) {
    this.add.text(cx, y, '── Топ игроков ──', {
      fontSize: '11px', fontFamily: 'monospace', color: '#555',
    }).setOrigin(0.5);
    try {
      const board = await api.getLeaderboard();
      if (board.length === 0) {
        this.add.text(cx, y + 20, 'Пока нет завершённых забегов', {
          fontSize: '10px', fontFamily: 'monospace', color: '#666',
        }).setOrigin(0.5);
        return;
      }
      board.slice(0, 5).forEach((e, i) => {
        this.add.text(cx, y + 16 + i * 15,
          `${i + 1}. ${e.nick}  ★${e.max_score}  Lv.${e.max_level + 1}`,
          { fontSize: '10px', fontFamily: 'monospace', color: '#777' }
        ).setOrigin(0.5);
      });
    } catch (e) { /* ignore */ }
  }
}
