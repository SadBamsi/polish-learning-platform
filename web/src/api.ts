import { ErrorResponseSchema, QueueResponseSchema, ReviewResponseSchema } from '@plp/shared';
import type { CardKind, QueueItem, ReviewRequest, ReviewResponse } from '@plp/shared';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiClient {
  getQueue(opts?: { limit?: number; kind?: CardKind }): Promise<QueueItem[]>;
  postReview(request: ReviewRequest): Promise<ReviewResponse>;
}

const BAD_RESPONSE_MESSAGE = 'Некорректный ответ сервера';
const UNKNOWN_MESSAGE = 'Ошибка сервера';
const NETWORK_MESSAGE = 'Нет связи с сервером';

const defaultFetch: typeof fetch = (input, init) => globalThis.fetch(input, init);

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

async function errorFromResponse(response: Response): Promise<ApiError> {
  const body = await readJson(response);
  const parsed = ErrorResponseSchema.safeParse(body);
  if (parsed.success) {
    return new ApiError(response.status, parsed.data.error, parsed.data.message);
  }
  return new ApiError(response.status, 'unknown', UNKNOWN_MESSAGE);
}

export function createApiClient(fetchFn: typeof fetch = defaultFetch, baseUrl = ''): ApiClient {
  const send = async (path: string, init?: RequestInit): Promise<Response> => {
    let response: Response;
    try {
      response = await fetchFn(baseUrl + path, init);
    } catch {
      throw new ApiError(0, 'network', NETWORK_MESSAGE);
    }
    if (!response.ok) {
      throw await errorFromResponse(response);
    }
    return response;
  };

  return {
    async getQueue(opts?: { limit?: number; kind?: CardKind }): Promise<QueueItem[]> {
      const params = new URLSearchParams();
      if (opts?.limit !== undefined) {
        params.set('limit', String(opts.limit));
      }
      if (opts?.kind !== undefined) {
        params.set('kind', opts.kind);
      }
      const query = params.toString();
      const response = await send(`/api/queue${query.length > 0 ? `?${query}` : ''}`);
      const body = await readJson(response);
      const parsed = QueueResponseSchema.safeParse(body);
      if (!parsed.success) {
        throw new ApiError(response.status, 'bad_response', BAD_RESPONSE_MESSAGE);
      }
      return parsed.data.items;
    },
    async postReview(request: ReviewRequest): Promise<ReviewResponse> {
      const response = await send('/api/reviews', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(request),
      });
      const body = await readJson(response);
      const parsed = ReviewResponseSchema.safeParse(body);
      if (!parsed.success) {
        throw new ApiError(response.status, 'bad_response', BAD_RESPONSE_MESSAGE);
      }
      return parsed.data;
    },
  };
}
