# T7a. Загрузка фраз курса в базу

Предусловие: T2–T4 выполнены. Файл с фразами `content/phrases.json` написан нами (147 записей, массив объектов `{ "pl": string, "ru": string, "tag": string }`; порядок в файле = порядок обучения). Файл и `package.json` менять нельзя. Скрипт `content:load` в `server/package.json` уже добавлен: `tsx src/content/cli.ts`.

Цель: проверка файла и идемпотентная синхронизация с таблицей `phrases`. Файлы: `server/src/content/phrases.ts`, `server/src/content/phrases.test.ts`, `server/src/content/cli.ts` (для `cli.ts` тесты не нужны).

## Окружение (проверено)

- БД: `import { createDb, migrateDb, type AppDb } from '../db/db.js'`; `createDb(':memory:')` → `{ db, close }`, затем `migrateDb(db)`. Таблица `phrases` из `../db/schema.js` (столбцы `id, pl, ru, audioPath, audioSlowPath, tag`, уникальный индекс по `pl`).
- Транзакции drizzle для better-sqlite3 СИНХРОННЫЕ: `db.transaction((tx) => { ...; return значение; })`, колбэк не `async`. Внутри: `tx.select().from(phrases).all()`, `tx.insert(phrases).values(...).run()`, `tx.update(phrases).set({...}).where(eq(phrases.id, id)).run()`; `eq` из `drizzle-orm`.
- Конфиг: `loadConfig(process.env)` из `../config.js` → `{ port, databaseUrl }`.
- Чтение файла: `readFileSync` и `fileURLToPath(new URL('../../../content/phrases.json', import.meta.url))` — от `server/src/content/` до корня репозитория.
- zod 4.6.7: `import { z } from 'zod'`, `schema.safeParse(...)`, у ошибки `error.issues` (`path`, `message`).
- Импорты относительные с суффиксом `.js`, типы через `import type`. Запрещено: `any`, `as unknown`, `@ts-ignore`.

## `phrases.ts`

```ts
export const PhraseEntrySchema; // { pl: непустая строка после trim, ru: непустая строка после trim, tag: непустая строка }
export type PhraseEntry = z.infer<typeof PhraseEntrySchema>;
export function parsePhrases(raw: unknown): PhraseEntry[];
export interface SyncResult {
  added: number;
  updated: number;
  unchanged: number;
}
export function syncPhrases(db: AppDb, entries: readonly PhraseEntry[]): SyncResult;
export function loadPhrasesFile(path: string): PhraseEntry[];
```

- `parsePhrases`: массив записей по схеме. Ошибки бросает `Error` с понятным сообщением по-русски, где перечислены проблемные записи (индекс и причина). Дополнительно проверяет, что нет повторов `pl` и нет повторов `ru` (сообщение называет повторяющееся значение).
- `syncPhrases`: в одной транзакции. Фраза ищется по `pl`. Нет в базе — вставить, в порядке массива (id растут). Есть, но отличаются `ru` или `tag` — обновить эти поля (`id`, `audioPath`, `audioSlowPath` не трогать). Совпадает — не трогать. Фразы, которых нет в массиве, НЕ удалять. Вернуть счётчики.
- `loadPhrasesFile(path)`: читает файл, парсит JSON (битый JSON → `Error` с понятным сообщением, включая путь), передаёт в `parsePhrases`.

## `cli.ts`

Читает `loadConfig(process.env)`, открывает `createDb(config.databaseUrl)`, `migrateDb`, загружает `content/phrases.json`, вызывает `syncPhrases`, печатает по-русски «Фразы: добавлено N, обновлено N, без изменений N», закрывает БД. При ошибке печатает её в `console.error` и ставит `process.exitCode = 1` (БД закрывается всегда, `try/finally`).

## Тесты (`phrases.test.ts`)

1. `parsePhrases`: корректный массив проходит; пустая `pl`, пустая `ru`, пустой `tag`, не массив, лишнее поле неважно (игнорируется) — ошибки там, где нужно; повтор `pl` и повтор `ru` дают ошибку с названием значения.
2. `syncPhrases` на пустой БД: добавлено N, `id` идут по порядку массива.
3. Повторный вызов: `added 0, updated 0, unchanged N`.
4. Изменённый `ru`/`tag` у существующей фразы: `updated 1`, `id` и `audioPath` сохранены (предварительно проставь `audioPath` вручную).
5. Новая фраза в конце массива получает следующий `id`; фраза, исчезнувшая из массива, остаётся в БД.
6. `loadPhrasesFile` с временным файлом (`os.tmpdir()`, удалять за собой): корректный файл; битый JSON → ошибка с путём.
7. Настоящий файл `content/phrases.json` (путь через `fileURLToPath(new URL('../../../content/phrases.json', import.meta.url))`): загружается без ошибок, записей не меньше 100, у каждой `pl` не содержит цифр, все теги входят в непустое множество, в БД `createDb(':memory:')` синхронизируется с `added` равным числу записей.
