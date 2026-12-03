/// <reference types="node" />
/**
 * 模拟后台服务单元测试：耳标唯一校验、离线失败、LWW 合并
 * node --experimental-strip-types --loader ./tests/ts-loader.mjs --test tests/mockServer.test.ts
 *
 * mockServer 依赖浏览器 localStorage，这里用最小内存桩替代
 */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

// ---- localStorage 内存桩（必须在 import 被测模块前安装到 globalThis ----）
class MemoryStorage {
  private map = new Map<string, string>();
  get length() { return this.map.size; }
  clear() { this.map.clear(); }
  getItem(k: string) { return this.map.has(k) ? this.map.get(k)! : null; }
  key(i: number) { return [...this.map.keys()][i] ?? null; }
  removeItem(k: string) { this.map.delete(k); }
  setItem(k: string, v: string) { this.map.set(k, v); }
}
(globalThis as Record<string, unknown>).localStorage = new MemoryStorage();

const { mockServer } = await import('../src/server/mockServer.ts');
import type { Ewe, Lamb, SyncPayload } from '../src/domain/types.ts';

const now = '2026-12-04T08:00:00.000Z';

function ewe(tag: string, updatedAt = now): Ewe {
  return {
    id: `ewe-${tag}`, tag, ageYears: 2, pen: 'A-1', parity: 1, note: null,
    createdAt: now, updatedAt, syncState: 'dirty',
  };
}

function lamb(tag: string, updatedAt = now): Lamb {
  return {
    id: `lamb-${tag}`, tag, lambingId: 'r1', motherTag: 'M1', sex: '公',
    birthWeight: 5.5, bornAt: now, colostrumDone: false, colostrumAt: null,
    feeding: false, feedingReason: null, breedingMark: false,
    dockingDone: false, castrationDone: false, fosterMotherTag: null,
    note: null, createdAt: now, updatedAt, syncState: 'dirty',
  };
}

function payload(partial: Partial<SyncPayload> = {}): SyncPayload {
  return { ewes: [], lambs: [], lambing_records: [], foster_records: [], ...partial };
}

beforeEach(() => {
  mockServer.reset();
  mockServer.setOnline(true);
});

test('离线时推送与拉取都失败，提示保存本机稍后同步', async () => {
  mockServer.setOnline(false);
  const resp = await mockServer.push(payload({ ewes: [ewe('M001')] }));
  assert.equal(resp.ok, false);
  assert.match(resp.error ?? '', /无信号/);
  const pull = await mockServer.pull();
  assert.equal(pull.ok, false);
});

test('首次推送成功并持久化', async () => {
  const resp = await mockServer.push(payload({ ewes: [ewe('M001')], lambs: [lamb('G001')] }));
  assert.equal(resp.ok, true);
  assert.equal(resp.data?.accepted, 2);
  assert.equal(mockServer.stats().ewes, 1);
  assert.equal(mockServer.stats().lambs, 1);
});

test('耳标号全社唯一：羔羊撞母羊耳标被拒收并返回冲突明细', async () => {
  await mockServer.push(payload({ ewes: [ewe('M001')] }));
  // 另一条羔羊记录盗用 M001 耳标
  const thief = lamb('M001');
  thief.id = 'lamb-thief';
  const resp = await mockServer.push(payload({ lambs: [thief] }));
  assert.equal(resp.ok, false);
  assert.equal(resp.data?.rejected, 1);
  assert.equal(resp.conflicts?.length, 1);
  assert.equal(resp.conflicts?.[0].tag, 'M001');
  assert.match(resp.conflicts?.[0].reason ?? '', /不能重复|占用/);
});

test('同批次内部耳标冲突也被识别', async () => {
  const a = lamb('G100');
  const b = lamb('G100');
  b.id = 'lamb-dup';
  const resp = await mockServer.push(payload({ lambs: [a, b] }));
  assert.equal(resp.ok, false);
  assert.equal(resp.data?.rejected, 1);
  // 第一条受理、第二条拒收
  assert.equal(resp.data?.accepted, 1);
});

test('最后写入胜出：较旧的更新不覆盖较新数据', async () => {
  await mockServer.push(payload({ ewes: [ewe('M001', '2026-12-04T10:00:00.000Z')] }));
  const stale = ewe('M001');
  stale.pen = 'OLD-PEN';
  stale.updatedAt = '2026-12-04T09:00:00.000Z';
  await mockServer.push(payload({ ewes: [stale] }));
  const pulled = await mockServer.pull();
  const serverCopy = pulled.data!.ewes.find((e) => e.tag === 'M001')!;
  assert.equal(serverCopy.pen, 'A-1'); // 旧值未覆盖
  assert.equal(serverCopy.syncState, 'synced');
});

test('拉取返回服务端全量数据', async () => {
  await mockServer.push(payload({ ewes: [ewe('M001'), ewe('M002')], lambs: [lamb('G001')] }));
  const pull = await mockServer.pull();
  assert.equal(pull.ok, true);
  assert.equal(pull.data!.ewes.length, 2);
  assert.equal(pull.data!.lambs.length, 1);
});
