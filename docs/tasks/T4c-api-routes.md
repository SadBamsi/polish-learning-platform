# T4c. HTTP-маршруты и сборка приложения

Предусловие: T4a и T4b выполнены (`server/src/api/service.ts` с функциями `ensureCards`, `getQueue`, `submitReview`, `listPhrases`; контракт в `@plp/shared`).

Цель: подключить эндпоинты к Fastify. Файлы: `server/src/api/routes.ts`, `server/src/api/routes.test.ts`, правки `server/src/app.ts` и `server/src/index.ts`. Существующие тесты (`app.test.ts`, `config.test.ts`) менять нельзя: `buildApp(config)` без второго аргумента должен работать как раньше (без `/api`).

## Что уже есть (проверено)

- `buildApp(config: Config): FastifyInstance` в `server/src/app.ts`, порт не открывает; в тестах — `app.inject({ method, url, payload })`, ответ `response.statusCode` и `response.json()`. Fastify 5.12.10. Логгер выключен.
- `createDb(url)`, `migrateDb(db)` (`../db/db.js`), `createSrs()` (асинхронная, `../srs/scheduler.js`), `AppDb`, `Srs` — типы.
- Схемы и типы: `QueueQuerySchema`, `QueueResponseSchema`, `ReviewRequestSchema`, `ReviewResponseSchema`, `PhrasesResponseSchema`, `ErrorResponseSchema` из `@plp/shared`.
- `request.query` и `request.body` в Fastify приходят как `unknown`; разбирай их через `Схема.safeParse(...)`, не через JSON-схемы Fastify.
- Если тело запроса — битый JSON, Fastify сам кидает ошибку со `statusCode` 400 (код `FST_ERR_CTP_INVALID_JSON_BODY`); её формат нужно привести к `ErrorResponse` через `app.setErrorHandler`.

## Требования

1. `export interface ApiDeps { db: AppDb; srs: Srs; now?: () => Date; random?: () => number }`. По умолчанию `now = () => new Date()`, `random = Math.random`.
2. `export function registerApiRoutes(app: FastifyInstance, deps: ApiDeps): void` в `routes.ts`:
   - `GET /api/queue`: парсит `request.query` через `QueueQuerySchema`; вызывает `ensureCards`, затем `getQueue`; отвечает `{ items }` (200).
   - `POST /api/reviews`: парсит `request.body` через `ReviewRequestSchema`; вызывает `submitReview`; `ok: false` → 404 `{ error: 'card_not_found', message }`; иначе 200 с `ReviewResponse`.
   - `GET /api/phrases`: 200 `{ phrases }`.
   - Невалидный ввод → 400 `{ error: 'invalid_request', message, issues: [{ path, message }] }` (путь — ключи через точку, как в `server/src/config.ts`, функция `formatIssues`; не копируй её, напиши свою).
   - `app.setErrorHandler`: ошибки с `statusCode` 4xx → тот же статус и тело `ErrorResponse` (`error: 'bad_request'`); остальные → 500 `{ error: 'internal_error', message: 'Внутренняя ошибка' }` (текст исключения клиенту НЕ отдавать).
3. `buildApp(config: Config, deps?: ApiDeps)`: если `deps` передан, вызывается `registerApiRoutes(app, deps)`. Маршрут `/health` и 404-обработчик остаются.
4. `server/src/index.ts`: создаёт `createDb(config.databaseUrl)`, вызывает `migrateDb`, `await createSrs()`, передаёт `{ db: handle.db, srs }` в `buildApp`; закрытие БД — через `app.addHook('onClose', ...)`.

## Тесты (`routes.test.ts`)

Приложение: `buildApp({ port: 0, databaseUrl: ':memory:' }, { db, srs, now: () => fixedNow, random: () => 0 })`, БД `createDb(':memory:')` + `migrateDb`, три фразы вставляй напрямую через drizzle. Все успешные ответы прогоняй через схемы из `@plp/shared`. Не открывай порт (только `inject`).

1. `GET /api/queue` → 200, 6 элементов; `?limit=2` → 2; `?kind=listen_type` → только этот вид; `?limit=0` и `?kind=x` → 400 с `error: 'invalid_request'` и непустыми `issues`.
2. `POST /api/reviews` с корректным телом → 200, `state` 1 для оценки 1 (на новой карточке); после этого карточка исчезает из очереди.
3. `POST /api/reviews`: несуществующая карточка → 404 `card_not_found`; `rating: 7`, `cardId: 'a'`, пустое тело → 400 `invalid_request`; битый JSON (`payload: '{'` и `content-type: application/json`) → 400 `bad_request`.
4. `GET /api/phrases` → 200, три фразы.
5. `buildApp(config)` без `deps`: `GET /api/queue` → 404, `GET /health` → 200.
6. Исключение внутри обработчика (подставь `srs`, у которого `review` бросает `new Error('секрет')`) → 500, тело `internal_error`, текста `секрет` в ответе нет.

## Запреты

Менять только перечисленные файлы. Не использовать `as unknown`, `any`, `@ts-ignore`. Новые зависимости не добавлять.
