import { afterEach, describe, expect, it, vi } from 'vitest';
import { createOllamaChat, parseKeepAlive } from './ollama.js';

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
});
