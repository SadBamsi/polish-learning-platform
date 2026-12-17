# T2b. Доступ к БД и миграции

Предусловие: T2a выполнена, миграция сгенерирована (`server/drizzle/`, создана вручную командой `npm run db:generate -w @plp/server`; её менять нельзя).

Цель: `server/src/db/db.ts` и тесты `server/src/db/db.test.ts`. Схему не меняй.

## Окружение

- Драйвер: `import Database from 'better-sqlite3'`, ORM: `import { drizzle } from 'drizzle-orm/better-sqlite3'`, миграции: `import { migrate } from 'drizzle-orm/better-sqlite3/migrator'`.
- Создавай соединение так: `const sqlite = new Database(path); const db = drizzle(sqlite, { schema });`, где `schema` — `import * as schema from './schema.js'`.
- Миграции применяет `migrate(db, { migrationsFolder })`. Путь к `server/drizzle` получай относительно файла: `fileURLToPath(new URL('../../drizzle', import.meta.url))`.
- Запросы: `db.insert(table).values(...).run()` / `.returning().all()`, `db.select().from(table).all()`, `db.delete(table).where(eq(...)).run()`, `eq` из `drizzle-orm`.
- Импорты относительные с суффиксом `.js`, типы через `import type`. Других зависимостей нет.

## Функции

- `createDb(url: string)` → `{ db, sqlite, close() }`. `url` — путь к файлу или `':memory:'`. Для файла предварительно создай каталог (`mkdirSync(dirname, { recursive: true })`). Всегда выполни `sqlite.pragma('foreign_keys = ON')`; для файла дополнительно `sqlite.pragma('journal_mode = WAL')`.
- `migrateDb(db)` — применяет миграции.

## Критерии приёмки

1. `createDb(':memory:')` + `migrateDb` создают три таблицы на пустой БД.
2. Внешние ключи включены: вставка карточки с несуществующим `phraseId` бросает ошибку.
3. Удаление фразы каскадно удаляет её карточки, удаление карточки удаляет её повторения.
4. Нарушение уникальности (`phrases.pl`, пара `phraseId`+`kind`) бросает ошибку.
5. `createDb` с путём в несуществующем каталоге создаёт каталог (в тесте используй `os.tmpdir()` и удаляй за собой).
6. Повторный вызов `migrateDb` ничего не ломает.

## Тесты

По одному на каждый пункт выше, плюс вставка и выборка по каждой таблице (проверь, что `Date` в `due` и `reviewedAt` возвращается как `Date` с тем же временем).
