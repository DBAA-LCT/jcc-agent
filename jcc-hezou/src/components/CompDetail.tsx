import { useState } from 'react'
import { ITEM_BY_ID, UNIT_BY_ID } from '../engine/dataset.ts'
import { compPhaseBoard } from '../engine/generic.ts'
import { compPower } from '../engine/power.ts'
import { pct, tierClass } from '../lib/ui.ts'
import type { Comp } from '../types.ts'
import { CopyCodeButton } from './AlternativeComps.tsx'
import { BoardGrid } from './BoardGrid.tsx'
import { ItemIcon } from './LineupView.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

/** 通用阵容详情：站位图 + 出装 + 运营节奏，合奏与通用模式共用 */
export function CompDetail({ comp, onClose }: { comp: Comp; onClose?: () => void }) {
  const [tab, setTab] = useState<'board' | 'guide'>('board')
  const power = compPower(comp)
  const stat = comp.stats.grandmaster ?? comp.stats.challenger
  const s = comp.strategy
  const steps = [
    { when: '开局', title: '进场判断', text: s.open },
    { when: '前期', title: '过渡', text: s.earlyDesc },
    { when: '中期', title: '成型', text: s.midDesc },
    { when: '后期', title: '大成', text: s.finalDesc },
  ].filter((x) => x.text)
  const board = compPhaseBoard(comp)
  const mainBuild = comp.itemBuilds[0]
  const mainUnit = mainBuild ? UNIT_BY_ID.get(mainBuild.heroId) : null

  return (
    <div className="comp-detail">
      <div className="comp-detail-head">
        <div className="comp-detail-title">
          <span className={`badge ${tierClass(power.tier)}`}>{power.tier}</span>
          <b>{comp.title}</b>
          <span className="muted small">强度 {power.score.toFixed(0)} · 热度 {power.heat.toFixed(0)}</span>
          {power.lowSample ? <span className="muted small">样本少</span> : null}
        </div>
        <div className="panel-actions">
          <CopyCodeButton compId={comp.id} code={comp.codes.jcc} />
          {comp.links.dataj_page ? (
            <a className="btn small" href={comp.links.dataj_page} target="_blank" rel="noreferrer">
              dataj 权威原文
            </a>
          ) : comp.links.datatft_page ? (
            <a className="btn small" href={comp.links.datatft_page} target="_blank" rel="noreferrer">
              DataTFT 原文
            </a>
          ) : null}
          {onClose ? (
            <button type="button" className="btn small" onClick={onClose}>
              收起
            </button>
          ) : null}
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

      <div className="detail-tabs" role="tablist" aria-label="阵容详情">
        <button type="button" role="tab" aria-selected={tab === 'board'} className={tab === 'board' ? 'on' : ''} onClick={() => setTab('board')}>
          站位与装备
        </button>
        <button type="button" role="tab" aria-selected={tab === 'guide'} className={tab === 'guide' ? 'on' : ''} onClick={() => setTab('guide')}>
          运营节奏
        </button>
      </div>

      {tab === 'board' ? (
        <>
          <BoardGrid board={board} />
          {mainUnit && mainBuild ? (
            <div className="build-box">
              <div className="build-head">
                <UnitAvatar unit={mainUnit} size={32} />
                <b>{mainUnit.name} · 出装备选</b>
              </div>
              <div className="build-list">
                {mainBuild.builds.map((build, i) => (
                  <div key={i} className="build-row">
                    <span className="muted small">方案 {i + 1}</span>
                    <span className="build-items">
                      {build.map((id) => {
                        const it = ITEM_BY_ID.get(id)
                        return it ? (
                          <span key={id} className="gear-item" title={it.effect}>
                            <ItemIcon item={it} size={20} />
                            {it.nick ?? it.name}
                          </span>
                        ) : null
                      })}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : (
        <div className="guide-box">
          {steps.map((st) => (
            <div key={st.when} className="guide-step">
              <b>{st.when} · {st.title}</b>
              <p>{st.text}</p>
            </div>
          ))}
          {comp.tips.length ? (
            <div className="guide-step">
              <b>实战提示</b>
              <ul>
                {comp.tips.map((t, i) => (
                  <li key={i}>{t.desc}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {steps.length === 0 && comp.tips.length === 0 ? <p className="muted">这套阵容暂无文字攻略，可参考上方站位与装备。</p> : null}
        </div>
      )}
    </div>
  )
}
