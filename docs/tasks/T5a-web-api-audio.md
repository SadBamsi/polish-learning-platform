# T5a. Клиент: API-клиент и аудиоплеер

Предусловие: T4 выполнена. Пакет `web/` создан нами (React 19, Vite; `web/package.json`, `web/vite.config.ts`, `web/index.html` защищены). Контракт — `@plp/shared`.

Цель: два модуля без React. Файлы: `web/src/api.ts`, `web/src/api.test.ts`, `web/src/audio.ts`, `web/src/audio.test.ts`. Больше ничего не трогай.

## Окружение (проверено)

- Тесты: `import { describe, expect, it, vi } from 'vitest'`. Для этих двух файлов jsdom НЕ нужен (`Response`, `fetch` есть в Node).
- Импорты относительные с суффиксом `.js`, типы через `import type`. Из контракта: `QueueResponseSchema`, `ReviewResponseSchema`, `ErrorResponseSchema` и типы `QueueItem`, `ReviewRequest`, `ReviewResponse`, `CardKind` из `@plp/shared`.
- Эндпоинты сервера: `GET /api/queue?limit=&kind=` → `{ items: QueueItem[] }`; `POST /api/reviews` с телом `{ cardId, rating }` → `ReviewResponse`. Ошибки: тело `ErrorResponse` (`{ error, message, issues? }`) со статусом 400/404/500.
- Запрещено: `any`, `as unknown`, `@ts-ignore`, приведения типов ответа. Типы получай только через `Схема.safeParse`.

## `api.ts`

```ts
export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string);
}
export interface ApiClient {
  getQueue(opts?: { limit?: number; kind?: CardKind }): Promise<QueueItem[]>;
  postReview(request: ReviewRequest): Promise<ReviewResponse>;
}
export function createApiClient(fetchFn?: typeof fetch, baseUrl?: string): ApiClient;
```

- По умолчанию `fetchFn = (input, init) => globalThis.fetch(input, init)`, `baseUrl = ''` (адрес = `baseUrl + '/api/queue?...'`). Параметры query добавляй через `URLSearchParams`, только заданные.
- `postReview`: метод POST, заголовок `content-type: application/json`, тело `JSON.stringify(request)`.
- Успешный (`response.ok`) ответ разбирай через соответствующую схему; не прошёл — `ApiError(response.status, 'bad_response', ...)`.
- Статус не 2xx: попробуй разобрать тело через `ErrorResponseSchema` и бросить `ApiError(status, error, message)`; если тело не JSON или не подходит — `ApiError(status, 'unknown', 'Ошибка сервера')`.
- Если `fetch` сам бросил исключение (нет сети) — `ApiError(0, 'network', 'Нет связи с сервером')`.

## `audio.ts`

```ts
export interface AudioPlayer {
  play(url: string): Promise<void>;
  stop(): void;
}
export interface AudioLike {
  currentTime: number;
  play(): Promise<void>;
  pause(): void;
}
export function audioUrl(path: string): string;
export function createBrowserAudioPlayer(factory?: (url: string) => AudioLike): AudioPlayer;
```

- `audioUrl('a/b c.wav')` → `/audio/a/b%20c.wav`: убери ведущие `/`, каждый сегмент пути закодируй `encodeURIComponent`, склей через `/`, добавь префикс `/audio/`.
- `createBrowserAudioPlayer`: по умолчанию `factory = (url) => new Audio(url)`. `play(url)` сначала останавливает предыдущее воспроизведение (`stop()`), создаёт новый объект и ждёт `await audio.play()`. `stop()` ставит на паузу текущий объект и обнуляет `currentTime`; без текущего — ничего не делает. Если `audio.play()` отклонён, `play` пробрасывает эту ошибку, но внутреннее состояние остаётся корректным (повторный `stop()` не падает).

## Тесты

`api.test.ts` (поддельный `fetch` через `vi.fn` возвращает `new Response(JSON.stringify(тело), { status })`):

1. `getQueue()` без параметров обращается к `/api/queue`; с `{ limit: 5, kind: 'listen_choose' }` — к `/api/queue?limit=5&kind=listen_choose`; возвращает массив `items`.
2. `postReview` шлёт POST с JSON-телом и заголовком, возвращает разобранный `ReviewResponse`.
3. 404 с телом `ErrorResponse` → `ApiError` со `status` 404 и `code: 'card_not_found'`.
4. 400 с `issues` → `ApiError` с `code: 'invalid_request'`.
5. Тело не JSON при статусе 500 → `ApiError` с `code: 'unknown'`.
6. Успех 200, но тело не по схеме → `code: 'bad_response'`.
7. `fetch` бросает `TypeError` → `ApiError` со `status` 0 и `code: 'network'`.
8. `baseUrl` подставляется перед путём.

`audio.test.ts` (поддельный `factory` возвращает объекты с `vi.fn`):

1. `audioUrl` для простого пути, пути с пробелом, пути с ведущим `/`, кириллического имени.
2. `play` создаёт объект по URL и вызывает `play()`.
3. Второй `play` останавливает первый (пауза, `currentTime` 0) до старта нового.
4. `stop` без воспроизведения не падает; после `play` ставит паузу и обнуляет `currentTime`.
5. Отклонённый `audio.play()` пробрасывается из `player.play`, затем `player.stop()` не падает.
