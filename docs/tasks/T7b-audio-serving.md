# T7b. Раздача аудиофайлов сервером

Предусловие: T4, T7a выполнены. Зависимость `@fastify/static` 11.0.0 уже установлена нами (версия под Fastify 5), `server/package.json` менять нельзя.

Цель: сервер отдаёт файлы из каталога аудио по адресу `/audio/...` (клиент уже строит такие адреса через `audioUrl`). Файлы: `server/src/audio/serve.ts`, `server/src/audio/serve.test.ts`, правки `server/src/config.ts`, `server/src/config.test.ts` (только ДОБАВЛЕНИЕ тестов), `server/src/api/routes.ts` (только тип `ApiDeps`), `server/src/app.ts`, `server/src/index.ts`. Существующие тесты не менять и не ослаблять.

## Окружение (проверено по документации)

- `import fastifyStatic from '@fastify/static'`. Регистрация: `app.register(fastifyStatic, { root: абсолютный путь, prefix: '/audio/' })`. Работает с Fastify 5, поддерживает заголовок `Range` (ответ 206), защищает от выхода за корень (запросы с `..`, `//`, `.` и обратными слэшами получают 403 `FST_STATIC_FORBIDDEN_PATH`). Если файла нет, вызывается обработчик 404 Fastify (в `app.ts` он уже задан и отдаёт `{ error: 'not_found', path }`).
- `app.register(...)` не нужно ждать (`buildApp` синхронная): маршруты появятся к моменту `app.ready()`, `app.inject` ждёт это сам.
- Для `root` нужен существующий каталог: перед регистрацией вызови `mkdirSync(root, { recursive: true })`.
- В `index.ts` путь превращай в абсолютный через `path.resolve(...)`.
- Запрещено: `any`, `as unknown`, `@ts-ignore`.

## Требования

1. `config.ts`: добавь `export const DEFAULT_AUDIO_DIR = './data/audio'` и `export function loadAudioDir(env: Env): string` — берёт `env.AUDIO_DIR`, если не задана — `DEFAULT_AUDIO_DIR`; пустая строка (после trim) — `Error` с текстом, где есть `AUDIO_DIR`. Тип `Config` и `loadConfig` НЕ менять.
2. `serve.ts`: `export function registerAudioRoutes(app: FastifyInstance, audioDir: string): void` — создаёт каталог и регистрирует `fastifyStatic` с префиксом `/audio/`.
3. `routes.ts`: в интерфейс `ApiDeps` добавь необязательное поле `audioDir?: string`.
4. `app.ts`: если передан `deps` и `deps.audioDir !== undefined`, вызови `registerAudioRoutes(app, deps.audioDir)`.
5. `index.ts`: передай `audioDir: path.resolve(loadAudioDir(process.env))` в `buildApp`.

## Тесты

`serve.test.ts` (временный каталог через `fs.mkdtemp(path.join(os.tmpdir(), 'audio-'))`, удаляй после; приложение собирай через `buildApp({ port: 0, databaseUrl: ':memory:' }, { db, srs, audioDir })`, где `db` — `createDb(':memory:')` + `migrateDb`, `srs` — `await createSrs()`; порт не открывать, только `inject`):

1. Файл `gosia/test.wav` с несколькими байтами → `GET /audio/gosia/test.wav` отдаёт 200, те же байты (`response.rawPayload`), `content-type` начинается с `audio/`.
2. Заголовок `Range: bytes=0-3` → 206, ровно 4 байта.
3. Несуществующий файл → 404 с телом `{ error: 'not_found', ... }`.
4. Попытки выйти из каталога: `/audio/%2e%2e/secret.txt` (положи `secret.txt` рядом с каталогом аудио) и `/audio/../secret.txt` — ответ НЕ 200 и тело не содержит содержимого `secret.txt`.
5. Без `audioDir` в `deps` маршрута `/audio/...` нет (404), `/health` работает.
6. Каталог аудио создаётся, если его не было.

`config.test.ts` (добавь тесты): `loadAudioDir({})` даёт `DEFAULT_AUDIO_DIR`; `loadAudioDir({ AUDIO_DIR: '/tmp/a' })` даёт `/tmp/a`; пустая и пробельная строка → ошибка с `AUDIO_DIR`.
