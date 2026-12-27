import { useState, type ReactNode } from 'react'
import { ITEM_BY_ID, TRAIT_BY_KEY, UNIT_BY_ID } from '../engine/dataset.ts'
import type { PhaseBoard, PhaseUnit } from '../engine/phases.ts'
import type { Item, Unit } from '../types.ts'
import { costClass } from '../lib/ui.ts'
import { ItemIcon } from './LineupView.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const ROLE_CLASS: Record<string, string> = { 主C: 'c', 副C: 's', 主坦: 't', 功能: 'f' }

/** 棋盘上的单个棋子：头像叠在六边形格上，角色角标左上、合奏标右下、装备在下方 */
function UnitTile({ pu, active, onSelect }: { pu: PhaseUnit; active: boolean; onSelect: (id: number) => void }) {
  const unit: Unit | undefined = UNIT_BY_ID.get(pu.id)
  if (!unit) return null
  const items = pu.items.map((id) => ITEM_BY_ID.get(id)).filter((i): i is Item => i !== undefined)
  return (
    <button
      type="button"
      className={`bt ${costClass(unit.cost)} role-${ROLE_CLASS[pu.role] ?? 'f'} ${pu.hezou ? 'is-hezou' : ''} ${active ? 'active' : ''}`}
      title={`${unit.name} · ${unit.cost}费 · ${pu.role}${pu.hezou ? ' · 本局合奏' : ''}（点击查看装备与技能）`}
      aria-label={`${unit.name}，${pu.role}，点击查看装备与技能`}
      aria-pressed={active}
      onClick={() => onSelect(pu.id)}
    >
      <UnitAvatar unit={unit} size={56} className="bt-avatar" />
      <span className={`bt-role role-${ROLE_CLASS[pu.role] ?? 'f'}`}>{pu.role}</span>
      {pu.hezou ? <span className="bt-hezou">合奏</span> : null}
      {/* 装备小圆点挂在头像下缘，不挡脸；名字放到悬浮提示里 */}
      <span className="bt-items">
        {items.slice(0, 3).map((it) => (
          <ItemIcon key={it.id} item={it} size={14} />
        ))}
      </span>
    </button>
  )
}

/** 点击棋盘棋子后的详情：装备全称、羁绊、技能，手机上不用悬停也能看清 */
function UnitDetail({ pu, onClose }: { pu: PhaseUnit; onClose: () => void }) {
  const unit = UNIT_BY_ID.get(pu.id)
  if (!unit) return null
  const items = pu.items.map((id) => ITEM_BY_ID.get(id)).filter((i): i is Item => i !== undefined)
  const traitNames = unit.traits.map((k) => TRAIT_BY_KEY.get(k)?.name ?? k)
  return (
    <div className={`bt-detail ${costClass(unit.cost)}`}>
      <div className="bt-detail-head">
        <UnitAvatar unit={unit} size={44} />
        <div className="bt-detail-title">
          <b>{unit.name}</b>
          <span className="muted small">
            {unit.cost}费 · {pu.role} · {pu.row < 2 ? '前排' : '后排'}
            {pu.hezou ? ' · 本局合奏' : ''}
          </span>
        </div>
        <button type="button" className="link" onClick={onClose} aria-label="关闭棋子详情">
          关闭 ×
        </button>
      </div>
      <div className="bt-detail-row">
        <span className="muted small">羁绊</span>
        <span>{traitNames.join(' / ') || '—'}</span>
      </div>
      {items.length ? (
        <div className="bt-detail-row">
          <span className="muted small">装备</span>
          <span className="bt-detail-items">
            {items.map((it) => (
              <span key={it.id} className="bt-detail-item" title={it.effect}>
                <ItemIcon item={it} size={18} />
                {it.nick ?? it.name}
              </span>
            ))}
          </span>
        </div>
      ) : null}
      {unit.skillName ? (
        <div className="bt-detail-skill">
          <b>{unit.skillName}</b>
          <p>{unit.skillDesc}</p>
        </div>
      ) : null}
    </div>
  )
}

/**
 * 阵容编辑器式站位图：仿游戏原生棋盘——己方半场完整 4 排 × 7 列尖顶六边形交错格（蜂巢）。
 * 上两排是前排（靠中线）、下两排是后排（靠底角），隔行错开半格，和游戏里完全一致。
 */
export function BoardGrid({ board }: { board: PhaseBoard }) {
  const [activeId, setActiveId] = useState<number | null>(null)
  const activeUnit = board.units.find((u) => u.id === activeId) ?? null
  const onSelect = (id: number) => setActiveId((cur) => (cur === id ? null : id))
  // 第 1、3 排（索引 1、3）右移半格，形成蜂巢交错
  const rows = [
    { row: 0 as const, cls: 'front', offset: false },
    { row: 1 as const, cls: 'front', offset: true },
    { row: 2 as const, cls: 'back', offset: false },
    { row: 3 as const, cls: 'back', offset: true },
  ]
  return (
    <div className="board-stage">
      <div className="board-head">
        <b>{board.title}</b>
        <span className="muted small">
          {board.level} 人口 · {board.units.length} 个棋子 · 点棋子看装备/技能
        </span>
      </div>
      <div className="board-side-label front">↑ 前排两排（靠中线）</div>
      <div className="board-grid">
        {rows.map(({ row, cls, offset }) => {
          const cells: ReactNode[] = []
          for (let col = 0; col < 7; col++) {
            const pu = board.units.find((u) => u.row === row && u.col === col)
            cells.push(
              <div key={`${row}-${col}`} className={`bc ${cls}`}>
                <span className="bc-hex" />
                {pu ? <UnitTile pu={pu} active={activeId === pu.id} onSelect={onSelect} /> : null}
              </div>,
            )
          }
          return (
            <div key={row} className={`board-row ${offset ? 'offset' : ''}`}>
              {cells}
            </div>
          )
        })}
      </div>
      <div className="board-side-label back">↓ 后排两排（靠底角）</div>
      <p className="board-desc">{board.desc}</p>
      {activeUnit ? <UnitDetail pu={activeUnit} onClose={() => setActiveId(null)} /> : null}
    </div>
  )
}
