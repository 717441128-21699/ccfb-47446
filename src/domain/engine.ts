// 纯函数业务规则引擎：不依赖 SQLite / React，可直接在 Node 下单元测试
import type { FosterRecord, Lamb, LambingRecord, Reminder } from './types';
import { RULES } from './rules';

const HOUR_MS = 3600 * 1000;
const DAY_MS = 24 * HOUR_MS;

export function hoursBetween(fromIso: string, toIso: string): number {
  return (new Date(toIso).getTime() - new Date(fromIso).getTime()) / HOUR_MS;
}

export function ageDays(bornAtIso: string, nowIso: string): number {
  return (new Date(nowIso).getTime() - new Date(bornAtIso).getTime()) / DAY_MS;
}

/** 低体重判定：低于规定斤数 */
export function isLowBirthWeight(birthWeight: number): boolean {
  return birthWeight < RULES.lowBirthWeight;
}

/**
 * 自动补饲判定：
 * 1) 出生体重低于规定斤数；或
 * 2) 三羔胎中体重最轻的那只
 * 返回应进入补饲名单的羔羊 id 集合及原因
 */
export function autoFeedingSelection(
  lambs: Array<Pick<Lamb, 'id' | 'birthWeight' | 'lambingId'>>,
  lambingRecords: Array<Pick<LambingRecord, 'id' | 'litterSize'>>,
): Map<string, string> {
  const result = new Map<string, string>();

  // 规则 1：低体重
  for (const lamb of lambs) {
    if (isLowBirthWeight(lamb.birthWeight)) {
      result.set(lamb.id, `出生体重 ${lamb.birthWeight.toFixed(1)} 斤，低于 ${RULES.lowBirthWeight} 斤`);
    }
  }

  // 规则 2：三羔里最弱（体重最轻）的一只
  const tripletGroups = new Map<string, typeof lambs>();
  const litterSizeById = new Map(lambingRecords.map((r) => [r.id, r.litterSize]));
  for (const lamb of lambs) {
    if (litterSizeById.get(lamb.lambingId) === 3) {
      const group = tripletGroups.get(lamb.lambingId) ?? [];
      group.push(lamb);
      tripletGroups.set(lamb.lambingId, group);
    }
  }
  for (const group of tripletGroups.values()) {
    if (group.length === 0) continue;
    // 体重相同则取耳标号排序靠前者，保证结果稳定可复现
    const weakest = [...group].sort((a, b) => a.birthWeight - b.birthWeight || a.id.localeCompare(b.id))[0];
    if (!result.has(weakest.id)) {
      result.set(weakest.id, '三羔胎中体重最弱的一只');
    }
  }
  return result;
}

/** 初乳是否超时：生下来规定小时内没有登记吃上初乳 */
export function isColostrumOverdue(lamb: Pick<Lamb, 'bornAt' | 'colostrumDone' | 'colostrumAt'>, nowIso: string): boolean {
  if (lamb.colostrumDone) return false;
  return hoursBetween(lamb.bornAt, nowIso) > RULES.colostrumHours;
}

/** 寄养日期窗口：目标母羊产羔日与羔羊出生日相差不超过规定天数（前后各 N 天） */
export function isWithinFosterDateWindow(lambBornAtIso: string, eweLambedAtIso: string): boolean {
  const diffDays = Math.abs(
    (new Date(lambBornAtIso).getTime() - new Date(eweLambedAtIso).getTime()) / DAY_MS,
  );
  return diffDays <= RULES.fosterDateWindowDays;
}

export interface FosterCandidateInput {
  eweTag: string;
  /** 该母羊本次产羔记录 */
  lambing: LambingRecord | null;
  /** 她亲生的羔羊（按胎数） */
  ownLambs: Lamb[];
  /** 当前正在寄养给她的羔羊（未再转出） */
  currentFosterLambs: Lamb[];
}

/**
 * 寄养母羊资格：
 * - 必须在规定日期窗口内下过羔（前后一两天）
 * - 奶水够：当前哺乳总数（亲生 + 在寄）未超过容量
 */
export function fosterEligibility(
  lamb: Pick<Lamb, 'id' | 'bornAt'>,
  candidate: FosterCandidateInput,
): { eligible: boolean; reason: string | null } {
  if (!candidate.lambing) {
    return { eligible: false, reason: '该母羊本季没有产羔记录' };
  }
  if (!isWithinFosterDateWindow(lamb.bornAt, candidate.lambing.lambedAt)) {
    return {
      eligible: false,
      reason: `该母羊产羔于 ${candidate.lambing.lambedAt.slice(0, 10)}，不在前后 ${RULES.fosterDateWindowDays} 天窗口内`,
    };
  }
  const nursingCount = candidate.ownLambs.length + candidate.currentFosterLambs.length;
  if (nursingCount >= RULES.fosterCapacity) {
    return {
      eligible: false,
      reason: `哺乳羔羊已达 ${nursingCount} 只，超过奶水容量 ${RULES.fosterCapacity} 只`,
    };
  }
  return { eligible: true, reason: null };
}

/** 公羔到规定日龄是否该断尾（未完成才提醒） */
export function isDockingDue(lamb: Pick<Lamb, 'sex' | 'bornAt' | 'dockingDone'>, nowIso: string): boolean {
  return lamb.sex === '公' && !lamb.dockingDone && ageDays(lamb.bornAt, nowIso) >= RULES.dockingAgeDays;
}

/** 公羔到规定日龄是否该去势（未完成才提醒） */
export function isCastrationDue(lamb: Pick<Lamb, 'sex' | 'bornAt' | 'castrationDone'>, nowIso: string): boolean {
  return lamb.sex === '公' && !lamb.castrationDone && ageDays(lamb.bornAt, nowIso) >= RULES.castrationAgeDays;
}

/** 补饲跟进：仍在补饲名单上、出生超过跟进间隔的羔羊持续提醒 */
export function isFeedingFollowDue(lamb: Pick<Lamb, 'feeding' | 'bornAt'>, nowIso: string): boolean {
  if (!lamb.feeding) return false;
  return hoursBetween(lamb.bornAt, nowIso) >= RULES.feedingFollowHours;
}

/**
 * 生成单只羔羊的全部提醒（已完成的事项不再提醒）
 */
export function remindersForLamb(lamb: Lamb, nowIso: string): Reminder[] {
  const out: Reminder[] = [];
  const base = { lambId: lamb.id, lambTag: lamb.tag, motherTag: lamb.fosterMotherTag ?? lamb.motherTag };

  if (isColostrumOverdue(lamb, nowIso)) {
    const overdueH = hoursBetween(lamb.bornAt, nowIso) - RULES.colostrumHours;
    out.push({
      ...base,
      kind: 'colostrum_overdue',
      title: `${lamb.tag} 初乳超时未登记`,
      detail: `出生已 ${Math.floor(hoursBetween(lamb.bornAt, nowIso))} 小时，超过 ${RULES.colostrumHours} 小时红线（超时 ${Math.floor(overdueH)} 小时）`,
      urgency: 100,
    });
  }

  if (isFeedingFollowDue(lamb, nowIso)) {
    out.push({
      ...base,
      kind: 'feeding_due',
      title: `${lamb.tag} 需要补饲跟进`,
      detail: `在补饲名单上（${lamb.feedingReason ?? '人工标记'}），出生 ${Math.floor(hoursBetween(lamb.bornAt, nowIso))} 小时`,
      urgency: 70,
    });
  }

  if (isDockingDue(lamb, nowIso)) {
    out.push({
      ...base,
      kind: 'docking_due',
      title: `${lamb.tag} 到断尾日龄`,
      detail: `公羔已 ${Math.floor(ageDays(lamb.bornAt, nowIso))} 日龄，规定 ${RULES.dockingAgeDays} 日龄断尾`,
      urgency: 50,
    });
  }

  if (isCastrationDue(lamb, nowIso)) {
    out.push({
      ...base,
      kind: 'castration_due',
      title: `${lamb.tag} 到去势日龄`,
      detail: `公羔已 ${Math.floor(ageDays(lamb.bornAt, nowIso))} 日龄，规定 ${RULES.castrationAgeDays} 日龄去势`,
      urgency: 50,
    });
  }
  return out;
}

export function buildAllReminders(lambs: Lamb[], nowIso: string): Reminder[] {
  return lambs
    .flatMap((lamb) => remindersForLamb(lamb, nowIso))
    .sort((a, b) => b.urgency - a.urgency || a.lambTag.localeCompare(b.lambTag));
}

/** 校验：同一胎登记羔羊数必须与胎数一致 */
export function validateLitterCount(litterSize: number, registeredCount: number): string | null {
  if (registeredCount !== litterSize) {
    return `胎数登记为 ${litterSize}，但已登记 ${registeredCount} 只羔羊，数量对不上`;
  }
  return null;
}

/** 留种标记只允许打在母羔上 */
export function canMarkBreeding(lamb: Pick<Lamb, 'sex'>): boolean {
  return lamb.sex === '母';
}

/** 寄养链路：根据寄养记录计算一只羔羊当前的哺乳母羊耳标 */
export function currentMotherFromFosterRecords(birthMotherTag: string, records: FosterRecord[]): string {
  let current = birthMotherTag;
  for (const r of [...records].sort((a, b) => a.createdAt.localeCompare(b.createdAt))) {
    if (r.fromMotherTag === current) current = r.toMotherTag;
  }
  return current;
}
