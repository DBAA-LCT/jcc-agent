/**
 * 阵容战力评级：以 jcc.datatft.com（金铲铲 DataTFT 阵容评级）当前版本的 S/A/B/C/D 为准，
 * 官方分档直接展示；再用实战结果算 0~100 强度分，用于同档内排序。
 * 热度分单列（登场率归一），不混进强度，避免「最热」被当成「最强」。
 */
import { COMPS } from './dataset.ts'
import type { Comp } from '../types.ts'

export interface Power {
  /** 强度分 0~100，越高越强（同档内细分排序用） */
  score: number
  /** 权威评级 S/A/B/C/D（jcc.datatft.com 当前版本） */
  tier: string
  /** 样本极少，波动大 */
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

/** 低于 300 局或登场率 <0.01% 视为样本偏少 */
export const MIN_SAMPLE = 300
export const LOW_SAMPLE_PLAY = 0.01

const TIER_BASE: Record<string, number> = { S: 75, A: 60, B: 45, C: 30, D: 15 }

/**
 * 强度分 = 权威档位基准分 + 实战细分（平均名次 40% + 前四率 30% + 登顶率 30%）。
 * 这样既和权威 SABC 完全一致，又能在同档内按均名/前四/登顶排出先后。
 */
export function compPower(comp: Comp, maxPlayRate = MAX_PLAY_RATE): Power {
  const stat = statOf(comp)
  if (!stat) return { score: 0, tier: 'D', lowSample: true, playRate: 0, heat: 0 }
  const top4 = clamp(stat.top4_rate_pct ?? 0, 0, 100)
  const win = clamp(stat.win_rate_pct ?? 0, 0, 100)
  const place = clamp(stat.avg_place ?? 9, 1, 9)
  const play = clamp(stat.play_rate_pct ?? 0, 0, 100)

  const placePart = ((9 - place) / 8) * 100
  const detail = placePart * 0.4 + top4 * 0.3 + Math.min(100, win * 2.2) * 0.3
  const tier = stat.tier || (detail >= 60 ? 'S' : detail >= 45 ? 'A' : detail >= 32 ? 'B' : detail >= 18 ? 'C' : 'D')
  const score = clamp((TIER_BASE[tier] ?? 15) + detail * 0.25, 0, 100)
  const lowSample = (comp.sampleCount !== undefined && comp.sampleCount < MIN_SAMPLE) || play < LOW_SAMPLE_PLAY

  return { score, tier, lowSample, playRate: play, heat: clamp((play / maxPlayRate) * 100, 0, 100) }
}

/** 热度分：登场率相对榜首的比例，0~100 */
export function compHeat(comp: Comp, maxPlayRate = MAX_PLAY_RATE): number {
  return compPower(comp, maxPlayRate).heat
}
