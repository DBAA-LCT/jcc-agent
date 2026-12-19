import type { Unit } from '../types.ts'

/** 费用对应的配色 class */
const COST_CLASS: Record<number, string> = { 1: 'cost-1', 2: 'cost-2', 3: 'cost-3', 4: 'cost-4', 5: 'cost-5', 7: 'cost-7' }
export const costClass = (cost: number): string => COST_CLASS[cost] ?? 'cost-1'

/** 阵容梯度配色 */
const TIER_CLASS: Record<string, string> = { S: 'tier-s', A: 'tier-a', B: 'tier-b', C: 'tier-c', D: 'tier-d' }
export const tierClass = (tier: string): string => TIER_CLASS[tier] ?? 'tier-c'

/** 羁绊档位颜色：1 铜 2 银 3 金 4 棱彩 */
const TRAIT_TIER_CLASS = ['tp-0', 'tp-1', 'tp-2', 'tp-3', 'tp-4']
export const traitTierClass = (color: number | undefined): string => TRAIT_TIER_CLASS[color ?? 1] ?? 'tp-1'

/** 搜索用文本：名字、外号、费用、定位 */
export const unitSearchText = (u: Unit): string => `${u.name} ${u.nick ?? ''} ${u.cost}费 ${u.role}`.toLowerCase()

export const pct = (v: number | undefined, digits = 1): string => (v === undefined ? '-' : `${v.toFixed(digits)}%`)
