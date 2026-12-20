/**
 * 板面状态：维护羁绊计数与各项得分之和，支持 O(棋子羁绊数) 的加减棋子。
 * 解锁板面怎么凑由 unlock.ts 负责；这里负责最终板面的羁绊档位、评分和娑娜的乐队。
 */
import type { Model } from './model.ts'
import { W } from './weights.ts'

export class BoardState {
  readonly counts: Int16Array
  readonly inBoard: Uint8Array
  /** 本局带合奏的棋子（池子 + 娑娜） */
  readonly hezouFlag: Uint8Array
  readonly m: Model
  readonly members: number[] = []
  readonly level: number
  traitTerm = 0
  unitTerm = 0
  nonUnique = 0
  activated = 0
  front = 0
  back = 0
  tank = 0
  hezou = 0
  /** 娑娜所选乐队的羁绊下标，-1 表示未选 */
  band = -1

  constructor(m: Model, level: number, hezouFlags: Iterable<number>) {
    this.m = m
    this.level = level
    this.counts = new Int16Array(m.t)
    this.inBoard = new Uint8Array(m.n)
    this.hezouFlag = new Uint8Array(m.n)
    for (const i of hezouFlags) this.hezouFlag[i] = 1
  }

  static cloneOf(src: BoardState): BoardState {
    const dst = new BoardState(src.m, src.level, [])
    src.counts.forEach((v, i) => (dst.counts[i] = v))
    src.inBoard.forEach((v, i) => (dst.inBoard[i] = v))
    src.hezouFlag.forEach((v, i) => (dst.hezouFlag[i] = v))
    dst.members.push(...src.members)
    dst.traitTerm = src.traitTerm
    dst.unitTerm = src.unitTerm
    dst.nonUnique = src.nonUnique
    dst.activated = src.activated
    dst.front = src.front
    dst.back = src.back
    dst.tank = src.tank
    dst.hezou = src.hezou
    dst.band = src.band
    return dst
  }

  get size(): number {
    return this.members.length
  }

  add(i: number): void {
    const m = this.m
    this.inBoard[i] = 1
    this.members.push(i)
    for (const t of m.unitTraits[i]) this.shiftTrait(t, 1)
    // 本局合奏子：合奏羁绊是动态挂上去的，静态数据里没有，这里补上
    if (this.hezouFlag[i] && m.needsHezouTrait[i]) this.shiftTrait(m.hezouTrait, 1)
    this.unitTerm += m.strength[this.level][i]
    if (m.isFront[i]) this.front++
    else this.back++
    if (m.isTank[i]) this.tank++
    if (this.hezouFlag[i]) this.hezou++
  }

  remove(i: number): void {
    const m = this.m
    const k = this.members.indexOf(i)
    if (k < 0) return
    this.members[k] = this.members[this.members.length - 1]
    this.members.pop()
    this.inBoard[i] = 0
    for (const t of m.unitTraits[i]) this.shiftTrait(t, -1)
    if (this.hezouFlag[i] && m.needsHezouTrait[i]) this.shiftTrait(m.hezouTrait, -1)
    this.unitTerm -= m.strength[this.level][i]
    if (m.isFront[i]) this.front--
    else this.back--
    if (m.isTank[i]) this.tank--
    if (this.hezouFlag[i]) this.hezou--
  }

  private shiftTrait(t: number, delta: number): void {
    const before = this.counts[t]
    this.counts[t] = before + delta
    this.applyTraitDelta(t, before, before + delta)
  }

  /** 娑娜选定乐队后，对应羁绊 +1 */
  setBand(trait: number): void {
    if (this.band >= 0) throw new Error('band already set')
    this.band = trait
    const before = this.counts[trait]
    this.counts[trait] = before + 1
    this.applyTraitDelta(trait, before, before + 1)
  }

  unsetBand(): void {
    if (this.band < 0) return
    const trait = this.band
    this.band = -1
    const before = this.counts[trait]
    this.counts[trait] = before - 1
    this.applyTraitDelta(trait, before, before - 1)
  }

  private applyTraitDelta(t: number, before: number, after: number): void {
    const m = this.m
    const term = m.traitTerm[t]
    this.traitTerm += term[after] - term[before]
    if (m.isUnique[t]) return
    if (before === 0) this.nonUnique++
    else if (after === 0) this.nonUnique--
    const tierAt = m.tierAt[t]
    const tb = tierAt[before]
    const ta = tierAt[after]
    if (ta > 0 && tb === 0) this.activated++
    else if (ta === 0 && tb > 0) this.activated--
  }

  /** 板面总分：羁绊档位分 + 棋子强度分 + 合奏加成 − 前后排失衡 */
  score(): number {
    // traitTerm 已包含：档位分、激活加成、未激活羁绊的计数分
    let s = this.traitTerm + this.unitTerm
    if (this.hezou >= W.minHezou) s += W.hezou3 + (this.hezou >= 5 ? W.hezou5 : 0)
    const frontGap = (W.frontMin[this.level] ?? 0) - this.front
    if (frontGap > 0) s -= W.frontPenalty * frontGap
    const backGap = (W.backMin[this.level] ?? 0) - this.back
    if (backGap > 0) s -= W.backPenalty * backGap
    const frontOver = this.front - (W.frontMax[this.level] ?? Number.POSITIVE_INFINITY)
    if (frontOver > 0) s -= W.frontOverflowPenalty * frontOver
    if (this.tank === 0) s -= W.noTankPenalty
    return s
  }
}
