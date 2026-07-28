import Phaser from 'phaser';
import { TILE_SIZE, ENEMY_TYPES } from '../config.js';

export default class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create() {
    this._generateSprites();
    this.scene.start('LoginScene');
  }

  _generateSprites() {
    const s = TILE_SIZE;
    const cx = s / 2;
    const cy = s / 2;

    // ── Floor ──
    const floorG = this.make.graphics({ add: false });
    floorG.fillStyle(0x2d5a27);
    floorG.fillRect(0, 0, s, s);
    floorG.lineStyle(1, 0x275222, 0.3);
    floorG.strokeRect(0, 0, s, s);
    // subtle grass texture
    floorG.fillStyle(0x336b2b, 0.3);
    for (let i = 0; i < 6; i++) {
      const gx = 8 + (i * 7) % (s - 12);
      const gy = 6 + (i * 11) % (s - 12);
      floorG.fillRect(gx, gy, 2, 4);
    }
    floorG.generateTexture('floor', s, s);
    floorG.destroy();

    // ── Wall (indestructible stone) ──
    const wallG = this.make.graphics({ add: false });
    wallG.fillStyle(0x555566);
    wallG.fillRect(0, 0, s, s);
    // Brick pattern
    wallG.fillStyle(0x666677);
    wallG.fillRect(2, 2, s / 2 - 3, 12);
    wallG.fillRect(s / 2 + 1, 2, s / 2 - 3, 12);
    wallG.fillRect(2, 16, s / 2 - 3, 12);
    wallG.fillRect(s / 2 + 1, 16, s / 2 - 3, 12);
    wallG.fillStyle(0x444455);
    wallG.fillRect(2, 30, s - 4, 14);
    wallG.lineStyle(2, 0x333344);
    wallG.strokeRect(0, 0, s, s);
    wallG.generateTexture('wall', s, s);
    wallG.destroy();

    // ── Block (destructible wood) ──
    const blockG = this.make.graphics({ add: false });
    blockG.fillStyle(0x996633);
    blockG.fillRect(0, 0, s, s);
    // Wood grain
    blockG.fillStyle(0xaa7744);
    blockG.fillRect(2, 2, s - 4, 8);
    blockG.fillRect(2, 14, s - 4, 8);
    blockG.fillRect(2, 26, s - 4, 8);
    blockG.fillRect(2, 38, s - 4, 6);
    // Knot
    blockG.fillStyle(0x885522);
    blockG.fillCircle(s / 2, s / 2, 4);
    blockG.lineStyle(2, 0x664422);
    blockG.strokeRect(0, 0, s, s);
    blockG.generateTexture('block', s, s);
    blockG.destroy();

    // ── Players (5 distinct styles) ──
    [
      [0, 0x00aaff, 'helmet'], // Blue — bomber jacket + helmet
      [1, 0xff4444, 'cap'],    // Red — hoodie + cap
      [2, 0x44cc44, 'visor'],  // Green — vest + visor
      [3, 0xffaa00, 'crown'],  // Orange — robe + crown
      [4, 0xaa44ff, 'armor'],  // Purple — armor + shield
    ].forEach(([index, color, style]) => {
      this._drawPlayer(index, color, style, 'idle');
      this._drawPlayer(index, color, style, 'walk1');
      this._drawPlayer(index, color, style, 'walk2');
    });

    // ── Enemies (6 distinct shapes) ──
    Object.values(ENEMY_TYPES).forEach(cfg => {
      this._drawEnemy(cfg, false);
      this._drawEnemy(cfg, true);
    });

    // ── Bomb ──
    const bombG = this.make.graphics({ add: false });
    // Shadow
    bombG.fillStyle(0x111111, 0.3);
    bombG.fillCircle(cx + 2, cy + 4, s / 2 - 6);
    // Body
    bombG.fillStyle(0x222222);
    bombG.fillCircle(cx, cy + 2, s / 2 - 6);
    // Highlight
    bombG.fillStyle(0x444444);
    bombG.fillCircle(cx - 4, cy - 4, 4);
    // Fuse
    bombG.fillStyle(0x886644);
    bombG.fillRect(cx - 2, 6, 4, 10);
    // Spark
    bombG.fillStyle(0xff6600);
    bombG.fillCircle(cx, 6, 4);
    bombG.fillStyle(0xffcc00);
    bombG.fillCircle(cx, 5, 2);
    bombG.generateTexture('bomb', s, s);
    bombG.destroy();

    // ── Explosions ──
    this._drawExplosion(s, cx, cy);

    // ── Power-ups ──
    this._drawPowerUps(s, cx, cy);

    // ── Door (closed) ──
    const doorClosed = this.make.graphics({ add: false });
    doorClosed.fillStyle(0x553311);
    doorClosed.fillRoundedRect(8, 4, s - 16, s - 8, 4);
    doorClosed.fillStyle(0x774422);
    doorClosed.fillRoundedRect(10, 6, s - 20, s - 12, 3);
    doorClosed.fillStyle(0x332200);
    doorClosed.fillRect(cx - 1, 6, 2, s - 12);
    doorClosed.fillRect(10, cy - 1, s - 20, 2);
    // Handle
    doorClosed.fillStyle(0xffcc00);
    doorClosed.fillCircle(cx + 8, cy, 3);
    // Lock icon
    doorClosed.fillStyle(0xff4444);
    doorClosed.fillRect(cx - 4, cy - 10, 8, 8);
    doorClosed.fillStyle(0x222222);
    doorClosed.fillCircle(cx, cy - 6, 2);
    doorClosed.generateTexture('door-closed', s, s);
    doorClosed.destroy();

    // ── Door (open) ──
    const doorOpen = this.make.graphics({ add: false });
    doorOpen.fillStyle(0x553311);
    doorOpen.fillRoundedRect(8, 4, s - 16, s - 8, 4);
    doorOpen.fillStyle(0x224400);
    doorOpen.fillRoundedRect(12, 8, s - 24, s - 16, 3);
    // Glow
    doorOpen.fillStyle(0x44ff44, 0.3);
    doorOpen.fillCircle(cx, cy, 14);
    // Arrow in
    doorOpen.fillStyle(0x44ff44);
    doorOpen.fillTriangle(cx, cy - 8, cx - 6, cy, cx + 6, cy);
    doorOpen.fillRect(cx - 2, cy, 4, 8);
    doorOpen.generateTexture('door-open', s, s);
    doorOpen.destroy();
  }

  // ── Player sprite generator ──
  _drawPlayer(index, color, style, pose = 'idle') {
    const s = TILE_SIZE;
    const g = this.make.graphics({ add: false });
    const cx = s / 2;
    const skinColor = 0xffddbb;
    const dark = Phaser.Display.Color.IntegerToColor(color).darken(35).color;
    const light = Phaser.Display.Color.IntegerToColor(color).brighten(35).color;
    const step = pose === 'walk1' ? -1 : (pose === 'walk2' ? 1 : 0);
    const leftFootX = 12 + step * 2;
    const rightFootX = 30 - step * 2;
    const armShift = step * 2;

    // Soft contact shadow gives every hero a grounded silhouette.
    g.fillStyle(0x05050a, 0.35);
    g.fillEllipse(cx, 43, pose === 'idle' ? 27 : 30, 7);

    // Legs and boots are drawn behind the torso and alternate while walking.
    g.fillStyle(0x303044);
    g.fillRoundedRect(leftFootX, 30, 7, 11, 2);
    g.fillRoundedRect(rightFootX, 30, 7, 11, 2);
    g.fillStyle(0x15151e);
    g.fillRoundedRect(leftFootX - 1, 38 + Math.max(0, step), 9, 4, 1);
    g.fillRoundedRect(rightFootX - 1, 38 + Math.max(0, -step), 9, 4, 1);

    // Arms move in the opposite phase to the feet.
    g.fillStyle(dark);
    g.fillRoundedRect(6, 20 + armShift, 7, 12, 3);
    g.fillRoundedRect(35, 20 - armShift, 7, 12, 3);
    g.fillStyle(skinColor);
    g.fillCircle(9, 30 + armShift, 3);
    g.fillCircle(39, 30 - armShift, 3);

    // Torso base, outline and a small highlight for better readability.
    g.fillStyle(color);
    g.fillRoundedRect(10, 17, 28, 17, 5);
    g.lineStyle(2, dark, 1);
    g.strokeRoundedRect(10, 17, 28, 17, 5);
    g.fillStyle(light, 0.35);
    g.fillRoundedRect(13, 19, 4, 11, 2);

    // Head, hairline and face outline.
    g.fillStyle(0x12121a, 0.3);
    g.fillCircle(cx + 1, 12, 10);
    g.fillStyle(skinColor);
    g.fillCircle(cx, 11, 9);
    g.lineStyle(1, 0x9b6d52, 0.8);
    g.strokeCircle(cx, 11, 9);

    // Style-specific equipment and chest emblems.
    switch (style) {
      case 'helmet':
        g.fillStyle(color);
        g.fillRoundedRect(13, 2, 22, 10, 5);
        g.lineStyle(2, dark);
        g.strokeRoundedRect(13, 2, 22, 10, 5);
        g.fillStyle(0xdff6ff, 0.75);
        g.fillRoundedRect(16, 5, 16, 3, 1);
        g.fillStyle(0x242436);
        g.fillRect(cx - 1, 18, 2, 15);
        g.fillStyle(0xffcc33);
        g.fillCircle(cx, 25, 3);
        g.fillStyle(0x222222);
        g.fillRect(cx - 1, 20, 2, 4);
        break;
      case 'cap':
        g.lineStyle(3, dark);
        g.strokeCircle(cx, 18, 12); // hood rim
        g.fillStyle(color);
        g.fillRoundedRect(12, 2, 23, 8, 4);
        g.fillRoundedRect(8, 8, 18, 4, 2);
        g.lineStyle(1, dark);
        g.strokeRoundedRect(12, 2, 23, 8, 4);
        g.fillStyle(0xffffff, 0.85);
        g.fillTriangle(cx, 21, cx - 4, 27, cx + 4, 27);
        g.fillStyle(dark);
        g.fillCircle(cx - 5, 19, 1);
        g.fillCircle(cx + 5, 19, 1);
        break;
      case 'visor':
        g.fillStyle(0x222222);
        g.fillRoundedRect(12, 5, 24, 9, 4);
        g.fillStyle(0x88eeff, 0.9);
        g.fillRoundedRect(14, 7, 20, 5, 2);
        g.fillStyle(0xffffff, 0.55);
        g.fillRect(17, 8, 8, 1);
        g.fillStyle(0x18231a);
        g.fillRect(14, 20, 20, 3);
        g.fillStyle(0xaaffaa);
        g.fillRect(18, 25, 12, 2);
        break;
      case 'crown':
        g.fillStyle(0xffcc00);
        g.fillRect(13, 4, 22, 6);
        g.fillTriangle(13, 4, 15, 0, 20, 5);
        g.fillTriangle(20, 4, cx, 0, 28, 5);
        g.fillTriangle(28, 5, 34, 0, 35, 5);
        g.lineStyle(1, 0x9a6500);
        g.strokeRect(13, 4, 22, 6);
        g.fillStyle(0xff3366);
        g.fillCircle(cx, 7, 2);
        g.fillStyle(0xfff0a0);
        g.fillRect(cx - 2, 19, 4, 13);
        g.fillStyle(0xffcc00);
        g.fillCircle(cx, 24, 2);
        break;
      case 'armor':
        g.fillStyle(0x73738f);
        g.fillRoundedRect(8, 17, 9, 8, 3);
        g.fillRoundedRect(31, 17, 9, 8, 3);
        g.lineStyle(1, 0x343449);
        g.strokeRoundedRect(8, 17, 9, 8, 3);
        g.strokeRoundedRect(31, 17, 9, 8, 3);
        g.fillStyle(0x5c5c78);
        g.fillRoundedRect(13, 3, 22, 9, 3);
        g.fillStyle(0x191924);
        g.fillRect(15, 8, 18, 3);
        g.fillStyle(color);
        g.fillCircle(cx, 25, 6);
        g.fillStyle(0xe7dcff);
        g.fillTriangle(cx, 21, cx - 4, 24, cx, 30);
        g.fillTriangle(cx, 21, cx + 4, 24, cx, 30);
        break;
    }

    // Eyes stay crisp on top of helmets and accessories.
    if (style !== 'visor' && style !== 'armor') {
      g.fillStyle(0xffffff);
      g.fillCircle(cx - 3, 11, 2.5);
      g.fillCircle(cx + 3, 11, 2.5);
      g.fillStyle(0x171722);
      g.fillCircle(cx - 2.5, 11.5, 1.2);
      g.fillCircle(cx + 3.5, 11.5, 1.2);
    }

    const textureKey = pose === 'idle' ? `player${index}` : `player${index}-${pose}`;
    g.generateTexture(textureKey, s, s);
    g.destroy();
  }

  // ── Enemy sprite generator ──
  _drawEnemy(cfg, alternate = false) {
    const s = TILE_SIZE;
    const g = this.make.graphics({ add: false });
    const cx = s / 2;
    const cy = s / 2 + (alternate ? 1 : 0);
    const color = cfg.color;
    const dark = Phaser.Display.Color.IntegerToColor(color).darken(40).color;
    const light = Phaser.Display.Color.IntegerToColor(color).brighten(35).color;

    g.fillStyle(0x05050a, 0.3);
    g.fillEllipse(cx, 42, alternate ? 29 : 25, 7);

    if (cfg.canPassWalls) {
      // Ghost — translucent wavy body
      g.fillStyle(color, 0.62);
      g.fillCircle(cx, cy - 5, 13);
      g.fillRect(8, cy - 5, s - 16, 15);
      // Wavy bottom
      const wave = alternate ? 2 : 0;
      g.fillCircle(12, s - 10 + wave, 5);
      g.fillCircle(cx - 4, s - 8, 5);
      g.fillCircle(cx + 4, s - 8 + wave, 5);
      g.fillCircle(s - 12, s - 10, 5);
      g.lineStyle(2, dark, 0.65);
      g.strokeCircle(cx, cy - 5, 13);
    } else if (cfg.chasesPlayer && cfg.speed > 100) {
      // Hunter — spiky, aggressive
      g.fillStyle(color);
      g.fillCircle(cx, cy, alternate ? 13 : 12);
      // Spikes
      g.fillTriangle(cx, 2, cx - 5, 10, cx + 5, 10);
      g.fillTriangle(s - 6, cy, s - 14, cy - 5, s - 14, cy + 5);
      g.fillTriangle(6, cy, 14, cy - 5, 14, cy + 5);
      g.fillTriangle(cx, s - 6, cx - 5, s - 14, cx + 5, s - 14);
      g.lineStyle(2, dark);
      g.strokeCircle(cx, cy, alternate ? 13 : 12);
      g.fillStyle(0xffcc00);
      g.fillTriangle(cx, 18, cx - 3, 24, cx + 3, 24);
    } else if (cfg.chasesPlayer) {
      // Smart — square body with antenna
      g.fillStyle(color);
      g.fillRoundedRect(8, 10, s - 16, s - 18, alternate ? 7 : 4);
      g.lineStyle(2, dark);
      g.strokeRoundedRect(8, 10, s - 16, s - 18, alternate ? 7 : 4);
      // Antenna
      g.fillRect(cx - 2, 2, 4, 10);
      g.fillStyle(0xff4444);
      g.fillCircle(cx, 2, 3);
      g.fillStyle(0x153315);
      g.fillRect(13, 29, 22, 4);
      g.fillStyle(0x88ff88);
      g.fillRect(16, 30, alternate ? 7 : 4, 2);
    } else if (cfg.runsFromBombs) {
      // Coward — round, teardrop eyes
      g.fillStyle(color);
      g.fillEllipse(cx, cy + 2, alternate ? 31 : 28, alternate ? 25 : 29);
      g.lineStyle(2, dark);
      g.strokeEllipse(cx, cy + 2, alternate ? 31 : 28, alternate ? 25 : 29);
      // Sweat drop
      g.fillStyle(0x88ddff);
      g.fillTriangle(s - 10, 8, s - 12, 14, s - 8, 14);
      g.fillCircle(s - 10, 14, 2);
    } else if (cfg.speed > 100) {
      // Fast — elongated, streamlined
      g.fillStyle(color);
      const nose = alternate ? s - 2 : s - 5;
      g.fillTriangle(nose, cx, 7, 8, 7, s - 8);
      g.fillStyle(light);
      g.fillTriangle(13, 13, 4, 7, 9, 19);
      g.fillTriangle(13, 35, 4, 41, 9, 29);
      g.fillStyle(dark);
      g.fillRect(7, 16, 5, s - 32);
    } else {
      // Normal — round blob with horns
      g.fillStyle(color);
      g.fillEllipse(cx, cy, alternate ? 30 : 27, alternate ? 25 : 29);
      g.lineStyle(2, dark);
      g.strokeEllipse(cx, cy, alternate ? 30 : 27, alternate ? 25 : 29);
      // Horns
      g.fillStyle(light);
      g.fillTriangle(10, 8, 14, 2, 18, 10);
      g.fillTriangle(s - 18, 8, s - 14, 2, s - 10, 10);
    }

    // Gloss and tiny feet make the enemies readable against the grass.
    g.fillStyle(light, cfg.canPassWalls ? 0.28 : 0.45);
    g.fillEllipse(cx - 6, cy - 8, 7, 4);
    if (!cfg.canPassWalls && cfg.speed <= 100) {
      g.fillStyle(dark);
      g.fillRoundedRect(11 + (alternate ? 2 : 0), 37, 9, 5, 2);
      g.fillRoundedRect(28 - (alternate ? 2 : 0), 37, 9, 5, 2);
    }

    // Eyes (all types)
    g.fillStyle(0xffffff);
    g.fillCircle(cx - 6, cy - 2, 4);
    g.fillCircle(cx + 6, cy - 2, 4);
    g.fillStyle(0x111111);
    g.fillCircle(cx - 5, cy - 1, 2);
    g.fillCircle(cx + 7, cy - 1, 2);

    // Mouth
    g.lineStyle(1, 0x111111);
    if (cfg.chasesPlayer) {
      // Angry mouth
      g.beginPath();
      g.moveTo(cx - 5, cy + 6);
      g.lineTo(cx, cy + 4);
      g.lineTo(cx + 5, cy + 6);
      g.strokePath();
    } else if (cfg.runsFromBombs) {
      // Worried mouth
      g.fillStyle(0x111111);
      g.fillCircle(cx, cy + 8, 3);
    } else {
      // Normal mouth
      g.beginPath();
      g.arc(cx, cy + 4, 5, 0, Math.PI);
      g.strokePath();
    }

    g.generateTexture(`enemy-${cfg.label}${alternate ? '-move' : ''}`, s, s);
    g.destroy();
  }

  // ── Explosion sprites ──
  _drawExplosion(s, cx, cy) {
    // Center
    const expG = this.make.graphics({ add: false });
    expG.fillStyle(0xff4400);
    expG.fillCircle(cx, cy, s / 2 - 2);
    expG.fillStyle(0xff8800);
    expG.fillCircle(cx, cy, s / 2 - 8);
    expG.fillStyle(0xffcc00);
    expG.fillCircle(cx, cy, 8);
    expG.fillStyle(0xffffff);
    expG.fillCircle(cx, cy, 3);
    expG.generateTexture('explosion', s, s);
    expG.destroy();

    // Horizontal
    const hG = this.make.graphics({ add: false });
    hG.fillStyle(0xff4400);
    hG.fillRect(0, cy - 8, s, 16);
    hG.fillStyle(0xff8800);
    hG.fillRect(0, cy - 5, s, 10);
    hG.fillStyle(0xffcc00);
    hG.fillRect(0, cy - 2, s, 4);
    hG.generateTexture('explosion-h', s, s);
    hG.destroy();

    // Vertical
    const vG = this.make.graphics({ add: false });
    vG.fillStyle(0xff4400);
    vG.fillRect(cx - 8, 0, 16, s);
    vG.fillStyle(0xff8800);
    vG.fillRect(cx - 5, 0, 10, s);
    vG.fillStyle(0xffcc00);
    vG.fillRect(cx - 2, 0, 4, s);
    vG.generateTexture('explosion-v', s, s);
    vG.destroy();

    // End pieces
    const ends = [
      { key: 'explosion-end-up', draw: (g) => {
        g.fillStyle(0xff4400); g.fillTriangle(cx, 0, 0, cy, s, cy);
        g.fillStyle(0xff8800); g.fillTriangle(cx, 4, 6, cy - 2, s - 6, cy - 2);
        g.fillStyle(0xffcc00); g.fillTriangle(cx, 8, 12, cy - 4, s - 12, cy - 4);
      }},
      { key: 'explosion-end-down', draw: (g) => {
        g.fillStyle(0xff4400); g.fillTriangle(cx, s, 0, cy, s, cy);
        g.fillStyle(0xff8800); g.fillTriangle(cx, s - 4, 6, cy + 2, s - 6, cy + 2);
        g.fillStyle(0xffcc00); g.fillTriangle(cx, s - 8, 12, cy + 4, s - 12, cy + 4);
      }},
      { key: 'explosion-end-left', draw: (g) => {
        g.fillStyle(0xff4400); g.fillTriangle(0, cy, cx, 0, cx, s);
        g.fillStyle(0xff8800); g.fillTriangle(4, cy, cx - 2, 6, cx - 2, s - 6);
        g.fillStyle(0xffcc00); g.fillTriangle(8, cy, cx - 4, 12, cx - 4, s - 12);
      }},
      { key: 'explosion-end-right', draw: (g) => {
        g.fillStyle(0xff4400); g.fillTriangle(s, cy, cx, 0, cx, s);
        g.fillStyle(0xff8800); g.fillTriangle(s - 4, cy, cx + 2, 6, cx + 2, s - 6);
        g.fillStyle(0xffcc00); g.fillTriangle(s - 8, cy, cx + 4, 12, cx + 4, s - 12);
      }},
    ];
    ends.forEach(({ key, draw }) => {
      const g = this.make.graphics({ add: false });
      draw(g);
      g.generateTexture(key, s, s);
      g.destroy();
    });
  }

  // ── Power-up sprites ──
  _drawPowerUps(s, cx, cy) {
    // BOMB — red pill with bomb icon
    this._drawPU('powerup-bomb', s, 0xcc2222, (g) => {
      g.fillStyle(0x222222);
      g.fillCircle(cx, cy + 2, 7);
      g.fillStyle(0xff6600);
      g.fillRect(cx - 1, cy - 8, 2, 6);
      g.fillStyle(0xffcc00);
      g.fillCircle(cx, cy - 8, 3);
    });

    // FIRE — orange with flame
    this._drawPU('powerup-fire', s, 0xdd6600, (g) => {
      g.fillStyle(0xffcc00);
      g.fillTriangle(cx, cy - 10, cx - 8, cy + 6, cx + 8, cy + 6);
      g.fillStyle(0xff6600);
      g.fillTriangle(cx, cy - 2, cx - 5, cy + 6, cx + 5, cy + 6);
      g.fillStyle(0xff3300);
      g.fillTriangle(cx, cy + 2, cx - 3, cy + 6, cx + 3, cy + 6);
    });

    // SPEED — blue with lightning bolt
    this._drawPU('powerup-speed', s, 0x2277dd, (g) => {
      g.fillStyle(0xffffff);
      g.fillTriangle(cx + 2, cy - 10, cx - 6, cy + 1, cx + 1, cy - 1);
      g.fillTriangle(cx - 2, cy + 1, cx + 6, cy, cx - 1, cy + 2);
    });

    // KICK — yellow with boot
    this._drawPU('powerup-kick', s, 0xccaa00, (g) => {
      g.fillStyle(0xffffff);
      g.fillRect(cx - 3, cy - 8, 6, 10);
      g.fillRect(cx - 1, cy, 10, 5);
      g.fillRect(cx + 4, cy + 3, 6, 3);
    });

    // DETONATE — purple with red button
    this._drawPU('powerup-detonate', s, 0x8833cc, (g) => {
      g.fillStyle(0xffffff);
      g.fillRoundedRect(cx - 8, cy - 6, 16, 12, 3);
      g.fillStyle(0xff0000);
      g.fillCircle(cx, cy, 5);
      g.fillStyle(0xff4444);
      g.fillCircle(cx - 1, cy - 1, 2);
    });

    // SHIELD — cyan with shield shape
    this._drawPU('powerup-shield', s, 0x00aaaa, (g) => {
      g.fillStyle(0xffffff);
      g.beginPath();
      g.moveTo(cx, cy - 10);
      g.lineTo(cx + 10, cy - 4);
      g.lineTo(cx + 8, cy + 6);
      g.lineTo(cx, cy + 10);
      g.lineTo(cx - 8, cy + 6);
      g.lineTo(cx - 10, cy - 4);
      g.closePath();
      g.fillPath();
      g.fillStyle(0x00aaaa);
      g.beginPath();
      g.moveTo(cx, cy - 6);
      g.lineTo(cx + 6, cy - 2);
      g.lineTo(cx + 4, cy + 4);
      g.lineTo(cx, cy + 6);
      g.lineTo(cx - 4, cy + 4);
      g.lineTo(cx - 6, cy - 2);
      g.closePath();
      g.fillPath();
    });

    // WALL PASS — pink with ghost
    this._drawPU('powerup-wall_pass', s, 0xbb44bb, (g) => {
      // Wall lines
      g.fillStyle(0xffffff, 0.4);
      g.fillRect(cx + 4, cy - 10, 3, 20);
      g.fillRect(cx + 9, cy - 10, 3, 20);
      // Ghost body
      g.fillStyle(0xffffff);
      g.fillCircle(cx - 2, cy - 3, 7);
      g.fillRect(cx - 9, cy - 3, 14, 10);
      g.fillCircle(cx - 6, cy + 7, 3);
      g.fillCircle(cx + 2, cy + 7, 3);
      // Ghost eyes
      g.fillStyle(0x111111);
      g.fillCircle(cx - 5, cy - 4, 2);
      g.fillCircle(cx + 1, cy - 4, 2);
    });
  }

  _drawPU(key, s, bgColor, iconFn) {
    const g = this.make.graphics({ add: false });
    // Background
    g.fillStyle(bgColor);
    g.fillRoundedRect(4, 4, s - 8, s - 8, 8);
    // Shine
    g.fillStyle(0xffffff, 0.15);
    g.fillRoundedRect(6, 6, s - 16, (s - 8) / 2, 6);
    // Border
    g.lineStyle(2, 0xffffff, 0.8);
    g.strokeRoundedRect(4, 4, s - 8, s - 8, 8);
    // Icon
    iconFn(g);
    g.generateTexture(key, s, s);
    g.destroy();
  }
}
