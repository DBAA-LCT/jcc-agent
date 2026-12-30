import { describe, expect, it } from 'vitest'
import { COMPS, TRAIT_BY_KEY, UNIT_BY_ID } from '../dataset.ts'
import { allTags, compRows, handTraits, matchHand, suggestNext } from '../generic.ts'

describe('通用阵容库', () => {
  it('默认按实战强度排，榜首是版本答案而不是热度榜首', () => {
    const rows = compRows()
    expect(rows.length).toBe(COMPS.length)
    expect(rows[0].comp.title).toBe('6护卫萨勒芬妮')
    expect(rows[0].power.tier).toBe('S')
    // 样本少的沉底
    for (let i = 1; i < rows.length; i++) {
      expect(Number(rows[i - 1].power.lowSample)).toBeLessThanOrEqual(Number(rows[i].power.lowSample))
    }
    // 热度排序另算：登场率最高的是「爵士乐凯尔」，和强度榜首不是同一套
    const hottest = compRows({ sort: 'heat' })
    expect(hottest[0].comp.title).toBe('爵士乐凯尔')
    expect(hottest[0].power.tier).toBe('S')
    expect(hottest[0].power.heat).toBe(100)
    expect(hottest[0].comp.id).not.toBe(rows[0].comp.id)
  })

  it('支持按名称/棋子/羁绊搜索和评级筛选', () => {
    const byName = compRows({ query: '琴女' })
    expect(byName.some((r) => r.comp.title.includes('琴女'))).toBe(true)
    const sona = [...UNIT_BY_ID.values()].find((u) => u.name === '娑娜')!
    const byUnit = compRows({ query: sona.name })
    expect(byUnit.some((r) => r.comp.champions.some((c) => c.id === sona.id))).toBe(true)
    const onlyS = compRows({ tier: 'S' })
    expect(onlyS.length).toBeGreaterThan(0)
    for (const r of onlyS) expect(r.power.tier).toBe('S')
    const solid = compRows({ onlySolid: true })
    for (const r of solid) expect(r.power.lowSample).toBe(false)
    expect(allTags().length).toBeGreaterThan(0)
  })
})

describe('手牌配阵', () => {
  it('点选某套阵容的部分棋子（含主C），该阵容排首位且缺口清单准确', () => {
    const target = COMPS.find((c) => c.title.includes('爵士乐凯尔'))!
    const hand = target.champions.slice(0, 5).map((c) => c.id)
    const matches = matchHand(hand, { limit: 5 })
    expect(matches[0].comp.id).toBe(target.id)
    expect(matches[0].have.sort((a, b) => a - b)).toEqual([...hand].sort((a, b) => a - b))
    expect(matches[0].missing.length).toBe(target.champions.length - hand.length)
    for (const m of matches[0].missing) expect(hand).not.toContain(m.id)
    // 缺口按费用从高到低
    for (let i = 1; i < matches[0].missing.length; i++) {
      expect(matches[0].missing[i - 1].cost).toBeGreaterThanOrEqual(matches[0].missing[i].cost)
    }
  })

  it('手牌为空时不乱猜，按强度排；也支持纯强度排序', () => {
    const empty = matchHand([])
    expect(empty[0].comp.title).toBe('6护卫萨勒芬妮')
    const byPower = matchHand([], { sort: 'power' })
    for (let i = 1; i < byPower.length; i++) {
      expect(byPower[i - 1].power.score).toBeGreaterThanOrEqual(byPower[i].power.score)
    }
  })
})

describe('实时配阵', () => {
  it('匹配结果带上重合羁绊与缺口数', () => {
    const target = COMPS.find((c) => c.title.includes('爵士乐凯尔'))!
    const hand = target.champions.slice(0, 5).map((c) => c.id)
    const m = matchHand(hand, { limit: 5 })[0]
    expect(m.comp.id).toBe(target.id)
    expect(m.gap).toBe(target.champions.length - hand.length)
    expect(m.traitHits.length).toBeGreaterThan(0)
    // 羁绊只来自这套阵容里的棋子，且至少有一条能激活
    for (const h of m.traitHits) {
      expect(h.count).toBeGreaterThan(0)
      expect(h.need).toBeGreaterThanOrEqual(1)
      expect(h.count).toBeLessThanOrEqual(m.have.length)
    }
    expect(m.traitHits.some((h) => h.count >= h.need)).toBe(true)
    // 空手牌没有重合羁绊
    expect(matchHand([])[0].traitHits).toEqual([])
  })

  it('下一张建议来自最贴合阵容的缺口，补上后契合度不降；补齐后不再建议', () => {
    const target = COMPS.find((c) => c.title.includes('爵士乐凯尔'))!
    const hand = target.champions.slice(0, 4).map((c) => c.id)
    const picks = suggestNext(hand, 5)
    expect(picks.length).toBeGreaterThan(0)
    expect(picks[0].gain).toBeGreaterThan(0)
    expect(hand).not.toContain(picks[0].unit.id)
    expect(target.champions.some((c) => c.id === picks[0].unit.id)).toBe(true)
    expect(picks[0].compTitle.length).toBeGreaterThan(0)
    expect(picks[0].gap).toBeGreaterThanOrEqual(0)
    // 建议按收益从高到低
    for (let i = 1; i < picks.length; i++) {
      expect(picks[i - 1].gain).toBeGreaterThanOrEqual(picks[i].gain)
    }
    const before = matchHand(hand, { limit: 1 })[0]
    const after = matchHand([...hand, picks[0].unit.id], { limit: 1 })[0]
    expect(after.fit).toBeGreaterThanOrEqual(before.fit)
    // 手牌已齐时不再乱建议；空手牌也不建议
    expect(suggestNext(target.champions.map((c) => c.id))).toEqual([])
    expect(suggestNext([])).toEqual([])
  })

  it('手牌羁绊统计：人数、档位、下一档门槛与数据一致，激活的排前面', () => {
    const target = COMPS.find((c) => c.title.includes('6护卫萨勒芬妮'))!
    const hand = target.champions.slice(0, 4).map((c) => c.id)
    const traits = handTraits(hand)
    expect(traits.length).toBeGreaterThan(0)
    for (let i = 1; i < traits.length; i++) {
      expect(Number(traits[i - 1].tier > 0)).toBeGreaterThanOrEqual(Number(traits[i].tier > 0))
    }
    for (const t of traits) {
      const trait = TRAIT_BY_KEY.get(t.key)!
      expect(trait.unique).toBe(false)
      const expected = hand.filter((id) => UNIT_BY_ID.get(id)!.traits.includes(t.key)).length
      expect(t.count).toBe(expected)
      const tier = trait.levels.filter((lv) => expected >= lv.count).length
      expect(t.tier).toBe(tier)
      expect(t.next).toBe(trait.levels[tier]?.count ?? null)
      expect(t.name).toBe(trait.name)
    }
    expect(new Set(traits.map((t) => t.key)).size).toBe(traits.length)
    expect(traits[0].tier).toBeGreaterThan(0)
    expect(handTraits([])).toEqual([])
  })
})
