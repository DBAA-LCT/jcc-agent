import type { ReactNode } from 'react'
import { ITEM_BY_ID, UNIT_BY_ID } from '../engine/dataset.ts'
import type { PhaseBoard, PhaseUnit } from '../engine/phases.ts'
import type { Item, Unit } from '../types.ts'
import { costClass } from '../lib/ui.ts'
import { ItemIcon } from './LineupView.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const ROLE_CLASS: Record<string, string> = { 主C: 'c', 副C: 's', 主坦: 't', 功能: 'f' }

/** 棋盘上的单个棋子：头像叠在六边形格上，角色角标左上、合奏标右下、装备在下方 */
function UnitTile({ pu }: { pu: PhaseUnit }) {
  const unit: Unit | undefined = UNIT_BY_ID.get(pu.id)
  if (!unit) return null
  const items = pu.items.map((id) => ITEM_BY_ID.get(id)).filter((i): i is Item => i !== undefined)
  return (
    <div
      className={`bt ${costClass(unit.cost)} role-${ROLE_CLASS[pu.role] ?? 'f'} ${pu.hezou ? 'is-hezou' : ''}`}
      title={`${unit.name} · ${unit.cost}费 · ${pu.role}${pu.hezou ? ' · 本局合奏' : ''}`}
    >
      <span className={`bt-role role-${ROLE_CLASS[pu.role] ?? 'f'}`}>{pu.role}</span>
      {pu.hezou ? <span className="bt-hezou">合奏</span> : null}
      <UnitAvatar unit={unit} size={46} className="bt-avatar" />
      <span className="bt-name">{unit.name}</span>
      <span className="bt-items">
        {items.slice(0, 3).map((it) => (
          <ItemIcon key={it.id} item={it} size={14} />
        ))}
      </span>
    </div>
  )
}

/**
 * 阵容编辑器式站位图：仿游戏原生棋盘——己方半场完整 4 排 × 7 列尖顶六边形交错格（蜂巢）。
 * 上两排是前排（靠中线）、下两排是后排（靠底角），隔行错开半格，和游戏里完全一致。
 */
export function BoardGrid({ board }: { board: PhaseBoard }) {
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
          {board.level} 人口 · {board.units.length} 个棋子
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
                {pu ? <UnitTile pu={pu} /> : null}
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
    </div>
  )
}
