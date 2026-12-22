import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { normalizeAppearance, type Appearance } from '../storage/works-storage.ts';

export interface ThemeBridge {
  loadAppearance: () => Appearance;
  saveAppearance: (a: Appearance) => void;
  getThemeService?: () => any;
  /** DSH's `theme/change` event. */
  onThemeChange?: (listener: () => void) => (() => void) | void;
}

export interface ThemeState {
  /** 用户偏好：auto | light | dark */
  preference: Appearance;
  /** 实际生效配色 */
  scheme: 'light' | 'dark';
  /** auto 时不写 data-mc-scheme，交由外壳令牌决定 */
  dataScheme: 'light' | 'dark' | undefined;
  setPreference: (next: Appearance) => void;
}

function readShellDark(hasShellTheme: boolean): boolean {
  if (typeof document === 'undefined') return true;
  const body = document.body;
  if (body?.hasAttribute?.('data-ds-dark-theme')) return true;
  // DSH marks only the dark palette; with its theme service present, no mark means light.
  if (hasShellTheme) return false;
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return true;
  try {
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  } catch {
    return true;
  }
}

function readThemeService(getThemeService?: () => any): 'light' | 'dark' | null {
  const theme = getThemeService?.();
  if (!theme) return null;
  try {
    const snap = typeof theme.getTheme === 'function'
      ? theme.getTheme()
      : typeof theme.getSnapshot === 'function'
        ? theme.getSnapshot()
        : theme.snapshot?.();
    const scheme = snap?.active?.colorScheme ?? snap?.colorScheme ?? snap?.scheme;
    if (scheme === 'light' || scheme === 'dark') return scheme;
  } catch {
    /* theme service shape mismatch */
  }
  return null;
}

/**
 * 即梦风格外观三态：
 * - auto：跟随 DSH ctx.theme（若可用）或 matchMedia / body[data-ds-dark-theme]
 * - light/dark：写 data-mc-scheme 到 .mc-root，覆盖外壳令牌
 */
export function useConsoleTheme(bridge: ThemeBridge): ThemeState {
  const [preference, setPrefState] = useState<Appearance>(() => normalizeAppearance(bridge.loadAppearance()));
  const hasShellTheme = () => typeof bridge.getThemeService?.()?.getTheme === 'function';
  const [shellDark, setShellDark] = useState<boolean>(() => readShellDark(hasShellTheme()));
  const [themeRevision, setThemeRevision] = useState(0);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  // 订阅 DSH theme 服务（可选）与系统配色变化
  useEffect(() => {
    if (preference !== 'auto') return undefined;

    const disposers: Array<() => void> = [];
    const theme = bridge.getThemeService?.();
    const offShell = bridge.onThemeChange?.(() => {
      if (!mounted.current) return;
      setShellDark(readShellDark(hasShellTheme()));
      setThemeRevision((revision) => revision + 1);
    });
    if (typeof offShell === 'function') disposers.push(offShell);
    if (theme) {
      try {
        if (typeof theme.on === 'function') {
          const off = theme.on('theme/change', () => {
            if (mounted.current) setShellDark(readShellDark(hasShellTheme()));
          });
          if (typeof off === 'function') disposers.push(off);
        }
        if (typeof theme.subscribe === 'function') {
          const off = theme.subscribe(() => {
            if (mounted.current) setShellDark(readShellDark(hasShellTheme()));
          });
          if (typeof off === 'function') disposers.push(off);
        }
      } catch {
        /* theme service optional */
      }
    }

    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      try {
        const mql = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = () => { if (mounted.current) setShellDark(mql.matches); };
        if (typeof mql.addEventListener === 'function') mql.addEventListener('change', handler);
        else if (typeof mql.addListener === 'function') mql.addListener(handler);
        disposers.push(() => {
          if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', handler);
          else if (typeof mql.removeListener === 'function') mql.removeListener(handler);
        });
      } catch {
        /* matchMedia unavailable */
      }
    }

    if (typeof document !== 'undefined' && typeof MutationObserver === 'function' && document.body) {
      try {
        const observer = new MutationObserver(() => {
          if (mounted.current) setShellDark(readShellDark(hasShellTheme()));
        });
        observer.observe(document.body, { attributes: true, attributeFilter: ['data-ds-dark-theme'] });
        disposers.push(() => observer.disconnect());
      } catch {
        /* observer unavailable */
      }
    }

    return () => {
      for (const dispose of disposers.reverse()) {
        try { dispose(); } catch { /* ignore */ }
      }
    };
  }, [preference, bridge]);

  const themeScheme = useMemo(() => readThemeService(bridge.getThemeService), [bridge, shellDark, themeRevision]);
  const scheme: 'light' | 'dark' = preference === 'auto'
    ? (themeScheme ?? (shellDark ? 'dark' : 'light'))
    : preference;

  const setPreference = useCallback((next: Appearance) => {
    const normalized = normalizeAppearance(next);
    bridge.saveAppearance(normalized);
    if (mounted.current) setPrefState(normalized);
  }, [bridge]);

  return {
    preference,
    scheme,
    dataScheme: preference === 'auto' ? undefined : preference,
    setPreference,
  };
}
