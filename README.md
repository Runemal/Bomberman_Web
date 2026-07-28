## Описание

Bomberman Web — веб-версия классического Бомбермена. Одиночная игра (vs AI) с системой регистрации, статистикой, сохранением прогресса, выбором героя и уровнями сложности.

## Запуск

```bash
npm run dev          # Frontend (Vite, http://localhost:3000)
npm run server       # Backend API (Express + SQLite, http://localhost:3001)
npm run build        # Production build → dist/
npm test             # Регрессионные тесты механики взрывов
npm run serve:frontend # Production frontend + /api proxy

# Docker
docker-compose up -d # Build and run both services
```

## Архитектура

### Технический стек
- **Frontend**: Phaser 3 + Vite + Vanilla JS (ES Modules)
- **Backend**: Node.js + Express + better-sqlite3
- **DB**: SQLite (bomberman.db) — параметризованные запросы (защита от SQL-инъекций)
- **API Security**: rate limiting (register: 5/min, login: 10/min, stats: 30/min), input sanitization, `express.json({ limit: '10kb' })`
- **Docker**: Multi-stage build; наружу опубликован только frontend `3000`, API закрыт внутренним proxy

### Фло сцены
```
BootScene → LoginScene → MenuScene → GameScene → GameOverScene
                          ↕ StatsScene (full stats table: top-5 + current player) / AboutScene
```

### Карта и Камера
- Map: 19×15 tiles × 48px = 912×720
- Viewport: 768×624 (scrollable)
- Camera follows player, HUD fixed (setScrollFactor(0))
- Enemies continue moving off-screen

### Надёжность игровой механики

- Строго одна активная бомба на клетку, включая рестарты уровней
- Цепные взрывы рассчитываются по неизменяемому снимку карты и не проходят через стены/блоки
- Пауза останавливает физику и таймеры бомб
- Выход гарантированно спрятан под одним из разрушаемых блоков
- Прогресс уровня и итог игры учитываются раздельно, без повторного начисления статистики
- Seed прохождения восстанавливает карту, врагов и скрытый выход
- Умные враги используют поиск пути, трусливые — поиск безопасной клетки
- Сохранения v3 мигрируют старые записи и сохраняют seed, runId и сложность
- Серверные сессии хранятся в SQLite как SHA-256 с TTL
- Сохранения не влияют на рейтинг; leaderboard строится только по одноразовым проверенным runId
- Пройденные карты активного забега видны как checkpoint, но не влияют на рейтинг до Game Over
- «Сохранить и выйти» показывает текущий уровень, очки, жизни и время в личной статистике
- После входа главный экран сразу показывает карточку сохранённого прогресса и проверенных рекордов
- Герои имеют два кадра ходьбы, а противники — отдельные силуэты и анимацию движения
- Сервер отклоняет невозможные уровень, очки, время и частоту установки бомб
- Docker публикует только порт 3000; API 3001 закрыт внешне


## Структура проекта

```
├── server.js          # Express API сервер
├── db.js              # SQLite инициализация и запросы
├── index.html         # Точка входа HTML
├── vite.config.js     # Конфигурация Vite (proxy, build)
├── package.json       # Зависимости и скрипты
├── Dockerfile         # Docker образ
├── docker-compose.yml # Docker Compose
└── src/
    ├── main.js        # Phaser конфиг и запуск игры
    ├── config.js      # Константы, типы врагов, уровни, сложность
    ├── api.js         # API клиент (fetch обёртка)
    ├── map/
    │   └── MapGenerator.js  # Генерация карты
    ├── entities/
    │   ├── Player.js   # Игрок
    │   ├── Enemy.js    # Враги (6 типов)
    │   ├── Bomb.js     # Бомба
    │   ├── Explosion.js# Взрыв
    │   └── PowerUp.js  # Приз
    └── scenes/
        ├── BootScene.js     # Генерация спрайтов
        ├── LoginScene.js    # Авторизация
        ├── MenuScene.js     # Главное меню
        ├── StatsScene.js    # Статистика
        ├── AboutScene.js    # Об игре
        ├── GameScene.js     # Игровая логика
        └── GameOverScene.js # Экран проигрыша
```

---

## server.js — Express API

### Эндпоинты

| Метод | Путь | Описание | Auth |
|-------|------|----------|------|
| POST | `/api/register` | Регистрация (nick, password) | Нет |
| POST | `/api/login` | Авторизация | Нет |
| GET | `/api/state` | Загрузить сохранение | Да |
| POST | `/api/state` | Сохранить игру | Да |
| DELETE | `/api/state` | Удалить сохранение | Да |
| GET | `/api/stats` | Статистика игрока | Да |
| POST | `/api/runs` | Начать проверяемый забег | Да |
| POST | `/api/runs/:runId/checkpoint` | Записать прогресс после уровня | Да |
| POST | `/api/runs/:runId/finish` | Завершить проверяемый забег | Да |
| GET | `/api/leaderboard` | Топ-10 игроков | Нет |

### Middleware

- `rateLimit(key, max, windowMs)` — ограничение запросов по IP
  - register: 5/мин
  - login: 10/мин
  - stats: 30/мин
- `authMiddleware` — проверка X-Token заголовка
- `sanitizeNick(nick)` — очистка ника от спецсимволов
- `sanitizeNumber(val, min, max, fallback)` — валидация чисел

### Безопасность

- Параметризованные запросы (защита от SQL-инъекций)
- Rate limiting по IP
- Body size limit 10kb
- bcrypt хеширование паролей

---

## db.js — SQLite слой

### Таблица `players`

| Поле | Тип | Описание |
|------|-----|----------|
| id | INTEGER PK | ID игрока |
| nick | TEXT UNIQUE | Никнейм |
| password_hash | TEXT | Хеш пароля (bcrypt) |
| games_played | INTEGER | Сыграно игр |
| max_level | INTEGER | Макс. пройденный уровень |
| max_score | INTEGER | Макс. очков за игру |
| total_score | INTEGER | Сумма всех очков |
| total_bombs | INTEGER | Всего бомб использовано |
| total_time_ms | INTEGER | Общее время игры (мс) |
| fastest_level_ms | INTEGER | Самый быстрый уровень (мс) |
| fastest_level_num | INTEGER | Номер быстрого уровня |
| created_at | TEXT | Дата регистрации |

### Таблица `game_state`

| Поле | Тип | Описание |
|------|-----|----------|
| player_id | INTEGER PK/FK | ID игрока |
| level | INTEGER | Текущий уровень |
| score | INTEGER | Очки |
| lives | INTEGER | Жизни |
| powerups | TEXT (JSON) | Массив призов |
| saved_at | TEXT | Время сохранения |

### Функции

- `createPlayer(nick, hash)` — создать игрока
- `getPlayerByNick(nick)` — найти по нику
- `getPlayerById(id)` — найти по ID
- `recordRunCheckpoint(...)` — обновить прогресс активного забега
- `getActiveRunProgress(playerId)` — получить текущий checkpoint
- `getStats(playerId)` — статистика только из verified runs
- `saveGameState(playerId, state)` — сохранить игру
- `loadGameState(playerId)` — загрузить сохранение
- `getSavedProgress(playerId)` — показать владельцу сохранённый прогресс
- `deleteGameState(playerId)` — удалить сохранение
- `getLeaderboard(limit)` — таблица лидеров

---

## src/config.js — Константы

### Размеры

- `TILE_SIZE` = 48px
- `GRID_COLS` = 19, `GRID_ROWS` = 15
- `BOARD_WIDTH` = 912, `BOARD_HEIGHT` = 720
- `GAME_WIDTH` = 768, `GAME_HEIGHT` = 624 (viewport)
- `HUD_HEIGHT` = 48

### Типы врагов (`ENEMY_TYPES`)

| Ключ | Скорость | canPassWalls | runsFromBombs | chasesPlayer |
|------|----------|-------------|---------------|-------------|
| NORMAL | 60 | ✗ | ✗ | ✗ |
| FAST | 120 | ✗ | ✗ | ✗ |
| SMART | 80 | ✗ | ✗ | ✓ |
| COWARD | 90 | ✗ | ✓ | ✗ |
| GHOST | 70 | ✓ | ✗ | ✗ |
| HUNTER | 110 | ✗ | ✗ | ✓ |

### Сложность (`DIFFICULTY`)

| Режим | maxPowerUps | enemySpeedMul |
|-------|------------|---------------|
| EASY | 3 | 0.8 |
| MEDIUM | 2 | 1.0 |
| HARD | 1 | 1.3 |

### Уровни (`getLevelConfig(index)`)

- Первые 8 уровней — предопределённые
- Дальше — динамическая генерация:
  - +1 враг каждые 2 уровня
  - Типы ротируются из пула
  - Плотность блоков растёт (до 0.75)

---

## src/api.js — API клиент

Класс `ApiClient` с методами:

- `register(nick, password)` / `login(nick, password)` — авторизация, сохраняет token в localStorage
- `logout()` — очищает token
- `isLoggedIn()` — проверка авторизации
- `saveGame(state)` / `loadGame()` / `deleteSave()` — управление сохранением
- `getStats()` — проверенная статистика, checkpoint и сохранённый прогресс
- `startRun(difficulty)` / `checkpointRun(...)` / `finishRun(...)` — рейтинговые забеги
- `getLeaderboard()` — таблица лидеров

---

## src/map/MapGenerator.js

### `MapGenerator.generate(blockDensity, playerCount)`

Генерирует 2D-массив клеток:

- Граница → WALL
- Чётные row+col → WALL (опоры)
- Остальные → BLOCK (с вероятностью blockDensity) или FLOOR
- Угловые зоны игроков очищаются

### `MapGenerator.getSpawns(count)`

Возвращает позиции спавна игроков (углы карты).

### `MapGenerator.getEnemySpawns(grid, count, playerCount)`

Случайные позиции для врагов (исключая зоны игроков).

---

## src/entities/Player.js

### Свойства

- `bombCount`, `fireRange`, `moveSpeed` — характеристики
- `alive`, `isDying`, `invincible` — состояния
- `canKickBombs`, `canDetonate`, `hasShield`, `canPassWalls`, `canPassBombs` — флаги призов
- `powerUpHistory[]` — история призов для отката
- `insideBomb` — бомба, на которой стоит игрок
- `_bombCooldown` — таймер между установками бомб

### Методы

| Метод | Описание |
|-------|----------|
| `update(delta)` | Обновление каждый кадр: движение, бомба, детонация |
| `_placeBomb()` | Установить бомбу (проверки: cooldown, лимит, занятость клетки) |
| `_detonateOldestBomb()` | Ручной подрыв старейшей бомбы |
| `isStandingOnOwnBomb()` | Проверка: стоит ли на своей бомбе |
| `addPowerUp(type)` | Подобрать приз (добавляет в history) |
| `_applySinglePowerUp(type)` | Применить один приз |
| `applyPowerUps(list)` | Применить массив призов (загрузка) |
| `removeLastPowerUp()` | Откатить последний приз (при смерти) |
| `_activateShield()` | Активировать щит (8 сек) |
| `die()` | Смерть (с защитой isDying) |
| `respawn(row, col)` | Респавн с неуязвимостью |

---

## src/entities/Enemy.js

### Состояния

- `'idle'` — выбор направления
- `'moving'` — движение к target

### Методы

| Метод | Описание |
|-------|----------|
| `update(time, delta)` | Обновление: idle → выбор, moving → движение |
| `_moveTowardsTarget(delta)` | Velocity-based движение к цели |
| `_chooseDirection(row, col, time)` | Выбор направления по AI-типу |
| `_pickRandom(dirs)` | Случайное направление (с предпочтением текущего) |
| `_getAvailableDirections(row, col, includeBlocks)` | Доступные направления |
| `_directionAwayFromBombs(row, col, available)` | AI COWARD: убегает от бомб |
| `_findNearestPlayer(row, col)` | Поиск ближайшего игрока |
| `_directionTowards(from, to, available)` | AI SMART/HUNTER: к игроку |
| `die()` | Смерть с анимацией |

---

## src/entities/Bomb.js

### Свойства

- `gridRow`, `gridCol` — позиция на сетке
- `range` — дальность взрыва
- `owner` — игрок-владелец
- `manual` — только ручной подрыв (нет автотаймера)
- `exploding` — защита от повторного взрыва

### Методы

| Метод | Описание |
|-------|----------|
| `explode()` | Единоразовый взрыв и безопасное удаление через BombManager |
| `manualDetonate()` | Ручной подрыв |

---

## src/entities/Explosion.js

Визуальный эффект взрыва. Автоуничтожается через `EXPLOSION_DURATION` (500мс).

---

## src/entities/PowerUp.js

Приз на поле. Типы: bomb, fire, speed, kick, detonate, shield, wall_pass. Анимация покачивания.

---

## src/scenes/BootScene.js

Генерирует все игровые текстуры через Phaser Graphics API:

- `floor`, `wall`, `block` — тайлы карты
- `player0..4` и `player*-walk1/2` — 5 трёхкадровых стилей игрока
- `enemy-*` и `enemy-*-move` — два кадра для 6 типов врагов
- `bomb` — бомба
- `explosion`, `explosion-h`, `explosion-v`, `explosion-end-*` — взрыв
- `powerup-*` — 7 типов призов
- `door-closed`, `door-open` — дверь

---

## src/scenes/LoginScene.js

- Форма: ник + пароль (DOM inputs)
- Кнопки: Войти / Регистрация
- Выбор героя (5 спрайтов)
- Таблица лидеров (топ-5)
- Навигация: Enter, Tab

---

## src/scenes/MenuScene.js

- Пункты: Продолжить / Новая игра / Статистика / Об игре / Выход
- Выбор сложности (←→)
- Навигация: ↑↓ Enter Esc

---

## src/scenes/StatsScene.js

- Статистика текущего игрока
- Таблица лидеров (топ-5 + текущий игрок)
- Столбцы: Ник | Уровень | Макс★ | Всего★ | Игр | Бомб

---

## src/scenes/AboutScene.js

- Описание игры
- Управление
- Кнопка «Поддержать проект»

---

## src/scenes/GameScene.js

### init(data)

Параметры: level, score, lives, savedPowerUps, difficulty, bombsUsed, totalTimeMs

### create()

1. Инициализация групп (bombs, enemies, powerups, wallTiles, blockTiles)
2. `CellRegistry` + `BombManager` — атомарный реестр клеток
3. Генерация карты (`getLevelConfig`)
4. Создание игрока с выбранным спрайтом
5. Спавн врагов с множителем скорости
6. Настройка коллизий
7. Подключение событий
8. Камера (follow player, bounds)
9. HUD (scrollFactor 0)
10. Escape handler

### Коллизии

- Игрок ↔ стены (всегда)
- Игрок ↔ блоки (toggle: canPassWalls)
- Враги ↔ стены (всегда)
- Враги ↔ блоки (toggle: canPassWalls)
- Игрок ↔ бомбы (insideBomb, canPassBombs)
- Враги ↔ бомбы (всегда)
- Игрок ↔ враги (isStandingOnOwnBomb)
- Игрок ↔ призы
- Игрок ↔ дверь (isOpen)

### Взрыв (`_collectExplosionData`)

BFS-алгоритм:
1. Начинает с позиции бомбы
2. Распространяется в 4 направления
3. Останавливается на WALL
4. BLOCK включается в зону, но не продолжается
5. Каскадные бомбы добавляются в очередь
6. Возвращает: allCells, blocksToDestroy, bombsToChain

Фазы обработки:
1. Сбор данных (без мутации сетки)
2. Разрушение блоков
3. Создание визуальных взрывов
4. Каскадные взрывы
5. Проверка попаданий

### Таймер

- `levelStartTime` — время начала уровня
- `totalTimeMs` — накопленное время с предыдущих уровней
- HUD показывает `⏱ M:SS`
- При завершении/смерти — передаётся в API

---

## src/scenes/GameOverScene.js

- Показ: уровень, очки
- Кнопки: Заново / Меню
- Навигация: ↑↓ Enter Esc
