import { describeFetchError, parseKeepAlive } from '../harness/src/ollama.js';
import {
  findLoadedModel,
  formatPromptReport,
  formatReport,
  makeLongPrompt,
  type GenerateStats,
  type PsModel,
} from './metrics.js';

async function getJson<T>(base: string, route: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${base}${route}`, { ...init, signal: AbortSignal.timeout(20 * 60_000) });
  } catch (e) {
    throw new Error(
      `Нет связи с Ollama (${base}). Проверьте, что ПК включён, Ollama слушает нужный интерфейс, ` +
        `VPN/LAN работает, firewall пропускает порт. Причина: ${describeFetchError(e)}`,
      { cause: e },
    );
  }
  if (!res.ok) throw new Error(`${route}: HTTP ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

async function main(): Promise<void> {
  try {
    process.loadEnvFile('.env');
  } catch {
    /* .env необязателен */
  }
  const base = (process.env['OLLAMA_BASE_URL'] ?? '').replace(/\/+$/, '');
  if (!base) {
    console.error('Задайте OLLAMA_BASE_URL в .env (см. .env.example).');
    process.exit(2);
  }

  const version = await getJson<{ version?: string }>(base, '/api/version');
  console.log(`Ollama ${version.version ?? '(версия неизвестна)'} доступна по ${base}`);

  const tags = await getJson<{ models?: Array<{ name: string }> }>(base, '/api/tags');
  const names = (tags.models ?? []).map((m) => m.name);
  console.log(`Установленные модели: ${names.length ? names.join(', ') : '(нет)'}`);

  const keepAlive = parseKeepAlive(process.env['OLLAMA_KEEP_ALIVE'] ?? '30s');
  const model = process.env['OLLAMA_MODEL'];
  if (!model) {
    console.error('Задайте OLLAMA_MODEL (одно из имён выше) и повторите.');
    process.exit(2);
  }
  if (!names.includes(model)) {
    console.error(`Модель "${model}" не установлена на ПК.`);
    process.exit(1);
  }

  console.log('Генерация (первый запрос включает загрузку модели, это может занять минуты)...');
  const stats = await getJson<GenerateStats>(base, '/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt: 'Write a TypeScript function that reverses a string, with a short explanation.',
      stream: false,
      keep_alive: keepAlive,
      options: {
        num_ctx: Number(process.env['OLLAMA_NUM_CTX'] ?? 32768),
        num_predict: 256,
        temperature: 0.3,
      },
    }),
  });
  const ps = await getJson<{ models?: PsModel[] }>(base, '/api/ps');
  const ctx = Number(process.env['OLLAMA_NUM_CTX'] ?? 32768);
  const lines = Number(process.env['SMOKE_LONG_PROMPT_LINES'] ?? 300);
  console.log(`Длинный промпт (${lines} строк, уникальный, без кэша префикса)...`);
  const long = await getJson<GenerateStats>(base, '/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      prompt: makeLongPrompt(lines),
      stream: false,
      keep_alive: keepAlive,
      options: { num_ctx: ctx, num_predict: 8, temperature: 0 },
    }),
  });
  console.log(`\n${formatPromptReport(long)}`);
  console.log(
    `\n${formatReport({ model, stats, loaded: findLoadedModel(ps.models ?? [], model) })}`,
  );
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
