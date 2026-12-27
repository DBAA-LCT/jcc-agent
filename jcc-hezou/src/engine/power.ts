/**
 * 阵容战力评级：DataTFT 自带的 S/A/B/C/D 和 score 都偏「热度」，
 * 和实战强弱对不上（前四 76%、登顶 52.9% 的「心之钢 琴女」连 score 都是空）。
 * 这里只用实战结果算强度，另给热度分，两个维度分开，不混为一谈。
 */
import { COMPS } from './dataset.ts'
import type { Comp } from '../types.ts'

export interface Power {
  /** 强度分 0~100，越高越强 */
  score: number
  /** 重算评级 S/A/B/C/D */
  tier: string
  /** 出场率极低（几十局以内），样本不足 */
  lowSample: boolean
  /** 登场率（%），代表热度 */
  playRate: number
  /** 热度分 0~100，按全榜最高登场率归一 */
  heat: number
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

const statOf = (comp: Comp) => comp.stats.grandmaster ?? comp.stats.challenger

/** 全榜最高登场率，用于热度归一 */
export const MAX_PLAY_RATE = Math.max(
  0.01,
  ...COMPS.map((c) => statOf(c)?.play_rate_pct ?? 0),
)

/** 登场率低于 0.01%（约 47 局 / 47 万局）才算样本不足；0.06% 已有约 280 局，足够可信 */
export const LOW_SAMPLE_PLAY = 0.01

/**
 * 强度分 = 平均名次 40% + 前四率 30% + 登顶率 30%（登顶率按 2.2 倍放大后封顶 100）。
 * 登场率不参与打折：冷门不等于弱，只在样本极低时向均值温和收缩。
 */
export function compPower(comp: Comp, maxPlayRate = MAX_PLAY_RATE): Power {
  const stat = statOf(comp)
  if (!stat) return { score: 0, tier: 'D', lowSample: true, playRate: 0, heat: 0 }
  const top4 = clamp(stat.top4_rate_pct ?? 0, 0, 100)
  const win = clamp(stat.win_rate_pct ?? 0, 0, 100)
  const place = clamp(stat.avg_place ?? 9, 1, 9)
  const play = clamp(stat.play_rate_pct ?? 0, 0, 100)

  const placePart = ((9 - place) / 8) * 100
  let score = placePart * 0.4 + top4 * 0.3 + Math.min(100, win * 2.2) * 0.3

  const lowSample = play < LOW_SAMPLE_PLAY
  // 几场对局的偶然高分向均值收缩，但不封顶成 C/D，避免误杀低登场率的真版本答案
  if (lowSample) score = 45 + (score - 45) * 0.6
  score = clamp(score, 0, 100)

  const tier = score >= 60 ? 'S' : score >= 45 ? 'A' : score >= 32 ? 'B' : score >= 18 ? 'C' : 'D'
  return { score, tier, lowSample, playRate: play, heat: clamp((play / maxPlayRate) * 100, 0, 100) }
}

/** 热度分：登场率相对榜首的比例，0~100 */
export function compHeat(comp: Comp, maxPlayRate = MAX_PLAY_RATE): number {
  return compPower(comp, maxPlayRate).heat
}
