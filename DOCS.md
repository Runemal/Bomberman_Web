# Техническая документация — Bomberman Web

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
| POST | `/api/logout` | Завершить текущую сессию | Да |
| GET | `/api/state` | Загрузить сохранение | Да |
| POST | `/api/state` | Сохранить игру | Да |
| DELETE | `/api/state` | Удалить сохранение | Да |
| GET | `/api/stats` | Статистика игрока | Да |
| POST | `/api/runs` | Начать проверяемый забег, получить runId и seed | Да |
| POST | `/api/runs/:runId/checkpoint` | Записать проверенный прогресс после уровня | Да |
| POST | `/api/runs/:runId/finish` | Одноразово отправить результат забега | Да |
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
- SHA-256 хеширование токенов перед сохранением в SQLite
- TTL и фоновая очистка истёкших сессий
- CORS allowlist через `CORS_ORIGINS`
- allowlist бонусов и централизованные JSON-ошибки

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
| run_seed | TEXT | Seed текущего прохождения |
| save_version | INTEGER | Версия формата сохранения |
| difficulty | TEXT | Сложность прохождения |
| run_id | TEXT | Необязательный ID проверяемого забега |
| saved_at | TEXT | Время сохранения |

### Таблица `sessions`

Хранит SHA-256 токена, игрока и срок действия. Сырые токены существуют только
на клиенте и не записываются в базу.

### Таблица `game_runs`

Хранит одноразовые серверные забеги: владельца, seed, сложность, TTL, статус и
принятый результат. После каждого завершённого уровня сохраняется монотонный
checkpoint уровня, очков, бомб и времени. Новый забег отменяет предыдущий
активный забег игрока.
Leaderboard и `/api/stats` строятся исключительно по строкам с
`verified = 1` и `status = 'finished'`.

`GET /api/stats` дополнительно возвращает `active_run` для отображения уже
пройденных карт текущего забега. Этот блок информационный: checkpoint не
увеличивает `games_played`, агрегаты или рейтинг.

Если игрок выбрал «Сохранить и выйти», ответ также содержит `saved_progress`
из `game_state`: текущий уровень, очки, жизни, бомбы, время и сложность.
Сохранённый прогресс виден только авторизованному владельцу и не участвует в
проверенной статистике или leaderboard.

Сохранение `/api/state` считается пользовательским и недоверенным: его можно
редактировать, но оно никогда напрямую не обновляет публичную статистику.
При завершении забега сервер проверяет последовательность уровня, допустимый
диапазон очков по реальному числу врагов, кратность очков, частоту установки
бомб, минимально возможное время и соответствие времени жизни runId.

### Функции

- `createPlayer(nick, hash)` — создать игрока
- `getPlayerByNick(nick)` — найти по нику
- `getPlayerById(id)` — найти по ID
- `recordRunCheckpoint(...)` — обновить прогресс активного забега
- `getActiveRunProgress(playerId)` — получить текущий checkpoint
- `getStats(playerId)` — получить проверенную итоговую статистику
- `saveGameState(playerId, state)` — сохранить игру
- `loadGameState(playerId)` — загрузить сохранение
- `getSavedProgress(playerId)` — безопасная проекция сохранения для экрана статистики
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
- `getStats()` — итоговая статистика, checkpoint и сохранённый прогресс
- `startRun(difficulty)` / `checkpointRun(...)` / `finishRun(...)` — жизненный цикл проверяемого забега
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

Генератор принимает seed-based random-функцию. `MapValidator` проверяет
начальный путь отхода, связность всех разрушаемых областей, позиции врагов и
достижимость скрытого выхода.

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

Источники неуязвимости хранятся независимо через `InvincibilityState`, поэтому
окончание щита не отменяет защиту респавна.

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
| `_findNearestPlayer(row, col)` | Поиск ближайшего игрока |
| `die()` | Смерть с анимацией |

`EnemyNavigator` использует BFS: преследователи обходят стены и бомбы, а
трусливые враги ищут ближайшую клетку вне рассчитанной зоны взрыва.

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
| `explode()` | Взрыв: единоразовый emit и безопасное удаление |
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

- После входа показывает личную карточку: сохранённый уровень, очки, жизни,
  время, а также проверенный рекорд и число завершённых игр
- Пункты: Продолжить / Новая игра / Статистика / Об игре / Выход
- Выбор сложности (←→)
- Навигация: ↑↓ Enter Esc

---

## src/scenes/StatsScene.js

- Статистика текущего игрока
- Проверенный прогресс активного забега после завершённых уровней
- Сохранённый прогресс после «Сохранить и выйти»
- Сохранение загружается напрямую через `/api/state`, поэтому личный прогресс
  отображается независимо от наличия записей в leaderboard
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
2. `CellRegistry` + `BombManager` — атомарный реестр занятых клеток
3. Генерация карты (`getLevelConfig`)
4. Создание игрока с выбранным спрайтом
5. Спавн врагов с множителем скорости
6. Настройка коллизий
7. Подключение событий с обязательной отпиской при `SHUTDOWN` сцены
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
- Игрок/враги ↔ активное пламя (опасно всё время отображения взрыва)
- Игрок ↔ дверь (isOpen)

### Взрыв (`src/game/explosionResolver.js`)

BFS-алгоритм:
1. Начинает с позиции бомбы
2. Распространяется в 4 направления
3. Останавливается на WALL
4. BLOCK включается в зону, но не продолжается
5. Каскадные бомбы добавляются в очередь со своей дальностью
6. Возвращает: allCells, blocksToDestroy, bombsToChain

Вся цепочка рассчитывается по одному неизменяемому снимку сетки. Блоки
разрушаются только после расчёта, поэтому огонь каскадной бомбы не может пройти
через блок, уничтоженный ранее в той же цепочке.

Фазы обработки:
1. Сбор данных (без мутации сетки)
2. Разрушение блоков
3. Создание визуальных взрывов
4. Очистка каскадных бомб без повторного расчёта по уже изменённой карте
5. Проверка попаданий

Пользовательские события сцены снимаются при `SHUTDOWN`, поэтому после перехода
на следующий уровень обработчики установки/взрыва/смерти не дублируются.

### Таймер

- `levelElapsedMs` — активное игровое время текущего уровня
- `totalTimeMs` — накопленное время с предыдущих уровней
- HUD показывает `⏱ M:SS`
- При завершении/смерти — передаётся в API
- Пауза останавливает физику и игровые таймеры, поэтому бомбы за меню паузы не взрываются

Итоговая статистика и рейтинг обновляются только после успешного одноразового
завершения серверного `runId`. После каждой пройденной карты сервер принимает
ограниченный checkpoint и показывает его как активный прогресс, не смешивая с
рейтинговыми агрегатами. Прямых endpoints для произвольной записи уровня или
очков больше нет.

### Выход

При генерации карты выход заранее закрепляется за одним разрушаемым блоком.
Это гарантирует, что уровень всегда можно завершить.

### Автотесты

```bash
npm test
```

Проверяются жизненный цикл после 20 рестартов, реестр клеток, ручные и цепные
взрывы, пауза, защита, геометрия огня, seed-карты, связность, ИИ, backend,
статистика и миграция сохранений.

### Production frontend

`frontend-server.js` обслуживает `dist`, проксирует `/api`, включает Brotli/Gzip,
ETag и годовой immutable-cache для хешированных assets. Phaser собирается в
отдельный vendor-chunk, поэтому повторные обновления игрового кода не требуют
скачивать движок заново.

В Docker наружу публикуется только порт `3000`; API на `3001` доступен только
через внутренний frontend proxy.

---

## src/scenes/GameOverScene.js

- Показ: уровень, очки
- Кнопки: Заново / Меню
- Навигация: ↑↓ Enter Esc
