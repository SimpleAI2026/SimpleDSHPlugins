import { useCallback, useState } from 'react';

/** 存在 localStorage 的界面偏好（宽度、折叠状态等）；读写失败时退回内存值。 */
export function useStored<T>(key: string, fallback: T): [T, (next: T | ((previous: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw === null ? fallback : (JSON.parse(raw) as T);
    } catch {
      return fallback;
    }
  });
  const update = useCallback((next: T | ((previous: T) => T)) => {
    setValue((previous) => {
      const resolved = typeof next === 'function' ? (next as (value: T) => T)(previous) : next;
      try {
        window.localStorage.setItem(key, JSON.stringify(resolved));
      } catch {
        // 隐私模式或配额不足时只保留内存值。
      }
      return resolved;
    });
  }, [key]);
  return [value, update];
}
