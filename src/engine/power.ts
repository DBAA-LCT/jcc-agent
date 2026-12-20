/**
 * 阵容战力评级：DataTFT 自带的 S/A/B/C/D 跟实战数据对不上
 * （比如「6护卫萨勒芬妮」标 S，前四率却只有 53%；「海之歌艾希」标 A，前四率 58%、登场率还最高）。
 * 这里按近期实战数据重算评级，候选阵容和界面徽章都用它。
 */
import type { Comp } from '../types.ts'

export interface Power {
  /** 战力分，越高越强 */
  score: number
  /** 重算评级 S/A/B/C/D */
  tier: string
  /** 登场率过低，样本不足，评级仅供参考 */
  lowSample: boolean
}

/**
 * 战力分 = 前四率 + 登顶率×1.2 + 平均名次折算，再按登场率打折。
 * 登场率 0.5% 以上算样本充足；低于 0.05% 的（几场对局）封顶 C，免得 1 场 100% 前四被吹成 S。
 */
export function compPower(comp: Comp): Power {
  const stat = comp.stats.grandmaster ?? comp.stats.challenger
  if (!stat) return { score: 0, tier: 'D', lowSample: true }
  const top4 = stat.top4_rate_pct ?? 0
  const win = stat.win_rate_pct ?? 0
  const place = stat.avg_place ?? 9
  const play = stat.play_rate_pct ?? 0
  const core = (top4 - 40) + win * 1.2 + (5.2 - place) * 8
  const lowSample = play < 0.05
  const conf = Math.min(1, play / 0.5)
  let score = core * (0.5 + 0.5 * conf)
  if (lowSample) score = Math.min(score, 12)
  const tier = score >= 40 ? 'S' : score >= 30 ? 'A' : score >= 20 ? 'B' : score >= 10 ? 'C' : 'D'
  return { score, tier, lowSample }
}
