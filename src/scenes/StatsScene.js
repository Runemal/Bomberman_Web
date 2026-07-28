import Phaser from 'phaser';
import { BOARD_WIDTH, BOARD_HEIGHT, HUD_HEIGHT, GAME_WIDTH, GAME_HEIGHT } from '../config.js';
import api from '../api.js';

export default class StatsScene extends Phaser.Scene {
  constructor() {
    super('StatsScene');
  }

  async create() {
    const cx = GAME_WIDTH / 2;

    // Background
    const bg = this.add.graphics();
    bg.fillStyle(0x1a1a2e);
    bg.fillRect(0, 0, GAME_WIDTH, GAME_HEIGHT);

    this.add.text(cx, 25, '📊 СТАТИСТИКА', {
      fontSize: '22px', fontFamily: 'monospace',
      color: '#ffcc00', stroke: '#000', strokeThickness: 4,
    }).setOrigin(0.5);

    // Current player stats
    let myStats = null;
    let savedState = null;
    let savedProgress = null;
    let statsError = null;
    let serverNeedsRestart = false;
    if (api.isLoggedIn()) {
      const [statsResult, saveResult] = await Promise.allSettled([
        api.getStats(),
        api.loadGame(),
      ]);
      if (statsResult.status === 'fulfilled') myStats = statsResult.value;
      else statsError = statsResult.reason;
      if (saveResult.status === 'fulfilled') savedState = saveResult.value;

      savedProgress = myStats?.saved_progress || (savedState ? {
        level: savedState.level,
        score: savedState.score,
        lives: savedState.lives,
        total_time_ms: savedState.totalTimeMs,
      } : null);
    }

    if (myStats) {
      serverNeedsRestart = !Object.prototype.hasOwnProperty.call(myStats, 'saved_progress');
      const y = 55;
      this.add.text(cx, y, `── ${myStats.nick} ──`, {
        fontSize: '14px', fontFamily: 'monospace', color: '#44cc44',
      }).setOrigin(0.5);

      this.add.text(cx, y + 20, 'Проверенные результаты', {
        fontSize: '10px', fontFamily: 'monospace', color: '#777799',
      }).setOrigin(0.5);

      const totalMin = Math.floor((myStats.total_time_ms || 0) / 60000);
      const fastestSec = myStats.fastest_level_ms
        ? (myStats.fastest_level_ms / 1000).toFixed(1) + 'с'
        : '-';
      const fastestLvl = myStats.fastest_level_ms
        ? `(ур.${myStats.fastest_level_num + 1})`
        : '';

      const lines = [
        `Завершено игр: ${myStats.games_played}`,
        `Макс. уровень: ${myStats.games_played ? myStats.max_level + 1 : '-'}`,
        `Макс. очков: ${myStats.max_score}`,
        `Всего очков: ${myStats.total_score}`,
        `Бомб использовано: ${myStats.total_bombs || 0}`,
        `Время в игре: ${totalMin} мин`,
        `Быстрый уровень: ${fastestSec} ${fastestLvl}`,
      ];
      lines.forEach((line, i) => {
        this.add.text(cx, y + 38 + i * 15, line, {
          fontSize: '12px', fontFamily: 'monospace', color: '#ccc',
        }).setOrigin(0.5);
      });

      if (savedProgress) {
        const saved = savedProgress;
        const savedSeconds = Math.floor((saved.total_time_ms || 0) / 1000);
        const savedTime = `${Math.floor(savedSeconds / 60)}:` +
          String(savedSeconds % 60).padStart(2, '0');
        this.add.text(cx, y + 158,
          `💾 Сохранено: ур.${saved.level + 1}, ★${saved.score}, ♥${saved.lives}\n` +
          `  Время ${savedTime} • личный прогресс`, {
            fontSize: '11px', fontFamily: 'monospace',
            color: '#ffaa44', align: 'center',
          }).setOrigin(0.5);
      } else if (myStats.active_run) {
        const active = myStats.active_run;
        const activeLevel = active.checkpoint_level
          ? `ур.${active.checkpoint_level + 1}`
          : 'первый уровень';
        const activeScore = active.checkpoint_score || 0;
        this.add.text(cx, y + 158,
          `▶ Активный забег: ${activeLevel}, ★${activeScore}\n` +
          '  В рейтинг попадёт после завершения игры', {
            fontSize: '11px', fontFamily: 'monospace',
            color: '#44aaff', align: 'center',
          }).setOrigin(0.5);
      } else if (serverNeedsRestart) {
        this.add.text(cx, y + 158,
          '⚠ Backend запущен со старым кодом\n' +
          '  Остановите его и снова выполните npm start', {
            fontSize: '11px', fontFamily: 'monospace',
            color: '#ff8844', align: 'center',
          }).setOrigin(0.5);
      }
    } else if (savedProgress) {
      const savedSeconds = Math.floor((savedProgress.total_time_ms || 0) / 1000);
      const savedTime = `${Math.floor(savedSeconds / 60)}:` +
        String(savedSeconds % 60).padStart(2, '0');
      this.add.text(cx, 55, `── ${api.nick || 'Игрок'} ──`, {
        fontSize: '14px', fontFamily: 'monospace', color: '#44cc44',
      }).setOrigin(0.5);
      this.add.text(cx, 85,
        `💾 Сохранено: ур.${savedProgress.level + 1}, ★${savedProgress.score}, ` +
        `♥${savedProgress.lives}\nВремя ${savedTime}`, {
          fontSize: '12px', fontFamily: 'monospace',
          color: '#ffaa44', align: 'center',
        }).setOrigin(0.5);
    } else if (statsError) {
      this.add.text(cx, 65,
        `Не удалось загрузить личную статистику: ${statsError.message}`, {
          fontSize: '11px', fontFamily: 'monospace',
          color: '#ff6666', align: 'center', wordWrap: { width: GAME_WIDTH - 60 },
        }).setOrigin(0.5);
    }

    // Leaderboard
    const hasCurrentProgress = savedProgress || myStats?.active_run || serverNeedsRestart;
    const boardY = myStats
      ? (hasCurrentProgress ? 270 : 225)
      : (savedProgress ? 155 : (statsError ? 120 : 70));
    this.add.text(cx, boardY, '── Топ-5 игроков ──', {
      fontSize: '13px', fontFamily: 'monospace', color: '#888',
    }).setOrigin(0.5);

    // Table header
    const headerY = boardY + 20;
    const cols = [cx - 160, cx - 90, cx - 30, cx + 30, cx + 80, cx + 130];
    const headers = ['Ник', 'Уров.', 'Макс★', 'Всего★', 'Игр', 'Бомб'];
    headers.forEach((h, i) => {
      this.add.text(cols[i], headerY, h, {
        fontSize: '10px', fontFamily: 'monospace', color: '#666',
      }).setOrigin(0.5);
    });

    // Separator
    const sepG = this.add.graphics();
    sepG.lineStyle(1, 0x444466);
    sepG.lineBetween(cx - 180, headerY + 14, cx + 180, headerY + 14);

    try {
      const board = await api.getLeaderboard();
      let foundMe = false;
      const topEntries = board.slice(0, 5);

      topEntries.forEach((entry, i) => {
        const ry = headerY + 22 + i * 18;
        const isMe = myStats && entry.nick === myStats.nick;
        if (isMe) foundMe = true;
        const color = isMe ? '#ffcc00' : '#aaa';

        this.add.text(cols[0], ry, `${i + 1}. ${entry.nick}`, {
          fontSize: '11px', fontFamily: 'monospace', color,
        }).setOrigin(0.5);
        this.add.text(cols[1], ry, `${entry.max_level + 1}`, {
          fontSize: '11px', fontFamily: 'monospace', color,
        }).setOrigin(0.5);
        this.add.text(cols[2], ry, `${entry.max_score}`, {
          fontSize: '11px', fontFamily: 'monospace', color,
        }).setOrigin(0.5);
        this.add.text(cols[3], ry, `${entry.total_score}`, {
          fontSize: '11px', fontFamily: 'monospace', color,
        }).setOrigin(0.5);
        this.add.text(cols[4], ry, `${entry.games_played}`, {
          fontSize: '11px', fontFamily: 'monospace', color,
        }).setOrigin(0.5);
        this.add.text(cols[5], ry, `${entry.total_bombs || 0}`, {
          fontSize: '11px', fontFamily: 'monospace', color,
        }).setOrigin(0.5);
      });

      if (topEntries.length === 0) {
        this.add.text(cx, headerY + 30,
          'Топ пока пуст — завершите первый забег', {
            fontSize: '11px', fontFamily: 'monospace', color: '#777',
          }).setOrigin(0.5);
      }

      // If current player not in top 5, show them below
      if (myStats && !foundMe) {
        const myRow = headerY + 22 + Math.max(topEntries.length, 1) * 18 + 10;
        const sepG2 = this.add.graphics();
        sepG2.lineStyle(1, 0x444466);
        sepG2.lineBetween(cx - 180, myRow - 5, cx + 180, myRow - 5);

        this.add.text(cols[0], myRow, `→ ${myStats.nick}`, {
          fontSize: '11px', fontFamily: 'monospace', color: '#ffcc00',
        }).setOrigin(0.5);
        this.add.text(cols[1], myRow,
          `${myStats.games_played ? myStats.max_level + 1 : '-'}`, {
          fontSize: '11px', fontFamily: 'monospace', color: '#ffcc00',
        }).setOrigin(0.5);
        this.add.text(cols[2], myRow, `${myStats.max_score}`, {
          fontSize: '11px', fontFamily: 'monospace', color: '#ffcc00',
        }).setOrigin(0.5);
        this.add.text(cols[3], myRow, `${myStats.total_score}`, {
          fontSize: '11px', fontFamily: 'monospace', color: '#ffcc00',
        }).setOrigin(0.5);
        this.add.text(cols[4], myRow, `${myStats.games_played}`, {
          fontSize: '11px', fontFamily: 'monospace', color: '#ffcc00',
        }).setOrigin(0.5);
        this.add.text(cols[5], myRow, `${myStats.total_bombs || 0}`, {
          fontSize: '11px', fontFamily: 'monospace', color: '#ffcc00',
        }).setOrigin(0.5);
      }
    } catch (e) {
      this.add.text(cx, headerY + 30, 'Не удалось загрузить', {
        fontSize: '11px', fontFamily: 'monospace', color: '#666',
      }).setOrigin(0.5);
    }

    // Back
    const back = this.add.text(cx, GAME_HEIGHT - 25, '[ НАЗАД ]', {
      fontSize: '14px', fontFamily: 'monospace',
      color: '#aaaaff', stroke: '#000', strokeThickness: 2,
    }).setOrigin(0.5).setInteractive();
    back.on('pointerover', () => back.setColor('#ffffff'));
    back.on('pointerout', () => back.setColor('#aaaaff'));
    back.on('pointerdown', () => this.scene.start('MenuScene'));

    this.input.keyboard.on('keydown-ESC', () => this.scene.start('MenuScene'));
  }
}
