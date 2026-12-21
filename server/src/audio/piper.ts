import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Synthesizer } from './generate.js';

export type ExecFn = (file: string, args: string[], options: { timeout: number }) => Promise<void>;

export interface PiperOptions {
  pythonBin: string;
  modelPath: string;
  slowLengthScale?: number;
  exec?: ExecFn;
}

const TIMEOUT_MS = 60_000;
const DEFAULT_SLOW_LENGTH_SCALE = 1.6;

type ExecFileAsync = (
  file: string,
  args: readonly string[],
  options: { timeout: number },
) => Promise<{ stdout: string; stderr: string }>;

const execFileAsync = promisify(execFile) as ExecFileAsync;

/** Exec по умолчанию: без оболочки, с таймаутом. */
const defaultExec: ExecFn = async (file, args, options) => {
  await execFileAsync(file, args, { timeout: options.timeout });
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Синтезатор на основе Piper:
 * `python -m piper -m МОДЕЛЬ [--length-scale N] -f ВЫХОД.wav -- 'текст'`.
 */
export function createPiperSynthesizer(options: PiperOptions): Synthesizer {
  const exec = options.exec ?? defaultExec;
  const slowLengthScale = options.slowLengthScale ?? DEFAULT_SLOW_LENGTH_SCALE;

  return {
    async synthesize(request) {
      const args: string[] = ['-m', 'piper', '-m', options.modelPath];
      if (request.slow) {
        args.push('--length-scale', String(slowLengthScale));
      }
      args.push('-f', request.outPath, '--', request.text);

      try {
        await exec(options.pythonBin, args, { timeout: TIMEOUT_MS });
      } catch (error) {
        throw new Error(`Не удалось синтезировать фразу «${request.text}»: ${errorMessage(error)}`);
      }
    },
  };
}
