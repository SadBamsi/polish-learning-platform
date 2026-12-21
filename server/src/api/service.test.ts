import { describe, expect, it, beforeAll, beforeEach, afterEach } from 'vitest';
import { asc, eq } from 'drizzle-orm';
import {
  CARD_KINDS as SHARED_CARD_KINDS,
  PhraseDtoSchema,
  QueueItemSchema,
  ReviewResponseSchema,
  type CardKind,
  type Rating,
} from '@plp/shared';
import { createDb, migrateDb, type AppDbHandle } from '../db/db.js';
import { CARD_KINDS, cards, phrases, reviews } from '../db/schema.js';
import { createSrs, type Srs } from '../srs/scheduler.js';
import { ensureCards, getQueue, listPhrases, submitReview } from './service.js';

const NOW = new Date('2026-01-01T10:00:00.000Z');

const PHRASES = [
  { pl: 'dzień dobry', ru: 'добрый день', audioPath: null, audioSlowPath: null, tag: 'greet' },
  { pl: 'dziękuję', ru: 'спасибо', audioPath: null, audioSlowPath: null, tag: 'greet' },
  { pl: 'do widzenia', ru: 'до свидания', audioPath: null, audioSlowPath: null, tag: 'greet' },
];

let srs: Srs;
let handle: AppDbHandle;
let seedCounter = 0;

beforeAll(async () => {
  srs = await createSrs();
});

beforeEach(() => {
  handle = createDb(':memory:');
  migrateDb(handle.db);
  seedCounter = 0;
});

afterEach(() => {
  handle.close();
});

/**
 * Вставляет первые `count` фраз. `pl` уникальны (у `phrases.pl` есть
 * уникальный индекс), поэтому к каждому набору добавляется префикс.
 */
function seed(count: number): void {
  seedCounter += 1;
  const prefix = `b${String(seedCounter)}-`;
  handle.db
    .insert(phrases)
    .values(PHRASES.slice(0, count).map((row) => ({ ...row, pl: prefix + row.pl })))
    .run();
}

function allCards() {
  return handle.db.select().from(cards).all();
}

function allReviews() {
  return handle.db.select().from(reviews).all();
}

describe('ensureCards', () => {
  it('создаёт по карточке на каждый вид для каждой фразы, повторно — 0', () => {
    seed(3);
    expect(ensureCards(handle.db, srs, NOW)).toBe(6);
    expect(allCards()).toHaveLength(6);
    expect(ensureCards(handle.db, srs, NOW)).toBe(0);
    expect(allCards()).toHaveLength(6);

    seed(1);
    expect(ensureCards(handle.db, srs, NOW)).toBe(2);
    expect(allCards()).toHaveLength(8);
  });

  it('начальное состояние карточки берётся из srs.newCardState', () => {
    seed(1);
    ensureCards(handle.db, srs, NOW);
    const expected = srs.newCardState(NOW);
    const row = allCards()[0]!;
    expect(row.due.getTime()).toBe(expected.due.getTime());
    expect(row.state).toBe(expected.state);
    expect(row.reps).toBe(0);
    expect(row.lapses).toBe(0);
    expect(row.lastReview).toBeNull();
  });

  it('порядок новых карточек повторяет порядок фраз по id, а не алфавитный по pl', () => {
    // Алфавитный порядок `pl` ('Dziękuję', 'Proszę', 'Tak') не совпадает
    // с порядком `id` фраз.
    handle.db
      .insert(phrases)
      .values([
        { pl: 'Tak', ru: 'да', audioPath: null, audioSlowPath: null, tag: 'core' },
        { pl: 'Proszę', ru: 'пожалуйста', audioPath: null, audioSlowPath: null, tag: 'core' },
        { pl: 'Dziękuję', ru: 'спасибо', audioPath: null, audioSlowPath: null, tag: 'core' },
      ])
      .run();

    expect(ensureCards(handle.db, srs, NOW)).toBe(6);

    const rows = handle.db.select().from(cards).orderBy(asc(cards.id)).all();
    expect(rows).toHaveLength(6);

    const phraseIds = rows.map((row) => row.phraseId);
    expect(phraseIds).toEqual([...phraseIds].sort((a, b) => a - b));
    expect([...new Set(phraseIds)]).toEqual([1, 2, 3]);

    // Для каждой фразы подряд идут оба вида из CARD_KINDS.
    for (const phraseId of [1, 2, 3]) {
      const kinds = rows.filter((row) => row.phraseId === phraseId).map((row) => row.kind);
      expect(kinds).toEqual([...CARD_KINDS]);
    }

    // При одинаковом `due` очередь отдаёт cardId по возрастанию.
    handle.db.update(cards).set({ due: NOW }).run();
    const queue = getQueue(handle.db, { now: NOW, limit: 100, random: () => 0 });
    expect(queue.map((item) => item.cardId)).toEqual(
      [...queue.map((item) => item.cardId)].sort((a, b) => a - b),
    );
  });
});

describe('getQueue', () => {
  it('возвращает все карточки и учитывает limit и kind', () => {
    seed(3);
    ensureCards(handle.db, srs, NOW);

    const all = getQueue(handle.db, { now: NOW, limit: 100, random: () => 0 });
    expect(all).toHaveLength(6);
    for (const item of all) {
      expect(QueueItemSchema.parse(item)).toEqual(item);
    }

    const limited = getQueue(handle.db, { now: NOW, limit: 2, random: () => 0 });
    expect(limited).toHaveLength(2);

    const choose = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_choose' satisfies CardKind,
      random: () => 0,
    });
    expect(choose).toHaveLength(3);
    expect(choose.every((item) => item.kind === 'listen_choose')).toBe(true);

    const typed = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_type',
      random: () => 0,
    });
    expect(typed).toHaveLength(3);
    expect(typed.every((item) => item.kind === 'listen_type')).toBe(true);
  });

  it('не отдаёт карточки со сроком в будущем и сортирует по due, затем id', () => {
    seed(3);
    ensureCards(handle.db, srs, NOW);

    const future = new Date(NOW.getTime() + 60 * 60 * 1000);
    const rows = allCards();
    const last = rows[rows.length - 1]!;
    handle.db.update(cards).set({ due: future }).where(eq(cards.id, last.id)).run();

    const queue = getQueue(handle.db, { now: NOW, limit: 100, random: () => 0 });
    expect(queue).toHaveLength(5);
    expect(queue.map((item) => item.cardId)).not.toContain(last.id);

    const dueTimes = queue.map((item) => {
      const row = rows.find((candidate) => candidate.id === item.cardId)!;
      return row.due.getTime();
    });
    expect(dueTimes).toEqual([...dueTimes].sort((a, b) => a - b));

    // При одинаковых сроках порядок определяется id.
    handle.db.update(cards).set({ due: NOW }).run();
    const tied = getQueue(handle.db, { now: NOW, limit: 100, random: () => 0 });
    expect(tied.map((item) => item.cardId)).toEqual(
      [...tied.map((item) => item.cardId)].sort((a, b) => a - b),
    );
  });
});

describe('getQueue options', () => {
  it('для listen_choose отдаёт правильный перевод без повторов и до 3 отвлекающих', () => {
    seed(3);
    ensureCards(handle.db, srs, NOW);

    const queue = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_choose',
      random: () => 0,
    });
    expect(queue).toHaveLength(3);
    for (const item of queue) {
      expect(item.options).not.toBeNull();
      const options = item.options!;
      expect(new Set(options).size).toBe(options.length);
      expect(options).toContain(item.phrase.ru);
      expect(options.length).toBe(Math.min(4, new Set(PHRASES.map((p) => p.ru)).size));
      expect(options.every((option) => typeof option === 'string')).toBe(true);
    }
  });

  it('для listen_type options равен null', () => {
    seed(3);
    ensureCards(handle.db, srs, NOW);
    const queue = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_type',
      random: () => 0,
    });
    expect(queue.every((item) => item.options === null)).toBe(true);
  });

  it('детерминирован при random: () => 0', () => {
    seed(3);
    ensureCards(handle.db, srs, NOW);
    const first = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_choose',
      random: () => 0,
    });
    const second = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_choose',
      random: () => 0,
    });
    expect(second).toEqual(first);
  });

  it('с одной фразой options содержит только её перевод', () => {
    seed(1);
    ensureCards(handle.db, srs, NOW);
    const queue = getQueue(handle.db, {
      now: NOW,
      limit: 100,
      kind: 'listen_choose',
      random: () => 0,
    });
    expect(queue).toHaveLength(1);
    expect(queue[0]!.options).toEqual([PHRASES[0]!.ru]);
  });
});

describe('submitReview', () => {
  it('оценка 1: state 1, due = now + 1 минута, строка в reviews', () => {
    seed(3);
    ensureCards(handle.db, srs, NOW);
    const cardId = allCards()[0]!.id;

    const result = submitReview(handle.db, srs, { cardId, rating: 1 satisfies Rating, now: NOW });
    expect(result.ok).toBe(true);
    if (!result.ok) {
      throw new Error('ожидался успех');
    }
    const parsed = ReviewResponseSchema.parse(result.review);
    expect(parsed).toEqual(result.review);
    expect(new Date(result.review.due).getTime()).toBe(NOW.getTime() + 60 * 1000);
    expect(result.review.state).toBe(1);

    const stored = allCards().find((row) => row.id === cardId)!;
    expect(stored.state).toBe(1);
    expect(stored.due.getTime()).toBe(NOW.getTime() + 60 * 1000);

    const rows = allReviews();
    expect(rows).toHaveLength(1);
    expect(rows[0]!.cardId).toBe(cardId);
    expect(rows[0]!.rating).toBe(1);
    expect(rows[0]!.reviewedAt.getTime()).toBe(NOW.getTime());

    // Остальные 5 карточек всё ещё в очереди, а обработанная ушла в будущее.
    const atNow = getQueue(handle.db, { now: NOW, limit: 100, random: () => 0 });
    expect(atNow).toHaveLength(5);
    expect(atNow.map((item) => item.cardId)).not.toContain(cardId);

    const later = new Date(NOW.getTime() + 2 * 60 * 1000);
    const afterDue = getQueue(handle.db, { now: later, limit: 100, random: () => 0 });
    expect(afterDue).toHaveLength(6);
    expect(afterDue.map((item) => item.cardId)).toContain(cardId);
  });

  it('оценка 3 на новой карточке: state 2, reps 1; затем оценка 1: state 3, lapses 1', () => {
    seed(1);
    ensureCards(handle.db, srs, NOW);
    const cardId = allCards()[0]!.id;

    const good = submitReview(handle.db, srs, { cardId, rating: 3, now: NOW });
    expect(good.ok).toBe(true);
    if (!good.ok) {
      throw new Error('ожидался успех');
    }
    expect(ReviewResponseSchema.parse(good.review)).toEqual(good.review);
    expect(good.review.state).toBe(2);
    expect(good.review.reps).toBe(1);
    expect(good.review.lapses).toBe(0);

    const later = new Date(NOW.getTime() + 24 * 60 * 60 * 1000);
    const again = submitReview(handle.db, srs, { cardId, rating: 1, now: later });
    expect(again.ok).toBe(true);
    if (!again.ok) {
      throw new Error('ожидался успех');
    }
    expect(ReviewResponseSchema.parse(again.review)).toEqual(again.review);
    expect(again.review.state).toBe(3);
    expect(again.review.lapses).toBe(1);

    expect(allReviews()).toHaveLength(2);
  });

  it('несуществующая карточка: card_not_found и ничего не записано', () => {
    seed(1);
    ensureCards(handle.db, srs, NOW);
    const result = submitReview(handle.db, srs, { cardId: 9999, rating: 3, now: NOW });
    expect(result).toEqual({ ok: false, error: 'card_not_found' });
    expect(allReviews()).toHaveLength(0);
    expect(allCards()[0]!.reps).toBe(0);
  });

  it('исключение планировщика не оставляет следов', () => {
    seed(1);
    ensureCards(handle.db, srs, NOW);
    const cardId = allCards()[0]!.id;
    const before = allCards().find((row) => row.id === cardId)!;

    const broken: Srs = {
      newCardState: (now: Date) => srs.newCardState(now),
      review: () => {
        throw new Error('boom');
      },
    };

    expect(() => submitReview(handle.db, broken, { cardId, rating: 3, now: NOW })).toThrow('boom');

    const after = allCards().find((row) => row.id === cardId)!;
    expect(after).toEqual(before);
    expect(allReviews()).toHaveLength(0);
  });

  it('откатывает изменение карточки, если вставка в reviews невозможна', () => {
    seed(1);
    ensureCards(handle.db, srs, NOW);
    const cardId = allCards()[0]!.id;
    const before = allCards().find((row) => row.id === cardId)!;
    expect(before.reps).toBe(0);
    expect(before.state).toBe(0);

    handle.sqlite.pragma('foreign_keys = OFF');
    handle.sqlite.exec('DROP TABLE reviews');

    expect(() => submitReview(handle.db, srs, { cardId, rating: 3, now: NOW })).toThrow();

    const after = allCards().find((row) => row.id === cardId)!;
    expect(after).toEqual(before);
    expect(after.reps).toBe(0);
    expect(after.state).toBe(0);
    expect(after.due.getTime()).toBe(before.due.getTime());
  });
});

describe('listPhrases', () => {
  it('возвращает фразы по возрастанию id и проходит PhraseDtoSchema', () => {
    seed(3);
    const list = listPhrases(handle.db);
    expect(list).toHaveLength(3);
    expect(list.map((item) => item.id)).toEqual([1, 2, 3]);
    for (const item of list) {
      expect(PhraseDtoSchema.parse(item)).toEqual(item);
    }
    expect(list.map((item) => item.pl)).toEqual(PHRASES.map((p) => `b1-${p.pl}`));
  });
});

describe('CARD_KINDS', () => {
  it('серверный список видов совпадает со списком из @plp/shared', () => {
    expect([...CARD_KINDS]).toEqual([...SHARED_CARD_KINDS]);
  });
});
