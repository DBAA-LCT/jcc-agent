import { useState } from 'react'
import { ANCHOR_COMP, COMPS, ITEM_BY_ID, META, UNIT_BY_ID } from '../engine/dataset.ts'
import { W } from '../engine/weights.ts'
import type { Alternative, Comp } from '../types.ts'
import { costClass, pct, tierClass } from '../lib/ui.ts'
import { UnitAvatar } from './UnitAvatar.tsx'

/** 剪贴板不可用时的回退：临时 textarea + execCommand */
function fallbackCopy(text: string): boolean {
  const ta = document.createElement('textarea')
  ta.value = text
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    ta.remove()
  }
}

/** 复制阵容码：记住刚复制的是哪一套，以及是否真的成功 */
function useCopy(): [{ key: number; ok: boolean } | null, (key: number, text: string) => void] {
  const [copied, setCopied] = useState<{ key: number; ok: boolean } | null>(null)
  const copy = (key: number, text: string) => {
    const done = (ok: boolean) => {
      setCopied({ key, ok })
      window.setTimeout(() => setCopied(null), 1800)
    }
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => done(true), () => done(fallbackCopy(text)))
    else done(fallbackCopy(text))
  }
  return [copied, copy]
}

const VER = META.lineupScope?.authoritativeVersion ?? ''
const BATTLES = META.lineupScope?.battleCount?.toLocaleString() ?? '-'

/** 「复制阵容码」按钮：自己记住刚复制的是哪一套 */
export function CopyCodeButton({ compId, code }: { compId: number; code: string | null | undefined }) {
  const [copied, copy] = useCopy()
  if (!code) return null
  const state = copied?.key === compId ? copied : null
  return (
    <button type="button" className={`btn small ${state && !state.ok ? 'btn-warn' : ''}`} onClick={() => copy(compId, code)}>
      {state ? (state.ok ? '已复制 ✓' : '复制失败') : '复制阵容码'}
    </button>
  )
}

function CompMeta({ comp }: { comp: Comp }) {
  const stat = comp.stats.grandmaster ?? comp.stats.challenger
  if (!stat) return null
  return (
    <div className="comp-meta">
      <span>平均名次 {stat.avg_place.toFixed(2)}</span>
      <span>前四率 {pct(stat.top4_rate_pct)}</span>
      <span>登顶率 {pct(stat.win_rate_pct)}</span>
      <span>登场率 {pct(stat.play_rate_pct, 2)}</span>
    </div>
  )
}

/** 攻略原型：DataTFT 的「合奏十七 娑娜」，其余格子随本局合奏组灵活拼 */
export function AnchorCard({ id }: { id?: string }) {
  const code = ANCHOR_COMP.codes.jcc
  return (
    <section id={id} className="panel anchor">
      <div className="panel-head">
        <h2>
          <span className={`badge ${tierClass(ANCHOR_COMP.tier)}`}>{ANCHOR_COMP.tier}</span>
          攻略原型 · {ANCHOR_COMP.title}
        </h2>
        <div className="panel-actions">
          {code ? <CopyCodeButton compId={ANCHOR_COMP.id} code={code} /> : null}
          {ANCHOR_COMP.links.datatft_page ? (
            <a className="btn small" href={ANCHOR_COMP.links.datatft_page} target="_blank" rel="noreferrer">
              DataTFT 原文
            </a>
          ) : null}
        </div>
      </div>
      <CompMeta comp={ANCHOR_COMP} />
      <div className="anchor-units">
        {ANCHOR_COMP.champions.map((ch) => {
          const u = UNIT_BY_ID.get(ch.id)
          if (!u) return null
          const items = ch.items.map((id) => ITEM_BY_ID.get(id)?.name).filter(Boolean).join(' / ')
          return (
            <span key={ch.id} className={`chip ${costClass(u.cost)}`} title={items ? `推荐装备：${items}` : u.role}>
              <UnitAvatar unit={u} size={30} />
              {u.name}
            </span>
          )
        })}
      </div>
    </section>
  )
}

export function AlternativeComps({ alts, id }: { alts: Alternative[]; id?: string }) {
  if (alts.length === 0) return null
  return (
    <section id={id} className="panel">
      <div className="panel-head">
        <h2>备选阵容 · 强势优先</h2>
        <span className="muted small">
          评级取自 jcc.datatft.com v{VER}（{BATTLES} 局）· 紫色角标 = 本局合奏子
        </span>
      </div>
      <div className="alts">
        {alts.map((a) => {
          const comp = COMPS.find((c) => c.id === a.compId)
          if (!comp) return null
          const shared = new Set(a.overlap)
          const pageUrl = comp.links.datatft_page ?? comp.links.dataj_page
          return (
            <div key={a.compId} className="alt">
              <div className="alt-main">
                <span className={`badge ${tierClass(a.tier)}`} title={`jcc 评级 v${VER} ${comp.tier} · 同档强度分 ${a.power.toFixed(0)}`}>
                  {a.tier}
                </span>
                <div className="alt-title">
                  {pageUrl ? (
                    <a href={pageUrl} target="_blank" rel="noreferrer">
                      {comp.title}
                    </a>
                  ) : (
                    comp.title
                  )}
                  <CompMeta comp={comp} />
                </div>
                {a.lowSample ? <span className="muted small">样本少</span> : null}
                {W.heroAugment.test(comp.title) ? <span className="muted small">需对应专属强化</span> : null}
                <div className="alt-actions">
                  <span className="fit">{a.overlap.length ? `共用 ${a.overlap.length} 个合奏子` : '没有共用棋子'}</span>
                  <CopyCodeButton compId={comp.id} code={comp.codes.jcc} />
                </div>
              </div>
              <div className="alt-units">
                {comp.champions.map((ch) => {
                  const u = UNIT_BY_ID.get(ch.id)
                  if (!u) return null
                  const hit = shared.has(ch.id)
                  return (
                    <span key={ch.id} className={`alt-unit ${hit ? 'is-hit' : ''}`} title={`${u.name} · ${u.cost}费 · ${u.role}${hit ? '（本局合奏子）' : ''}`}>
                      <UnitAvatar unit={u} size={32} />
                      {hit ? <i className="alt-hit">合奏</i> : null}
                    </span>
                  )
                })}
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
