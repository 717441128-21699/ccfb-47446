// SQLite 连接管理与表结构
import * as SQLite from 'expo-sqlite';

export const DB_NAME = 'lambing.db';

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = openDb();
  }
  return dbPromise;
}

async function openDb(): Promise<SQLite.SQLiteDatabase> {
  // Web 端 wa-sqlite 使用默认打包的 wasm 与 Worker，无需自定义 wasmURL；
  // COOP/COEP 头已在 metro.config.js 中配置
  const db = await SQLite.openDatabaseAsync(DB_NAME);
  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS ewes (
      id TEXT PRIMARY KEY NOT NULL,
      tag TEXT NOT NULL UNIQUE,
      age_years INTEGER NOT NULL,
      pen TEXT NOT NULL,
      parity INTEGER NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lambing_records (
      id TEXT PRIMARY KEY NOT NULL,
      ewe_tag TEXT NOT NULL,
      litter_size INTEGER NOT NULL,
      lambed_at TEXT NOT NULL,
      attendant TEXT NOT NULL,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS lambs (
      id TEXT PRIMARY KEY NOT NULL,
      tag TEXT NOT NULL UNIQUE,
      lambing_id TEXT NOT NULL,
      mother_tag TEXT NOT NULL,
      sex TEXT NOT NULL,
      birth_weight REAL NOT NULL,
      born_at TEXT NOT NULL,
      colostrum_done INTEGER NOT NULL,
      colostrum_at TEXT,
      feeding INTEGER NOT NULL,
      feeding_reason TEXT,
      breeding_mark INTEGER NOT NULL,
      docking_done INTEGER NOT NULL,
      castration_done INTEGER NOT NULL,
      foster_mother_tag TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS foster_records (
      id TEXT PRIMARY KEY NOT NULL,
      lamb_tag TEXT NOT NULL,
      from_mother_tag TEXT NOT NULL,
      to_mother_tag TEXT NOT NULL,
      target_ewe_lambed_at TEXT NOT NULL,
      reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      sync_state TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_logs (
      id TEXT PRIMARY KEY NOT NULL,
      kind TEXT NOT NULL,
      ok INTEGER NOT NULL,
      record_count INTEGER NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sync_issues (
      id TEXT PRIMARY KEY NOT NULL,
      collection TEXT NOT NULL,
      record_id TEXT NOT NULL,
      tag TEXT,
      reason TEXT NOT NULL,
      at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_lambs_lambing ON lambs(lambing_id);
    CREATE INDEX IF NOT EXISTS idx_lambs_mother ON lambs(mother_tag);
    CREATE INDEX IF NOT EXISTS idx_lambs_foster ON lambs(foster_mother_tag);
    CREATE INDEX IF NOT EXISTS idx_lambs_sync ON lambs(sync_state);
    CREATE INDEX IF NOT EXISTS idx_lambing_ewe ON lambing_records(ewe_tag);
    CREATE INDEX IF NOT EXISTS idx_lambing_sync ON lambing_records(sync_state);
    CREATE INDEX IF NOT EXISTS idx_foster_lamb ON foster_records(lamb_tag);
    CREATE INDEX IF NOT EXISTS idx_ewes_pen ON ewes(pen);
  `);
  return db;
}

/** 仅供测试/重置使用：关闭并清空连接句柄 */
export async function closeDb(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    await db.closeAsync();
    dbPromise = null;
  }
}
