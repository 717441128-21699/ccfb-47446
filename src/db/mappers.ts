// id 与时间工具（App 运行时用）
import type { Ewe, FosterRecord, Lamb, LambingRecord, SyncLog, SyncIssue } from '@/domain/types';

export function uid(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

// ---- 行映射：SQLite 存储 INTEGER 的布尔位 ----
type EweRow = Record<string, unknown>;

export function mapEwe(r: EweRow): Ewe {
  return {
    id: r.id as string,
    tag: r.tag as string,
    ageYears: r.age_years as number,
    pen: r.pen as string,
    parity: r.parity as number,
    note: (r.note as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    syncState: r.sync_state as Ewe['syncState'],
  };
}

export function mapLambing(r: EweRow): LambingRecord {
  return {
    id: r.id as string,
    eweTag: r.ewe_tag as string,
    litterSize: r.litter_size as number,
    lambedAt: r.lambed_at as string,
    attendant: r.attendant as string,
    note: (r.note as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    syncState: r.sync_state as LambingRecord['syncState'],
  };
}

export function mapLamb(r: EweRow): Lamb {
  return {
    id: r.id as string,
    tag: r.tag as string,
    lambingId: r.lambing_id as string,
    motherTag: r.mother_tag as string,
    sex: r.sex as Lamb['sex'],
    birthWeight: r.birth_weight as number,
    bornAt: r.born_at as string,
    colostrumDone: !!r.colostrum_done,
    colostrumAt: (r.colostrum_at as string | null) ?? null,
    feeding: !!r.feeding,
    feedingReason: (r.feeding_reason as string | null) ?? null,
    breedingMark: !!r.breeding_mark,
    dockingDone: !!r.docking_done,
    castrationDone: !!r.castration_done,
    fosterMotherTag: (r.foster_mother_tag as string | null) ?? null,
    note: (r.note as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    syncState: r.sync_state as Lamb['syncState'],
  };
}

export function mapFoster(r: EweRow): FosterRecord {
  return {
    id: r.id as string,
    lambTag: r.lamb_tag as string,
    fromMotherTag: r.from_mother_tag as string,
    toMotherTag: r.to_mother_tag as string,
    targetEweLambedAt: r.target_ewe_lambed_at as string,
    reason: (r.reason as string | null) ?? null,
    createdAt: r.created_at as string,
    updatedAt: r.updated_at as string,
    syncState: r.sync_state as FosterRecord['syncState'],
  };
}

export function mapSyncLog(r: EweRow): SyncLog {
  return {
    id: r.id as string,
    kind: r.kind as SyncLog['kind'],
    ok: !!r.ok,
    recordCount: r.record_count as number,
    message: r.message as string,
    createdAt: r.created_at as string,
  };
}

export function mapSyncIssue(r: EweRow): SyncIssue {
  return {
    id: r.id as string,
    collection: r.collection as SyncIssue['collection'],
    recordId: r.record_id as string,
    tag: (r.tag as string | null) ?? null,
    reason: r.reason as string,
    at: r.at as string,
  };
}
