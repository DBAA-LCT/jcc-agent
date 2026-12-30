/**
 * 通用模式引擎：不依赖合奏/娑娜/史密奇，面向全部 S19 阵容。
 * - 阵容库：按实战强度（默认）、热度、前四率、登顶率排序，支持筛选
 * - 手牌配阵：点选已有棋子，按重合度 + 强度找最贴近的阵容，并给出缺口清单
 */
import { COMPS, META, TRAIT_BY_KEY, UNIT_BY_ID } from './dataset.ts'
import { MODEL } from './model.ts'
import { place, type PhaseBoard } from './phases.ts'
import { compPower, type Power } from './power.ts'
import type { BoardRole, Comp, Unit } from '../types.ts'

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

/** 一套阵容的核心羁绊：按棋子数统计，取前 3 个非专属羁绊 */
function coreTraits(comp: Comp): string[] {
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
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 3)
    .map(([key]) => TRAIT_BY_KEY.get(key)!.name)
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
}

/**
 * 手牌配阵：按已持有棋子与阵容的重合度推荐。
 * 高费卡更难获得，持有加权更高；主 C 在手额外加分。
 * 手牌为空时不乱猜，返回按强度排的阵容库前几套。
 */
export function matchHand(hand: number[], opts: { limit?: number; sort?: 'fit' | 'power' } = {}): HandMatch[] {
  const { limit = 8, sort = 'fit' } = opts
  const held = new Set(hand)
  const out: HandMatch[] = []
  for (const comp of COMPS) {
    const ids = comp.champions.map((c) => c.id)
    const have = ids.filter((id) => held.has(id))
    const missing = ids
      .filter((id) => !held.has(id))
      .map((id) => ({ id, name: nameOf(id), cost: UNIT_BY_ID.get(id)?.cost ?? 0 }))
      .sort((a, b) => b.cost - a.cost || a.id - b.id)
    const power = compPower(comp)
    const carryId = UNIT_BY_KEY.get(comp.carry ?? '')?.id
    const haveWeight = have.reduce((s, id) => s + 1 + (UNIT_BY_ID.get(id)?.cost ?? 1) * 0.35, 0)
    const totalWeight = ids.reduce((s, id) => s + 1 + (UNIT_BY_ID.get(id)?.cost ?? 1) * 0.35, 0)
    const ratio = ids.length ? have.length / ids.length : 0
    const fit = held.size === 0
      ? power.score
      : Math.min(100, 60 * (haveWeight / totalWeight) + 25 * ratio + (carryId && held.has(carryId) ? 10 : 0) + 0.15 * power.score)
    out.push({ comp, power, have, missing, fit, ratio })
  }
  out.sort(
    (a, b) =>
      Number(a.power.lowSample) - Number(b.power.lowSample) ||
      (sort === 'power' ? b.power.score - a.power.score || b.fit - a.fit : b.fit - a.fit || b.power.score - a.power.score) ||
      a.comp.id - b.comp.id,
  )
  return out.slice(0, limit)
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
