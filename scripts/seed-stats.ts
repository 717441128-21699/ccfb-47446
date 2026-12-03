/**
 * 种子数据统计与自检脚本：node --experimental-strip-types scripts/seed-stats.ts
 * 纯领域逻辑，不依赖 React Native / SQLite
 */
import { generateSeed } from '../src/domain/seed.ts';
import { buildAllReminders, isWithinFosterDateWindow } from '../src/domain/engine.ts';
import { RULES } from '../src/domain/rules.ts';
import { SEED_NOW } from '../src/domain/seed.ts';

const ds = generateSeed();

const lowWeight = ds.lambs.filter((l) => l.birthWeight < RULES.lowBirthWeight);
const tripletWeak = ds.lambs.filter((l) => l.feedingReason === '三羔胎中体重最弱的一只');
const colostrumOverdue = ds.lambs.filter(
  (l) => !l.colostrumDone && (new Date(SEED_NOW).getTime() - new Date(l.bornAt).getTime()) / 3600000 > RULES.colostrumHours,
);
const breeding = ds.lambs.filter((l) => l.breedingMark);
const malePendingDocking = ds.lambs.filter(
  (l) => l.sex === '公' && !l.dockingDone && (new Date(SEED_NOW).getTime() - new Date(l.bornAt).getTime()) / 86400000 >= RULES.dockingAgeDays,
);
const dirtyLambs = ds.lambs.filter((l) => l.syncState === 'dirty');

// 自检 1：耳标全局唯一
const allTags = [...ds.ewes.map((e) => e.tag), ...ds.lambs.map((l) => l.tag)];
const tagSet = new Set(allTags);
if (tagSet.size !== allTags.length) {
  throw new Error('耳标号存在重复！');
}

// 自检 2：胎数与羔羊数一致
const lambingIds = new Map(ds.lambingRecords.map((r) => [r.id, r.litterSize]));
const counts = new Map<string, number>();
for (const l of ds.lambs) counts.set(l.lambingId, (counts.get(l.lambingId) ?? 0) + 1);
for (const [id, n] of counts) {
  if (lambingIds.get(id) !== n) throw new Error(`产羔记录 ${id} 胎数与羔羊数不一致`);
}

// 自检 3：寄养都在日期窗口内
for (const f of ds.fosterRecords) {
  const lamb = ds.lambs.find((l) => l.tag === f.lambTag)!;
  if (!isWithinFosterDateWindow(lamb.bornAt, f.targetEweLambedAt)) {
    throw new Error(`寄养记录 ${f.id} 不在日期窗口内`);
  }
}

// 自检 4：留种标记只在母羔上
if (breeding.some((l) => l.sex !== '母')) throw new Error('存在公羔被打留种标记');

const reminders = buildAllReminders(ds.lambs, SEED_NOW);
const byKind = reminders.reduce<Record<string, number>>((acc, r) => {
  acc[r.kind] = (acc[r.kind] ?? 0) + 1;
  return acc;
}, {});

console.log('================ 接羔季演示数据自检 ================');
console.log(`母羊总数:        ${ds.stats.eweCount}`);
console.log(`产羔记录:        ${ds.stats.lambingCount}`);
console.log(`羔羊总数:        ${ds.stats.lambCount}`);
console.log(`寄养流转:        ${ds.stats.fosterCount}`);
console.log(`耳标唯一性:      ✓ ${allTags.length} 个耳标无重复`);
console.log(`胎数一致性:      ✓ 全部 ${ds.lambingRecords.length} 条产羔记录核对通过`);
console.log('----------------------------------------------------');
console.log(`低体重进补饲:    ${lowWeight.length} 只（阈值 ${RULES.lowBirthWeight} 斤）`);
console.log(`三羔最弱进补饲:  ${tripletWeak.length} 只`);
console.log(`补饲名单合计:    ${ds.lambs.filter((l) => l.feeding).length} 只`);
console.log(`初乳超时待办:    ${colostrumOverdue.length} 只（${RULES.colostrumHours} 小时红线）`);
console.log(`留种母羔:        ${breeding.length} 只`);
console.log(`公羔待断尾:      ${malePendingDocking.length} 只（${RULES.dockingAgeDays} 日龄）`);
console.log(`待同步脏羔羊:    ${dirtyLambs.length} 只`);
console.log('----------------------------------------------------');
console.log('提醒分布:', JSON.stringify(byKind, null, 2));
console.log(`服务端初始快照:  母羊 ${ds.serverSnapshot.ewes.length} / 羔羊 ${ds.serverSnapshot.lambs.length} / 寄养 ${ds.serverSnapshot.fosterRecords.length}`);
console.log('====================================================');
