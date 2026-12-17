# T2a. Схема БД (Drizzle + SQLite)

Цель: файл `server/src/db/schema.ts` и тест к нему. Больше ничего не создавай.

## Окружение

- `drizzle-orm` 0.45.4, драйвер `better-sqlite3`. Используй `drizzle-orm/sqlite-core`: `sqliteTable`, `integer`, `text`, `real`, `index`, `uniqueIndex`.
- Имя столбца в БД всегда передавай первым аргументом: `integer('phrase_id')`, `text('audio_path')`. Имена в БД — snake_case, свойства в TS — camelCase.
- `integer('x', { mode: 'timestamp_ms' })` даёт `Date` в TS. `text('kind', { enum: [...] })` задаёт тип-перечисление в TS (в SQLite проверки нет).
- Внешний ключ: `.references(() => phrases.id, { onDelete: 'cascade' })`.
- Импорты относительные с суффиксом `.js`. Типы — через `import type`.
- Никаких других зависимостей.

## Таблицы

`phrases`:

- `id` — integer, первичный ключ, autoIncrement
- `pl` — text, not null, уникальный (польский текст)
- `ru` — text, not null (русский перевод)
- `audioPath` (`audio_path`) — text, nullable
- `audioSlowPath` (`audio_slow_path`) — text, nullable
- `tag` — text, not null, по умолчанию `'general'`

`cards`:

- `id` — integer, первичный ключ, autoIncrement
- `phraseId` (`phrase_id`) — integer, not null, внешний ключ на `phrases.id`, `onDelete: 'cascade'`
- `kind` — text, not null, перечисление `'listen_choose' | 'listen_type'` (константа `CARD_KINDS` экспортируется из schema.ts как `as const` массив, тип `CardKind` выводится из неё)
- `due` — integer `timestamp_ms`, not null
- `stability` — real, not null, по умолчанию 0
- `difficulty` — real, not null, по умолчанию 0
- `reps` — integer, not null, по умолчанию 0
- `lapses` — integer, not null, по умолчанию 0
- `state` — integer, not null, по умолчанию 0
- `lastReview` (`last_review`) — integer `timestamp_ms`, nullable
- уникальный индекс на пару (`phrase_id`, `kind`)

`reviews`:

- `id` — integer, первичный ключ, autoIncrement
- `cardId` (`card_id`) — integer, not null, внешний ключ на `cards.id`, `onDelete: 'cascade'`
- `rating` — integer, not null
- `reviewedAt` (`reviewed_at`) — integer `timestamp_ms`, not null
- индекс на `card_id`

Экспортируй таблицы `phrases`, `cards`, `reviews`, а также типы `Phrase`/`NewPhrase`, `Card`/`NewCard`, `Review`/`NewReview` через `$inferSelect` и `$inferInsert`.

## Критерии приёмки

1. Все три таблицы экспортируются и имеют перечисленные столбцы под указанными именами в БД.
2. `CARD_KINDS` равен `['listen_choose', 'listen_type']`.

## Тест (`server/src/db/schema.test.ts`)

Используй `getTableConfig` из `drizzle-orm/sqlite-core`: он возвращает объект с полями `name`, `columns` (у каждого столбца есть `name` и `notNull`), `foreignKeys`, `indexes`.

- Имена таблиц: `phrases`, `cards`, `reviews`.
- Набор имён столбцов каждой таблицы совпадает со списком выше.
- `phrases.pl` и `phrases.ru` not null; `audio_path` nullable.
- У `cards` один внешний ключ, у `reviews` один внешний ключ.
- `CARD_KINDS` как выше.
