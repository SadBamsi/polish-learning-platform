import { existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, describe, expect, it } from 'vitest';
import { createDb, migrateDb, type AppSqlite } from './db.js';
import { cards, phrases, reviews } from './schema.js';

const cleanups: Array<() => void> = [];

afterEach(() => {
  while (cleanups.length > 0) {
    const cleanup = cleanups.pop();
    cleanup?.();
  }
});

function tableNames(sqlite: AppSqlite): string[] {
  const rows = sqlite
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
    .all() as Array<{
    name: string;
  }>;
  return rows.map((row: { name: string }) => row.name);
}

function pragmaValue(sqlite: AppSqlite, name: string): number | undefined {
  const rows = sqlite.prepare(`PRAGMA ${name}`).all() as Array<Record<string, number>>;
  return rows[0]?.[name.toLowerCase()];
}

function openMigrated(): ReturnType<typeof createDb> {
  const ctx = createDb(':memory:');
  migrateDb(ctx.db);
  cleanups.push(ctx.close);
  return ctx;
}

describe('createDb + migrateDb', () => {
  it('1. создаёт три таблицы на пустой БД', () => {
    const { db, sqlite } = openMigrated();

    const names = tableNames(sqlite);
    expect(names).toContain('phrases');
    expect(names).toContain('cards');
    expect(names).toContain('reviews');

    expect(db.select().from(phrases).all()).toEqual([]);
    expect(db.select().from(cards).all()).toEqual([]);
    expect(db.select().from(reviews).all()).toEqual([]);
  });

  it('2. включает внешние ключи: карточка с чужим phraseId не вставляется', () => {
    const { db, sqlite } = openMigrated();

    expect(pragmaValue(sqlite, 'foreign_keys')).toBe(1);

    expect(() =>
      db
        .insert(cards)
        .values({ phraseId: 999, kind: 'listen_choose', due: new Date(0) })
        .run(),
    ).toThrow();

    expect(db.select().from(cards).all()).toEqual([]);

    // при существующем phraseId вставка работает
    db.insert(phrases).values({ pl: 'fk', ru: 'внешний ключ' }).run();
    expect(() =>
      db
        .insert(cards)
        .values({ phraseId: 1, kind: 'listen_choose', due: new Date(0) })
        .run(),
    ).not.toThrow();
    expect(db.select().from(cards).all()).toHaveLength(1);
  });

  it('3. каскадно удаляет карточки фразы и повторения карточки', () => {
    const { db } = openMigrated();

    const [phrase] = db.insert(phrases).values({ pl: 'hello', ru: 'привет' }).returning().all();
    expect(phrase?.id).toBeDefined();

    const phraseId = phrase!.id;
    const insertedCards = db
      .insert(cards)
      .values([
        { phraseId, kind: 'listen_choose', due: new Date(1_700_000_000_000) },
        { phraseId, kind: 'listen_type', due: new Date(1_700_000_001_000) },
      ])
      .returning()
      .all();
    expect(insertedCards).toHaveLength(2);

    const [firstCard, secondCard] = insertedCards;
    db.insert(reviews)
      .values([
        { cardId: firstCard!.id, rating: 3, reviewedAt: new Date(1_700_000_000_500) },
        { cardId: secondCard!.id, rating: 4, reviewedAt: new Date(1_700_000_001_500) },
      ])
      .run();
    expect(db.select().from(reviews).all()).toHaveLength(2);

    db.delete(phrases).where(eq(phrases.id, phraseId)).run();

    expect(db.select().from(cards).all()).toEqual([]);
    expect(db.select().from(reviews).all()).toEqual([]);
  });

  it('4. бросает ошибку на нарушении уникальности', () => {
    const { db } = openMigrated();

    db.insert(phrases).values({ pl: 'unique-pl', ru: 'один' }).run();
    expect(() => db.insert(phrases).values({ pl: 'unique-pl', ru: 'два' }).run()).toThrow();

    const [phrase] = db.select().from(phrases).all();
    expect(phrase?.pl).toBe('unique-pl');

    db.insert(cards)
      .values({ phraseId: phrase!.id, kind: 'listen_choose', due: new Date(0) })
      .run();
    expect(() =>
      db
        .insert(cards)
        .values({ phraseId: phrase!.id, kind: 'listen_choose', due: new Date(0) })
        .run(),
    ).toThrow();

    // другой kind той же фразы допустим
    expect(() =>
      db
        .insert(cards)
        .values({ phraseId: phrase!.id, kind: 'listen_type', due: new Date(0) })
        .run(),
    ).not.toThrow();
    expect(db.select().from(cards).all()).toHaveLength(2);
  });

  it('5. создаёт каталог для файловой БД', () => {
    const root = join(tmpdir(), `plp-t2b-${process.pid}-${Math.random().toString(36).slice(2)}`);
    const dir = join(root, 'nested');

    try {
      expect(existsSync(dir)).toBe(false);

      const { db, sqlite } = createDb(join(dir, 'app.sqlite'));
      cleanups.push(() => sqlite.close());
      migrateDb(db);

      expect(existsSync(dir)).toBe(true);
      expect(existsSync(join(dir, 'app.sqlite'))).toBe(true);
      expect(tableNames(sqlite)).toEqual(expect.arrayContaining(['phrases', 'cards', 'reviews']));

      db.insert(phrases).values({ pl: 'file', ru: 'файл' }).run();
      expect(db.select().from(phrases).all()).toHaveLength(1);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it('6. повторный вызов migrateDb ничего не ломает', () => {
    const { db } = openMigrated();

    db.insert(phrases).values({ pl: 'twice', ru: 'дважды' }).run();

    expect(() => migrateDb(db)).not.toThrow();
    expect(() => migrateDb(db)).not.toThrow();

    db.insert(cards)
      .values({ phraseId: 1, kind: 'listen_type', due: new Date(1_700_000_000_000) })
      .run();
    db.insert(reviews)
      .values({ cardId: 1, rating: 5, reviewedAt: new Date(1_700_000_000_000) })
      .run();

    expect(db.select().from(phrases).all()).toHaveLength(1);
    expect(db.select().from(cards).all()).toHaveLength(1);
    expect(db.select().from(reviews).all()).toHaveLength(1);
  });
});

describe('вставка и выборка по таблицам', () => {
  it('phrases: вставка и выборка', () => {
    const { db } = openMigrated();

    const inserted = db
      .insert(phrases)
      .values([
        { pl: 'alpha', ru: 'альфа', tag: 'greek' },
        { pl: 'beta', ru: 'бета', audioPath: 'a.mp3', audioSlowPath: 's.mp3' },
      ])
      .returning()
      .all();

    expect(inserted).toHaveLength(2);
    expect(inserted[0]?.id).toBe(1);
    expect(inserted[1]?.id).toBe(2);

    const all = db.select().from(phrases).all();
    expect(all).toHaveLength(2);
    expect(all[0]).toMatchObject({ id: 1, pl: 'alpha', ru: 'альфа', tag: 'greek' });
    expect(all[1]).toMatchObject({ pl: 'beta', audioPath: 'a.mp3', audioSlowPath: 's.mp3' });

    const [found] = db.select().from(phrases).where(eq(phrases.pl, 'beta')).all();
    expect(found?.id).toBe(2);
  });

  it('cards: вставка и выборка, due — Date с тем же временем', () => {
    const { db } = openMigrated();

    db.insert(phrases).values({ pl: 'gamma', ru: 'гамма' }).run();

    const due = new Date('2024-01-02T03:04:05.678Z');
    const lastReview = new Date('2023-12-31T23:59:59.999Z');

    const inserted = db
      .insert(cards)
      .values({
        phraseId: 1,
        kind: 'listen_choose',
        due,
        stability: 1.5,
        difficulty: 2.5,
        reps: 7,
        lapses: 1,
        state: 2,
        lastReview,
      })
      .returning()
      .all();

    expect(inserted).toHaveLength(1);
    expect(inserted[0]?.id).toBe(1);

    const [row] = db.select().from(cards).all();
    expect(row?.id).toBe(1);
    expect(row?.phraseId).toBe(1);
    expect(row?.kind).toBe('listen_choose');
    expect(row?.due).toBeInstanceOf(Date);
    expect((row?.due as Date).getTime()).toBe(due.getTime());
    expect(row?.lastReview).toBeInstanceOf(Date);
    expect((row?.lastReview as Date).getTime()).toBe(lastReview.getTime());
    expect(row?.stability).toBe(1.5);
    expect(row?.difficulty).toBe(2.5);
    expect(row?.reps).toBe(7);
    expect(row?.lapses).toBe(1);
    expect(row?.state).toBe(2);

    const [byPhrase] = db.select().from(cards).where(eq(cards.phraseId, 1)).all();
    expect(byPhrase?.id).toBe(1);
  });

  it('reviews: вставка и выборка, reviewedAt — Date с тем же временем', () => {
    const { db } = openMigrated();

    db.insert(phrases).values({ pl: 'delta', ru: 'дельта' }).run();
    db.insert(cards)
      .values({ phraseId: 1, kind: 'listen_type', due: new Date(0) })
      .run();

    const reviewedAt = new Date('2025-06-07T08:09:10.111Z');

    const inserted = db
      .insert(reviews)
      .values([
        { cardId: 1, rating: 1, reviewedAt },
        { cardId: 1, rating: 4, reviewedAt: new Date(reviewedAt.getTime() + 1000) },
      ])
      .returning()
      .all();

    expect(inserted).toHaveLength(2);
    const ids: number[] = inserted.map((row: { id: number }) => row.id);
    expect(ids).toEqual([1, 2]);

    const all = db.select().from(reviews).all();
    expect(all).toHaveLength(2);
    expect(all[0]?.cardId).toBe(1);
    expect(all[0]?.rating).toBe(1);
    expect(all[0]?.reviewedAt).toBeInstanceOf(Date);
    expect((all[0]?.reviewedAt as Date).getTime()).toBe(reviewedAt.getTime());
    expect((all[1]?.reviewedAt as Date).getTime()).toBe(reviewedAt.getTime() + 1000);

    const [byCard] = db.select().from(reviews).where(eq(reviews.cardId, 1)).all();
    expect(byCard?.id).toBe(1);
  });
});
