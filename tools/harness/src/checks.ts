import { spawn } from 'node:child_process';
import path from 'node:path';

export interface CheckResult {
  name: string;
  ok: boolean;
  output: string;
}

export type RunChecks = (changedFiles: string[]) => Promise<CheckResult[]>;

const MAX_OUTPUT = 6000;

export function truncateTail(s: string, max = MAX_OUTPUT): string {
  return s.length <= max ? s : `...[усечено]...\n${s.slice(-max)}`;
}

function run(
  name: string,
  root: string,
  bin: string,
  args: string[],
  timeoutMs: number,
): Promise<CheckResult> {
  return new Promise((resolve) => {
    const child = spawn(path.join(root, 'node_modules', '.bin', bin), args, {
      cwd: root,
      env: { ...process.env, FORCE_COLOR: '0', CI: '1' },
    });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out += d.toString()));
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      out += `\n[таймаут ${timeoutMs} мс]`;
    }, timeoutMs);
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ name, ok: false, output: `не удалось запустить ${bin}: ${e.message}` });
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      resolve({ name, ok: code === 0, output: truncateTail(out.trim()) });
    });
  });
}

/** Последовательность проверок. Остановка на первой упавшей, чтобы не засорять ответ модели. */
export function createRunChecks(root: string, timeoutMs = 300_000): RunChecks {
  return async (files) => {
    const results: CheckResult[] = [];
    const codeFiles = files.filter((f) => /\.(?:[cm]?[jt]sx?|json|md|css|html)$/.test(f));
    const lintable = files.filter((f) => /\.[cm]?[jt]sx?$/.test(f));
    const steps: Array<() => Promise<CheckResult>> = [
      () => run('prettier', root, 'prettier', ['--write', ...codeFiles], timeoutMs),
      () => run('eslint', root, 'eslint', ['--fix', ...lintable], timeoutMs),
      () => run('tsc', root, 'tsc', ['--noEmit', '-p', 'tsconfig.json'], timeoutMs),
      () => run('vitest', root, 'vitest', ['run'], timeoutMs),
    ];
    for (const step of steps) {
      const r = await step();
      results.push(r);
      if (!r.ok) break;
    }
    return results;
  };
}
