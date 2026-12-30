import { useEffect, useState, type ReactNode } from 'react'
import { ITEM_BY_ID, TRAIT_BY_KEY, UNIT_BY_ID } from '../engine/dataset.ts'
import type { PhaseBoard, PhaseUnit } from '../engine/phases.ts'
import type { Item, Unit } from '../types.ts'
import { costClass } from '../lib/ui.ts'
import { ItemIcon } from './LineupView.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const ROLE_CLASS: Record<string, string> = { 主C: 'c', 副C: 's', 主坦: 't', 功能: 'f' }
const ROLE_TIP: Record<string, string> = { 主C: '主C：吃资源打输出', 副C: '副C：第二输出点', 主坦: '主坦：前排吃伤害', 功能: '功能：辅助 / 羁绊位' }

/** 棋盘上的单个棋子：头像叠在六边形格上，角色角标左上、合奏标右下、装备在下方 */
function UnitTile({
  pu,
  active,
  owned,
  picked,
  swapHint,
  edit,
  onSelect,
}: {
  pu: PhaseUnit
  active: boolean
  owned: boolean
  picked: boolean
  swapHint: boolean
  edit: boolean
  onSelect: (id: number) => void
}) {
  const unit: Unit | undefined = UNIT_BY_ID.get(pu.id)
  if (!unit) return null
  const items = pu.items.map((id) => ITEM_BY_ID.get(id)).filter((i): i is Item => i !== undefined)
  const cls = [
    'bt',
    costClass(unit.cost),
    `role-${ROLE_CLASS[pu.role] ?? 'f'}`,
    pu.hezou ? 'is-hezou' : '',
    owned ? 'is-owned' : '',
    active ? 'active' : '',
    picked ? 'picked' : '',
    swapHint ? 'swap-hint' : '',
  ]
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
  return (
    <button
      type="button"
      className={cls}
      title={
        edit
          ? `${unit.name} · 点一下${picked ? '取消选中' : '选中，再点空格移动或点另一个棋子交换'}`
          : `${unit.name} · ${unit.cost}费 · ${pu.role}${owned ? ' · 你已有' : ''}${pu.hezou ? ' · 本局合奏' : ''}（点击查看装备与技能）`
      }
      aria-label={`${unit.name}，${pu.role}${owned ? '，已拥有' : ''}`}
      aria-pressed={edit ? picked : active}
      onClick={() => onSelect(pu.id)}
    >
      <UnitAvatar unit={unit} size={56} className="bt-avatar" />
      <span className={`bt-role role-${ROLE_CLASS[pu.role] ?? 'f'}`}>{pu.role}</span>
      {pu.hezou ? <span className="bt-hezou">合奏</span> : null}
      {owned ? <span className="bt-owned" aria-hidden="true">✓</span> : null}
      {/* 装备小圆点挂在头像下缘，不挡脸；名字放到悬浮提示里 */}
      <span className="bt-items">
        {items.slice(0, 3).map((it, k) => (
          <ItemIcon key={`${it.id}-${k}`} item={it} size={14} />
        ))}
      </span>
    </button>
  )
}

/** 棋子详情（棋盘右侧 / 窄屏棋盘下方）：基础信息、羁绊、装备与效果、技能 */
function UnitPanel({ pu, row, owned, onClose }: { pu: PhaseUnit; row: number; owned: boolean; onClose: () => void }) {
  const [openItem, setOpenItem] = useState<number | null>(null)
  const unit = UNIT_BY_ID.get(pu.id)
  if (!unit) return null
  const items = pu.items.map((id) => ITEM_BY_ID.get(id)).filter((i): i is Item => i !== undefined)
  const traitNames = unit.traits.map((k) => TRAIT_BY_KEY.get(k)?.name ?? k)
  const activeItem: Item | undefined = openItem !== null ? ITEM_BY_ID.get(openItem) : undefined
  return (
    <div className={`unit-panel ${costClass(unit.cost)}`}>
      <div className="unit-panel-head">
        <UnitAvatar unit={unit} size={46} />
        <div className="unit-panel-title">
          <b>{unit.name}</b>
          <span className="muted small">
            {unit.cost}费 · {pu.role} · {row < 2 ? '前排' : '后排'}
            {owned ? ' · 你已有' : ''}
            {pu.hezou ? ' · 本局合奏' : ''}
          </span>
        </div>
        <button type="button" className="link" onClick={onClose} aria-label="关闭棋子详情">
          关闭 ×
        </button>
      </div>
      <div className="unit-row">
        <span className="unit-label">羁绊</span>
        <span className="unit-traits">
          {traitNames.length
            ? traitNames.map((n) => (
                <span key={n} className="unit-trait">
                  {n}
                </span>
              ))
            : '—'}
        </span>
      </div>
      <div className="unit-row">
        <span className="unit-label">装备</span>
        {items.length ? (
          <span className="unit-gears">
            {items.map((it, k) => {
              const on = openItem === it.id
              return (
                <button
                  key={`${it.id}-${k}`}
                  type="button"
                  className={`unit-gear ${on ? 'on' : ''}`}
                  aria-pressed={on}
                  onClick={() => setOpenItem(on ? null : it.id)}
                >
                  <ItemIcon item={it} size={18} />
                  {it.nick ?? it.name}
                </button>
              )
            })}
          </span>
        ) : (
          <span className="muted small">无推荐装备</span>
        )}
      </div>
      {activeItem ? (
        <div className="gear-effect" aria-live="polite">
          <b>{activeItem.name}</b>
          <p>{activeItem.effect}</p>
        </div>
      ) : null}
      {unit.skillName ? (
        <div className="unit-skill">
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
 * - 点棋子：右侧（窄屏下方）显示棋子详情
 * - 「调整站位」：点棋子再点空格移动、点另一个棋子交换，只在本页预览，可一键还原
 */
export function BoardGrid({
  board,
  owned,
  onSelectUnit,
}: {
  board: PhaseBoard
  owned?: Set<number>
  onSelectUnit?: (id: number | null) => void
}) {
  // 本地站位（初始与权威站位一致；调整只在本次查看生效，不改数据）
  const [units, setUnits] = useState<PhaseUnit[]>(board.units)
  const [edit, setEdit] = useState(false)
  const [edited, setEdited] = useState(false)
  const [activeId, setActiveId] = useState<number | null>(null)
  const [pickId, setPickId] = useState<number | null>(null)

  // 换了一套阵容（board 变化）就重置本地站位与选中态
  useEffect(() => {
    setUnits(board.units)
    setEdit(false)
    setEdited(false)
    setActiveId(null)
    setPickId(null)
  }, [board])

  const activeUnit = units.find((u) => u.id === activeId) ?? null
  const activeRow = activeUnit ? activeUnit.row : 0
  const ownedCount = owned ? units.filter((u) => owned.has(u.id)).length : 0

  const reset = () => {
    setUnits(board.units)
    setEdited(false)
    setPickId(null)
  }
  const toggleEdit = () => {
    setEdit((v) => !v)
    setPickId(null)
    setActiveId(null)
    onSelectUnit?.(null)
  }

  const selectUnit = (id: number) => {
    if (!edit) {
      const next = activeId === id ? null : id
      setActiveId(next)
      onSelectUnit?.(next)
      return
    }
    // 调整模式：先选一个棋子，再点另一个格子移动/交换
    if (pickId === null) {
      setPickId(id)
      return
    }
    if (pickId === id) {
      setPickId(null)
      return
    }
    const a = units.find((u) => u.id === pickId)
    const b = units.find((u) => u.id === id)
    if (!a || !b) return
    setUnits((cur) =>
      cur.map((u) => {
        if (u.id === a.id) return { ...u, row: b.row, col: b.col }
        if (u.id === b.id) return { ...u, row: a.row, col: a.col }
        return u
      }),
    )
    setPickId(null)
    setEdited(true)
  }

  const dropAt = (row: PhaseUnit['row'], col: number) => {
    if (!edit || pickId === null) return
    setUnits((cur) => cur.map((u) => (u.id === pickId ? { ...u, row, col } : u)))
    setPickId(null)
    setEdited(true)
  }

  // 第 1、3 排（索引 1、3）右移半格，形成蜂巢交错
  const rows = [
    { row: 0 as const, cls: 'front', offset: false },
    { row: 1 as const, cls: 'front', offset: true },
    { row: 2 as const, cls: 'back', offset: false },
    { row: 3 as const, cls: 'back', offset: true },
  ]
  const canDrop = edit && pickId !== null

  return (
    <div className="board-stage">
      <div className="board-head">
        <div className="board-head-title">
          <b>{board.title}</b>
          <span className="muted small">
            {board.level} 人口 · {units.length} 个棋子
            {owned ? ` · 你已有 ${ownedCount} 个` : ''}
          </span>
        </div>
        <div className="board-tools">
          {edited ? (
            <button type="button" className="btn small" onClick={reset} title="恢复为权威站位">
              还原
            </button>
          ) : null}
          <button
            type="button"
            className={`btn small ${edit ? 'primary' : ''}`}
            aria-pressed={edit}
            onClick={toggleEdit}
            title={edit ? '结束调整，保留当前站位预览' : '点棋子移动或交换位置'}
          >
            {edit ? '完成调整' : '调整站位'}
          </button>
        </div>
      </div>

      {edit ? (
        <p className="board-tip is-editing" role="status">
          {pickId !== null
            ? '已选中棋子：点空格移动过去，点另一个棋子交换位置。'
            : '点一个棋子选中它，再点空格移动，或点另一个棋子交换位置。'}
        </p>
      ) : edited ? (
        <p className="board-tip" role="status">
          已调整站位（仅本次预览，不影响数据和推荐）。<button type="button" className="link" onClick={reset}>恢复默认</button>
        </p>
      ) : null}

      <div className="board-layout">
        <div className="board-main">
          <div className="board-side-label front">↑ 前排两排（靠中线）</div>
          <div className="board-grid">
            {rows.map(({ row, cls, offset }) => {
              const cells: ReactNode[] = []
              for (let col = 0; col < 7; col++) {
                const pu = units.find((u) => u.row === row && u.col === col)
                cells.push(
                  <div key={`${row}-${col}`} className={`bc ${cls} ${canDrop && !pu ? 'is-open' : ''}`}>
                    <span className="bc-hex" />
                    {pu ? (
                      <UnitTile
                        pu={pu}
                        active={activeId === pu.id}
                        owned={owned?.has(pu.id) ?? false}
                        picked={pickId === pu.id}
                        swapHint={canDrop && pickId !== pu.id}
                        edit={edit}
                        onSelect={selectUnit}
                      />
                    ) : edit ? (
                      <button
                        type="button"
                        className={`bc-drop ${canDrop ? 'ready' : ''}`}
                        onClick={() => dropAt(row, col)}
                        aria-label={`第 ${row + 1} 排第 ${col + 1} 列，空位${pickId !== null ? '，点此移动' : ''}`}
                        title={pickId !== null ? '移动到这里' : '空位：先点一个棋子'}
                      />
                    ) : null}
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

        <aside className="board-aside" aria-live="polite">
          {activeUnit ? (
            <UnitPanel
              key={activeUnit.id}
              pu={activeUnit}
              row={activeRow}
              owned={owned?.has(activeUnit.id) ?? false}
              onClose={() => {
                setActiveId(null)
                onSelectUnit?.(null)
              }}
            />
          ) : (
            <div className="unit-hint">
              <b>点棋盘上的棋子</b>
              <p className="muted small">这里会显示它的羁绊、装备效果和技能；再点一次关闭。</p>
              <ul className="role-legend" aria-label="棋子定位图例">
                {(['主C', '副C', '主坦', '功能'] as const).map((r) => (
                  <li key={r} title={ROLE_TIP[r]}>
                    <i className={`role-dot role-${ROLE_CLASS[r]}`} />
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}
