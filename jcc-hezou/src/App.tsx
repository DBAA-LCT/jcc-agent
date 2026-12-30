import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { CompLibrary } from './components/CompLibrary.tsx'
import { GroupFinder } from './components/GroupFinder.tsx'
import type { PickerMode } from './components/GroupFinder.tsx'
import { LiveDraft } from './components/LiveDraft.tsx'
import { ResultPanel } from './components/ResultPanel.tsx'
import { UnlockTool } from './components/UnlockTool.tsx'
import { GROUPS, HEZOU_CANDIDATES, META, UNITS } from './engine/dataset.ts'
import { findGroups, rankGroups, recommend } from './engine/recommend.ts'
import { STAGES, W } from './engine/weights.ts'
import type { StageKey } from './types.ts'
import { usePersistedState } from './lib/usePersistedState.ts'

const isIdArray = (value: unknown): value is number[] => Array.isArray(value) && value.every((v) => typeof v === 'number')

/** 与样式表一致：980px 及以下选择器和结果上下堆叠 */
function useStacked(): boolean {
  const query = '(max-width: 980px)'
  const [stacked, setStacked] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setStacked(mq.matches)
    onChange()
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return stacked
}

export default function App() {
  const unitIds = useMemo(() => new Set(UNITS.map((u) => u.id)), [])
  const candidateIds = useMemo(() => new Set(HEZOU_CANDIDATES), [])
  const groupIds = useMemo(() => new Set(GROUPS.groups.map((g) => g.id)), [])
  const stageKeys = useMemo(() => new Set<string>(STAGES.map((s) => s.key)), [])

  // 默认落在「实时配阵」；旧版本存的 hand 也归到 live
  const [appMode, setAppMode] = usePersistedState<'hezou' | 'library' | 'live' | 'unlock'>('jcc-app-mode:v1', 'live', (v) =>
    v === 'hezou' || v === 'library' || v === 'live' || v === 'unlock' ? v : v === 'hand' ? 'live' : null,
  )
  const [mode, setMode] = usePersistedState<PickerMode>('jcc-hezou:mode:v1', 'group', (v) =>
    v === 'group' || v === 'custom' ? v : null,
  )
  const [spotted, setSpotted] = usePersistedState<number[]>('jcc-hezou:spotted:v1', [], (v) =>
    isIdArray(v) ? [...new Set(v.filter((id) => candidateIds.has(id)))] : null,
  )
  const [groupId, setGroupId] = usePersistedState<number | null>('jcc-hezou:group:v1', null, (v) =>
    typeof v === 'number' && groupIds.has(v) ? v : null,
  )
  const [custom, setCustom] = usePersistedState<number[]>('jcc-hezou:custom:v1', [], (v) =>
    isIdArray(v) ? [...new Set(v.filter((id) => unitIds.has(id)))] : null,
  )
  const [stage, setStage] = usePersistedState<StageKey>('jcc-hezou:stage:v1', 'lv10', (v) =>
    typeof v === 'string' && stageKeys.has(v) ? (v as StageKey) : null,
  )
  // 灵光已满 20 次（娑娜路线，开关在「合奏专精」里）：解锁后不再硬留 3 合奏，按纯战力推荐
  const [lingguangFull, setLingguangFull] = usePersistedState<boolean>('jcc-hezou:lingguang:v1', false, (v) =>
    typeof v === 'boolean' ? v : null,
  )

  const stacked = useStacked()
  const pickerRef = useRef<HTMLElement>(null)
  const resultsRef = useRef<HTMLDivElement>(null)
  // 回到顶部按钮只在滚动后露面，首屏少一个视觉噪音
  const [scrolled, setScrolled] = useState(false)
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 320)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const groupMode = mode === 'group'
  // 已点棋子可能属于哪几组（最值得打的在前）；没点棋子时为 null
  const candidates = useMemo(() => (groupMode && spotted.length ? rankGroups(findGroups(spotted)) : null), [groupMode, spotted])
  // 展示哪一组：点选过且仍可能是它 → 用它；否则先按候选里最靠前的算，点一个棋子就有结果可看
  const picked = groupId !== null && candidates !== null && !candidates.some((g) => g.id === groupId) ? null : groupId
  const shownId = groupMode ? (picked ?? candidates?.[0]?.id ?? null) : null
  const group = shownId !== null ? (GROUPS.groups.find((g) => g.id === shownId) ?? null) : null
  const conflict = groupMode && candidates !== null && candidates.length === 0
  const uncertain = groupMode && group && candidates && candidates.length > 1 ? candidates : []

  const pool = groupMode ? (group?.units ?? []) : custom
  const empty = pool.length === 0
  // 解锁板面要搜索几毫秒到几十毫秒，推迟到下一次渲染之后，保证点击立刻有反馈
  const deferredPool = useDeferredValue(pool)
  const pending = deferredPool !== pool
  const rec = useMemo(() => recommend(deferredPool, lingguangFull), [deferredPool, lingguangFull])

  const toggleSpotted = useCallback(
    (id: number) => {
      const next = spotted.includes(id) ? spotted.filter((x) => x !== id) : [...spotted, id]
      setSpotted(next)
      // 点过的棋子刚好只属于一组时记为确定；已不属于任何候选时清掉旧选择
      const matches = findGroups(next)
      if (matches.length === 1) setGroupId(matches[0].id)
      else if (groupId !== null && !matches.some((g) => g.id === groupId)) setGroupId(null)
    },
    [spotted, groupId, setSpotted, setGroupId],
  )
  const toggleCustom = useCallback(
    (id: number) => setCustom(custom.includes(id) ? custom.filter((x) => x !== id) : [...custom, id]),
    [custom, setCustom],
  )
  const clearSpotted = useCallback(() => setSpotted([]), [setSpotted])

  // 手机上选择器和结果上下堆叠：从「没有结果」变成「有结果」时直接滚到推荐（刷新恢复上次的选择不算）
  const prevShown = useRef(shownId)
  useEffect(() => {
    const prev = prevShown.current
    prevShown.current = shownId
    if (shownId === null || prev !== null || !stacked) return
    resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [shownId, stacked])

  const jumpToResults = useCallback(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), [])
  const jumpToPicker = useCallback(() => pickerRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), [])

  /** 一局打完：清掉本局的棋子和组合，回到选棋子 */
  const newGame = useCallback(() => {
    setSpotted([])
    setGroupId(null)
    if (mode === 'custom') setCustom([])
    if (stacked) window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [mode, stacked, setSpotted, setGroupId, setCustom])

  const official = META.sources.find((s) => s.url.includes('game.gtimg.cn'))
  const lineup = META.sources.find((s) => s.url.includes('/comps/rank'))
  const ver = META.lineupScope?.authoritativeVersion
  // 数据超过一周没更新时温和提醒：热补后跑一次 scripts/update_data.sh 即可
  const dataAgeDays = useMemo(() => {
    const ts = Date.parse((META.lineupBuiltAt ?? '').replace(' ', 'T').replace(' +0800', '+08:00'))
    return Number.isNaN(ts) ? 0 : Math.max(0, Math.floor((Date.now() - ts) / 86_400_000))
  }, [])
  const scrollToTop = useCallback(() => window.scrollTo({ top: 0, behavior: 'smooth' }), [])

  const HEAD_COPY = {
    live: {
      title: '实时配阵',
      sub: `边点棋子边出推荐 · ${META.season}「${META.seasonName}」${ver ? ` · 权威评级 v${ver}` : ''} · 实时算契合度、羁绊与补牌`,
    },
    library: {
      title: '金铲铲阵容库',
      sub: `${META.season}「${META.seasonName}」 · 强度与热度分开看，版本最强和最热门一目了然`,
    },
    unlock: {
      title: '史密奇解锁器',
      sub: `只管解锁史密奇 · 9 级激活 ${W.unlockTraits} 个非专属羁绊，给出解锁板面与羁绊明细（娑娜 / 灵光在「合奏专精」）`,
    },
    hezou: {
      title: '合奏十七',
      sub: `本局合奏组推荐 · ${META.season}「${META.seasonName}」 · 10 级 + 7 费双核（娑娜、史密奇）`,
    },
  }[appMode]

  return (
    <div className="app">
      <header className="app-head">
        <div>
          <h1 className="brand">{HEAD_COPY.title}</h1>
          <p className="sub">{HEAD_COPY.sub}</p>
        </div>
        <div className="versions">
          {official ? (
            <span title={official.url}>
              官方数据 v{official.game_version} · {official.data_time?.slice(5, 16)}
            </span>
          ) : null}
          {lineup ? (
            <a
              className="ver-link"
              href={lineup.url}
              target="_blank"
              rel="noreferrer"
              title={`${lineup.url} · 当前版本高分段阵容评级`}
            >
              权威阵容 v{ver ?? lineup.game_version} · {META.lineupScope?.battleCount?.toLocaleString() ?? '-'} 局 ↗
            </a>
          ) : null}
          <span title={GROUPS.source.note}>
            合奏组 {GROUPS.groups.length} 组 · TFTClimb {GROUPS.source.patch}
          </span>
          {dataAgeDays >= 7 ? (
            <span className="stale" title="热补后运行 bash scripts/update_data.sh 可抓取最新阵容与战力">
              数据已 {dataAgeDays} 天未更新
            </span>
          ) : null}
        </div>
      </header>

      <nav className="app-modes" aria-label="工具模式">
        {(
          [
            ['live', '实时配阵', '点棋子出推荐'],
            ['library', '阵容库', '强度与热度榜'],
            ['unlock', '史密奇解锁器', '9 级 · 9 羁绊解锁板面'],
            ['hezou', '合奏专精', '本局合奏组配阵'],
          ] as const
        ).map(([key, label, hint]) => (
          <button
            key={key}
            type="button"
            className={appMode === key ? 'on' : ''}
            aria-current={appMode === key ? 'page' : undefined}
            onClick={() => setAppMode(key)}
          >
            <b>{label}</b>
            <span>{hint}</span>
          </button>
        ))}
      </nav>

      {appMode === 'hezou' ? (
      <main className="layout">
        <GroupFinder
          mode={mode}
          onModeChange={setMode}
          spotted={spotted}
          onToggleSpotted={toggleSpotted}
          onClearSpotted={clearSpotted}
          custom={custom}
          onToggleCustom={toggleCustom}
          onClearCustom={() => setCustom([])}
          onJumpToResults={jumpToResults}
          pickerRef={pickerRef}
        />
        <ResultPanel
          rec={rec}
          rootRef={resultsRef}
          group={group}
          isCustom={!groupMode}
          empty={empty}
          conflict={conflict}
          spotted={spotted}
          onRemoveSpotted={toggleSpotted}
          onClearSpotted={clearSpotted}
          uncertain={uncertain}
          onPickGroup={setGroupId}
          onReset={newGame}
          stage={stage}
          onStage={setStage}
          lingguangFull={lingguangFull}
          onLingguangFull={setLingguangFull}
          pending={pending}
        />
      </main>
      ) : (
        <main className="gen-layout">
          {appMode === 'library' ? (
            <CompLibrary />
          ) : appMode === 'unlock' ? (
            <UnlockTool hezouPool={pool} />
          ) : (
            <LiveDraft />
          )}
        </main>
      )}

      {/* 悬浮工具条：随时回到顶部；手机上结果在下方很远处，再加一个改选棋子 */}
      {appMode === 'hezou' && !empty && scrolled ? (
        <div className={`fab-group ${stacked ? '' : 'desktop'}`}>
          {stacked ? (
            <button type="button" className="fab" onClick={jumpToPicker}>
              改选棋子
            </button>
          ) : null}
          <button type="button" className="fab top-btn" onClick={scrollToTop} title="回到顶部" aria-label="回到顶部">
            ↑
          </button>
        </div>
      ) : null}
      {appMode !== 'hezou' && scrolled ? (
        <div className="fab-group desktop">
          <button type="button" className="fab top-btn" onClick={scrollToTop} title="回到顶部" aria-label="回到顶部">
            ↑
          </button>
        </div>
      ) : null}

      <footer className="app-foot">
        棋子 / 羁绊 / 装备数据来自腾讯官方接口（v{official?.game_version ?? '-'}），阵容评级、强度与出装攻略来自{' '}
        <a href="https://jcc.datatft.com/comps/rank" target="_blank" rel="noreferrer">
          金铲铲 DataTFT（jcc.datatft.com）
        </a>
        （v{ver ?? '-'}，{META.lineupScope?.battleCount?.toLocaleString() ?? '-'} 局），实战站位参考 dataj.cc 与算法补位，合奏专精攻略原文来自 DataTFT，合奏组合名单来自{' '}
        <a href={GROUPS.source.url} target="_blank" rel="noreferrer">
          TFTClimb
        </a>
        （{GROUPS.source.patch}{GROUPS.source.note ? `，${GROUPS.source.note}` : ''}）。推荐结果由本地搜索生成，仅供参考。
      </footer>
    </div>
  )
}
