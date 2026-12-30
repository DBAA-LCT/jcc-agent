import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent } from 'react'
import { TRAIT_BY_KEY, UNITS, UNIT_BY_ID } from '../engine/dataset.ts'
import { handTraits, matchHand, suggestNext } from '../engine/generic.ts'
import { costClass, pct, tierClass, traitTierClass } from '../lib/ui.ts'
import { usePersistedState } from '../lib/usePersistedState.ts'
import type { Comp, Unit } from '../types.ts'
import { CompDetail } from './CompDetail.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const COSTS = [...new Set(UNITS.map((u) => u.cost))].sort((a, b) => a - b)
const UNIT_BY_KEY = new Map(UNITS.map((u) => [u.key, u]))
const isIdArray = (value: unknown): value is number[] => Array.isArray(value) && value.every((v) => typeof v === 'number')

/** 搜索用文本：名字、外号、费用、定位、羁绊名 */
const UNIT_TEXT = new Map(
  UNITS.map((u) => {
    const traits = u.traits.map((k) => TRAIT_BY_KEY.get(k)?.name ?? '').join(' ')
    return [u.id, `${u.name} ${u.nick ?? ''} ${u.cost}费 ${u.role} ${traits}`.toLowerCase()]
  }),
)

/**
 * 实时配阵：左边挑棋子、右边即时出推荐。
 * 点棋子（或「下一张建议」、缺口棋子、一键补齐）都会立刻重算契合度、羁绊与缺口，不用点任何「开始匹配」。
 */
export function LiveDraft() {
  const [hand, setHand] = usePersistedState<number[]>('jcc-live:hand:v1', [], (v) =>
    isIdArray(v) ? [...new Set(v.filter((id) => UNIT_BY_ID.has(id)))] : null,
  )
  const [query, setQuery] = useState('')
  const [cost, setCost] = useState(0)
  const [sort, setSort] = useState<'fit' | 'power'>('fit')
  const [expanded, setExpanded] = useState<number | null>(null)

  const searchRef = useRef<HTMLInputElement>(null)
  const recsRef = useRef<HTMLElement>(null)

  const held = useMemo(() => new Set(hand), [hand])
  // 推荐计算推到下一帧，点棋子先有即时反馈
  const deferredHand = useDeferredValue(hand)
  const pending = deferredHand !== hand
  const matches = useMemo(() => matchHand(deferredHand, { limit: 8, sort }), [deferredHand, sort])
  const nextPicks = useMemo(() => suggestNext(deferredHand, 5), [deferredHand])
  const traits = useMemo(() => handTraits(hand), [hand])

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    return UNITS.filter((u) => {
      if (cost && u.cost !== cost) return false
      if (q && !(UNIT_TEXT.get(u.id) ?? '').includes(q)) return false
      return true
    })
  }, [query, cost])

  const add = useCallback(
    (id: number) => setHand((cur) => (cur.includes(id) ? cur : [...cur, id])),
    [setHand],
  )
  const remove = useCallback((id: number) => setHand((cur) => cur.filter((x) => x !== id)), [setHand])
  const toggle = useCallback(
    (id: number) => setHand((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id])),
    [setHand],
  )
  const clear = useCallback(() => {
    setHand([])
    setExpanded(null)
  }, [setHand])
  /** 一键补齐：把这套阵容还缺的棋子全加进来 */
  const fill = useCallback(
    (comp: Comp) => setHand((cur) => [...new Set([...cur, ...comp.champions.map((c) => c.id)])]),
    [setHand],
  )

  // 按 / 聚焦搜索框；Esc 关掉展开的阵容详情
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && expanded !== null) {
        e.preventDefault()
        setExpanded(null)
        return
      }
      if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      e.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setQuery('')
      return
    }
    if (e.key === 'Enter' && query.trim()) {
      const first = filtered.find((u) => !held.has(u.id))
      if (first) {
        add(first.id)
        setQuery('')
      }
    }
  }

  const jumpToRecs = () => recsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  /** 展开一套阵容时把卡片带进视野，减少来回滚动 */
  const toggleExpand = (id: number) => {
    const opening = expanded !== id
    setExpanded(opening ? id : null)
    if (opening) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          document.getElementById(`rec-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }),
      )
    }
  }

  return (
    <div className="live-page">
      <div className="live-grid">
        {/* ---- 左：挑棋子 ---- */}
        <section className="panel live-pick" aria-label="挑棋子">
          <div className="panel-head">
            <h2>
              <span className="step-no">1</span> 挑棋子
              <span className="live-step-hint">点一下加入，再点取消</span>
            </h2>
            <span className="muted small">
              按 <kbd>/</kbd> 搜索 · 回车加第一个
            </span>
          </div>
          <div className="live-toolbar">
            <input
              ref={searchRef}
              type="search"
              className="gen-search"
              placeholder="搜棋子名、外号或羁绊（如 护卫）"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onSearchKey}
              aria-label="搜索棋子"
            />
          </div>
          <div className="live-costs" role="group" aria-label="按费用筛选">
            <button type="button" className={cost === 0 ? 'on' : ''} aria-pressed={cost === 0} onClick={() => setCost(0)}>
              全部
            </button>
            {COSTS.map((c) => (
              <button
                key={c}
                type="button"
                className={`cost-${c} ${cost === c ? 'on' : ''}`}
                aria-pressed={cost === c}
                onClick={() => setCost(cost === c ? 0 : c)}
              >
                {c} 费
              </button>
            ))}
          </div>
          <div className="hand-pool">
            {COSTS.map((c) => {
              const units = filtered.filter((u) => u.cost === c)
              if (!units.length) return null
              return (
                <div key={c} className="hand-cost-row">
                  <span className={`hand-cost-tag cost-${c}`}>{c}费</span>
                  <div className="hand-units">
                    {units.map((u: Unit) => {
                      const on = held.has(u.id)
                      return (
                        <button
                          key={u.id}
                          type="button"
                          className={`hand-unit ${costClass(u.cost)} ${on ? 'on' : ''}`}
                          title={`${u.name}${u.nick ? `（${u.nick}）` : ''} · ${u.cost}费 · ${u.role} · ${u.traits
                            .map((k) => TRAIT_BY_KEY.get(k)?.name ?? k)
                            .join(' / ')}`}
                          aria-pressed={on}
                          onClick={() => toggle(u.id)}
                        >
                          <UnitAvatar unit={u} size={40} />
                          <span className="hand-unit-name">{u.name}</span>
                          {on ? (
                            <span className="hand-unit-check" aria-hidden="true">
                              ✓
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
            {filtered.length === 0 ? (
              <div className="empty-state">
                <b>没有匹配的棋子</b>
                <p>换个名字、定位或羁绊，或者关掉费用筛选。</p>
                <button
                  type="button"
                  className="btn small primary"
                  onClick={() => {
                    setQuery('')
                    setCost(0)
                  }}
                >
                  清除搜索
                </button>
              </div>
            ) : null}
          </div>
        </section>

        {/* ---- 右：我的棋子 + 推荐 ---- */}
        <div className="live-side">
          <section className="panel live-hand" aria-label="我的棋子">
            <div className="panel-head">
              <h2>
                <span className="step-no">2</span> 我的棋子
                <span className={`live-count ${hand.length ? 'has' : ''}`}>{hand.length}</span>
              </h2>
              {hand.length ? (
                <button type="button" className="link" onClick={clear}>
                  清空
                </button>
              ) : null}
            </div>
            {hand.length ? (
              <>
                <div className="live-hand-chips">
                  {hand.map((id) => {
                    const u = UNIT_BY_ID.get(id)
                    if (!u) return null
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`live-chip ${costClass(u.cost)}`}
                        onClick={() => remove(id)}
                        title={`${u.name} · ${u.cost}费 · 点击移除`}
                      >
                        <UnitAvatar unit={u} size={26} />
                        <span>{u.name}</span>
                        <i aria-hidden="true">×</i>
                      </button>
                    )
                  })}
                </div>
                {traits.length ? (
                  <div className="live-traits" aria-label="已选棋子羁绊">
                    {traits.map((t) => (
                      <span
                        key={t.key}
                        className={`trait-pill ${t.tier > 0 ? `on ${traitTierClass(t.color)}` : ''}`}
                        title={
                          t.tier > 0
                            ? `${t.name}：已激活 ${t.tier} 档${t.next ? `，下一档 ${t.next} 人` : '（已满档）'}`
                            : `${t.name}：${t.count} 人，${t.next} 人激活`
                        }
                      >
                        {t.name} <b>{t.count}</b>
                        {t.tier === 0 && t.next ? <em>/{t.next}</em> : null}
                      </span>
                    ))}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="live-empty-hint">
                还没选棋子。在左边点几张场上 / 备战席的棋子，这里会实时统计羁绊，下面马上算出最贴合的阵容。
              </p>
            )}
          </section>

          <section className="panel live-recs" ref={recsRef} aria-label="推荐阵容">
            <div className="panel-head">
              <h2>
                <span className="step-no">3</span> {hand.length ? '推荐阵容' : '热门阵容参考'}
                {pending ? <span className="rec-status" role="status">重算中…</span> : null}
              </h2>
              <div className="gen-sorts" role="group" aria-label="结果排序">
                <button type="button" className={sort === 'fit' ? 'on' : ''} aria-pressed={sort === 'fit'} onClick={() => setSort('fit')}>
                  贴合优先
                </button>
                <button type="button" className={sort === 'power' ? 'on' : ''} aria-pressed={sort === 'power'} onClick={() => setSort('power')}>
                  强度优先
                </button>
              </div>
            </div>

            {hand.length === 0 ? (
              <div className="live-onboard">
                <b>点棋子就出结果，不用点「开始」</b>
                <ol>
                  <li>左边点你手上已有的棋子（按 <kbd>/</kbd> 直接搜）</li>
                  <li>这里立刻按契合度排阵容，缺谁、羁绊差几个一眼看到</li>
                  <li>点缺口棋子或「补齐」一键加满，展开「站位」带 ✓ 的是你已选的</li>
                </ol>
                <p className="muted small">下面是当前版本强度最高的几套，先随便看看。</p>
              </div>
            ) : null}

            {nextPicks.length ? (
              <div className="next-picks">
                <span className="next-label">下一张建议</span>
                <div className="next-list">
                  {nextPicks.map((p) => (
                    <button
                      key={p.unit.id}
                      type="button"
                      className={`next-pick ${costClass(p.unit.cost)}`}
                      onClick={() => add(p.unit.id)}
                      title={`补进「${p.compTitle}」契合 +${p.gain.toFixed(0)}%，还差 ${p.gap} 张`}
                    >
                      <UnitAvatar unit={p.unit} size={22} />
                      <span>{p.unit.name}</span>
                      <em>+{p.gain.toFixed(0)}%</em>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className={`match-list ${pending ? 'is-pending' : ''}`} aria-busy={pending}>
              {matches.map((m, i) => {
                const st = m.comp.stats.grandmaster ?? m.comp.stats.challenger
                const isOpen = expanded === m.comp.id
                const carry = UNIT_BY_KEY.get(m.comp.carry ?? '')?.name ?? m.comp.carry
                return (
                  <div
                    key={m.comp.id}
                    id={`rec-${m.comp.id}`}
                    className={`match-item live-rec ${isOpen ? 'open' : ''} ${i === 0 && hand.length ? 'top' : ''}`}
                  >
                    <div className="live-rec-top">
                      <div
                        className="fit-ring"
                        style={{ '--p': Math.round(m.fit) } as CSSProperties}
                        title={`契合度 ${m.fit.toFixed(0)}%（手牌重合为主，强度为辅）`}
                      >
                        <span>
                          <b>{m.fit.toFixed(0)}</b>
                          <i>%</i>
                        </span>
                      </div>
                      <div className="match-info">
                        <button
                          type="button"
                          className="lib-title rec-open"
                          aria-expanded={isOpen}
                          onClick={() => toggleExpand(m.comp.id)}
                          title={isOpen ? '收起站位与攻略' : '展开站位与攻略'}
                        >
                          <span className="live-rank">#{i + 1}</span>
                          <span className={`badge ${tierClass(m.power.tier)}`}>{m.power.tier}</span>
                          <b>{m.comp.title}</b>
                          {m.power.lowSample ? <span className="muted small">样本少</span> : null}
                          {m.gap === 0 ? <span className="live-done">已成型</span> : null}
                        </button>
                        <div className="comp-meta">
                          <span>
                            已有 {m.have.length}/{m.comp.champions.length}
                          </span>
                          <span>前四 {pct(st?.top4_rate_pct)}</span>
                          <span>登场 {pct(st?.play_rate_pct, 2)}</span>
                          <span>主 C {carry || '—'}</span>
                        </div>
                        {m.traitHits.length ? (
                          <div className="live-hits">
                            {m.traitHits.slice(0, 4).map((h) => (
                              <span
                                key={h.key}
                                className={`trait-pill ${h.count >= h.need ? 'on' : ''}`}
                                title={`${h.name}：已选 ${h.count} 人，${h.need} 人激活`}
                              >
                                {h.name} <b>{h.count}</b>
                                <em>/{h.need}</em>
                              </span>
                            ))}
                          </div>
                        ) : null}
                      </div>
                      <div className="live-rec-actions">
                        {hand.length && m.missing.length ? (
                          <button
                            type="button"
                            className="btn small primary"
                            onClick={() => fill(m.comp)}
                            title="把还差的棋子一键加进来"
                          >
                            补齐
                          </button>
                        ) : null}
                        <button
                          type="button"
                          className="btn small"
                          aria-expanded={isOpen}
                          onClick={() => toggleExpand(m.comp.id)}
                        >
                          {isOpen ? '收起' : '站位'}
                        </button>
                      </div>
                    </div>

                    {hand.length ? (
                      <div className="live-split">
                        <div className="live-have">
                          <span className="split-label">已有</span>
                          <div className="live-chip-row">
                            {m.have.length ? (
                              m.have.map((id) => {
                                const u = UNIT_BY_ID.get(id)
                                return u ? (
                                  <button
                                    key={id}
                                    type="button"
                                    className={`live-chip small ${costClass(u.cost)}`}
                                    onClick={() => remove(id)}
                                    title={`${u.name} · 点击移除`}
                                  >
                                    <UnitAvatar unit={u} size={22} />
                                    <span>{u.name}</span>
                                  </button>
                                ) : null
                              })
                            ) : (
                              <span className="muted small">这套里还没有你的棋子</span>
                            )}
                          </div>
                        </div>
                        {m.missing.length ? (
                          <div className="live-missing">
                            <span className="split-label">还差 {m.missing.length}</span>
                            <div className="live-chip-row">
                              {m.missing.map((x) => {
                                const u = UNIT_BY_ID.get(x.id)
                                return u ? (
                                  <button
                                    key={x.id}
                                    type="button"
                                    className={`live-chip small is-missing ${costClass(u.cost)}`}
                                    onClick={() => add(x.id)}
                                    title={`${u.name} · ${x.cost}费 · 点击加入`}
                                  >
                                    <UnitAvatar unit={u} size={22} />
                                    <span>{u.name}</span>
                                    <i aria-hidden="true">+</i>
                                  </button>
                                ) : null
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ) : null}

                    {isOpen ? <CompDetail comp={m.comp} owned={held} embedded onClose={() => setExpanded(null)} /> : null}
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </div>

      {/* 手机端底部条：选棋子时不用滚回上面也能看推荐 */}
      {hand.length ? (
        <div className="live-dock" role="region" aria-label="已选棋子快捷栏">
          <div className="live-dock-avatars">
            {hand.slice(-6).map((id) => {
              const u = UNIT_BY_ID.get(id)
              return u ? <UnitAvatar key={id} unit={u} size={28} /> : null
            })}
          </div>
          <span className="live-dock-count">已选 {hand.length}</span>
          <button type="button" className="btn small primary" onClick={jumpToRecs}>
            看推荐 ↓
          </button>
        </div>
      ) : null}
    </div>
  )
}
