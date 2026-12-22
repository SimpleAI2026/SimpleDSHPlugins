import type { ClientHeartbeat, CreatorMode, UiCommand } from '../types.ts';

const CLIENT_TTL_MS = 25000;
/** A command no client picked up in this time is stale and must not fire later. */
const COMMAND_TTL_MS = 60000;

export function createUiBridge() {
  let latestHeartbeat: ClientHeartbeat | null = null;
  let seq = 0;
  let pendingCommand: UiCommand | null = null;

  function recordHeartbeat(payload: {
    clientId?: string;
    mainSlotReady?: boolean;
    layoutAvailable?: boolean;
    activePanelId?: string | null;
    activeMode?: CreatorMode;
    activeWorkspace?: string;
    activeSessionId?: string;
    ackSeq?: number;
  }) {
    const now = Date.now();
    // Acknowledged commands are done: a reloaded page must not run them again.
    if (pendingCommand && payload.ackSeq === pendingCommand.seq) pendingCommand = null;
    latestHeartbeat = {
      clientId: typeof payload.clientId === 'string' && payload.clientId.trim() ? payload.clientId.trim() : 'default',
      mainSlotReady: payload.mainSlotReady === true,
      layoutAvailable: payload.layoutAvailable === true,
      activePanelId: typeof payload.activePanelId === 'string' ? payload.activePanelId : null,
      activeMode: payload.activeMode || 'image',
      activeWorkspace: typeof payload.activeWorkspace === 'string' ? payload.activeWorkspace : '',
      activeSessionId: typeof payload.activeSessionId === 'string' ? payload.activeSessionId : '',
      lastSeenAt: now,
    };
    return latestHeartbeat;
  }

  function isClientReady(now = Date.now()): { ready: boolean; reason?: string; heartbeat: ClientHeartbeat | null } {
    if (!latestHeartbeat) {
      return { ready: false, reason: '未检测到活跃的 DSH Web Client 心跳（可能处于 CLI headless 模式或浏览器未打开）', heartbeat: null };
    }
    if (now - latestHeartbeat.lastSeenAt > CLIENT_TTL_MS) {
      return { ready: false, reason: 'DSH Web Client 心跳已超时，请刷新或保持浏览器标签页打开', heartbeat: latestHeartbeat };
    }
    if (!latestHeartbeat.mainSlotReady) {
      return { ready: false, reason: '目标 DSH Web Client 尚未成功挂载 main 工作台槽位', heartbeat: latestHeartbeat };
    }
    return { ready: true, heartbeat: latestHeartbeat };
  }

  function requestUiAction(
    action: 'open' | 'close',
    { mode, workspace }: { mode?: CreatorMode; workspace?: string } = {},
  ): { ok: boolean; clientReady: boolean; code?: string; message: string; command?: UiCommand; heartbeat: ClientHeartbeat | null } {
    const status = isClientReady();
    if (!status.ready) {
      return {
        ok: false,
        clientReady: false,
        code: 'CLIENT_NOT_CONNECTED',
        message: status.reason || 'Web Client 槽位未就绪',
        heartbeat: status.heartbeat,
      };
    }
    seq += 1;
    pendingCommand = {
      seq,
      action,
      ...(mode ? { mode } : {}),
      ...(workspace ? { workspace } : {}),
      updatedAt: Date.now(),
    };
    return {
      ok: true,
      clientReady: true,
      message: action === 'open'
        ? `已请求打开 MyCreator 创作控制台${mode ? `（模式：${mode}）` : ''}`
        : '已请求关闭 MyCreator 创作控制台并返回对话',
      command: pendingCommand,
      heartbeat: status.heartbeat,
    };
  }

  function getUiState() {
    const status = isClientReady();
    if (pendingCommand && Date.now() - pendingCommand.updatedAt > COMMAND_TTL_MS) pendingCommand = null;
    return {
      clientReady: status.ready,
      heartbeat: status.heartbeat,
      uiCommand: pendingCommand,
    };
  }

  return { recordHeartbeat, isClientReady, requestUiAction, getUiState };
}
