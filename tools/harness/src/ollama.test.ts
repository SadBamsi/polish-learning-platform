import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOllamaChat, describeFetchError, parseKeepAlive, parseThink } from './ollama.js';

describe('parseKeepAlive', () => {
  it('пустое значение — не задавать', () => {
    expect(parseKeepAlive(undefined)).toBeUndefined();
    expect(parseKeepAlive('  ')).toBeUndefined();
  });
  it('голое число превращается в секунды', () => {
    expect(parseKeepAlive('30')).toBe(30);
    expect(parseKeepAlive('0')).toBe(0);
    expect(parseKeepAlive('-1')).toBe(-1);
  });
  it('строки с единицей остаются строками', () => {
    expect(parseKeepAlive('30s')).toBe('30s');
    expect(parseKeepAlive('5m')).toBe('5m');
    expect(parseKeepAlive('1h30m')).toBe('1h30m');
  });
  it('мусор отвергается с понятным сообщением', () => {
    expect(() => parseKeepAlive('abc')).toThrowError(/OLLAMA_KEEP_ALIVE/);
    expect(() => parseKeepAlive('10x')).toThrowError(/OLLAMA_KEEP_ALIVE/);
  });
});

describe('createOllamaChat', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const okResponse = (): Response =>
    new Response(JSON.stringify({ message: { content: 'ok' } }), { status: 200 });

  it('передаёт keep_alive в запросе', async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const chat = createOllamaChat({ baseUrl: 'http://h:1/', model: 'm', keepAlive: '30s' });
    expect(await chat([{ role: 'user', content: 'x' }])).toBe('ok');
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(call[0]).toBe('http://h:1/api/chat');
    expect(JSON.parse(call[1].body as string)).toMatchObject({ keep_alive: '30s' });
  });

  it('не добавляет keep_alive, если он не задан', async () => {
    const fetchMock = vi.fn(async () => okResponse());
    vi.stubGlobal('fetch', fetchMock);
    await createOllamaChat({ baseUrl: 'http://h:1', model: 'm' })([]);
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(call[1].body as string)).not.toHaveProperty('keep_alive');
  });

  it('повторяет запрос при сетевой ошибке и в итоге успевает', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(okResponse());
    vi.stubGlobal('fetch', fetchMock);
    const chat = createOllamaChat({ baseUrl: 'http://h:1', model: 'm', retryDelaysMs: [1, 1] });
    expect(await chat([])).toBe('ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('после исчерпания повторов сообщает код причины', async () => {
    const err = Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    const fetchMock = vi.fn().mockRejectedValue(err);
    vi.stubGlobal('fetch', fetchMock);
    const chat = createOllamaChat({ baseUrl: 'http://h:1', model: 'm', retryDelaysMs: [1] });
    await expect(chat([])).rejects.toThrowError(/ECONNREFUSED/);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('не повторяет при HTTP-ошибке', async () => {
    const fetchMock = vi.fn(async () => new Response('boom', { status: 500 }));
    vi.stubGlobal('fetch', fetchMock);
    const chat = createOllamaChat({ baseUrl: 'http://h:1', model: 'm', retryDelaysMs: [1, 1] });
    await expect(chat([])).rejects.toThrowError(/500/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('describeFetchError', () => {
  it('без причины возвращает сообщение', () => {
    expect(describeFetchError(new Error('x'))).toBe('x');
  });
});

describe('parseThink', () => {
  it('разбирает булевы значения и уровни', () => {
    expect(parseThink(undefined)).toBeUndefined();
    expect(parseThink('true')).toBe(true);
    expect(parseThink('false')).toBe(false);
    expect(parseThink('low')).toBe('low');
  });
});

describe('think и num_predict в запросе', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it('передаёт think и num_predict', async () => {
    const fetchMock = vi.fn(
      async () => new Response(JSON.stringify({ message: { content: 'ok' } }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);
    await createOllamaChat({ baseUrl: 'http://h:1', model: 'm', think: 'low', numPredict: 100 })(
      [],
    );
    const call = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = JSON.parse(call[1].body as string);
    expect(sent.think).toBe('low');
    expect(sent.options.num_predict).toBe(100);
  });
  it('не повторяет при таймауте', async () => {
    const timeout = Object.assign(new Error('timeout'), { name: 'TimeoutError' });
    const fetchMock = vi.fn().mockRejectedValue(timeout);
    vi.stubGlobal('fetch', fetchMock);
    const chat = createOllamaChat({ baseUrl: 'http://h:1', model: 'm', retryDelaysMs: [1, 1] });
    await expect(chat([])).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
