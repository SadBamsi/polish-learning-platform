# T7c. Генерация аудио через Piper

Предусловие: T7a, T7b выполнены. Piper установлен нами локально (`.venv`), голос `pl_PL-gosia-medium` лежит в `data/voices/`. Приложены `config.ts`, `db.ts`, `schema.ts`.

Цель: скрипт создаёт для каждой фразы два WAV-файла (обычный и медленный) и записывает пути в `phrases.audio_path` / `phrases.audio_slow_path`. Файлы: `server/src/audio/generate.ts`, `server/src/audio/generate.test.ts`, `server/src/audio/piper.ts`, `server/src/audio/piper.test.ts`, `server/src/audio/cli.ts` (для `cli.ts` тесты не нужны). Скрипт `audio:generate` в `server/package.json` уже есть.

## Окружение (проверено)

- Команда Piper (замерено): `python -m piper -m МОДЕЛЬ.onnx [--length-scale 1.6] -f ВЫХОД.wav -- 'текст'`. Больший `--length-scale` даёт более медленную речь (замер: 1.0 → 2.52 с, 1.6 → 3.87 с на одной фразе). Формат выхода: WAV, 22050 Гц, моно. Текст передаётся последним аргументом ПОСЛЕ `--`.
- Вызывай Piper через `execFile` из `node:child_process` (НЕ `exec`, оболочка не нужна), `promisify` из `node:util`, таймаут 60 секунд, `maxBuffer` по умолчанию.
- БД и таблица `phrases`: `import { createDb, migrateDb, type AppDb } from '../db/db.js'`, `import { phrases } from '../db/schema.js'` (столбцы `id, pl, ru, audioPath, audioSlowPath, tag`). `eq`, `asc` из `drizzle-orm`. Запросы: `db.select().from(phrases).orderBy(asc(phrases.id)).all()`, `db.update(phrases).set({...}).where(eq(phrases.id, id)).run()`.
- `loadConfig(process.env)` и `loadAudioDir(process.env)` из `../config.js` (первая даёт `databaseUrl`, вторая — путь каталога аудио).
- Хеш: `import { createHash } from 'node:crypto'`; файлы: `node:fs/promises` (`mkdir`, `stat`, `rename`, `rm`), `node:path`.
- Запрещено: `any`, `as unknown`, `@ts-ignore`.

## `piper.ts`

```ts
export type ExecFn = (file: string, args: string[], options: { timeout: number }) => Promise<void>;
export interface PiperOptions {
  pythonBin: string;
  modelPath: string;
  slowLengthScale?: number;
  exec?: ExecFn;
}
export function createPiperSynthesizer(options: PiperOptions): Synthesizer; // Synthesizer из './generate.js'
```

- `exec` по умолчанию — обёртка над `execFile` (без оболочки). `slowLengthScale` по умолчанию 1.6.
- `synthesize({ text, outPath, slow })` вызывает `exec(pythonBin, ['-m', 'piper', '-m', modelPath, ...(slow ? ['--length-scale', String(slowLengthScale)] : []), '-f', outPath, '--', text], { timeout: 60000 })`. Ошибка `exec` превращается в `Error` с сообщением по-русски, в котором есть текст фразы и причина.

## `generate.ts`

```ts
export interface SynthesizeRequest {
  text: string;
  outPath: string;
  slow: boolean;
}
export interface Synthesizer {
  synthesize(request: SynthesizeRequest): Promise<void>;
}
export function audioFileNames(pl: string, voice: string): { normal: string; slow: string };
export interface GenerateOptions {
  audioDir: string;
  voice: string;
  force?: boolean;
  onProgress?: (done: number, total: number) => void;
}
export interface GenerateReport {
  total: number;
  generated: number;
  skipped: number;
  failed: { id: number; pl: string; reason: string }[];
}
export async function generateAudio(
  db: AppDb,
  synth: Synthesizer,
  options: GenerateOptions,
): Promise<GenerateReport>;
```

- `audioFileNames`: хеш `sha256(pl)` в hex, первые 16 символов `h`; результат `{ normal: \`${voice}/${h}.wav\`, slow: \`${voice}/${h}.slow.wav\` }`(пути относительные, со`/`, именно они пишутся в БД и потом превращаются клиентом в `/audio/<путь>`).
- Для каждой фразы (по возрастанию `id`): оба файла уже есть на диске (непустые, `stat().size > 0`) и в БД оба пути равны ожидаемым и `force` не задан → `skipped`. Иначе создаётся каждый недостающий (при `force` — оба): сначала синтез во временный файл `<итоговый путь>.part.wav` (каталог создай через `mkdir(..., { recursive: true })`), после успеха `rename` в итоговый; при ошибке синтеза временный файл удаляется (`rm(..., { force: true })`). Когда оба файла на месте, в БД записываются оба пути, фраза считается `generated`.
- Ошибка по одной фразе (в том числе исключение синтезатора или пустой результат — файл не создан или нулевого размера) НЕ прерывает запуск: запись попадает в `failed` (`reason` — сообщение ошибки), пути в БД для этой фразы не меняются, цикл идёт дальше. Успешно созданный файл при этом остаётся и при следующем запуске не создаётся заново.
- `onProgress(done, total)` вызывается после каждой фразы.
- Фразы обрабатываются последовательно (не параллельно).

## `cli.ts`

Читает переменные: `DATABASE_URL` (через `loadConfig`), `AUDIO_DIR` (через `loadAudioDir`), `PIPER_PYTHON` (по умолчанию `<корень репозитория>/.venv/bin/python`), `PIPER_MODEL` (по умолчанию `<корень репозитория>/data/voices/pl_PL-gosia-medium.onnx`); корень репозитория получай от `import.meta.url` (`../../../`). Голос (`voice`) — `gosia`. Флаг `--force` из `process.argv`. Открывает БД, `migrateDb`, запускает `generateAudio` с Piper-синтезатором, прогресс печатает каждые 10 фраз и в конце, итог по-русски: «Аудио: создано N, пропущено N, ошибок N», а для каждой ошибки строку с `id`, фразой и причиной. Код выхода 1, если есть ошибки или упала подготовка (БД закрывается всегда, `try/finally`).

## Тесты

`piper.test.ts` (подставной `exec` на `vi.fn`):

1. Обычный режим: аргументы точно `['-m', 'piper', '-m', model, '-f', out, '--', text]`, `pythonBin` как первый аргумент, таймаут 60000.
2. Медленный режим: добавлены `--length-scale 1.6` перед `-f`; своё значение `slowLengthScale: 1.8` учитывается.
3. Текст, начинающийся с `-`, всё равно идёт после `--` отдельным аргументом.
4. Ошибка `exec` → `Error`, в сообщении есть текст фразы и причина.

`generate.test.ts` (`createDb(':memory:')`, `migrateDb`, фразы вставляй напрямую; каталог через `fs.mkdtemp` в `os.tmpdir()`, удаляй после; синтезатор-заглушка пишет в `outPath` несколько байт и считает вызовы):

1. `audioFileNames` детерминирован, разные фразы дают разные имена, формат `gosia/<16 hex>.wav` и `.slow.wav`.
2. Первый запуск на 3 фразах: 6 вызовов синтезатора (3 обычных, 3 медленных), 6 файлов существуют, в БД оба пути заполнены ожидаемыми, `generated` 3.
3. Повторный запуск: `skipped` 3, синтезатор не вызывался.
4. `force: true`: синтезатор вызван заново 6 раз.
5. Путь в БД есть, а файла на диске нет → файл создаётся заново.
6. Синтезатор падает на одной фразе: остальные созданы, `failed` содержит её `id`, `pl` и причину, её пути в БД остались `null`, временных `.part.wav` в каталоге нет.
7. Синтезатор «успешно» ничего не записал → фраза в `failed`.
8. Если упал только медленный вариант: обычный файл остаётся, пути в БД не записаны, при следующем запуске обычный не пересоздаётся (вызван только медленный).
9. `onProgress` вызван по разу на фразу, с растущим `done` и верным `total`.
