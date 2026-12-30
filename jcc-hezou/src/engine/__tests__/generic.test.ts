import { describe, expect, it } from 'vitest'
import { COMPS, UNIT_BY_ID } from '../dataset.ts'
import { allTags, compRows, matchHand } from '../generic.ts'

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
