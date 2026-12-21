import { describe, expect, it, vi } from 'vitest';
import type { ReviewRequest } from '@plp/shared';
import { ApiError, createApiClient } from './api.js';

const queueBody = {
  items: [
    {
      cardId: 1,
      kind: 'listen_choose',
      phrase: {
        id: 10,
        pl: 'Ala ma kota',
        ru: 'У кота есть Ала',
        audioPath: 'a/b.wav',
        audioSlowPath: null,
        tag: 'listen_choose',
      },
      options: ['Ala ma kota', 'Ala ma psa'],
    },
  ],
};

const reviewBody = {
  reviewId: 7,
  cardId: 1,
  rating: 2,
  due: '2024-01-01T00:00:00.000Z',
  state: 1,
  reps: 0,
  lapses: 0,
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function jsonMock(body: unknown, status = 200): ReturnType<typeof vi.fn<typeof fetch>> {
  return vi.fn<typeof fetch>(() => Promise.resolve(jsonResponse(body, status)));
}

function calledUrl(fetchFn: ReturnType<typeof vi.fn<typeof fetch>>): string {
  const call = fetchFn.mock.calls[0];
  expect(call).toBeDefined();
  return String(call?.[0]);
}

describe('createApiClient', () => {
  it('getQueue строит адрес с параметрами и возвращает items', async () => {
    const fetchFn = jsonMock(queueBody);
    const client = createApiClient(fetchFn);

    const empty = await client.getQueue();
    expect(calledUrl(fetchFn)).toBe('/api/queue');
    expect(empty).toEqual(queueBody.items);

    fetchFn.mockClear();
    const items = await client.getQueue({ limit: 5, kind: 'listen_choose' });
    expect(calledUrl(fetchFn)).toBe('/api/queue?limit=5&kind=listen_choose');
    expect(items).toEqual(queueBody.items);
  });

  it('postReview отправляет POST с JSON-телом и заголовком', async () => {
    const fetchFn = jsonMock(reviewBody);
    const client = createApiClient(fetchFn);
    const request: ReviewRequest = { cardId: 1, rating: 2 };

    const response = await client.postReview(request);

    expect(response).toEqual(reviewBody);
    const init = fetchFn.mock.calls[0]?.[1];
    expect(calledUrl(fetchFn)).toBe('/api/reviews');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({ 'content-type': 'application/json' });
    expect(init?.body).toBe(JSON.stringify(request));
  });

  it('бросает ApiError с кодом сервера для 404', async () => {
    const fetchFn = jsonMock({ error: 'card_not_found', message: 'Карточка не найдена' }, 404);
    const client = createApiClient(fetchFn);

    const error = await client.postReview({ cardId: 999, rating: 1 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(404);
    expect((error as ApiError).code).toBe('card_not_found');
    expect((error as ApiError).message).toBe('Карточка не найдена');
  });

  it('бросает ApiError с кодом invalid_request для 400 с issues', async () => {
    const fetchFn = jsonMock(
      {
        error: 'invalid_request',
        message: 'Неверное тело запроса',
        issues: [{ path: 'rating', message: 'ожидалось 1..4' }],
      },
      400,
    );
    const client = createApiClient(fetchFn);

    const error = await client.postReview({ cardId: 1, rating: 2 }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(400);
    expect((error as ApiError).code).toBe('invalid_request');
  });

  it('для тела не-JSON при 500 даёт код unknown', async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(new Response('oops', { status: 500 })),
    );
    const client = createApiClient(fetchFn);

    const error = await client.getQueue().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(500);
    expect((error as ApiError).code).toBe('unknown');
  });

  it('для тела не по схеме при 200 даёт bad_response', async () => {
    const fetchFn = jsonMock({ items: 'nope' });
    const client = createApiClient(fetchFn);

    const error = await client.getQueue().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).code).toBe('bad_response');
  });

  it('при исключении fetch даёт network со статусом 0', async () => {
    const fetchFn = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('failed to fetch')));
    const client = createApiClient(fetchFn);

    const error = await client.getQueue().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).code).toBe('network');
  });

  it('подставляет baseUrl перед путём', async () => {
    const queueFetch = jsonMock(queueBody);
    const reviewFetch = jsonMock(reviewBody);
    const client = createApiClient(queueFetch, 'http://localhost:3000');

    await client.getQueue({ limit: 2 });
    expect(calledUrl(queueFetch)).toBe('http://localhost:3000/api/queue?limit=2');

    const reviewClient = createApiClient(reviewFetch, 'http://localhost:3000');
    await reviewClient.postReview({ cardId: 1, rating: 1 });
    expect(calledUrl(reviewFetch)).toBe('http://localhost:3000/api/reviews');
  });
});
