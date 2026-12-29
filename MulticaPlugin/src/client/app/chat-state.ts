import type {
  ExternalAction,
  ExternalBlock,
  ExternalLabels,
  ExternalTurn,
} from '../../../../libs/simplechat/simplechat.min.js';
import type { ChatBlock, ChatTurnView } from './chat-model.ts';
import type { MulticaLocaleRuntime } from './locale.ts';

/** 不可见分隔符；插入后解析器无法从回复文本生成图片元素，渲染完再从 DOM 文本中移除。 */
export const IMAGE_BREAK = '\u2063';

/**
 * 本地 Agent 的回复不可信，远程图片会在打开对话时自动请求外部地址。
 * 图片只有两类来源：Markdown 的 `![` 与 HTML 的 `<img` / `<image`，这里无差别断开，
 * 不猜测解析器对代码块等上下文的判断。
 */
export function neutralizeImages(markdown: string): string {
  return markdown
    .replaceAll('\u0000', '')
    .replace(/!(?=\[)/g, `!${IMAGE_BREAK}`)
    .replace(/<(?=im(?:g|age))/gi, `<${IMAGE_BREAK}`);
}

export interface ChatTurnContext {
  locale: MulticaLocaleRuntime;
  cancelingRunId: string | null;
  resendDisabled: boolean;
  omittedEventsByRun: Record<string, number>;
  loadingTraceRunId: string | null;
}

export const CHAT_ACTION = {
  cancel: 'cancel',
  resend: 'resend',
  loadTrace: 'load-trace',
  loadOlder: 'load-older',
} as const;

function toBlock(block: ChatBlock): ExternalBlock {
  if (block.kind === 'text') return { type: 'text', text: neutralizeImages(block.text) };
  if (block.kind === 'thinking') return { type: 'thinking', text: block.text };
  return {
    type: 'tool',
    id: `tool:${block.callId}`,
    name: block.tool,
    summary: block.summary,
    status: block.failed ? 'error' : block.complete ? 'done' : 'running',
    input: block.inputText,
    output: block.resultText,
  };
}

export function toExternalTurn(turn: ChatTurnView, context: ChatTurnContext): ExternalTurn {
  const { locale } = context;
  const blocks: ExternalBlock[] = turn.blocks.map(toBlock);
  if (turn.continuity === 'fresh-fallback') {
    blocks.unshift({ type: 'notice', id: 'continuity', level: 'info', text: locale.t('chat.continuityFallback') });
  }
  const actions: ExternalAction[] = [];
  const busy = context.cancelingRunId === turn.runId;
  const result: ExternalTurn = { id: turn.runId, userText: turn.userText, status: 'done', blocks };

  if (turn.status === 'queued' || turn.status === 'dispatched') {
    result.status = 'pending';
    result.statusText = locale.t('chat.queuedHint');
    actions.push({ id: CHAT_ACTION.cancel, label: locale.t('chat.cancel'), variant: 'ghost', busy });
  } else if (turn.status === 'running') {
    result.status = 'running';
    result.statusText = locale.runStatusLabel('running');
    actions.push({ id: CHAT_ACTION.cancel, label: locale.t('chat.stop'), busy });
  } else if (turn.status === 'failed') {
    result.status = 'error';
    const missingWorkdir = turn.failureReason === 'conversation_workdir_missing'
      || Boolean(turn.errorText?.includes('conversation_workdir_missing'));
    result.error = missingWorkdir
      ? { summary: `${locale.t('chat.runFailed')}: ${locale.errorMessage({ code: 'conversation_workdir_missing' })}` }
      : { summary: locale.t('chat.runFailed'), detail: turn.errorText || undefined };
    actions.push({ id: CHAT_ACTION.resend, label: locale.t('chat.retrySend'), disabled: context.resendDisabled });
  } else if (turn.status === 'cancelled') {
    result.status = 'cancelled';
    result.statusText = locale.t('chat.cancelledTurn');
  }

  if ((context.omittedEventsByRun[turn.runId] ?? 0) > 0) {
    actions.push({ id: CHAT_ACTION.loadTrace, label: locale.t('chat.loadFullTrace'), variant: 'ghost', busy: context.loadingTraceRunId === turn.runId });
  }
  if (actions.length) result.actions = actions;
  return result;
}

export function chatLabels(locale: MulticaLocaleRuntime, agentName: string, conversationTitle: string): Partial<ExternalLabels> {
  return {
    title: conversationTitle,
    newChat: locale.t('chat.newChat'),
    threads: locale.t('chat.recentChats'),
    close: locale.t('common.close'),
    emptyTitle: locale.t('chat.emptyTitle', { name: agentName }),
    emptySubtitle: locale.t('chat.emptyBody'),
    placeholder: locale.t('chat.composerPlaceholder'),
    composerHint: '',
    send: locale.t('chat.send'),
    sending: locale.t('chat.sending'),
    loading: locale.t('chat.loading'),
    thinking: locale.t('chat.thinking'),
    copyCode: locale.t('chat.copyCode'),
    copyCodeAria: locale.t('chat.copyCodeAria'),
    toolInput: locale.t('chat.toolInput'),
    toolOutput: locale.t('chat.toolOutput'),
    toolRunning: locale.t('chat.toolRunning'),
    toolDone: locale.t('chat.toolDone'),
    toolError: locale.t('chat.toolError'),
    statusPending: locale.runStatusLabel('queued'),
    statusRunning: locale.runStatusLabel('running'),
    // 已完成与失败不重复显示状态行：完成无需说明，失败由错误框表达。
    statusDone: '',
    statusError: '',
    statusCancelled: locale.t('chat.cancelledTurn'),
    errorDetails: locale.t('chat.errorDetails'),
    dismissNotice: locale.t('common.close'),
    jumpBottom: locale.t('chat.backToBottom'),
  };
}
