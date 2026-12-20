import { useEffect, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'

/**
 * 存到 localStorage 的状态。sanitize 用来丢弃过期或被手改坏的存档，返回 null 表示回退到初始值。
 */
export function usePersistedState<T>(
  key: string,
  initial: T,
  sanitize?: (value: unknown) => T | null,
): [T, Dispatch<SetStateAction<T>>] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key)
      if (raw === null) return initial
      const parsed: unknown = JSON.parse(raw)
      if (!sanitize) return parsed as T
      return sanitize(parsed) ?? initial
    } catch {
      return initial
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem(key, JSON.stringify(value))
    } catch {
      // 隐私模式等场景下存储不可用：状态只保留在内存里
    }
  }, [key, value])
  return [value, setValue]
}
