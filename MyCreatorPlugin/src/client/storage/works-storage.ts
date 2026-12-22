import { DEFAULT_MODE, DEFAULT_MODE_VISIBILITY, normalizeModeVisibility, type ModeVisibility } from '../types.ts';

const WORKS_KEY = 'mycreator.works.v1';
const HIDDEN_CHAT_KEY = 'mycreator.hidden_chat.v1';
const MODE_KEY = 'mycreator.active_mode.v1';
const WORKSPACE_KEY = 'mycreator.active_workspace.v1';
const APPEARANCE_KEY = 'mycreator.appearance.v1';
const HANDOFF_KEY = 'mycreator.handoff.v1';
const NOVEL_HANDOFF_KEY = 'mycreator.novel.handoff.v1';
const MODE_VISIBILITY_KEY = 'mycreator.mode_visibility.v1';
const INSPIRATION_FAVORITES_KEY = 'mycreator.inspiration_favorites.v1';

export type Appearance = 'auto' | 'light' | 'dark';

export const APPEARANCE_OPTIONS: Appearance[] = ['auto', 'light', 'dark'];

export function normalizeAppearance(raw: unknown): Appearance {
  return raw === 'light' || raw === 'dark' ? raw : 'auto';
}

export function createWorksStorage() {
  function safeStorage(): Storage | null {
    try {
      return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  function loadItems(): any[] {
    const store = safeStorage();
    if (!store) return [];
    try {
      const raw = JSON.parse(store.getItem(WORKS_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveItems(items: any[]): boolean {
    const store = safeStorage();
    if (!store) return false;
    try {
      store.setItem(WORKS_KEY, JSON.stringify(items.slice(0, 120)));
      return true;
    } catch {
      return false;
    }
  }

  function loadHiddenChat(): string[] {
    const store = safeStorage();
    if (!store) return [];
    try {
      const raw = JSON.parse(store.getItem(HIDDEN_CHAT_KEY) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch {
      return [];
    }
  }

  function saveHiddenChat(ids: string[]): boolean {
    const store = safeStorage();
    if (!store) return false;
    try {
      store.setItem(HIDDEN_CHAT_KEY, JSON.stringify(ids.slice(-200)));
      return true;
    } catch {
      return false;
    }
  }

  function loadPref(key: string, fallback = ''): string {
    const store = safeStorage();
    if (!store) return fallback;
    try {
      return store.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  }

  function savePref(key: string, value: string): void {
    const store = safeStorage();
    if (!store) return;
    try {
      if (value) store.setItem(key, value);
      else store.removeItem(key);
    } catch {
      /* ignore */
    }
  }


  function loadInspirationFavorites(): string[] {
    const store = safeStorage();
    if (!store) return [];
    try {
      const raw = JSON.parse(store.getItem(INSPIRATION_FAVORITES_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter((item): item is string => typeof item === 'string').slice(-2000) : [];
    } catch {
      return [];
    }
  }

  function saveInspirationFavorites(ids: string[]): boolean {
    const store = safeStorage();
    if (!store) return false;
    try {
      store.setItem(INSPIRATION_FAVORITES_KEY, JSON.stringify(Array.from(new Set(ids)).slice(-2000)));
      return true;
    } catch {
      return false;
    }
  }

  /** 返回对话交接快照：模式 / 工作区 / 目标会话（5.1） */
  function loadHandoff(): { mode: string; workspace: string; sessionId: string } | null {
    const store = safeStorage();
    if (!store) return null;
    try {
      const raw = JSON.parse(store.getItem(HANDOFF_KEY) || 'null');
      if (!raw || typeof raw !== 'object') return null;
      return {
        mode: typeof raw.mode === 'string' ? raw.mode : '',
        workspace: typeof raw.workspace === 'string' ? raw.workspace : '',
        sessionId: typeof raw.sessionId === 'string' ? raw.sessionId : '',
      };
    } catch {
      return null;
    }
  }

  function saveHandoff(snapshot: { mode: string; workspace: string; sessionId: string }): boolean {
    const store = safeStorage();
    if (!store) return false;
    try {
      store.setItem(HANDOFF_KEY, JSON.stringify({
        mode: snapshot.mode || '',
        workspace: snapshot.workspace || '',
        sessionId: snapshot.sessionId || '',
        savedAt: Date.now(),
      }));
      return true;
    } catch {
      return false;
    }
  }

  function clearHandoff(): void {
    try { safeStorage()?.removeItem(HANDOFF_KEY); } catch { /* optional */ }
  }

  function saveNovelHandoff(novelId: string): void {
    try { window.sessionStorage.setItem(NOVEL_HANDOFF_KEY, novelId); } catch { /* optional */ }
  }

  function takeNovelHandoff(): string | null {
    try {
      const novelId = window.sessionStorage.getItem(NOVEL_HANDOFF_KEY);
      window.sessionStorage.removeItem(NOVEL_HANDOFF_KEY);
      return novelId;
    } catch { return null; }
  }

  function loadModeVisibility(): ModeVisibility {
    const raw = loadPref(MODE_VISIBILITY_KEY);
    if (!raw) return { ...DEFAULT_MODE_VISIBILITY };
    try {
      return normalizeModeVisibility(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_MODE_VISIBILITY };
    }
  }

  function saveModeVisibility(visibility: ModeVisibility): void {
    savePref(MODE_VISIBILITY_KEY, JSON.stringify(normalizeModeVisibility(visibility)));
  }

  return {
    loadItems,
    loadHandoff,
    saveHandoff,
    clearHandoff,
    saveNovelHandoff,
    takeNovelHandoff,
    saveItems,
    loadHiddenChat,
    saveHiddenChat,
    loadMode: () => loadPref(MODE_KEY, DEFAULT_MODE),
    saveMode: (m: string) => savePref(MODE_KEY, m),
    loadWorkspace: () => loadPref(WORKSPACE_KEY, ''),
    saveWorkspace: (w: string) => savePref(WORKSPACE_KEY, w),
    loadAppearance: (): Appearance => normalizeAppearance(loadPref(APPEARANCE_KEY, 'auto')),
    saveAppearance: (a: Appearance) => savePref(APPEARANCE_KEY, a),
    loadModeVisibility,
    saveModeVisibility,
    loadInspirationFavorites,
    saveInspirationFavorites,
  };
}
