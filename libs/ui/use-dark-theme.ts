import { useEffect, useState } from 'react';

const ATTRIBUTE = 'data-ds-dark-theme';
const isDark = () => typeof document !== 'undefined' && document.body.hasAttribute(ATTRIBUTE);

/** 跟随 DSH 的深色主题开关。 */
export function useDarkTheme(): boolean {
  const [dark, setDark] = useState(isDark);
  useEffect(() => {
    const observer = new MutationObserver(() => setDark(isDark()));
    observer.observe(document.body, { attributes: true, attributeFilter: [ATTRIBUTE] });
    setDark(isDark());
    return () => observer.disconnect();
  }, []);
  return dark;
}
