import { ITEM_BY_ID, TRAIT_BY_KEY, UNIT_BY_ID } from '../engine/dataset.ts'
import { costClass } from '../lib/ui.ts'
import type { Board, BoardRole, BoardUnit, Item } from '../types.ts'
import { UnitAvatar } from './UnitAvatar.tsx'

const ROLE_CLASS: Record<BoardRole, string> = { 主C: 'c', 副C: 's', 主坦: 't', 功能: 'f' }
/** 阵容里的排列：主 C、副 C、主坦排前面 */
const ROLE_RANK: Record<BoardRole, number> = { 主C: 0, 副C: 1, 主坦: 2, 功能: 3 }

export function ItemIcon({ item, size = 20 }: { item: Item; size?: number }) {
  return (
    <span className="item" style={{ width: size, height: size }} title={`${item.name}${item.nick ? `（${item.nick}）` : ''}：${item.effect}`}>
      {item.image ? <img src={item.image} alt={item.name} loading="lazy" referrerPolicy="no-referrer" /> : <span>{item.name.slice(0, 1)}</span>}
    </span>
  )
}

const itemsOf = (bu: BoardUnit): Item[] => bu.items.map((id) => ITEM_BY_ID.get(id)).filter((i): i is Item => i !== undefined)
/** 装备显示名：有俗称用俗称（羊刀、血手），全称放在悬浮提示里 */
const shortName = (it: Item): string => it.nick ?? it.name

/** 阵容：一行棋子卡（头像 + 名字 + 装备图标），不画站位；其余棋子用前排/后排标签标位置 */
export function LineupView({ board }: { board: Board }) {
  const units = [...board.units].sort((a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role])
  return (
    <div className="lineup">
      {units.map((bu) => {
        const u = UNIT_BY_ID.get(bu.id)
        if (!u) return null
        const key = bu.role !== '功能'
        const traits = u.traits.map((k) => TRAIT_BY_KEY.get(k)?.name ?? k).join(' / ')
        return (
          <div
            key={bu.id}
            className={`lu ${costClass(u.cost)} role-${ROLE_CLASS[bu.role]} ${bu.hezou ? 'is-hezou' : ''}`}
            title={`${u.name} · ${u.cost}费 · ${traits}${u.unlock ? `\n解锁：${u.unlock}` : ''}`}
          >
            <span className={`lu-tag ${key ? '' : 'ghost'}`}>{key ? bu.role : bu.row === 'front' ? '前排' : '后排'}</span>
            {/* 来源标记：固定棋子总标；攻略阵容里的棋子只在解锁板面上标，用来看它和主力阵容重合多少 */}
            {bu.origin === 'fixed' ? <span className="lu-origin fixed">固定</span> : null}
            {bu.origin === 'guide' && board.stage === 'lv9pre' ? <span className="lu-origin">攻略</span> : null}
            {bu.hezou ? <span className="lu-hezou">合奏</span> : null}
            <UnitAvatar unit={u} size={60} />
            <span className={`lu-name${u.name.length > 6 ? ' long' : ''}`}>{u.name}</span>
            {bu.free ? <span className="tag-free">不占人口</span> : null}
            <span className="lu-items">
              {itemsOf(bu).map((it) => (
                <ItemIcon key={it.id} item={it} />
              ))}
            </span>
          </div>
        )
      })}
    </div>
  )
}

/** 装备：主 C、副 C、主坦的成装（按这个顺序），图标 + 装备名 */
export function GearList({ board }: { board: Board }) {
  const rows = board.units
    .filter((bu) => bu.role !== '功能' && bu.items.length > 0)
    .sort((a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role])
  if (rows.length === 0) return null
  return (
    <div className="gear">
      {rows.map((bu) => {
        const u = UNIT_BY_ID.get(bu.id)
        if (!u) return null
        return (
          <div key={bu.id} className={`gear-row ${costClass(u.cost)} role-${ROLE_CLASS[bu.role]}`}>
            <span className="lu-tag">{bu.role}</span>
            <UnitAvatar unit={u} size={28} />
            <b className="gear-unit">{u.name}</b>
            <span className="gear-items">
              {itemsOf(bu).map((it) => (
                <span key={it.id} className="gear-item" title={`${it.name}：${it.effect}`}>
                  <ItemIcon item={it} size={22} />
                  {shortName(it)}
                </span>
              ))}
            </span>
          </div>
        )
      })}
    </div>
  )
}
