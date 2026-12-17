# T1. Каркас сервера

Предусловие (делаем мы): `server/package.json` с точными версиями fastify, @fastify/cors, zod, tsx; workspace подключён.

Цель: Fastify-приложение, `GET /health`, конфиг из env через zod.

Файлы: `server/src/config.ts`, `server/src/app.ts` (фабрика `buildApp(config)`), `server/src/index.ts`, тесты рядом.

Критерии приёмки:

1. `GET /health` → `200 {"status":"ok"}`.
2. `loadConfig(env)` валидирует `PORT` (по умолчанию 3000) и `DATABASE_URL`; невалидное значение → понятная ошибка.
3. `buildApp` не слушает порт (тесты через `app.inject`).

Тесты: `/health`; конфиг с значениями по умолчанию; конфиг с невалидным `PORT`.
Запрещено: менять защищённые файлы.

## Заметки по окружению (для исполнителя)

- ESM, `module: NodeNext`: относительные импорты пишутся с суффиксом `.js` (`import { x } from './config.js'`), даже для `.ts`-файлов.
- `verbatimModuleSyntax`: типы импортируются через `import type` / `import { type X }`.
- `noUncheckedIndexedAccess` включён: элемент массива или `Record` может быть `undefined`.
- Установлены: `fastify` 5.12.10, `zod` 4.6.7. Других зависимостей нет и добавлять их нельзя. Тесты используют `vitest` (уже установлен в корне) и `app.inject` из Fastify.
- Тестовые файлы называются `*.test.ts` и лежат рядом с кодом.
- `src/index.ts` читает `process.env`, вызывает `loadConfig`, затем `buildApp(config).listen({ port, host: '0.0.0.0' })`.
- `DATABASE_URL`: строка, по умолчанию `./data/app.sqlite`.
