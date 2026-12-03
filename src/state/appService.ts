// 应用服务层：页面只调用这里的方法，业务规则全部在此落地
import { repo } from '@/db/repo';
import { getDb } from '@/db/database';
import { nowIso, uid } from '@/db/mappers';
import {
  FosterRecord,
  Lamb,
  LambingRecord,
  LambSex,
  SyncState,
} from '@/domain/types';
import {
  autoFeedingSelection,
  canMarkBreeding,
  fosterEligibility,
  validateLitterCount,
} from '@/domain/engine';
import { LITTER_SIZES } from '@/domain/rules';

export class ValidationError extends Error {}

export interface LambDraft {
  tag: string;
  sex: LambSex;
  birthWeight: number;
  bornAt: string;
  note?: string | null;
}

export const appService = {
  // ---------------- 母羊 ----------------
  async findEwe(tag: string) {
    return repo.getEweByTag(tag.trim());
  },

  // ---------------- 耳标号查重（录入时即时反馈） ----------------
  async checkTagAvailable(tag: string): Promise<{ ok: boolean; reason?: string }> {
    const t = tag.trim();
    if (!/^[A-Za-z]\d{1,8}$/.test(t)) {
      return { ok: false, reason: '耳标号格式应为 1 位字母 + 数字，如 G00123' };
    }
    if (await repo.tagExists(t)) {
      return { ok: false, reason: `耳标号 ${t} 已存在，全社耳标号不能重复` };
    }
    return { ok: true };
  },

  /**
   * 登记一次产羔（单事务）：
   * - 胎数与羔羊数必须一致
   * - 每只羔羊耳标号全社唯一
   * - 低体重 / 三羔最弱自动进补饲名单
   */
  async registerLambing(input: {
    eweTag: string;
    litterSize: number;
    lambedAt: string;
    attendant: string;
    note?: string | null;
    lambs: LambDraft[];
  }): Promise<LambingRecord> {
    const eweTag = input.eweTag.trim();
    const ewe = await repo.getEweByTag(eweTag);
    if (!ewe) throw new ValidationError(`母羊耳标 ${eweTag} 不存在，请先核对`);
    if (!LITTER_SIZES.includes(input.litterSize as (typeof LITTER_SIZES)[number])) {
      throw new ValidationError('胎数只能是 1、2 或 3');
    }
    const countError = validateLitterCount(input.litterSize, input.lambs.length);
    if (countError) throw new ValidationError(countError);

    // 耳标号：本批次内部不重复，且与全库不冲突
    const batchTags = new Set<string>();
    for (const draft of input.lambs) {
      const tag = draft.tag.trim();
      if (batchTags.has(tag)) throw new ValidationError(`本胎中耳标号 ${tag} 重复`);
      batchTags.add(tag);
      const check = await this.checkTagAvailable(tag);
      if (!check.ok) throw new ValidationError(check.reason!);
      if (!(draft.birthWeight > 0)) throw new ValidationError(`羔羊 ${tag} 的体重必须大于 0`);
    }

    const ts = nowIso();
    const lambing: LambingRecord = {
      id: uid('lambing'),
      eweTag,
      litterSize: input.litterSize,
      lambedAt: input.lambedAt,
      attendant: input.attendant.trim() || '未登记',
      note: input.note ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'dirty' as SyncState,
    };

    const newLambs: Lamb[] = input.lambs.map((draft, idx) => ({
      id: uid('lamb'),
      tag: draft.tag.trim(),
      lambingId: lambing.id,
      motherTag: eweTag,
      sex: draft.sex,
      birthWeight: Math.round(draft.birthWeight * 10) / 10,
      bornAt: draft.bornAt,
      colostrumDone: false,
      colostrumAt: null,
      feeding: false,
      feedingReason: null,
      breedingMark: false,
      dockingDone: false,
      castrationDone: false,
      fosterMotherTag: null,
      note: draft.note ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'dirty' as SyncState,
    }));

    // 自动补饲：低体重 + 三羔最弱（把同胎新羔与存量羔羊一起送入规则引擎）
    const allLambs = await repo.listAllLambs();
    const allLambings = await repo.listAllLambings();
    const selection = autoFeedingSelection(
      [...allLambs, ...newLambs],
      [...allLambings, lambing],
    );
    for (const lamb of newLambs) {
      const reason = selection.get(lamb.id);
      if (reason) {
        lamb.feeding = true;
        lamb.feedingReason = reason;
      }
    }

    const database = await getDb();
    await database.withTransactionAsync(async () => {
      await repo.upsertLambing(lambing);
      for (const lamb of newLambs) await repo.upsertLamb(lamb);
    });
    return lambing;
  },

  // ---------------- 羔羊操作 ----------------
  async markColostrum(lambId: string): Promise<Lamb> {
    const lamb = await repo.getLamb(lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    if (lamb.colostrumDone) return lamb;
    lamb.colostrumDone = true;
    lamb.colostrumAt = nowIso();
    lamb.updatedAt = nowIso();
    lamb.syncState = 'dirty';
    await repo.upsertLamb(lamb);
    return lamb;
  },

  async setFeeding(lambId: string, feeding: boolean, reason?: string): Promise<Lamb> {
    const lamb = await repo.getLamb(lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    lamb.feeding = feeding;
    lamb.feedingReason = feeding ? reason ?? '人工标记补饲' : null;
    lamb.updatedAt = nowIso();
    lamb.syncState = 'dirty';
    await repo.upsertLamb(lamb);
    return lamb;
  },

  async toggleBreedingMark(lambId: string): Promise<Lamb> {
    const lamb = await repo.getLamb(lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    if (!lamb.breedingMark && !canMarkBreeding(lamb)) {
      throw new ValidationError('留种标记只能打在母羔上');
    }
    lamb.breedingMark = !lamb.breedingMark;
    lamb.updatedAt = nowIso();
    lamb.syncState = 'dirty';
    await repo.upsertLamb(lamb);
    return lamb;
  },

  async setDockingDone(lambId: string, done: boolean): Promise<Lamb> {
    const lamb = await repo.getLamb(lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    if (lamb.sex !== '公') throw new ValidationError('断尾提醒仅针对公羔');
    lamb.dockingDone = done;
    lamb.updatedAt = nowIso();
    lamb.syncState = 'dirty';
    await repo.upsertLamb(lamb);
    return lamb;
  },

  async setCastrationDone(lambId: string, done: boolean): Promise<Lamb> {
    const lamb = await repo.getLamb(lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    if (lamb.sex !== '公') throw new ValidationError('去势提醒仅针对公羔');
    lamb.castrationDone = done;
    lamb.updatedAt = nowIso();
    lamb.syncState = 'dirty';
    await repo.upsertLamb(lamb);
    return lamb;
  },

  // ---------------- 寄养 ----------------
  /**
   * 寄养给另一只母羊。规则：
   * - 目标母羊必须在羔羊出生前后规定天数内下羔
   * - 目标母羊奶水容量未满
   * - 全程记录流转（from -> to），羔羊当前哺乳母羊随之更新
   */
  async fosterLamb(input: { lambId: string; targetEweTag: string; reason?: string | null }): Promise<FosterRecord> {
    const lamb = await repo.getLamb(input.lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    const targetTag = input.targetEweTag.trim();
    const targetEwe = await repo.getEweByTag(targetTag);
    if (!targetEwe) throw new ValidationError(`目标母羊耳标 ${targetTag} 不存在`);

    const targetLambing = await repo.getLambingByEwe(targetTag);
    const nursing = await repo.listLambsNursedBy(targetTag);
    const ownLambs = nursing.filter((l) => l.motherTag === targetTag && !l.fosterMotherTag);
    const currentFosterLambs = nursing.filter((l) => l.fosterMotherTag === targetTag);

    const eligibility = fosterEligibility(
      lamb,
      { eweTag: targetTag, lambing: targetLambing, ownLambs, currentFosterLambs },
    );
    if (!eligibility.eligible) throw new ValidationError(eligibility.reason ?? '该母羊不具备寄养条件');

    const fromMother = lamb.fosterMotherTag ?? lamb.motherTag;
    if (fromMother === targetTag) {
      throw new ValidationError('该羔羊已经由这只母羊哺乳');
    }

    const ts = nowIso();
    const record: FosterRecord = {
      id: uid('foster'),
      lambTag: lamb.tag,
      fromMotherTag: fromMother,
      toMotherTag: targetTag,
      targetEweLambedAt: targetLambing!.lambedAt,
      reason: input.reason ?? null,
      createdAt: ts,
      updatedAt: ts,
      syncState: 'dirty',
    };

    lamb.fosterMotherTag = targetTag;
    lamb.updatedAt = ts;
    lamb.syncState = 'dirty';

    const database = await getDb();
    await database.withTransactionAsync(async () => {
      await repo.upsertFoster(record);
      await repo.upsertLamb(lamb);
    });
    return record;
  },

  /** 查一只母羊能否寄养某只羔羊（页面上做候选预览） */
  async evaluateFoster(lambId: string, targetEweTag: string) {
    const lamb = await repo.getLamb(lambId);
    if (!lamb) throw new ValidationError('羔羊不存在');
    const targetLambing = await repo.getLambingByEwe(targetEweTag.trim());
    const nursing = await repo.listLambsNursedBy(targetEweTag.trim());
    return fosterEligibility(lamb, {
      eweTag: targetEweTag.trim(),
      lambing: targetLambing,
      ownLambs: nursing.filter((l) => l.motherTag === targetEweTag.trim() && !l.fosterMotherTag),
      currentFosterLambs: nursing.filter((l) => l.fosterMotherTag === targetEweTag.trim()),
    });
  },
};
