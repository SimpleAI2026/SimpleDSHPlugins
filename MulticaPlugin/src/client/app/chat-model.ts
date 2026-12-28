import type { RunView } from '../../host/modules/run/repository.ts';
import type { RunEvent } from '../../shared/runtime-protocol/index.ts';

export type ChatBlock =
  | { kind: 'text'; text: string }
  | { kind: 'thinking'; text: string }
  | { kind: 'tool'; callId: string; tool: string; summary: string; inputText: string; resultText?: string; failed?: boolean; complete: boolean };

export interface ChatTurnView {
  runId: string;
  userText: string;
  status: 'queued' | 'dispatched' | 'running' | 'completed' | 'failed' | 'cancelled';
  failureReason?: string | null;
  blocks: ChatBlock[];
  errorText: string | null;
  continuity: 'new' | 'resumed' | 'fresh-fallback' | null;
  createdAt: string;
  completedAt: string | null;
  attempt: number;
}

function truncate(value: string, max: number): string {
  const chars = Array.from(value.trim());
  return chars.length > max ? `${chars.slice(0, max).join('')}…` : chars.join('');
}

function shortPath(value: string): string {
  const parts = value.split(/[\\/]+/).filter(Boolean);
  return parts.length > 2 ? parts.slice(-2).join('/') : value;
}

function unquoteShell(value: string): string {
  let text = value.trim().replace(/^(?:\/bin\/)?(?:bash|sh|zsh)\s+-lc?\s+/, '').trim();
  if (text.length >= 2 && ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'")))) {
    text = text.slice(1, -1);
  }
  return text;
}

export function summarizeToolInput(input: Record<string, unknown>): string {
  const stringValue = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
  const query = stringValue(input.query);
  if (query) return truncate(query, 120);
  const file = stringValue(input.file_path) ?? stringValue(input.path);
  if (file) return truncate(shortPath(file), 120);
  const pattern = stringValue(input.pattern);
  if (pattern) return truncate(pattern, 120);
  const command = stringValue(input.command) ?? stringValue(input.cmd);
  if (command) return truncate(unquoteShell(command), 120);
  const description = stringValue(input.description);
  if (description) return truncate(description, 120);
  const prompt = stringValue(input.prompt);
  if (prompt) return truncate(prompt, 120);
  const skill = stringValue(input.skill);
  if (skill) return truncate(skill, 120);
  for (const value of Object.values(input)) {
    const text = stringValue(value);
    if (text && Array.from(text).length < 120) return text;
  }
  return '';
}

export function deriveThreadTitle(firstPrompt: string): string {
  return truncate(firstPrompt.replace(/\s+/g, ' '), 40);
}

function safeJson(value: unknown): string {
  try { return JSON.stringify(value, null, 2) ?? ''; } catch { return String(value); }
}

export function buildChatTurn(run: RunView, events: RunEvent[]): ChatTurnView {
  const ordered = [...events].sort((a, b) => a.sequence - b.sequence);
  const blocks: ChatBlock[] = [];
  const openCalls = new Map<string, number>();
  let lastTextBlockIndex: number | null = null;
  let accumulatedDeltaText = '';
  const errors: string[] = [];

  const resetText = () => { lastTextBlockIndex = null; accumulatedDeltaText = ''; };

  for (const item of ordered) {
    const ev = item.event;
    if (ev.type === 'message') {
      if (!ev.content || (ev.delta !== true && !ev.content.trim())) continue;
      if (ev.delta === true) {
        const block = lastTextBlockIndex !== null ? blocks[lastTextBlockIndex] : undefined;
        if (block && block.kind === 'text' && lastTextBlockIndex === blocks.length - 1) {
          block.text += ev.content;
          accumulatedDeltaText += ev.content;
        } else {
          blocks.push({ kind: 'text', text: ev.content });
          lastTextBlockIndex = blocks.length - 1;
          accumulatedDeltaText = ev.content;
        }
      } else {
        const block = lastTextBlockIndex !== null ? blocks[lastTextBlockIndex] : undefined;
        if (block && block.kind === 'text' && lastTextBlockIndex === blocks.length - 1 && (ev.content === accumulatedDeltaText || ev.content.startsWith(accumulatedDeltaText))) {
          block.text = ev.content;
        } else {
          const last = blocks.at(-1);
          if (!(last?.kind === 'text' && last.text === ev.content)) blocks.push({ kind: 'text', text: ev.content });
        }
        resetText();
      }
    } else if (ev.type === 'thinking') {
      resetText();
      if (!ev.content) continue;
      const last = blocks.at(-1);
      if (last?.kind === 'thinking') {
        if (ev.delta === true) last.text += ev.content;
        else if (ev.content !== last.text) last.text = ev.content.startsWith(last.text) ? ev.content : `${last.text}${ev.content}`;
      } else {
        blocks.push({ kind: 'thinking', text: ev.content });
      }
    } else if (ev.type === 'tool_use') {
      resetText();
      const summary = summarizeToolInput(ev.input);
      const inputText = safeJson(ev.input);
      const existingIndex = openCalls.get(ev.callId);
      if (existingIndex !== undefined && blocks[existingIndex]?.kind === 'tool') {
        const existing = blocks[existingIndex] as Extract<ChatBlock, { kind: 'tool' }>;
        existing.tool = ev.tool;
        existing.summary = summary;
        existing.inputText = inputText;
      } else {
        blocks.push({ kind: 'tool', callId: ev.callId, tool: ev.tool, summary, inputText, complete: false });
        openCalls.set(ev.callId, blocks.length - 1);
      }
    } else if (ev.type === 'tool_result') {
      const existingIndex = openCalls.get(ev.callId);
      if (existingIndex !== undefined && blocks[existingIndex]?.kind === 'tool') {
        const existing = blocks[existingIndex] as Extract<ChatBlock, { kind: 'tool' }>;
        existing.resultText = ev.output;
        existing.failed = ev.failed === true;
        existing.complete = true;
      } else {
        blocks.push({ kind: 'tool', callId: ev.callId, tool: ev.tool || ev.callId, summary: '', inputText: '', resultText: ev.output, failed: ev.failed === true, complete: true });
      }
    } else if (ev.type === 'error') {
      if (ev.message && !errors.includes(ev.message)) errors.push(ev.message);
    }
  }

  if (!blocks.some((block) => block.kind === 'text' && block.text.trim()) && run.status === 'completed' && run.output?.trim()) {
    blocks.push({ kind: 'text', text: run.output });
  }
  if (run.status === 'failed' && run.error?.trim()) {
    const covered = errors.some((message) => message === run.error || (message.length >= 12 && run.error!.includes(message)));
    if (!covered) errors.push(run.error);
  }
  const errorText = run.status === 'cancelled'
    ? null
    : errors.length ? errors.join('\n') : run.status === 'failed' ? run.error : null;

  return {
    runId: run.id,
    userText: run.prompt,
    status: run.status,
    failureReason: run.failureReason ?? null,
    blocks,
    errorText,
    continuity: run.continuity,
    createdAt: run.createdAt,
    completedAt: run.completedAt ?? null,
    attempt: run.attempt,
  };
}

export function buildChatTurns(runs: RunView[], eventsByRun: Record<string, RunEvent[]>): ChatTurnView[] {
  return [...runs]
    .sort((a, b) => a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map((run) => buildChatTurn(run, eventsByRun[run.id] ?? []));
}
