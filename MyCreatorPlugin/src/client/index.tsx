import type { Context } from '@deepseek-ai/cordis';
import { createHostClient } from './api/host-client.ts';
import { createConsoleShell } from './app/ConsoleShell.tsx';
import { createToolViewComponents } from './features/chat/ToolViews.tsx';
import { buildSnapshot, subscribeSession, type MirrorSource } from './features/agent/mirror.ts';
import { LOCALE_NS, sharedConsoleLocale } from './i18n.ts';
import { createWorksStorage } from './storage/works-storage.ts';
import { CREATOR_MODES, resolveVisibleMode, type CreatorMode } from './types.ts';
import { PanelIcon } from './ui/Icons.tsx';

const PANEL_KEY = 'mycreator';

export const name = 'mycreator-client';
export const inject = ['slots', 'locale'];

export function apply(ctx: Context) {
  const locale = sharedConsoleLocale();
  locale.register(ctx);

  const { call } = createHostClient();
  const storage = createWorksStorage();
  const clientId = `mc_cli_${Math.random().toString(36).slice(2, 10)}`;

  let mainRegistered = false;
  let lastHandledSeq = 0;
  let activeMode: CreatorMode = 'image';
  let activeWorkspace = '';
  let activeSessionId = '';
  const listeners = new Set<(cmd: { mode?: CreatorMode; workspace?: string }) => void>();

  const getLayout = () => (ctx as any).get?.('layout');

  const switchMainPanel = (panelId: string | null): boolean => {
    const layout = getLayout();
    if (!layout || typeof layout.selectPanel !== 'function') return false;
    try {
      layout.selectPanel(panelId);
      return true;
    } catch {
      return false;
    }
  };

  const applyUiCommand = (action: 'open' | 'close', cmd?: { mode?: CreatorMode; workspace?: string }) => {
    if (action === 'close') {
      switchMainPanel(null);
      return;
    }
    // 无参打开时复用上一次交接快照（5.4）
    let snapshot = cmd && (cmd.mode || cmd.workspace) ? cmd : undefined;
    if (!snapshot) {
      const handoff = storage.loadHandoff();
      if (handoff) {
        snapshot = {
          ...(CREATOR_MODES.some((m) => m.id === handoff.mode) ? { mode: handoff.mode as CreatorMode } : {}),
          ...(handoff.workspace ? { workspace: handoff.workspace } : {}),
        };
      }
    }
    if (snapshot?.mode) {
      snapshot = { ...snapshot, mode: resolveVisibleMode(snapshot.mode, storage.loadModeVisibility()) };
    }
    if (snapshot && (snapshot.mode || snapshot.workspace)) {
      for (const fn of listeners) fn(snapshot);
    }
    switchMainPanel(PANEL_KEY);
  };

  const getSessions = () => (ctx as any).get?.('sessions');

  const resolveBinding = (sessionId: string): any => {
    const sessions = getSessions();
    if (!sessions || !sessionId || typeof sessions.binding !== 'function') return null;
    try {
      return sessions.binding(sessionId) || null;
    } catch {
      return null;
    }
  };

  /** 只读对话镜像：只投影会话事件窗口，不另建消息存储（D14） */
  const mirror: MirrorSource = {
    read: (sessionId: string) => {
      const binding = resolveBinding(sessionId);
      return buildSnapshot(binding?.session ?? binding);
    },
    subscribe: (sessionId: string, listener: () => void) => {
      const sessions = getSessions();
      if (sessions && typeof sessions.retain === 'function') {
        let reference: any = null;
        try {
          reference = sessions.retain(sessionId, { source: 'mycreator-agent-drawer' });
        } catch {
          reference = null;
        }
        if (reference) {
          let active = true;
          let off = () => {};
          const attach = () => {
            if (!active) return;
            const binding = resolveBinding(sessionId);
            off = subscribeSession(binding?.session ?? binding, listener);
            listener();
          };
          void Promise.resolve(reference.ready).then(attach, attach);
          return () => {
            active = false;
            off();
            reference.release?.();
          };
        }
      }
      const binding = resolveBinding(sessionId);
      return subscribeSession(binding?.session ?? binding, listener);
    },
  };

  const sendHeartbeat = async () => {
    const layout = getLayout();
    const activePanelId = layout?.panelInfo?.getSnapshot?.()?.activePanelId ?? null;
    try {
      const res = await call('heartbeat', {
        clientId,
        mainSlotReady: mainRegistered,
        layoutAvailable: Boolean(layout && typeof layout.selectPanel === 'function'),
        activePanelId,
        activeMode,
        activeWorkspace,
        sessionId: activeSessionId,
      });
      const cmd = res?.uiCommand;
      if (cmd && Number.isFinite(cmd.seq) && cmd.seq > lastHandledSeq) {
        lastHandledSeq = cmd.seq;
        applyUiCommand(cmd.action, { mode: cmd.mode, workspace: cmd.workspace });
      }
    } catch {
      /* host route may still be initializing */
    }
  };

  const sendToSession = async (sessionId: string, prompt: string) => {
    await call('chat_send', { sessionId, prompt });
  };

  const Workbench = createConsoleShell({
    t: locale.t,
    getIdeas: locale.getIdeas,
    call,
    storage,
    isLayoutAvailable: () => Boolean(getLayout() && typeof getLayout().selectPanel === 'function'),
    returnToChat: () => switchMainPanel(null),
    mirror,
    sendToSession,
    getThemeService: () => (ctx as any).get?.('theme'),
    subscribeCommand: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    reportActiveState: (mode, ws, sessionId) => {
      activeMode = mode;
      activeWorkspace = ws;
      activeSessionId = sessionId || '';
      void sendHeartbeat();
    },
  });

  const { UiControlToolView, MediaToolView, ProjectToolView } = createToolViewComponents({
    t: locale.t,
    onLiveUiCommand: (action, mode) => applyUiCommand(action, mode ? { mode } : undefined),
    onOpenPanel: () => { switchMainPanel(PANEL_KEY); },
  });

  const slots = (ctx as any).slots;

  slots.inject('main', () => {
    mainRegistered = true;
    void sendHeartbeat();
    const dispose = slots.register({ name: 'main', key: PANEL_KEY, order: 0, locale: LOCALE_NS }, Workbench);
    return () => {
      mainRegistered = false;
      dispose?.();
    };
  });

  slots.inject('sidebar.panellist', () =>
    slots.register(
      { name: 'sidebar.panellist', id: PANEL_KEY, order: 30, label: () => locale.t('panelLabel') },
      PanelIcon,
    ),
  );

  for (const key of ['mycreator_open', 'mycreator_close']) {
    slots.inject('tool.call.toolview', () =>
      slots.register({ name: 'tool.call.toolview', key }, UiControlToolView),
    );
  }
  for (const key of ['mycreator_image', 'mycreator_video', 'mycreator_task']) {
    slots.inject('tool.call.toolview', () =>
      slots.register({ name: 'tool.call.toolview', key }, MediaToolView),
    );
  }
  slots.inject('tool.call.toolview', () =>
    slots.register({ name: 'tool.call.toolview', key: 'mycreator_project' }, ProjectToolView),
  );

  if (typeof window !== 'undefined') {
    ctx.effect(() => {
      void sendHeartbeat();
      const timer = window.setInterval(() => {
        void sendHeartbeat();
      }, 8000);
      return () => window.clearInterval(timer);
    }, 'mycreator: client heartbeat');
  }
}

export default { name, inject, apply };
