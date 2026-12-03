// 合作社后台的本地模拟服务：
// - 数据存浏览器 localStorage（原生环境下降为内存 Map）
// - 可手动切换"有信号/无信号"，无信号时所有请求失败
// - 模拟网络延迟
// - 服务端做耳标号唯一性校验，冲突时返回明确错误
import type {
  CollectionName,
  Ewe,
  FosterRecord,
  Lamb,
  LambingRecord,
  ServerResponse,
  SyncPayload,
  TagConflict,
} from '@/domain/types';

const STORAGE_KEY = 'mock-coop-server-v1';
const ONLINE_KEY = 'mock-coop-online';

interface ServerStore {
  ewes: Record<string, Ewe>;
  lambs: Record<string, Lamb>;
  lambing_records: Record<string, LambingRecord>;
  foster_records: Record<string, FosterRecord>;
}

function memoryFallback(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    key: (i: number) => Array.from(map.keys())[i] ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

const storage: Storage =
  typeof localStorage !== 'undefined' ? localStorage : memoryFallback();

function loadStore(): ServerStore {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as ServerStore;
    } catch {
      // 数据损坏时重建
    }
  }
  return { ewes: {}, lambs: {}, lambing_records: {}, foster_records: {} };
}

function saveStore(store: ServerStore): void {
  storage.setItem(STORAGE_KEY, JSON.stringify(store));
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export const mockServer = {
  isOnline(): boolean {
    return storage.getItem(ONLINE_KEY) !== 'offline';
  },

  setOnline(online: boolean): void {
    storage.setItem(ONLINE_KEY, online ? 'online' : 'offline');
  },

  /** 用种子数据初始化服务端快照（仅当服务端为空时生效） */
  seed(snapshot: SyncPayload): void {
    const store = loadStore();
    if (Object.keys(store.ewes).length > 0) return;
    for (const e of snapshot.ewes) store.ewes[e.id] = { ...e, syncState: 'synced' };
    for (const r of snapshot.lambing_records)
      store.lambing_records[r.id] = { ...r, syncState: 'synced' };
    for (const l of snapshot.lambs) store.lambs[l.id] = { ...l, syncState: 'synced' };
    for (const f of snapshot.foster_records)
      store.foster_records[f.id] = { ...f, syncState: 'synced' };
    saveStore(store);
  },

  reset(): void {
    storage.removeItem(STORAGE_KEY);
  },

  stats(): { ewes: number; lambs: number; lambing: number; fosters: number } {
    const s = loadStore();
    return {
      ewes: Object.keys(s.ewes).length,
      lambs: Object.keys(s.lambs).length,
      lambing: Object.keys(s.lambing_records).length,
      fosters: Object.keys(s.foster_records).length,
    };
  },

  /**
   * 推送本地变更。服务端按 updatedAt 做最后写入胜出合并，
   * 同时全量校验耳标号唯一性，冲突记录逐条返回并拒收。
   */
  async push(payload: SyncPayload): Promise<
    ServerResponse<{ accepted: number; rejected: number; acceptedIds: Record<CollectionName, string[]> }>
  > {
    await delay(400 + Math.random() * 500);
    if (!this.isOnline()) {
      return { ok: false, error: '棚圈无信号，数据已保存在本机，回到有信号处再同步' };
    }

    const store = loadStore();
    const tagOwners = new Map<string, { collection: CollectionName; id: string }>();
    for (const [id, e] of Object.entries(store.ewes)) tagOwners.set(e.tag, { collection: 'ewes', id });
    for (const [id, l] of Object.entries(store.lambs)) tagOwners.set(l.tag, { collection: 'lambs', id });

    const conflicts: TagConflict[] = [];
    const acceptedIds: Record<CollectionName, string[]> = {
      ewes: [],
      lambing_records: [],
      lambs: [],
      foster_records: [],
    };

    const checkTag = (
      tag: string,
      selfId: string,
      collection: CollectionName,
    ): boolean => {
      const owner = tagOwners.get(tag);
      if (owner && owner.id !== selfId) {
        conflicts.push({
          collection,
          recordId: selfId,
          tag,
          reason: `耳标号 ${tag} 已被${owner.collection === 'ewes' ? '母羊' : '羔羊'}记录占用，全社耳标号不能重复`,
        });
        return false;
      }
      tagOwners.set(tag, { collection, id: selfId });
      return true;
    };

    const merge = <T extends { id: string; updatedAt: string }>(
      table: Record<string, T>,
      rows: T[],
      collection: CollectionName,
      tagOf?: (r: T) => string,
    ): void => {
      for (const row of rows) {
        if (tagOf && !checkTag(tagOf(row), row.id, collection)) continue;
        const existing = table[row.id];
        if (!existing || existing.updatedAt <= row.updatedAt) {
          table[row.id] = { ...row, syncState: 'synced' as const };
        }
        acceptedIds[collection].push(row.id);
      }
    };

    merge(store.ewes, payload.ewes, 'ewes', (r) => r.tag);
    merge(store.lambing_records, payload.lambing_records, 'lambing_records');
    merge(store.lambs, payload.lambs, 'lambs', (r) => r.tag);
    merge(store.foster_records, payload.foster_records, 'foster_records');

    saveStore(store);
    const accepted =
      acceptedIds.ewes.length +
      acceptedIds.lambing_records.length +
      acceptedIds.lambs.length +
      acceptedIds.foster_records.length;

    if (conflicts.length > 0) {
      return {
        ok: false,
        conflicts,
        data: { accepted, rejected: conflicts.length, acceptedIds },
        error: `${conflicts.length} 条记录耳标号冲突被服务端拒收`,
      };
    }
    return { ok: true, data: { accepted, rejected: 0, acceptedIds } };
  },

  /** 拉取服务端全量数据（模拟合作社主数据库） */
  async pull(): Promise<ServerResponse<SyncPayload>> {
    await delay(300 + Math.random() * 400);
    if (!this.isOnline()) {
      return { ok: false, error: '当前无信号，无法拉取合作社数据' };
    }
    const s = loadStore();
    return {
      ok: true,
      data: {
        ewes: Object.values(s.ewes),
        lambs: Object.values(s.lambs),
        lambing_records: Object.values(s.lambing_records),
        foster_records: Object.values(s.foster_records),
      },
    };
  },
};
