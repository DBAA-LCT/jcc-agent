import { SMEECH, SONA } from '../engine/dataset.ts'
import { costClass } from '../lib/ui.ts'
import { UnitAvatar } from './UnitAvatar.tsx'

/** 解锁条件：史密奇 = 9 级 + 激活 9 个非专属羁绊；娑娜 = 10 级 + 灵光一闪 20 次（官方原文在悬浮提示里） */
export function UnlockChecklist() {
  const conds = [
    { unit: SMEECH ?? null, rule: '9 级 + 激活 9 个非专属羁绊' },
    { unit: SONA ?? null, rule: '10 级 + 灵光一闪 20 次' },
  ]
  return (
    <div className="conds">
      {conds.map((c) =>
        c.unit ? (
          <div key={c.unit.id} className={`cond ${costClass(c.unit.cost)}`} title={`官方解锁条件：${c.unit.unlock ?? '-'}`}>
            <UnitAvatar unit={c.unit} size={30} />
            <span>
              <b className="cond-name">{c.unit.name}</b>
              {c.rule}
            </span>
          </div>
        ) : null,
      )}
    </div>
  )
}
