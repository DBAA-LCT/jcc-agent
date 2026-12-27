import { useEffect, useState } from 'react'

export interface NavItem {
  id: string
  label: string
}

interface Props {
  items: NavItem[]
  /** 点击导航项时先做额外准备（比如展开折叠的运营节奏） */
  onBeforeJump?: (id: string) => void
}

/** 结果页吸顶快捷导航：长页面分区跳转，并随滚动高亮当前所在区块 */
export function SectionNav({ items, onBeforeJump }: Props) {
  const [active, setActive] = useState(items[0]?.id ?? '')

  useEffect(() => {
    let raf = 0
    const update = () => {
      raf = 0
      const threshold = 140
      let current = items[0]?.id ?? ''
      for (const it of items) {
        const el = document.getElementById(it.id)
        if (!el) continue
        const hidden = el.closest('details:not([open])')
        if (hidden) continue
        if (el.getBoundingClientRect().top <= threshold) current = it.id
      }
      setActive(current)
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll, { passive: true })
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [items])

  const jump = (id: string) => {
    onBeforeJump?.(id)
    setActive(id)
    requestAnimationFrame(() => {
      const el = document.getElementById(id)
      if (!el) return
      const y = el.getBoundingClientRect().top + window.scrollY - 76
      window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' })
    })
  }

  return (
    <nav className="section-nav" aria-label="结果分区">
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={active === it.id ? 'on' : ''}
          aria-current={active === it.id ? 'location' : undefined}
          onClick={() => jump(it.id)}
        >
          {it.label}
        </button>
      ))}
    </nav>
  )
}
