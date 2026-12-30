import { useMemo, useState } from 'react'
import { allTags, compRows, COMP_SORTS, type CompRow, type CompSort } from '../engine/generic.ts'
import { META } from '../engine/dataset.ts'
import { compPower } from '../engine/power.ts'
import { costClass, pct, tierClass } from '../lib/ui.ts'
import type { Comp } from '../types.ts'
import { CompDetail } from './CompDetail.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const TIER_ORDER = ['S', 'A', 'B', 'C', 'D'] as const
/** 生成数据时混进 tags 的 "S档/A档…" 不当作节奏筛选 */
const isTierTag = (t: string) => /^[SABCD]档$/.test(t)

/** 阵容库：按 S/A/B/C/D 档位分组看版本答案，档内按所选指标排序 */
export function CompLibrary() {
  const [sort, setSort] = useState<CompSort>('power')
  const [query, setQuery] = useState('')
  const [tier, setTier] = useState('')
  const [tag, setTag] = useState('')
  const [onlySolid, setOnlySolid] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set())

  const rows = useMemo(() => compRows({ sort, query, tier, tag, onlySolid }), [sort, query, tier, tag, onlySolid])
  const strongest = useMemo(() => compRows({ sort: 'power' })[0], [])
  const hottest = useMemo(() => compRows({ sort: 'heat' })[0], [])
  const tags = useMemo(() => allTags().filter((t) => !isTierTag(t)), [])
  const groups = useMemo(
    () =>
      TIER_ORDER.map((t) => ({ tier: t, rows: rows.filter((r) => r.power.tier === t) })).filter((g) => g.rows.length > 0),
    [rows],
  )
  const hasFilter = !!(query || tier || tag || onlySolid)

  const resetFilters = () => {
    setQuery('')
    setTier('')
    setTag('')
    setOnlySolid(false)
  }
  const toggleGroup = (t: string) =>
    setCollapsed((cur) => {
      const next = new Set(cur)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })

  /** 顶部卡片直达：清掉挡住它的筛选条件，展开并滚过去 */
  const jumpTo = (row: CompRow) => {
    const id = row.comp.id
    if (!rows.some((r) => r.comp.id === id)) resetFilters()
    setCollapsed((cur) => {
      if (!cur.has(row.power.tier)) return cur
      const next = new Set(cur)
      next.delete(row.power.tier)
      return next
    })
    setExpanded(id)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.getElementById(`lib-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }),
    )
  }
  const toggleRow = (id: number) => {
    const opening = expanded !== id
    setExpanded(opening ? id : null)
    if (opening) {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          document.getElementById(`lib-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }),
      )
    }
  }

  return (
    <div className="gen-page">
      {strongest && hottest ? (
        <div className="wind-cards">
          <button type="button" className="wind-card" onClick={() => jumpTo(strongest)} title={`查看 ${strongest.comp.title} 的站位与出装`}>
            <span className="wind-label">版本最强 · 实战强度第一</span>
            <div className="wind-main">
              <span className={`badge ${tierClass(compPower(strongest.comp).tier)}`}>{compPower(strongest.comp).tier}</span>
              <b>{strongest.comp.title}</b>
              <span className="wind-go" aria-hidden="true">看站位 →</span>
            </div>
            <span className="muted small">
              前四 {pct(strongest.comp.stats.grandmaster?.top4_rate_pct)} · 登顶 {pct(strongest.comp.stats.grandmaster?.win_rate_pct)} · 平均名次{' '}
              {strongest.comp.stats.grandmaster?.avg_place?.toFixed(2)}
            </span>
          </button>
          <button type="button" className="wind-card" onClick={() => jumpTo(hottest)} title={`查看 ${hottest.comp.title} 的站位与出装`}>
            <span className="wind-label">版本最热 · 登场率第一</span>
            <div className="wind-main">
              <span className={`badge ${tierClass(compPower(hottest.comp).tier)}`}>{compPower(hottest.comp).tier}</span>
              <b>{hottest.comp.title}</b>
              <span className="wind-go" aria-hidden="true">看站位 →</span>
            </div>
            <span className="muted small">
              登场率 {pct(hottest.comp.stats.grandmaster?.play_rate_pct, 2)} · 强度 {compPower(hottest.comp).score.toFixed(0)} 分（热门不等于最强）
            </span>
          </button>
        </div>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>
            全部阵容 <span className="count-pill">{rows.length} 套</span>
          </h2>
          <span className="muted small">
            评级取自 jcc.datatft.com v{META.lineupScope?.authoritativeVersion ?? '-'}（{META.lineupScope?.battleCount?.toLocaleString() ?? '-'} 局），热度按登场率单列
          </span>
        </div>
        <div className="gen-toolbar">
          <input
            type="search"
            className="gen-search"
            placeholder="搜阵容名、主 C、棋子或羁绊"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
            aria-label="搜索阵容"
          />
          <div className="gen-sorts" role="group" aria-label="排序">
            {COMP_SORTS.map((s) => (
              <button
                key={s.key}
                type="button"
                className={sort === s.key ? 'on' : ''}
                aria-pressed={sort === s.key}
                onClick={() => setSort(s.key)}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>
        <div className="gen-filters" role="group" aria-label="筛选">
          <div className="tier-filter" role="group" aria-label="按评级筛选">
            <button type="button" className={tier === '' ? 'on' : ''} aria-pressed={tier === ''} onClick={() => setTier('')}>
              全部
            </button>
            {TIER_ORDER.map((t) => (
              <button
                key={t}
                type="button"
                className={`tier-pick ${tier === t ? 'on' : ''}`}
                aria-pressed={tier === t}
                onClick={() => setTier(tier === t ? '' : t)}
              >
                {t}
              </button>
            ))}
          </div>
          <label className="gen-select">
            <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="按节奏筛选">
              <option value="">全部节奏</option>
              {tags.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={`gen-toggle ${onlySolid ? 'on' : ''}`}
            aria-pressed={onlySolid}
            onClick={() => setOnlySolid((v) => !v)}
            title="隐藏样本极少的阵容"
          >
            <i aria-hidden="true">{onlySolid ? '✓' : ''}</i>
            只显示样本充足
          </button>
          {hasFilter ? (
            <button type="button" className="link gen-reset" onClick={resetFilters}>
              清除筛选
            </button>
          ) : null}
        </div>

        {rows.length === 0 ? (
          <div className="empty-state">
            <b>没有匹配的阵容</b>
            <p>换个关键词，或者放宽筛选条件。</p>
            <button type="button" className="btn small primary" onClick={resetFilters}>
              清除筛选
            </button>
          </div>
        ) : (
          <div className="lib-groups">
            {groups.map((g) => {
              const open = !collapsed.has(g.tier)
              return (
                <section key={g.tier} className={`tier-group tier-group-${g.tier.toLowerCase()}`}>
                  <button
                    type="button"
                    className="tier-band"
                    aria-expanded={open}
                    aria-controls={`tier-rows-${g.tier}`}
                    onClick={() => toggleGroup(g.tier)}
                  >
                    <span className={`badge ${tierClass(g.tier)}`}>{g.tier}</span>
                    <b className="tier-band-name">{g.tier} 档</b>
                    <span className="tier-band-count">{g.rows.length} 套</span>
                    <span className="tier-band-line" aria-hidden="true" />
                    <span className="tier-band-toggle" aria-hidden="true">
                      {open ? '收起' : '展开'}
                    </span>
                  </button>
                  <div className="lib-list" id={`tier-rows-${g.tier}`} hidden={!open}>
                    {g.rows.map((r) => {
                      const st = r.comp.stats.grandmaster ?? r.comp.stats.challenger
                      const isOpen = expanded === r.comp.id
                      const rowTags = r.comp.tags.filter((t) => !isTierTag(t))
                      return (
                        <div key={r.comp.id} id={`lib-${r.comp.id}`} className={`lib-item ${isOpen ? 'open' : ''}`}>
                          <div className="lib-main">
                            <div className="lib-rank">
                              <span className="lib-score" title="实战强度分（0~100）">
                                {r.power.score.toFixed(0)}
                              </span>
                              <span className="lib-score-label">强度</span>
                            </div>
                            <div className="lib-info">
                              <div className="lib-title">
                                <b>{r.comp.title}</b>
                                {r.power.lowSample ? <span className="muted small">样本少</span> : null}
                                {rowTags.map((t) => (
                                  <span key={t} className="lib-tag">
                                    {t}
                                  </span>
                                ))}
                              </div>
                              <div className="comp-meta">
                                <span>前四 {pct(st?.top4_rate_pct)}</span>
                                <span>登顶 {pct(st?.win_rate_pct)}</span>
                                <span>登场 {pct(st?.play_rate_pct, 2)}</span>
                                <span>主 C {(r.carryUnit?.name ?? r.comp.carry) || '—'}</span>
                                {r.traits.length ? <span>{r.traits.join(' / ')}</span> : null}
                              </div>
                              <div className="lib-units">
                                {r.units.map((u) => (
                                  <span key={u.id} className={`lib-unit ${costClass(u.cost)}`} title={`${u.name} · ${u.cost}费 · ${u.role}`}>
                                    <UnitAvatar unit={u} size={30} />
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="lib-heat" title={`热度 ${r.power.heat.toFixed(0)} / 100`}>
                              <span className="muted small">热度 {r.power.heat.toFixed(0)}</span>
                              <span className="heat-bar">
                                <i style={{ width: `${r.power.heat}%` }} />
                              </span>
                            </div>
                            <button
                              type="button"
                              className={`btn small ${isOpen ? 'primary' : ''}`}
                              aria-expanded={isOpen}
                              aria-controls={`lib-detail-${r.comp.id}`}
                              onClick={() => toggleRow(r.comp.id)}
                            >
                              {isOpen ? '收起' : '站位'}
                            </button>
                          </div>
                          <div id={`lib-detail-${r.comp.id}`} hidden={!isOpen}>
                            {isOpen ? <CompDetail comp={r.comp as Comp} embedded onClose={() => setExpanded(null)} /> : null}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                </section>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
