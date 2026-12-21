import { describe, expect, it } from 'vitest';
import {
  CARD_KINDS,
  ErrorResponseSchema,
  PhraseDtoSchema,
  QueueItemSchema,
  QueueQuerySchema,
  QueueResponseSchema,
  PhrasesResponseSchema,
  RatingSchema,
  ReviewRequestSchema,
  ReviewResponseSchema,
} from './api.js';

const phrase = {
  id: 7,
  pl: 'dziękuję',
  ru: 'спасибо',
  audioPath: '/audio/7.mp3',
  audioSlowPath: null,
  tag: 'thanks',
};

describe('api contract', () => {
  it('parses valid examples of all schemas', () => {
    expect(PhraseDtoSchema.safeParse(phrase).success).toBe(true);

    const item = { cardId: 1, kind: 'listen_choose', phrase, options: ['спасибо', 'да'] };
    expect(QueueItemSchema.safeParse(item).success).toBe(true);
    expect(QueueResponseSchema.safeParse({ items: [item] }).success).toBe(true);
    expect(PhrasesResponseSchema.safeParse({ phrases: [phrase] }).success).toBe(true);

    expect(ReviewRequestSchema.safeParse({ cardId: 3, rating: 4 }).success).toBe(true);
    expect(
      ReviewResponseSchema.safeParse({
        reviewId: 11,
        cardId: 3,
        rating: 2,
        due: new Date().toISOString(),
        state: 2,
        reps: 5,
        lapses: 1,
      }).success,
    ).toBe(true);

    expect(ErrorResponseSchema.safeParse({ error: 'bad', message: 'oops' }).success).toBe(true);
    expect(
      ErrorResponseSchema.safeParse({
        error: 'invalid',
        message: 'validation failed',
        issues: [{ path: 'cardId', message: 'must be > 0' }],
      }).success,
    ).toBe(true);
  });

  it('RatingSchema rejects invalid ratings', () => {
    for (const bad of [0, 5, 2.5, '3']) {
      expect(RatingSchema.safeParse(bad).success).toBe(false);
    }
    for (const good of [1, 2, 3, 4]) {
      expect(RatingSchema.safeParse(good).success).toBe(true);
    }
  });

  it('ReviewRequestSchema rejects invalid payloads', () => {
    expect(ReviewRequestSchema.safeParse({ cardId: 0, rating: 1 }).success).toBe(false);
    expect(ReviewRequestSchema.safeParse({ cardId: 1.5, rating: 1 }).success).toBe(false);
    expect(ReviewRequestSchema.safeParse({ cardId: 1 }).success).toBe(false);
  });

  it('QueueQuerySchema coerces and validates query values', () => {
    const empty = QueueQuerySchema.safeParse({});
    expect(empty.success).toBe(true);
    if (empty.success) {
      expect(empty.data.limit).toBe(20);
      expect(empty.data.kind).toBeUndefined();
    }

    const coerced = QueueQuerySchema.safeParse({ limit: '5' });
    expect(coerced.success).toBe(true);
    if (coerced.success) {
      expect(coerced.data.limit).toBe(5);
      expect(typeof coerced.data.limit).toBe('number');
    }

    expect(QueueQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
    expect(QueueQuerySchema.safeParse({ limit: '101' }).success).toBe(false);
    expect(QueueQuerySchema.safeParse({ kind: 'x' }).success).toBe(false);
  });

  it('ReviewResponseSchema validates due', () => {
    const base = {
      reviewId: 1,
      cardId: 1,
      rating: 1 as const,
      state: 0,
      reps: 0,
      lapses: 0,
    };
    expect(ReviewResponseSchema.safeParse({ ...base, due: 'вчера' }).success).toBe(false);
    expect(ReviewResponseSchema.safeParse({ ...base, due: new Date().toISOString() }).success).toBe(
      true,
    );
  });

  it('CARD_KINDS has exact contents', () => {
    expect(CARD_KINDS).toEqual(['listen_choose', 'listen_type']);
  });

  it('ErrorResponseSchema accepts object with and without issues', () => {
    expect(ErrorResponseSchema.safeParse({ error: 'e', message: '' }).success).toBe(true);
    expect(
      ErrorResponseSchema.safeParse({
        error: 'e',
        message: 'm',
        issues: [{ path: '', message: 'm' }],
      }).success,
    ).toBe(true);
    expect(ErrorResponseSchema.safeParse({ error: '', message: '' }).success).toBe(false);
  });
});
