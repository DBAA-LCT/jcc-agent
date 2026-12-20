/**
 * 前 / 中 / 后期站位图：按本局合奏组和攻略阵容推导三个时期的棋子与站位。
 *
 * 运营口径（金铲铲通用节奏，不按 8 级强度硬挑高费）：
 * - 前期 2 阶段：2-1 升 4 人口，商店只出 1-2 费，用低费打工卡凑 3 合奏攒灵光，不 D 牌、留钱吃利息。
 * - 中期 3-4 阶段：3-2 升 6、3-5 升 7 人口，以 2-3 费补强稳血，保留合奏继续累计灵光。
 * - 后期：直接取推荐出的 10 级大成板面。
 *
 * 棋盘按游戏内阵容编辑器画：己方半场完整 4 排 × 7 列六边形格（尖顶交错蜂巢），
 * 从上线（靠中线）到下线（靠底角）依次是第 0~3 排。前排铺上两排、后排铺下两排，
 * 主坦站第二排中间、主 C 站底排左角、副 C 站底排右角。
 * 前中期攻略只有文字没有棋子表，所以按本局合奏组推导，并在界面标明是推导推荐。
 * 费用上限是硬约束：人口数 = 棋子数，低费段填不满也不许用高费凑。
 */
import { ANCHOR_COMP, SMEECH, SONA, UNIT_BY_ID } from './dataset.ts'
import { MODEL } from './model.ts'
import { itemsFor } from './recommend.ts'
import type { Board, BoardRole, StageKey } from '../types.ts'

export type PhaseKey = 'early' | 'mid' | 'late'

export interface PhaseUnit {
  id: number
  /** 棋盘行：0/1 = 前排两排（靠中线），2/3 = 后排两排（靠底角） */
  row: 0 | 1 | 2 | 3
  col: number
  role: BoardRole
  hezou: boolean
  items: number[]
}

export interface PhaseBoard {
  key: PhaseKey
  level: number
  title: string
  desc: string
  units: PhaseUnit[]
}

/** 各时期的硬约束：人口数（=棋子数）与商店能刷到的费用上限 */
const PHASES = {
  early: { level: 4, maxCost: 2, fronts: 1 },
  mid: { level: 7, maxCost: 3, fronts: 2 },
} as const

/** 攻略阵容里除双 7 费外的骨架，前中期补位时优先用 */
const SKELETON = ANCHOR_COMP.champions
  .map((c) => c.id)
  .filter((id) => id !== SONA?.id && id !== SMEECH?.id)
  .map((id) => MODEL.idxOf.get(id))
  .filter((i): i is number => i !== undefined)

/** 该时期挑人的顺序：费用低优先（商店概率高、好追 2 星），同费内按质量 */
const byPhaseValue = (a: number, b: number) =>
  MODEL.units[a].cost - MODEL.units[b].cost ||
  MODEL.strength[8][b] - MODEL.strength[8][a] ||
  MODEL.units[a].id - MODEL.units[b].id

/** 本局合奏子里该时期买得起的（未解锁、费用不超上限） */
function hezouForPhase(pool: number[], maxCost: number, count: number): number[] {
  return [...pool]
    .filter((i) => !MODEL.units[i].unlock && MODEL.units[i].cost <= maxCost)
    .sort(byPhaseValue)
    .slice(0, count)
}

/** 按条件补人：攻略骨架优先，再按费用/强度；跳过已选与需解锁的 */
function fillPhase(maxCost: number, used: Set<number>, count: number, frontOnly = false): number[] {
  const out: number[] = []
  const candidates = MODEL.units
    .map((_, i) => i)
    .filter(
      (i) =>
        !used.has(i) &&
        !MODEL.units[i].unlock &&
        MODEL.units[i].cost <= maxCost &&
        (!frontOnly || MODEL.isFront[i] === 1),
    )
    .sort((a, b) => {
      // 前排补位时坦克优先
      const ta = frontOnly ? MODEL.isTank[a] : 0
      const tb = frontOnly ? MODEL.isTank[b] : 0
      const sa = SKELETON.includes(a) ? 1 : 0
      const sb = SKELETON.includes(b) ? 1 : 0
      return tb - ta || sb - sa || byPhaseValue(a, b)
    })
  for (const i of candidates) {
    if (out.length >= count) break
    out.push(i)
    used.add(i)
  }
  return out
}

/** 前排从中线往两边铺，后排主 C 站左角、副 C 站右角，和游戏里的站位习惯一致 */
const FRONT_COLS = [3, 2, 4, 1, 5, 0, 6]
const BACK_COLS = [1, 5, 3, 2, 4, 0, 6]

/**
 * 给一组棋子排站位：按前后排分开，各自按角色和强度排序后填进列位。
 * 主坦居中、主 C / 副 C 占后排两角，其余按强度往中间填。
 */
function place(
  ids: number[],
  hezou: Set<number>,
  level: number,
  explicitItems?: Map<number, number[]>,
  explicitRoles?: Map<number, BoardRole>,
): PhaseUnit[] {
  const m = MODEL
  // 强度表只预计算了 8/9/10 级，前中期按 8 级强度排先后即可（只影响站位顺序）
  const strength = m.strength[level] ?? m.strength[8]
  const byStrength = (a: number, b: number) => strength[b] - strength[a] || m.units[a].id - m.units[b].id
  const fronts = ids.filter((i) => m.isFront[i]).sort(byStrength)
  const backs = ids.filter((i) => !m.isFront[i]).sort(byStrength)
  const mainTank = fronts.find((i) => m.isTank[i])
  const orderedFronts = mainTank === undefined ? fronts : [mainTank, ...fronts.filter((i) => i !== mainTank)]

  const out: PhaseUnit[] = []
  const roleOf = (i: number, fallback: BoardRole): BoardRole => explicitRoles?.get(m.units[i].id) ?? fallback
  const occupied = new Set<string>()
  /** 在指定行里按列位顺序找第一个空格，绝不和同排已有棋子重叠 */
  const freeCol = (row: number, preferred: number[]): number => {
    for (const c of preferred) if (!occupied.has(`${row}-${c}`)) return c
    for (let c = 0; c < 7; c++) if (!occupied.has(`${row}-${c}`)) return c
    return 0
  }
  const put = (i: number, row: 0 | 1 | 2 | 3, col: number, role: BoardRole) => {
    occupied.add(`${row}-${col}`)
    out.push({
      id: m.units[i].id,
      row,
      col,
      role: roleOf(i, role),
      hezou: hezou.has(i),
      items: explicitItems?.get(m.units[i].id) ?? itemsFor(m.units[i].id),
    })
  }
  // 前排铺上两排：主坦站第二排中间，其余在第 0/1 排之间交替
  orderedFronts.forEach((i, k) => {
    if (k === 0) return put(i, 1, 3, '主坦')
    const row: 0 | 1 = k % 2 === 1 ? 0 : 1
    put(i, row, freeCol(row, FRONT_COLS), '功能')
  })
  // 后排铺下两排：主 C 底排左角、副 C 底排右角，其余在第 2/3 排之间交替
  backs.forEach((i, k) => {
    if (k === 0) return put(i, 3, freeCol(3, [1, 0, 2]), '主C')
    if (k === 1) return put(i, 3, freeCol(3, [5, 6, 4]), '副C')
    const row: 2 | 3 = k % 2 === 0 ? 2 : 3
    put(i, row, freeCol(row, BACK_COLS), '功能')
  })
  return out
}

/**
 * 三个时期的站位图。前两期严格按费用分层推导：
 * 前期 4 人口全是 1-2 费（3 合奏 + 1 前排），中期 7 人口全是 1-3 费（3 合奏 + 4 补位）。
 * 灵光已满时合奏子少挂两个，但人口照样填满低费打工卡，不会出现「4 人口 3 个人」。
 */
export function buildPhaseBoards(poolIds: number[], late: Board | undefined, lingguangFull = false): PhaseBoard[] {
  const pool = [...new Set(poolIds)]
    .map((id) => MODEL.idxOf.get(id))
    .filter((i): i is number => i !== undefined)

  /** 造一个时期的棋子：先挑买得起的合奏子，再补够前排，最后低费填满人口 */
  const build = (key: 'early' | 'mid') => {
    const { level, maxCost, fronts } = PHASES[key]
    const core = hezouForPhase(pool, maxCost, lingguangFull ? 2 : 3)
    const ids = [...core]
    const used = new Set(ids)
    // 先保证有肉扛前排（合奏子里已经有就少补）
    const needFront = Math.max(0, fronts - ids.filter((i) => MODEL.isFront[i] === 1).length)
    ids.push(...fillPhase(maxCost, used, needFront, true))
    // 剩下格子全用该费用段的低费卡填，不拿高费凑数
    if (ids.length < level) ids.push(...fillPhase(maxCost, used, level - ids.length))
    return { ids, hezou: new Set(core) }
  }

  const early = build('early')
  const mid = build('mid')

  const boards: PhaseBoard[] = [
    {
      key: 'early',
      level: PHASES.early.level,
      title: '前期 · 2 阶段',
      desc: lingguangFull
        ? '灵光已满，2-1 升 4 人口，用 1-2 费强势卡过渡，合奏子顺手用但不用刻意凑；不 D 牌，留钱吃利息。'
        : '2-1 升 4 人口，只用 1-2 费打工卡凑 3 合奏攒灵光；不 D 牌，留钱吃利息，来的牌不顺就先用两星低费稳血。',
      units: place(early.ids, early.hezou, PHASES.early.level),
    },
    {
      key: 'mid',
      level: PHASES.mid.level,
      title: '中期 · 3–4 阶段',
      desc: lingguangFull
        ? '灵光已满，3-2 升 6、3-5 升 7，补 2-3 费稳血，按羁绊和强度挑人；合奏子够强再上。'
        : '3-2 升 6、3-5 升 7，保持 3 合奏累计灵光，补 2-3 费稳血；5 合奏只在不拆关键羁绊时才升。',
      units: place(mid.ids, mid.hezou, PHASES.mid.level),
    },
  ]

  if (late) {
    const items = new Map(late.units.map((u) => [u.id, u.items]))
    const roles = new Map(late.units.map((u) => [u.id, u.role]))
    boards.push({
      key: 'late',
      level: late.level,
      title: '后期 · 9→10 级',
      desc: lingguangFull
        ? '灵光已满，9 级凑齐 9 个非专属羁绊解锁史密奇后再上娑娜；不用再为攒灵光留合奏。'
        : '9 级凑齐 9 个非专属羁绊解锁史密奇，灵光满 20 次且经济允许再升 10 上娑娜。',
      units: place(
        late.units.map((u) => MODEL.idxOf.get(u.id)).filter((i): i is number => i !== undefined),
        new Set(late.units.filter((u) => u.hezou).map((u) => MODEL.idxOf.get(u.id)!)),
        late.level,
        items,
        roles,
      ),
    })
  }
  return boards
}

/** 站位图里展示名字用（避免组件再查一遍表） */
export const phaseUnitName = (id: number): string => UNIT_BY_ID.get(id)?.name ?? String(id)

/** 阶段标签的副标题，给界面上的小字用 */
export const PHASE_STAGE: Record<StageKey | PhaseKey, string> = {
  lv9pre: '解锁前',
  lv9: '解锁后',
  lv10: '大成',
  early: '2 阶段',
  mid: '3–4 阶段',
  late: '9→10 级',
}
