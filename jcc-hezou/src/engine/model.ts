/**
 * 预计算模型：把静态数据整理成便于搜索的数组（羁绊查表、棋子先验、强度、前后排标记）。
 * 全部是纯函数式的查表，搜索时的增量计分只依赖这里的东西。
 */
import { COMPS, RULES, SMEECH, SONA, TRAITS, UNITS } from './dataset.ts'
import { ANCHOR_TITLE, W } from './weights.ts'
import type { Comp, Trait, Unit } from '../types.ts'

const MAX_COUNT = 16

export interface CompWeight {
  comp: Comp
  weight: number
}

export interface Model {
  units: Unit[]
  n: number
  /** 棋子 id -> 下标 */
  idxOf: Map<number, number>
  traits: Trait[]
  t: number
  /** 羁绊 key -> 下标 */
  traitIdx: Map<string, number>
  isUnique: Uint8Array
  /** 按星级和计档的羁绊（K/DA）：档位文案带【★】 */
  isStar: Uint8Array
  /** 激活一个非专属羁绊需要几个棋子（星级和羁绊按 2 星棋子算，2 个即激活） */
  need: Uint8Array
  /** tierAt[t][c] / traitTerm[t][c]：羁绊 t 有 c 个单位时的档位数 / 得分 */
  tierAt: Uint8Array[]
  traitTerm: Float64Array[]
  unitTraits: number[][]
  /** 棋子强度先验：出现在高分段阵容里的次数加权 */
  prior: Float64Array
  /** strength[level][i]：某等级下的棋子强度分 */
  strength: Record<number, Float64Array>
  isFront: Uint8Array
  isTank: Uint8Array
  /** 该棋子自身不带合奏羁绊：本局成为合奏子时需要动态补上 */
  needsHezouTrait: Uint8Array
  sonaIdx: number
  smeechIdx: number
  hezouTrait: number
  compWeights: CompWeight[]
}

const TIER_WEIGHT: Record<string, number> = { S: 1.6, A: 1.3, B: 1.0, C: 0.7, D: 0.4 }

function compWeight(comp: Comp): number {
  const stat = comp.stats.grandmaster ?? comp.stats.challenger
  const tier = TIER_WEIGHT[comp.tier] ?? 0.5
  // 登场率极低的阵容样本少、波动大，权重适当收敛到 0.5~1
  const playFactor = stat ? Math.min(1, 0.5 + stat.play_rate_pct / 1.0) : 0.5
  const anchor = comp.title.includes(ANCHOR_TITLE) ? W.anchorBoost : 1
  return tier * playFactor * anchor
}

/** 按星级和计档的羁绊：档位文案带【★】（K/DA 的总星级） */
const isStarTrait = (trait: Trait): boolean => trait.levels.some((lv) => lv.desc.includes('★'))

/** 有 c 个棋子时折算成几「星」：星级和羁绊按 2 星棋子估算，其余按人数 */
function effectiveCount(star: boolean, c: number): number {
  return star ? c * 2 : c
}

function buildTraitTables(trait: Trait): { tierAt: Uint8Array; term: Float64Array } {
  const star = isStarTrait(trait)
  const tierAt = new Uint8Array(MAX_COUNT + 1)
  const term = new Float64Array(MAX_COUNT + 1)
  for (let c = 0; c <= MAX_COUNT; c++) {
    const eff = effectiveCount(star, c)
    let tier = 0
    for (const lv of trait.levels) if (eff >= lv.count) tier++
    tierAt[c] = tier
    if (trait.unique) {
      term[c] = c > 0 ? W.uniqueTrait : 0
      continue
    }
    let value = 0
    for (let j = 0; j < tier; j++) {
      const color = trait.colors[String(trait.levels[j].count)] ?? 1
      value += W.tierBase * (W.colorMult[color] ?? 1)
    }
    if (c > 0) value += tier > 0 ? W.activated : W.traitCount
    term[c] = value
  }
  return { tierAt, term }
}

function oddsFactor(level: number, cost: number): number {
  const pct = RULES.shopOdds[String(level)]?.[cost - 1]
  if (pct === undefined) return 1
  return W.oddsFloor + W.oddsScale * Math.min(1, pct / W.oddsRef)
}

function buildModel(): Model {
  const n = UNITS.length
  const idxOf = new Map(UNITS.map((u, i) => [u.id, i]))
  const traitIdx = new Map(TRAITS.map((t, i) => [t.key, i]))

  const compWeights = COMPS.map((comp) => ({ comp, weight: compWeight(comp) })).sort(
    (a, b) => b.weight - a.weight || a.comp.id - b.comp.id,
  )

  const prior = new Float64Array(n)
  for (const { comp, weight } of compWeights) {
    const withBuilds = new Set(comp.itemBuilds.map((b) => b.heroId))
    for (const ch of comp.champions) {
      const i = idxOf.get(ch.id)
      if (i === undefined) continue
      const roleMult = ch.items.length > 0 || withBuilds.has(ch.id) ? 1.3 : 1
      prior[i] += weight * roleMult
    }
  }
  for (let i = 0; i < n; i++) prior[i] = Math.min(prior[i], W.priorClamp)

  const isFront = new Uint8Array(n)
  const isTank = new Uint8Array(n)
  // 坦克/战士站前排；射程 1 的近战专家（史密奇、努努）也放前排，娑娜虽然是射程 10 的专家但站最后排
  for (let i = 0; i < n; i++) {
    const u = UNITS[i]
    const meleeSpec = /Specialist/.test(u.roleKey) && u.range <= 1 && u.key !== SONA?.key
    isFront[i] = /Tank|Fighter/.test(u.roleKey) || meleeSpec ? 1 : 0
    isTank[i] = /Tank/.test(u.roleKey) ? 1 : 0
  }
  const strength: Record<number, Float64Array> = {}
  for (const level of [8, 9, 10]) {
    strength[level] = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      const u = UNITS[i]
      const base = W.baseByCost[u.cost] ?? 1
      const locked = u.unlock ? (W.lockedFactor[level] ?? 1) : 1
      strength[level][i] = base * oddsFactor(level, u.cost) * (1 + W.priorWeight * prior[i]) * locked
    }
  }

  const tables = TRAITS.map(buildTraitTables)
  const hezouTrait = traitIdx.get('DA_Collab19') ?? -1
  const needsHezouTrait = Uint8Array.from(UNITS.map((u) => (hezouTrait < 0 || u.traits.includes('DA_Collab19') ? 0 : 1)))
  const isStar = Uint8Array.from(TRAITS.map((t) => (isStarTrait(t) ? 1 : 0)))
  const need = Uint8Array.from(
    TRAITS.map((t, i) => {
      if (t.unique) return 0
      if (isStar[i]) return 2
      return Math.max(1, t.levels[0]?.count ?? 2)
    }),
  )

  return {
    units: UNITS,
    n,
    idxOf,
    traits: TRAITS,
    t: TRAITS.length,
    traitIdx,
    isUnique: Uint8Array.from(TRAITS.map((t) => (t.unique ? 1 : 0))),
    isStar,
    need,
    tierAt: tables.map((x) => x.tierAt),
    traitTerm: tables.map((x) => x.term),
    unitTraits: UNITS.map((u) => u.traits.map((k) => traitIdx.get(k)).filter((x): x is number => x !== undefined)),
    prior,
    strength,
    isFront,
    isTank,
    needsHezouTrait,
    sonaIdx: SONA ? idxOf.get(SONA.id)! : -1,
    smeechIdx: SMEECH ? idxOf.get(SMEECH.id)! : -1,
    hezouTrait,
    compWeights,
  }
}

export const MODEL = buildModel()
