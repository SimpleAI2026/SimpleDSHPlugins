import { useCallback, useRef, useState } from 'react';

/** 按操作名记录进行中状态；同名操作未结束时忽略重复触发。 */
export function useBusy() {
  const running = useRef(new Set<string>());
  const [keys, setKeys] = useState<ReadonlySet<string>>(new Set());
  const run = useCallback(async (key: string, task: () => Promise<unknown>) => {
    if (running.current.has(key)) return;
    running.current.add(key);
    setKeys(new Set(running.current));
    try {
      await task();
    } finally {
      running.current.delete(key);
      setKeys(new Set(running.current));
    }
  }, []);
  return { isBusy: (key: string) => keys.has(key), run };
}
