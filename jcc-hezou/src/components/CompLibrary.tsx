import { useMemo, useState } from 'react'
import { allTags, compRows, COMP_SORTS, type CompSort } from '../engine/generic.ts'
import { META } from '../engine/dataset.ts'
import { compPower } from '../engine/power.ts'
import { costClass, pct, tierClass } from '../lib/ui.ts'
import type { Comp } from '../types.ts'
import { CompDetail } from './CompDetail.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const TIERS = ['', 'S', 'A', 'B', 'C', 'D']

/** 阵容库：按实战强度看版本答案，也可切热度/前四/登顶排序 */
export function CompLibrary() {
  const [sort, setSort] = useState<CompSort>('power')
  const [query, setQuery] = useState('')
  const [tier, setTier] = useState('')
  const [tag, setTag] = useState('')
  const [onlySolid, setOnlySolid] = useState(false)
  const [expanded, setExpanded] = useState<number | null>(null)

  const rows = useMemo(
    () => compRows({ sort, query, tier, tag, onlySolid }),
    [sort, query, tier, tag, onlySolid],
  )
  const strongest = useMemo(() => compRows({ sort: 'power' })[0], [])
  const hottest = useMemo(() => compRows({ sort: 'heat' })[0], [])

  return (
    <div className="gen-page">
      {strongest && hottest ? (
        <div className="wind-cards">
          <div className="wind-card">
            <span className="wind-label">版本最强 · 实战强度第一</span>
            <div className="wind-main">
              <span className={`badge ${tierClass(compPower(strongest.comp).tier)}`}>{compPower(strongest.comp).tier}</span>
              <b>{strongest.comp.title}</b>
            </div>
            <span className="muted small">
              前四 {pct(strongest.comp.stats.grandmaster?.top4_rate_pct)} · 登顶 {pct(strongest.comp.stats.grandmaster?.win_rate_pct)} · 平均名次 {strongest.comp.stats.grandmaster?.avg_place?.toFixed(2)}
            </span>
          </div>
          <div className="wind-card">
            <span className="wind-label">版本最热 · 登场率第一</span>
            <div className="wind-main">
              <span className={`badge ${tierClass(compPower(hottest.comp).tier)}`}>{compPower(hottest.comp).tier}</span>
              <b>{hottest.comp.title}</b>
            </div>
            <span className="muted small">
              登场率 {pct(hottest.comp.stats.grandmaster?.play_rate_pct, 2)} · 强度 {compPower(hottest.comp).score.toFixed(0)} 分（热门不等于最强）
            </span>
          </div>
        </div>
      ) : null}

      <section className="panel">
        <div className="panel-head">
          <h2>全部阵容 · {rows.length} 套</h2>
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
            aria-label="搜索阵容"
          />
          <div className="gen-sorts" role="group" aria-label="排序">
            {COMP_SORTS.map((s) => (
              <button key={s.key} type="button" className={sort === s.key ? 'on' : ''} onClick={() => setSort(s.key)}>
                {s.label}
              </button>
            ))}
          </div>
          <div className="gen-filters">
            <select value={tier} onChange={(e) => setTier(e.target.value)} aria-label="按评级筛选">
              {TIERS.map((t) => (
                <option key={t} value={t}>{t ? `${t} 级` : '全部评级'}</option>
              ))}
            </select>
            <select value={tag} onChange={(e) => setTag(e.target.value)} aria-label="按标签筛选">
              <option value="">全部节奏</option>
              {allTags().map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
            <label className="gen-check">
              <input type="checkbox" checked={onlySolid} onChange={(e) => setOnlySolid(e.target.checked)} />
              只显示样本充足
            </label>
          </div>
        </div>

        <div className="lib-list">
          {rows.map((r) => {
            const st = r.comp.stats.grandmaster ?? r.comp.stats.challenger
            const isOpen = expanded === r.comp.id
            return (
              <div key={r.comp.id} className={`lib-item ${isOpen ? 'open' : ''}`}>
                <div className="lib-main">
                  <div className="lib-rank">
                    <span className={`badge ${tierClass(r.power.tier)}`}>{r.power.tier}</span>
                    <span className="lib-score" title="实战强度分（0~100）">{r.power.score.toFixed(0)}</span>
                  </div>
                  <div className="lib-info">
                    <div className="lib-title">
                      <b>{r.comp.title}</b>
                      {r.power.lowSample ? <span className="muted small">样本少</span> : null}
                      {r.comp.tags.map((t) => (
                        <span key={t} className="lib-tag">{t}</span>
                      ))}
                    </div>
                    <div className="comp-meta">
                      <span>前四 {pct(st?.top4_rate_pct)}</span>
                      <span>登顶 {pct(st?.win_rate_pct)}</span>
                      <span>登场 {pct(st?.play_rate_pct, 2)}</span>
                      <span>名次 {st?.avg_place?.toFixed(2) ?? '—'}</span>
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
                    <span className="heat-bar"><i style={{ width: `${r.power.heat}%` }} /></span>
                  </div>
                  <button type="button" className="btn small" onClick={() => setExpanded(isOpen ? null : r.comp.id)}>
                    {isOpen ? '收起' : '详情'}
                  </button>
                </div>
                {isOpen ? <CompDetail comp={r.comp as Comp} onClose={() => setExpanded(null)} /> : null}
              </div>
            )
          })}
          {rows.length === 0 ? <p className="muted center">没有匹配的阵容，换个关键词试试。</p> : null}
        </div>
      </section>
    </div>
  )
}
