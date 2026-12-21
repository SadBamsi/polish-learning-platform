import { and, asc, eq, inArray, lte } from 'drizzle-orm';
import type { CardKind, PhraseDto, QueueItem, Rating, ReviewResponse } from '@plp/shared';
import type { AppDb } from '../db/db.js';
import { CARD_KINDS, cards, phrases, reviews } from '../db/schema.js';
import type { CardState, Srs } from '../srs/scheduler.js';

type CardRow = typeof cards.$inferSelect;
type CardInsert = typeof cards.$inferInsert;
type PhraseRow = typeof phrases.$inferSelect;

/** Переводит строку таблицы `cards` в состояние планировщика. */
function stateFromCard(card: CardRow): CardState {
  return {
    due: card.due,
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    lastReview: card.lastReview,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningStep,
  };
}

/** Переводит строку таблицы `phrases` в DTO. */
function toPhraseDto(phrase: PhraseRow): PhraseDto {
  return {
    id: phrase.id,
    pl: phrase.pl,
    ru: phrase.ru,
    audioPath: phrase.audioPath,
    audioSlowPath: phrase.audioSlowPath,
    tag: phrase.tag,
  };
}

/** Перестановка Фишера—Йетса, использует только переданный `random`. */
function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out: T[] = [];
  for (const item of items) {
    out.push(item);
  }
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    const tmp = out[i]!;
    out[i] = out[j]!;
    out[j] = tmp;
  }
  return out;
}

/**
 * Создаёт недостающие карточки для всех фраз (по одной на каждый вид).
 * Существующие карточки не трогаются. Работает в одной транзакции.
 *
 * @returns число созданных карточек.
 */
export function ensureCards(db: AppDb, srs: Srs, now: Date): number {
  return db.transaction((tx) => {
    const allPhrases = tx.select({ id: phrases.id }).from(phrases).orderBy(asc(phrases.id)).all();
    if (allPhrases.length === 0) {
      return 0;
    }

    const phraseIds = allPhrases.map((row) => row.id);
    const existing = tx
      .select({ phraseId: cards.phraseId, kind: cards.kind })
      .from(cards)
      .where(inArray(cards.phraseId, phraseIds))
      .all();

    const have = new Set(existing.map((row) => `${row.phraseId}:${row.kind}`));

    const fresh: CardInsert[] = [];
    for (const phraseId of phraseIds) {
      for (const kind of CARD_KINDS) {
        if (have.has(`${phraseId}:${kind}`)) {
          continue;
        }
        const state = srs.newCardState(now);
        fresh.push({
          phraseId,
          kind,
          due: state.due,
          stability: state.stability,
          difficulty: state.difficulty,
          reps: state.reps,
          lapses: state.lapses,
          state: state.state,
          stabilityFast: state.stabilityFast,
          scheduledDays: state.scheduledDays,
          learningStep: state.learningStep,
          lastReview: state.lastReview,
        });
      }
    }

    if (fresh.length === 0) {
      return 0;
    }

    tx.insert(cards).values(fresh).run();
    return fresh.length;
  });
}

/**
 * Очередь на повторение: карточки со сроком `due <= now`, по возрастанию
 * `due`, затем по возрастанию `id`, не более `limit` штук.
 */
export function getQueue(
  db: AppDb,
  opts: { now: Date; limit: number; kind?: CardKind; random: () => number },
): QueueItem[] {
  const condition =
    opts.kind === undefined
      ? lte(cards.due, opts.now)
      : and(lte(cards.due, opts.now), eq(cards.kind, opts.kind));

  const rows = db
    .select()
    .from(cards)
    .where(condition)
    .orderBy(asc(cards.due), asc(cards.id))
    .limit(opts.limit)
    .all();

  if (rows.length === 0) {
    return [];
  }

  const allPhrases = db.select().from(phrases).all();
  const phraseById = new Map<number, PhraseRow>(allPhrases.map((row) => [row.id, row]));
  const uniqueRu = [...new Set(allPhrases.map((row) => row.ru))];

  return rows.map((row) => {
    const phrase = phraseById.get(row.phraseId);
    if (phrase === undefined) {
      throw new Error(`Карточка ${String(row.id)} ссылается на отсутствующую фразу`);
    }

    let options: string[] | null = null;
    if (row.kind === 'listen_choose') {
      const correct = phrase.ru;
      const distractors = shuffle(
        uniqueRu.filter((ru) => ru !== correct),
        opts.random,
      ).slice(0, 3);
      options = shuffle([correct, ...distractors], opts.random);
    }

    return {
      cardId: row.id,
      kind: row.kind,
      phrase: toPhraseDto(phrase),
      options,
    };
  });
}

/**
 * Записывает оценку: пересчитывает состояние карточки и добавляет строку
 * в `reviews`. Всё в одной транзакции.
 */
export function submitReview(
  db: AppDb,
  srs: Srs,
  input: { cardId: number; rating: Rating; now: Date },
): { ok: true; review: ReviewResponse } | { ok: false; error: 'card_not_found' } {
  return db.transaction((tx) => {
    const card = tx.select().from(cards).where(eq(cards.id, input.cardId)).get();
    if (card === undefined) {
      return { ok: false, error: 'card_not_found' } as const;
    }

    const outcome = srs.review({
      cardId: card.id,
      state: stateFromCard(card),
      grade: input.rating,
      now: input.now,
    });
    const next = outcome.state;

    tx.update(cards)
      .set({
        due: next.due,
        stability: next.stability,
        stabilityFast: next.stabilityFast,
        difficulty: next.difficulty,
        reps: next.reps,
        lapses: next.lapses,
        state: next.state,
        scheduledDays: next.scheduledDays,
        learningStep: next.learningStep,
        lastReview: next.lastReview,
      })
      .where(eq(cards.id, card.id))
      .run();

    const inserted = tx
      .insert(reviews)
      .values({ cardId: card.id, rating: input.rating, reviewedAt: input.now })
      .returning()
      .all();

    const reviewId = inserted[0]?.id;
    if (reviewId === undefined) {
      throw new Error('Не удалось записать оценку');
    }

    return {
      ok: true,
      review: {
        reviewId,
        cardId: card.id,
        rating: input.rating,
        due: next.due.toISOString(),
        state: next.state,
        reps: next.reps,
        lapses: next.lapses,
      },
    } as const;
  });
}

/** Все фразы по возрастанию `id`. */
export function listPhrases(db: AppDb): PhraseDto[] {
  return db.select().from(phrases).orderBy(asc(phrases.id)).all().map(toPhraseDto);
}
