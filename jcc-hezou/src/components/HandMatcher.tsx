import { useMemo, useState } from 'react'
import { UNITS, UNIT_BY_ID } from '../engine/dataset.ts'
import { matchHand } from '../engine/generic.ts'
import { costClass, pct, tierClass } from '../lib/ui.ts'
import type { Unit } from '../types.ts'
import { CompDetail } from './CompDetail.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const COSTS = [1, 2, 3, 4, 5]
const UNIT_BY_KEY = new Map(UNITS.map((u) => [u.key, u]))

/** 手牌配阵：点选场上/备战席已有的棋子，找最贴近的现成阵容并列出缺口 */
export function HandMatcher() {
  const [hand, setHand] = useState<number[]>([])
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<'fit' | 'power'>('fit')
  const [expanded, setExpanded] = useState<number | null>(null)

  const held = useMemo(() => new Set(hand), [hand])
  const matches = useMemo(() => matchHand(hand, { limit: 8, sort }), [hand, sort])
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return UNITS
    return UNITS.filter((u) => `${u.name} ${u.nick ?? ''}`.toLowerCase().includes(q))
  }, [query])

  const toggle = (id: number) => {
    setHand((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))
    setExpanded(null)
  }

  return (
    <div className="gen-page">
      <section className="panel">
        <div className="panel-head">
          <h2>点选你手上的棋子</h2>
          <span className="muted small">不限合奏、不限费用 · 已选 {hand.length} 个</span>
        </div>
        <div className="gen-toolbar">
          <input
            type="search"
            className="gen-search"
            placeholder="搜棋子名或外号"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="搜索棋子"
          />
          {hand.length ? <button type="button" className="btn small" onClick={() => setHand([])}>清空已选</button> : null}
        </div>
        <div className="hand-pool">
          {COSTS.map((cost) => {
            const units = filtered.filter((u) => u.cost === cost)
            if (!units.length) return null
            return (
              <div key={cost} className="hand-cost-row">
                <span className={`hand-cost-tag cost-${cost}`}>{cost}费</span>
                <div className="hand-units">
                  {units.map((u: Unit) => {
                    const on = held.has(u.id)
                    return (
                      <button
                        key={u.id}
                        type="button"
                        className={`hand-unit ${costClass(u.cost)} ${on ? 'on' : ''}`}
                        title={`${u.name}${u.nick ? `（${u.nick}）` : ''} · ${u.cost}费 · ${u.role} · ${u.traits.length} 羁绊`}
                        aria-pressed={on}
                        onClick={() => toggle(u.id)}
                      >
                        <UnitAvatar unit={u} size={40} />
                        <span className="hand-unit-name">{u.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )
          })}
          {filtered.length === 0 ? <p className="muted center">没有匹配的棋子。</p> : null}
        </div>
        {hand.length ? (
          <div className="hand-selected">
            <span className="muted small">已选：</span>
            {hand.map((id) => {
              const u = UNIT_BY_ID.get(id)
              return u ? (
                <button key={id} type="button" className={`chip ${costClass(u.cost)}`} onClick={() => toggle(id)} title="点击取消">
                  <UnitAvatar unit={u} size={24} />
                  {u.name} ×
                </button>
              ) : null
            })}
          </div>
        ) : null}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>{hand.length ? '最贴近的阵容路线' : '先从上面点几个棋子'}</h2>
          <div className="gen-sorts" role="group" aria-label="结果排序">
            <button type="button" className={sort === 'fit' ? 'on' : ''} onClick={() => setSort('fit')}>贴合优先</button>
            <button type="button" className={sort === 'power' ? 'on' : ''} onClick={() => setSort('power')}>强度优先</button>
          </div>
        </div>
        <div className="match-list">
          {matches.map((m) => {
            const st = m.comp.stats.grandmaster ?? m.comp.stats.challenger
            const isOpen = expanded === m.comp.id
            return (
              <div key={m.comp.id} className={`match-item ${isOpen ? 'open' : ''}`}>
                <div className="match-main">
                  <div className="match-fit">
                    <b>{m.fit.toFixed(0)}%</b>
                    <span className="muted small">贴合</span>
                  </div>
                  <div className="match-info">
                    <div className="lib-title">
                      <span className={`badge ${tierClass(m.power.tier)}`}>{m.power.tier}</span>
                      <b>{m.comp.title}</b>
                      <span className="muted small">已有 {m.have.length}/{m.comp.champions.length}</span>
                      {m.power.lowSample ? <span className="muted small">样本少</span> : null}
                    </div>
                    <div className="comp-meta">
                      <span>前四 {pct(st?.top4_rate_pct)}</span>
                      <span>登顶 {pct(st?.win_rate_pct)}</span>
                      <span>登场 {pct(st?.play_rate_pct, 2)}</span>
                      <span>主 C {(UNIT_BY_KEY.get(m.comp.carry ?? '')?.name ?? m.comp.carry) || '—'}</span>
                    </div>
                    {hand.length ? (
                      <div className="match-split">
                        <div className="match-have">
                          <span className="muted small">已有</span>
                          {m.have.map((id) => {
                            const u = UNIT_BY_ID.get(id)
                            return u ? (
                              <span key={id} className={`chip ${costClass(u.cost)} is-owned`} title={`${u.name} · ${u.cost}费`}>
                                <UnitAvatar unit={u} size={24} />
                                {u.name}
                              </span>
                            ) : null
                          })}
                        </div>
                        <div className="match-missing">
                          <span className="muted small">还差</span>
                          {m.missing.map((x) => (
                            <span key={x.id} className={`chip cost-${x.cost}`} title={`${x.name} · ${x.cost}费`}>
                              {x.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                  <button type="button" className="btn small" onClick={() => setExpanded(isOpen ? null : m.comp.id)}>
                    {isOpen ? '收起' : '详情'}
                  </button>
                </div>
                {isOpen ? <CompDetail comp={m.comp} onClose={() => setExpanded(null)} /> : null}
              </div>
            )
          })}
        </div>
      </section>
    </div>
  )
}
