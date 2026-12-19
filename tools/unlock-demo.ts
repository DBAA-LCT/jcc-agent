/**
 * 解锁板面搜索的试跑与校验：
 *   1. Mobalytics 攻略里 6 个已知能解锁的板面，按本项目的口径必须都算出 ≥9 个激活羁绊
 *   2. 40 个合奏组各跑一遍，看带上几个合奏子、耗时多少
 * 用法：node tools/unlock-demo.ts [--quiet]
 */
import { ANCHOR_COMP, GROUPS, SMEECH, SONA, UNIT_BY_ID } from '../src/engine/dataset.ts'
import { MODEL } from '../src/engine/model.ts'
import { countActive, searchUnlockBoard } from '../src/engine/unlock.ts'

const m = MODEL
const byKey = (keys: string[]): number[] =>
  keys.map((k) => m.idxOf.get(m.units.find((u) => u.key === `DA_${k}19`)?.id ?? -1) ?? -1).filter((i) => i >= 0)
const names = (idx: number[]) => idx.map((i) => m.units[i].name).join('、')

console.log('== 校验：已知解锁板面（Mobalytics）==')
const known: [string, string[]][] = [
  ['Blood and Thunder', ['Vladimir', 'Mel', 'Bard', 'Galio', 'KSante', 'Swain', 'Nasus', 'Locke', 'Olaf']],
  ['Classical Carnage', ['Vladimir', 'Jhin', 'Thresh', 'Mel', 'Galio', 'KSante', 'Lucian', 'Nasus', 'Senna']],
  ['Ricochet Riffs', ['Vladimir', 'Vayne', 'Pyke', 'Mel', 'Yone', 'Galio', 'Swain', 'Samira', 'Bard']],
  ['Nine at the Disco', ['Galio', 'Illaoi', 'Jax', 'KSante', 'Lucian', 'Bard', 'Senna', 'Yuumi', 'Mel']],
  ["Ahri's Groove", ['Ahri', 'Garen', 'Mel', 'Leona', 'Galio', 'KSante', 'Swain', 'Lucian', 'Neeko']],
]
let ok = true
for (const [title, keys] of known) {
  const idx = byKey(keys)
  const active = countActive(m, idx)
  if (active < 9 || idx.length !== 9) ok = false
  console.log(` ${active >= 9 ? '✓' : '✗'} ${title.padEnd(20)} ${idx.length} 人 | 激活 ${active}`)
}
const anchor = ANCHOR_COMP.champions.map((ch) => m.idxOf.get(ch.id) ?? -1).filter((i) => i >= 0)
console.log(` ${countActive(m, anchor) >= 9 ? '✓' : '✗'} ${'合奏十七 娑娜(攻略)'.padEnd(18)} ${anchor.length} 人 | 激活 ${countActive(m, anchor)}`)
const pre = anchor.filter((i) => i !== m.smeechIdx && i !== m.sonaIdx)
console.log(`   攻略阵容去掉两个 7 费: ${pre.length} 人 | 激活 ${countActive(m, pre)}`)

// 攻略主力：合奏十七里除两个 7 费以外的棋子
const guide = anchor.filter((i) => i !== m.smeechIdx && i !== m.sonaIdx)
console.log('\n攻略主力:', names(guide))

console.log('\n== 40 个合奏组 ==')
const quiet = process.argv.includes('--quiet')
const stats: Record<string, number> = {}
let worst = 0
let total = 0
let nodes = 0
for (const g of GROUPS.groups) {
  const pool = g.units.map((id) => m.idxOf.get(id) ?? -1).filter((i) => i >= 0)
  const t0 = performance.now()
  const r = searchUnlockBoard(m, pool, guide)
  const ms = performance.now() - t0
  worst = Math.max(worst, ms)
  total += ms
  const key = `${r.hezou}${r.fallback ? 'f' : ''}`
  stats[key] = (stats[key] ?? 0) + 1
  nodes += r.nodes
  if (!quiet) console.log(`#${String(g.id).padStart(2)} 合奏子 ${r.hezou} | 激活 ${r.active} | ${ms.toFixed(0).padStart(4)}ms | ${String(r.nodes).padStart(9)} 节点${r.fallback ? ' | 标准板面' : ''} | ${names(r.units)}`)
}
console.log('合奏子数分布（f=标准板面）:', JSON.stringify(stats))
console.log(`最慢一组 ${worst.toFixed(0)}ms，40 组合计 ${total.toFixed(0)}ms / ${nodes} 节点`)
console.log(ok ? '已知板面校验通过' : '已知板面校验失败')
