import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { registerApiRoutes, type ApiDeps } from './api/routes.js';

declare module 'fastify' {
  interface FastifyInstance {
    config: Config;
  }
}

/**
 * Собирает Fastify-приложение. Порт НЕ открывается:
 * в тестах используется `app.inject`, в проде — `buildApp(config).listen(...)`.
 *
 * Маршруты `/api/*` регистрируются только если передан `deps`.
 */
export function buildApp(config: Config, deps?: ApiDeps): FastifyInstance {
  const app = Fastify({ logger: false });

  app.decorate('config', config);

  app.get('/health', async () => ({ status: 'ok' as const }));

  app.setNotFoundHandler((request, reply) => {
    reply.code(404).send({ error: 'not_found', path: request.url });
  });

  if (deps !== undefined) {
    registerApiRoutes(app, deps);
  }

  return app;
}
