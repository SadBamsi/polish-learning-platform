import { createHash } from 'node:crypto';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { asc, eq } from 'drizzle-orm';
import type { AppDb } from '../db/db.js';
import { phrases } from '../db/schema.js';

export interface SynthesizeRequest {
  text: string;
  outPath: string;
  slow: boolean;
}

export interface Synthesizer {
  synthesize(request: SynthesizeRequest): Promise<void>;
}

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

/**
 * Имена файлов для фразы: `<voice>/<16 hex>.wav` и `<voice>/<16 hex>.slow.wav`.
 * Пути относительные, разделитель — `/` (именно они пишутся в БД).
 */
export function audioFileNames(pl: string, voice: string): { normal: string; slow: string } {
  const h = createHash('sha256').update(pl, 'utf8').digest('hex').slice(0, 16);
  return {
    normal: `${voice}/${h}.wav`,
    slow: `${voice}/${h}.slow.wav`,
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Размер файла; 0, если файла нет или он недоступен. */
async function fileSize(path: string): Promise<number> {
  try {
    const info = await stat(path);
    return info.size;
  } catch {
    return 0;
  }
}

/**
 * Синтез во временный файл `<итоговый>.part.wav` с атомарным переносом в итоговый.
 * При любой ошибке временный файл удаляется.
 */
async function synthesizeFile(synth: Synthesizer, request: SynthesizeRequest): Promise<void> {
  const partPath = `${request.outPath}.part.wav`;
  await mkdir(dirname(request.outPath), { recursive: true });
  try {
    await synth.synthesize({ ...request, outPath: partPath });
    if ((await fileSize(partPath)) === 0) {
      throw new Error(`Синтезатор не создал файл: ${request.outPath}`);
    }
    await rename(partPath, request.outPath);
  } catch (error) {
    await rm(partPath, { force: true });
    throw error;
  }
}

/**
 * Генерирует аудио для всех фраз (последовательно, по возрастанию `id`).
 * Ошибка одной фразы не прерывает запуск.
 */
export async function generateAudio(
  db: AppDb,
  synth: Synthesizer,
  options: GenerateOptions,
): Promise<GenerateReport> {
  const rows = db.select().from(phrases).orderBy(asc(phrases.id)).all();
  const total = rows.length;
  const report: GenerateReport = { total, generated: 0, skipped: 0, failed: [] };

  let done = 0;
  for (const row of rows) {
    const names = audioFileNames(row.pl, options.voice);
    const normalPath = join(options.audioDir, names.normal);
    const slowPath = join(options.audioDir, names.slow);

    const normalMissing = (await fileSize(normalPath)) === 0;
    const slowMissing = (await fileSize(slowPath)) === 0;
    const dbOk = row.audioPath === names.normal && row.audioSlowPath === names.slow;
    const needNormal = options.force === true || normalMissing;
    const needSlow = options.force === true || slowMissing;

    if (!needNormal && !needSlow && dbOk) {
      report.skipped += 1;
      done += 1;
      options.onProgress?.(done, total);
      continue;
    }

    try {
      if (needNormal) {
        await synthesizeFile(synth, { text: row.pl, outPath: normalPath, slow: false });
      }
      if (needSlow) {
        await synthesizeFile(synth, { text: row.pl, outPath: slowPath, slow: true });
      }
      if ((await fileSize(normalPath)) === 0 || (await fileSize(slowPath)) === 0) {
        throw new Error(`Аудио не создано для фразы: ${row.pl}`);
      }
      db.update(phrases)
        .set({ audioPath: names.normal, audioSlowPath: names.slow })
        .where(eq(phrases.id, row.id))
        .run();
      report.generated += 1;
    } catch (error) {
      report.failed.push({ id: row.id, pl: row.pl, reason: errorMessage(error) });
    }

    done += 1;
    options.onProgress?.(done, total);
  }

  return report;
}
