import { fileURLToPath } from 'node:url';
import { loadConfig } from '../config.js';
import { createDb, migrateDb } from '../db/db.js';
import { loadPhrasesFile, syncPhrases } from './phrases.js';

const PHRASES_PATH = fileURLToPath(new URL('../../../content/phrases.json', import.meta.url));

function main(): void {
  const config = loadConfig(process.env);
  const handle = createDb(config.databaseUrl);
  try {
    migrateDb(handle.db);
    const entries = loadPhrasesFile(PHRASES_PATH);
    const result = syncPhrases(handle.db, entries);
    console.log(
      `Фразы: добавлено ${result.added}, обновлено ${result.updated}, без изменений ${result.unchanged}`,
    );
  } finally {
    handle.close();
  }
}

try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
