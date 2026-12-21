import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { registerAudioRoutes } from './audio/serve.js';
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
 * Маршруты `/api/*` регистрируются только если передан `deps`,
 * раздача аудио по `/audio/*` — только если в `deps` задан `audioDir`.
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

    if (deps.audioDir !== undefined) {
      registerAudioRoutes(app, deps.audioDir);
    }
  }

  return app;
}
