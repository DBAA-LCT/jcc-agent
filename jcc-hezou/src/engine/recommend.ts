/**
 * 推荐入口：给定本局合奏组，给出三套阵容——
 *   9 级·解锁前：9 个棋子同时激活 9 个非专属羁绊，用来解锁史密奇（尽量带上本局合奏子）
 *   9 级·解锁后：史密奇、蒙多医生 + 3 个本局合奏子 + 攻略阵容的骨架
 *   10 级·大成：史密奇、蒙多医生 + 攻略骨架 + 娑娜（娑娜占一个人口，自带合奏）。
 *     娑娜上场的前提就是灵光满 20 次，所以这阶段无条件视为灵光已满，不再为攒灵光硬凑合奏，与开关无关。
 * 另外给出娑娜的乐队、开局提示和匹配的现成阵容。
 */
import { ANCHOR_COMP, BANDS, COMPS, GROUPS, ITEM_BY_ID, SONA, TRAIT_BY_KEY, UNIT_BY_ID } from './dataset.ts'
import { BoardState } from './board.ts'
import { MODEL } from './model.ts'
import { compPower } from './power.ts'
import { combinations, countActive, searchUnlockBoard } from './unlock.ts'
import { ANCHOR_TITLE, W } from './weights.ts'
import type {
  Alternative,
  BandChoice,
  Board,
  BoardOrigin,
  BoardRole,
  BoardTraitState,
  BoardUnit,
  HezouGroup,
  Recommendation,
  StageKey,
} from '../types.ts'

const STAGE_LEVEL: Record<StageKey, number> = { lv9pre: 9, lv9: 9, lv10: 10 }

const idxOfId = (id: number): number | undefined => MODEL.idxOf.get(id)

/** 攻略「合奏十七 娑娜」里除娑娜以外的 9 个棋子 */
const ANCHOR_UNITS: number[] = ANCHOR_COMP.champions
  .map((ch) => idxOfId(ch.id))
  .filter((i): i is number => i !== undefined && i !== MODEL.sonaIdx)
/** 任何情况下都不换的核心（DataTFT 统计的必要棋子）：史密奇、蒙多医生；娑娜 10 级解锁后加入 */
const CORE: number[] = (ANCHOR_COMP.core ?? [])
  .filter((id) => id !== SONA?.id)
  .map(idxOfId)
  .filter((i): i is number => i !== undefined)
/** 攻略骨架：核心之外的 7 个，合奏子占不掉的格子由它们补 */
const SKELETON: number[] = ANCHOR_UNITS.filter((i) => !CORE.includes(i))
/** 解锁板面优先带的主力：攻略阵容去掉还没解锁的史密奇 */
const GUIDE: number[] = ANCHOR_UNITS.filter((i) => i !== MODEL.smeechIdx)

/**
 * 查本局合奏组：在商店里看到带「合奏」的棋子后，找出包含这些棋子的全部组合。
 * 一个棋子可能出现在多个组合里，多点几个看到的棋子就能锁定唯一的一组。
 */
export function findGroups(spottedIds: number[]): HezouGroup[] {
  const seen = [...new Set(spottedIds)]
  if (seen.length === 0) return []
  return GROUPS.groups.filter((g) => seen.every((id) => g.units.includes(id)))
}

/**
 * 候选组排序：只点了一个棋子时还有好几组可能，按组内棋子在 10 级的强度和，
 * 把最值得打的那组排在最前当作默认；并列按组号，保证结果稳定。
 */
export function rankGroups(groups: HezouGroup[]): HezouGroup[] {
  const m = MODEL
  const strength = m.strength[10]
  const score = (g: HezouGroup) =>
    g.units.reduce((sum, id) => {
      const i = m.idxOf.get(id)
      return sum + (i === undefined ? 0 : strength[i])
    }, 0)
  return [...groups].sort((a, b) => score(b) - score(a) || a.id - b.id)
}

// ---- 道具 ----
// 优先用 DataTFT 阵容里针对该棋子的成装方案（锚点阵容最先），否则用棋子自己的推荐装备。
// 普通阵容的 champions[].items 经常混着纹章或不完整的组合，只有锚点阵容的才采信。
const ITEM_BUILDS = new Map<number, number[][]>()
for (const { comp } of MODEL.compWeights) {
  if (W.heroAugment.test(comp.title)) continue
  for (const b of comp.itemBuilds) if (!ITEM_BUILDS.has(b.heroId)) ITEM_BUILDS.set(b.heroId, b.builds)
  if (comp === ANCHOR_COMP) {
    for (const ch of comp.champions) {
      if (ch.items.length >= 3 && !ITEM_BUILDS.has(ch.id)) ITEM_BUILDS.set(ch.id, [ch.items])
    }
  }
}

/** 纹章 / 冠冕只能靠强化符文或特殊渠道拿到，光明版装备也非合成装：都不作为常规推荐 */
const isSpecialItem = (id: number): boolean => /纹章|冠冕|光明版/.test(ITEM_BY_ID.get(id)?.name ?? '')

function cleanItems(ids: number[]): number[] {
  return ids.filter((id) => !isSpecialItem(id)).slice(0, 3)
}

export function itemsFor(unitId: number): number[] {
  // 优先取去掉纹章后至少还剩两件的那套出装
  const clean = (ITEM_BUILDS.get(unitId) ?? []).map(cleanItems).find((b) => b.length >= 2)
  return clean ?? cleanItems(UNIT_BY_ID.get(unitId)?.recItems ?? [])
}

// ---- 娑娜的乐队 ----
/**
 * 乐队让一个羁绊 +1：在最终阵容上逐个比较加了乐队后的评分（含偏好）。
 */
function chooseBand(base: BoardState): { state: BoardState; choice: BandChoice } | null {
  const m = MODEL
  const baseScore = base.score()
  const evaluated: { name: string; trait: string; state: BoardState; score: number }[] = []
  for (const band of BANDS) {
    if (!band.trait) continue
    const t = m.traitIdx.get(band.trait)
    if (t === undefined) continue
    const st = BoardState.cloneOf(base)
    st.setBand(t)
    evaluated.push({ name: band.name, trait: band.trait, state: st, score: st.score() + (W.bandBias[band.trait] ?? 0) })
  }
  if (evaluated.length === 0) return null
  evaluated.sort((a, b) => b.score - a.score || a.trait.localeCompare(b.trait))
  const pick = evaluated[0]
  const trait = TRAIT_BY_KEY.get(pick.trait)
  const t = m.traitIdx.get(pick.trait)!
  const count = pick.state.counts[t]
  const tier = m.tierAt[t][count]
  let reason = '给最终阵容加成后评分最高'
  if (trait && tier > 0) {
    reason = `场上${trait.name} ${count}，激活 (${trait.levels[tier - 1].count}) 档`
  } else if (trait && count === 1) {
    reason = '新增 1 个非专属羁绊'
  } else if (trait) {
    const next = trait.levels[0]
    reason = next ? `${trait.name} ${count}/${next.count}，距离下一档还差 ${next.count - count}` : reason
  }
  return {
    state: pick.state,
    choice: {
      recommended: pick.trait,
      reason,
      ranking: evaluated.map((e) => ({ trait: e.trait, name: e.name, gain: e.score - baseScore })),
    },
  }
}

// ---- 输出装饰：前后排、定位、装备、羁绊状态 ----
function decorate(state: BoardState, stage: StageKey): Board {
  const m = MODEL
  const level = STAGE_LEVEL[stage]
  const sona = m.sonaIdx
  const smeech = m.smeechIdx
  const hasSona = state.inBoard[sona] === 1
  // 定位按当前等级下的强度分排（费用、商店概率、先验综合），而不是单纯看先验
  const byStrength = (a: number, b: number) => m.strength[level][b] - m.strength[level][a] || m.units[a].id - m.units[b].id
  const fronts = state.members.filter((i) => m.isFront[i]).sort(byStrength)
  const backs = state.members.filter((i) => !m.isFront[i]).sort(byStrength)
  const mainTank = fronts.find((i) => m.isTank[i]) ?? fronts[0]
  const mainCarry = hasSona ? sona : backs[0]
  const subCarry = state.inBoard[smeech] === 1 ? smeech : backs.find((i) => i !== mainCarry)

  const roleOf = new Map<number, BoardRole>()
  if (mainTank !== undefined) roleOf.set(mainTank, '主坦')
  if (mainCarry !== undefined) roleOf.set(mainCarry, '主C')
  if (subCarry !== undefined && !roleOf.has(subCarry)) roleOf.set(subCarry, '副C')

  const roleRank: Record<BoardRole, number> = { 主C: 0, 主坦: 0, 副C: 1, 功能: 2 }
  const byRole = (a: number, b: number) => roleRank[roleOf.get(a) ?? '功能'] - roleRank[roleOf.get(b) ?? '功能'] || byStrength(a, b)
  const ordered = [...fronts.sort((a, b) => byRole(a, b) || m.isTank[b] - m.isTank[a]), ...backs.sort(byRole)]

  const originOf = (i: number): BoardOrigin =>
    i === sona || CORE.includes(i) ? 'fixed' : GUIDE.includes(i) ? 'guide' : state.hezouFlag[i] === 1 ? 'hezou' : 'fill'

  const units: BoardUnit[] = ordered.map((i) => ({
    id: m.units[i].id,
    row: m.isFront[i] ? 'front' : 'back',
    role: roleOf.get(i) ?? '功能',
    origin: originOf(i),
    items: itemsFor(m.units[i].id),
    hezou: state.hezouFlag[i] === 1,
  }))

  const traits: BoardTraitState[] = []
  let needsTwoStar = false
  let baseActivated = 0
  for (let t = 0; t < m.t; t++) {
    const count = state.counts[t]
    if (count === 0) continue
    const tier = m.tierAt[t][count]
    if (tier > 0 && !m.isUnique[t] && !m.isStar[t] && t !== m.hezouTrait) baseActivated++
    // K/DA 这类按星级和计档的羁绊：棋子数不够首档、靠每人 2 星才凑到的，要提醒升星
    if (m.isStar[t] === 1 && tier > 0 && count < (m.traits[t].levels[0]?.count ?? 0)) needsTwoStar = true
    traits.push({ key: m.traits[t].key, count, tier, star: m.isStar[t] === 1 })
  }
  traits.sort((a, b) => {
    const ua = TRAIT_BY_KEY.get(a.key)?.unique ? 1 : 0
    const ub = TRAIT_BY_KEY.get(b.key)?.unique ? 1 : 0
    return ua - ub || b.tier - a.tier || a.key.localeCompare(b.key)
  })

  return {
    stage,
    level,
    units,
    traits,
    nonUniqueCount: state.nonUnique,
    activatedCount: state.activated,
    baseActivated,
    hezouCount: state.hezou,
    frontCount: state.front,
    band: state.band >= 0 ? m.traits[state.band].key : null,
    needsTwoStar,
    score: state.score(),
  }
}

// ---- 解锁后的阵容 ----
/**
 * 固定棋子 + 本局合奏子，剩下的格子从攻略骨架里挑。
 * 先保证合奏数量（10 级要留一个格子给娑娜，所以合奏子比 9 级少带一个；能上场的合奏子不够就降级），
 * 再比激活的非专属羁绊数，最后比棋子强度。解的空间很小，直接枚举。
 */
export function fixedLineup(pool: number[], level: number, hezouTarget: number): number[] {
  const m = MODEL
  // 核心棋子本身也可能是本局合奏子（比如蒙多医生），它们已经占了一格，不再进候选
  const hezou = pool.filter((i) => !m.units[i].unlock)
  const candidates = hezou.filter((i) => !CORE.includes(i)).concat(SKELETON.filter((i) => !hezou.includes(i)))
  const need = Math.min(level - CORE.length, candidates.length)
  for (let target = hezouTarget; target >= 0; target--) {
    let best: { units: number[]; active: number; strength: number } | null = null
    for (const flex of combinations(candidates, need)) {
      const units = [...CORE, ...flex]
      if (units.filter((i) => hezou.includes(i)).length < target) continue
      const active = countActive(m, units)
      const strength = flex.reduce((s, i) => s + m.strength[level][i], 0)
      if (!best || active > best.active || (active === best.active && strength > best.strength)) best = { units, active, strength }
    }
    if (best) return best.units
  }
  return [...CORE, ...SKELETON.slice(0, need)]
}

// ---- 开局提示 ----
function buildHints(pool: number[], lingguangFull: boolean): { hints: string[]; summary: Recommendation['pool'] } {
  const m = MODEL
  const hints: string[] = []
  // 前期凑 3 合奏攒灵光：优先质量高的；一费卡要提前留格子、拖节奏，来牌不顺就先强势卡过渡
  const trio = [...pool]
    .filter((i) => !m.units[i].unlock)
    .sort((a, b) => m.strength[8][b] - m.strength[8][a] || m.units[a].cost - m.units[b].cost || m.units[a].id - m.units[b].id)
    .slice(0, 3)
  if (trio.length === W.minHezou) {
    if (lingguangFull) hints.push(`灵光已满，合奏子不用刻意凑 3 个，${trio[0] ? m.units[trio[0]].name : ''}强的再用`)
    else hints.push(`顺手挂 ${trio.map((i) => m.units[i].name).join('、')} 凑 3 合奏攒灵光；一费卡别硬留，先用强势卡过渡`)
  }

  // 攻略口径：合奏子是物理就把物理装合给合奏子；法术同理
  const ad = pool.filter((i) => m.units[i].roleKey.startsWith('AD')).length
  const ap = pool.filter((i) => m.units[i].roleKey.startsWith('AP')).length
  if (ad > ap) hints.push('合奏子偏物理，物理装直接合给合奏子')
  else if (ap > ad) hints.push('合奏子偏法术，法术装直接合给合奏子')

  const locked = pool
    .filter((i) => m.units[i].unlock)
    .map((i) => ({ id: m.units[i].id, name: m.units[i].name, unlock: m.units[i].unlock ?? '' }))
  if (locked.length) hints.push(`${locked.map((l) => `「${l.name}」`).join('')}需要解锁才进商店，先用其余 ${pool.length - locked.length} 个合奏子`)

  const traitCount = new Map<number, number>()
  for (const i of pool) for (const t of m.unitTraits[i]) if (!m.isUnique[t]) traitCount.set(t, (traitCount.get(t) ?? 0) + 1)
  const sharedTraits = [...traitCount.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([t, count]) => ({ key: m.traits[t].key, name: m.traits[t].name, count }))
  if (sharedTraits[0]) hints.push(`有 ${sharedTraits[0].count} 个${sharedTraits[0].name}，可以围绕它凑档位`)

  const frontCount = pool.filter((i) => m.isFront[i]).length
  const top3 = [...pool].sort((a, b) => m.prior[b] - m.prior[a] || m.units[a].id - m.units[b].id).slice(0, 3)
  const avgTopCost = top3.length ? top3.reduce((s, i) => s + m.units[i].cost, 0) / top3.length : 0
  return {
    hints,
    summary: {
      ids: pool.map((i) => m.units[i].id).sort((a, b) => a - b),
      frontCount,
      avgTopCost,
      sharedTraits,
      locked,
    },
  }
}

// ---- 备选阵容 ----
/** 想转阵，先看这套阵容本身强不强；同强度下再看本局合奏子能复用几个 */
const MAX_ALTS = 6

/**
 * 备选阵容：按实战战力优先，让玩家看到强势阵容；同档内再看本局合奏子能复用几个、羁绊有无交集。
 * 战力分用 compPower 算（前四率 + 登顶率 + 平均名次，按登场率打折），不再信 DataTFT 自带的 S/A/B/C/D。
 * 登场率极低的（几场对局的偶然高分）沉到最后，需要专属强化的阵容降权。
 */
function rankAlternatives(pool: number[]): Alternative[] {
  const m = MODEL
  const out: Alternative[] = []
  for (const comp of COMPS) {
    if (comp.title.includes(ANCHOR_TITLE)) continue
    const ids = comp.champions.map((c) => c.id)
    const overlap = pool.filter((i) => ids.includes(m.units[i].id)).map((i) => m.units[i].id)
    const compTraits = new Set<number>()
    for (const id of ids) {
      const i = m.idxOf.get(id)
      if (i !== undefined) for (const t of m.unitTraits[i]) compTraits.add(t)
    }
    let traitOverlap = 0
    for (const i of pool) {
      if (overlap.includes(m.units[i].id)) continue
      if (m.unitTraits[i].some((t) => compTraits.has(t))) traitOverlap++
    }
    const power = compPower(comp)
    // 契合度只用来在同档战力里排序：共用棋子 + 羁绊交集
    const fit = overlap.length + 0.25 * traitOverlap
    out.push({ compId: comp.id, fit, overlap, power: power.score, tier: power.tier, lowSample: power.lowSample })
  }
  // 样本充足的强势优先；低样本沉底；再看合奏复用数和羁绊交集
  out.sort(
    (a, b) =>
      Number(a.lowSample) - Number(b.lowSample) ||
      b.power - a.power ||
      b.overlap.length - a.overlap.length ||
      b.fit - a.fit ||
      a.compId - b.compId,
  )
  // 样本充足的凑不够 6 套时，才用低样本的补位
  const solid = out.filter((a) => !a.lowSample)
  return (solid.length >= MAX_ALTS ? solid : out).slice(0, MAX_ALTS)
}

/**
 * 阵容码由游戏服务器生成、本地拼不出来。推荐阵容想导回游戏时，
 * 用共用棋子最多的那套现成阵容的码（并列取更强的）。
 */
function nearestComp(board: Board | undefined): Recommendation['nearest'] {
  if (!board) return null
  const ids = new Set(board.units.map((u) => u.id))
  const ranked = COMPS.filter((comp) => comp.codes.jcc)
    .map((comp) => ({ comp, shared: comp.champions.filter((c) => ids.has(c.id)).length }))
    .filter((x) => x.shared > 0)
    .sort(
      (a, b) =>
        b.shared - a.shared ||
        compPower(b.comp).score - compPower(a.comp).score ||
        a.comp.id - b.comp.id,
    )
  const top = ranked[0]
  return top ? { compId: top.comp.id, shared: top.shared, total: ids.size } : null
}

// ---- 入口 ----
export function recommend(poolIds: number[], lingguangFull = false): Recommendation {
  const m = MODEL
  const pool = [...new Set(poolIds)]
    .map((id) => m.idxOf.get(id))
    .filter((i): i is number => i !== undefined)
    .sort((a, b) => m.units[a].id - m.units[b].id)

  const { hints, summary } = buildHints(pool, lingguangFull)
  const result: Recommendation = {
    playable: pool.length >= W.minHezou,
    warnings: [],
    hints,
    boards: {},
    band: null,
    alternatives: rankAlternatives(pool),
    nearest: null,
    unlock: null,
    pool: summary,
  }
  if (!result.playable) {
    result.warnings.push(`合奏棋子只有 ${pool.length} 个，凑不满 ${W.minHezou} 合奏，无法稳定累计灵光`)
    return result
  }
  const hezouFlags = [...pool, m.sonaIdx]

  // 9 级·解锁前：真正能激活 9 个非专属羁绊的板面
  const unlock = searchUnlockBoard(m, pool, GUIDE)
  const pre = new BoardState(m, 9, hezouFlags)
  for (const i of unlock.units) pre.add(i)
  result.unlock = { hezou: unlock.hezou, active: unlock.active, starFree: unlock.starFree, fallback: unlock.fallback }
  result.boards.lv9pre = decorate(pre, 'lv9pre')
  if (unlock.active < W.unlockTraits) result.warnings.push(`这套只能激活 ${unlock.active} 个非专属羁绊，还差 ${W.unlockTraits - unlock.active} 个，需要纹章补足`)

  // 灵光满 20 次后合奏只图 12% 加成，不再为了攒灵光硬留 3 个；目标降到 0，纯按羁绊和强度挑人。
  // 解锁前不看开关：解锁史密奇的 9 羁绊与灵光无关，那套板面只上一轮。
  const hezouGoal = lingguangFull ? 0 : W.minHezou
  // 9 级·解锁后：史密奇到手，灵光没满时保留 3 合奏
  const post = new BoardState(m, 9, hezouFlags)
  for (const i of fixedLineup(pool, 9, hezouGoal)) post.add(i)
  result.boards.lv9 = decorate(post, 'lv9')

  // 10 级·大成：娑娜占一格，自己带合奏。
  // 她要灵光满 20 次 + 10 级才会进商店，所以只要她已经上场，灵光必然已满，
  // 不管开关有没有勾，都不该再为攒灵光硬留合奏子——否则就成了「琴女已开还凑 3 合奏」的自相矛盾。
  const full = new BoardState(m, 10, hezouFlags)
  for (const i of fixedLineup(pool, 9, 0)) full.add(i)
  full.add(m.sonaIdx)
  const band = chooseBand(full)
  result.band = band?.choice ?? null
  result.boards.lv10 = decorate(band?.state ?? full, 'lv10')
  result.nearest = nearestComp(result.boards.lv10)
  return result
}
