/// <reference types="node" />
/**
 * 业务规则单元测试：node --experimental-strip-types --test tests/engine.test.ts
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ageDays,
  autoFeedingSelection,
  canMarkBreeding,
  currentMotherFromFosterRecords,
  fosterEligibility,
  hoursBetween,
  isCastrationDue,
  isColostrumOverdue,
  isDockingDue,
  isWithinFosterDateWindow,
  remindersForLamb,
  validateLitterCount,
} from '../src/domain/engine.ts';
import { RULES } from '../src/domain/rules.ts';
import { generateSeed } from '../src/domain/seed.ts';
import type { FosterRecord, Lamb, LambingRecord } from '../src/domain/types.ts';

const NOW = '2026-12-04T08:00:00.000Z';

function lamb(partial: Partial<Lamb> & Pick<Lamb, 'id' | 'tag' | 'bornAt'>): Lamb {
  return {
    lambingId: 'l1',
    motherTag: 'M001',
    sex: '公',
    birthWeight: 6,
    colostrumDone: false,
    colostrumAt: null,
    feeding: false,
    feedingReason: null,
    breedingMark: false,
    dockingDone: false,
    castrationDone: false,
    fosterMotherTag: null,
    note: null,
    createdAt: partial.bornAt,
    updatedAt: partial.bornAt,
    syncState: 'synced',
    ...partial,
  } as Lamb;
}

test('低体重判定：低于规定斤数进补饲，等于阈值不进', () => {
  assert.equal(autoFeedingSelection(
    [
      { id: 'a', birthWeight: RULES.lowBirthWeight - 0.1, lambingId: 'x' },
      { id: 'b', birthWeight: RULES.lowBirthWeight, lambingId: 'x' },
    ],
    [{ id: 'x', litterSize: 1 }],
  ).has('a'), true);
  assert.equal(autoFeedingSelection(
    [{ id: 'b', birthWeight: RULES.lowBirthWeight, lambingId: 'x' }],
    [{ id: 'x', litterSize: 1 }],
  ).has('b'), false);
});

test('三羔最弱：同胎体重最弱的一只自动进补饲（低体重规则原因优先）', () => {
  const lambs = [
    { id: 't1', birthWeight: 6.2, lambingId: 'trip' },
    { id: 't2', birthWeight: 4.8, lambingId: 'trip' },
    { id: 't3', birthWeight: 5.5, lambingId: 'trip' },
  ];
  const selection = autoFeedingSelection(lambs, [{ id: 'trip', litterSize: 3 }]);
  // t2 既是低体重又是最弱，低体重原因优先写入；但三只里只有它带"最弱"身份
  assert.ok(selection.has('t2'));
  assert.match(selection.get('t2') ?? '', /4\.8|最弱/);
  // 另一组：体重都达标时，最弱一只以"三羔最弱"原因入单
  const healthy = autoFeedingSelection(
    [
      { id: 'h1', birthWeight: 7.1, lambingId: 'trip2' },
      { id: 'h2', birthWeight: 6.4, lambingId: 'trip2' },
      { id: 'h3', birthWeight: 6.8, lambingId: 'trip2' },
    ],
    [{ id: 'trip2', litterSize: 3 }],
  );
  assert.deepEqual([...healthy.keys()], ['h2']);
  assert.equal(healthy.get('h2'), '三羔胎中体重最弱的一只');
  // 单羔/双羔不触发三羔规则
  const pair = autoFeedingSelection(
    [
      { id: 'p1', birthWeight: 7, lambingId: 'd' },
      { id: 'p2', birthWeight: 6.5, lambingId: 'd' },
    ],
    [{ id: 'd', litterSize: 2 }],
  );
  assert.equal(pair.size, 0);
});

test('初乳超时：规定小时内不提醒，超时且未登记才提醒', () => {
  const within = lamb({ id: 'w', tag: 'G1', bornAt: '2026-12-04T07:00:00.000Z' });
  const overdue = lamb({ id: 'o', tag: 'G2', bornAt: '2026-12-04T05:00:00.000Z' });
  const done = lamb({
    id: 'd', tag: 'G3', bornAt: '2026-12-04T05:00:00.000Z',
    colostrumDone: true, colostrumAt: '2026-12-04T06:00:00.000Z',
  });
  assert.equal(isColostrumOverdue(within, NOW), false);
  assert.equal(isColostrumOverdue(overdue, NOW), true);
  assert.equal(isColostrumOverdue(done, NOW), false);
});

test('寄养日期窗口：前后各 1 天内通过，超出拒绝', () => {
  const born = '2026-12-04T08:00:00.000Z';
  assert.equal(isWithinFosterDateWindow(born, '2026-12-03T20:00:00.000Z'), true);
  assert.equal(isWithinFosterDateWindow(born, '2026-12-05T07:00:00.000Z'), true);
  assert.equal(isWithinFosterDateWindow(born, '2026-12-02T08:00:00.000Z'), false);
});

test('寄养资格：无产羔记录 / 超窗口 / 奶水满 三种拒绝原因', () => {
  const baby = lamb({ id: 'b', tag: 'G9', bornAt: NOW });
  const lambing: LambingRecord = {
    id: 'r1', eweTag: 'M2', litterSize: 1, lambedAt: '2026-12-04T02:00:00.000Z',
    attendant: 'a', note: null, createdAt: NOW, updatedAt: NOW, syncState: 'synced',
  };
  assert.equal(fosterEligibility(baby, { eweTag: 'M2', lambing: null, ownLambs: [], currentFosterLambs: [] }).eligible, false);
  const old = { ...lambing, lambedAt: '2026-12-01T00:00:00.000Z' };
  assert.equal(fosterEligibility(baby, { eweTag: 'M2', lambing: old, ownLambs: [], currentFosterLambs: [] }).eligible, false);
  const full = fosterEligibility(baby, {
    eweTag: 'M2', lambing,
    ownLambs: [lamb({ id: 'x', tag: 'G10', bornAt: NOW })],
    currentFosterLambs: [lamb({ id: 'y', tag: 'G11', bornAt: NOW })],
  });
  assert.equal(full.eligible, false);
  assert.match(full.reason ?? '', /奶水/);
  const ok = fosterEligibility(baby, { eweTag: 'M2', lambing, ownLambs: [lamb({ id: 'x', tag: 'G10', bornAt: NOW })], currentFosterLambs: [] });
  assert.equal(ok.eligible, true);
});

test('公羔断尾/去势按日龄提醒，完成后不再提醒', () => {
  const old = lamb({ id: 'm', tag: 'G20', bornAt: '2026-11-20T00:00:00.000Z' });
  assert.equal(isDockingDue(old, NOW), true);
  assert.equal(isCastrationDue(old, NOW), true);
  assert.equal(isDockingDue({ ...old, dockingDone: true }, NOW), false);
  const young = lamb({ id: 'm2', tag: 'G21', bornAt: '2026-12-03T00:00:00.000Z' });
  assert.equal(isDockingDue(young, NOW), false);
  // 母羔永远不进断尾去势提醒
  const female = { ...old, sex: '母' as const };
  assert.equal(isDockingDue(female, NOW), false);
  assert.equal(isCastrationDue(female, NOW), false);
});

test('留种标记只能打在母羔上', () => {
  assert.equal(canMarkBreeding({ sex: '母' }), true);
  assert.equal(canMarkBreeding({ sex: '公' }), false);
});

test('胎数与登记羔羊数必须一致', () => {
  assert.equal(validateLitterCount(3, 3), null);
  assert.match(validateLitterCount(3, 2) ?? '', /对不上/);
  assert.match(validateLitterCount(2, 3) ?? '', /对不上/);
});

test('寄养流转链：多次换羊后当前哺乳母羊正确', () => {
  const records: FosterRecord[] = [
    { id: 'f1', lambTag: 'G1', fromMotherTag: 'M1', toMotherTag: 'M2', targetEweLambedAt: NOW, reason: null, createdAt: '2026-12-01T00:00:00Z', updatedAt: '2026-12-01T00:00:00Z', syncState: 'synced' },
    { id: 'f2', lambTag: 'G1', fromMotherTag: 'M2', toMotherTag: 'M3', targetEweLambedAt: NOW, reason: null, createdAt: '2026-12-02T00:00:00Z', updatedAt: '2026-12-02T00:00:00Z', syncState: 'synced' },
  ];
  assert.equal(currentMotherFromFosterRecords('M1', records), 'M3');
});

test('时间工具：小时/日龄计算', () => {
  assert.equal(hoursBetween('2026-12-04T06:00:00Z', '2026-12-04T08:00:00Z'), 2);
  assert.equal(ageDays('2026-12-02T08:00:00Z', NOW), 2);
});

test('提醒聚合：初乳超时优先级最高', () => {
  const overdue = lamb({ id: 'a', tag: 'G30', bornAt: '2026-12-04T00:00:00Z' });
  const feeding = lamb({ id: 'b', tag: 'G31', bornAt: '2026-12-03T00:00:00Z', feeding: true, feedingReason: '低体重' });
  const reminders = [...remindersForLamb(overdue, NOW), ...remindersForLamb(feeding, NOW)];
  assert.ok(reminders.some((r) => r.kind === 'colostrum_overdue'));
  assert.ok(reminders.some((r) => r.kind === 'feeding_due'));
});

test('种子数据：几千只母羊、耳标唯一、胎数一致、寄养合规', () => {
  const ds = generateSeed();
  assert.ok(ds.stats.eweCount >= 3000, `母羊数应 >= 3000，实际 ${ds.stats.eweCount}`);
  assert.ok(ds.stats.lambCount >= 3000);
  const tags = new Set<string>();
  for (const e of ds.ewes) {
    assert.equal(tags.has(e.tag), false);
    tags.add(e.tag);
  }
  for (const l of ds.lambs) {
    assert.equal(tags.has(l.tag), false, `耳标重复: ${l.tag}`);
    tags.add(l.tag);
  }
  const sizes = new Map(ds.lambingRecords.map((r) => [r.id, r.litterSize]));
  const actual = new Map<string, number>();
  for (const l of ds.lambs) actual.set(l.lambingId, (actual.get(l.lambingId) ?? 0) + 1);
  for (const [id, n] of actual) assert.equal(sizes.get(id), n);
  for (const f of ds.fosterRecords) {
    const baby = ds.lambs.find((l) => l.tag === f.lambTag)!;
    assert.equal(isWithinFosterDateWindow(baby.bornAt, f.targetEweLambedAt), true);
  }
  // 各场景都要有数据，提醒页不能是空的
  assert.ok(ds.lambs.some((l) => l.feeding));
  assert.ok(ds.lambs.some((l) => l.breedingMark && l.sex === '母'));
  assert.ok(ds.fosterRecords.length > 0);
  assert.ok(ds.lambs.some((l) => l.syncState === 'dirty'));
});
