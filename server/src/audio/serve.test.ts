import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { createDb, migrateDb, type AppDb } from '../db/db.js';
import { createSrs, type Srs } from '../srs/scheduler.js';

const AUDIO_BYTES = Buffer.from([0x52, 0x49, 0x46, 0x46, 0x00, 0x01, 0x02, 0x03]);
const SECRET = 'TOP-SECRET-CONTENT';

let root: string;
let audioDir: string;
let app: FastifyInstance | undefined;
let handle: ReturnType<typeof createDb>;
let db: AppDb;
let srs: Srs;

async function newTmpRoot(): Promise<string> {
  return mkdtemp(path.join(tmpdir(), 'audio-'));
}

beforeEach(async () => {
  root = await newTmpRoot();
  audioDir = path.join(root, 'audio');
  handle = createDb(':memory:');
  db = handle.db;
  migrateDb(db);
  srs = await createSrs();
});

afterEach(async () => {
  if (app !== undefined) {
    await app.close();
    app = undefined;
  }
  handle.close();
  await rm(root, { recursive: true, force: true });
});

function build(deps?: { withAudioDir: boolean }): FastifyInstance {
  const built = buildApp(
    { port: 0, databaseUrl: ':memory:' },
    deps?.withAudioDir === false ? { db, srs } : { db, srs, audioDir },
  );
  app = built;
  return built;
}

/** Кладёт файл `gosia/test.wav` в каталог аудио (создаёт подкаталог). */
async function writeSample(): Promise<void> {
  await mkdir(path.join(audioDir, 'gosia'), { recursive: true });
  await writeFile(path.join(audioDir, 'gosia', 'test.wav'), AUDIO_BYTES);
}

describe('registerAudioRoutes', () => {
  it('отдаёт файл из каталога аудио по /audio/...', async () => {
    await writeSample();

    const server = build();
    const response = await server.inject({
      method: 'GET',
      url: '/audio/gosia/test.wav',
    });

    expect(response.statusCode).toBe(200);
    expect(Buffer.from(response.rawPayload).equals(AUDIO_BYTES)).toBe(true);
    expect(response.headers['content-type'] ?? '').toMatch(/^audio\//);
  });

  it('поддерживает заголовок Range (206 и ровно запрошенные байты)', async () => {
    await writeSample();

    const server = build();
    const response = await server.inject({
      method: 'GET',
      url: '/audio/gosia/test.wav',
      headers: { range: 'bytes=0-3' },
    });

    expect(response.statusCode).toBe(206);
    expect(response.rawPayload.length).toBe(4);
    expect(Buffer.from(response.rawPayload).equals(AUDIO_BYTES.subarray(0, 4))).toBe(true);
  });

  it('отдаёт 404 для несуществующего файла', async () => {
    const server = build();
    const response = await server.inject({
      method: 'GET',
      url: '/audio/gosia/missing.wav',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toMatchObject({ error: 'not_found' });
  });

  it('не выпускает запросы за пределы каталога аудио', async () => {
    await writeSample();
    await writeFile(path.join(root, 'secret.txt'), SECRET);

    const server = build();

    const encoded = await server.inject({
      method: 'GET',
      url: '/audio/%2e%2e/secret.txt',
    });
    expect(encoded.statusCode).not.toBe(200);
    expect(encoded.body).not.toContain(SECRET);

    const plain = await server.inject({
      method: 'GET',
      url: '/audio/../secret.txt',
    });
    expect(plain.statusCode).not.toBe(200);
    expect(plain.body).not.toContain(SECRET);
  });

  it('не регистрирует маршруты /audio без audioDir в зависимостях', async () => {
    await writeSample();

    const server = build({ withAudioDir: false });

    const response = await server.inject({
      method: 'GET',
      url: '/audio/gosia/test.wav',
    });
    expect(response.statusCode).toBe(404);

    const health = await server.inject({ method: 'GET', url: '/health' });
    expect(health.statusCode).toBe(200);
    expect(health.json()).toEqual({ status: 'ok' });
  });

  it('создаёт каталог аудио, если его не было', async () => {
    const missing = path.join(root, 'nested', 'audio');
    expect(existsSync(missing)).toBe(false);

    const server = buildApp({ port: 0, databaseUrl: ':memory:' }, { db, srs, audioDir: missing });
    app = server;

    expect(existsSync(missing)).toBe(true);
  });
});
