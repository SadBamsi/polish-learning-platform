import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

/**
 * Виды карточек. Порядок и состав фиксированы: `CARD_KINDS` экспортируется
 * как `as const`, тип `CardKind` выводится из него.
 */
export const CARD_KINDS = ['listen_choose', 'listen_type'] as const;

export type CardKind = (typeof CARD_KINDS)[number];

export const phrases = sqliteTable(
  'phrases',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    pl: text('pl').notNull(),
    ru: text('ru').notNull(),
    audioPath: text('audio_path'),
    audioSlowPath: text('audio_slow_path'),
    tag: text('tag').notNull().default('general'),
  },
  (table) => [uniqueIndex('phrases_pl_idx').on(table.pl)],
);

export const cards = sqliteTable(
  'cards',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    phraseId: integer('phrase_id')
      .notNull()
      .references(() => phrases.id, { onDelete: 'cascade' }),
    kind: text('kind', { enum: [...CARD_KINDS] }).notNull(),
    due: integer('due', { mode: 'timestamp_ms' }).notNull(),
    stability: real('stability').notNull().default(0),
    difficulty: real('difficulty').notNull().default(0),
    reps: integer('reps').notNull().default(0),
    lapses: integer('lapses').notNull().default(0),
    state: integer('state').notNull().default(0),
    stabilityFast: real('stability_fast').notNull().default(0),
    scheduledDays: real('scheduled_days').notNull().default(0),
    learningStep: integer('learning_step').notNull().default(0),
    lastReview: integer('last_review', { mode: 'timestamp_ms' }),
  },
  (table) => [uniqueIndex('cards_phrase_kind_idx').on(table.phraseId, table.kind)],
);

export const reviews = sqliteTable(
  'reviews',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    cardId: integer('card_id')
      .notNull()
      .references(() => cards.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    reviewedAt: integer('reviewed_at', { mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('reviews_card_id_idx').on(table.cardId)],
);

export type Phrase = typeof phrases.$inferSelect;
export type NewPhrase = typeof phrases.$inferInsert;

export type Card = typeof cards.$inferSelect;
export type NewCard = typeof cards.$inferInsert;

export type Review = typeof reviews.$inferSelect;
export type NewReview = typeof reviews.$inferInsert;
