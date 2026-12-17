import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
  }
}

/**
 * Собирает Fastify-приложение. Порт НЕ открывается:
 * в тестах используется `app.inject`, в проде — `buildApp(config).listen(...)`.
 */
export function buildApp(config: Config): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorate('config', config);

  app.get('/health', async () => ({ status: 'ok' as const }));

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: 'not_found', path: request.url });
  });

  return app;
}
