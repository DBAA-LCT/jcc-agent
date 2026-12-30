import { describe, expect, it } from 'vitest'
import { ANCHOR_COMP, BANDS, COMPS, GROUPS, HEZOU_TRAIT, ITEM_BY_ID, TRAIT_BY_KEY, UNITS, UNIT_BY_ID } from '../dataset.ts'
import { MODEL } from '../model.ts'
import { BoardState } from '../board.ts'
import { fixedLineup, findGroups, rankGroups, recommend } from '../recommend.ts'
import { countActive, findUnlockBoard, searchUnlockBoard } from '../unlock.ts'
import { buildPhaseBoards } from '../phases.ts'
import { compPower } from '../power.ts'
import { ANCHOR_TITLE, W } from '../weights.ts'
import type { Board, Recommendation, StageKey } from '../../types.ts'

const idOf = (name: string): number => {
  const u = UNITS.find((x) => x.name === name || x.nick === name)
  if (!u) throw new Error(`unknown unit ${name}`)
  return u.id
}
const idxOf = (name: string): number => MODEL.idxOf.get(idOf(name))!
const idxOfKey = (key: string): number => MODEL.idxOf.get(UNITS.find((u) => u.key === `DA_${key}19`)!.id)!
const traitIdx = (key: string): number => MODEL.traitIdx.get(key)!

const SONA = idOf('娑娜')
const SMEECH = idOf('史密奇')
/** DataTFT「合奏十七 娑娜」阵容：娑娜、史密奇、蒙多医生是必要棋子 */
const ANCHOR_IDS = ANCHOR_COMP.champions.map((c) => c.id)
const ANCHOR_CORE = ['娑娜', '史密奇', '蒙多医生'].map(idOf)
/** 攻略阵容里除两个 7 费以外的主力：解锁板面优先带他们 */
const GUIDE = ANCHOR_IDS.filter((id) => id !== SONA && id !== SMEECH).map((id) => MODEL.idxOf.get(id)!)
const groupPool = (groupId: number): number[] => GROUPS.groups.find((g) => g.id === groupId)!.units
const boardIds = (b: Board): number[] => b.units.map((u) => u.id)

function boardOf(rec: Recommendation, stage: StageKey): Board {
  const b = rec.boards[stage]
  if (!b) throw new Error(`missing board ${stage}`)
  return b
}

/** 不把 K/DA 算进去时激活了几个非专属羁绊（棋子全按 1 星） */
function activeWithoutKda(ids: number[]): number {
  const kda = traitIdx('DA_KDA19')
  const counts = new Int16Array(MODEL.t)
  for (const id of ids) for (const t of MODEL.unitTraits[MODEL.idxOf.get(id)!]) counts[t]++
  let active = 0
  for (let t = 0; t < MODEL.t; t++) {
    if (MODEL.isUnique[t] || MODEL.isStar[t]) continue
    if (MODEL.tierAt[t][counts[t]] > 0) active++
  }
  return active + (counts[kda] >= 3 ? 1 : 0)
}

/** 每套阵容都要满足的通用约束：人口、不重复、定位唯一、装备是常规成装 */
function expectBoardShape(rec: Recommendation, stage: StageKey): Board {
  const b = boardOf(rec, stage)
  // 人口：棋子和等级一样多（娑娜也占一格）
  expect(b.units).toHaveLength(b.level)
  expect(new Set(boardIds(b)).size).toBe(b.units.length)
  expect(b.level).toBe(stage === 'lv10' ? 10 : 9)
  // 定位：主 C 唯一，史密奇站前排，娑娜站后排
  expect(b.units.filter((u) => u.role === '主C')).toHaveLength(1)
  if (boardIds(b).includes(SMEECH)) expect(b.units.find((u) => u.id === SMEECH)!.row).toBe('front')
  if (boardIds(b).includes(SONA)) expect(b.units.find((u) => u.id === SONA)!.row).toBe('back')
  expect(b.frontCount).toBe(b.units.filter((u) => u.row === 'front').length)
  // 装备：最多 3 件，全是常规成装
  for (const u of b.units) {
    expect(u.items.length).toBeLessThanOrEqual(3)
    for (const itemId of u.items) {
      const item = ITEM_BY_ID.get(itemId)
      expect(item, `item ${itemId}`).toBeDefined()
      expect(item!.name).not.toMatch(/纹章|冠冕|光明版/)
    }
  }
  return b
}

/** 合奏标记：带标记的都是本局合奏子或娑娜，羁绊计数与档位一致 */
function expectHezou(b: Board, poolIds: number[]): void {
  const hezouUnits = b.units.filter((u) => u.hezou).map((u) => u.id)
  expect(hezouUnits).toHaveLength(b.hezouCount)
  for (const id of hezouUnits) expect(id === SONA || poolIds.includes(id)).toBe(true)
  const hezou = b.traits.find((t) => t.key === HEZOU_TRAIT)!
  const breakpoints = TRAIT_BY_KEY.get(HEZOU_TRAIT)!.levels.map((l) => l.count)
  expect(hezou.count).toBe(b.hezouCount)
  expect(hezou.tier).toBe(breakpoints.filter((c) => b.hezouCount >= c).length)
}

describe('合奏组合数据', () => {
  it('共 40 组、编号连续、每组 5~6 人、成员都是 5 费及以下', () => {
    expect(GROUPS.groups).toHaveLength(40)
    expect(GROUPS.groups.map((g) => g.id)).toEqual(GROUPS.groups.map((_, i) => i + 1))
    for (const g of GROUPS.groups) {
      expect(g.units.length).toBeGreaterThanOrEqual(5)
      expect(g.units.length).toBeLessThanOrEqual(6)
      expect(new Set(g.units).size).toBe(g.units.length)
      for (const id of g.units) {
        const u = UNIT_BY_ID.get(id)
        expect(u, `unit ${id}`).toBeDefined()
        expect(u!.cost).toBeLessThanOrEqual(5)
      }
    }
  })

  it('候选棋子 55 个，等于全部组合成员的去重集合；娑娜、史密奇不在任何组合里', () => {
    const members = new Set(GROUPS.groups.flatMap((g) => g.units))
    expect(members.size).toBe(55)
    expect(new Set(GROUPS.candidates).size).toBe(55)
    expect([...GROUPS.candidates].sort((a, b) => a - b)).toEqual([...members].sort((a, b) => a - b))
    expect(members.has(SONA)).toBe(false)
    expect(members.has(SMEECH)).toBe(false)
  })

  it('findGroups：点一个棋子列出候选组合，多点几个逐步锁定', () => {
    const gnar = idOf('纳尔')
    const kennen = idOf('凯南')
    expect(findGroups([])).toEqual([])
    expect(findGroups([gnar]).map((g) => g.id)).toEqual([2, 6, 10, 12, 14, 28, 33])
    expect(findGroups([gnar, kennen]).map((g) => g.id)).toEqual([6, 10])
    expect(findGroups([gnar, kennen, idOf('古拉加斯')]).map((g) => g.id)).toEqual([6])
    // 不在任何组合里的棋子永远不会成为合奏
    expect(findGroups([idOf('奥拉夫')])).toEqual([])
    // 重复点击同一个棋子不改变结果
    expect(findGroups([gnar, gnar, kennen]).map((g) => g.id)).toEqual([6, 10])
  })

  it('rankGroups：候选组的排序与输入顺序无关，排第一的是组内棋子 10 级强度和最大的', () => {
    const cands = findGroups([idOf('纳尔')])
    expect(cands.length).toBeGreaterThan(1)
    const ranked = rankGroups(cands)
    expect(ranked.map((g) => g.id).sort((a, b) => a - b)).toEqual(cands.map((g) => g.id).sort((a, b) => a - b))
    expect(rankGroups([...cands].reverse()).map((g) => g.id)).toEqual(ranked.map((g) => g.id))
    const strength = MODEL.strength[10]
    const score = (g: { units: number[] }) => g.units.reduce((s, id) => s + strength[MODEL.idxOf.get(id)!], 0)
    expect(score(ranked[0])).toBe(Math.max(...ranked.map(score)))
  })
})

describe('解锁史密奇的口径', () => {
  it('激活 = 达到首档；K/DA 按星级和计档，2 个棋子按 2 星算即激活', () => {
    // 热补把「非专属」改称「非单人」，两种措辞都代表同一解锁口径
    expect(UNIT_BY_ID.get(SMEECH)!.unlock).toMatch(/激活.*9个.*(非专属|非单人)羁绊/)
    const kda = traitIdx('DA_KDA19')
    const choreographer = traitIdx('DA_Choreographer19')
    expect(MODEL.isStar[kda]).toBe(1)
    expect(MODEL.need[kda]).toBe(2)
    expect(MODEL.tierAt[kda][1]).toBe(0)
    expect(MODEL.tierAt[kda][2]).toBe(1)
    expect(MODEL.need[choreographer]).toBe(2)
    expect(MODEL.tierAt[choreographer][1]).toBe(0)
    expect(MODEL.tierAt[choreographer][2]).toBe(1)
    // 专属羁绊不参与计数
    for (let t = 0; t < MODEL.t; t++) if (MODEL.isUnique[t]) expect(MODEL.need[t]).toBe(0)
  })

  it('只有 R&B 和心之钢是一个棋子就激活的，其余非专属羁绊都要两个', () => {
    const singles: string[] = []
    for (let t = 0; t < MODEL.t; t++) if (!MODEL.isUnique[t] && !MODEL.isStar[t] && MODEL.need[t] === 1) singles.push(MODEL.traits[t].key)
    expect(singles.sort()).toEqual(['DA_Heartsteel19', 'DA_RnB19'])
  })

  /** Mobalytics「How to Easily Unlock Smeech」里列出的解锁板面 + 攻略阵容本身 */
  const known: [string, string[]][] = [
    ['Blood and Thunder', ['Vladimir', 'Mel', 'Bard', 'Galio', 'KSante', 'Swain', 'Nasus', 'Locke', 'Olaf']],
    ['Classical Carnage', ['Vladimir', 'Jhin', 'Thresh', 'Mel', 'Galio', 'KSante', 'Lucian', 'Nasus', 'Senna']],
    ['Ricochet Riffs', ['Vladimir', 'Vayne', 'Pyke', 'Mel', 'Yone', 'Galio', 'Swain', 'Samira', 'Bard']],
    ['Nine at the Disco', ['Galio', 'Illaoi', 'Jax', 'KSante', 'Lucian', 'Bard', 'Senna', 'Yuumi', 'Mel']],
    ["Ahri's Groove", ['Ahri', 'Garen', 'Mel', 'Leona', 'Galio', 'KSante', 'Swain', 'Lucian', 'Neeko']],
    ['合奏十七 娑娜（攻略）', ['Garen', 'Swain', 'KSante', 'Galio', 'Leona', 'DrMundo', 'Smeech', 'Ahri', 'Mel']],
  ]

  for (const [title, keys] of known) {
    it(`已知能解锁的板面「${title}」按本口径至少激活 9 个`, () => {
      const units = keys.map(idxOfKey)
      expect(countActive(MODEL, units)).toBeGreaterThanOrEqual(W.unlockTraits)
    })
  }
})

describe('解锁板面搜索', () => {
  it('全部 40 组：9 个棋子、激活 ≥9、不靠 K/DA 升星、尽量带 3 个本局合奏子、不含没解锁和 7 费；一费卡已降权', () => {
    let oneCostTotal = 0
    for (const g of GROUPS.groups) {
      const pool = g.units.map((id) => MODEL.idxOf.get(id)!)
      const r = searchUnlockBoard(MODEL, pool, GUIDE)
      expect(r.units, `group ${g.id}`).toHaveLength(9)
      expect(new Set(r.units).size, `group ${g.id}`).toBe(9)
      expect(r.active, `group ${g.id}`).toBeGreaterThanOrEqual(W.unlockTraits)
      expect(r.starFree, `group ${g.id}`).toBe(true)
      expect(r.fallback, `group ${g.id}`).toBe(false)
      oneCostTotal += r.units.filter((i) => MODEL.units[i].cost === 1).length
      const ids = r.units.map((i) => MODEL.units[i].id)
      // 不靠 K/DA 升星：棋子全 1 星也够 9 个
      expect(activeWithoutKda(ids), `group ${g.id}`).toBeGreaterThanOrEqual(W.unlockTraits)
      expect(r.hezou, `group ${g.id}`).toBeGreaterThanOrEqual(W.minHezou)
      for (const i of r.units) {
        expect(MODEL.units[i].unlock, `${MODEL.units[i].name} locked`).toBeNull()
        expect(MODEL.units[i].cost, `${MODEL.units[i].name} cost`).toBeLessThanOrEqual(5)
      }
    }
    // 一费卡惩罚高于「多带一张攻略主力」：40 组总计不超过 30 张（改权重前是 41 张）
    expect(oneCostTotal).toBeLessThanOrEqual(30)
  }, 60_000)

  it('结果是确定的：同样的输入得到同样的板面，与合奏子的书写顺序无关', () => {
    const pool = groupPool(12).map((id) => MODEL.idxOf.get(id)!)
    const a = searchUnlockBoard(MODEL, pool, GUIDE)
    expect(searchUnlockBoard(MODEL, pool, GUIDE)).toEqual(a)
    expect(searchUnlockBoard(MODEL, [...pool].reverse(), GUIDE).units).toEqual(a.units)
  })

  it('指定必须上场的棋子后，搜出的板面包含它们且激活 ≥9', () => {
    const forced = ['瑟提', '贝蕾亚', '卡尔萨斯'].map(idxOf)
    const r = findUnlockBoard(MODEL, forced, GUIDE, 400_000, true)
    expect(r.units).toHaveLength(9)
    for (const i of forced) expect(r.units).toContain(i)
    expect(countActive(MODEL, r.units)).toBeGreaterThanOrEqual(W.unlockTraits)
    expect(activeWithoutKda(r.units.map((i) => MODEL.units[i].id))).toBeGreaterThanOrEqual(W.unlockTraits)
  })
})

describe('板面状态', () => {
  it('羁绊计数、档位与非专属羁绊计数', () => {
    const st = new BoardState(MODEL, 9, [])
    st.add(idxOf('盖伦'))
    // 盖伦：编舞师（非专属）+ 合成器浪潮（专属）→ 只算 1 个非专属羁绊
    expect(st.counts[traitIdx('DA_Choreographer19')]).toBe(1)
    expect(MODEL.isUnique[traitIdx('DA_Garen19_UniqueTrait')]).toBe(1)
    expect(st.nonUnique).toBe(1)
    expect(st.activated).toBe(0)
    st.add(idxOf('阿狸'))
    st.add(idxOf('佛耶戈'))
    // 编舞师 3（档位 2/3/4/5）→ 激活 2 档；K/DA、五杀乐队、主宰各 1 个，未激活
    expect(st.counts[traitIdx('DA_Choreographer19')]).toBe(3)
    expect(MODEL.tierAt[traitIdx('DA_Choreographer19')][3]).toBe(2)
    expect(st.nonUnique).toBe(4)
    expect(st.activated).toBe(1)
    const score = st.score()
    st.remove(idxOf('佛耶戈'))
    expect(st.nonUnique).toBe(2)
    st.add(idxOf('佛耶戈'))
    expect(st.score()).toBe(score)
    // K/DA 两个棋子（按 2 星）→ 激活
    st.add(idxOf('蕾欧娜'))
    expect(st.counts[traitIdx('DA_KDA19')]).toBe(2)
    expect(st.activated).toBe(2)
  })

  it('本局合奏子动态获得合奏羁绊；娑娜乐队设置可撤销', () => {
    const hezou = MODEL.hezouTrait
    const gnar = idxOf('纳尔')
    expect(MODEL.needsHezouTrait[gnar]).toBe(1)
    const st = new BoardState(MODEL, 9, [gnar, MODEL.sonaIdx])
    st.add(gnar)
    expect(st.counts[hezou]).toBe(1)
    expect(st.hezou).toBe(1)
    st.remove(gnar)
    expect(st.counts[hezou]).toBe(0)
    expect(st.hezou).toBe(0)
    const before = st.score()
    const kda = traitIdx('DA_KDA19')
    st.setBand(kda)
    expect(st.band).toBe(kda)
    expect(st.counts[kda]).toBe(1)
    st.unsetBand()
    expect(st.band).toBe(-1)
    expect(st.counts[kda]).toBe(0)
    expect(st.score()).toBe(before)
  })
})

describe('推荐引擎', () => {
  const cases: [string, number[]][] = [
    ...[1, 8, 25, 40].map((id): [string, number[]] => [`第 ${id} 组`, groupPool(id)]),
    ['自定义池', ['盖伦', '阿狸', '梅尔', '加里奥', '巴德'].map(idOf)],
  ]

  for (const [label, pool] of cases) {
    it(`${label}：三套阵容各满足自己的约束`, () => {
      const rec = recommend(pool)
      expect(rec.playable).toBe(true)
      expect(rec.warnings).toEqual([])
      expect(rec.pool.ids).toEqual([...pool].sort((a, b) => a - b))

      // 9 级·解锁前：9 个棋子激活 ≥9 个非专属羁绊，不靠 K/DA 升星，带 3 个合奏子，没有 7 费
      const pre = expectBoardShape(rec, 'lv9pre')
      expect(pre.activatedCount).toBeGreaterThanOrEqual(W.unlockTraits)
      // 界面上解锁前显示的就是这个数：不含合奏、不靠 K/DA 升星
      expect(pre.baseActivated).toBe(activeWithoutKda(boardIds(pre)))
      expect(pre.baseActivated).toBeGreaterThanOrEqual(W.unlockTraits)
      expect(rec.unlock).not.toBeNull()
      expect(rec.unlock!.starFree).toBe(true)
      expect(rec.unlock!.fallback).toBe(false)
      expect(activeWithoutKda(boardIds(pre))).toBeGreaterThanOrEqual(W.unlockTraits)
      expect(pre.hezouCount).toBeGreaterThanOrEqual(W.minHezou)
      expect(pre.needsTwoStar).toBe(false)
      expectHezou(pre, pool)
      for (const u of pre.units) {
        expect(UNIT_BY_ID.get(u.id)!.cost).toBeLessThanOrEqual(5)
        expect(UNIT_BY_ID.get(u.id)!.unlock).toBeNull()
      }

      // 9 级·解锁后：史密奇、蒙多医生在场，保留 3 合奏，其余都来自攻略阵容或本局合奏子
      const lv9 = expectBoardShape(rec, 'lv9')
      expect(boardIds(lv9)).toContain(SMEECH)
      expect(boardIds(lv9)).toContain(idOf('蒙多医生'))
      expect(boardIds(lv9)).not.toContain(SONA)
      expect(lv9.hezouCount).toBeGreaterThanOrEqual(W.minHezou)
      expectHezou(lv9, pool)
      for (const u of lv9.units) expect(ANCHOR_IDS.includes(u.id) || pool.includes(u.id), `unit ${u.id}`).toBe(true)

      // 10 级·大成：10 个棋子（含娑娜），必要棋子全在；她自带合奏，但不再为攒灵光硬凑 3 个
      const lv10 = expectBoardShape(rec, 'lv10')
      for (const coreId of ANCHOR_CORE) expect(boardIds(lv10), `core ${coreId}`).toContain(coreId)
      const sona = lv10.units.find((u) => u.id === SONA)!
      expect(sona.role).toBe('主C')
      expect(sona.hezou).toBe(true)
      expect(sona.origin).toBe('fixed')
      expect(lv10.hezouCount).toBeGreaterThanOrEqual(1)
      expectHezou(lv10, pool)
      for (const u of lv10.units) expect(ANCHOR_IDS.includes(u.id) || pool.includes(u.id), `unit ${u.id}`).toBe(true)
      // 标记：核心固定，攻略阵容里的是骨架，其余是本局合奏子
      for (const b of [lv9, lv10]) {
        for (const u of b.units) {
          if (u.id === SMEECH || u.id === SONA || u.id === idOf('蒙多医生')) expect(u.origin).toBe('fixed')
          else if (pool.includes(u.id) && !ANCHOR_IDS.includes(u.id)) expect(u.origin).toBe('hezou')
          else expect(u.origin).toBe('guide')
        }
      }

      // 乐队：推荐的是 5 支乐队之一，10 级板面带着它的羁绊
      expect(rec.band).not.toBeNull()
      expect(BANDS.map((b) => b.trait)).toContain(rec.band!.recommended)
      expect(lv10.band).toBe(rec.band!.recommended)
      expect(lv10.traits.find((t) => t.key === lv10.band)?.count).toBeGreaterThan(0)
      // 同样的输入两次结果一致
      expect(recommend(pool)).toEqual(rec)
    })
  }

  it('结果与输入顺序无关', () => {
    const pool = groupPool(12)
    expect(recommend([...pool].reverse())).toEqual(recommend(pool))
  })

  it('合奏子不足 3 个时不可玩', () => {
    const rec = recommend(['盖伦', '阿狸'].map(idOf))
    expect(rec.playable).toBe(false)
    expect(rec.warnings.length).toBeGreaterThan(0)
    expect(rec.boards).toEqual({})
    expect(rec.band).toBeNull()
    expect(rec.unlock).toBeNull()
  })

  it('开局提示按质量选合奏子，并提醒别硬留一费卡', () => {
    const rec = recommend(groupPool(6))
    expect(rec.hints.some((h) => h.includes('凑 3 合奏'))).toBe(true)
    expect(rec.hints.some((h) => h.includes('一费卡别硬留'))).toBe(true)
    // 排序按 8 级强度，不再按费用从低到高
    const trio = rec.hints.find((h) => h.includes('凑 3 合奏'))!
    expect(trio).not.toContain('前期用')
  })

  it('fixedLineup：核心必在场、合奏够数、其余格子来自攻略阵容', () => {
    for (const g of GROUPS.groups) {
      const pool = g.units.map((id) => MODEL.idxOf.get(id)!)
      for (const [level, target] of [
        [9, 3],
        [10, 2],
      ] as const) {
        const units = fixedLineup(pool, level, target)
        expect(units, `group ${g.id} lv${level}`).toHaveLength(level)
        expect(new Set(units).size, `group ${g.id} lv${level}`).toBe(level)
        for (const core of [idxOf('史密奇'), idxOf('蒙多医生')]) expect(units).toContain(core)
        expect(units.filter((i) => pool.includes(i)).length, `group ${g.id} lv${level}`).toBeGreaterThanOrEqual(target)
        for (const i of units) expect(ANCHOR_IDS.includes(MODEL.units[i].id) || pool.includes(i)).toBe(true)
        // 最差的情况（3 个合奏子和攻略骨架完全不搭）也有 6 个静态羁绊，加上 3 合奏是 7 个
        expect(countActive(MODEL, units), `group ${g.id} lv${level}`).toBeGreaterThanOrEqual(6)
      }
    }
  })

  it('锚点：固定棋子始终在场，攻略阵容的 10 个棋子至少上来 8 个（10 级）', () => {
    for (const g of GROUPS.groups) {
      const lv10 = boardOf(recommend(g.units), 'lv10')
      // 娑娜占一个人口：10 级正好 10 个棋子，她在其中
      expect(boardIds(lv10)).toContain(SONA)
      const onBoard = lv10.units.filter((u) => ANCHOR_IDS.includes(u.id)).length
      // 娑娜占一格后，10 级只剩 9 格：史密奇、蒙多 + 攻略骨架（不再硬塞合奏子）
      expect(onBoard, `group ${g.id}`).toBeGreaterThanOrEqual(8)
    }
  }, 60_000)

  it('附带最接近的现成阵容：从权威阵容库里挑共用棋子最多的一套；不可玩的池子没有', () => {
    const rec = recommend(groupPool(40))
    expect(COMPS.find((c) => c.id === rec.nearest?.compId)?.title).toContain('心之钢 琴女')
    expect(rec.nearest?.shared).toBeGreaterThanOrEqual(5)
    expect(rec.nearest?.total).toBe(boardOf(rec, 'lv10').units.length)
    expect(recommend([idOf('盖伦')]).nearest).toBeNull()
  })

  it('全部 40 个组合：可玩、无警告、三套阵容约束成立、每套 1 秒内算完', () => {
    for (const g of GROUPS.groups) {
      const started = performance.now()
      const rec = recommend(g.units)
      const ms = performance.now() - started
      expect(rec.playable, `group ${g.id}`).toBe(true)
      expect(rec.warnings, `group ${g.id}`).toEqual([])
      expect(rec.band, `group ${g.id}`).not.toBeNull()
      const pre = expectBoardShape(rec, 'lv9pre')
      const lv9 = expectBoardShape(rec, 'lv9')
      const lv10 = expectBoardShape(rec, 'lv10')
      // 解锁前：激活 9 个非专属羁绊，不靠 K/DA 升星
      expect(pre.activatedCount, `group ${g.id}`).toBeGreaterThanOrEqual(W.unlockTraits)
      expect(rec.unlock?.starFree, `group ${g.id}`).toBe(true)
      expect(activeWithoutKda(boardIds(pre)), `group ${g.id}`).toBeGreaterThanOrEqual(W.unlockTraits)
      expect(boardIds(pre), `group ${g.id}`).not.toContain(SMEECH)
      // 解锁后：史密奇固定上场，保留 3 合奏继续攒灵光
      expect(boardIds(lv9), `group ${g.id}`).toContain(SMEECH)
      for (const coreId of ANCHOR_CORE) expect(boardIds(lv10), `group ${g.id}`).toContain(coreId)
      for (const b of [pre, lv9]) {
        expect(b.hezouCount, `group ${g.id} ${b.stage}`).toBeGreaterThanOrEqual(W.minHezou)
        expectHezou(b, g.units)
      }
      // 大成：娑娜上场 = 灵光已满，只留她自带的合奏，不为攒灵光硬凑 3 个
      expect(lv10.hezouCount, `group ${g.id} lv10`).toBeGreaterThanOrEqual(1)
      expectHezou(lv10, g.units)
      // 组里需要解锁的棋子都会被点名提示，也不会进解锁板面
      const locked = g.units.filter((id) => UNIT_BY_ID.get(id)!.unlock)
      expect(rec.pool.locked).toHaveLength(locked.length)
      if (locked.length > 0) expect(rec.hints.some((h) => h.includes('需要解锁'))).toBe(true)
      for (const id of locked) expect(boardIds(pre), `group ${g.id}`).not.toContain(id)
      expect(ms, `group ${g.id}`).toBeLessThan(1000)
    }
  }, 60_000)

  it('备选阵容：强势优先、样本少的沉底，排除攻略阵容本身，重合棋子都来自本局合奏组', () => {
    const anchorId = ANCHOR_COMP.id
    for (const pool of [groupPool(25), groupPool(6), groupPool(31)]) {
      const rec = recommend(pool)
      expect(rec.alternatives.length).toBeGreaterThan(0)
      expect(rec.alternatives.length).toBeLessThanOrEqual(6)
      for (let i = 1; i < rec.alternatives.length; i++) {
        const prev = rec.alternatives[i - 1]
        const cur = rec.alternatives[i]
        expect(Number(prev.lowSample)).toBeLessThanOrEqual(Number(cur.lowSample))
        if (prev.lowSample === cur.lowSample) expect(prev.power).toBeGreaterThanOrEqual(cur.power)
      }
      for (const a of rec.alternatives) {
        expect(a.compId).not.toBe(anchorId)
        expect(COMPS.some((c) => c.id === a.compId)).toBe(true)
        for (const id of a.overlap) expect(rec.pool.ids).toContain(id)
      }
    }
  })

  it('战力评级与 jcc 权威榜一致，强度与热度分开算', () => {
    const ranked = [...COMPS].sort((a, b) => compPower(b).score - compPower(a).score)
    // 19.2d jcc 榜（jcc.datatft.com）S 档三套里「6护卫萨勒芬妮」实战数据最好：均名 4.13 / 前四 58.8%
    const best = ranked[0]
    expect(best.title).toBe('6护卫萨勒芬妮')
    expect(compPower(best).tier).toBe('S')
    expect(compPower(best).lowSample).toBe(false)
    // 合奏专精攻略锚点独立保留，不被权威榜覆盖
    expect(ANCHOR_COMP.title).toContain(ANCHOR_TITLE)
    // jcc 19.2d 的 S 档三套
    expect(COMPS.filter((c) => compPower(c).tier === 'S').map((c) => c.title)).toEqual(
      expect.arrayContaining(['爵士乐凯尔', '4舞者 永恩', '6护卫萨勒芬妮']),
    )
    // 最热门的是「爵士乐凯尔」（登场率 1.22%），和强度榜首不是同一套：热度单独算
    const hottest = [...COMPS].sort(
      (a, b) => (b.stats.grandmaster?.play_rate_pct ?? 0) - (a.stats.grandmaster?.play_rate_pct ?? 0),
    )[0]
    expect(hottest.title).toBe('爵士乐凯尔')
    expect(compPower(hottest).heat).toBe(100)
    expect(compPower(hottest).tier).toBe('S')
    expect(hottest.id).not.toBe(best.id)
    // 样本不足 300 局的仍标样本少（护卫 芸阿娜 138 局）
    const small = COMPS.find((c) => c.title.includes('护卫 芸阿娜'))
    expect(small).toBeTruthy()
    expect(compPower(small!).lowSample).toBe(true)
  })
})

describe('前中后期站位图', () => {
  it('三个时期：前期 3 合奏、中期 7 人、后期取大成板面，棋子站位互不重叠', () => {
    for (const g of [1, 6, 12, 25, 40]) {
      const pool = groupPool(g)
      const rec = recommend(pool)
      const boards = buildPhaseBoards(pool, rec.boards.lv10)
      expect(boards.map((b) => b.key), `group ${g}`).toEqual(['early', 'mid', 'late'])
      for (const b of boards) {
        expect(b.units.length, `group ${g} ${b.key}`).toBeGreaterThan(0)
        // 棋盘画己方完整 4 排：前排第 0/1 行、后排第 2/3 行，同一格不能有两人
        const cells = b.units.map((u) => `${u.row}-${u.col}`)
        expect(new Set(cells).size, `group ${g} ${b.key}`).toBe(cells.length)
        for (const u of b.units) {
          expect([0, 1, 2, 3], `group ${g} ${b.key}`).toContain(u.row)
          expect(u.col).toBeGreaterThanOrEqual(0)
          expect(u.col).toBeLessThan(7)
        }
      }
      // 前中期只带本局合奏子与攻略低价骨架，不含双 7 费
      for (const b of boards.slice(0, 2)) {
        expect(b.units.filter((u) => u.hezou).length, `group ${g} ${b.key}`).toBe(W.minHezou)
        for (const u of b.units) {
          expect(u.id, `group ${g} ${b.key}`).not.toBe(SONA)
          expect(u.id, `group ${g} ${b.key}`).not.toBe(SMEECH)
        }
      }
      // 人口数 = 棋子数，2 阶段只出 1-2 费、3-4 阶段只出 1-3 费（高费卡买不到，不许硬塞）
      expect(boards[0].units.length, `group ${g} early`).toBe(4)
      expect(boards[1].units.length, `group ${g} mid`).toBe(7)
      const byId = (id: number) => UNIT_BY_ID.get(id)!
      for (const u of boards[0].units) expect(byId(u.id).cost, `group ${g} early ${byId(u.id).name}`).toBeLessThanOrEqual(2)
      for (const u of boards[1].units) expect(byId(u.id).cost, `group ${g} mid ${byId(u.id).name}`).toBeLessThanOrEqual(3)
      // 后期沿用推荐板面：10 人、娑娜主 C、角色和合奏标记不丢
      expect(boards[2].units.length, `group ${g} late`).toBe(10)
      const sona = boards[2].units.find((u) => u.id === SONA)!
      expect(sona.role).toBe('主C')
      expect(sona.hezou).toBe(true)
    }
  })
})

describe('灵光已满开关', () => {
  it('灵光满后解锁后板面不再硬留 3 合奏，解锁前板面不受影响', () => {
    for (const g of [1, 6, 12, 25, 40]) {
      const pool = groupPool(g)
      const full = recommend(pool, true)
      const partial = recommend(pool, false)

      // 解锁前：9 羁绊与灵光无关，两种状态一致
      expect(boardIds(full.boards.lv9pre!), `group ${g} pre`).toEqual(boardIds(partial.boards.lv9pre!))
      expect(full.boards.lv9pre!.hezouCount).toBeGreaterThanOrEqual(W.minHezou)

      // 解锁后不再为了攒灵光凑 3 合奏：合奏数降到只来自自然来牌
      expect(full.boards.lv9!.hezouCount, `group ${g} lv9`).toBeLessThanOrEqual(partial.boards.lv9!.hezouCount)
      // 10 级大成与开关无关：娑娜上场即灵光已满，两种状态的棋子完全一样
      expect(boardIds(full.boards.lv10!)).toEqual(boardIds(partial.boards.lv10!))
      expect(full.boards.lv10!.hezouCount).toEqual(partial.boards.lv10!.hezouCount)
      // 关键棋子仍在，娑娜还是主 C（她自己带合奏）
      expect(boardIds(full.boards.lv10!)).toContain(SONA)
      expect(boardIds(full.boards.lv10!)).toContain(SMEECH)
      expect(full.boards.lv10!.units.find((u) => u.id === SONA)!.role).toBe('主C')
      for (const u of full.boards.lv9!.units) expect(ANCHOR_IDS.includes(u.id) || pool.includes(u.id), `group ${g} ${u.id}`).toBe(true)
    }
  })

  it('灵光满后开局提示不再催凑 3 合奏，前中期站位图也跟着变', () => {
    const pool = groupPool(6)
    const partial = recommend(pool, false)
    const full = recommend(pool, true)
    expect(partial.hints.some((h) => h.includes('凑 3 合奏'))).toBe(true)
    expect(full.hints.some((h) => h.includes('灵光已满'))).toBe(true)
    expect(full.hints.some((h) => h.includes('凑 3 合奏'))).toBe(false)

    const partialBoards = buildPhaseBoards(pool, partial.boards.lv10, false)
    const fullBoards = buildPhaseBoards(pool, full.boards.lv10, true)
    expect(fullBoards[0].desc).toContain('灵光已满')
    expect(fullBoards[1].desc).toContain('灵光已满')
    // 灵光满只影响合奏子数量，人口照样填满：4 人口 4 人、7 人口 7 人
    expect(fullBoards[0].units.length).toBe(4)
    expect(fullBoards[1].units.length).toBe(7)
    expect(fullBoards[0].units.filter((u) => u.hezou).length).toBeLessThan(partialBoards[0].units.filter((u) => u.hezou).length)
  })

  it('后期出了娑娜就等于灵光已满：没勾开关也不再硬凑 3 合奏，站位图文案不说「再升 10 上娑娜」', () => {
    for (const g of [1, 6, 12, 25, 40]) {
      const pool = groupPool(g)
      // 关键：不勾开关（默认状态），但 10 级阵容里已经有娑娜
      const rec = recommend(pool, false)
      const lv10 = boardOf(rec, 'lv10')
      expect(boardIds(lv10)).toContain(SONA)
      // 灵光已满，target=0：不强制留合奏子。棋子应等于「核心 + 纯按羁绊强度挑的骨架 + 娑娜」，
      // 合奏只可能来自骨架里恰好带的（第 40 组恰好带 2 个，属自然来牌，不是硬凑）。
      const expectedIds = [...fixedLineup(pool.map((id) => MODEL.idxOf.get(id)!), 9, 0), MODEL.sonaIdx]
        .map((i) => MODEL.units[i].id)
        .sort((a, b) => a - b)
      expect([...boardIds(lv10)].sort((a, b) => a - b), `group ${g}`).toEqual(expectedIds)
      // 大成板面不受开关影响
      expect(boardIds(recommend(pool, true).boards.lv10!)).toEqual(boardIds(lv10))
      // 后期站位图文案说清「娑娜上场 = 灵光已满」，不再自相矛盾地叫人再升 10 上娑娜
      const late = buildPhaseBoards(pool, lv10, false).find((b) => b.key === 'late')!
      expect(late.desc).toContain('灵光已满')
      expect(late.desc).not.toContain('再升 10 上娑娜')
    }
  })
})
