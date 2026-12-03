// 合作社业务规则参数（集中配置，接羔季开始前可由社里统一调整）

export const RULES = {
  /** 出生体重低于该斤数 → 自动进补饲名单 */
  lowBirthWeight: 5.0,
  /** 出生后多少小时内必须登记吃上初乳，超时产生提醒 */
  colostrumHours: 2,
  /** 寄养母羊的产羔日期与羔羊出生日期允许的前后天数（±1 天） */
  fosterDateWindowDays: 1,
  /** 寄养母羊奶水容量：最多同时哺乳的羔羊数（含亲生羔） */
  fosterCapacity: 2,
  /** 公羔断尾日龄（天） */
  dockingAgeDays: 7,
  /** 公羔去势日龄（天） */
  castrationAgeDays: 10,
  /** 补饲跟进提醒：出生后每隔多少小时提醒一次，直到羔羊状况稳定被手动移除 */
  feedingFollowHours: 6,
} as const;

/** 胎数允许范围 */
export const LITTER_SIZES = [1, 2, 3] as const;

/** 提醒类型的中文展示名 */
export const REMINDER_LABELS: Record<string, string> = {
  colostrum_overdue: '初乳超时',
  feeding_due: '补饲跟进',
  docking_due: '断尾提醒',
  castration_due: '去势提醒',
};
