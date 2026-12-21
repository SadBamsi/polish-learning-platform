import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import {
  ErrorResponseSchema,
  PhrasesResponseSchema,
  QueueResponseSchema,
  ReviewResponseSchema,
} from '@plp/shared';
import { buildApp } from '../app.js';
import type { Config } from '../config.js';
import { createDb, migrateDb, type AppDb } from '../db/db.js';
import { phrases } from '../db/schema.js';
import { createSrs, type Srs } from '../srs/scheduler.js';

const config: Config = { port: 0, databaseUrl: ':memory:' };
const fixedNow = new Date('2024-01-15T12:00:00.000Z');

const seed = [
  { pl: 'Dzień dobry', ru: 'Доброе утро', audioPath: null, audioSlowPath: null, tag: 'greet' },
  { pl: 'Dziękuję', ru: 'Спасибо', audioPath: null, audioSlowPath: null, tag: 'greet' },
  { pl: 'Do widzenia', ru: 'До свидания', audioPath: null, audioSlowPath: null, tag: 'bye' },
];

let handle: ReturnType<typeof createDb>;
let db: AppDb;
let srs: Srs;
let app: FastifyInstance;

beforeAll(async () => {
  handle = createDb(':memory:');
  db = handle.db;
  migrateDb(db);
  db.insert(phrases).values(seed).run();
  srs = await createSrs();
  app = buildApp(config, { db, srs, now: () => fixedNow, random: () => 0 });
});

afterAll(async () => {
  await app.close();
  handle.close();
});

describe('GET /api/queue', () => {
  it('200 и 6 карточек (по одной на каждый вид для каждой фразы)', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/queue' });

    expect(response.statusCode).toBe(200);
    const parsed = QueueResponseSchema.parse(response.json());
    expect(parsed.items).toHaveLength(6);

    // Видов ровно два, по три карточки каждого; у `listen_type` вариантов нет.
    const listenType = parsed.items.filter((item) => item.kind === 'listen_type');
    const listenChoose = parsed.items.filter((item) => item.kind === 'listen_choose');
    expect(listenType).toHaveLength(3);
    expect(listenChoose).toHaveLength(3);
    expect(listenType.every((item) => item.options === null)).toBe(true);
    expect(listenChoose.every((item) => Array.isArray(item.options))).toBe(true);
  });

  it('?limit=2 -> 2 элемента', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/queue?limit=2' });

    expect(response.statusCode).toBe(200);
    const parsed = QueueResponseSchema.parse(response.json());
    expect(parsed.items).toHaveLength(2);
  });

  it('?kind=listen_type -> только этот вид', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/queue?kind=listen_type' });

    expect(response.statusCode).toBe(200);
    const parsed = QueueResponseSchema.parse(response.json());
    expect(parsed.items.length).toBeGreaterThan(0);
    expect(parsed.items.every((item) => item.kind === 'listen_type')).toBe(true);
  });

  it('?limit=0 -> 400 invalid_request с issues', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/queue?limit=0' });

    expect(response.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('invalid_request');
    expect(body.issues?.length).toBeGreaterThan(0);
    expect(body.issues?.some((issue) => issue.path === 'limit')).toBe(true);
  });

  it('?kind=x -> 400 invalid_request с issues', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/queue?kind=x' });

    expect(response.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('invalid_request');
    expect(body.issues?.length).toBeGreaterThan(0);
    expect(body.issues?.some((issue) => issue.path === 'kind')).toBe(true);
  });
});

describe('POST /api/reviews', () => {
  it('корректное тело -> 200, state 1 при оценке 1; карточка уходит из очереди', async () => {
    const queueBefore = QueueResponseSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/queue' })).json(),
    );
    const cardId = queueBefore.items[0]!.cardId;

    const response = await app.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: { cardId, rating: 1 },
    });

    expect(response.statusCode).toBe(200);
    const review = ReviewResponseSchema.parse(response.json());
    expect(review.cardId).toBe(cardId);
    expect(review.rating).toBe(1);
    expect(review.state).toBe(1);
    expect(review.reps).toBe(1);

    const queueAfter = QueueResponseSchema.parse(
      (await app.inject({ method: 'GET', url: '/api/queue' })).json(),
    );
    expect(queueAfter.items.some((item) => item.cardId === cardId)).toBe(false);
  });

  it('несуществующая карточка -> 404 card_not_found', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: { cardId: 999999, rating: 3 },
    });

    expect(response.statusCode).toBe(404);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('card_not_found');
    expect(body.message.length).toBeGreaterThan(0);
  });

  it('rating: 7 -> 400 invalid_request', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: { cardId: 1, rating: 7 },
    });

    expect(response.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('invalid_request');
    expect(body.issues?.length).toBeGreaterThan(0);
    expect(body.issues?.some((issue) => issue.path === 'rating')).toBe(true);
  });

  it('cardId: "a" -> 400 invalid_request', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: { cardId: 'a', rating: 2 },
    });

    expect(response.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('invalid_request');
    expect(body.issues?.length).toBeGreaterThan(0);
    expect(body.issues?.some((issue) => issue.path === 'cardId')).toBe(true);
  });

  it('пустое тело -> 400 invalid_request', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/reviews' });

    expect(response.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('invalid_request');
    expect(body.issues?.length).toBeGreaterThan(0);
  });

  it('битый JSON -> 400 bad_request', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: '{',
      headers: { 'content-type': 'application/json' },
    });

    expect(response.statusCode).toBe(400);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('bad_request');
    expect(body.message.length).toBeGreaterThan(0);
  });
});

describe('GET /api/phrases', () => {
  it('200 и три фразы', async () => {
    const response = await app.inject({ method: 'GET', url: '/api/phrases' });

    expect(response.statusCode).toBe(200);
    const parsed = PhrasesResponseSchema.parse(response.json());
    expect(parsed.phrases).toHaveLength(3);
    expect(parsed.phrases.map((phrase) => phrase.ru)).toEqual([
      'Доброе утро',
      'Спасибо',
      'До свидания',
    ]);
  });
});

describe('buildApp без deps', () => {
  it('/api/queue -> 404, /health -> 200', async () => {
    const bare = buildApp(config);

    const queue = await bare.inject({ method: 'GET', url: '/api/queue' });
    expect(queue.statusCode).toBe(404);

    const health = await bare.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ status: 'ok' });

    await bare.close();
  });
});

describe('ошибка внутри обработчика', () => {
  it('500 internal_error, текст исключения клиенту не отдаётся', async () => {
    const throwingSrs: Srs = {
      newCardState: (now: Date) => srs.newCardState(now),
      review: () => {
        throw new Error('секрет');
      },
    };
    const broken = buildApp(config, {
      db,
      srs: throwingSrs,
      now: () => fixedNow,
      random: () => 0,
    });

    const response = await broken.inject({
      method: 'POST',
      url: '/api/reviews',
      payload: { cardId: 1, rating: 3 },
    });

    expect(response.statusCode).toBe(500);
    const body = ErrorResponseSchema.parse(response.json());
    expect(body.error).toBe('internal_error');
    expect(body.message).toBe('Внутренняя ошибка');
    expect(response.body).not.toContain('секрет');

    await broken.close();
  });
});
