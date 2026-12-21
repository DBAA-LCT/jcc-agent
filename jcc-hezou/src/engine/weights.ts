/**
 * 推荐引擎的全部可调参数。数值都来自 S19「棱彩音乐盛典」的规则或 DataTFT 攻略，
 * 改版后只需要调这里，不用动引擎逻辑。
 */
import type { StageKey } from '../types.ts'
export const W = {
  // ---- 羁绊 ----
  /** 每达到一档的基础分，再乘以该档的颜色系数 */
  tierBase: 1.0,
  /** 档位颜色系数：下标 1 铜 2 银 3 金 4 棱彩 */
  colorMult: [0, 1.0, 1.15, 1.35, 1.6],
  /** 专属（单人）羁绊只代表棋子自身特性 */
  uniqueTrait: 0.25,
  /** 非专属羁绊只在场上出现、还没到第一档：只对凑 9 羁绊有意义 */
  traitCount: 0.35,
  /** 非专属羁绊每激活一档的额外加分：激活的羁绊越多，全队拿到的增益越多 */
  activated: 0.35,

  // ---- 合奏 ----
  minHezou: 3,
  /** 3 合奏：开始稳定累计灵光（档位分另算，这里是策略价值） */
  hezou3: 1.0,
  /** 5 合奏只在不拆关键羁绊时才值得，所以额外加分不高 */
  hezou5: 0.5,

  // ---- 解锁条件（游戏内规则）----
  unlockLevel: 9,
  unlockTraits: 9,
  sonaLevel: 10,
  lingguang: 20,

  // ---- 解锁板面 ----
  /**
   * 解锁板面打分权重：一张一费卡比多带一张攻略主力更拖前期节奏（1.1M > 1M），
   * 所以先按「少一费卡、多攻略主力」权衡，再用攻略主力之间的强度打破平局。
   * 实测 40 组：一费卡 41 张降到 24 张，攻略棋子只少 13 个，解锁约束全过。
   */
  unlockScore: { guideUnit: 1_000_000, oneCost: 1_100_000, guideRank: 1_000 },
  /** 解锁板面按棋子费用扣分（在「攻略主力一样多、一费卡一样少」的前提下生效）：二费卡也比高费卡拖节奏 */
  unlockCostPenalty: { 1: 0.8, 2: 0.3 } as Record<number, number>,

  // ---- 前后排 ----
  frontMin: { 9: 3, 10: 4 } as Record<number, number>,
  frontMax: { 9: 5, 10: 6 } as Record<number, number>,
  backMin: { 9: 2, 10: 3 } as Record<number, number>,
  frontPenalty: 2.5,
  frontOverflowPenalty: 1.5,
  backPenalty: 1.5,
  noTankPenalty: 2.0,

  // ---- 棋子强度 = 基础(费用) × 商店概率系数 × (1 + priorWeight × 先验) ----
  baseByCost: { 1: 0.4, 2: 0.6, 3: 0.85, 4: 1.15, 5: 1.5, 7: 1.5 } as Record<number, number>,
  oddsFloor: 0.4,
  oddsScale: 0.6,
  oddsRef: 32,
  priorWeight: 0.25,
  priorClamp: 3.0,
  /** 需要满足解锁条件才能上场的棋子打折：8 级时多半还没解锁，越往后越可能已经解锁 */
  lockedFactor: { 8: 0.5, 9: 0.8, 10: 0.9 } as Record<number, number>,
  /** DataTFT「合奏十七」阵容里的棋子加权：棋子强度先验偏向攻略板面 */
  anchorBoost: 3.0,
  /** 靠专属强化才能玩的阵容：它们的出装和备选推荐都要降权 */
  heroAugment: /强化|爆梗重拳|狂斧渐强音/,
  /** 乐队收益打平时的偏好：心之钢给娑娜额外回蓝，K/DA 减技能法耗 */
  bandBias: { DA_Heartsteel19: 0.15, DA_KDA19: 0.1, DA_TrueDamage19: 0.05, DA_Pentakill19: 0.05, DA_IonicSpark19: 0 } as Record<
    string,
    number
  >,
} as const

/** DataTFT 上的锚点阵容名称关键字 */
export const ANCHOR_TITLE = '合奏十七'

/** 三个阶段：解锁板面只上一轮，解锁后换成攻略的固定阵容，10 级补上娑娜 */
export const STAGES: { key: StageKey; level: number; title: string; desc: string }[] = [
  { key: 'lv9pre', level: 9, title: '9 级 · 解锁前', desc: '激活 9 羁绊，解锁史密奇' },
  { key: 'lv9', level: 9, title: '9 级 · 解锁后', desc: '史密奇上场，保留 3 合奏' },
  { key: 'lv10', level: 10, title: '10 级 · 大成', desc: '固定阵容 + 娑娜，不为攒灵光硬凑合奏' },
]
