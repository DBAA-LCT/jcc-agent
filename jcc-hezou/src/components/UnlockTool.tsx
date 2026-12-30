import { useDeferredValue, useMemo } from 'react'
import { ANCHOR_COMP, GROUPS, HEZOU_TRAIT, SMEECH, TRAIT_BY_KEY, UNIT_BY_ID, UNITS } from '../engine/dataset.ts'
import { MODEL } from '../engine/model.ts'
import { place, type PhaseBoard } from '../engine/phases.ts'
import { itemsFor, recommend } from '../engine/recommend.ts'
import { countActive, STANDARD_UNLOCK_KEYS } from '../engine/unlock.ts'
import { W } from '../engine/weights.ts'
import type { BoardRole, BoardTraitState } from '../types.ts'
import { costClass } from '../lib/ui.ts'
import { usePersistedState } from '../lib/usePersistedState.ts'
import { BoardGrid } from './BoardGrid.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

const isIdArray = (v: unknown): v is number[] => Array.isArray(v) && v.every((x) => typeof x === 'number')

interface UnlockView {
  units: { id: number; role: BoardRole; items: number[]; hezou: boolean }[]
  traits: BoardTraitState[]
  active: number
  starFree: boolean
  hezou: number
  fallback: boolean
}

/** 不带入合奏组时的通用解锁板面：直接拿引擎里的标准 9 人板面，不跑搜索 */
const STANDARD_VIEW: UnlockView = (() => {
  const ids = STANDARD_UNLOCK_KEYS.map((k) => UNITS.find((u) => u.key === k)?.id).filter((id): id is number => id !== undefined)
  const idx = ids.map((id) => MODEL.idxOf.get(id)).filter((i): i is number => i !== undefined)
  const counts = new Map<number, number>()
  for (const i of idx) for (const t of MODEL.unitTraits[i]) if (!MODEL.isUnique[t]) counts.set(t, (counts.get(t) ?? 0) + 1)
  const traits: BoardTraitState[] = [...counts.entries()].map(([t, count]) => ({
    key: MODEL.traits[t].key,
    count,
    tier: MODEL.tierAt[t][count] ?? 0,
    star: MODEL.isStar[t] === 1,
  }))
  return {
    units: ids.map((id) => ({ id, role: '功能', items: itemsFor(id), hezou: false })),
    traits,
    active: countActive(MODEL, idx),
    starFree: !traits.some((t) => t.star && t.tier > 0),
    hezou: 0,
    fallback: true,
  }
})()

/** 把引擎算出的 9 级解锁板面转成站位图能画的数据结构 */
function toPhaseBoard(units: { id: number; role: '主C' | '副C' | '主坦' | '功能'; items: number[]; hezou: boolean }[]): PhaseBoard {
  const items = new Map(units.map((u) => [u.id, u.items]))
  const roles = new Map(units.map((u) => [u.id, u.role]))
  const idx = units.map((u) => MODEL.idxOf.get(u.id)).filter((i): i is number => i !== undefined)
  const hezou = new Set(
    units.filter((u) => u.hezou).map((u) => MODEL.idxOf.get(u.id)).filter((i): i is number => i !== undefined),
  )
  return {
    key: 'late',
    level: 9,
    title: '9 级 · 解锁板面',
    desc: '野怪回合换上这 9 个，同时激活 9 个非专属羁绊；下一个商店必出史密奇，拿到就换回主力。',
    units: place(idx, hezou, 9, items, roles),
  }
}

/** 官方解锁条件卡（悬浮提示里带原文） */
function CondCard({ unit, rule, step }: { unit: typeof SMEECH; rule: string; step: string }) {
  if (!unit) return null
  return (
    <div className={`unlock-cond ${costClass(unit.cost)}`} title={`官方解锁条件：${unit.unlock ?? '-'}`}>
      <div className="unlock-cond-head">
        <UnitAvatar unit={unit} size={40} />
        <div>
          <span className="unlock-cond-step">{step}</span>
          <b>{unit.name}</b>
        </div>
        <span className="unlock-cond-cost">{unit.cost} 费</span>
      </div>
      <p>{rule}</p>
    </div>
  )
}

/**
 * 史密奇解锁器：只管解锁史密奇（9 级 + 9 个非专属羁绊）。
 * 娑娜 / 灵光一闪的路线归「合奏专精」，不在这里重复。
 * 可带入本局合奏组，解锁板面会在不破坏 9 羁绊的前提下优先带上合奏子。
 */
export function UnlockTool({ hezouPool }: { /** 合奏专精当前识别 / 自定义出来的合奏池，可一键带入 */ hezouPool: number[] }) {
  const [pool, setPool] = usePersistedState<number[]>('jcc-unlock:pool:v1', [], (v) =>
    isIdArray(v) ? [...new Set(v.filter((id) => UNIT_BY_ID.has(id)))] : null,
  )
  const deferredPool = useDeferredValue(pool)
  const pending = deferredPool !== pool

  // 解锁前的 9 羁绊板面与灵光开关无关（引擎里 searchUnlockBoard 不看 lingguangFull）
  const rec = useMemo(() => recommend(deferredPool), [deferredPool])
  const view = useMemo<UnlockView>(() => {
    const pre = rec.boards.lv9pre
    if (deferredPool.length && pre && rec.unlock) {
      return {
        units: pre.units.map((u) => ({ id: u.id, role: u.role, items: u.items, hezou: u.hezou })),
        traits: pre.traits,
        active: rec.unlock.active,
        starFree: rec.unlock.starFree,
        hezou: rec.unlock.hezou,
        fallback: rec.unlock.fallback,
      }
    }
    return STANDARD_VIEW
  }, [rec, deferredPool.length])
  const unlockBoard = useMemo(() => toPhaseBoard(view.units), [view])

  // 已带入的组合在 40 组里能查到就显示组号，自定义池子显示「自定义」
  const matchedGroup = pool.length ? GROUPS.groups.find((g) => g.units.length === pool.length && g.units.every((u) => pool.includes(u))) : undefined
  const active = view.active
  const enough = active >= W.unlockTraits
  const traits = view.traits.filter((t) => t.tier > 0).sort((a, b) => b.tier - a.tier || b.count - a.count)

  return (
    <div className="unlock-page">
      {/* 流程总览：野怪回合换板面 → 商店出史密奇 → 换回主力 */}
      <div className="unlock-steps" aria-label="解锁流程">
        <span className="unlock-step"><i>1</i> 9 级激活 {W.unlockTraits} 个非专属羁绊</span>
        <span className="unlock-arrow" aria-hidden="true">→</span>
        <span className="unlock-step"><i>2</i> 下一个商店出史密奇</span>
        <span className="unlock-arrow" aria-hidden="true">→</span>
        <span className="unlock-step"><i>3</i> 拿到后换回主力</span>
      </div>

      <div className="unlock-conds">
        <CondCard unit={SMEECH} step="解锁条件 · 9 级" rule={`${W.unlockLevel} 级 + 激活 ${W.unlockTraits} 个非单人羁绊（合奏不计入，专属羁绊也不算）`} />
      </div>

      {/* 控制条：带入本局合奏组 */}
      <section className="panel unlock-controls">
        <div className="unlock-control-row">
          <label className="unlock-select">
            <span>本局合奏组</span>
            <select
              value={matchedGroup ? `#${matchedGroup.id}` : pool.length ? 'custom' : 'none'}
              aria-label="选择本局合奏组，解锁板面会优先带上组内棋子"
              onChange={(e) => {
                const v = e.target.value
                if (v === 'none' || v === 'custom') setPool([])
                else {
                  const g = GROUPS.groups.find((x) => `#${x.id}` === v)
                  if (g) setPool(g.units)
                }
              }}
            >
              <option value="none">不带入 · 用通用解锁板面</option>
              {pool.length && !matchedGroup ? <option value="custom">自定义合奏池（{pool.length} 人）</option> : null}
              {GROUPS.groups.map((g) => (
                <option key={g.id} value={`#${g.id}`}>
                  #{g.id} · {g.units.map((id) => UNIT_BY_ID.get(id)?.name ?? '').join('、')}
                </option>
              ))}
            </select>
          </label>
          {hezouPool.length ? (
            <button type="button" className="btn small" onClick={() => setPool(hezouPool)} title="带入合奏专精里当前识别 / 勾选的合奏组">
              带入合奏专精当前组（{hezouPool.length} 人）
            </button>
          ) : null}
          {pending ? <span className="rec-status" role="status">重算中…</span> : null}
        </div>
        {pool.length ? (
          <div className="unlock-pool">
            <span className="muted small">已带入</span>
            {pool.map((id) => {
              const u = UNIT_BY_ID.get(id)
              return u ? (
                <span key={id} className={`chip ${costClass(u.cost)}`} title={`${u.name} · ${u.cost}费`}>
                  <UnitAvatar unit={u} size={24} />
                  {u.name}
                </span>
              ) : null
            })}
          </div>
        ) : (
          <p className="muted small">没带入合奏组时给通用板面；带入后会在不破坏 9 羁绊的前提下尽量塞进本局合奏子。</p>
        )}
      </section>

      <div className={`unlock-grid ${pending ? 'is-pending' : ''}`} aria-busy={pending}>
        <section className="panel unlock-route unlock-route-smeech" aria-label="史密奇解锁路线">
          <div className="panel-head">
            <h2>史密奇 · 9 级解锁板面</h2>
            <span className="muted small">9 人 · 羁绊要过首档才算激活</span>
          </div>

          <div className="unlock-score">
            <div className={`unlock-score-num ${enough ? 'ok' : 'lack'}`}>
              <b>{active}</b>
              <span>/ {W.unlockTraits} 羁绊</span>
            </div>
            <div className="unlock-score-tags">
              <span className={enough ? 'tag-ok' : 'tag-warn'}>{enough ? '达标，下一个商店必出' : `还差 ${W.unlockTraits - active} 个，需要纹章补足`}</span>
              {view.starFree ? <span>棋子 1 星即可</span> : <span>K/DA 要有一个 2 星</span>}
              {view.hezou ? <span className="tag-ok">带 {view.hezou} 个本局合奏子</span> : null}
              {view.fallback ? <span>通用解锁板面</span> : null}
            </div>
          </div>

          <h3 className="sec">激活的羁绊</h3>
          <div className="unlock-traits">
            {traits.length ? (
              traits.map((t) => {
                const meta = TRAIT_BY_KEY.get(t.key)
                const need = meta?.levels[0]?.count ?? 0
                const isHezou = t.key === HEZOU_TRAIT
                return (
                  <span key={t.key} className={`unlock-trait ${isHezou ? 'is-hezou' : ''}`} title={meta?.intro ?? t.key}>
                    <b>{meta?.name ?? t.key}</b>
                    {t.count}/{need || t.count}
                    {t.tier > 1 ? <em>档{t.tier}</em> : null}
                    {t.star ? <em>按星级</em> : null}
                    {isHezou ? <em>不计入 9 个</em> : null}
                  </span>
                )
              })
            ) : (
              <p className="muted small">先选一组或等计算完成。</p>
            )}
          </div>

          {unlockBoard ? (
            <>
              <h3 className="sec">9 人站位（可点棋子看详情 / 调整）</h3>
              <BoardGrid board={unlockBoard} />
            </>
          ) : null}
          <p className="unlock-foot muted small">
            口径来自 OP.GG 解锁计算器与 Mobalytics 攻略；板面按「少带一费卡、多带攻略主力」打分，攻略锚点「{ANCHOR_COMP.title}」。娑娜 / 灵光路线请看「合奏专精」。
          </p>
        </section>
      </div>
    </div>
  )
}
