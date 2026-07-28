import Phaser from 'phaser';
import {
  TILE_SIZE, GRID_COLS, GRID_ROWS, CELL, BOARD_WIDTH, BOARD_HEIGHT,
  HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT, getLevelConfig, POWERUP_TYPES,
  POWERUP_DROP_CHANCE, DIFFICULTY,
} from '../config.js';
import MapGenerator from '../map/MapGenerator.js';
import MapValidator from '../map/MapValidator.js';
import Player from '../entities/Player.js';
import Bomb from '../entities/Bomb.js';
import Explosion from '../entities/Explosion.js';
import Enemy from '../entities/Enemy.js';
import PowerUp from '../entities/PowerUp.js';
import BombManager from '../game/BombManager.js';
import CellRegistry from '../game/CellRegistry.js';
import PauseController from '../game/PauseController.js';
import SceneEventBindings from '../game/SceneEventBindings.js';
import { createRandom, createRunSeed, deriveSeed, randomInt } from '../game/SeededRandom.js';
import { entityIntersectsCells } from '../game/GridGeometry.js';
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
    this.isExiting = false;
    this.gameOverTriggered = false;
    this.doorSpawned = false;
    this.door = null;
    this.spawnedPowerUpCount = 0;
    this.bombsUsed = data.bombsUsed || 0;
    this.levelElapsedMs = 0;
    this.totalTimeMs = data.totalTimeMs || 0; // Accumulated time from previous levels
    this.runSeed = data.runSeed || createRunSeed();
    this.runId = data.runId || null;
  }

  create() {
    const diffCfg = DIFFICULTY[this.difficulty] || DIFFICULTY.MEDIUM;
    this.diffCfg = diffCfg;
    this.pauseController = new PauseController(this);
    // Clock pause state survives a Scene shutdown/restart in Phaser.
    this.pauseController.reset();

    // Groups
    this.mapObjects = new CellRegistry();
    this.bombs = this.add.group();
    this.explosions = this.add.group();
    this.enemies = this.add.group();
    this.powerups = this.add.group();
    this.wallTiles = this.physics.add.staticGroup();
    this.blockTiles = this.physics.add.staticGroup();
    this.bombManager = new BombManager({
      registry: this.mapObjects,
      group: this.bombs,
      createBomb: data => new Bomb(
        this,
        data.row,
        data.col,
        data.range,
        data.owner,
        data.manual,
      ),
    });

    // Generate map
    const levelCfg = getLevelConfig(this.currentLevel);
    this.mapRandom = createRandom(deriveSeed(this.runSeed, this.currentLevel, 'map'));
    this.spawnRandom = createRandom(deriveSeed(this.runSeed, this.currentLevel, 'spawns'));
    this.doorRandom = createRandom(deriveSeed(this.runSeed, this.currentLevel, 'door'));
    this.grid = MapGenerator.generate(levelCfg.blockDensity, 1, this.mapRandom);
    const mapValidation = MapValidator.validateGeneratedMap(
      this.grid,
      MapGenerator.getSpawns(1),
    );
    if (!mapValidation.valid) {
      throw new Error(`Некорректная карта: ${mapValidation.errors.join(', ')}`);
    }
    this.hiddenDoorCell = this._chooseHiddenDoorCell();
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
    const enemySpawns = MapGenerator.getEnemySpawns(
      this.grid,
      totalEnemies,
      1,
      this.spawnRandom,
    );
    const entityValidation = MapValidator.validateEntities(
      this.grid,
      spawns[0],
      enemySpawns,
      this.hiddenDoorCell,
    );
    if (!entityValidation.valid) {
      throw new Error(`Недостижимые объекты уровня: ${entityValidation.errors.join(', ')}`);
    }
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
    this._bindSceneEvents();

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
      if (this.gameOverTriggered || this.isExiting) return;
      if (this.pauseController.menuOpen) this._resumeGame();
      else this._showPauseMenu();
    });

    // Pause menu keyboard nav
    this.input.keyboard.on('keydown-UP', () => {
      if (!this.pauseController.menuOpen || this.isExiting) return;
      this.pauseSelected = Math.max(0, this.pauseSelected - 1);
      this._updatePauseSelection();
    });
    this.input.keyboard.on('keydown-DOWN', () => {
      if (!this.pauseController.menuOpen || this.isExiting) return;
      this.pauseSelected = Math.min(this.pauseItems.length - 1, this.pauseSelected + 1);
      this._updatePauseSelection();
    });
    this.input.keyboard.on('keydown-ENTER', () => {
      if (!this.pauseController.menuOpen || this.isExiting) return;
      this.pauseActions[this.pauseSelected]();
    });
    this.input.keyboard.on('keydown-SPACE', () => {
      if (!this.pauseController.menuOpen || this.isExiting) return;
      this.pauseActions[this.pauseSelected]();
    });
  }

  update(time, delta) {
    if (this.isPaused) return;

    this.levelElapsedMs += delta || 0;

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

  _bindSceneEvents() {
    this._sceneEventBindings = new SceneEventBindings(this.events, this);
    this._sceneEventBindings.bind([
      { event: 'place-bomb', handler: this._onPlaceBomb },
      { event: 'bomb-exploded', handler: this._onBombExploded },
      { event: 'enemy-killed', handler: this._onEnemyKilled },
      { event: 'player-died', handler: this._onPlayerDied },
    ], Phaser.Scenes.Events.SHUTDOWN);
  }

  _unbindSceneEvents() {
    this._sceneEventBindings?.unbind();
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
          w.gridRow = row; w.gridCol = col;
          this.mapObjects.register('wall', row, col, w);
        } else if (cell === CELL.BLOCK) {
          const b = this.blockTiles.create(x, y, 'block');
          b.setDepth(1); b.gridRow = row; b.gridCol = col;
          b.body.setSize(TILE_SIZE, TILE_SIZE); b.refreshBody();
          this.mapObjects.register('block', row, col, b);
        }
      }
    }
  }

  _chooseHiddenDoorCell() {
    const candidates = [];
    for (let row = 1; row < this.grid.length - 1; row++) {
      for (let col = 1; col < this.grid[row].length - 1; col++) {
        if (this.grid[row][col] === CELL.BLOCK) candidates.push({ row, col });
      }
    }

    // The normal generator always produces many blocks, but keep custom or
    // unusually sparse maps completable too.
    if (candidates.length === 0) {
      for (let row = this.grid.length - 2; row > 1; row--) {
        for (let col = this.grid[row].length - 2; col > 1; col--) {
          if (this.grid[row][col] === CELL.FLOOR) {
            this.grid[row][col] = CELL.BLOCK;
            return { row, col };
          }
        }
      }
      return null;
    }

    return candidates[randomInt(this.doorRandom, 0, candidates.length - 1)];
  }

  // ─── Collisions ─────────────────────────────────────

  _setupCollisions() {
    this.physics.add.collider(this.player, this.wallTiles);
    this.playerBlockCollider = this.physics.add.collider(this.player, this.blockTiles);
    this.physics.add.collider(this.enemies, this.wallTiles);
    this.physics.add.collider(this.enemies, this.blockTiles, null, (enemy) => !enemy.canPassWalls, this);

    this.physics.add.collider(this.player, this.bombs, null, (player, bomb) => {
      if (player.insideBomb === bomb) return false;
      if (player.canPassBombs) return false;
      return true;
    }, this);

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
      this.mapObjects.unregister('powerup', pu.gridRow, pu.gridCol, pu);
      player.addPowerUp(pu.powerType);
      this._showPowerUpText(player, pu.powerType);
      pu.destroy();
    });

    // Fire remains dangerous for the full visual lifetime, not only on the
    // exact frame in which the bomb is resolved.
    this.physics.add.overlap(this.player, this.explosions, player => player.die());
    this.physics.add.overlap(this.enemies, this.explosions, enemy => enemy.die());
  }

  // ─── Bomb Logic ─────────────────────────────────────

  _onPlaceBomb({ row, col, range, owner, manual }) {
    const result = this.bombManager.place({ row, col, range, owner, manual });
    if (result.created) this.bombsUsed++;
    return result.bomb;
  }

  _onBombExploded(payload) {
    // Phase 1: Collect ALL explosion data (no grid mutation, no chain triggers)
    const result = this.bombManager.resolve(payload, this.grid);
    if (!result) return;
    const { allCells, blocksToDestroy } = result;

    // Phase 2: Destroy blocks
    for (const { row: br, col: bc } of blocksToDestroy) {
      this._destroyBlock(br, bc);
    }

    // Phase 3: Create visual explosions
    for (const key of allCells) {
      const [r, c] = key.split(',').map(Number);
      this._createExplosion(r, c, 'center');
    }

    // Phase 4: Check hits (chained bombs were cleaned up by BombManager)
    this._checkExplosionHits(allCells);
  }

  _createExplosion(row, col, type) {
    const exp = new Explosion(this, row, col, type);
    this.explosions.add(exp);
  }

  _destroyBlock(row, col) {
    this.grid[row][col] = CELL.FLOOR;
    const block = this.mapObjects.get('block', row, col);
    if (block) {
      this.mapObjects.unregister('block', row, col, block);
      this.tweens.add({
        targets: block, scaleX: 0, scaleY: 0, alpha: 0, duration: 200,
        onComplete: () => block.destroy(),
      });
    }

    // The exit is assigned to a block when the map is created, so every level
    // remains completable even if the player destroys every block.
    if (!this.doorSpawned && this.hiddenDoorCell &&
        row === this.hiddenDoorCell.row && col === this.hiddenDoorCell.col) {
      this._spawnDoor(row, col);
      this.doorSpawned = true;
      return; // Don't spawn power-up with door
    }

    // Power-up with difficulty limit
    const maxPU = this.diffCfg.maxPowerUps;
    if (this.spawnedPowerUpCount < maxPU && Math.random() < POWERUP_DROP_CHANCE) {
      const type = POWERUP_TYPES[Phaser.Math.Between(0, POWERUP_TYPES.length - 1)];
      const powerUp = new PowerUp(this, row, col, type);
      const registration = this.mapObjects.register('powerup', row, col, powerUp);
      if (registration.created) this.powerups.add(powerUp);
      else powerUp.destroy();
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
    this.mapObjects.register('door', row, col, this.door);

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
    if (this.player.alive && entityIntersectsCells(this.player, cells)) {
      this.player.die();
    }

    this.enemies.getChildren().forEach(e => {
      if (!e.active || !e.alive) return;
      if (entityIntersectsCells(e, cells)) e.die();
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
    if (this.gameOverTriggered) return;
    this.score += 100;
  }

  _onPlayerDied() {
    if (this.gameOverTriggered) return;
    this.lives--;

    // Remove all bombs placed by the dead player to prevent bomb count exploit
    this.bombManager.destroyOwnerBombs(this.player);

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
    this.pauseController.beginTransition();

    // +1 life notification
    const lifeText = this.add.text(this.player.x, this.player.y - 40, '♥ +1 жизнь!', {
      fontSize: '16px', fontFamily: 'monospace',
      color: '#ff44aa', stroke: '#000', strokeThickness: 3,
    }).setOrigin(0.5).setDepth(100);
    this.tweens.add({
      targets: lifeText, y: lifeText.y - 40, alpha: 0, duration: 1500,
      onComplete: () => lifeText.destroy(),
    });

    const levelTimeMs = Math.round(this.levelElapsedMs);
    const totalTime = this.totalTimeMs + levelTimeMs;

    if (api.isLoggedIn() && this.runId) {
      api.checkpointRun(this.runId, {
        completedLevel: this.currentLevel,
        reachedLevel: this.currentLevel + 1,
        score: this.score,
        bombs: this.bombsUsed,
        timeMs: totalTime,
      }).catch(error => console.error('Run checkpoint failed:', error));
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
        runSeed: this.runSeed,
        runId: this.runId,
      });
    });
  }

  _triggerGameOver() {
    if (this.gameOverTriggered) return;
    this.gameOverTriggered = true;
    this.pauseController.beginTransition();

    const levelTimeMs = Math.round(this.levelElapsedMs);
    const totalTime = this.totalTimeMs + levelTimeMs;

    let finishPromise = Promise.resolve();
    if (api.isLoggedIn() && this.runId) {
      finishPromise = api.finishRun(this.runId, {
        level: this.currentLevel,
        score: this.score,
        bombs: this.bombsUsed,
        timeMs: totalTime,
      }).catch(error => console.error('Run verification failed:', error));
    }
    if (api.isLoggedIn()) api.deleteSave().catch(() => {});

    this.time.delayedCall(2000, async () => {
      await finishPromise;
      if (!this.scene.isActive()) return;
      this.scene.start('GameOverScene', {
        score: this.score,
        level: this.currentLevel,
        difficulty: this.difficulty,
      });
    });
  }

  // ─── Pause Menu ─────────────────────────────────────

  _showPauseMenu() {
    if (!this.pauseController.openMenu()) return;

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
    if (this.isExiting || !this.pauseController.closeMenu()) return;
    [this.pauseOverlay, this.pauseTitle, this.pauseContinue,
     this.pauseSave, this.pauseExit, this.pauseInfo].forEach(obj => {
      if (obj) obj.destroy();
    });
  }

  async _saveAndExit() {
    if (this.isExiting) return;
    this.isExiting = true;
    const elapsed = Math.round(this.levelElapsedMs);
    if (api.isLoggedIn()) {
      try {
        await api.saveGame({
          level: this.currentLevel,
          score: this.score,
          lives: this.lives,
          powerups: this.acquiredPowerUps,
          bombsUsed: this.bombsUsed,
          totalTimeMs: this.totalTimeMs + elapsed,
          runSeed: this.runSeed,
          runId: this.runId,
          difficulty: this.difficulty,
        });
      } catch (e) { console.error('Save failed:', e); }
    }
    this.pauseController.prepareSceneExit();
    this.scene.start('MenuScene');
  }

  _exitNoSave() {
    if (this.isExiting) return;
    this.isExiting = true;
    this.pauseController.prepareSceneExit();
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
    const totalSec = Math.floor(this.levelElapsedMs / 1000);
    const min = Math.floor(totalSec / 60);
    const sec = totalSec % 60;
    this.hudTimer.setText(`⏱ ${min}:${String(sec).padStart(2, '0')}`);
  }
}
