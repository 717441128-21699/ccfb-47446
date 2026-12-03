// 全局数据引导：建库 -> 首次灌入种子数据 -> 初始化模拟后台 -> 暴露刷新机制
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { repo } from '@/db/repo';
import { generateSeed } from '@/domain/seed';
import { seedMockServer, syncService } from '@/server/syncService';
import { mockServer } from '@/server/mockServer';

interface DataContextValue {
  ready: boolean;
  online: boolean;
  setOnline: (v: boolean) => Promise<void>;
  stats: { ewes: number; lambings: number; lambs: number; fosters: number; serverLambs: number };
  /** 数据发生变更后调用，触发各页面重新查询 */
  refreshTick: number;
  refresh: () => void;
  /** 清空本机与模拟服务端并重新生成种子数据 */
  reseed: () => Promise<void>;
}

const DataContext = createContext<DataContextValue | null>(null);

async function bootstrap(): Promise<DataContextValue['stats']> {
  const seeded = await repo.isSeeded();
  if (!seeded) {
    const dataset = generateSeed();
    await repo.bulkSeed(dataset);
    // 模拟合作社后台初始持有"已同步"部分
    seedMockServer({
      ewes: dataset.serverSnapshot.ewes,
      lambing_records: dataset.serverSnapshot.lambingRecords,
      lambs: dataset.serverSnapshot.lambs,
      foster_records: dataset.serverSnapshot.fosterRecords,
    });
  }
  const [ewes, lambings, lambs, fosters] = await Promise.all([
    repo.count('ewes'),
    repo.count('lambing_records'),
    repo.count('lambs'),
    repo.count('foster_records'),
  ]);
  return {
    ewes,
    lambings,
    lambs,
    fosters,
    serverLambs: mockServer.stats().lambs,
  };
}

export function DataProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [online, setOnlineState] = useState(true);
  const [stats, setStats] = useState<DataContextValue['stats']>({
    ewes: 0, lambings: 0, lambs: 0, fosters: 0, serverLambs: 0,
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const bootGuard = useRef(false);

  useEffect(() => {
    if (bootGuard.current) return;
    bootGuard.current = true;
    (async () => {
      try {
        const s = await bootstrap();
        setStats(s);
        setOnlineState(await syncService.isOnline());
      } catch (e) {
        console.error('数据库初始化失败', e);
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const refresh = useCallback(() => setRefreshTick((t) => t + 1), []);

  const setOnline = useCallback(async (v: boolean) => {
    await syncService.setOnline(v);
    setOnlineState(v);
  }, []);

  const reseed = useCallback(async () => {
    await repo.resetAll();
    mockServer.reset();
    const dataset = generateSeed();
    await repo.bulkSeed(dataset);
    seedMockServer({
      ewes: dataset.serverSnapshot.ewes,
      lambing_records: dataset.serverSnapshot.lambingRecords,
      lambs: dataset.serverSnapshot.lambs,
      foster_records: dataset.serverSnapshot.fosterRecords,
    });
    const s = await bootstrap();
    setStats(s);
    refresh();
  }, [refresh]);

  const value = useMemo(
    () => ({ ready, online, setOnline, stats, refreshTick, refresh, reseed }),
    [ready, online, setOnline, stats, refreshTick, refresh, reseed],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const ctx = useContext(DataContext);
  if (!ctx) throw new Error('useData 必须在 DataProvider 内使用');
  return ctx;
}

/** 应用统一时钟：种子数据有自己的固定演示时钟，新登记记录使用真实时间 */
export function appNow(): string {
  return new Date().toISOString();
}

/** 日期时间输入框的本地值（YYYY-MM-DDTHH:mm） */
export function toLocalInputValue(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(v: string): string {
  return new Date(v).toISOString();
}
