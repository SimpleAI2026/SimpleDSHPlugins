import { useLayoutEffect, useRef, useState } from 'react';
import type { ChatBlock, ChatTurnView } from '../app/chat-model.ts';
import { Button } from './Button.tsx';
import { Markdown } from './Markdown.tsx';
import { Notice } from './Notice.tsx';
import { UiIcon } from './Icons.tsx';
import { useMulticaLocale } from '../app/locale.ts';

export type { ChatBlock, ChatTurnView } from '../app/chat-model.ts';

export interface ChatViewProps {
  turns: ChatTurnView[];
  active?: boolean;
  emptyState?: React.ReactNode;
  onCancelRun?: (runId: string) => void;
  onResendTurn?: (turn: ChatTurnView) => void;
  resendDisabled?: boolean;
  omittedEventsByRun?: Record<string, number>;
  onLoadFullTrace?: (runId: string) => void;
  fullTraceLoadingRunId?: string | null;
  cancelingRunId?: string | null;
}

const FOLLOW_THRESHOLD = 64;

function ToolBlockView({ block }: { block: Extract<ChatBlock, { kind: 'tool' }> }) {
  const locale = useMulticaLocale();
  return <details className="multica-chat-tool" data-tool-status={block.failed ? 'failed' : block.complete ? 'completed' : 'running'}>
    <summary><UiIcon name="tool" size={14} /><span className="multica-chat-tool-name">{block.tool}</span>{block.summary ? <span className="multica-chat-tool-summary">{block.summary}</span> : null}{!block.complete ? <span className="multica-chat-tool-state">{locale.t('chat.toolRunning')}</span> : null}</summary>
    <div className="multica-chat-tool-body">
      {block.inputText ? <div><h4>{locale.t('chat.toolInput')}</h4><pre>{block.inputText}</pre></div> : null}
      {block.resultText !== undefined ? <div><h4>{locale.t('chat.toolOutput')}</h4><pre>{block.resultText}</pre></div> : null}
    </div>
  </details>;
}

function TurnStatusBar({ turn, onCancelRun, onResendTurn, resendDisabled, cancelingRunId }: Pick<ChatViewProps, 'onCancelRun' | 'onResendTurn' | 'resendDisabled' | 'cancelingRunId'> & { turn: ChatTurnView }) {
  const locale = useMulticaLocale();
  if (turn.status === 'queued' || turn.status === 'dispatched') {
    return <div className="multica-chat-turn-meta"><span>{locale.t('chat.queuedHint')}</span>{onCancelRun ? <Button variant="quiet" size="sm" busy={cancelingRunId === turn.runId} onClick={() => onCancelRun(turn.runId)}>{locale.t('chat.cancel')}</Button> : null}</div>;
  }
  if (turn.status === 'running') {
    return <div className="multica-chat-turn-meta"><span className="multica-chat-running-dot" aria-hidden="true" /><span>{locale.runStatusLabel('running')}</span>{onCancelRun ? <Button variant="secondary" size="sm" busy={cancelingRunId === turn.runId} onClick={() => onCancelRun(turn.runId)}><UiIcon name="stop" size={14} />{locale.t('chat.stop')}</Button> : null}</div>;
  }
  if (turn.status === 'failed') {
    const missingWorkdir = turn.failureReason === 'conversation_workdir_missing' || Boolean(turn.errorText?.includes('conversation_workdir_missing'));
    const message = missingWorkdir ? locale.errorMessage({ code: 'conversation_workdir_missing' }) : turn.errorText || locale.t('chat.runFailed');
    return <div className="multica-chat-turn-meta multica-chat-failed-meta">
      <div className="multica-chat-failure" role="alert"><strong>{locale.t('chat.runFailed')}</strong>{missingWorkdir ? <p>{message}</p> : <details><summary>{locale.t('chat.errorDetails')}</summary><pre>{message}</pre></details>}</div>
      {onResendTurn ? <Button variant="secondary" size="sm" disabled={resendDisabled} onClick={() => onResendTurn(turn)}>{locale.t('chat.retrySend')}</Button> : null}
    </div>;
  }
  if (turn.status === 'cancelled') return <div className="multica-chat-turn-meta"><span>{locale.t('chat.cancelledTurn')}</span></div>;
  return null;
}

export function ChatView({ turns, active = true, emptyState, onCancelRun, onResendTurn, resendDisabled, omittedEventsByRun, onLoadFullTrace, fullTraceLoadingRunId, cancelingRunId }: ChatViewProps) {
  const locale = useMulticaLocale();
  const scrollRef = useRef<HTMLDivElement>(null);
  const stickToBottomRef = useRef(true);
  const [showJump, setShowJump] = useState(false);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (active && element && stickToBottomRef.current) element.scrollTop = element.scrollHeight;
  }, [turns, active]);

  function onScroll() {
    const element = scrollRef.current;
    if (!element) return;
    const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
    const stick = distance <= FOLLOW_THRESHOLD;
    stickToBottomRef.current = stick;
    setShowJump(!stick);
  }

  return <div className="multica-chat-stream">
    <div className="multica-chat-scroll" ref={scrollRef} role="log" aria-label={locale.t('chat.panelTitle')} onScroll={onScroll}>
      {turns.length === 0 && (emptyState ?? <Notice tone="info">{locale.t('chat.emptyBody')}</Notice>)}
      {turns.map((turn) => <article key={turn.runId} className="multica-chat-turn" data-run-id={turn.runId} data-status={turn.status}>
        <div className="multica-chat-user-row"><div className="multica-chat-bubble-user">{turn.userText}</div></div>
        <div className="multica-chat-assistant-col">
          {turn.continuity === 'fresh-fallback' ? <Notice tone="info">{locale.t('chat.continuityFallback')}</Notice> : null}
          {turn.blocks.map((block, index) => block.kind === 'text'
            ? <div key={index} className="multica-chat-bubble-assistant"><Markdown>{block.text}</Markdown></div>
            : block.kind === 'thinking'
              ? <details key={index} className="multica-chat-thinking"><summary><UiIcon name="thinking" size={14} />{locale.t('chat.thinking')}</summary><div className="multica-chat-thinking-body">{block.text}</div></details>
              : <ToolBlockView key={index} block={block} />)}
          <TurnStatusBar turn={turn} onCancelRun={onCancelRun} onResendTurn={onResendTurn} resendDisabled={resendDisabled} cancelingRunId={cancelingRunId} />
          {(omittedEventsByRun?.[turn.runId] ?? 0) > 0 && onLoadFullTrace ? <div className="multica-chat-load-trace"><Button variant="quiet" size="sm" busy={fullTraceLoadingRunId === turn.runId} onClick={() => onLoadFullTrace(turn.runId)}>{locale.t('chat.loadFullTrace')}</Button></div> : null}
        </div>
      </article>)}
    </div>
    {showJump ? <Button variant="secondary" size="sm" className="multica-chat-jump-bottom" onClick={() => { const element = scrollRef.current; if (!element) return; element.scrollTop = element.scrollHeight; stickToBottomRef.current = true; setShowJump(false); }}>{locale.t('chat.backToBottom')}</Button> : null}
  </div>;
}

export interface ChatComposerProps {
  value: string;
  onChange: (next: string) => void;
  onSend: () => void;
  disabled?: boolean;
  sending?: boolean;
  placeholder?: string;
  footerNote?: React.ReactNode;
  inputRef?: React.RefObject<HTMLTextAreaElement | null>;
}

export function ChatComposer({ value, onChange, onSend, disabled = false, sending = false, placeholder, footerNote, inputRef }: ChatComposerProps) {
  const locale = useMulticaLocale();
  const localRef = useRef<HTMLTextAreaElement>(null);
  const composingRef = useRef(false);
  const effectiveRef = inputRef ?? localRef;
  const text = placeholder ?? locale.t('chat.composerPlaceholder');
  return <div className="multica-chat-composer">
    <textarea ref={effectiveRef} rows={3} value={value} onChange={(event) => onChange(event.target.value)}
      onCompositionStart={() => { composingRef.current = true; }}
      onCompositionEnd={() => { composingRef.current = false; }}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.shiftKey) return;
        if (event.nativeEvent.isComposing || event.keyCode === 229 || composingRef.current) return;
        event.preventDefault();
        if (!disabled && !sending && value.trim()) onSend();
      }}
      disabled={disabled || sending} placeholder={text} aria-label={text} />
    <div className="multica-chat-composer-bar">{footerNote ? <div className="multica-chat-composer-note">{footerNote}</div> : null}<Button variant="primary" disabled={disabled || sending || !value.trim()} busy={sending} onClick={() => { if (!disabled && !sending && value.trim()) onSend(); }}><UiIcon name="send" size={14} />{locale.t('chat.send')}</Button></div>
  </div>;
}
