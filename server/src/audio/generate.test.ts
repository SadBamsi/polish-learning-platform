import { mkdtemp, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { asc } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createDb, migrateDb, type AppDbHandle } from '../db/db.js';
import { phrases } from '../db/schema.js';
import {
  audioFileNames,
  generateAudio,
  type GenerateOptions,
  type SynthesizeRequest,
  type Synthesizer,
} from './generate.js';

interface FakeSynth {
  synth: Synthesizer;
  calls: SynthesizeRequest[];
}

/** Синтезатор-заглушка: пишет несколько байт в `outPath`, считает вызовы. */
function createFakeSynth(behavior?: (request: SynthesizeRequest) => Promise<void>): FakeSynth {
  const calls: SynthesizeRequest[] = [];
  const synth: Synthesizer = {
    synthesize: async (request) => {
      calls.push(request);
      if (behavior) {
        await behavior(request);
        return;
      }
      await writeFile(request.outPath, 'RIFFfake');
    },
  };
  return { synth, calls };
}

describe('audioFileNames', () => {
  it('детерминирован, формат gosia/<16 hex>.wav и .slow.wav', () => {
    const a = audioFileNames('Dzień dobry', 'gosia');
    const b = audioFileNames('Dzień dobry', 'gosia');
    expect(a).toEqual(b);
    expect(a.normal).toMatch(/^gosia\/[0-9a-f]{16}\.wav$/);
    expect(a.slow).toMatch(/^gosia\/[0-9a-f]{16}\.slow\.wav$/);
  });

  it('разные фразы дают разные имена', () => {
    const a = audioFileNames('Cześć', 'gosia');
    const b = audioFileNames('Dzień dobry', 'gosia');
    expect(a.normal).not.toBe(b.normal);
    expect(a.slow).not.toBe(b.slow);
  });
});

describe('generateAudio', () => {
  let dir: string;
  let handle: AppDbHandle;
  let db: AppDbHandle['db'];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'audio-gen-'));
    handle = createDb(':memory:');
    db = handle.db;
    migrateDb(db);
  });

  afterEach(async () => {
    handle.close();
    await rm(dir, { recursive: true, force: true });
  });

  function seed(texts: string[]): void {
    for (const pl of texts) {
      db.insert(phrases)
        .values({ pl, ru: `ru:${pl}` })
        .run();
    }
  }

  function options(overrides: Partial<GenerateOptions> = {}): GenerateOptions {
    return { audioDir: dir, voice: 'gosia', ...overrides };
  }

  function rows() {
    return db.select().from(phrases).orderBy(asc(phrases.id)).all();
  }

  async function nonEmpty(path: string): Promise<boolean> {
    try {
      const info = await stat(path);
      return info.size > 0;
    } catch {
      return false;
    }
  }

  async function partFiles(): Promise<string[]> {
    const entries = await readdir(join(dir, 'gosia'));
    return entries.filter((name) => name.endsWith('.part.wav'));
  }

  it('первый запуск: 6 вызовов, 6 файлов, пути в БД', async () => {
    seed(['Ala', 'ma', 'kota']);
    const fake = createFakeSynth();

    const report = await generateAudio(db, fake.synth, options());

    expect(report).toEqual({ total: 3, generated: 3, skipped: 0, failed: [] });
    expect(fake.calls).toHaveLength(6);
    expect(fake.calls.filter((call) => call.slow)).toHaveLength(3);
    expect(fake.calls.filter((call) => !call.slow)).toHaveLength(3);

    for (const row of rows()) {
      const names = audioFileNames(row.pl, 'gosia');
      expect(row.audioPath).toBe(names.normal);
      expect(row.audioSlowPath).toBe(names.slow);
      expect(await nonEmpty(join(dir, names.normal))).toBe(true);
      expect(await nonEmpty(join(dir, names.slow))).toBe(true);
    }
    expect(await partFiles()).toEqual([]);
  });

  it('повторный запуск: skipped 3, синтезатор не вызывался', async () => {
    seed(['Ala', 'ma', 'kota']);
    const fake = createFakeSynth();

    await generateAudio(db, fake.synth, options());
    const before = fake.calls.length;
    const report = await generateAudio(db, fake.synth, options());

    expect(report).toEqual({ total: 3, generated: 0, skipped: 3, failed: [] });
    expect(fake.calls).toHaveLength(before);
  });

  it('force: true пересоздаёт оба файла', async () => {
    seed(['Ala', 'ma', 'kota']);
    const fake = createFakeSynth();

    await generateAudio(db, fake.synth, options());
    const report = await generateAudio(db, fake.synth, options({ force: true }));

    expect(report).toMatchObject({ generated: 3, skipped: 0, failed: [] });
    expect(fake.calls).toHaveLength(12);
  });

  it('пути в БД есть, файла нет → файл создаётся заново', async () => {
    seed(['Ala']);
    const fake = createFakeSynth();

    await generateAudio(db, fake.synth, options());
    expect(fake.calls).toHaveLength(2);

    const names = audioFileNames('Ala', 'gosia');
    await rm(join(dir, names.normal));

    const report = await generateAudio(db, fake.synth, options());

    expect(report).toMatchObject({ generated: 1, skipped: 0, failed: [] });
    expect(fake.calls).toHaveLength(3);
    expect(fake.calls[2]?.slow).toBe(false);
    expect(await nonEmpty(join(dir, names.normal))).toBe(true);
  });

  it('ошибка на одной фразе: остальные созданы, failed заполнен, .part.wav нет', async () => {
    seed(['Ala', 'ma', 'kota']);
    const fake = createFakeSynth(async (request) => {
      if (request.text === 'ma') {
        throw new Error('piper упал');
      }
      await writeFile(request.outPath, 'RIFFfake');
    });

    const report = await generateAudio(db, fake.synth, options());

    expect(report.total).toBe(3);
    expect(report.generated).toBe(2);
    expect(report.failed).toHaveLength(1);
    expect(report.failed[0]).toEqual({ id: 2, pl: 'ma', reason: 'piper упал' });

    const failedRow = rows().find((row) => row.pl === 'ma');
    expect(failedRow?.audioPath).toBeNull();
    expect(failedRow?.audioSlowPath).toBeNull();
    expect(await partFiles()).toEqual([]);
  });

  it('синтезатор «успешно» ничего не записал → фраза в failed', async () => {
    seed(['Ala']);
    const fake = createFakeSynth(async () => {
      // ничего не пишем
    });

    const report = await generateAudio(db, fake.synth, options());

    expect(report).toMatchObject({ total: 1, generated: 0, skipped: 0 });
    expect(report.failed).toHaveLength(1);
    expect(report.failed[0]?.pl).toBe('Ala');
    const row = rows()[0];
    expect(row?.audioPath).toBeNull();
    expect(row?.audioSlowPath).toBeNull();
    expect(await partFiles()).toEqual([]);
  });

  it('упал только медленный вариант: обычный остаётся, пути не записаны', async () => {
    seed(['Ala']);
    let slowAttempts = 0;
    const fake = createFakeSynth(async (request) => {
      if (request.slow) {
        slowAttempts += 1;
        if (slowAttempts === 1) {
          throw new Error('slow failed');
        }
      }
      await writeFile(request.outPath, 'RIFFfake');
    });

    const first = await generateAudio(db, fake.synth, options());
    expect(first.failed).toHaveLength(1);
    expect(first.failed[0]?.reason).toBe('slow failed');

    const names = audioFileNames('Ala', 'gosia');
    expect(await nonEmpty(join(dir, names.normal))).toBe(true);
    expect(await nonEmpty(join(dir, names.slow))).toBe(false);
    const row = rows()[0];
    expect(row?.audioPath).toBeNull();
    expect(row?.audioSlowPath).toBeNull();

    fake.calls.length = 0;
    const second = await generateAudio(db, fake.synth, options());

    expect(second).toMatchObject({ generated: 1, skipped: 0, failed: [] });
    expect(fake.calls).toHaveLength(1);
    expect(fake.calls[0]?.slow).toBe(true);
    expect(await nonEmpty(join(dir, names.slow))).toBe(true);
  });

  it('onProgress вызван по разу на фразу, done растёт, total верен', async () => {
    seed(['Ala', 'ma', 'kota']);
    const fake = createFakeSynth();
    const progress: [number, number][] = [];

    const report = await generateAudio(
      db,
      fake.synth,
      options({
        onProgress: (done, total) => {
          progress.push([done, total]);
        },
      }),
    );

    expect(progress).toEqual([
      [1, 3],
      [2, 3],
      [3, 3],
    ]);
    expect(report.total).toBe(3);
  });
});
