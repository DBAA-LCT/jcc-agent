import { useEffect, useMemo, useState } from 'react'
import type { Ref } from 'react'
import { HEZOU_CANDIDATES, UNITS, UNIT_BY_ID } from '../engine/dataset.ts'
import { findGroups } from '../engine/recommend.ts'
import { costClass, unitSearchText } from '../lib/ui.ts'
import { UnitAvatar } from './UnitAvatar.tsx'

export type PickerMode = 'group' | 'custom'

interface Props {
  mode: PickerMode
  onModeChange: (mode: PickerMode) => void
  /** 在商店里看到的合奏棋子 */
  spotted: number[]
  onToggleSpotted: (id: number) => void
  onClearSpotted: () => void
  /** 自定义模式下勾选的池子 */
  custom: number[]
  onToggleCustom: (id: number) => void
  onClearCustom: () => void
  /** 滚到右侧（手机上是下方）的推荐结果 */
  onJumpToResults: () => void
  pickerRef: Ref<HTMLElement>
}

const COSTS = [0, 1, 2, 3, 4, 5]

function UnitGrid({ ids, selected, onToggle }: { ids: number[]; selected: number[]; onToggle: (id: number) => void }) {
  const [query, setQuery] = useState('')
  const [cost, setCost] = useState(0)
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return ids.filter((id) => {
      const u = UNIT_BY_ID.get(id)
      if (!u) return false
      if (cost && u.cost !== cost) return false
      return !q || unitSearchText(u).includes(q)
    })
  }, [ids, query, cost])

  return (
    <div className="unit-grid-wrap">
      <div className="toolbar">
        <input
          className="search"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="搜索棋子 / 外号"
          aria-label="搜索棋子"
        />
        <div className="cost-tabs" role="tablist" aria-label="按费用筛选">
          {COSTS.map((c) => (
            <button key={c} type="button" role="tab" aria-selected={cost === c} className={cost === c ? 'on' : ''} onClick={() => setCost(c)}>
              {c === 0 ? '全部' : `${c}费`}
            </button>
          ))}
        </div>
      </div>
      {shown.length === 0 ? <p className="empty">没有匹配的棋子</p> : null}
      <div className="unit-grid">
        {shown.map((id) => {
          const u = UNIT_BY_ID.get(id)!
          const isOn = selected.includes(id)
          return (
            <button
              key={id}
              type="button"
              className={`tile ${costClass(u.cost)} ${isOn ? 'on' : ''}`}
              onClick={() => onToggle(id)}
              title={`${u.name}${u.nick ? `（${u.nick}）` : ''} · ${u.cost}费 · ${u.role}${u.unlock ? `\n解锁：${u.unlock}` : ''}`}
              aria-pressed={isOn}
              aria-label={`${u.name}${u.unlock ? '（需解锁）' : ''}${isOn ? '，已点选' : ''}`}
            >
              <UnitAvatar unit={u} size={42} />
              <span className="tile-name">{u.name}</span>
              {u.unlock ? <span className="lock">锁</span> : null}
              {isOn ? <span className="hezou-mark">合奏</span> : null}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/**
 * 选棋子：识别模式下点商店里看到带「合奏」标记的棋子，点过一个之后
 * 棋盘格只剩还可能带合奏的那几个，不用再在 55 个里找。
 */
export function GroupFinder(props: Props) {
  const { mode, spotted, custom } = props
  const allIds = useMemo(() => (mode === 'group' ? HEZOU_CANDIDATES : UNITS.filter((u) => u.cost <= 5).map((u) => u.id)), [mode])

  const candidates = useMemo(() => (mode === 'group' && spotted.length ? findGroups(spotted) : []), [mode, spotted])
  const possible = useMemo(() => new Set(candidates.flatMap((g) => g.units)), [candidates])
  const narrowed = candidates.length > 0
  const [showAll, setShowAll] = useState(false)
  useEffect(() => {
    if (spotted.length === 0) setShowAll(false)
  }, [spotted.length])

  return (
    <aside className="finder" ref={props.pickerRef}>
      <div className="mode-switch" role="tablist" aria-label="选择方式">
        <button type="button" role="tab" aria-selected={mode === 'group'} className={mode === 'group' ? 'on' : ''} onClick={() => props.onModeChange('group')}>
          识别本局组合
        </button>
        <button type="button" role="tab" aria-selected={mode === 'custom'} className={mode === 'custom' ? 'on' : ''} onClick={() => props.onModeChange('custom')}>
          手动勾选
        </button>
      </div>

      {mode === 'group' ? (
        <>
          {spotted.length === 0 ? (
            <p className="lead">
              商店里看到带 <b className="gold">「合奏」</b>标记的棋子？点进来，马上出本局推荐。
            </p>
          ) : (
            <div className="spotted-bar">
              <span className="muted small">已点</span>
              {spotted.map((id) => {
                const u = UNIT_BY_ID.get(id)
                if (!u) return null
                return (
                  <button key={id} type="button" className={`chip spotted ${costClass(u.cost)}`} onClick={() => props.onToggleSpotted(id)} title="点一下取消" aria-label={`取消 ${u.name}`}>
                    <UnitAvatar unit={u} size={26} />
                    {u.name}
                    <i className="x">×</i>
                  </button>
                )
              })}
              <button type="button" className="link" onClick={props.onClearSpotted}>
                清空
              </button>
              {narrowed ? (
                <button type="button" className="link" onClick={props.onJumpToResults}>
                  查看推荐 ↓
                </button>
              ) : null}
            </div>
          )}

          <UnitGrid ids={narrowed && !showAll ? allIds.filter((id) => possible.has(id)) : allIds} selected={spotted} onToggle={props.onToggleSpotted} />

          {narrowed ? (
            <button type="button" className="link filter-toggle" onClick={() => setShowAll((v) => !v)}>
              {showAll ? `只看还可能带合奏的 ${possible.size} 个` : `只显示了还可能带合奏的 ${possible.size} 个 · 显示全部 ${allIds.length} 个`}
            </button>
          ) : null}
          {spotted.length > 0 && !narrowed ? <p className="count">这几个棋子不在同一个组合里，可能有点错的，点掉它再试</p> : null}
        </>
      ) : (
        <>
          <p className="lead">国服的合奏组和上面的对不上？直接勾选本局带「合奏」标记的棋子。</p>
          <UnitGrid ids={allIds} selected={custom} onToggle={props.onToggleCustom} />
          <p className={`count ${custom.length >= 3 ? 'ok' : ''}`}>
            已选 {custom.length} 个{custom.length < 3 ? `（至少 3 个才能凑出合奏，还差 ${3 - custom.length} 个）` : ''}
            {custom.length ? (
              <>
                {' · '}
                <button type="button" className="link" onClick={props.onClearCustom}>
                  清空
                </button>
              </>
            ) : null}
            {custom.length >= 3 ? (
              <>
                {' · '}
                <button type="button" className="link" onClick={props.onJumpToResults}>
                  查看推荐 ↓
                </button>
              </>
            ) : null}
          </p>
        </>
      )}
    </aside>
  )
}
