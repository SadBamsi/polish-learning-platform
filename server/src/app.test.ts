import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { Config } from './config.js';

const config: Config = { port: 3000, databaseUrl: './data/app.sqlite' };

describe('buildApp', () => {
  it('GET /health -> 200 {"status":"ok"}', async () => {
    const app = buildApp(config);

    const response = await app.inject({ method: 'GET', url: '/health' });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(JSON.parse(response.body)).toEqual({ status: 'ok' });

    await app.close();
  });

  it('не слушает порт: маршруты доступны через inject без listen', async () => {
    const app = buildApp(config);

    // Приложение собрано, но `listen` никто не вызывал — запросы проходят через inject.
    expect(app.server.listening).toBe(false);

    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);

    await app.close();
  });

  it('хранит конфиг на экземпляре приложения', async () => {
    const app = buildApp(config);

    expect(app.config).toEqual({ port: 3000, databaseUrl: './data/app.sqlite' });

    await app.close();
  });

  it('отдаёт 404 для неизвестного маршрута', async () => {
    const app = buildApp(config);

    const response = await app.inject({ method: 'GET', url: '/nope' });

    expect(response.statusCode).toBe(404);

    await app.close();
  });
});
