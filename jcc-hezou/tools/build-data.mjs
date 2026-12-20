#!/usr/bin/env node
/**
 * Build the app's static data from the merged S19 dataset (data/*.json, produced by
 * scripts/build_dataset.py) into compact JSON bundles under src/data/.
 *
 * Usage: node tools/build-data.mjs
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dataDir = join(root, 'data')
const outDir = join(root, 'src', 'data')

const read = (name) => JSON.parse(readFileSync(join(dataDir, name), 'utf8'))
const write = (name, value) => {
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, name), JSON.stringify(value) + '\n')
  console.log(`wrote src/data/${name} (${(JSON.stringify(value).length / 1024).toFixed(1)} KB)`)
}
const firstNum = (arr) => (Array.isArray(arr) ? (arr.find((v) => typeof v === 'number') ?? null) : null)

const championsDoc = read('s19_champions.json')
const traitsDoc = read('s19_traits.json')
const itemsDoc = read('s19_items.json')
const lineupsDoc = read('s19_lineups.json')
const rulesDoc = read('s19_rules.json')

const roleKeyByName = Object.fromEntries(championsDoc.roles.map((r) => [r.name, r.key]))
const traitKeyByName = Object.fromEntries(traitsDoc.traits.map((t) => [t.name, t.key]))

// ---- units -------------------------------------------------------------------------
const units = championsDoc.champions.map((c) => ({
  id: c.id,
  key: c.key,
  name: c.name,
  nick: c.nickname || null,
  cost: c.cost,
  traits: c.trait_keys,
  role: c.role,
  roleKey: roleKeyByName[c.role] ?? '',
  range: c.stats?.range ?? 1,
  hp: firstNum(c.stats?.hp_by_star),
  ad: firstNum(c.stats?.ad_by_star),
  portrait: c.portrait,
  skillName: c.skill?.name ?? '',
  skillDesc: c.skill?.desc ?? '',
  recItems: (c.recommended_items ?? []).map((i) => i.id),
  unlock: c.unlock ?? null,
}))

// 娑娜登场时可选的客串乐队：每个选项让她获得对应羁绊
const sona = championsDoc.champions.find((c) => c.key === 'DA_Sona19')
const bands = (sona?.hero_augments ?? []).map((a) => {
  const name = a.name.replace(/[【】]/g, '')
  return { name, trait: traitKeyByName[name] ?? null, desc: a.desc }
})

// ---- traits -------------------------------------------------------------------------
// 官方接口里残留的旧文案与当前版本不符：S19 娑娜占一个人口，不是"不占用队伍栏位"
const fixSonaSlot = (s) => (s ?? '').replace(/娑娜不占用队伍栏位。/g, '娑娜占一个人口。')
const traits = traitsDoc.traits.map((t) => ({
  key: t.key,
  name: t.name,
  type: t.type,
  unique: Boolean(t.unique),
  intro: fixSonaSlot(t.intro),
  levels: (t.levels ?? []).map((l) => ({ count: l.count, desc: fixSonaSlot(l.desc ?? l.desc_datatft ?? '') })),
  colors: t.level_colors ?? {},
  image: t.image ?? '',
}))

// ---- items --------------------------------------------------------------------------
const slimItem = (i) => ({ id: i.id, name: i.name, nick: i.nickname || null, image: i.image ?? '', effect: i.effect ?? '' })
const items = [...itemsDoc.items, ...itemsDoc.official_only].map(slimItem)

// ---- comps --------------------------------------------------------------------------
const comps = lineupsDoc.lineups.map((l) => ({
  id: l.id,
  title: l.title,
  tier: l.tier,
  score: l.score,
  tags: l.tags ?? [],
  carry: l.carry,
  difficulty: l.difficulty_label ?? null,
  stats: l.stats ?? {},
  champions: (l.champions ?? []).map((c) => ({
    id: c.id,
    star: c.star ?? null,
    items: (c.items ?? []).map((i) => i.id),
  })),
  itemBuilds: (l.item_builds ?? []).map((b) => ({
    heroId: b.hero_id,
    builds: (b.builds ?? []).map((set) => set.map((i) => i.id)),
  })),
  strategy: l.strategy ?? {},
  codes: l.codes ?? {},
  links: l.links ?? {},
  // 阵容的必要棋子（DataTFT 统计口径）
  core: (l.conditions?.filterOptionResults ?? []).filter((f) => f.switchVal).map((f) => Number(f.id)),
  tips: (l.tips ?? []).map((t) => ({ desc: t.desc, time: t.time })),
  updateTime: l.update_time ?? null,
}))

// ---- rules & meta -------------------------------------------------------------------
const rules = {
  shopOdds: Object.fromEntries(
    (rulesDoc.shop_odds_pct ?? []).map((r) => [r.level, [r['1'], r['2'], r['3'], r['4'], r['5']]]),
  ),
  poolSize: rulesDoc.pool_size_by_cost ?? {},
}
const meta = {
  season: championsDoc.season,
  seasonName: championsDoc.season_name,
  builtAt: championsDoc.built_at,
  sources: championsDoc.sources,
  lineupBuiltAt: lineupsDoc.built_at,
  lineupScope: lineupsDoc.stats_scope ?? {},
}

// ---- 合奏组合 ------------------------------------------------------------------------
// 「合奏」每局随机挂到一组固定棋子上。国际服 Set 19 共 40 组（TFTClimb 速查表，19.2b），
// 页面已存档在 refs/tftclimb_collab/，groups.json 是从中解析出的英文名单。
// 国服与国际服的棋子费用逐个一致，这里按 英文名 -> 棋子 key 关联；国服若有出入可在页面里手动勾选。
const groupsDoc = JSON.parse(readFileSync(join(root, 'refs', 'tftclimb_collab', 'groups.json'), 'utf8'))
const EN_TO_KEY = {
  Taric: 'DA_Taric19',
  Camille: 'DA_Camille19',
  Ezreal: 'DA_Ezreal19',
  Senna: 'DA_Senna19',
  Tibbers: 'DA_Tibbers19',
  'Dr. Mundo': 'DA_DrMundo19',
  Gnar: 'DA_Gnar19',
  Nasus: 'DA_Nasus19',
  Shyvana: 'DA_Shyvana19',
  Yuumi: 'DA_Yuumi19',
  Kennen: 'DA_Kennen19',
  Sett: 'DA_Sett19',
  Karthus: 'DA_Karthus19',
  Bard: 'DA_Bard19',
  Evelynn: 'DA_Evelynn19',
  'Twisted Fate': 'DA_TwistedFate19',
  Lillia: 'DA_Lillia19',
  Braum: 'DA_Braum19',
  Aurora: 'DA_Aurora19',
  Kayn: 'DA_Kayn19',
  'Renata Glasc': 'DA_RenataGlasc19',
  Gragas: 'DA_Gragas19',
  Amumu: 'DA_Amumu19',
  Varus: 'DA_Varus19',
  Illaoi: 'DA_Illaoi19',
  Graves: 'DA_Graves19',
  Elise: 'DA_Elise19',
  Malzahar: 'DA_Malzahar19',
  Jhin: 'DA_Jhin19',
  Yunara: 'DA_Yunara19',
  Qiyana: 'DA_Qiyana19',
  Xayah: 'DA_Xayah19',
  Locke: 'DA_Locke19',
  'Nunu & Willump': 'DA_Nunu19',
  Syndra: 'DA_Syndra19',
  Vladimir: 'DA_Vladimir19',
  Zoe: 'DA_Zoe19',
  Draven: 'DA_Draven19',
  Jinx: 'DA_Jinx19',
  Katarina: 'DA_Katarina19',
  Lux: 'DA_Lux19',
  Renekton: 'DA_Renekton19',
  "K'Sante": 'DA_KSante19',
  Rell: 'DA_Rell19',
  Briar: 'DA_Briar19',
  Mel: 'DA_Mel19',
  Garen: 'DA_Garen19',
  Vi: 'DA_Vi19',
  Zeri: 'DA_Zeri19',
  Ahri: 'DA_Ahri19',
  Galio: 'DA_Galio19',
  Yorick: 'DA_Yorick19',
  Vayne: 'DA_Vayne19',
  'Miss Fortune': 'DA_MissFortune19',
  Yone: 'DA_Yone19',
}
const unitByKey = Object.fromEntries(units.map((u) => [u.key, u]))
const decode = (s) => s.replace(/&amp;/g, '&')
const groupsData = {
  source: {
    name: 'TFTClimb · Collab: every group (Set 19)',
    url: 'https://www.tftclimb.com/en/cheatsheet/tft-collab',
    patch: '19.2b',
    fetchedAt: '2026-12-19',
    note: '国际服数据；国服如有出入，切到「手动勾选」自己勾选本局的合奏棋子',
  },
  groups: groupsDoc.map((g) => ({ id: g.id, units: g.members.map((m) => unitByKey[EN_TO_KEY[decode(m.en)]]?.id ?? 0) })),
  // 可能成为合奏的全部棋子：按费用、id 排序
  candidates: [],
}
const candidateSet = new Set(groupsData.groups.flatMap((g) => g.units))
const costMismatch = []
for (const g of groupsDoc) {
  for (const m of g.members) {
    const u = unitByKey[EN_TO_KEY[decode(m.en)]]
    if (!u) continue
    if (u.cost !== m.cost) costMismatch.push(`${m.en}: tftclimb ${m.cost}费 vs 国服 ${u.cost}费`)
  }
}
groupsData.candidates = units.filter((u) => candidateSet.has(u.id)).sort((a, b) => a.cost - b.cost || a.id - b.id).map((u) => u.id)

// ---- validation ---------------------------------------------------------------------
const problems = []
const traitKeys = new Set(traits.map((t) => t.key))
const unitIds = new Set(units.map((u) => u.id))
const usedKeys = new Set()
for (const g of groupsDoc) {
  for (const m of g.members) {
    const key = EN_TO_KEY[decode(m.en)]
    if (!key) problems.push(`collab group ${g.id}: no key mapping for "${m.en}"`)
    else usedKeys.add(key)
  }
}
for (const [en, key] of Object.entries(EN_TO_KEY)) if (!usedKeys.has(key)) problems.push(`collab mapping "${en}" is never used`)
for (const g of groupsData.groups) for (const id of g.units) if (!unitIds.has(id)) problems.push(`collab group ${g.id}: unknown champion`)
for (const cost of costMismatch) problems.push(`collab cost mismatch ${cost}`)
const itemIds = new Set(items.map((i) => i.id))
for (const u of units) {
  for (const t of u.traits) if (!traitKeys.has(t)) problems.push(`unit ${u.name}: unknown trait ${t}`)
  for (const i of u.recItems) if (!itemIds.has(i)) problems.push(`unit ${u.name}: unknown item ${i}`)
}
for (const b of bands) if (!b.trait) problems.push(`band ${b.name}: trait key not resolved`)
for (const c of comps) {
  for (const ch of c.champions) {
    if (!unitIds.has(ch.id)) problems.push(`comp ${c.title}: unknown champion ${ch.id}`)
    for (const i of ch.items) if (!itemIds.has(i)) problems.push(`comp ${c.title}: unknown item ${i}`)
  }
  for (const b of c.itemBuilds) for (const set of b.builds) for (const i of set) if (!itemIds.has(i)) problems.push(`comp ${c.title}: unknown item ${i}`)
}
if (problems.length) {
  console.warn(`WARNING: ${problems.length} unresolved references:`)
  for (const p of problems.slice(0, 40)) console.warn('  ' + p)
}

write('units.json', units)
write('traits.json', traits)
write('items.json', items)
write('bands.json', bands)
write('comps.json', comps)
write('rules.json', rules)
write('meta.json', meta)
write('groups.json', groupsData)

const byCost = {}
for (const u of units) byCost[u.cost] = (byCost[u.cost] ?? 0) + 1
const groupSizes = {}
for (const g of groupsData.groups) groupSizes[g.units.length] = (groupSizes[g.units.length] ?? 0) + 1
console.log(
  `\nsummary: ${units.length} units ${JSON.stringify(byCost)}, ${traits.length} traits (${traits.filter((t) => t.unique).length} unique), ` +
    `${items.length} items, ${bands.length} bands, ${comps.length} comps; ${groupsData.groups.length} collab groups ` +
    `${JSON.stringify(groupSizes)} with ${groupsData.candidates.length} candidate units; ${problems.length} unresolved refs`,
)
