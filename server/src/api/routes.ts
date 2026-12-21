import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { QueueQuerySchema, ReviewRequestSchema, type ErrorResponse } from '@plp/shared';
import type { AppDb } from '../db/db.js';
import type { Srs } from '../srs/scheduler.js';
import { ensureCards, getQueue, listPhrases, submitReview } from './service.js';

/**
 * Зависимости HTTP-слоя. `now` и `random` подставляются в тестах,
 * чтобы ответы были детерминированными.
 */
export interface ApiDeps {
  db: AppDb;
  srs: Srs;
  now?: () => Date;
  random?: () => number;
  audioDir?: string;
}

interface Issue {
  path: string;
  message: string;
}

/** Плоский список проблем валидации: путь — ключи через точку. */
function toIssues(error: z.ZodError): Issue[] {
  return error.issues.map((issue) => {
    const path = issue.path.map((part) => String(part)).join('.');
    return {
      path,
      message: issue.message,
    };
  });
}

/** 400 с телом `ErrorResponse` и списком проблем. */
function sendInvalid(reply: FastifyReply, error: z.ZodError): void {
  const body: ErrorResponse = {
    error: 'invalid_request',
    message: 'Некорректный запрос',
    issues: toIssues(error),
  };
  reply.code(400).send(body);
}

/**
 * Приводит ошибки Fastify к `ErrorResponse`: 4xx сохраняют статус,
 * всё остальное скрывается за 500 без текста исключения.
 */
function installErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((error: FastifyError, _request: FastifyRequest, reply: FastifyReply) => {
    const status = error.statusCode;
    if (typeof status === 'number' && status >= 400 && status < 500) {
      const body: ErrorResponse = {
        error: 'bad_request',
        message: error.message,
      };
      reply.code(status).send(body);
      return;
    }

    const body: ErrorResponse = {
      error: 'internal_error',
      message: 'Внутренняя ошибка',
    };
    reply.code(500).send(body);
  });
}

/** Регистрирует маршруты `/api/*` на приложении. */
export function registerApiRoutes(app: FastifyInstance, deps: ApiDeps): void {
  const now = deps.now ?? ((): Date => new Date());
  const random = deps.random ?? Math.random;

  installErrorHandler(app);

  app.get('/api/queue', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = QueueQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      sendInvalid(reply, parsed.error);
      return;
    }

    const query = parsed.data;
    ensureCards(deps.db, deps.srs, now());

    const kind = query.kind;
    const items =
      kind === undefined
        ? getQueue(deps.db, { now: now(), limit: query.limit, random })
        : getQueue(deps.db, { now: now(), limit: query.limit, kind, random });

    reply.code(200).send({ items });
  });

  app.post('/api/reviews', async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = ReviewRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalid(reply, parsed.error);
      return;
    }

    const result = submitReview(deps.db, deps.srs, {
      cardId: parsed.data.cardId,
      rating: parsed.data.rating,
      now: now(),
    });

    if (!result.ok) {
      const body: ErrorResponse = {
        error: 'card_not_found',
        message: 'Карточка не найдена',
      };
      reply.code(404).send(body);
      return;
    }

    reply.code(200).send(result.review);
  });

  app.get('/api/phrases', async (_request: FastifyRequest, reply: FastifyReply) => {
    reply.code(200).send({ phrases: listPhrases(deps.db) });
  });
}
