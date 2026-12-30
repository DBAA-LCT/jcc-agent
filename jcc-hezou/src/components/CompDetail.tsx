import { useMemo, useState } from 'react'
import { ITEM_BY_ID, UNIT_BY_ID, UNITS } from '../engine/dataset.ts'
import { compPhaseBoard } from '../engine/generic.ts'
import { compPower } from '../engine/power.ts'
import { pct, tierClass } from '../lib/ui.ts'
import type { Comp, Item } from '../types.ts'
import { CopyCodeButton } from './AlternativeComps.tsx'
import { BoardGrid } from './BoardGrid.tsx'
import { ItemIcon } from './LineupView.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const UNIT_BY_KEY = new Map(UNITS.map((u) => [u.key, u]))
export type CompBuildSet = { heroId: number; builds: number[][] }

/**
 * 通用阵容详情：站位图（含棋子详情 + 可调整）+ 推荐出装 + 运营节奏。
 * embedded=true 时列表里已有标题与指标，这里不再重复，只保留切换栏与操作按钮。
 * owned 传入时在站位图上标出「你已有」。
 */
export function CompDetail({
  comp,
  onClose,
  owned,
  embedded = false,
}: {
  comp: Comp
  onClose?: () => void
  owned?: Set<number>
  embedded?: boolean
}) {
  const [tab, setTab] = useState<'board' | 'guide'>('board')
  const power = useMemo(() => compPower(comp), [comp])
  const stat = comp.stats.grandmaster ?? comp.stats.challenger
  const s = comp.strategy
  const steps = [
    { when: '开局', title: '进场判断', text: s.open },
    { when: '前期', title: '过渡', text: s.earlyDesc },
    { when: '中期', title: '成型', text: s.midDesc },
    { when: '后期', title: '大成', text: s.finalDesc },
  ].filter((x) => x.text)
  const board = useMemo(() => compPhaseBoard(comp), [comp])
  const buildSets = useMemo<CompBuildSet[]>(
    () => comp.itemBuilds.filter((b) => b.builds?.length).map((b) => ({ heroId: b.heroId, builds: b.builds })),
    [comp],
  )
  // 点棋盘上的棋子时，若它有推荐出装就自动把出装卡切到它
  const [heroId, setHeroId] = useState<number | null>(buildSets[0]?.heroId ?? null)
  const carryId = UNIT_BY_KEY.get(comp.carry ?? '')?.id
  const pageLink = comp.links.datatft_page ?? comp.links.dataj_page

  return (
    <div className={`comp-detail ${embedded ? 'is-embedded' : ''}`}>
      {!embedded ? (
        <>
          <div className="comp-detail-head">
            <div className="comp-detail-title">
              <span className={`badge ${tierClass(power.tier)}`}>{power.tier}</span>
              <b>{comp.title}</b>
              <span className="muted small">
                强度 {power.score.toFixed(0)} · 热度 {power.heat.toFixed(0)}
              </span>
              {power.lowSample ? <span className="muted small">样本少</span> : null}
            </div>
          </div>
          {stat ? (
            <div className="comp-meta">
              <span>前四率 {pct(stat.top4_rate_pct)}</span>
              <span>登顶率 {pct(stat.win_rate_pct)}</span>
              <span>登场率 {pct(stat.play_rate_pct, 2)}</span>
              <span>平均名次 {stat.avg_place?.toFixed(2) ?? '—'}</span>
              <span>样本 {comp.sampleCount?.toLocaleString() ?? '—'} 局</span>
            </div>
          ) : null}
        </>
      ) : null}

      <div className="detail-bar">
        <div className="detail-tabs" role="tablist" aria-label="阵容详情">
          <button
            type="button"
            role="tab"
            id={`dt-tab-board-${comp.id}`}
            aria-selected={tab === 'board'}
            aria-controls={`dt-pane-board-${comp.id}`}
            className={tab === 'board' ? 'on' : ''}
            onClick={() => setTab('board')}
          >
            站位与装备
          </button>
          <button
            type="button"
            role="tab"
            id={`dt-tab-guide-${comp.id}`}
            aria-selected={tab === 'guide'}
            aria-controls={`dt-pane-guide-${comp.id}`}
            className={tab === 'guide' ? 'on' : ''}
            onClick={() => setTab('guide')}
          >
            运营节奏
            {steps.length ? <em className="tab-count">{steps.length}</em> : null}
          </button>
        </div>
        <div className="detail-actions">
          <CopyCodeButton compId={comp.id} code={comp.codes.jcc} />
          {pageLink ? (
            <a className="btn small" href={pageLink} target="_blank" rel="noreferrer">
              {comp.links.datatft_page ? 'jcc 原文' : 'dataj 原文'}
            </a>
          ) : null}
          {onClose ? (
            <button type="button" className="btn small" onClick={onClose}>
              收起
            </button>
          ) : null}
        </div>
      </div>

      {/* 两个面板都保留在 DOM 里（hidden 切换），切页签不丢站位调整与选中状态 */}
      <div
        className="detail-pane"
        id={`dt-pane-board-${comp.id}`}
        role="tabpanel"
        aria-labelledby={`dt-tab-board-${comp.id}`}
        hidden={tab !== 'board'}
      >
        <BoardGrid
          board={board}
          owned={owned}
          onSelectUnit={(id) => {
            if (id !== null && buildSets.some((b) => b.heroId === id)) setHeroId(id)
          }}
        />
        <BuildBox sets={buildSets} heroId={heroId} onHero={setHeroId} carryId={carryId} />
      </div>
      <div
        className="detail-pane"
        id={`dt-pane-guide-${comp.id}`}
        role="tabpanel"
        aria-labelledby={`dt-tab-guide-${comp.id}`}
        hidden={tab !== 'guide'}
      >
        <div className="guide-box">
          {steps.map((st, i) => (
            <section key={st.when} className={`guide-step${i === 0 ? ' is-first' : ''}`}>
              <div className="guide-step-head">
                <span className="phase-tag">{st.when}</span>
                <b>{st.title}</b>
              </div>
              <p>{st.text}</p>
            </section>
          ))}
          {comp.tips.length ? (
            <div className="guide-tips">
              <b>实战提示</b>
              <ul>
                {comp.tips.map((t, i) => (
                  <li key={i}>{t.desc}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {steps.length === 0 && comp.tips.length === 0 ? (
            <p className="muted">这套阵容暂无文字攻略，可参考站位与装备。</p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/** 推荐出装：按出装人切换，点装备看效果 */
function BuildBox({
  sets,
  heroId,
  onHero,
  carryId,
}: {
  sets: CompBuildSet[]
  heroId: number | null
  onHero: (id: number) => void
  carryId?: number
}) {
  const [openItem, setOpenItem] = useState<number | null>(null)
  const active = sets.find((s) => s.heroId === heroId) ?? sets[0]
  const unit = active ? UNIT_BY_ID.get(active.heroId) : null
  if (!active || !unit) return null
  const activeItem: Item | undefined = openItem !== null ? ITEM_BY_ID.get(openItem) : undefined

  return (
    <div className="build-box" aria-label="推荐出装">
      <div className="build-head">
        <b>推荐出装</b>
        <div className="build-heroes" role="tablist" aria-label="切换出装棋子">
          {sets.map((s) => {
            const u = UNIT_BY_ID.get(s.heroId)
            if (!u) return null
            const on = s.heroId === active.heroId
            return (
              <button
                key={s.heroId}
                type="button"
                role="tab"
                aria-selected={on}
                className={`build-hero ${on ? 'on' : ''}`}
                onClick={() => {
                  onHero(s.heroId)
                  setOpenItem(null)
                }}
              >
                <UnitAvatar unit={u} size={22} />
                <span>{u.name}</span>
                {s.heroId === carryId ? <em className="build-hero-carry">主C</em> : null}
              </button>
            )
          })}
        </div>
      </div>
      <div className="build-list">
        {active.builds.map((build, i) => (
          <div key={i} className="build-row">
            <span className="build-no">
              {i === 0 ? '首选' : `备选 ${i}`}
            </span>
            <span className="build-items">
              {build.map((id, k) => {
                const it = ITEM_BY_ID.get(id)
                if (!it) return null
                const on = openItem === it.id
                return (
                  <button
                    key={`${id}-${k}`}
                    type="button"
                    className={`build-gear ${on ? 'on' : ''}`}
                    aria-pressed={on}
                    onClick={() => setOpenItem(on ? null : it.id)}
                  >
                    <ItemIcon item={it} size={20} />
                    <span>{it.nick ?? it.name}</span>
                  </button>
                )
              })}
            </span>
          </div>
        ))}
      </div>
      <div className="gear-effect" aria-live="polite">
        {activeItem ? (
          <>
            <b>{activeItem.name}</b>
            <p>{activeItem.effect}</p>
          </>
        ) : (
          <span className="muted small">点任意装备，查看它的效果说明。</span>
        )}
      </div>
    </div>
  )
}
