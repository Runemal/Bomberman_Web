import Phaser from 'phaser';
import {
  TILE_SIZE, GRID_COLS, GRID_ROWS, CELL, BOARD_WIDTH, BOARD_HEIGHT,
  HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT, getLevelConfig, POWERUP_TYPES,
  POWERUP_DROP_CHANCE, DIFFICULTY,
} from '../config.js';
import MapGenerator from '../map/MapGenerator.js';
import Player from '../entities/Player.js';
import Bomb from '../entities/Bomb.js';
import Explosion from '../entities/Explosion.js';
import Enemy from '../entities/Enemy.js';
import PowerUp from '../entities/PowerUp.js';
import api from '../api.js';

export default class GameScene extends Phaser.Scene {
  constructor() {
    super('GameScene');
  }

  init(data) {
    this.currentLevel = data.level || 0;
    this.score = data.score || 0;
    this.lives = data.lives || 3;
    this.savedPowerUps = data.savedPowerUps || [];
    this.difficulty = data.difficulty || 'MEDIUM';
    this.acquiredPowerUps = [...this.savedPowerUps];
    this.isPaused = false;
    this.gameOverTriggered = false;
    this.doorSpawned = false;
    this.door = null;
    this.spawnedPowerUpCount = 0;
    this.bombsUsed = data.bombsUsed || 0;
    this.levelStartTime = Date.now();
    this.totalTimeMs = data.totalTimeMs || 0; // Accumulated time from previous levels
  }

  create() {
    const diffCfg = DIFFICULTY[this.difficulty] || DIFFICULTY.MEDIUM;
    this.diffCfg = diffCfg;

    // Groups
    this._bombCells = new Set(); // Track occupied bomb cells
    this.bombs = this.add.group();
    this.explosions = this.add.group();
    this.enemies = this.add.group();
    this.powerups = this.add.group();
    this.wallTiles = this.physics.add.staticGroup();
    this.blockTiles = this.physics.add.staticGroup();

    // Generate map
    const levelCfg = getLevelConfig(this.currentLevel);
    this.grid = MapGenerator.generate(levelCfg.blockDensity, 1);
    this._drawMap();

    // Player (use selected sprite)
    const spriteIndex = parseInt(localStorage.getItem('bomberman_sprite') || '0');
    const spawns = MapGenerator.getSpawns(1);
    this.player = new Player(this, spriteIndex, spawns[0].row, spawns[0].col);
    this.player.score = this.score;
    this.players = [this.player];

    // Apply saved power-ups
    if (this.savedPowerUps.length > 0) {
      this.player.applyPowerUps(this.savedPowerUps);
    }

    // Camera setup — follow player, scroll over larger map
    this.physics.world.setBounds(0, HUD_HEIGHT, BOARD_WIDTH, BOARD_HEIGHT);
    this.cameras.main.setBounds(0, 0, BOARD_WIDTH, BOARD_HEIGHT + HUD_HEIGHT);
    this.cameras.main.startFollow(this.player, true, 0.1, 0.1);
    this.cameras.main.setDeadzone(100, 80);

    // Enemies (with speed multiplier from difficulty)
    const totalEnemies = levelCfg.enemies.reduce((s, e) => s + e.count, 0);
    const enemySpawns = MapGenerator.getEnemySpawns(this.grid, totalEnemies, 1);
    let spawnIdx = 0;
    for (const group of levelCfg.enemies) {
      for (let i = 0; i < group.count; i++) {
        if (spawnIdx < enemySpawns.length) {
          const sp = enemySpawns[spawnIdx++];
          const e = new Enemy(this, group.type, sp.row, sp.col, this.grid);
          e.speed = Math.round(e.speed * diffCfg.enemySpeedMul);
          this.enemies.add(e);
        }
      }
    }

    // Collisions
    this._setupCollisions();

    // Events
    this.events.on('place-bomb', this._onPlaceBomb, this);
    this.events.on('bomb-exploded', this._onBombExploded, this);
    this.events.on('enemy-killed', this._onEnemyKilled, this);
    this.events.on('player-died', this._onPlayerDied, this);

    // HUD
    this._createHUD();

    // Level text (fixed to camera center)
    this.levelText = this.add.text(GAME_WIDTH / 2, GAME_HEIGHT / 2,
      `Уровень ${this.currentLevel + 1}`, {
        fontSize: '32px', fontFamily: 'monospace',
        color: '#ffffff', stroke: '#000', strokeThickness: 4,
      }).setOrigin(0.5).setDepth(100).setScrollFactor(0);

    this.time.delayedCall(1500, () => {
      if (this.levelText) {
        this.tweens.add({
          targets: this.levelText, alpha: 0, duration: 500,
          onComplete: () => { if (this.levelText) this.levelText.destroy(); },
        });
      }
    });

    // Escape key
    this.input.keyboard.on('keydown-ESC', () => {
      if (this.isPaused) this._resumeGame();
      else this._showPauseMenu();
    });

    // Pause menu keyboard nav
    this.input.keyboard.on('keydown-UP', () => {
      if (!this.isPaused) return;
      this.pauseSelected = Math.max(0, this.pauseSelected - 1);
      this._updatePauseSelection();
    });
    this.input.keyboard.on('keydown-DOWN', () => {
      if (!this.isPaused) return;
      this.pauseSelected = Math.min(this.pauseItems.length - 1, this.pauseSelected + 1);
      this._updatePauseSelection();
    });
    this.input.keyboard.on('keydown-ENTER', () => {
      if (!this.isPaused) return;
      this.pauseActions[this.pauseSelected]();
    });
    this.input.keyboard.on('keydown-SPACE', () => {
      if (!this.isPaused) return;
      this.pauseActions[this.pauseSelected]();
    });
  }

  update(time, delta) {
    if (this.isPaused) return;

    this.player.update(delta);
    this.enemies.getChildren().forEach(e => {
      if (e.active) e.update(time, delta);
    });

    if (this.playerBlockCollider) {
      this.playerBlockCollider.active = !this.player.canPassWalls;
    }

    this._updateHUD();
    this._updateShieldVisuals();

    // Check if all enemies dead → enable door (if spawned)
    if (this.door && !this.door.isOpen) {
      const alive = this.enemies.getChildren().filter(e => e.active && e.alive);
      if (alive.length === 0) {
        this.door.isOpen = true;
        this.door.setTexture('door-open');
        // Show message
        const msg = this.add.text(BOARD_WIDTH / 2, BOARD_HEIGHT / 2 + HUD_HEIGHT, '🚪 Дверь открыта!', {
          fontSize: '20px', fontFamily: 'monospace',
          color: '#44ff44', stroke: '#000', strokeThickness: 3,
        }).setOrigin(0.5).setDepth(100);
        this.tweens.add({
          targets: msg, alpha: 0, y: msg.y - 30, duration: 2000,
          onComplete: () => msg.destroy(),
        });
      }
    }
  }

  // ─── Map ────────────────────────────────────────────

  _drawMap() {
    for (let row = 0; row < GRID_ROWS; row++) {
      for (let col = 0; col < GRID_COLS; col++) {
        const x = col * TILE_SIZE + TILE_SIZE / 2;
        const y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
        this.add.image(x, y, 'floor').setDepth(0);

        const cell = this.grid[row][col];
        if (cell === CELL.WALL) {
          const w = this.wallTiles.create(x, y, 'wall');
          w.setDepth(1); w.body.setSize(TILE_SIZE, TILE_SIZE); w.refreshBody();
        } else if (cell === CELL.BLOCK) {
          const b = this.blockTiles.create(x, y, 'block');
          b.setDepth(1); b.gridRow = row; b.gridCol = col;
          b.body.setSize(TILE_SIZE, TILE_SIZE); b.refreshBody();
        }
      }
    }
  }

  // ─── Collisions ─────────────────────────────────────

  _setupCollisions() {
    this.physics.add.collider(this.player, this.wallTiles);
    this.playerBlockCollider = this.physics.add.collider(this.player, this.blockTiles);
    this.physics.add.collider(this.enemies, this.wallTiles);
    this.physics.add.collider(this.enemies, this.blockTiles, null, (enemy) => !enemy.canPassWalls, this);

    this.physics.add.collider(this.player, this.bombs, (player, bomb) => {
      if (player.insideBomb === bomb) return false;
      if (player.canPassBombs) return false;
      return true;
    });

    this.physics.add.collider(this.enemies, this.bombs);

    // Enemy vs player — check shield/invincible/bomb-protection
    this.physics.add.overlap(this.player, this.enemies, (player, enemy) => {
      if (!enemy.alive) return;
      if (player.invincible) return; // Shield or respawn invincibility
      if (player.isDying) return;
      if (player.isStandingOnOwnBomb()) return; // Protected by own bomb
      player.die();
    });

    this.physics.add.overlap(this.player, this.powerups, (player, pu) => {
      player.addPowerUp(pu.powerType);
      this._showPowerUpText(player, pu.powerType);
      pu.destroy();
    });
  }

  // ─── Bomb Logic ─────────────────────────────────────

  _onPlaceBomb({ row, col, range, owner, manual }) {
    this.bombsUsed++;
    const bomb = new Bomb(this, row, col, range, owner, manual);
    bomb.placedBy = owner;
    owner.insideBomb = bomb;
    this.bombs.add(bomb);
  }

  _onBombExploded({ row, col, range }) {
    // Phase 1: Collect ALL explosion data (no grid mutation, no chain triggers)
    const { allCells, blocksToDestroy, bombsToChain } =
      this._collectExplosionData(row, col, range);

    // Phase 2: Destroy blocks
    for (const { row: br, col: bc } of blocksToDestroy) {
      this._destroyBlock(br, bc);
    }

    // Phase 3: Create visual explosions
    for (const key of allCells) {
      const [r, c] = key.split(',').map(Number);
      this._createExplosion(r, c, 'center');
    }

    // Phase 4: Clean up chain bombs directly (no recursive _onBombExploded)
    // All explosion data was already collected by BFS in Phase 1 on the ORIGINAL grid.
    // Re-triggering _onBombExploded would re-collect on the MUTATED grid (blocks destroyed),
    // allowing explosions to propagate through destroyed blocks — which is a bug.
    for (const bomb of bombsToChain) {
      if (bomb.exploding) continue;
      bomb.exploding = true;

      // Free the cell
      if (this._bombCells) {
        this._bombCells.delete(`${bomb.gridRow},${bomb.gridCol}`);
      }

      // Kill animations
      this.tweens.killTweensOf(bomb);

      // Clean up timers/indicators
      if (bomb.timer) bomb.timer.remove();
      if (bomb.manualIndicator) bomb.manualIndicator.destroy();

      // Remove from scene
      bomb.setActive(false);
      bomb.setVisible(false);
      bomb.body.enable = false;
      bomb.destroy();
    }

    // Phase 5: Check hits
    this._checkExplosionHits(allCells);
  }

  /**
   * Collect all explosion data without mutating the grid.
   * Returns: { allCells: Set, blocksToDestroy: Array, bombsToChain: Array }
   */
  _collectExplosionData(row, col, range) {
    const allCells = new Set();
    const blocksToDestroy = [];
    const bombsToChain = [];

    // Only process the original bomb's range — no chain bomb range extension.
    // Chain bombs within range "pop" at their position but do NOT spread further.
    // Each direction stops at the FIRST wall or block — classic Bomberman rules.
    const dirs = [
      { dr: -1, dc: 0 }, { dr: 1, dc: 0 },
      { dr: 0, dc: -1 }, { dr: 0, dc: 1 },
    ];

    // The bomb's own cell
    allCells.add(`${row},${col}`);

    for (const { dr, dc } of dirs) {
      for (let i = 1; i <= range; i++) {
        const nr = row + dr * i;
        const nc = col + dc * i;

        if (nr < 0 || nr >= GRID_ROWS || nc < 0 || nc >= GRID_COLS) break;

        const cell = this.grid[nr][nc];

        // Wall stops explosion completely
        if (cell === CELL.WALL) break;

        // Block is destroyed but stops propagation
        if (cell === CELL.BLOCK) {
          allCells.add(`${nr},${nc}`);
          blocksToDestroy.push({ row: nr, col: nc });
          break; // Stop at first block — do NOT continue past it
        }

        // Floor cell — add to explosion
        allCells.add(`${nr},${nc}`);

        // Check for chain bomb at this cell (collect for cleanup, don't extend range)
        const chainBomb = this.bombs.getChildren().find(
          b => b.active && !b.exploding && b.gridRow === nr && b.gridCol === nc
        );
        if (chainBomb && !bombsToChain.includes(chainBomb)) {
          bombsToChain.push(chainBomb);
        }
      }
    }

    return { allCells, blocksToDestroy, bombsToChain };
  }

  _createExplosion(row, col, type) {
    const exp = new Explosion(this, row, col, type);
    exp.x = col * TILE_SIZE + TILE_SIZE / 2;
    exp.y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    this.explosions.add(exp);
  }

  _destroyBlock(row, col) {
    this.grid[row][col] = CELL.FLOOR;
    const block = this.blockTiles.getChildren().find(
      b => b.active && b.gridRow === row && b.gridCol === col
    );
    if (block) {
      this.tweens.add({
        targets: block, scaleX: 0, scaleY: 0, alpha: 0, duration: 200,
        onComplete: () => block.destroy(),
      });
    }

    // Maybe spawn door (once per level, low chance)
    if (!this.doorSpawned && Math.random() < 0.08) {
      this._spawnDoor(row, col);
      this.doorSpawned = true;
      return; // Don't spawn power-up with door
    }

    // Power-up with difficulty limit
    const maxPU = this.diffCfg.maxPowerUps;
    if (this.spawnedPowerUpCount < maxPU && Math.random() < POWERUP_DROP_CHANCE) {
      const type = POWERUP_TYPES[Phaser.Math.Between(0, POWERUP_TYPES.length - 1)];
      this.powerups.add(new PowerUp(this, row, col, type));
      this.spawnedPowerUpCount++;
    }
  }

  _spawnDoor(row, col) {
    const x = col * TILE_SIZE + TILE_SIZE / 2;
    const y = row * TILE_SIZE + TILE_SIZE / 2 + HUD_HEIGHT;
    this.door = this.physics.add.sprite(x, y, 'door-closed');
    this.door.setDepth(2);
    this.door.isOpen = false;
    this.door.gridRow = row;
    this.door.gridCol = col;

    // Bob animation
    this.tweens.add({
      targets: this.door, y: y - 3, duration: 600, repeat: -1, yoyo: true, ease: 'Sine.easeInOut',
    });

    // Collision with player — enter if open
    this.physics.add.overlap(this.player, this.door, (player) => {
      if (this.door.isOpen && !this.gameOverTriggered && player.alive && !player.isDying) {
        this._nextLevel();
      }
    });

    // Small message
    const msg = this.add.text(x, y - 30, '🚪', {
      fontSize: '16px', fontFamily: 'monospace',
    }).setOrigin(0.5).setDepth(100);
    this.tweens.add({
      targets: msg, alpha: 0, y: msg.y - 20, duration: 1500,
      onComplete: () => msg.destroy(),
    });
  }

  _checkExplosionHits(cells) {
    if (!this.player.alive) return;
    const pr = Math.floor((this.player.y - HUD_HEIGHT) / TILE_SIZE);
    const pc = Math.floor(this.player.x / TILE_SIZE);
    if (cells.has(`${pr},${pc}`)) this.player.die();

    this.enemies.getChildren().forEach(e => {
      if (!e.active || !e.alive) return;
      const er = Math.floor((e.y - HUD_HEIGHT) / TILE_SIZE);
      const ec = Math.floor(e.x / TILE_SIZE);
      if (cells.has(`${er},${ec}`)) e.die();
    });
  }

  // ─── Shield Visuals ─────────────────────────────────

  _updateShieldVisuals() {
    if (this.player.hasShield && this.player.shieldGfx && this.player.alive) {
      this.player.shieldGfx.clear();
      this.player.shieldGfx.lineStyle(2, 0x00ffff, 0.7);
      this.player.shieldGfx.strokeCircle(this.player.x, this.player.y, TILE_SIZE / 2 - 2);
      this.player.shieldGfx.lineStyle(1, 0x00ffff, 0.3);
      this.player.shieldGfx.strokeCircle(this.player.x, this.player.y, TILE_SIZE / 2 + 4);
    }
  }

  // ─── Power-up Feedback ──────────────────────────────

  _showPowerUpText(player, type) {
    const labels = {
      bomb: '💣+1', fire: '🔥+1', speed: '⚡+1',
      kick: '🦶 Кик!', detonate: '💥 Детон!',
      shield: '🛡 Щит!', wall_pass: '👻 Стены!',
    };
    const text = this.add.text(player.x, player.y - 24, labels[type] || type, {
      fontSize: '14px', fontFamily: 'monospace',
      color: '#fff', stroke: '#000', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(100);

    this.tweens.add({
      targets: text, y: text.y - 30, alpha: 0, duration: 1000,
      onComplete: () => text.destroy(),
    });
  }

  // ─── Events ─────────────────────────────────────────

  _onEnemyKilled() {
    this.score += 100;
  }

  _onPlayerDied() {
    if (this.gameOverTriggered) return;
    this.lives--;

    // Remove all bombs placed by the dead player to prevent bomb count exploit
    this.bombs.getChildren().filter(b => b.active && b.owner === this.player).forEach(b => {
      if (this._bombCells) this._bombCells.delete(`${b.gridRow},${b.gridCol}`);
      if (b.timer) b.timer.remove();
      if (b.manualIndicator) b.manualIndicator.destroy();
      this.tweens.killTweensOf(b);
      b.setActive(false).setVisible(false);
      b.body.enable = false;
      b.destroy();
    });

    if (this.lives > 0) {
      const removed = this.player.removeLastPowerUp();
      if (removed) {
        const text = this.add.text(this.player.x, this.player.y - 30, `-${removed}`, {
          fontSize: '14px', fontFamily: 'monospace',
          color: '#ff4444', stroke: '#000', strokeThickness: 3,
        }).setOrigin(0.5).setDepth(100);
        this.tweens.add({
          targets: text, y: text.y - 30, alpha: 0, duration: 1000,
          onComplete: () => text.destroy(),
        });
      }

      const spawns = MapGenerator.getSpawns(1);
      this.time.delayedCall(1500, () => {
        this.player.respawn(spawns[0].row, spawns[0].col);
      });
    } else {
      this._triggerGameOver();
    }
  }

  _nextLevel() {
    if (this.gameOverTriggered) return;
    this.gameOverTriggered = true;

    // Freeze the game immediately to prevent bombs from killing the player
    this.physics.pause();
    this.isPaused = true;

    // +1 life notification
    const lifeText = this.add.text(this.player.x, this.player.y - 40, '♥ +1 жизнь!', {
      fontSize: '16px', fontFamily: 'monospace',
      color: '#ff44aa', stroke: '#000', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(100);
    this.tweens.add({
      targets: lifeText, y: lifeText.y - 40, alpha: 0, duration: 1500,
      onComplete: () => lifeText.destroy(),
    });

    const levelTimeMs = Date.now() - this.levelStartTime;
    const totalTime = this.totalTimeMs + levelTimeMs;

    if (api.isLoggedIn()) {
      api.updateStats(this.currentLevel + 1, this.score, this.bombsUsed, totalTime).catch(() => {});
    }

    this.time.delayedCall(500, () => {
      this.scene.restart({
        level: this.currentLevel + 1,
        score: this.score,
        lives: this.lives + 1, // +1 жизнь за прохождение уровня
        savedPowerUps: [...this.acquiredPowerUps],
        difficulty: this.difficulty,
        bombsUsed: this.bombsUsed,
        totalTimeMs: totalTime,
      });
    });
  }

  _triggerGameOver() {
    if (this.gameOverTriggered) return;
    this.gameOverTriggered = true;

    const levelTimeMs = Date.now() - this.levelStartTime;
    const totalTime = this.totalTimeMs + levelTimeMs;

    if (api.isLoggedIn()) {
      api.updateStats(this.currentLevel, this.score, this.bombsUsed, totalTime).catch(() => {});
      api.deleteSave().catch(() => {});
    }

    this.time.delayedCall(2000, () => {
      this.scene.start('GameOverScene', {
        score: this.score,
        level: this.currentLevel,
        difficulty: this.difficulty,
      });
    });
  }

  // ─── Pause Menu ─────────────────────────────────────

  _showPauseMenu() {
    this.isPaused = true;
    this.physics.pause();

    this.pauseOverlay = this.add.graphics();
    this.pauseOverlay.fillStyle(0x000000, 0.7);
    this.pauseOverlay.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);
    this.pauseOverlay.setDepth(200).setScrollFactor(0);

    const cx = GAME_WIDTH / 2;
    const cy = GAME_HEIGHT / 2;

    this.pauseTitle = this.add.text(cx, cy - 80, '⏸ ПАУЗА', {
      fontSize: '28px', fontFamily: 'monospace',
      color: '#ffffff', stroke: '#000', strokeThickness: 4,
    }).setOrigin(0.5).setDepth(201).setScrollFactor(0);

    this.pauseContinue = this._createPauseBtn(cx, cy - 20, 'ПРОДОЛЖИТЬ', '#44ff44', () => this._resumeGame());
    this.pauseSave = this._createPauseBtn(cx, cy + 30, 'СОХРАНИТЬ И ВЫЙТИ', '#ffaa00', () => this._saveAndExit());
    this.pauseExit = this._createPauseBtn(cx, cy + 80, 'ВЫЙТИ БЕЗ СОХРАНЕНИЯ', '#ff6666', () => this._exitNoSave());

    // Keyboard navigation in pause menu
    this.pauseItems = [this.pauseContinue, this.pauseSave, this.pauseExit];
    this.pauseActions = [
      () => this._resumeGame(),
      () => this._saveAndExit(),
      () => this._exitNoSave(),
    ];
    this.pauseSelected = 0;
    this._updatePauseSelection();

    this.pauseInfo = this.add.text(cx, cy + 130,
      `Уровень ${this.currentLevel + 1} | ★${this.score} | ♥${this.lives} | ${DIFFICULTY[this.difficulty].label}`, {
        fontSize: '12px', fontFamily: 'monospace', color: '#888',
      }).setOrigin(0.5).setDepth(201).setScrollFactor(0);
  }

  _createPauseBtn(x, y, text, color, callback) {
    const btn = this.add.text(x, y, text, {
      fontSize: '16px', fontFamily: 'monospace',
      color, stroke: '#000', strokeThickness: 2,
      padding: { x: 12, y: 6 }, backgroundColor: '#222244',
    }).setOrigin(0.5).setInteractive().setDepth(201).setScrollFactor(0);

    btn.on('pointerover', () => btn.setColor('#ffffff'));
    btn.on('pointerout', () => btn.setColor(color));
    btn.on('pointerdown', callback);
    return btn;
  }

  _updatePauseSelection() {
    const colors = ['#44ff44', '#ffaa00', '#ff6666'];
    this.pauseItems.forEach((btn, i) => {
      if (i === this.pauseSelected) {
        btn.setColor('#ffffff').setScale(1.05);
      } else {
        btn.setColor(colors[i]).setScale(1);
      }
    });
  }

  _resumeGame() {
    this.isPaused = false;
    this.physics.resume();
    [this.pauseOverlay, this.pauseTitle, this.pauseContinue,
     this.pauseSave, this.pauseExit, this.pauseInfo].forEach(obj => {
      if (obj) obj.destroy();
    });
  }

  async _saveAndExit() {
    const elapsed = Date.now() - this.levelStartTime;
    if (api.isLoggedIn()) {
      try {
        await api.saveGame({
          level: this.currentLevel,
          score: this.score,
          lives: this.lives,
          powerups: this.acquiredPowerUps,
          bombsUsed: this.bombsUsed,
          totalTimeMs: this.totalTimeMs + elapsed,
        });
        await api.updateStats(this.currentLevel, this.score, this.bombsUsed, this.totalTimeMs + elapsed);
      } catch (e) { console.error('Save failed:', e); }
    }
    this.scene.start('MenuScene');
  }

  _exitNoSave() {
    const elapsed = Date.now() - this.levelStartTime;
    if (api.isLoggedIn()) {
      api.updateStats(this.currentLevel, this.score, this.bombsUsed, this.totalTimeMs + elapsed).catch(() => {});
    }
    this.scene.start('MenuScene');
  }

  // ─── HUD ────────────────────────────────────────────

  _createHUD() {
    // HUD is fixed to camera (scrollFactor 0)
    const hudBg = this.add.graphics();
    hudBg.fillStyle(0x111122, 0.9);
    hudBg.fillRect(0, 0, GAME_WIDTH, HUD_HEIGHT);
    hudBg.setDepth(50).setScrollFactor(0);

    this.hudText = this.add.text(10, 6, '', {
      fontSize: '13px', fontFamily: 'monospace',
      color: '#00aaff', stroke: '#000', strokeThickness: 2,
    }).setDepth(51).setScrollFactor(0);

    this.hudLevelText = this.add.text(GAME_WIDTH - 10, 6, '', {
      fontSize: '13px', fontFamily: 'monospace',
      color: '#aaaaaa', stroke: '#000', strokeThickness: 2,
    }).setOrigin(1, 0).setDepth(51).setScrollFactor(0);

    this.hudEnemyText = this.add.text(GAME_WIDTH - 10, 26, '', {
      fontSize: '11px', fontFamily: 'monospace',
      color: '#ff6666', stroke: '#000', strokeThickness: 2,
    }).setOrigin(1, 0).setDepth(51).setScrollFactor(0);

    this.hudPowerUps = this.add.text(10, 26, '', {
      fontSize: '11px', fontFamily: 'monospace',
      color: '#ffcc00', stroke: '#000', strokeThickness: 2,
    }).setDepth(51).setScrollFactor(0);

    this.hudDiff = this.add.text(GAME_WIDTH / 2, 6, '', {
      fontSize: '11px', fontFamily: 'monospace',
      color: DIFFICULTY[this.difficulty]?.color || '#aaa',
      stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5, 0).setDepth(51).setScrollFactor(0);

    this.hudTimer = this.add.text(GAME_WIDTH / 2, 24, '', {
      fontSize: '10px', fontFamily: 'monospace',
      color: '#888', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5, 0).setDepth(51).setScrollFactor(0);
  }

  _updateHUD() {
    const p = this.player;
    const icon = p.alive ? '●' : '✗';
    this.hudText.setText(`${icon} ♥${this.lives} ★${this.score} 💣${p.bombCount} 🔥${p.fireRange} ⚡${p.moveSpeed}`);
    this.hudLevelText.setText(`Lv.${this.currentLevel + 1}`);

    const alive = this.enemies.getChildren().filter(e => e.active && e.alive).length;
    this.hudEnemyText.setText(`Враги: ${alive}`);

    const puIcons = [];
    if (p.canKickBombs) puIcons.push('🦶');
    if (p.canDetonate) puIcons.push('💥');
    if (p.hasShield) puIcons.push('🛡');
    if (p.canPassWalls) puIcons.push('👻');
    this.hudPowerUps.setText(puIcons.join(''));

    this.hudDiff.setText(DIFFICULTY[this.difficulty]?.label || '');

    // Timer
    const elapsed = Date.now() - this.levelStartTime;
    const totalSec = Math.floor(elapsed / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    this.hudTimer.setText(`⏱ ${min}:${String(sec).padStart(2, '0')}`);
  }
}
