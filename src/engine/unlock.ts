/**
 * 9 级解锁史密奇的板面：9 个棋子，同时激活至少 9 个非专属羁绊。
 *
 * 规则（OP.GG 解锁计算器 / Mobalytics 攻略的口径）：羁绊要达到首档才算「激活」；
 * 专属羁绊不算；解锁是一次性的，这套只需要上一轮。
 * K/DA 按星级和计档（首档 3 星），场上 2 个 K/DA 要有一个 2 星才算——
 * 所以先找完全不靠 K/DA 的板面，找不到再退而求其次（此时结果的 starFree 为 false）。
 *
 * 9 个棋子激活 9 个羁绊几乎是「每个羁绊正好两个棋子」的完美配对，
 * 所以搜索按「待配对的羁绊」推进：每次取最难的、还差一个棋子的羁绊，
 * 要么补一个带它的棋子，要么放弃它（放弃会浪费一个位置，有上限）。
 */
import type { Model } from './model.ts'
import { W } from './weights.ts'

export interface UnlockBoard {
  /** 9 个棋子的下标 */
  units: number[]
  /** 激活的非专属羁绊数（K/DA 按 2 星棋子计） */
  active: number
  /** 其中本局合奏子的个数 */
  hezou: number
  /** 不靠 K/DA 升星就够 9 个：棋子全是 1 星也能解锁 */
  starFree: boolean
  /** 带合奏子的搜索没找到，用的是标准解锁板面 */
  fallback: boolean
  /** 一共搜了多少节点（衡量耗时，与机器快慢无关） */
  nodes: number
}

const SIZE = 9
/** guideRank 里表示「不是攻略主力」的哨兵值 */
const NO_GUIDE = 1 << 20
/** 凑够 9 个激活羁绊至少要占的羁绊格：7 个两两配对 + 2 个单人即激活的 */
const MIN_SLOTS = 16
const MAX_SOLUTIONS = 2000
/**
 * 搜索按节点数计费而不是按时间：同样的数据在任何机器上都得到同样的板面。
 * 每一轮给各个组合同样的节点额度，没搜完的组合下一轮加码再来一轮。
 * 第三轮 20 万节点和 40 万节点找到的板面一样好，再多只是白等。
 */
const ROUND_NODES = [4000, 30_000, 200_000]
const TOTAL_NODES = 6_000_000
/** 自选棋子时池子可能很大：合奏子只取强度最高的这些去组合 */
const MAX_HEZOU = 10

/** 通用的标准解锁板面：攻略主力 7 个 + 卢锡安、妮蔻（Mobalytics「阿狸节奏」的解锁板面） */
export const STANDARD_UNLOCK_KEYS = ['DA_Ahri19', 'DA_Garen19', 'DA_Mel19', 'DA_Leona19', 'DA_Galio19', 'DA_KSante19', 'DA_Swain19', 'DA_Lucian19', 'DA_Neeko19']

interface Prepared {
  m: Model
  /** 每个棋子算数的非专属羁绊（ignoreStar 时去掉 K/DA） */
  nu: number[][]
  /** 带某个羁绊、又不需要解锁的候选棋子 */
  byTrait: number[][]
  candidates: number[]
}

const prepared = new Map<boolean, Prepared>()

function prepare(m: Model, ignoreStar: boolean): Prepared {
  const hit = prepared.get(ignoreStar)
  if (hit && hit.m === m) return hit
  const nu: number[][] = []
  for (let i = 0; i < m.n; i++) nu.push(m.unitTraits[i].filter((t) => !m.isUnique[t] && !(ignoreStar && m.isStar[t])))
  const byTrait: number[][] = Array.from({ length: m.t }, () => [])
  const candidates: number[] = []
  for (let i = 0; i < m.n; i++) {
    // 没解锁的棋子（提伯斯、伊芙琳等）和 7 费不进解锁板面；没有可用羁绊的棋子帮不上忙
    if (nu[i].length === 0 || m.units[i].unlock || m.units[i].cost > 5) continue
    candidates.push(i)
    for (const t of nu[i]) byTrait[t].push(i)
  }
  const p = { m, nu, byTrait, candidates }
  prepared.set(ignoreStar, p)
  return p
}

/** 数一数一套棋子激活了几个非专属羁绊（K/DA 按 2 星棋子计） */
export function countActive(m: Model, units: number[]): number {
  const counts = new Int16Array(m.t)
  for (const i of units) for (const t of m.unitTraits[i]) if (!m.isUnique[t]) counts[t]++
  let active = 0
  for (let t = 0; t < m.t; t++) if (m.need[t] > 0 && counts[t] >= m.need[t]) active++
  return active
}

class Search {
  private readonly p: Prepared
  private readonly m: Model
  /** 候选优先级（越小越优先）和按它排好的补位棋子 */
  private readonly rank: Int32Array
  private readonly guideRank: Int32Array
  private readonly order: number[][]
  private readonly prefer: number[]
  private readonly count: Int16Array
  private readonly pending: Uint8Array
  private readonly abandoned: Uint8Array
  private readonly chosen: Uint8Array
  private readonly list: number[] = []
  /** 剩余 R 个位置时最多还能补多少羁绊格 */
  private readonly topTau: number[]
  private active = 0
  private tau = 0
  private dropped = 0
  private nodes = 0
  private found = 0
  private best: number[] | null = null
  private bestScore = -Infinity

  constructor(p: Prepared, hezou: number[], guide: number[]) {
    this.p = p
    this.m = p.m
    this.rank = new Int32Array(this.m.n).fill(NO_GUIDE)
    this.guideRank = new Int32Array(this.m.n).fill(NO_GUIDE)
    // 优先级：本局合奏子 > 攻略主力 > 其余，都按 9 级强度
    const byStrength = (a: number, b: number) => this.m.strength[9][b] - this.m.strength[9][a] || this.m.units[a].id - this.m.units[b].id
    const rest = p.candidates.filter((i) => !hezou.includes(i) && !guide.includes(i))
    ;[...hezou, ...guide, ...rest].forEach((i, k) => {
      if (this.rank[i] > k) this.rank[i] = k
    })
    ;[...guide].sort(byStrength).forEach((i, k) => (this.guideRank[i] = k))
    this.prefer = p.candidates.slice().sort((a, b) => this.rank[a] - this.rank[b])
    this.order = p.byTrait.map((units) => units.slice().sort((a, b) => this.rank[a] - this.rank[b]))
    this.count = new Int16Array(this.m.t)
    this.pending = new Uint8Array(this.m.t)
    this.abandoned = new Uint8Array(this.m.t)
    this.chosen = new Uint8Array(this.m.n)
    const taus = p.candidates.map((i) => p.nu[i].length).sort((a, b) => b - a)
    this.topTau = [0]
    for (let r = 1; r <= SIZE; r++) this.topTau[r] = this.topTau[r - 1] + (taus[r - 1] ?? 0)
  }

  private add(i: number): void {
    this.chosen[i] = 1
    this.list.push(i)
    this.tau += this.p.nu[i].length
    for (const t of this.p.nu[i]) {
      const before = this.count[t]
      this.count[t] = before + 1
      if (before === 0) {
        if (this.m.need[t] === 1) this.active++
        else {
          this.pending[t] = 1
          this.abandoned[t] = 0
        }
      } else if (before + 1 === this.m.need[t]) {
        // 刚好跨过首档
        this.active++
        this.pending[t] = 0
        this.abandoned[t] = 0
      }
    }
  }

  private remove(i: number): void {
    this.chosen[i] = 0
    this.list.pop()
    this.tau -= this.p.nu[i].length
    for (const t of this.p.nu[i]) {
      const before = this.count[t]
      const after = before - 1
      this.count[t] = after
      if (after === 0) {
        if (this.m.need[t] === 1) this.active--
        else {
          this.pending[t] = 0
          this.abandoned[t] = 0
        }
      } else if (before === this.m.need[t]) {
        // 掉回首档以下，回到待配对
        this.active--
        this.pending[t] = 1
      }
    }
  }

  /**
   * 板面打分：少带一费卡优先于多带一张攻略主力（一费卡要提前留格子，最拖节奏），
   * 再比攻略主力带了多少、主力之间按强度，最后比其余棋子强度。
   */
  private score(): number {
    let s = 0
    let oneCost = 0
    for (const i of this.list) {
      const rank = this.guideRank[i]
      if (rank < NO_GUIDE) s += W.unlockScore.guideUnit - rank * W.unlockScore.guideRank
      if (this.m.units[i].cost === 1) oneCost++
      s += this.m.strength[9][i] - (W.unlockCostPenalty[this.m.units[i].cost] ?? 0)
    }
    return s - oneCost * W.unlockScore.oneCost
  }

  /** 返回 false 表示额度用完或解已经够多，上层不必再搜 */
  private dfs(depth: number, maxNodes: number): boolean {
    if (++this.nodes > maxNodes || this.found >= MAX_SOLUTIONS) return false
    const r = SIZE - depth
    if (depth === SIZE) {
      if (this.active >= W.unlockTraits) {
        this.found++
        const s = this.score()
        if (s > this.bestScore) {
          this.bestScore = s
          this.best = [...this.list]
        }
      }
      return true
    }
    // 找最难补的待配对羁绊，同时统计上界要用的量
    let open = 0
    let single = 0
    let x = -1
    let xOptions = Number.POSITIVE_INFINITY
    for (let t = 0; t < this.m.t; t++) {
      if (this.m.isUnique[t]) continue
      if (this.pending[t] && !this.abandoned[t]) {
        open++
        let options = 0
        for (const u of this.order[t]) if (!this.chosen[u]) options++
        if (options < xOptions) {
          xOptions = options
          x = t
        }
      } else if (this.count[t] === 0 && this.m.need[t] === 1 && this.order[t].length > 0) single++
    }
    // 上界 1：已激活 + 待配对 + 新开（两个棋子一个）+ 单人即激活的
    if (this.active + open + (r >> 1) + single < W.unlockTraits) return true
    // 上界 2：激活 9 个羁绊至少占 16 个羁绊格，每放弃一个还要多 1 格
    if (this.tau + this.topTau[r] < MIN_SLOTS + this.dropped) return true

    if (x >= 0) {
      for (const u of this.order[x]) {
        if (this.chosen[u]) continue
        this.add(u)
        const go = this.dfs(depth + 1, maxNodes)
        this.remove(u)
        if (!go) return false
      }
      this.abandoned[x] = 1
      this.dropped++
      const go = this.dfs(depth, maxNodes)
      this.dropped--
      this.abandoned[x] = 0
      return go
    }
    // 没有待配对的羁绊：任选一个棋子开新羁绊
    for (const u of this.prefer) {
      if (this.chosen[u]) continue
      this.add(u)
      const go = this.dfs(depth + 1, maxNodes)
      this.remove(u)
      if (!go) return false
    }
    return true
  }

  /**
   * 把 forced 放上场后搜索，最多走 maxNodes 个节点。
   * exhausted 表示整棵树搜完了（额度内没有解就是真没有）。
   */
  run(forced: number[], maxNodes: number): { units: number[] | null; score: number; nodes: number; exhausted: boolean } {
    for (const i of forced) this.add(i)
    const complete = forced.length > SIZE || this.dfs(forced.length, maxNodes)
    return { units: this.best, score: this.bestScore, nodes: this.nodes, exhausted: complete && this.found < MAX_SOLUTIONS }
  }
}

export interface UnlockSearch {
  units: number[]
  score: number
  nodes: number
  exhausted: boolean
}

/** 指定几个必须上场的棋子，找激活 9 个非专属羁绊的板面（调参 / 测试用） */
export function findUnlockBoard(m: Model, forced: number[], guide: number[], maxNodes: number, ignoreStar = false): UnlockSearch {
  const r = new Search(prepare(m, ignoreStar), forced, guide).run(forced, maxNodes)
  return { units: r.units ?? [], score: r.score, nodes: r.nodes, exhausted: r.exhausted }
}

/** arr 里选 k 个的全部组合（保持 arr 的顺序） */
export function* combinations<T>(arr: T[], k: number): Generator<T[]> {
  const cur: T[] = []
  function* rec(start: number): Generator<T[]> {
    if (cur.length === k) {
      yield [...cur]
      return
    }
    for (let i = start; i <= arr.length - (k - cur.length); i++) {
      cur.push(arr[i])
      yield* rec(i + 1)
      cur.pop()
    }
  }
  if (k >= 0 && k <= arr.length) yield* rec(0)
}

const standardBoard = (m: Model): number[] =>
  STANDARD_UNLOCK_KEYS.map((key) => m.idxOf.get(m.units.find((u) => u.key === key)?.id ?? -1) ?? -1).filter((i) => i >= 0)

/**
 * 在某一种口径下（算不算 K/DA）找板面：优先多带本局合奏子（最多 3 个）。
 * 同样带 3 个合奏子有好几种选法时，取一费卡最少、攻略主力带得最多的那套。
 * 每一轮给各个组合同样的节点额度，没搜完的组合下一轮加码重试，
 * 已经出过解的组合也要等搜完才停——提前返回会漏掉后面更省的板面。
 */
function searchRounds(m: Model, ordered: number[], guide: number[], ignoreStar: boolean): { units: number[]; nodes: number } | null {
  let spent = 0
  for (const k of [3, 2, 1]) {
    if (k > ordered.length) continue
    const subsets = [...combinations(ordered, k)]
    let todo = subsets.map((_, i) => i)
    let best: UnlockSearch | null = null
    for (const limit of ROUND_NODES) {
      const next: number[] = []
      for (const i of todo) {
        const r = findUnlockBoard(m, subsets[i], guide, limit, ignoreStar)
        spent += r.nodes
        if (r.units.length && (!best || r.score > best.score)) best = r
        if (!r.exhausted) next.push(i)
      }
      todo = next
      if (todo.length === 0 || spent >= TOTAL_NODES) break
    }
    if (best) return { units: best.units, nodes: spent }
  }
  return null
}

/**
 * 找 9 级解锁板面。先在不计入 K/DA 的口径下找（棋子不用升星），找不到再按 2 星棋子计入 K/DA 找。
 */
export function searchUnlockBoard(m: Model, hezou: number[], guide: number[]): UnlockBoard {
  const ordered = hezou
    .filter((i) => prepare(m, false).candidates.includes(i))
    .sort((a, b) => m.strength[9][b] - m.strength[9][a] || m.units[a].id - m.units[b].id)
    .slice(0, MAX_HEZOU)
  const finish = (units: number[], starFree: boolean, fallback: boolean, nodes: number): UnlockBoard => ({
    units,
    active: countActive(m, units),
    hezou: units.filter((i) => hezou.includes(i)).length,
    starFree,
    fallback,
    nodes,
  })
  for (const ignoreStar of [true, false]) {
    const r = searchRounds(m, ordered, guide, ignoreStar)
    if (r) return finish(r.units, ignoreStar, false, r.nodes)
  }
  return finish(standardWithHezou(m, ordered), false, true, 0)
}

/** 标准解锁板面，再把本局合奏子尽量换进去（优先换掉凑数的卢锡安、妮蔻），激活数不下降才换 */
function standardWithHezou(m: Model, ordered: number[]): number[] {
  let board = standardBoard(m)
  const base = countActive(m, board)
  for (const g of ordered) {
    if (board.includes(g)) continue
    for (const k of [7, 8, 0, 1, 2, 3, 4, 5, 6]) {
      if (k >= board.length) continue
      const next = [...board.slice(0, k), g, ...board.slice(k + 1)]
      if (countActive(m, next) >= base) {
        board = next
        break
      }
    }
  }
  return board
}
