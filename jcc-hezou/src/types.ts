// ---- 静态数据（由 tools/build-data.mjs 生成）---------------------------------------

export interface Unit {
  id: number
  key: string
  name: string
  nick: string | null
  cost: number
  traits: string[]
  role: string
  roleKey: string
  range: number
  hp: number | null
  ad: number | null
  portrait: string
  skillName: string
  skillDesc: string
  recItems: number[]
  unlock: string | null
}

export interface TraitLevel {
  count: number
  desc: string
}

export interface Trait {
  key: string
  name: string
  type: 'race' | 'job'
  unique: boolean
  intro: string
  levels: TraitLevel[]
  /** 档位 -> 颜色档：1 铜 2 银 3 金 4 棱彩 5 专属 */
  colors: Record<string, number>
  image: string
}

export interface Item {
  id: number
  name: string
  nick: string | null
  image: string
  effect: string
}

/** 娑娜登场时可选的客串乐队 */
export interface Band {
  name: string
  trait: string | null
  desc: string
}

export interface CompStat {
  tier: string
  score: number
  play_rate_pct: number
  top4_rate_pct: number
  win_rate_pct: number
  avg_place: number
}

export interface Comp {
  id: number
  title: string
  tier: string
  score: number
  tags: string[]
  carry: string
  difficulty: string | null
  stats: { grandmaster?: CompStat; challenger?: CompStat }
  champions: { id: number; star: number | null; items: number[] }[]
  itemBuilds: { heroId: number; builds: number[][] }[]
  strategy: { core?: string; open?: string; earlyDesc?: string; midDesc?: string; finalDesc?: string }
  codes: { jcc?: string | null; tft?: string | null }
  links: { team_builder?: string; datatft_page?: string; dataj_page?: string }
  /** 阵容的必要棋子 */
  core: number[]
  tips: { desc: string; time: string }[]
  updateTime: string | null
  /** 实战站位（继承 dataj.cc 阵容详情、缺失棋子自动补位，row 0~3 / col 0~6） */
  positions?: { id: number; row: 0 | 1 | 2 | 3; col: number }[]
  /** 该阵容的实战样本局数 */
  sampleCount?: number
  /** 权威羁绊列表 */
  traits?: string[]
}

export interface Rules {
  shopOdds: Record<string, number[]>
  poolSize: Record<string, number>
}

export interface Meta {
  season: string
  seasonName: string
  builtAt: string
  sources: { name: string; url: string; game_version?: string; data_time?: string }[]
  lineupBuiltAt: string
  lineupScope: {
    tier_lists?: Record<string, { games: number; lineups: number }>
    time_window_days?: number
    /** 权威阵容榜版本（jcc.datatft.com） */
    authoritativeVersion?: string
    /** 权威榜样本局数 */
    battleCount?: number
    /** 权威阵容榜来源名 */
    lineupSource?: string
  }
}

/** 本赛季固定的合奏组合之一：每局随机一组棋子获得「合奏」，开局即可在商店里看到 */
export interface HezouGroup {
  id: number
  units: number[]
}

export interface GroupsData {
  source: { name: string; url: string; patch: string; fetchedAt: string; note: string }
  groups: HezouGroup[]
  /** 可能成为合奏的全部棋子（其余棋子本赛季不会被分到合奏） */
  candidates: number[]
}

// ---- 推荐结果 -----------------------------------------------------------------------

export type StageKey = 'lv9pre' | 'lv9' | 'lv10'
export type BoardRow = 'front' | 'back'
export type BoardRole = '主C' | '副C' | '主坦' | '功能'
/** 棋子为什么在这套阵容里 */
export type BoardOrigin = 'fixed' | 'guide' | 'hezou' | 'fill'

export interface BoardUnit {
  id: number
  row: BoardRow
  role: BoardRole
  /** fixed：攻略阵容的固定棋子；guide：攻略阵容里的骨架；hezou：本局合奏子；fill：只为凑羁绊 */
  origin: BoardOrigin
  items: number[]
  /** 本局带「合奏」羁绊 */
  hezou: boolean
}

export interface BoardTraitState {
  key: string
  count: number
  /** 已达到的档位数（0 = 未激活） */
  tier: number
  /** 按星级和计档的羁绊（K/DA）：count 是棋子数，档位按每人 2 星折算 */
  star: boolean
}

export interface Board {
  stage: StageKey
  level: number
  units: BoardUnit[]
  traits: BoardTraitState[]
  /** 场上出现的非专属羁绊数量（去重） */
  nonUniqueCount: number
  /** 激活的非专属羁绊数量（含合奏；K/DA 按 2 星棋子计） */
  activatedCount: number
  /** 其中不含合奏、也不靠 K/DA 升星的：棋子全 1 星也激活的羁绊数，解锁史密奇看这个 */
  baseActivated: number
  hezouCount: number
  frontCount: number
  /** 娑娜所选乐队的羁绊 key */
  band: string | null
  /** 有羁绊（K/DA）按星级和计档，要棋子升到 2 星才算激活 */
  needsTwoStar: boolean
  score: number
}

export interface BandChoice {
  recommended: string
  reason: string
  ranking: { trait: string; name: string; gain: number }[]
}

export interface Alternative {
  compId: number
  fit: number
  overlap: number[]
  /** 战力分与评级（S/A/B/C/D 取 jcc.datatft.com 当前版本评级，同档内按实战数据细分） */
  power: number
  tier: string
  lowSample: boolean
}

/** 9 级解锁板面的搜索结果摘要 */
export interface UnlockInfo {
  /** 板面带上的本局合奏子个数 */
  hezou: number
  /** 激活的非专属羁绊数 */
  active: number
  /** 不靠 K/DA 升星就够 9 个：棋子全是 1 星也能解锁 */
  starFree: boolean
  /** 没找到带合奏子的板面，用的是通用解锁板面 */
  fallback: boolean
}

export interface Recommendation {
  playable: boolean
  warnings: string[]
  hints: string[]
  boards: Partial<Record<StageKey, Board>>
  band: BandChoice | null
  alternatives: Alternative[]
  /**
   * 与 10 级板面共用棋子最多的现成阵容。阵容码由游戏服务器生成、本地拼不出来，
   * 想把推荐导回游戏时用它带的码。
   */
  nearest: { compId: number; shared: number; total: number } | null
  /** 解锁板面带了几个合奏子（playable 时才有） */
  unlock: UnlockInfo | null
  pool: {
    ids: number[]
    frontCount: number
    avgTopCost: number
    sharedTraits: { key: string; name: string; count: number }[]
    /** 池中需要先满足条件才会进商店的棋子 */
    locked: { id: number; name: string; unlock: string }[]
  }
}
