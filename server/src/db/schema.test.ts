import { getTableConfig } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { CARD_KINDS, cards, phrases, reviews } from './schema.js';

type AnyTable = Parameters<typeof getTableConfig>[0];

const configOf = (table: AnyTable) => getTableConfig(table);

const columnNames = (table: AnyTable): string[] =>
  configOf(table)
    .columns.map((column) => column.name)
    .sort();

const notNullByName = (table: AnyTable): Record<string, boolean> =>
  Object.fromEntries(configOf(table).columns.map((column) => [column.name, column.notNull]));

/**
 * Драйвер не гарантирует, что имя индекса лежит ровно в одном месте,
 * поэтому читаем его из `config.name` с откатом на `name`.
 */
type IndexLike = { config?: { unique?: boolean; name?: string }; name?: string };

const indexName = (entry: IndexLike): string | undefined => entry.config?.name ?? entry.name;

describe('schema: таблицы', () => {
  it('phrases имеет нужные столбцы и notNull', () => {
    const config = configOf(phrases);

    expect(config.name).toBe('phrases');
    expect(columnNames(phrases)).toEqual(
      ['id', 'pl', 'ru', 'audio_path', 'audio_slow_path', 'tag'].sort(),
    );

    const notNull = notNullByName(phrases);
    expect(notNull.pl).toBe(true);
    expect(notNull.ru).toBe(true);
    expect(notNull.tag).toBe(true);
    expect(notNull.audio_path).toBe(false);
    expect(notNull.audio_slow_path).toBe(false);
  });

  it('phrases имеет ровно один уникальный индекс по pl', () => {
    const indexes = configOf(phrases).indexes as IndexLike[];

    expect(indexes).toHaveLength(1);

    const [first] = indexes;
    expect(first).toBeDefined();
    expect(first?.config).toBeDefined();
    expect(typeof first?.config?.unique).toBe('boolean');
    expect(first?.config?.unique).toBe(true);
    expect(indexName(first ?? {})).toBe('phrases_pl_idx');

    const uniqueIndexes = indexes.filter((entry) => entry.config?.unique === true);
    expect(uniqueIndexes).toHaveLength(1);
    expect(uniqueIndexes.map((entry) => indexName(entry))).toEqual(['phrases_pl_idx']);
  });

  it('cards имеет нужные столбцы и один внешний ключ', () => {
    const config = configOf(cards);

    expect(config.name).toBe('cards');
    expect(columnNames(cards)).toEqual(
      [
        'id',
        'phrase_id',
        'kind',
        'due',
        'stability',
        'difficulty',
        'reps',
        'lapses',
        'state',
        'stability_fast',
        'scheduled_days',
        'learning_step',
        'last_review',
      ].sort(),
    );

    const notNull = notNullByName(cards);
    expect(notNull.phrase_id).toBe(true);
    expect(notNull.kind).toBe(true);
    expect(notNull.due).toBe(true);
    expect(notNull.last_review).toBe(false);
    expect(notNull.stability_fast).toBe(true);
    expect(notNull.scheduled_days).toBe(true);
    expect(notNull.learning_step).toBe(true);

    expect(config.foreignKeys).toHaveLength(1);
    expect(config.indexes.length).toBeGreaterThan(0);
  });

  it('reviews имеет нужные столбцы и один внешний ключ', () => {
    const config = configOf(reviews);

    expect(config.name).toBe('reviews');
    expect(columnNames(reviews)).toEqual(['id', 'card_id', 'rating', 'reviewed_at'].sort());

    const notNull = notNullByName(reviews);
    expect(notNull.card_id).toBe(true);
    expect(notNull.rating).toBe(true);
    expect(notNull.reviewed_at).toBe(true);

    expect(config.foreignKeys).toHaveLength(1);
    expect(config.indexes.length).toBeGreaterThan(0);
  });
});

describe('schema: CARD_KINDS', () => {
  it('равен [listen_choose, listen_type]', () => {
    expect(CARD_KINDS).toEqual(['listen_choose', 'listen_type']);
  });
});
