import Database from 'better-sqlite3';
import type { MediaRow } from './types.js';

/**
 * Open DB and apply `page_size` before schema. On an existing DB file, SQLite may
 * keep the previous page size until a rebuild/VACUUM; see SQLite docs.
 */
export function openDatabase(dbPath: string): Database.Database {
  const db = new Database(dbPath);
  db.pragma('page_size = 4096');
  initSchema(db);
  return db;
}

function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS media (
      id TEXT PRIMARY KEY NOT NULL,
      type TEXT NOT NULL,
      timestamp INTEGER NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      file_path TEXT NOT NULL,
      duration INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_media_timestamp ON media(timestamp);
    CREATE INDEX IF NOT EXISTS idx_media_location ON media(lat, lng);
  `);
}

/** Run before bulk inserts (per pipeline requirements). */
export function applyInsertPragmas(db: Database.Database): void {
  db.pragma('journal_mode = OFF');
  db.pragma('synchronous = 0');
}

/** Run after pipeline completes. */
export function finalizeDatabase(db: Database.Database): void {
  db.exec('VACUUM;');
  db.exec('ANALYZE;');
}

export function getMediaById(db: Database.Database, id: string): MediaRow | undefined {
  const row = db
    .prepare('SELECT id, type, timestamp, lat, lng, file_path, duration FROM media WHERE id = ?')
    .get(id) as
    | {
        id: string;
        type: string;
        timestamp: number;
        lat: number;
        lng: number;
        file_path: string;
        duration: number | null;
      }
    | undefined;
  if (row === undefined) {
    return undefined;
  }
  return {
    id: row.id,
    type: row.type as MediaRow['type'],
    timestamp: row.timestamp,
    lat: row.lat,
    lng: row.lng,
    file_path: row.file_path,
    duration: row.duration,
  };
}

export function insertMedia(db: Database.Database, row: MediaRow): void {
  db.prepare(
    `INSERT INTO media (id, type, timestamp, lat, lng, file_path, duration)
     VALUES (@id, @type, @timestamp, @lat, @lng, @file_path, @duration)`
  ).run({
    id: row.id,
    type: row.type,
    timestamp: row.timestamp,
    lat: row.lat,
    lng: row.lng,
    file_path: row.file_path,
    duration: row.duration,
  });
}
