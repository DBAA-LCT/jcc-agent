import { useState } from 'react'
import { HEZOU_TRAIT, TRAIT_BY_KEY } from '../engine/dataset.ts'
import type { Board } from '../types.ts'
import { traitTierClass } from '../lib/ui.ts'

function TraitIcon({ src, name }: { src: string; name: string }) {
  const [broken, setBroken] = useState(false)
  if (!src || broken) return <span className="trait-icon fallback">{name.slice(0, 1)}</span>
  return <img className="trait-icon" src={src} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
}

/** 板面羁绊：图标 + 档位格子，颜色跟随当前档位；专属羁绊单独标注，K/DA 按每人 2 星折算 */
export function TraitPanel({ board }: { board: Board }) {
  return (
    <div className="traits">
      {board.traits.map((t) => {
        const tr = TRAIT_BY_KEY.get(t.key)
        if (!tr) return null
        const hezou = t.key === HEZOU_TRAIT
        const reached = t.tier > 0 ? tr.levels[t.tier - 1] : undefined
        const color = reached ? tr.colors[String(reached.count)] ?? 1 : 0
        // 按星级和计档的羁绊（K/DA）：场上 c 人按 2c 星算
        const amount = t.star ? t.count * 2 : t.count
        // 档位太多（K/DA 有 7 档）放不下：只留已达到的几档和下一档
        const next = tr.levels.findIndex((l) => amount < l.count)
        const shown = tr.levels.length <= 5 || next < 0 ? tr.levels : tr.levels.slice(Math.max(0, Math.min(next - 1, tr.levels.length - 2)), next + 1)
        return (
          <div key={t.key} className={`trait ${traitTierClass(color)} ${hezou ? 'hezou' : ''} ${t.tier === 0 ? 'inactive' : ''}`} title={tr.intro}>
            <TraitIcon src={tr.image} name={tr.name} />
            <span className="trait-body">
              <span className="trait-name">
                {tr.name}
                {tr.unique ? <i className="uniq">专属</i> : null}
                {t.star ? <i className="uniq">按星级</i> : null}
              </span>
              {tr.unique ? null : (
                <span className="pips">
                  {shown.map((l) => (
                    <i key={l.count} className={amount >= l.count ? 'on' : ''} title={`${l.count}${t.star ? '★' : ''}：${l.desc}`}>
                      {l.count}
                      {t.star ? '★' : ''}
                    </i>
                  ))}
                </span>
              )}
            </span>
          </div>
        )
      })}
    </div>
  )
}
