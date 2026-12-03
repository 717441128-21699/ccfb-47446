// 同步引擎：本机 SQLite <-> 模拟合作社后台
import { repo } from '@/db/repo';
import { getDb } from '@/db/database';
import { mapEwe, mapFoster, mapLamb, mapLambing, nowIso } from '@/db/mappers';
import { mockServer } from '@/server/mockServer';
import type {
  CollectionName,
  Ewe,
  FosterRecord,
  Lamb,
  LambingRecord,
  SyncPayload,
} from '@/domain/types';

export interface SyncResult {
  ok: boolean;
  pushed: number;
  pulled: number;
  issues: Array<{ collection: CollectionName; recordId: string; tag: string | null; reason: string }>;
  message: string;
}

const COLLECTIONS: CollectionName[] = ['ewes', 'lambing_records', 'lambs', 'foster_records'];

async function collectDirty(): Promise<SyncPayload> {
  const [ewes, lambing, lambs, foster] = await Promise.all([
    repo.listDirty('ewes'),
    repo.listDirty('lambing_records'),
    repo.listDirty('lambs'),
    repo.listDirty('foster_records'),
  ]);
  return {
    ewes: ewes.map((r) => mapEwe(r)),
    lambing_records: lambing.map((r) => mapLambing(r)),
    lambs: lambs.map((r) => mapLamb(r)),
    foster_records: foster.map((r) => mapFoster(r)),
  };
}

/**
 * 最后写入胜出：服务端记录较新才覆盖本机。
 * 先整表读出建索引，在内存中比较，再用单事务批量写回，
 * 避免几千条记录逐条 SELECT+UPSERT 把 wa-sqlite 的 Worker 消息队列打满。
 */
async function mergeIncoming(payload: SyncPayload): Promise<number> {
  const [localEwes, localLambings, localLambs, localFosters] = await Promise.all([
    repo.listAllEwes(),
    repo.listAllLambings(),
    repo.listAllLambs(),
    repo.listAllFoster(),
  ]);
  const eweByTag = new Map(localEwes.map((e) => [e.tag, e]));
  const lambingById = new Map(localLambings.map((r) => [r.id, r]));
  const lambByTag = new Map(localLambs.map((l) => [l.tag, l]));
  const fosterById = new Map(localFosters.map((f) => [f.id, f]));

  const ewesToWrite = payload.ewes.filter((r) => {
    const local = eweByTag.get(r.tag);
    return !local || r.updatedAt > local.updatedAt;
  }).map((r) => ({ ...r, syncState: 'synced' as const }));

  const lambingsToWrite = payload.lambing_records.filter((r) => {
    const local = lambingById.get(r.id);
    return !local || r.updatedAt > local.updatedAt;
  }).map((r) => ({ ...r, syncState: 'synced' as const }));

  const lambsToWrite = payload.lambs.filter((r) => {
    const local = lambByTag.get(r.tag);
    return !local || r.updatedAt > local.updatedAt;
  }).map((r) => ({ ...r, syncState: 'synced' as const }));

  const fostersToWrite = payload.foster_records.filter((r) => {
    const local = fosterById.get(r.id);
    return !local || r.updatedAt >= local.updatedAt;
  }).map((r) => ({ ...r, syncState: 'synced' as const }));

  const db = await getDb();
  await db.withTransactionAsync(async () => {
    for (const e of ewesToWrite) await repo.upsertEwe(e);
    for (const r of lambingsToWrite) await repo.upsertLambing(r);
    for (const l of lambsToWrite) await repo.upsertLamb(l);
    for (const f of fostersToWrite) await repo.upsertFoster(f);
  });

  return ewesToWrite.length + lambingsToWrite.length + lambsToWrite.length + fostersToWrite.length;
}

export const syncService = {
  async isOnline(): Promise<boolean> {
    return mockServer.isOnline();
  },

  async setOnline(online: boolean): Promise<void> {
    mockServer.setOnline(online);
  },

  async dirtyCounts(): Promise<Record<CollectionName, number>> {
    const out = {} as Record<CollectionName, number>;
    for (const c of COLLECTIONS) {
      out[c] = (await repo.listDirty(c)).length;
    }
    return out;
  },

  /** 完整同步：先推送本机变更，再拉取服务端数据合并 */
  async syncAll(): Promise<SyncResult> {
    const issues: SyncResult['issues'] = [];
    const dirty = await collectDirty();
    const dirtyTotal =
      dirty.ewes.length + dirty.lambing_records.length + dirty.lambs.length + dirty.foster_records.length;

    let pushed = 0;
    if (dirtyTotal > 0) {
      const resp = await mockServer.push(dirty);
      if (!resp.ok && !resp.data) {
        // 网络失败：全部保持 dirty，留待下次
        await repo.addSyncLog({
          kind: 'push',
          ok: false,
          recordCount: dirtyTotal,
          message: resp.error ?? '推送失败',
          createdAt: nowIso(),
        });
        return { ok: false, pushed: 0, pulled: 0, issues, message: resp.error ?? '推送失败' };
      }

      const data = resp.data!;
      pushed = data.accepted;

      // 服务端受理的记录本机置 synced；被拒收（耳标冲突）的保持 dirty 并写入问题清单
      await repo.markSynced('ewes', data.acceptedIds.ewes);
      await repo.markSynced('lambing_records', data.acceptedIds.lambing_records);
      await repo.markSynced('lambs', data.acceptedIds.lambs);
      await repo.markSynced('foster_records', data.acceptedIds.foster_records);

      for (const c of resp.conflicts ?? []) {
        issues.push({ collection: c.collection, recordId: c.recordId, tag: c.tag, reason: c.reason });
        await repo.addSyncIssue({
          collection: c.collection,
          recordId: c.recordId,
          tag: c.tag,
          reason: c.reason,
          at: nowIso(),
        });
      }

      await repo.addSyncLog({
        kind: 'push',
        ok: resp.ok,
        recordCount: pushed,
        message: resp.ok
          ? `推送 ${pushed} 条记录成功`
          : `推送完成：受理 ${pushed} 条，拒收 ${data.rejected} 条耳标冲突记录`,
        createdAt: nowIso(),
      });
    }

    // 拉取并合并
    const pullResp = await mockServer.pull();
    if (!pullResp.ok || !pullResp.data) {
      await repo.addSyncLog({
        kind: 'pull',
        ok: false,
        recordCount: 0,
        message: pullResp.error ?? '拉取失败',
        createdAt: nowIso(),
      });
      return {
        ok: false,
        pushed,
        pulled: 0,
        issues,
        message: `已推送 ${pushed} 条；拉取失败：${pullResp.error ?? '未知错误'}`,
      };
    }

    const pulled = await mergeIncoming(pullResp.data);
    await repo.addSyncLog({
      kind: 'pull',
      ok: true,
      recordCount: pulled,
      message: `拉取合并 ${pulled} 条记录`,
      createdAt: nowIso(),
    });

    return {
      ok: issues.length === 0,
      pushed,
      pulled,
      issues,
      message:
        issues.length > 0
          ? `同步完成：推送 ${pushed} 条、合并 ${pulled} 条，${issues.length} 条耳标冲突待处理`
          : `同步完成：推送 ${pushed} 条、合并 ${pulled} 条`,
    };
  },
};

/** 供首次启动调用：把种子快照灌进模拟服务端 */
export function seedMockServer(payload: SyncPayload): void {
  mockServer.seed(payload);
}
