# T2. БД (Drizzle + SQLite)

Предусловие (делаем мы): зависимости drizzle-orm, drizzle-kit, better-sqlite3 в `server/package.json`.

Цель: схема и миграции.

Таблицы:

- `phrases`: `id`, `pl` (польский текст), `ru` (перевод), `audioPath`, `audioSlowPath` (nullable), `tag`.
- `cards`: `id`, `phraseId`, `kind` (`listen_choose` | `listen_type`), поля состояния ts-fsrs (`due`, `stability`, `difficulty`, `reps`, `lapses`, `state`, `lastReview`; точный набор сверить с типом `Card` из ts-fsrs по документации).
- `reviews`: `id`, `cardId`, `rating`, `reviewedAt`.

Критерии приёмки: миграция применяется к пустой БД; БД в памяти для тестов; вставка и выборка по каждой таблице; внешние ключи включены.
Тесты: перечисленное выше.
