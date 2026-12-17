# T2a-fix. Уникальность phrases.pl

В `server/src/db/schema.ts` таблица `phrases` должна иметь уникальность по `pl`, а её нет. Исправь ровно это.

1. В `schema.ts`: `phrases` сейчас объявлена двумя аргументами (`sqliteTable('phrases', {...})`). Добавь третий аргумент, как у `cards`: `(table) => [uniqueIndex('phrases_pl_idx').on(table.pl)]`. Остальное не меняй.
2. В `schema.test.ts` в тесте про `phrases` добавь проверку, что у таблицы есть уникальный индекс: у элементов `getTableConfig(phrases).indexes` есть поле `config`, у него `unique` (boolean) и `name`. Ожидается ровно один индекс с `config.unique === true` и именем `phrases_pl_idx`. Существующие проверки не удаляй.

Другие файлы не меняй. Верни `schema.ts` и `schema.test.ts` целиком.
