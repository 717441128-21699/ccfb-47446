// 数据仓储：所有 SQL 集中在此，页面只调用仓储方法
import type * as SQLite from 'expo-sqlite';
import { getDb } from './database';
import {
  mapEwe,
  mapFoster,
  mapLamb,
  mapLambing,
  mapSyncIssue,
  mapSyncLog,
  nowIso,
  uid,
} from './mappers';
import {
  CollectionName,
  Ewe,
  FosterRecord,
  Lamb,
  LambingRecord,
  SyncIssue,
  SyncLog,
  SyncState,
} from '@/domain/types';

const b = (v: boolean) => (v ? 1 : 0);

export const repo = {
  // ---------------- 初始化 / 计数 ----------------
  async count(table: 'ewes' | 'lambing_records' | 'lambs' | 'foster_records'): Promise<number> {
    const db = await getDb();
    const row = (await db.getFirstAsync(`SELECT COUNT(*) AS c FROM ${table}`)) as { c: number };
    return row.c;
  },

  async isSeeded(): Promise<boolean> {
    return (await this.count('ewes')) > 0;
  },

  /** 整库清空（"重新生成演示数据"用） */
  async resetAll(): Promise<void> {
    const db = await getDb();
    await db.execAsync(`
      DELETE FROM sync_issues;
      DELETE FROM sync_logs;
      DELETE FROM foster_records;
      DELETE FROM lambs;
      DELETE FROM lambing_records;
      DELETE FROM ewes;
    `);
  },

  // ---------------- 母羊 ----------------
  async upsertEwe(e: Ewe): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO ewes (id, tag, age_years, pen, parity, note, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         tag=excluded.tag, age_years=excluded.age_years, pen=excluded.pen, parity=excluded.parity,
         note=excluded.note, updated_at=excluded.updated_at, sync_state=excluded.sync_state`,
      e.id, e.tag, e.ageYears, e.pen, e.parity, e.note, e.createdAt, e.updatedAt, e.syncState,
    );
  },

  async getEweByTag(tag: string): Promise<Ewe | null> {
    const db = await getDb();
    const row = await db.getFirstAsync('SELECT * FROM ewes WHERE tag = ?', tag);
    return row ? mapEwe(row as Record<string, unknown>) : null;
  },

  async listEwes(search?: string, limit = 50, offset = 0): Promise<Ewe[]> {
    const db = await getDb();
    if (search) {
      const rows = await db.getAllAsync(
        'SELECT * FROM ewes WHERE tag LIKE ? OR pen LIKE ? ORDER BY tag LIMIT ? OFFSET ?',
        `%${search}%`, `%${search}%`, limit, offset,
      );
      return rows.map((r) => mapEwe(r as Record<string, unknown>));
    }
    const rows = await db.getAllAsync('SELECT * FROM ewes ORDER BY tag LIMIT ? OFFSET ?', limit, offset);
    return rows.map((r) => mapEwe(r as Record<string, unknown>));
  },

  // ---------------- 产羔记录 ----------------
  async upsertLambing(r: LambingRecord): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO lambing_records (id, ewe_tag, litter_size, lambed_at, attendant, note, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         ewe_tag=excluded.ewe_tag, litter_size=excluded.litter_size, lambed_at=excluded.lambed_at,
         attendant=excluded.attendant, note=excluded.note, updated_at=excluded.updated_at,
         sync_state=excluded.sync_state`,
      r.id, r.eweTag, r.litterSize, r.lambedAt, r.attendant, r.note, r.createdAt, r.updatedAt, r.syncState,
    );
  },

  async getLambing(id: string): Promise<LambingRecord | null> {
    const db = await getDb();
    const row = await db.getFirstAsync('SELECT * FROM lambing_records WHERE id = ?', id);
    return row ? mapLambing(row as Record<string, unknown>) : null;
  },

  async getLambingByEwe(eweTag: string): Promise<LambingRecord | null> {
    const db = await getDb();
    const row = await db.getFirstAsync(
      'SELECT * FROM lambing_records WHERE ewe_tag = ? ORDER BY lambed_at DESC LIMIT 1',
      eweTag,
    );
    return row ? mapLambing(row as Record<string, unknown>) : null;
  },

  async listLambings(limit = 100, offset = 0): Promise<LambingRecord[]> {
    const db = await getDb();
    const rows = await db.getAllAsync(
      'SELECT * FROM lambing_records ORDER BY lambed_at DESC LIMIT ? OFFSET ?',
      limit, offset,
    );
    return rows.map((r) => mapLambing(r as Record<string, unknown>));
  },

  // ---------------- 羔羊 ----------------
  async upsertLamb(l: Lamb): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO lambs (id, tag, lambing_id, mother_tag, sex, birth_weight, born_at,
         colostrum_done, colostrum_at, feeding, feeding_reason, breeding_mark,
         docking_done, castration_done, foster_mother_tag, note, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         tag=excluded.tag, lambing_id=excluded.lambing_id, mother_tag=excluded.mother_tag,
         sex=excluded.sex, birth_weight=excluded.birth_weight, born_at=excluded.born_at,
         colostrum_done=excluded.colostrum_done, colostrum_at=excluded.colostrum_at,
         feeding=excluded.feeding, feeding_reason=excluded.feeding_reason,
         breeding_mark=excluded.breeding_mark, docking_done=excluded.docking_done,
         castration_done=excluded.castration_done, foster_mother_tag=excluded.foster_mother_tag,
         note=excluded.note, updated_at=excluded.updated_at, sync_state=excluded.sync_state`,
      l.id, l.tag, l.lambingId, l.motherTag, l.sex, l.birthWeight, l.bornAt,
      b(l.colostrumDone), l.colostrumAt, b(l.feeding), l.feedingReason, b(l.breedingMark),
      b(l.dockingDone), b(l.castrationDone), l.fosterMotherTag, l.note,
      l.createdAt, l.updatedAt, l.syncState,
    );
  },

  async getLambByTag(tag: string): Promise<Lamb | null> {
    const db = await getDb();
    const row = await db.getFirstAsync('SELECT * FROM lambs WHERE tag = ?', tag);
    return row ? mapLamb(row as Record<string, unknown>) : null;
  },

  async getLamb(id: string): Promise<Lamb | null> {
    const db = await getDb();
    const row = await db.getFirstAsync('SELECT * FROM lambs WHERE id = ?', id);
    return row ? mapLamb(row as Record<string, unknown>) : null;
  },

  /** 耳标号全社查重：母羊、羔羊耳标共用同一套号段规则，两边都不能撞 */
  async tagExists(tag: string): Promise<boolean> {
    const db = await getDb();
    const row = (await db.getFirstAsync(
      `SELECT
        (SELECT COUNT(*) FROM ewes WHERE tag = ?) +
        (SELECT COUNT(*) FROM lambs WHERE tag = ?) AS c`,
      tag, tag,
    )) as { c: number };
    return row.c > 0;
  },

  async listLambs(filter?: LambFilter, limit = 100, offset = 0): Promise<Lamb[]> {
    const db = await getDb();
    const where: string[] = [];
    const params: SQLite.SQLiteBindValue[] = [];
    if (filter?.feeding) where.push('feeding = 1');
    if (filter?.fostered) where.push('foster_mother_tag IS NOT NULL');
    if (filter?.breeding) where.push('breeding_mark = 1');
    if (filter?.sex) {
      where.push('sex = ?');
      params.push(filter.sex);
    }
    if (filter?.search) {
      where.push('(tag LIKE ? OR mother_tag LIKE ? OR foster_mother_tag LIKE ?)');
      params.push(`%${filter.search}%`, `%${filter.search}%`, `%${filter.search}%`);
    }
    const sql = `SELECT * FROM lambs ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
      ORDER BY born_at DESC LIMIT ? OFFSET ?`;
    params.push(limit, offset);
    const rows = await db.getAllAsync(sql, ...params);
    return rows.map((r) => mapLamb(r as Record<string, unknown>));
  },

  async listLambsByLambing(lambingId: string): Promise<Lamb[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM lambs WHERE lambing_id = ? ORDER BY born_at', lambingId);
    return rows.map((r) => mapLamb(r as Record<string, unknown>));
  },

  /** 某母羊当前正在哺乳的羔羊（亲生且未转出 + 正在寄养给她的） */
  async listLambsNursedBy(eweTag: string): Promise<Lamb[]> {
    const db = await getDb();
    const rows = await db.getAllAsync(
      `SELECT * FROM lambs WHERE foster_mother_tag = ?
        OR (mother_tag = ? AND foster_mother_tag IS NULL)`,
      eweTag, eweTag,
    );
    return rows.map((r) => mapLamb(r as Record<string, unknown>));
  },

  async listAllLambs(): Promise<Lamb[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM lambs');
    return rows.map((r) => mapLamb(r as Record<string, unknown>));
  },

  // ---------------- 寄养 ----------------
  async upsertFoster(f: FosterRecord): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      `INSERT INTO foster_records (id, lamb_tag, from_mother_tag, to_mother_tag,
         target_ewe_lambed_at, reason, created_at, updated_at, sync_state)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         lamb_tag=excluded.lamb_tag, from_mother_tag=excluded.from_mother_tag,
         to_mother_tag=excluded.to_mother_tag, target_ewe_lambed_at=excluded.target_ewe_lambed_at,
         reason=excluded.reason, updated_at=excluded.updated_at, sync_state=excluded.sync_state`,
      f.id, f.lambTag, f.fromMotherTag, f.toMotherTag, f.targetEweLambedAt, f.reason,
      f.createdAt, f.updatedAt, f.syncState,
    );
  },

  async listFosterByLamb(lambTag: string): Promise<FosterRecord[]> {
    const db = await getDb();
    const rows = await db.getAllAsync(
      'SELECT * FROM foster_records WHERE lamb_tag = ? ORDER BY created_at',
      lambTag,
    );
    return rows.map((r) => mapFoster(r as Record<string, unknown>));
  },

  async listAllFoster(): Promise<FosterRecord[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM foster_records ORDER BY created_at');
    return rows.map((r) => mapFoster(r as Record<string, unknown>));
  },

  // ---------------- 同步支持 ----------------
  async listDirty(collection: CollectionName): Promise<Array<Record<string, unknown>>> {
    const db = await getDb();
    return db.getAllAsync(`SELECT * FROM ${collection} WHERE sync_state = 'dirty'`);
  },

  async markSynced(collection: CollectionName, ids: string[]): Promise<void> {
    if (ids.length === 0) return;
    const db = await getDb();
    const placeholders = ids.map(() => '?').join(',');
    await db.runAsync(
      `UPDATE ${collection} SET sync_state = 'synced' WHERE id IN (${placeholders})`,
      ...ids,
    );
  },

  async setSyncState(collection: CollectionName, id: string, state: SyncState): Promise<void> {
    const db = await getDb();
    await db.runAsync(`UPDATE ${collection} SET sync_state = ? WHERE id = ?`, state, id);
  },

  async listAllEwes(): Promise<Ewe[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM ewes ORDER BY tag');
    return rows.map((r) => mapEwe(r as Record<string, unknown>));
  },

  async listAllLambings(): Promise<LambingRecord[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM lambing_records ORDER BY lambed_at');
    return rows.map((r) => mapLambing(r as Record<string, unknown>));
  },

  // ---------------- 同步日志 / 问题 ----------------
  async addSyncLog(log: Omit<SyncLog, 'id'>): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO sync_logs (id, kind, ok, record_count, message, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      uid('log'), log.kind, b(log.ok), log.recordCount, log.message, log.createdAt,
    );
  },

  async listSyncLogs(limit = 30): Promise<SyncLog[]> {
    const db = await getDb();
    const rows = await db.getAllAsync(
      'SELECT * FROM sync_logs ORDER BY created_at DESC LIMIT ?', limit,
    );
    return rows.map((r) => mapSyncLog(r as Record<string, unknown>));
  },

  async addSyncIssue(issue: Omit<SyncIssue, 'id'>): Promise<void> {
    const db = await getDb();
    await db.runAsync(
      'INSERT INTO sync_issues (id, collection, record_id, tag, reason, at) VALUES (?, ?, ?, ?, ?, ?)',
      uid('issue'), issue.collection, issue.recordId, issue.tag, issue.reason, issue.at,
    );
  },

  async listSyncIssues(): Promise<SyncIssue[]> {
    const db = await getDb();
    const rows = await db.getAllAsync('SELECT * FROM sync_issues ORDER BY at DESC');
    return rows.map((r) => mapSyncIssue(r as Record<string, unknown>));
  },

  async clearSyncIssues(): Promise<void> {
    const db = await getDb();
    await db.execAsync('DELETE FROM sync_issues');
  },

  // ---------------- 批量种子写入（单事务） ----------------
  async bulkSeed(dataset: {
    ewes: Ewe[];
    lambingRecords: LambingRecord[];
    lambs: Lamb[];
    fosterRecords: FosterRecord[];
  }): Promise<void> {
    const db = await getDb();
    await db.withTransactionAsync(async () => {
      for (const e of dataset.ewes) await this.upsertEwe(e);
      for (const r of dataset.lambingRecords) await this.upsertLambing(r);
      for (const l of dataset.lambs) await this.upsertLamb(l);
      for (const f of dataset.fosterRecords) await this.upsertFoster(f);
    });
  },
};

export interface LambFilter {
  feeding?: boolean;
  fostered?: boolean;
  breeding?: boolean;
  sex?: Lamb['sex'];
  search?: string;
}
