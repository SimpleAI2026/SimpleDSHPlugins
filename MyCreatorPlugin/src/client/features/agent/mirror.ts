/**
 * 协作抽屉的只读对话镜像适配层（D14）。
 *
 * 数据来源按优先级探测，且只使用文档已存在的能力：
 *   1. 会话实例的 SessionEventLikeEntry 事件窗口
 *   2. 会话实例的 observable / 快照（subscribe → entries）
 *   3. 都取不到 → 诚实降级，绝不伪造历史消息
 *
 * 这里不做任何写入：不写会话、不缓存消息、不做乐观插入。
 */

export interface MirrorEntry {
  seq: number;
  kind: 'user' | 'assistant' | 'tool';
  text: string;
  toolName: string;
  toolSummary: string;
  time: number | null;
  streaming: boolean;
}

export type MirrorUnavailableReason = 'noMirror' | 'noBinding' | 'noEventWindow';

export interface MirrorSnapshot {
  status: 'ready' | 'unavailable';
  reason: MirrorUnavailableReason | '';
  entries: MirrorEntry[];
  /** 窗口被截断：只保留最近 limit 条 */
  truncated: boolean;
  /** 折叠掉的未渲染事件数量 */
  unknownCount: number;
}

export interface MirrorSource {
  read: (sessionId: string) => MirrorSnapshot;
  subscribe: (sessionId: string, listener: () => void) => () => void;
}

/** 仅渲染最近 200 条（长历史窗口化） */
export const MIRROR_WINDOW = 200;

const WINDOW_KEYS = ['eventSource', 'events', 'eventWindow', 'window', 'entries', 'records'];
const SNAPSHOT_KEYS = ['snapshot', 'state', 'value', 'store'];
const SUBSCRIBE_KEYS = ['subscribe', 'on', 'observe', 'addListener'];

function readValue(value: any): any {
  if (typeof value === 'function') {
    try {
      return value();
    } catch {
      return null;
    }
  }
  if (value && typeof value.get === 'function') {
    try {
      return value.get();
    } catch {
      return null;
    }
  }
  if (value && typeof value.getSnapshot === 'function') {
    try {
      return value.getSnapshot();
    } catch {
      return null;
    }
  }
  return value;
}

function asArray(value: any): any[] | null {
  if (Array.isArray(value)) return value;
  if (!value || typeof value !== 'object') return null;
  for (const key of ['entries', 'events', 'records', 'items']) {
    if (Array.isArray(value[key])) return value[key];
  }
  return null;
}

/** 读取会话事件窗口；取不到时返回 null，由调用方降级 */
export function readEntries(session: any): any[] | null {
  if (!session) return null;
  for (const key of WINDOW_KEYS) {
    const arr = asArray(readValue(session[key]));
    if (arr) return arr;
  }
  for (const key of SNAPSHOT_KEYS) {
    const arr = asArray(readValue(session[key]));
    if (arr) return arr;
  }
  return null;
}

function textOf(value: any): string {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(textOf).filter(Boolean).join('');
  if (value && typeof value === 'object') {
    if (typeof value.text === 'string') return value.text;
    if (typeof value.content === 'string') return value.content;
    if (value.content !== undefined) return textOf(value.content);
  }
  return '';
}

function classify(raw: any, event: any): 'user' | 'assistant' | 'tool' | 'turn' | 'unknown' {
  const payload = event?.data ?? event;
  const name = String(event?.type ?? raw?.type ?? '').toLowerCase();
  const role = String(payload?.role ?? payload?.message?.role ?? '').toLowerCase();
  if (name.includes('turn')) return 'turn';
  if (name.includes('tool')) return 'tool';
  if (name.includes('user') || role === 'user') return 'user';
  if (name.includes('assistant') || name.includes('live-chunk') || role === 'assistant') return 'assistant';
  return 'unknown';
}

/** 把一条 SessionEventLikeEntry 映射为可渲染节点；未知类型返回 null（折叠计数，不猜测内容） */
export function mapEntry(raw: any, index: number): MirrorEntry | null {
  if (!raw || typeof raw !== 'object') return null;
  const event = raw.type === 'event' || raw.type === 'transient' ? (raw.event ?? raw.data ?? raw) : raw;
  const payload = event?.data ?? event;
  const kind = classify(raw, event);
  if (kind === 'turn' || kind === 'unknown') return null;
  const rawTime = raw.time ?? event?.time;
  const toolValue = payload?.arguments ?? payload?.input ?? payload?.result ?? payload?.output;
  return {
    seq: Number.isFinite(Number(raw.seq)) ? Number(raw.seq) : index,
    kind,
    text: kind === 'tool'
      ? ''
      : textOf(payload?.text ?? payload?.content ?? payload?.message ?? payload?.delta),
    toolName: kind === 'tool' ? String(payload?.name ?? payload?.toolName ?? payload?.tool?.name ?? 'tool') : '',
    toolSummary: kind === 'tool'
      ? (textOf(toolValue) || (toolValue && typeof toolValue === 'object' ? JSON.stringify(toolValue) : '')).slice(0, 200)
      : '',
    time: Number.isFinite(Number(rawTime)) ? Number(rawTime) : null,
    streaming: raw.type === 'transient' || event?.streaming === true || event?.partial === true || payload?.streaming === true || payload?.partial === true || raw.streaming === true,
  };
}

export function buildSnapshot(session: any, limit = MIRROR_WINDOW): MirrorSnapshot {
  const raw = readEntries(session);
  if (!raw) {
    return { status: 'unavailable', reason: session ? 'noEventWindow' : 'noBinding', entries: [], truncated: false, unknownCount: 0 };
  }
  const mapped: MirrorEntry[] = [];
  let unknownCount = 0;
  raw.forEach((item, index) => {
    const entry = mapEntry(item, index);
    if (entry) mapped.push(entry);
    else unknownCount += 1;
  });
  const truncated = mapped.length > limit;
  return {
    status: 'ready',
    reason: '',
    entries: truncated ? mapped.slice(-limit) : mapped,
    truncated,
    unknownCount,
  };
}

/** 订阅会话实时更新；无可用订阅能力时返回空清理函数（界面仍可显示静态窗口） */
export function subscribeSession(session: any, listener: () => void): () => void {
  if (!session) return () => {};
  const holders = [session.eventSource, session, session.snapshot, session.observable, session.store, session.events];
  for (const holder of holders) {
    if (!holder || typeof holder !== 'object') continue;
    for (const key of SUBSCRIBE_KEYS) {
      const fn = holder[key];
      if (typeof fn !== 'function') continue;
      try {
        const off = fn.call(holder, listener);
        if (typeof off === 'function') return off;
        if (off && typeof off.unsubscribe === 'function') return () => off.unsubscribe();
        return () => {};
      } catch {
        /* 尝试下一个候选 */
      }
    }
  }
  return () => {};
}
