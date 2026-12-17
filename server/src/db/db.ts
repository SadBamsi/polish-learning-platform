import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import Database from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import * as schema from './schema.js';

export type AppSqlite = Database.Database;
export type AppDb = BetterSQLite3Database<typeof schema>;

export interface AppDbHandle {
  db: AppDb;
  sqlite: AppSqlite;
  close: () => void;
}

/**
 * Открывает соединение с SQLite.
 *
 * @param url путь к файлу БД либо `':memory:'`.
 */
export function createDb(url: string): AppDbHandle {
  const inMemory = url === ':memory:';
  if (!inMemory) {
    mkdirSync(dirname(url), { recursive: true });
  }

  const sqlite = new Database(url);
  sqlite.pragma('foreign_keys = ON');
  if (!inMemory) {
    sqlite.pragma('journal_mode = WAL');
  }

  const db = drizzle(sqlite, { schema });

  return {
    db,
    sqlite,
    close: () => {
      sqlite.close();
    },
  };
}

/**
 * Применяет миграции из `server/drizzle` (идемпотентно).
 */
export function migrateDb(db: AppDb): void {
  migrate(db, { migrationsFolder: fileURLToPath(new URL('../../drizzle', import.meta.url)) });
}
