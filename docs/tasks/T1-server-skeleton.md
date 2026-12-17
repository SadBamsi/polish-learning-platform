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
