import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

/** Префикс, по которому клиент запрашивает аудиофайлы. */
export const AUDIO_PREFIX = '/audio/';

/**
 * Регистрирует раздачу файлов из каталога аудио по `/audio/...`.
 * Каталог создаётся, если его ещё нет; `@fastify/static` сам отдаёт
 * `Range`-запросы и не выпускает запросы за пределы корня.
 */
export function registerAudioRoutes(app: FastifyInstance, audioDir: string): void {
  const root = resolve(audioDir);
  mkdirSync(root, { recursive: true });

  app.register(fastifyStatic, {
    root,
    prefix: AUDIO_PREFIX,
  });
}
