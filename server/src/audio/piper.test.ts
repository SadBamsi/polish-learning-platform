import { describe, expect, it, vi } from 'vitest';
import type { ExecFn } from './piper.js';
import { createPiperSynthesizer } from './piper.js';

interface Call {
  file: string;
  args: string[];
  options: { timeout: number };
}

function createRecorder(): { exec: ExecFn; calls: Call[] } {
  const calls: Call[] = [];
  const exec: ExecFn = vi.fn(async (file, args, options) => {
    calls.push({ file, args: [...args], options: { ...options } });
  });
  return { exec, calls };
}

describe('createPiperSynthesizer', () => {
  it('обычный режим: точный порядок аргументов и таймаут 60000', async () => {
    const { exec, calls } = createRecorder();
    const synth = createPiperSynthesizer({
      pythonBin: '/repo/.venv/bin/python',
      modelPath: '/repo/data/voices/pl_PL-gosia-medium.onnx',
      exec,
    });

    await synth.synthesize({ text: 'Dzień dobry', outPath: '/tmp/out.wav', slow: false });

    expect(calls).toHaveLength(1);
    expect(calls[0]?.file).toBe('/repo/.venv/bin/python');
    expect(calls[0]?.args).toEqual([
      '-m',
      'piper',
      '-m',
      '/repo/data/voices/pl_PL-gosia-medium.onnx',
      '-f',
      '/tmp/out.wav',
      '--',
      'Dzień dobry',
    ]);
    expect(calls[0]?.options).toEqual({ timeout: 60_000 });
  });

  it('медленный режим: --length-scale 1.6 добавлен перед -f', async () => {
    const { exec, calls } = createRecorder();
    const synth = createPiperSynthesizer({
      pythonBin: 'python',
      modelPath: 'model.onnx',
      exec,
    });

    await synth.synthesize({ text: 'Cześć', outPath: '/tmp/slow.wav', slow: true });

    expect(calls[0]?.args).toEqual([
      '-m',
      'piper',
      '-m',
      'model.onnx',
      '--length-scale',
      '1.6',
      '-f',
      '/tmp/slow.wav',
      '--',
      'Cześć',
    ]);
  });

  it('своё значение slowLengthScale учитывается', async () => {
    const { exec, calls } = createRecorder();
    const synth = createPiperSynthesizer({
      pythonBin: 'python',
      modelPath: 'model.onnx',
      slowLengthScale: 1.8,
      exec,
    });

    await synth.synthesize({ text: 'Cześć', outPath: '/tmp/slow.wav', slow: true });

    expect(calls[0]?.args).toContain('1.8');
    expect(calls[0]?.args).not.toContain('1.6');
  });

  it('текст, начинающийся с "-", идёт после "--" отдельным аргументом', async () => {
    const { exec, calls } = createRecorder();
    const synth = createPiperSynthesizer({
      pythonBin: 'python',
      modelPath: 'model.onnx',
      exec,
    });

    await synth.synthesize({ text: '-slow please', outPath: '/tmp/out.wav', slow: false });

    const args = calls[0]?.args ?? [];
    expect(args[args.length - 1]).toBe('-slow please');
    expect(args[args.length - 2]).toBe('--');
    expect(args).not.toContain('-slow');
  });

  it('ошибка exec превращается в Error с текстом фразы и причиной', async () => {
    const exec: ExecFn = vi.fn(async () => {
      throw new Error('piper: model not found');
    });
    const synth = createPiperSynthesizer({
      pythonBin: 'python',
      modelPath: 'model.onnx',
      exec,
    });

    const request = { text: 'Dobranoc', outPath: '/tmp/out.wav', slow: false };
    await expect(synth.synthesize(request)).rejects.toThrow(/Dobranoc/);
    await expect(synth.synthesize(request)).rejects.toThrow(/piper: model not found/);
  });
});
