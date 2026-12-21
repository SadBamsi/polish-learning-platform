import path from 'node:path';
import { buildApp } from './app.js';
import { loadAudioDir, loadConfig } from './config.js';
import { createDb, migrateDb } from './db/db.js';
import { createSrs } from './srs/scheduler.js';

const config = loadConfig(process.env);
const handle = createDb(config.databaseUrl);

let dbClosed = false;
function closeDb(): void {
  if (dbClosed) {
    return;
  }
  dbClosed = true;
  handle.close();
}

try {
  migrateDb(handle.db);
  const srs = await createSrs();
  const audioDir = path.resolve(loadAudioDir(process.env));
  const app = buildApp(config, { db: handle.db, srs, audioDir });

  app.addHook('onClose', async () => {
    closeDb();
  });

  try {
    await app.listen({ port: config.port, host: '0.0.0.0' });
  } catch (error) {
    console.error('Не удалось запустить сервер:', error);
    await app.close();
    closeDb();
    process.exitCode = 1;
  }
} catch (error) {
  console.error('Не удалось запустить сервер:', error);
  closeDb();
  process.exitCode = 1;
}
