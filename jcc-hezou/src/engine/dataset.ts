// 静态数据入口：所有 JSON 都由 tools/build-data.mjs 生成，这里是唯一读取它们的地方。
import unitsJson from '../data/units.json' with { type: 'json' }
import traitsJson from '../data/traits.json' with { type: 'json' }
import itemsJson from '../data/items.json' with { type: 'json' }
import bandsJson from '../data/bands.json' with { type: 'json' }
import compsJson from '../data/comps.json' with { type: 'json' }
import anchorJson from '../data/anchor.json' with { type: 'json' }
import rulesJson from '../data/rules.json' with { type: 'json' }
import metaJson from '../data/meta.json' with { type: 'json' }
import groupsJson from '../data/groups.json' with { type: 'json' }
import type { Band, Comp, GroupsData, Item, Meta, Rules, Trait, Unit } from '../types.ts'

export const UNITS = unitsJson as unknown as Unit[]
export const UNIT_BY_ID = new Map(UNITS.map((u) => [u.id, u]))
export const TRAITS = traitsJson as unknown as Trait[]
export const TRAIT_BY_KEY = new Map(TRAITS.map((t) => [t.key, t]))
export const ITEMS = itemsJson as unknown as Item[]
export const ITEM_BY_ID = new Map(ITEMS.map((i) => [i.id, i]))
export const BANDS = bandsJson as unknown as Band[]
export const COMPS = compsJson as unknown as Comp[]
export const RULES = rulesJson as unknown as Rules
export const META = metaJson as unknown as Meta
/** 本赛季全部合奏组合（国际服 40 组，每组 5~6 人） */
export const GROUPS = groupsJson as unknown as GroupsData
/** 可能成为合奏的棋子（其余棋子本赛季不会被分到合奏） */
export const HEZOU_CANDIDATES = GROUPS.candidates

export const HEZOU_TRAIT = 'DA_Collab19'
export const SONA = UNITS.find((u) => u.key === 'DA_Sona19')
export const SMEECH = UNITS.find((u) => u.key === 'DA_Smeech19')
/** 合奏专精的攻略锚点「合奏十七 娑娜」：与通用权威阵容榜分开，保证合奏线固定骨架与攻略原文不变 */
export const ANCHOR_COMP = anchorJson as unknown as Comp
