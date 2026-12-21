import fs from 'node:fs/promises';
import path from 'node:path';
import { type Chat, type ChatMessage } from './ollama.js';
import { parseFileBlocks, type FileBlock } from './fileBlocks.js';
import { checkWritablePath, normalizeRelative } from './protect.js';
import { checkTestChange, expectedTestPath, isTestFile } from './testGuard.js';
import { type CheckResult, type RunChecks } from './checks.js';

export interface LoopDeps {
  root: string;
  chat: Chat;
  runChecks: RunChecks;
  /** Содержимое файла в git HEAD или null, если файла там нет. */
  readBaseline: (relPath: string) => Promise<string | null>;
  maxAttempts?: number;
}

export interface AttemptLog {
  attempt: number;
  kind: 'no-blocks' | 'rejected' | 'checks-failed' | 'green';
  details: string;
  /** Время ответа модели в мс. */
  chatMs?: number;
}

export interface LoopResult {
  status: 'green' | 'failed';
  attempts: number;
  files: string[];
  log: AttemptLog[];
  /** Файлы последней попытки (до отката) для разбора при провале. */
  lastAttempt: Record<string, string>;
}

async function readIfExists(abs: string): Promise<string | null> {
  try {
    return await fs.readFile(abs, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

function validate(blocks: FileBlock[]): string[] {
  const problems: string[] = [];
  for (const b of blocks) {
    const why = checkWritablePath(b.path);
    if (why) problems.push(why);
  }
  return problems;
}

async function testProblems(deps: LoopDeps, blocks: FileBlock[]): Promise<string[]> {
  const problems: string[] = [];
  for (const b of blocks) {
    const rel = normalizeRelative(b.path);
    if (!isTestFile(rel)) continue;
    problems.push(...checkTestChange(rel, await deps.readBaseline(rel), b.content));
  }
  const written = new Set(blocks.map((b) => normalizeRelative(b.path)));
  for (const rel of written) {
    const expected = expectedTestPath(rel);
    if (expected === null || written.has(expected)) continue;
    if ((await readIfExists(path.join(deps.root, expected))) !== null) continue;
    problems.push(`${rel}: нет файла тестов ${expected}. Тесты обязательны, добавь его в ответ.`);
  }
  return problems;
}

function feedbackFor(results: CheckResult[]): string {
  const failed = results.filter((r) => !r.ok);
  return failed.map((r) => `Проверка "${r.name}" упала:\n${r.output}`).join('\n\n');
}

export async function runTask(initial: ChatMessage[], deps: LoopDeps): Promise<LoopResult> {
  const max = deps.maxAttempts ?? 5;
  const messages = [...initial];
  const log: AttemptLog[] = [];
  const originals = new Map<string, string | null>();
  const touched = new Set<string>();
  let lastAttempt: Record<string, string> = {};

  const rollback = async (): Promise<void> => {
    for (const [rel, original] of originals) {
      const abs = path.join(deps.root, rel);
      if (original === null) await fs.rm(abs, { force: true });
      else await fs.writeFile(abs, original, 'utf8');
    }
  };

  for (let attempt = 1; attempt <= max; attempt++) {
    const started = Date.now();
    const reply = await deps.chat(messages);
    const chatMs = Date.now() - started;
    messages.push({ role: 'assistant', content: reply });

    const blocks = parseFileBlocks(reply);
    if (blocks.length === 0) {
      const details = 'В ответе нет блоков <file path="...">...</file>.';
      log.push({ attempt, kind: 'no-blocks', details, chatMs });
      messages.push({ role: 'user', content: `${details} Верни файлы в нужном формате.` });
      continue;
    }

    lastAttempt = Object.fromEntries(blocks.map((b) => [normalizeRelative(b.path), b.content]));

    const problems = [...validate(blocks), ...(await testProblems(deps, blocks))];
    if (problems.length > 0) {
      const details = `Отклонено, ничего не записано:\n- ${problems.join('\n- ')}`;
      log.push({ attempt, kind: 'rejected', details, chatMs });
      messages.push({ role: 'user', content: `${details}\nИсправь и верни все файлы заново.` });
      continue;
    }

    for (const b of blocks) {
      const rel = normalizeRelative(b.path);
      const abs = path.join(deps.root, rel);
      if (!originals.has(rel)) originals.set(rel, await readIfExists(abs));
      await fs.mkdir(path.dirname(abs), { recursive: true });
      await fs.writeFile(abs, b.content, 'utf8');
      touched.add(rel);
    }

    const results = await deps.runChecks([...touched]);
    if (results.every((r) => r.ok) && results.length > 0) {
      log.push({ attempt, kind: 'green', details: results.map((r) => r.name).join(', '), chatMs });
      return { status: 'green', attempts: attempt, files: [...touched], log, lastAttempt: {} };
    }
    const details = feedbackFor(results);
    log.push({ attempt, kind: 'checks-failed', details, chatMs });
    messages.push({
      role: 'user',
      content: `${details}\nИсправь и верни все изменённые файлы заново.`,
    });
  }

  await rollback();
  return { status: 'failed', attempts: max, files: [], log, lastAttempt };
}
