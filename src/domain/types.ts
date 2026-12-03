// 领域模型类型定义

/** 同步状态：本地新建/修改后为 dirty，成功同步后为 synced */
export type SyncState = 'dirty' | 'synced';

/** 母羊 */
export interface Ewe {
  id: string;
  /** 耳标号，全社唯一 */
  tag: string;
  /** 年龄（岁） */
  ageYears: number;
  /** 棚圈号，如 A-3 */
  pen: string;
  /** 胎次（第几胎） */
  parity: number;
  /** 备注，例如 "乳房偏大" */
  note: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

/** 羔羊性别 */
export type LambSex = '公' | '母';

/** 羔羊 */
export interface Lamb {
  id: string;
  /** 耳标号，全社唯一 */
  tag: string;
  /** 所属产羔记录 id */
  lambingId: string;
  /** 生母耳标号（冗余存储，断网时列表也能直接展示） */
  motherTag: string;
  sex: LambSex;
  /** 出生体重（斤） */
  birthWeight: number;
  /** 出生时间 ISO 字符串 */
  bornAt: string;
  /** 初乳：是否已吃上 */
  colostrumDone: boolean;
  /** 初乳登记时间 */
  colostrumAt: string | null;
  /** 是否进入补饲名单 */
  feeding: boolean;
  /** 加入补饲名单的原因，如 "低体重"、"三羔最弱"、"人工标记" */
  feedingReason: string | null;
  /** 留种标记（仅母羔可打） */
  breedingMark: boolean;
  /** 断尾是否完成（公羔） */
  dockingDone: boolean;
  /** 去势是否完成（公羔） */
  castrationDone: boolean;
  /** 当前寄养母羊耳标号；null 表示仍由生母哺乳 */
  fosterMotherTag: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

/** 一次产羔（一只母羊一胎一条记录） */
export interface LambingRecord {
  id: string;
  /** 母羊耳标号 */
  eweTag: string;
  /** 登记的胎数（1/2/3），必须与实际登记羔羊数一致才能保存 */
  litterSize: number;
  /** 产羔时间 ISO 字符串 */
  lambedAt: string;
  /** 接羔员姓名 */
  attendant: string;
  note: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

/** 寄养流转记录（换给了哪只母羊，全过程可追溯） */
export interface FosterRecord {
  id: string;
  lambTag: string;
  /** 寄养来源母羊（生母或上一任寄养母羊） */
  fromMotherTag: string;
  /** 寄养目标母羊 */
  toMotherTag: string;
  /** 寄养时目标母羊的产羔日期，用于校验"前后一两天内下羔" */
  targetEweLambedAt: string;
  reason: string | null;
  createdAt: string;
  updatedAt: string;
  syncState: SyncState;
}

/** 同步日志（每次推送/拉取留痕） */
export interface SyncLog {
  id: string;
  kind: 'push' | 'pull';
  ok: boolean;
  /** 本次处理记录数 */
  recordCount: number;
  message: string;
  createdAt: string;
}

/** 提醒类型 */
export type ReminderKind =
  | 'colostrum_overdue' // 初乳超时未登记
  | 'feeding_due' // 补饲跟进
  | 'docking_due' // 公羔断尾
  | 'castration_due'; // 公羔去势

export interface Reminder {
  kind: ReminderKind;
  lambId: string;
  lambTag: string;
  motherTag: string;
  title: string;
  detail: string;
  /** 紧急程度，用于排序 */
  urgency: number;
}

/** 同步冲突明细（服务端校验耳标唯一性后返回） */
export interface TagConflict {
  collection: CollectionName;
  recordId: string;
  tag: string;
  reason: string;
}

/** 模拟服务端返回结构 */
export interface ServerResponse<T = unknown> {
  ok: boolean;
  data?: T;
  error?: string;
  /** 耳标冲突明细 */
  conflicts?: TagConflict[];
}

/** 本地集合名（同步引擎按集合批量处理） */
export type CollectionName = 'ewes' | 'lambs' | 'lambing_records' | 'foster_records';

export interface SyncPayload {
  ewes: Ewe[];
  lambs: Lamb[];
  lambing_records: LambingRecord[];
  foster_records: FosterRecord[];
}

/** 同步冲突/问题记录，展示在同步页 */
export interface SyncIssue {
  id: string;
  collection: CollectionName;
  recordId: string;
  tag: string | null;
  reason: string;
  at: string;
}
