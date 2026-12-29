import { useCallback, useEffect, useRef, useState } from 'react';
import { Notice } from './controls.tsx';
import { Icon } from './icons.tsx';

export type ToastTone = 'info' | 'success' | 'warning' | 'error';

const AUTO_DISMISS_MS = 3200;

/** 浮动提示：成功类自动消失，警告与错误保留到手动关闭。 */
export function useToasts() {
  const [items, setItems] = useState<Array<{ id: number; tone: ToastTone; text: string }>>([]);
  const nextId = useRef(0);
  const timers = useRef(new Set<number>());

  const dismiss = useCallback((id: number) => setItems((list) => list.filter((item) => item.id !== id)), []);
  const show = useCallback((tone: ToastTone, text: string) => {
    const id = ++nextId.current;
    setItems((list) => [...list.filter((item) => item.text !== text), { id, tone, text }].slice(-3));
    if (tone === 'success' || tone === 'info') {
      const timer = window.setTimeout(() => { timers.current.delete(timer); dismiss(id); }, AUTO_DISMISS_MS);
      timers.current.add(timer);
    }
  }, [dismiss]);

  useEffect(() => () => { for (const timer of timers.current) window.clearTimeout(timer); }, []);

  const element = items.length === 0 ? null : (
    <div className="dshx-toasts">
      {items.map((item) => (
        <Notice key={item.id} tone={item.tone} dismissIcon={<Icon name="close" size={14} />} onDismiss={() => dismiss(item.id)}>{item.text}</Notice>
      ))}
    </div>
  );
  return { show, element };
}
