#!/usr/bin/env node
/**
 * 引擎演示 / 调参脚本（Node >= 23.6 可直接运行 TS）
 *   node tools/engine-demo.ts                  默认跑几组真实合奏组合的完整输出
 *   node tools/engine-demo.ts --group 3 25     指定合奏组合编号
 *   node tools/engine-demo.ts --all            全部组合的紧凑对照表
 *   node tools/engine-demo.ts 盖伦 阿狸 ...     自定义池子（按名字）
 */
import { ANCHOR_COMP, GROUPS, ITEM_BY_ID, TRAIT_BY_KEY, UNITS, UNIT_BY_ID } from '../src/engine/dataset.ts'
import { MODEL } from '../src/engine/model.ts'
import { recommend } from '../src/engine/recommend.ts'
import { STAGES } from '../src/engine/weights.ts'
import type { Board } from '../src/types.ts'

const DEFAULT_GROUPS = [25, 3, 15, 40, 1]

interface Case {
  label: string
  names: string[]
}

function idOf(name: string): number {
  const u = UNITS.find((x) => x.name === name || x.nick === name || x.name.startsWith(name))
  if (!u) throw new Error(`unknown unit: ${name}`)
  return u.id
}

function fmtItems(ids: number[]): string {
  return ids.length ? `[${ids.map((i) => ITEM_BY_ID.get(i)?.nick ?? ITEM_BY_ID.get(i)?.name ?? i).join(' ')}]` : ''
}

function fmtUnit(bu: { id: number; role: string; hezou: boolean; items: number[] }, items = true): string {
  const u = UNIT_BY_ID.get(bu.id)
  const originTag: Record<string, string> = { fixed: '固定', guide: '攻略', hezou: '本局' }
  const tags = [bu.role !== '功能' ? bu.role : '', bu.hezou ? '合奏' : '', originTag[(bu as { origin?: string }).origin ?? ''] ?? '']
    .filter(Boolean)
    .map((t) => `(${t})`)
    .join('')
  return `${u?.name ?? bu.id}${tags}${items ? fmtItems(bu.items) : ''}`
}

function traitLine(board: Board): string {
  return board.traits
    .filter((t) => t.key !== 'DA_Collab19')
    .map((t) => {
      const tr = TRAIT_BY_KEY.get(t.key)
      const star = tr ? MODEL.isStar[MODEL.traitIdx.get(t.key)!] === 1 : false
      const bps = tr?.levels.map((l) => l.count).join('/') ?? ''
      const mark = t.tier > 0 ? '✓' : '·'
      return `${mark}${tr?.name}${tr?.unique ? '✱' : ` ${star ? `${t.count}人=${t.count * 2}星` : `${t.count}/${bps}`}`}`
    })
    .join(' | ')
}

function printBoard(board: Board): void {
  const stage = STAGES.find((s) => s.key === board.stage)
  const hezouTier = board.traits.find((t) => t.key === 'DA_Collab19')
  console.log(
    `\n[${stage?.title}] 非专属羁绊 ${board.nonUniqueCount}（已激活 ${board.activatedCount}） · 合奏 ${board.hezouCount}${hezouTier ? ` 档${hezouTier.tier}` : ''} · 前排 ${board.frontCount} · 乐队 ${board.band ?? '-'} · 评分 ${board.score.toFixed(2)}`,
  )
  console.log(`  前排: ${board.units.filter((u) => u.row === 'front').map((u) => fmtUnit(u)).join('  ')}`)
  console.log(`  后排: ${board.units.filter((u) => u.row === 'back').map((u) => fmtUnit(u)).join('  ')}`)
  console.log(`  羁绊: ${traitLine(board)}`)
}

/** 板面上重复出现的棋子数（应为 0） */
const dup = (rec: ReturnType<typeof recommend>): number =>
  Object.values(rec.boards).reduce((n, b) => n + b.units.length - new Set(b.units.map((u) => u.id)).size, 0)
const statPre = (b?: Board) => (b ? `${b.activatedCount}(${b.hezouCount})${b.needsTwoStar ? '★' : ''}` : '-')
/** 单行摘要：激活(合奏)[攻略阵容里的棋子数] */
const ANCHOR_IDS = new Set(ANCHOR_COMP.champions.map((c) => c.id))
const stat = (b?: Board) =>
  b ? `${b.activatedCount}(${b.hezouCount})[${b.units.filter((u) => ANCHOR_IDS.has(u.id)).length}]` : '-'
const name = (id: number): string => UNIT_BY_ID.get(id)?.name ?? String(id)

function runFull(c: Case): void {
  const ids = c.names.map(idOf)
  const t0 = performance.now()
  const rec = recommend(ids)
  const ms = performance.now() - t0
  console.log('\n' + '='.repeat(110))
  console.log(`${c.label} · 合奏组: ${c.names.join(' ')}  →  ${rec.playable ? '可玩' : '不可玩'}  (${ms.toFixed(0)} ms)`)
  for (const w of rec.warnings) console.log(`  ⚠ ${w}`)
  for (const h of rec.hints) console.log(`  💡 ${h}`)
  if (rec.unlock) {
    const star = rec.unlock.starFree ? '，不靠 K/DA 升星' : '，K/DA 要有一个 2 星'
    console.log(`  解锁板面: 带 ${rec.unlock.hezou} 个合奏子，激活 ${rec.unlock.active} 个非专属羁绊${star}${rec.unlock.fallback ? '（通用板面）' : ''}`)
  }
  for (const s of STAGES) {
    const b = rec.boards[s.key]
    if (b) printBoard(b)
  }
  // 攻略阵容里本局没上场的棋子
  for (const key of ['lv9', 'lv10'] as const) {
    const b = rec.boards[key]
    if (!b) continue
    const on = new Set(b.units.map((u) => u.id))
    const out = ANCHOR_COMP.champions.map((c) => c.id).filter((id) => !on.has(id)).map(name)
    console.log(`  ${STAGES.find((x) => x.key === key)!.title} 攻略阵容未上场: ${out.join('、') || '无'}`)
  }
  if (rec.band) {
    console.log(`\n乐队推荐: ${rec.band.ranking[0].name} — ${rec.band.reason}`)
    console.log(`  收益排序: ${rec.band.ranking.map((r) => `${r.name} +${r.gain.toFixed(2)}`).join('  ')}`)
  }
  console.log(`备选阵容: ${rec.alternatives.slice(0, 3).map((a) => `${a.compId}(fit ${a.fit.toFixed(1)})`).join('  ')}`)
}

function runAll(): void {
  console.log(`model: ${MODEL.n} units, ${MODEL.t} traits; ${GROUPS.groups.length} groups`)
  console.log('组 | 成员 | 9级前 激活(合奏) | 9级 激活(合奏)[攻略n] | 10级 激活(合奏)[攻略n] | 乐队 | 解锁板面(攻略n)')
  const t0 = performance.now()
  let fails = 0
  let minHezou = 9
  let starFree = 0
  for (const g of GROUPS.groups) {
    const names = g.units.map((id) => UNIT_BY_ID.get(id)?.name ?? String(id))
    const rec = recommend(g.units)
    if (rec.unlock?.starFree) starFree++
    const b10 = rec.boards.lv10
    const pre = rec.boards.lv9pre
    const bad = !pre || !rec.boards.lv9 || !b10 || pre.activatedCount < 9 || dup(rec) > 0
    if (bad) fails++
    minHezou = Math.min(minHezou, rec.unlock?.hezou ?? 0)
    console.log(
      `${String(g.id).padStart(2)} | ${names.join(' ')} | ${statPre(pre)}[${pre ? pre.units.filter((u) => ANCHOR_IDS.has(u.id)).length : 0}] | ${stat(rec.boards.lv9)} | ${stat(b10)} | ${rec.band?.ranking[0].name ?? '-'} | ${pre ? pre.units.map((u) => fmtUnit(u, false)).join(' ') : '-'}${bad ? '  ✗' : ''}`,
    )
  }
  console.log(`\n${GROUPS.groups.length} groups in ${(performance.now() - t0).toFixed(0)} ms, ${fails} failing basic constraints, min hezou on unlock board ${minHezou}, star-free unlock boards ${starFree}`)
}

const args = process.argv.slice(2)
const groupCase = (n: number): Case => {
  const g = GROUPS.groups.find((x) => x.id === n)
  if (!g) throw new Error(`no group #${n}`)
  return { label: `第 ${n} 组`, names: g.units.map((id) => UNIT_BY_ID.get(id)?.name ?? String(id)) }
}

if (args[0] === '--all') runAll()
else if (args[0] === '--group') (args.slice(1).map(Number).filter((n) => n > 0).length ? args.slice(1).map(Number) : DEFAULT_GROUPS).forEach((n) => runFull(groupCase(n)))
else if (args.length) runFull({ label: '自定义', names: args })
else DEFAULT_GROUPS.forEach((n) => runFull(groupCase(n)))
