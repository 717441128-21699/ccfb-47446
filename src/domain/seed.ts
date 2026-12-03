// 种子数据生成器：确定性伪随机（mulberry32），同一种子每次生成的数据完全一致
// 不依赖任何运行时 API，可在 Node 脚本、App 内、测试中复用
import type { Ewe, FosterRecord, Lamb, LambingRecord, SyncState } from './types';
import { RULES } from './rules';
import { autoFeedingSelection } from './engine';

/** 模拟"今天"——接羔季中的固定时间点，保证演示数据与提醒稳定可复现 */
export const SEED_NOW = new Date('2026-12-04T08:00:00+08:00').toISOString();

const EWE_COUNT = 3000;
/** 产羔季跨度 60 天，越靠近"现在"母羊越集中 */
const SEASON_DAYS = 60;
/** 脏数据（尚未同步）占比，用于演示离线队列与推送 */
const DIRTY_RATE = 0.15;

export interface SeedDataset {
  ewes: Ewe[];
  lambingRecords: LambingRecord[];
  lambs: Lamb[];
  fosterRecords: FosterRecord[];
  /** 模拟服务端初始持有的记录（已同步的那部分） */
  serverSnapshot: {
    ewes: Ewe[];
    lambingRecords: LambingRecord[];
    lambs: Lamb[];
    fosterRecords: FosterRecord[];
  };
  stats: {
    eweCount: number;
    lambingCount: number;
    lambCount: number;
    fosterCount: number;
  };
}

/** mulberry32 确定性随机数 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(rnd: () => number, arr: readonly T[]): T {
  return arr[Math.floor(rnd() * arr.length)];
}

function weightedLitterSize(rnd: () => number): 1 | 2 | 3 {
  const r = rnd();
  if (r < 0.42) return 1;
  if (r < 0.86) return 2;
  return 3;
}

function fmt(d: Date): string {
  return d.toISOString();
}

const PENS = ['A-1', 'A-2', 'A-3', 'B-1', 'B-2', 'B-3', 'C-1', 'C-2', 'D-1', 'D-2'];
const ATTENDANTS = ['巴特尔', '其其格', '苏和', '乌兰', '巴图', '娜仁'];
const LAMB_NOTES = ['', '', '', '脐带消毒已做', '产房保温灯处理', '胎衣已排出', '人工擦干净呼吸道'];

/** 产羔时间分布：偏向最近 14 天，保证初乳/补饲/断尾/去势各类提醒都有数据 */
function lambedAt(rnd: () => number, now: number): Date {
  const r = rnd();
  // 60% 落在最近 14 天，40% 均匀落在 14~60 天前
  const daysAgo = r < 0.6 ? rnd() * 14 : 14 + rnd() * (SEASON_DAYS - 14);
  const jitterMs = Math.floor(rnd() * 24 * 3600 * 1000);
  return new Date(now - daysAgo * 24 * 3600 * 1000 - jitterMs);
}

export function generateSeed(seed = 20261204): SeedDataset {
  const rnd = mulberry32(seed);
  const nowMs = new Date(SEED_NOW).getTime();

  const ewes: Ewe[] = [];
  const lambingRecords: LambingRecord[] = [];
  const lambs: Lamb[] = [];
  const fosterRecords: FosterRecord[] = [];
  const usedTags = new Set<string>();

  const takeTag = (prefix: string, n: number) => {
    const tag = `${prefix}${String(n).padStart(5, '0')}`;
    if (usedTags.has(tag)) throw new Error(`种子数据耳标冲突: ${tag}`);
    usedTags.add(tag);
    return tag;
  };

  // 1) 母羊群
  for (let i = 1; i <= EWE_COUNT; i++) {
    const tag = takeTag('M', i);
    const ageYears = 1 + Math.floor(rnd() * 7);
    const parity = 1 + Math.floor(rnd() * Math.min(ageYears, 6));
    const createdAt = fmt(new Date(nowMs - (90 + rnd() * 200) * 24 * 3600 * 1000));
    ewes.push({
      id: `ewe-${i}`,
      tag,
      ageYears,
      pen: pick(rnd, PENS),
      parity,
      note: rnd() < 0.08 ? '乳房偏大，注意观察' : null,
      createdAt,
      updatedAt: createdAt,
      syncState: 'synced',
    });
  }

  // 2) 产羔记录 + 羔羊
  let lambSeq = 1;
  for (let i = 0; i < ewes.length; i++) {
    const ewe = ewes[i];
    // 8% 的母羊尚未产羔（季节还在进行中）
    if (rnd() < 0.08) continue;

    const lambed = lambedAt(rnd, nowMs);
    const litterSize = weightedLitterSize(rnd);
    const lambingId = `lambing-${lambingRecords.length + 1}`;
    const attendant = pick(rnd, ATTENDANTS);

    const record: LambingRecord = {
      id: lambingId,
      eweTag: ewe.tag,
      litterSize,
      lambedAt: fmt(lambed),
      attendant,
      note: rnd() < 0.1 ? '夜间接产' : null,
      createdAt: fmt(lambed),
      updatedAt: fmt(lambed),
      syncState: 'synced',
    };

    const litterLambs: Lamb[] = [];
    for (let k = 0; k < litterSize; k++) {
      const tag = takeTag('G', lambSeq++);
      const sex = rnd() < 0.5 ? '公' : '母';
      // 体重（斤）：单羔偏重、多羔偏轻；三羔刻意拉开差距，保证有"最弱一只"
      // 全群低体重率约 15%，三羔胎最低羔稳定落在阈值附近
      let base = sex === '公' ? 7.6 : 7.1;
      if (litterSize === 2) base -= 1.1;
      if (litterSize === 3) base -= 1.6;
      const weight = Math.max(
        3.0,
        base + (rnd() - 0.5) * 1.8 - (litterSize === 3 ? k * 0.45 : 0),
      );
      const bornAt = fmt(new Date(lambed.getTime() + k * 3 * 60 * 1000));
      const ageH = (nowMs - new Date(bornAt).getTime()) / 3600000;

      // 初乳：92% 已吃上；未登记的里面保证有一部分超过规定小时数
      const colostrumDone = rnd() < 0.92 || ageH < RULES.colostrumHours;
      const colostrumAt = colostrumDone
        ? fmt(new Date(new Date(bornAt).getTime() + (0.4 + rnd() * 1.2) * 3600000))
        : null;

      litterLambs.push({
        id: `lamb-${tag}`,
        tag,
        lambingId,
        motherTag: ewe.tag,
        sex,
        birthWeight: Math.round(weight * 10) / 10,
        bornAt,
        colostrumDone,
        colostrumAt,
        feeding: false, // 稍后用规则引擎统一计算
        feedingReason: null,
        breedingMark: false,
        dockingDone: false,
        castrationDone: false,
        fosterMotherTag: null,
        note: (() => {
          const n = pick(rnd, LAMB_NOTES);
          return n === '' ? null : n;
        })(),
        createdAt: bornAt,
        updatedAt: bornAt,
        syncState: 'synced',
      });
    }
    lambingRecords.push(record);
    lambs.push(...litterLambs);
  }

  // 3) 规则引擎统一计算自动补饲名单（低体重 + 三羔最弱）
  const feedingMap = autoFeedingSelection(lambs, lambingRecords);
  for (const lamb of lambs) {
    const reason = feedingMap.get(lamb.id);
    if (reason) {
      lamb.feeding = true;
      lamb.feedingReason = reason;
    }
  }

  // 4) 留种标记：随机 4% 的母羔
  for (const lamb of lambs) {
    if (lamb.sex === '母' && rnd() < 0.04) {
      lamb.breedingMark = true;
      lamb.updatedAt = fmt(new Date(new Date(lamb.bornAt).getTime() + 2 * 3600000));
    }
  }

  // 5) 公羔断尾/去势完成情况：到日龄的按概率完成，刻意留下一批待办产生提醒
  for (const lamb of lambs) {
    if (lamb.sex !== '公') continue;
    const ageD = (nowMs - new Date(lamb.bornAt).getTime()) / 86400000;
    if (ageD >= RULES.dockingAgeDays && rnd() < 0.75) lamb.dockingDone = true;
    if (ageD >= RULES.castrationAgeDays && rnd() < 0.7) lamb.castrationDone = true;
    if (lamb.dockingDone || lamb.castrationDone) {
      lamb.updatedAt = fmt(new Date(new Date(lamb.bornAt).getTime() + RULES.castrationAgeDays * 86400000));
    }
  }

  // 6) 寄养：挑日期接近的母羊对，生成寄养流转记录（约 1.5%）
  const lambingByEwe = new Map(lambingRecords.map((r) => [r.eweTag, r]));
  const eweByTag = new Map(ewes.map((e) => [e.tag, e]));
  let fosterSeq = 0;
  for (const lamb of lambs) {
    if (rnd() >= 0.015 || lamb.fosterMotherTag) continue;
    const birthRecord = lambingByEwe.get(lamb.motherTag);
    if (!birthRecord) continue;
    // 找一只产羔时间在窗口内、胎数为 1 的母羊作为寄养目标（奶水余量足）
    const candidates = lambingRecords.filter(
      (r) =>
        r.eweTag !== lamb.motherTag &&
        r.litterSize === 1 &&
        Math.abs(new Date(r.lambedAt).getTime() - new Date(lamb.bornAt).getTime()) <=
          RULES.fosterDateWindowDays * 86400000,
    );
    if (candidates.length === 0) continue;
    const target = pick(rnd, candidates);
    if (!eweByTag.has(target.eweTag)) continue;
    fosterSeq++;
    const fosteredAt = fmt(new Date(new Date(lamb.bornAt).getTime() + (1 + rnd() * 5) * 3600000));
    fosterRecords.push({
      id: `foster-${fosterSeq}`,
      lambTag: lamb.tag,
      fromMotherTag: lamb.motherTag,
      toMotherTag: target.eweTag,
      targetEweLambedAt: target.lambedAt,
      reason: pick(rnd, ['生母拒哺', '生母奶水不足', '三羔寄养', '']),
      createdAt: fosteredAt,
      updatedAt: fosteredAt,
      syncState: 'synced',
    });
    lamb.fosterMotherTag = target.eweTag;
    lamb.updatedAt = fosteredAt;
  }

  // 7) 同步状态：随机抽 15% 的本季记录标记为 dirty（离线产生、待推送）
  const markDirty = <T extends { syncState: SyncState }>(rows: T[]) => {
    for (const row of rows) {
      if (rnd() < DIRTY_RATE) row.syncState = 'dirty';
    }
  };
  markDirty(lambingRecords);
  markDirty(lambs);
  markDirty(fosterRecords);

  const isSynced = (r: { syncState: SyncState }) => r.syncState === 'synced';

  return {
    ewes,
    lambingRecords,
    lambs,
    fosterRecords,
    serverSnapshot: {
      ewes: [...ewes],
      lambingRecords: lambingRecords.filter(isSynced),
      lambs: lambs.filter(isSynced),
      fosterRecords: fosterRecords.filter(isSynced),
    },
    stats: {
      eweCount: ewes.length,
      lambingCount: lambingRecords.length,
      lambCount: lambs.length,
      fosterCount: fosterRecords.length,
    },
  };
}
