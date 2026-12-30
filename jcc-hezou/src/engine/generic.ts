/**
 * 通用模式引擎：不依赖合奏/娑娜/史密奇，面向全部 S19 阵容。
 * - 阵容库：按实战强度（默认）、热度、前四率、登顶率排序，支持筛选
 * - 实时配阵：点选已有棋子，按重合度 + 强度找最贴近的阵容，并给出缺口、羁绊与补牌建议
 */
import { COMPS, META, TRAIT_BY_KEY, UNIT_BY_ID } from './dataset.ts'
import { MODEL } from './model.ts'
import { place, type PhaseBoard } from './phases.ts'
import { compPower, type Power } from './power.ts'
import type { BoardRole, Comp, Trait, Unit } from '../types.ts'

export type CompSort = 'power' | 'heat' | 'top4' | 'win' | 'avg'

export interface CompRow {
  comp: Comp
  power: Power
  units: Unit[]
  /** 主 C 棋子（按 comp.carry 名字匹配） */
  carryUnit?: Unit
  /** 核心羁绊名，最多 3 个 */
  traits: string[]
}

export interface CompFilter {
  sort?: CompSort
  query?: string
  tier?: string
  tag?: string
  /** 隐藏样本极少的阵容 */
  onlySolid?: boolean
}

const statOf = (comp: Comp) => comp.stats.grandmaster ?? comp.stats.challenger
const nameOf = (id: number) => UNIT_BY_ID.get(id)?.name ?? ''
const UNIT_BY_KEY = new Map([...UNIT_BY_ID.values()].map((u) => [u.key, u]))

const SORT_LABEL: Record<CompSort, string> = {
  power: '强度',
  heat: '热度',
  top4: '前四率',
  win: '登顶率',
  avg: '平均名次',
}

export const COMP_SORTS: { key: CompSort; label: string }[] = Object.entries(SORT_LABEL).map(([key, label]) => ({
  key: key as CompSort,
  label,
}))

function statValue(comp: Comp, sort: CompSort): number {
  const st = statOf(comp)
  if (!st) return -1
  switch (sort) {
    case 'power':
      return compPower(comp).score
    case 'heat':
      return st.play_rate_pct ?? 0
    case 'top4':
      return st.top4_rate_pct ?? 0
    case 'win':
      return st.win_rate_pct ?? 0
    case 'avg':
      return st.avg_place === null || st.avg_place === undefined ? 99 : -st.avg_place
  }
}

/** 一套阵容里每条非专属羁绊的总人数（按人数从多到少）；结果按阵容缓存 */
const traitTotalsCache = new Map<number, { trait: Trait; total: number }[]>()
function compTraitTotals(comp: Comp): { trait: Trait; total: number }[] {
  const cached = traitTotalsCache.get(comp.id)
  if (cached) return cached
  const counts = new Map<string, number>()
  for (const ch of comp.champions) {
    const u = UNIT_BY_ID.get(ch.id)
    if (!u) continue
    for (const key of u.traits) {
      const t = TRAIT_BY_KEY.get(key)
      if (!t || t.unique) continue
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const out = [...counts.entries()]
    .filter(([, total]) => total >= 2)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, total]) => ({ trait: TRAIT_BY_KEY.get(key)!, total }))
  traitTotalsCache.set(comp.id, out)
  return out
}

/** 一套阵容的核心羁绊：按棋子数统计，取前 3 个非专属羁绊 */
function coreTraits(comp: Comp): string[] {
  return compTraitTotals(comp)
    .slice(0, 3)
    .map((x) => x.trait.name)
}

function toRow(comp: Comp): CompRow {
  const units = comp.champions.map((c) => UNIT_BY_ID.get(c.id)).filter((u): u is Unit => !!u)
  return {
    comp,
    power: compPower(comp),
    units,
    carryUnit: UNIT_BY_KEY.get(comp.carry ?? ''),
    traits: coreTraits(comp),
  }
}

/** 阵容库：默认按实战强度排，低样本沉底 */
export function compRows(filter: CompFilter = {}): CompRow[] {
  const { sort = 'power', query = '', tier = '', tag = '', onlySolid = false } = filter
  const q = query.trim().toLowerCase()
  const rows = COMPS.map(toRow).filter((r) => {
    if (onlySolid && r.power.lowSample) return false
    if (tier && r.power.tier !== tier) return false
    if (tag && !r.comp.tags.includes(tag)) return false
    if (q) {
      const hay = [r.comp.title, r.comp.carry, ...r.units.map((u) => u.name), ...r.traits, ...r.comp.tags]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })
  rows.sort(
    (a, b) =>
      Number(a.power.lowSample) - Number(b.power.lowSample) ||
      statValue(b.comp, sort) - statValue(a.comp, sort) ||
      b.power.score - a.power.score ||
      a.comp.id - b.comp.id,
  )
  return rows
}

export interface TraitHit {
  key: string
  name: string
  /** 已选棋子中有几个带这条羁绊（且在这套阵容里） */
  count: number
  /** 这条羁绊的第一档门槛 */
  need: number
}

export interface HandMatch {
  comp: Comp
  power: Power
  /** 已持有且在阵容内的棋子 id */
  have: number[]
  /** 还缺的棋子（按费用从高到低排，方便优先补大件） */
  missing: { id: number; name: string; cost: number }[]
  /** 综合匹配分 0~100：手牌贴合为主，阵容强度为辅 */
  fit: number
  /** 已持有 / 阵容总人数 */
  ratio: number
  /** 已选棋子在这套阵容里能凑出的羁绊（只列有重合的，按羁绊规模从大到小） */
  traitHits: TraitHit[]
  /** 还差几张补齐 */
  gap: number
}

/** 实时配阵：当前手牌的羁绊统计 */
export interface HandTrait {
  key: string
  name: string
  count: number
  /** 已达到的档位数（0 = 未激活） */
  tier: number
  /** 下一档所需人数，null 表示已满档 */
  next: number | null
  /** 当前档位颜色：1 铜 2 银 3 金 4 棱彩，未激活为 0 */
  color: number
}

/** 实时配阵：「下一张最值得补的棋子」建议 */
export interface NextPick {
  unit: Unit
  /** 加入后最贴合阵容的契合度提升（百分点） */
  gain: number
  /** 加入后最受益的阵容 */
  comp: Comp
  compTitle: string
  /** 加入后这套阵容还差几张 */
  gap: number
}

interface HandEval {
  have: number[]
  missing: { id: number; name: string; cost: number }[]
  ratio: number
  fit: number
  hits: TraitHit[]
}

/** 算某个手牌和一套阵容的契合度（高费卡更难获得，持有加权更高；主 C 在手额外加分） */
function evaluate(comp: Comp, power: Power, held: Set<number>): HandEval {
  const ids = comp.champions.map((c) => c.id)
  const have = ids.filter((id) => held.has(id))
  const missing = ids
    .filter((id) => !held.has(id))
    .map((id) => ({ id, name: nameOf(id), cost: UNIT_BY_ID.get(id)?.cost ?? 0 }))
    .sort((a, b) => b.cost - a.cost || a.id - b.id)
  const haveWeight = have.reduce((s, id) => s + 1 + (UNIT_BY_ID.get(id)?.cost ?? 1) * 0.35, 0)
  const totalWeight = ids.reduce((s, id) => s + 1 + (UNIT_BY_ID.get(id)?.cost ?? 1) * 0.35, 0)
  const ratio = ids.length ? have.length / ids.length : 0

  const hits: TraitHit[] = []
  if (held.size) {
    for (const { trait } of compTraitTotals(comp)) {
      let count = 0
      for (const ch of comp.champions) {
        if (!held.has(ch.id)) continue
        if (UNIT_BY_ID.get(ch.id)?.traits.includes(trait.key)) count++
      }
      if (count > 0) hits.push({ key: trait.key, name: trait.name, count, need: trait.levels[0]?.count ?? 2 })
    }
  }
  // 手牌和这套阵容的羁绊越对得上，越可能是同一套路数（最多 +5 分，不盖过棋子重合）
  let synergy = 0
  for (const h of hits) synergy += Math.min(1, h.count / Math.max(1, h.need)) * 1.2
  synergy = Math.min(5, synergy)

  const carryId = UNIT_BY_KEY.get(comp.carry ?? '')?.id
  const fit = held.size === 0
    ? power.score
    : Math.min(
        100,
        60 * (haveWeight / totalWeight) +
          25 * ratio +
          (carryId !== undefined && held.has(carryId) ? 10 : 0) +
          synergy +
          0.15 * power.score,
      )
  return { have, missing, ratio, fit, hits }
}

/**
 * 实时配阵：按已持有棋子与阵容的重合度推荐。
 * 手牌为空时不乱猜，返回按强度排的阵容库前几套。
 */
export function matchHand(hand: number[], opts: { limit?: number; sort?: 'fit' | 'power' } = {}): HandMatch[] {
  const { limit = 8, sort = 'fit' } = opts
  const held = new Set(hand)
  const out: HandMatch[] = COMPS.map((comp) => {
    const power = compPower(comp)
    const e = evaluate(comp, power, held)
    return {
      comp,
      power,
      have: e.have,
      missing: e.missing,
      ratio: e.ratio,
      fit: e.fit,
      traitHits: e.hits,
      gap: e.missing.length,
    }
  })
  out.sort(
    (a, b) =>
      Number(a.power.lowSample) - Number(b.power.lowSample) ||
      (sort === 'power' ? b.power.score - a.power.score || b.fit - a.fit : b.fit - a.fit || b.power.score - a.power.score) ||
      a.comp.id - b.comp.id,
  )
  return out.slice(0, limit)
}

/**
 * 实时配阵：下一张最值得补的棋子。
 * 只从当前最贴合的那套阵容的缺口里挑，按加进来后契合度提升最大的排前面。
 */
export function suggestNext(hand: number[], limit = 6): NextPick[] {
  if (!hand.length) return []
  const held = new Set(hand)
  const top = matchHand(hand, { limit: 1 })[0]
  // 已经凑齐一套了就不用再建议补牌
  if (!top || top.gap === 0) return []

  const picks: NextPick[] = []
  for (const x of top.missing) {
    const unit = UNIT_BY_ID.get(x.id)
    if (!unit) continue
    const next = new Set(held)
    next.add(x.id)
    const e = evaluate(top.comp, top.power, next)
    const gain = e.fit - top.fit
    if (gain > 0.5) {
      picks.push({ unit, gain, comp: top.comp, compTitle: top.comp.title, gap: e.missing.length })
    }
  }
  picks.sort((a, b) => b.gain - a.gain || a.unit.cost - b.unit.cost || a.unit.id - b.unit.id)
  return picks.slice(0, limit)
}

/** 实时配阵：已选棋子凑出来的羁绊（激活的排前面，再按人数降序） */
export function handTraits(hand: number[]): HandTrait[] {
  const held = new Set(hand)
  const counts = new Map<string, number>()
  for (const id of held) {
    const u = UNIT_BY_ID.get(id)
    if (!u) continue
    for (const key of u.traits) counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  const out: HandTrait[] = []
  for (const [key, count] of counts) {
    const t = TRAIT_BY_KEY.get(key)
    if (!t || t.unique) continue
    let tier = 0
    for (const lv of t.levels) if (count >= lv.count) tier++
    const next = t.levels[tier]?.count ?? null
    const color = tier > 0 ? (t.colors[String(t.levels[tier - 1].count)] ?? 1) : 0
    out.push({ key, name: t.name, count, tier, next, color })
  }
  return out.sort(
    (a, b) => Number(b.tier > 0) - Number(a.tier > 0) || b.count - a.count || a.name.localeCompare(b.name, 'zh'),
  )
}

/** 从所有阵容里汇总可选标签，供筛选下拉 */
export function allTags(): string[] {
  return [...new Set(COMPS.flatMap((c) => c.tags))].sort()
}

/** 把任意现成阵容排成 4 排蜂巢站位图：优先用权威实战站位，缺失时回退到布局算法 */
export function compPhaseBoard(comp: Comp): PhaseBoard {
  const items = new Map<number, number[]>()
  for (const ch of comp.champions) if (ch.items.length) items.set(ch.id, ch.items)
  const carryId = UNIT_BY_KEY.get(comp.carry ?? '')?.id

  if (comp.positions?.length) {
    const units = comp.positions.map((p) => ({
      id: p.id,
      row: p.row,
      col: p.col,
      role: (p.id === carryId
        ? '主C'
        : items.has(p.id)
          ? (p.row < 2 ? '主坦' : '副C')
          : '功能') as BoardRole,
      hezou: false,
      items: items.get(p.id) ?? [],
    }))
    const ver = META.lineupScope?.authoritativeVersion ?? ''
    return {
      key: 'late',
      level: comp.champions.length,
      title: `${comp.title} · 实战站位`,
      desc: `阵容与装备来自 jcc.datatft.com ${ver} 评级榜（站位继承 dataj.cc 实战统计、缺位自动补位），主 C ${UNIT_BY_ID.get(carryId ?? -1)?.name ?? comp.carry}，可按对手微调。`,
      units,
    }
  }

  const ids = comp.champions
    .map((c) => MODEL.idxOf.get(c.id))
    .filter((i): i is number => i !== undefined)
  const roles = new Map<number, BoardRole>()
  if (carryId !== undefined) roles.set(carryId, '主C')
  return {
    key: 'late',
    level: comp.champions.length,
    title: `${comp.title} · 站位参考`,
    desc: `主 C ${comp.carry || '输出核心'}，前排靠中线、后排靠底角，可按对手微调。`,
    units: place(ids, new Set(), comp.champions.length, items, roles),
  }
}
