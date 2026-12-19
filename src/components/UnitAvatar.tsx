import { useState } from 'react'
import type { Unit } from '../types.ts'
import { costClass } from '../lib/ui.ts'

interface Props {
  unit: Unit
  size?: number
  className?: string
  /** 额外悬浮提示 */
  title?: string
}

/** 棋子头像：直连 DataTFT 图床，加载失败时退回首字占位 */
export function UnitAvatar({ unit, size = 44, className = '', title }: Props) {
  const [broken, setBroken] = useState(false)
  return (
    <span
      className={`avatar ${costClass(unit.cost)} ${className}`}
      style={{ width: size, height: size }}
      title={title ?? unit.name}
    >
      {broken ? (
        <span className="avatar-fallback">{unit.name.slice(0, 1)}</span>
      ) : (
        <img src={unit.portrait} alt={unit.name} loading="lazy" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
      )}
    </span>
  )
}
