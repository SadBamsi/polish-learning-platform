import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { createRunChecks } from './checks.js';
import { runTask } from './loop.js';
import { createOllamaChat, parseKeepAlive, parseThink } from './ollama.js';
import { buildInitialMessages } from './prompt.js';

const exec = promisify(execFile);

async function main(): Promise<void> {
  const [taskPath, ...contextPaths] = process.argv.slice(2);
  if (!taskPath) {
    console.error('Использование: npm run harness -- docs/tasks/T1-....md [файлы контекста...]');
    process.exit(2);
  }
  try {
    process.loadEnvFile('.env');
  } catch {
    /* .env необязателен */
  }
  const baseUrl = process.env['OLLAMA_BASE_URL'];
  const model = process.env['OLLAMA_MODEL'];
  if (!baseUrl || !model) {
    console.error('Нужны OLLAMA_BASE_URL и OLLAMA_MODEL (см. .env.example).');
    process.exit(2);
  }
  const root = process.cwd();
  const task = await fs.readFile(taskPath, 'utf8');
  const contextFiles = await Promise.all(
    contextPaths.map(async (p) => ({ path: p, content: await fs.readFile(p, 'utf8') })),
  );

  const readBaseline = async (rel: string): Promise<string | null> => {
    try {
      const { stdout } = await exec('git', ['show', `HEAD:${rel}`], {
        cwd: root,
        maxBuffer: 10_000_000,
      });
      return stdout;
    } catch {
      return null;
    }
  };

  const result = await runTask(buildInitialMessages(task, contextFiles), {
    root,
    chat: createOllamaChat({
      baseUrl,
      model,
      keepAlive: parseKeepAlive(process.env['OLLAMA_KEEP_ALIVE'] ?? '30s'),
      think: parseThink(process.env['OLLAMA_THINK'] ?? 'low'),
      numPredict: Number(process.env['OLLAMA_NUM_PREDICT'] ?? 8192),
      numCtx: Number(process.env['OLLAMA_NUM_CTX'] ?? 32768),
      temperature: Number(process.env['OLLAMA_TEMPERATURE'] ?? 0.3),
    }),
    runChecks: createRunChecks(root),
    readBaseline,
    maxAttempts: Number(process.env['HARNESS_MAX_ATTEMPTS'] ?? 5),
  });

  const logDir = path.join(root, '.harness');
  await fs.mkdir(logDir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.writeFile(path.join(logDir, `${stamp}.json`), JSON.stringify(result, null, 2));

  if (result.status === 'green') {
    await exec('git', ['add', '-N', ...result.files], { cwd: root });
    const { stdout } = await exec('git', ['diff', '--', ...result.files], {
      cwd: root,
      maxBuffer: 50_000_000,
    });
    await fs.writeFile(path.join(logDir, 'last-diff.patch'), stdout);
    console.log(
      `Зелёное за ${result.attempts} поп. Дифф: .harness/last-diff.patch. Готово к ревью.`,
    );
  } else {
    const failedDir = path.join(logDir, 'failed', stamp);
    for (const [rel, content] of Object.entries(result.lastAttempt)) {
      const dest = path.join(failedDir, rel);
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, content, 'utf8');
    }
    console.error(`Последняя попытка сохранена: .harness/failed/${stamp}/`);
    console.error(
      `Не удалось за ${result.attempts} поп.; изменения откатены. Журнал: .harness/${stamp}.json`,
    );
    process.exit(1);
  }
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
