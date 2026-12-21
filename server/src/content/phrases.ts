import { readFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import type { AppDb } from '../db/db.js';
import { phrases } from '../db/schema.js';

/**
 * Одна запись курса: польская фраза, её перевод и тег.
 * `pl` и `ru` обязаны быть непустыми после trim, `tag` — непустой строкой.
 * Лишние поля в сырых данных молча отбрасываются.
 */
export const PhraseEntrySchema = z.object({
  pl: z.string().trim().min(1, 'pl не может быть пустой строкой'),
  ru: z.string().trim().min(1, 'ru не может быть пустой строкой'),
  tag: z.string().min(1, 'tag не может быть пустой строкой'),
});

export type PhraseEntry = z.infer<typeof PhraseEntrySchema>;

/** Итог идемпотентной синхронизации таблицы `phrases`. */
export interface SyncResult {
  added: number;
  updated: number;
  unchanged: number;
}

function describeError(error: z.ZodError): string {
  const byIndex = new Map<number, string[]>();
  for (const issue of error.issues) {
    const first = issue.path[0];
    const index = typeof first === 'number' ? first : -1;
    const field = issue.path.length > 1 ? String(issue.path[1]) : '(запись)';
    const list = byIndex.get(index);
    if (list) {
      list.push(`${field}: ${issue.message}`);
    } else {
      byIndex.set(index, [`${field}: ${issue.message}`]);
    }
  }

  const lines = [...byIndex.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, messages]) => `  - запись #${index}: ${messages.join('; ')}`);

  return ['Некорректные данные фраз:', ...lines].join('\n');
}

function findDuplicates(entries: readonly PhraseEntry[], key: 'pl' | 'ru'): string[] {
  const seen = new Set<string>();
  const reported = new Set<string>();
  const duplicates: string[] = [];
  for (const entry of entries) {
    const value = entry[key];
    if (seen.has(value)) {
      if (!reported.has(value)) {
        reported.add(value);
        duplicates.push(value);
      }
    } else {
      seen.add(value);
    }
  }
  return duplicates;
}

/**
 * Валидирует сырые данные (ожи JSON-массив записей) и возвращает список фраз
 * в исходном порядке. Бросает `Error` с перечислением проблемных записей.
 */
export function parsePhrases(raw: unknown): PhraseEntry[] {
  if (!Array.isArray(raw)) {
    throw new Error('Некорректные данные фраз: ожидался JSON-массив объектов { pl, ru, tag }');
  }

  const result = z.array(PhraseEntrySchema).safeParse(raw);
  if (!result.success) {
    throw new Error(describeError(result.error));
  }

  const entries = result.data;

  const duplicatePl = findDuplicates(entries, 'pl');
  if (duplicatePl.length > 0) {
    throw new Error(
      `Некорректные данные фраз: повторяющиеся значения pl: ${duplicatePl
        .map((value) => `"${value}"`)
        .join(', ')}`,
    );
  }

  const duplicateRu = findDuplicates(entries, 'ru');
  if (duplicateRu.length > 0) {
    throw new Error(
      `Некорректные данные фраз: повторяющиеся значения ru: ${duplicateRu
        .map((value) => `"${value}"`)
        .join(', ')}`,
    );
  }

  return entries;
}

/**
 * Идемпотентно синхронизирует таблицу `phrases` с массивом записей в одной
 * транзакции. Новые фразы вставляются в порядке массива, существующие —
 * обновляются только если изменились `ru` или `tag`. Прочие строки БД не
 * трогаются.
 */
export function syncPhrases(db: AppDb, entries: readonly PhraseEntry[]): SyncResult {
  return db.transaction((tx) => {
    const existing = tx.select().from(phrases).all();
    const byPl = new Map<string, (typeof existing)[number]>();
    for (const row of existing) {
      byPl.set(row.pl, row);
    }

    let added = 0;
    let updated = 0;
    let unchanged = 0;

    for (const entry of entries) {
      const found = byPl.get(entry.pl);
      if (!found) {
        tx.insert(phrases).values({ pl: entry.pl, ru: entry.ru, tag: entry.tag }).run();
        added += 1;
      } else if (found.ru !== entry.ru || found.tag !== entry.tag) {
        tx.update(phrases)
          .set({ ru: entry.ru, tag: entry.tag })
          .where(eq(phrases.id, found.id))
          .run();
        updated += 1;
      } else {
        unchanged += 1;
      }
    }

    return { added, updated, unchanged };
  });
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Читает файл с фразами, парсит JSON и валидирует содержимое.
 * Бросает `Error` с указанием пути, если файл не читается или JSON битый.
 */
export function loadPhrasesFile(path: string): PhraseEntry[] {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch (error) {
    throw new Error(`Не удалось прочитать файл фраз "${path}": ${reasonOf(error)}`);
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    throw new Error(`Некорректный JSON в файле фраз "${path}": ${reasonOf(error)}`);
  }

  return parsePhrases(raw);
}
