import { useMemo, useState, type Ref } from 'react'
import { ANCHOR_COMP, BANDS, COMPS, GROUPS, HEZOU_TRAIT, SONA, UNIT_BY_ID } from '../engine/dataset.ts'
import { buildPhaseBoards, type PhaseKey } from '../engine/phases.ts'
import { STAGES, W } from '../engine/weights.ts'
import type { BandChoice, Board, HezouGroup, Recommendation, StageKey, Unit } from '../types.ts'
import { costClass, unitSearchText } from '../lib/ui.ts'
import { BoardGrid } from './BoardGrid.tsx'
import { GearList, LineupView } from './LineupView.tsx'
import { TraitPanel } from './TraitPanel.tsx'
import { Timeline } from './Timeline.tsx'
import { AnchorCard, AlternativeComps, CopyCodeButton } from './AlternativeComps.tsx'
import { SectionNav, type NavItem } from './SectionNav.tsx'
import { UnitAvatar } from './UnitAvatar.tsx'

interface Props {
  rec: Recommendation
  /** 结果区根节点，供手机端「滚到推荐」用 */
  rootRef: Ref<HTMLDivElement>
  group: HezouGroup | null
  isCustom: boolean
  /** 还没选出合奏组 / 勾够棋子 */
  empty: boolean
  /** 已点的棋子不属于任何一个组合 */
  conflict: boolean
  spotted: number[]
  onRemoveSpotted: (id: number) => void
  onClearSpotted: () => void
  /** 还不能确定是哪一组时的候选组（最值得打的在前） */
  uncertain: HezouGroup[]
  onPickGroup: (id: number) => void
  onReset: () => void
  stage: StageKey
  onStage: (stage: StageKey) => void
  /** 灵光已满 20 次（娑娜路线，开关在本页）：调整阶段说明与前期板面 */
  lingguangFull: boolean
  onLingguangFull: (v: boolean) => void
  pending: boolean
}

/** 最多显示几条开局提示 */
const MAX_HINTS = 4

/** 结果页分区导航：顺序与下方面板一致 */
const NAV_ITEMS: NavItem[] = [
  { id: 'sec-stage', label: '推荐阵容' },
  { id: 'sec-board', label: '站位图' },
  { id: 'sec-timeline', label: '运营节奏' },
  { id: 'sec-anchor', label: '攻略原型' },
  { id: 'sec-alts', label: '备选阵容' },
]

/**
 * 关键数字。解锁前看「稳稳激活了几个羁绊」：不含合奏、也不把 K/DA 按 2 星折算，
 * 这个数到 9 才能解锁史密奇；之后看游戏里面板上的已激活数。
 */
function Stats({ board }: { board: Board }) {
  const hezou = board.traits.find((t) => t.key === HEZOU_TRAIT)
  const pre = board.stage === 'lv9pre'
  const count = pre ? board.baseActivated : board.activatedCount
  const enough = count >= W.unlockTraits
  return (
    <div className="stats">
      <span className={enough ? 'gold' : 'lack'}>
        <b>{count}</b> {pre ? '个羁绊激活' : '已激活'}
      </span>
      {pre ? <span>{enough ? '不含合奏，棋子 1 星也算' : `还差 ${W.unlockTraits - count} 个`}</span> : null}
      <span className={hezou?.tier ? 'gold' : ''}>
        <b>{board.hezouCount}</b> 合奏{hezou?.tier ? ` · 档${hezou.tier}` : ''}
      </span>
      <span>
        <b>{board.frontCount}</b> 前排
      </span>
    </div>
  )
}

/** 这个阶段怎么打：一两句话 */
function StageNote({ rec, stage, lingguangFull }: { rec: Recommendation; stage: StageKey; lingguangFull: boolean }) {
  const board = rec.boards[stage]
  if (!board) return null
  const lines: string[] = []
  if (stage === 'lv9pre') {
    lines.push('临时板面：9 级野怪回合换上这 9 个，一费卡不用前期留；9 个羁绊同时激活后下一个商店必出史密奇，拿到就换回主力。')
    if (rec.unlock && !rec.unlock.starFree) lines.push('K/DA 按星级计算：场上的 K/DA 棋子要有一个升到 2 星。')
  } else {
    const on = new Set(board.units.map((u) => u.id))
    const out = ANCHOR_COMP.champions.map((c) => c.id).filter((id) => id !== SONA?.id && !on.has(id)).map((id) => UNIT_BY_ID.get(id)?.name ?? '')
    lines.push(
      stage === 'lv9'
        ? lingguangFull
          ? '史密奇到手后的 9 人：史密奇、蒙多固定，灵光已满不再硬留合奏，其余按羁绊和强度挑主力。'
          : '史密奇到手后的 9 人：史密奇、蒙多固定，保留 3 合奏，其余用攻略阵容的主力。'
        : '攻略阵容打底，娑娜占一格；她上场就说明灵光已满，不用再为攒灵光凑 3 合奏，金色「固定」的不换，按羁绊和强度挑人。'
    )
    if (out.length) lines.push(`攻略阵容里的${out.map((n) => `「${n}」`).join('')}这局先不上场。`)
  }
  return (
    <p className="stage-note">
      {lines.map((l) => (
        <span key={l}>{l}</span>
      ))}
    </p>
  )
}

/** 本局合奏组的棋子（按费用从低到高）；传入 onRemove 时可以点掉 */
function PoolChips({ ids, onRemove }: { ids: number[]; onRemove?: (id: number) => void }) {
  const units = ids
    .map((id) => UNIT_BY_ID.get(id))
    .filter((u): u is Unit => u !== undefined)
    .sort((a, b) => a.cost - b.cost || a.id - b.id)
  return (
    <div className="pool-units">
      {units.map((u) =>
        onRemove ? (
          <button key={u.id} type="button" className={`chip lg ${costClass(u.cost)}`} onClick={() => onRemove(u.id)} title="点一下取消" aria-label={`取消 ${u.name}`}>
            <UnitAvatar unit={u} size={36} />
            {u.name}
            <i className="x">×</i>
          </button>
        ) : (
          <span key={u.id} className={`chip lg ${costClass(u.cost)}`} title={u.unlock ? `需解锁：${u.unlock}` : u.role}>
            <UnitAvatar unit={u} size={36} />
            {u.name}
            {u.unlock ? <i className="lock">锁</i> : null}
          </span>
        ),
      )}
    </div>
  )
}

/** 乐队：一句推荐 + 各乐队相对收益 */
function BandLine({ band }: { band: BandChoice }) {
  const name = BANDS.find((b) => b.trait === band.recommended)?.name
  return (
    <div className="bandline">
      <span>
        乐队推荐 <b className="gold">{name}</b> — {band.reason}
      </span>
      <span className="band-chips">
        {band.ranking.map((r) => (
          <span key={r.trait} className={r.trait === band.recommended ? 'on' : ''}>
            {r.name} {r.gain >= 0 ? '+' : ''}
            {r.gain.toFixed(2)}
          </span>
        ))}
      </span>
    </div>
  )
}

/** 阵容码由游戏生成：推荐阵容没有自己的码，给出最接近的现成阵容 */
function ImportLine({ rec }: { rec: Recommendation }) {
  const nearest = rec.nearest
  const comp = nearest ? COMPS.find((c) => c.id === nearest.compId) : undefined
  if (!nearest || !comp) return null
  return (
    <p className="import-line" title={`阵容码由游戏生成，这套推荐阵容没有自己的码。「${comp.title}」是共用棋子最多的现成阵容（共用 ${nearest.shared}/${nearest.total} 个）`}>
      <span>
        导入游戏：用最接近的阵容「{comp.title}」
      </span>
      <CopyCodeButton compId={comp.id} code={comp.codes.jcc} />
    </p>
  )
}

const groupLabel = (g: HezouGroup): string => `第 ${g.id} 组，${g.units.length} 人：${g.units.map((id) => UNIT_BY_ID.get(id)?.name ?? '').join('、')}`

export function ResultPanel({
  rec,
  rootRef,
  group,
  isCustom,
  empty,
  conflict,
  spotted,
  onRemoveSpotted,
  onClearSpotted,
  uncertain,
  onPickGroup,
  onReset,
  stage,
  onStage,
  lingguangFull,
  onLingguangFull,
  pending,
}: Props) {
  const cls = `results ${pending ? 'pending' : ''}`
  const poolUnits = rec.pool.ids.length
  const [phase, setPhase] = useState<PhaseKey>('early')
  const [timelineOpen, setTimelineOpen] = useState(false)
  const [groupQuery, setGroupQuery] = useState('')
  const q = groupQuery.trim().toLowerCase()
  const shownGroups = useMemo(() => {
    if (!q) return GROUPS.groups
    return GROUPS.groups.filter(
      (g) =>
        `#${g.id}`.includes(q) ||
        g.units.some((id) => {
          const u = UNIT_BY_ID.get(id)
          return u ? unitSearchText(u).includes(q) : false
        }),
    )
  }, [q])
  const phaseBoards = useMemo(
    () => buildPhaseBoards(rec.pool.ids, rec.boards.lv10, lingguangFull),
    [rec.pool.ids, rec.boards.lv10, lingguangFull],
  )
  const phaseBoard = phaseBoards.find((b) => b.key === phase) ?? phaseBoards[0]

  // 还没选：欢迎页 + 直接可点的 40 组
  if (empty && !conflict) {
    return (
      <div ref={rootRef} className={cls}>
        <section className="panel hero">
          <h1>合奏十七 · 本局合奏组推荐</h1>
          <p>
            {isCustom
              ? '勾选本局带「合奏」标记的棋子（至少 3 个），算出最合适的阵容。'
              : '点一个你在商店里看到的合奏棋子，马上算出本局最合适的阵容；认得出整组的话，也可以直接在下面点选。'}
          </p>
        </section>
        {isCustom ? null : (
          <section className="panel">
            <div className="panel-head">
              <h2>直接点选本局那一组</h2>
              <span className="muted small">{q ? `找到 ${shownGroups.length} / ${GROUPS.groups.length} 组` : `${GROUPS.groups.length} 组`}</span>
            </div>
            <div className="toolbar group-search">
              <input
                className="search"
                type="search"
                value={groupQuery}
                onChange={(e) => setGroupQuery(e.target.value)}
                placeholder="输入棋子名 / 外号 / 组号，快速找到那一组"
                aria-label="按棋子名或组号筛选合奏组"
              />
            </div>
            {shownGroups.length === 0 ? <p className="empty">没有包含这个棋子的组合，换个名字试试</p> : null}
            <div className="group-grid">
              {shownGroups.map((g) => (
                <button key={g.id} type="button" className="group-card" onClick={() => onPickGroup(g.id)} aria-label={groupLabel(g)}>
                  <span className="group-no">#{g.id}</span>
                  <span className="group-units">
                    {g.units.map((id) => {
                      const u = UNIT_BY_ID.get(id)
                      if (!u) return null
                      const hit = q ? unitSearchText(u).includes(q) : false
                      return <UnitAvatar key={id} unit={u} size={32} className={hit ? 'hit' : ''} />
                    })}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}
        <AnchorCard />
      </div>
    )
  }

  // 点错了：已点的棋子不在同一个组合里
  if (conflict) {
    return (
      <div ref={rootRef} className={cls}>
        <section className="panel hero">
          <h1>这几个棋子不在同一个组合里</h1>
          <p>可能有棋子点错了，点掉它再试。</p>
          <PoolChips ids={spotted} onRemove={onRemoveSpotted} />
          <button type="button" className="btn" onClick={onClearSpotted}>
            清空重选
          </button>
        </section>
      </div>
    )
  }

  const board = rec.boards[stage]
  const stageMeta = STAGES.find((s) => s.key === stage)

  return (
    <div ref={rootRef} className={cls}>
      <section className="panel hero">
        <div className="hero-top">
          <div className="eyebrow">
            {isCustom ? '自定义合奏池' : group ? `本局合奏组 · 第 ${group.id} 组` : '本局合奏组'}
            <span className="sep">·</span>
            {poolUnits} 人
          </div>
          <button type="button" className="btn small" onClick={onReset}>
            {isCustom ? '清空重选' : '新一局'}
          </button>
        </div>
        <PoolChips ids={rec.pool.ids} />

        {uncertain.length > 1 && group ? (
          <div className="cands">
            <div className="muted small">还不能确定？再点一个看到的合奏棋子，或直接选：</div>
            <div className="cands-list">
              {uncertain.map((g) => (
                <button key={g.id} type="button" className={`cand ${g.id === group.id ? 'on' : ''}`} aria-pressed={g.id === group.id} aria-label={groupLabel(g)} onClick={() => onPickGroup(g.id)}>
                  <b>#{g.id}</b>
                  <span className="group-units">
                    {g.units.map((id) => {
                      const u = UNIT_BY_ID.get(id)
                      return u ? <UnitAvatar key={id} unit={u} size={26} className={spotted.includes(id) ? 'hit' : ''} /> : null
                    })}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {!rec.playable ? (
          <div className="notice">
            {rec.warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
            {isCustom ? <p>再勾选 {W.minHezou - poolUnits} 个带「合奏」标记的棋子</p> : null}
          </div>
        ) : (
          <>
            {rec.hints.length ? (
              <ul className="hints">
                {rec.hints.slice(0, MAX_HINTS).map((h) => (
                  <li key={h}>{h}</li>
                ))}
              </ul>
            ) : null}
            <p className="muted small">解锁史密奇的 9 羁绊板面与羁绊明细，请看「史密奇解锁器」；娑娜 / 灵光路线就在本页。</p>
            <label className="toggle-row">
              <input type="checkbox" checked={lingguangFull} onChange={(e) => onLingguangFull(e.target.checked)} />
              <span>灵光已满 {W.lingguang} 次</span>
              <small className="muted">解锁娑娜后不用再为攒灵光硬留 3 合奏；解锁史密奇的 9 羁绊与灵光无关</small>
            </label>
          </>
        )}
      </section>

      {rec.playable && board ? <SectionNav items={NAV_ITEMS} onBeforeJump={(id) => { if (id === 'sec-timeline') setTimelineOpen(true) }} /> : null}

      {rec.playable && board ? (
        <section id="sec-stage" className="panel">
          <div className="stage-tabs" role="tablist" aria-label="阶段">
            {STAGES.map((s) => (
              <button key={s.key} type="button" role="tab" aria-selected={stage === s.key} className={stage === s.key ? 'on' : ''} onClick={() => onStage(s.key)}>
                <b>{s.title}</b>
                <span>{s.desc}</span>
              </button>
            ))}
          </div>
          <div className="stage-body">
            <Stats board={board} />
            <StageNote rec={rec} stage={stage} lingguangFull={lingguangFull} />
            <h3 className="sec">阵容</h3>
            <LineupView board={board} />
            <h3 className="sec">装备</h3>
            <GearList board={board} />
            {stage === 'lv10' && rec.band ? <BandLine band={rec.band} /> : null}
            {stage === 'lv10' ? <ImportLine rec={rec} /> : null}
            <h3 className="sec">羁绊</h3>
            <TraitPanel board={board} />
          </div>
        </section>
      ) : null}

      {rec.playable && phaseBoard ? (
        <section id="sec-board" className="panel">
          <div className="panel-head">
            <h2>前中后期站位</h2>
            <span className="muted small">参考游戏阵容编辑器 · 前中期按本局合奏组推导</span>
          </div>
          <div className="phase-tabs" role="tablist" aria-label="时期">
            {phaseBoards.map((b) => (
              <button
                key={b.key}
                type="button"
                role="tab"
                aria-selected={phase === b.key}
                className={phase === b.key ? 'on' : ''}
                onClick={() => setPhase(b.key)}
              >
                <b>{b.title.split(' · ')[0]}</b>
                <span>{b.level} 人口</span>
              </button>
            ))}
          </div>
          <BoardGrid board={phaseBoard} />
        </section>
      ) : null}

      {rec.playable ? (
        <>
          <details
            id="sec-timeline"
            className="panel more"
            open={timelineOpen}
            onToggle={(e) => setTimelineOpen(e.currentTarget.open)}
          >
            <summary>运营节奏（攻略原文）</summary>
            <Timeline stage={stage} onJump={onStage} />
          </details>
          <AnchorCard id="sec-anchor" />
          <AlternativeComps id="sec-alts" alts={rec.alternatives} />
        </>
      ) : (
        <AnchorCard />
      )}
      {stageMeta && !board ? <p className="muted small">{stageMeta.title}的阵容还没算出来</p> : null}
    </div>
  )
}
