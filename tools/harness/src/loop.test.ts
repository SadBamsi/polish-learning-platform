import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type CheckResult } from './checks.js';
import { runTask, type LoopDeps } from './loop.js';
import { type ChatMessage } from './ollama.js';

let root: string;
beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'harness-'));
});
afterEach(async () => {
  await fs.rm(root, { recursive: true, force: true });
});

const file = (p: string, c: string): string => `<file path="${p}">\n${c}\n</file>`;
const green: CheckResult[] = [{ name: 'vitest', ok: true, output: '' }];
const red: CheckResult[] = [{ name: 'tsc', ok: false, output: 'error TS2322' }];

function deps(replies: string[], checks: CheckResult[][], seen: ChatMessage[][] = []): LoopDeps {
  let i = 0;
  let j = 0;
  return {
    root,
    maxAttempts: 3,
    readBaseline: async () => null,
    chat: async (m) => {
      seen.push(m.map((x) => ({ ...x })));
      return replies[Math.min(i++, replies.length - 1)] as string;
    },
    runChecks: async () => checks[Math.min(j++, checks.length - 1)] as CheckResult[],
  };
}

describe('runTask', () => {
  it('зелёный результат с первой попытки', async () => {
    const r = await runTask([], deps([file('src/a.ts', 'export const a = 1;')], [green]));
    expect(r.status).toBe('green');
    expect(r.attempts).toBe(1);
    expect(await fs.readFile(path.join(root, 'src/a.ts'), 'utf8')).toContain('a = 1');
  });

  it('передаёт модели вывод упавшей проверки и успокаивается на второй попытке', async () => {
    const seen: ChatMessage[][] = [];
    const r = await runTask([], deps([file('a.ts', 'x'), file('a.ts', 'y')], [red, green], seen));
    expect(r.status).toBe('green');
    expect(r.attempts).toBe(2);
    expect(seen[1]?.at(-1)?.content).toContain('error TS2322');
  });

  it('отклоняет защищённый файл и ничего не пишет', async () => {
    const r = await runTask(
      [],
      deps([`${file('ok.ts', 'x')}\n${file('tsconfig.json', '{}')}`], [green]),
    );
    expect(r.status).toBe('failed');
    expect(r.log.every((l) => l.kind === 'rejected')).toBe(true);
    await expect(fs.access(path.join(root, 'ok.ts'))).rejects.toThrow();
  });

  it('отклоняет ослабление теста относительно baseline', async () => {
    const d = deps([file('a.test.ts', "it('a', () => {});")], [green]);
    d.readBaseline = async () => "it('a', () => { expect(1).toBe(1); });\nit('b', () => {});";
    const r = await runTask([], d);
    expect(r.status).toBe('failed');
    expect(r.log[0]?.details).toMatch(/уменьшилось/);
  });

  it('отклоняет исходник без файла тестов и принимает с тестами', async () => {
    const src = file('server/src/a.ts', 'export const a = 1;');
    const test = file('server/src/a.test.ts', "it('a', () => {});");
    const seen: ChatMessage[][] = [];
    const r = await runTask([], deps([src, `${src}\n${test}`], [green], seen));
    expect(r.status).toBe('green');
    expect(r.attempts).toBe(2);
    expect(r.log[0]?.kind).toBe('rejected');
    expect(r.log[0]?.details).toContain('server/src/a.test.ts');
  });

  it('просит формат, если блоков нет', async () => {
    const r = await runTask([], deps(['вот ответ без файлов'], [green]));
    expect(r.status).toBe('failed');
    expect(r.log[0]?.kind).toBe('no-blocks');
  });

  it('после лимита откатывает изменения и восстанавливает исходные файлы', async () => {
    await fs.writeFile(path.join(root, 'keep.ts'), 'original', 'utf8');
    const r = await runTask(
      [],
      deps([`${file('keep.ts', 'changed')}\n${file('new.ts', 'n')}`], [red]),
    );
    expect(r.status).toBe('failed');
    expect(r.attempts).toBe(3);
    expect(await fs.readFile(path.join(root, 'keep.ts'), 'utf8')).toBe('original');
    await expect(fs.access(path.join(root, 'new.ts'))).rejects.toThrow();
  });

  it('при провале возвращает файлы последней попытки для разбора', async () => {
    const r = await runTask([], deps([file('a.ts', 'last')], [red]));
    expect(r.status).toBe('failed');
    expect(r.lastAttempt['a.ts']).toBe('last\n');
  });
});
