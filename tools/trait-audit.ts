/**
 * 审计解锁史密奇的口径：「激活至少 9 个非专属羁绊」是指
 *   (A) 场上出现 9 个不同的非专属羁绊，还是
 *   (B) 有 9 个非专属羁绊达到了档位。
 * 做法是把 DataTFT 上带史密奇的阵容拿来，两种数法各算一遍。
 * 用法：node tools/trait-audit.ts
 */
import { COMPS, SMEECH, SONA, UNITS, UNIT_BY_ID } from '../src/engine/dataset.ts'
import { MODEL } from '../src/engine/model.ts'

const m = MODEL
const name = (id: number): string => UNIT_BY_ID.get(id)?.name ?? `?${id}`

function audit(ids: number[]) {
  const idx = ids.map((id) => m.idxOf.get(id)).filter((i): i is number => i !== undefined)
  const counts = new Map<number, number>()
  for (const i of idx) for (const t of m.unitTraits[i]) counts.set(t, (counts.get(t) ?? 0) + 1)
  let distinct = 0
  let activated = 0
  const active: string[] = []
  const single: string[] = []
  for (const [t, c] of counts) {
    if (m.isUnique[t]) continue
    distinct++
    if (m.tierAt[t][c] > 0) {
      activated++
      active.push(`${m.traits[t].name}×${c}`)
    } else single.push(`${m.traits[t].name}×${c}`)
  }
  return { distinct, activated, active, single }
}

const rows = COMPS.map((c) => {
  const ids = c.champions.map((ch) => ch.id)
  const a = audit(ids)
  return {
    id: c.id,
    title: c.title,
    n: ids.length,
    smeech: ids.includes(SMEECH?.id ?? -1),
    sona: ids.includes(SONA?.id ?? -1),
    tier: c.tier,
    top4: (c.stats.grandmaster ?? c.stats.challenger)?.top4_rate_pct,
    ...a,
  }
})

const show = (r: (typeof rows)[number]) =>
  `${String(r.n).padStart(2)}人 ${r.smeech ? '史' : '  '} ${r.sona ? '娑' : '  '} | 不同非专属 ${String(r.distinct).padStart(2)} | 已达档 ${String(r.activated).padStart(2)} | ${r.tier} 前四 ${r.top4 ?? '-'}% | ${r.title}`

console.log('== 带史密奇的阵容 ==')
for (const r of rows.filter((x) => x.smeech)) console.log(show(r))
console.log('\n== 不带史密奇的阵容（对照）==')
for (const r of rows.filter((x) => !x.smeech)) console.log(show(r))

console.log('\n== 合奏十七：逐个羁绊 ==')
const anchor = rows.find((r) => r.title.includes('合奏十七'))
if (anchor) {
  console.log('达标档:', anchor.active.join('、'))
  console.log('未达档:', anchor.single.join('、') || '无')
  const c = COMPS.find((x) => x.id === anchor.id)!
  for (const ch of c.champions) {
    const i = m.idxOf.get(ch.id)!
    console.log(
      `  ${name(ch.id).padEnd(6, '　')} ${m.units[i].cost}费 | ` +
        m.unitTraits[i].map((t) => m.traits[t].name + (m.isUnique[t] ? '(专属)' : '')).join(' / '),
    )
  }
}

console.log('\n== 首档人数分布（非专属羁绊）==')
const hist: Record<number, number> = {}
for (let t = 0; t < m.t; t++) if (!m.isUnique[t]) {
  const first = TRAIT_FIRST(m.traits[t].key)
  hist[first] = (hist[first] ?? 0) + 1
}
console.log(JSON.stringify(hist))
console.log('棋子每人非专属羁绊数分布:', JSON.stringify(UNITS.reduce<Record<number, number>>((h, u) => {
  const i = m.idxOf.get(u.id)!
  const k = m.unitTraits[i].filter((t) => !m.isUnique[t]).length
  h[k] = (h[k] ?? 0) + 1
  return h
}, {})))

function TRAIT_FIRST(key: string): number {
  // 首档人数：找 tierAt 中第一个 >0 的计数
  const t = m.traitIdx.get(key)!
  for (let c = 1; c < m.tierAt[t].length; c++) if (m.tierAt[t][c] > 0) return c
  return -1
}
