import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createDb, migrateDb, type AppDb } from '../db/db.js';
import { phrases } from '../db/schema.js';
import { loadPhrasesFile, parsePhrases, syncPhrases, type PhraseEntry } from './phrases.js';

function withDb<T>(fn: (db: AppDb) => T): T {
  const handle = createDb(':memory:');
  try {
    migrateDb(handle.db);
    return fn(handle.db);
  } finally {
    handle.close();
  }
}

function entry(pl: string, ru: string, tag = 'general'): PhraseEntry {
  return { pl, ru, tag };
}

const SAMPLE: readonly PhraseEntry[] = [
  entry('dzień dobry', 'доброе утро', 'greetings'),
  entry('dziękuję', 'спасибо', 'basic'),
  entry('do widzenia', 'до свидания', 'greetings'),
];

describe('parsePhrases', () => {
  it('пропускает корректный массив и отбрасывает лишние поля', () => {
    const parsed = parsePhrases([
      { pl: 'dzień dobry', ru: 'доброе утро', tag: 'greetings' },
      { pl: '  dziękuję  ', ru: '  спасибо  ', tag: 'basic', extra: 42 },
    ]);

    expect(parsed).toEqual([
      { pl: 'dzień dobry', ru: 'доброе утро', tag: 'greetings' },
      { pl: 'dziękuję', ru: 'спасибо', tag: 'basic' },
    ]);
  });

  it('бросает ошибку для пустой pl', () => {
    expect(() => parsePhrases([entry('', 'перевод')])).toThrow(/pl/);
  });

  it('бросает ошибку для пустой ru', () => {
    expect(() => parsePhrases([entry('dzień dobry', '   ')])).toThrowError(/ru/);
  });

  it('бросает ошибку для пустого tag', () => {
    expect(() => parsePhrases([entry('dzień dobry', 'перевод', '')])).toThrow(/tag/);
  });

  it('бросает ошибку, если данные не массив', () => {
    expect(() => parsePhrases({ pl: 'dzień dobry' })).toThrow(/массив/i);
    expect(() => parsePhrases(null)).toThrow(Error);
  });

  it('указывает индекс проблемной записи', () => {
    expect(() => parsePhrases([entry('ok', 'перевод'), entry('', 'перевод')])).toThrow(/#1/);
  });

  it('бросает ошибку при повторе pl с названием значения', () => {
    expect(() =>
      parsePhrases([entry('dzień dobry', 'один'), entry('dzień dobry', 'два')]),
    ).toThrowError(/dzień dobry/);
  });

  it('бросает ошибку при повторе ru с названием значения', () => {
    expect(() => parsePhrases([entry('raz', 'спасибо'), entry('dwa', 'спасибо')])).toThrowError(
      /спасибо/,
    );
  });
});

describe('syncPhrases', () => {
  it('на пустой БД добавляет все фразы, id идут по порядку массива', () => {
    withDb((db) => {
      const result = syncPhrases(db, SAMPLE);
      expect(result).toEqual({ added: 3, updated: 0, unchanged: 0 });

      const rows = db.select().from(phrases).all();
      expect(rows.map((row) => row.id)).toEqual([1, 2, 3]);
      expect(rows.map((row) => row.pl)).toEqual(SAMPLE.map((item) => item.pl));
      expect(rows.map((row) => row.ru)).toEqual(SAMPLE.map((item) => item.ru));
      expect(rows.map((row) => row.tag)).toEqual(SAMPLE.map((item) => item.tag));
    });
  });

  it('повторный вызов ничего не меняет', () => {
    withDb((db) => {
      syncPhrases(db, SAMPLE);
      const result = syncPhrases(db, SAMPLE);
      expect(result).toEqual({ added: 0, updated: 0, unchanged: 3 });
      expect(db.select().from(phrases).all()).toHaveLength(3);
    });
  });

  it('обновляет ru и tag, сохраняя id и audioPath', () => {
    withDb((db) => {
      syncPhrases(db, SAMPLE);
      db.update(phrases)
        .set({ audioPath: '/audio/1.mp3', audioSlowPath: '/audio/1-slow.mp3' })
        .where(eq(phrases.id, 1))
        .run();

      const result = syncPhrases(db, [
        { pl: 'dzień dobry', ru: 'новое утро', tag: 'new' },
        SAMPLE[1]!,
        SAMPLE[2]!,
      ]);
      expect(result).toEqual({ added: 0, updated: 1, unchanged: 2 });

      const rows = db.select().from(phrases).all();
      expect(rows).toHaveLength(3);
      expect(rows[0]!.id).toBe(1);
      expect(rows[0]!.audioPath).toBe('/audio/1.mp3');
      expect(rows[0]!.audioSlowPath).toBe('/audio/1-slow.mp3');
      expect(rows[0]!.ru).toBe('новое утро');
      expect(rows[0]!.tag).toBe('new');
    });
  });

  it('новая фраза получает следующий id, исчезнувшая остаётся в БД', () => {
    withDb((db) => {
      syncPhrases(db, SAMPLE);

      const result = syncPhrases(db, [SAMPLE[0]!, SAMPLE[1]!, entry('nowa fraza', 'новая фраза')]);
      expect(result).toEqual({ added: 1, updated: 0, unchanged: 2 });

      const rows = db.select().from(phrases).all();
      expect(rows).toHaveLength(4);
      expect(rows.map((row) => row.id)).toEqual([1, 2, 3, 4]);
      expect(rows.map((row) => row.pl)).toContain('do widzenia');
      expect(rows[3]!.pl).toBe('nowa fraza');
    });
  });
});

describe('loadPhrasesFile', () => {
  it('читает корректный файл', () => {
    const dir = mkdtempSync(join(tmpdir(), 'phrases-ok-'));
    const file = join(dir, 'phrases.json');
    try {
      writeFileSync(file, JSON.stringify(SAMPLE), 'utf8');
      expect(loadPhrasesFile(file)).toEqual(SAMPLE);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('на битый JSON бросает ошибку с путём к файлу', () => {
    const dir = mkdtempSync(join(tmpdir(), 'phrases-bad-'));
    const file = join(dir, 'phrases.json');
    try {
      writeFileSync(file, '{ не json', 'utf8');
      expect(() => loadPhrasesFile(file)).toThrowError(
        new RegExp(file.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')),
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('content/phrases.json', () => {
  it('содержит валидный курс и синхронизируется в БД', () => {
    const path = fileURLToPath(new URL('../../../content/phrases.json', import.meta.url));
    const entries = loadPhrasesFile(path);

    expect(entries.length).toBeGreaterThanOrEqual(100);
    for (const item of entries) {
      expect(item.pl).not.toMatch(/\d/);
      expect(item.pl.length).toBeGreaterThan(0);
      expect(item.ru.length).toBeGreaterThan(0);
      expect(item.tag.length).toBeGreaterThan(0);
    }

    const tags = new Set(entries.map((item) => item.tag));
    expect(tags.size).toBeGreaterThanOrEqual(1);

    withDb((db) => {
      const result = syncPhrases(db, entries);
      expect(result).toEqual({ added: entries.length, updated: 0, unchanged: 0 });
      expect(db.select().from(phrases).all()).toHaveLength(entries.length);
      expect(syncPhrases(db, entries)).toEqual({ added: 0, updated: 0, unchanged: entries.length });
    });
  });
});
