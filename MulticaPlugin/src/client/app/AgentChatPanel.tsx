import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { AgentView, RuntimeView } from '../api/team-data.ts';
import { invalidateTeam, useRuntimes } from '../api/team-data.ts';
import { useChatHistory, useChatThreads } from '../api/chat-data.ts';
import type { HostCall, RunOutcome } from '../types.ts';
import type { RunEvent } from '../../shared/runtime-protocol/index.ts';
import { buildChatTurns } from './chat-model.ts';
import { chatDraftKey, useChatDraftStore } from './chat-drafts.ts';
import { runOutcomeMessage } from './run-outcome.ts';
import { providerDisplayName } from './provider-label.ts';
import { useMulticaLocale } from './locale.ts';
import { Button } from '../ui/Button.tsx';
import { ChatComposer, ChatView } from '../ui/ChatView.tsx';
import { ConfirmDialog } from '../ui/ConfirmDialog.tsx';
import { EmptyState } from '../ui/EmptyState.tsx';
import { Modal } from '../ui/Modal.tsx';
import { Notice } from '../ui/Notice.tsx';
import { Popover } from '../ui/Popover.tsx';

export interface AgentChatPanelProps {
  call: HostCall;
  workspaceId: string;
  agent: AgentView;
  runtime?: RuntimeView | null;
  onEditAgent?: () => void;
  autoFocusKey?: string | number;
}

interface SendAttempt {
  text: string;
  conversationId: string;
  requestId: string;
  mode: 'composer' | 'resend';
  inPlaceAuthorized?: boolean;
  authorized?: boolean;
}

interface PermissionPrompt extends SendAttempt {
  scope: 'in_place' | 'autonomy';
}

function permissionScope(reason?: string): 'in_place' | 'autonomy' | null {
  if (reason === 'in_place_confirmation_required') return 'in_place';
  if (reason === 'permission_confirmation_required') return 'autonomy';
  return null;
}

function attemptHasScope(attempt: SendAttempt, scope: 'in_place' | 'autonomy'): boolean {
  return scope === 'in_place' ? attempt.inPlaceAuthorized === true : attempt.authorized === true;
}

export function AgentChatPanel(props: AgentChatPanelProps) {
  return <AgentChatSession key={`${props.workspaceId}:${props.agent.id}`} {...props} />;
}

function AgentChatSession({ call, workspaceId, agent, runtime, onEditAgent, autoFocusKey }: AgentChatPanelProps) {
  const locale = useMulticaLocale();
  const queryClient = useQueryClient();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [runLimit, setRunLimit] = useState(20);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [networkRetry, setNetworkRetry] = useState<SendAttempt | null>(null);
  const [permissionPrompt, setPermissionPrompt] = useState<PermissionPrompt | null>(null);
  const [extraEventsByRun, setExtraEventsByRun] = useState<Record<string, RunEvent[]>>({});
  const [fullTraceLoaded, setFullTraceLoaded] = useState<Record<string, boolean>>({});
  const [fullTraceLoadingRunId, setFullTraceLoadingRunId] = useState<string | null>(null);
  const [cancelingRunId, setCancelingRunId] = useState<string | null>(null);
  const [restoring, setRestoring] = useState(false);
  const initializedRef = useRef(false);
  const recentTriggerRef = useRef<HTMLButtonElement>(null);
  const firstRecentRef = useRef<HTMLButtonElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastAutoFocusRef = useRef<AgentChatPanelProps['autoFocusKey']>(autoFocusKey);

  const threadsQuery = useChatThreads(call, workspaceId, { agentId: agent.id });
  const historyQuery = useChatHistory(call, workspaceId, conversationId, runLimit);
  const runtimesQuery = useRuntimes(call, workspaceId);
  const runtimeObject = runtime ?? runtimesQuery.data?.find((item) => item.id === agent.runtimeId) ?? null;

  const draft = useChatDraftStore((state) => conversationId ? state.drafts[chatDraftKey(workspaceId, conversationId)] ?? '' : '');
  const setDraftValue = useChatDraftStore((state) => state.setDraft);
  const clearDraftValue = useChatDraftStore((state) => state.clearDraft);

  useEffect(() => {
    if (initializedRef.current || !threadsQuery.data) return;
    initializedRef.current = true;
    setConversationId(threadsQuery.data.threads[0]?.conversationId ?? crypto.randomUUID());
  }, [threadsQuery.data]);

  const composerDisabled = Boolean(agent.archivedAt) || !agent.runtimeId;

  useEffect(() => {
    if (autoFocusKey !== lastAutoFocusRef.current) {
      lastAutoFocusRef.current = autoFocusKey;
      if (!composerDisabled && conversationId) textareaRef.current?.focus();
    }
  }, [autoFocusKey, composerDisabled, conversationId]);

  const mergedEvents = useMemo(() => {
    const map: Record<string, RunEvent[]> = {};
    for (const run of historyQuery.data?.runs ?? []) {
      const bySequence = new Map<number, RunEvent>();
      for (const event of historyQuery.data?.eventsByRun[run.id]?.events ?? []) bySequence.set(event.sequence, event);
      for (const event of extraEventsByRun[run.id] ?? []) bySequence.set(event.sequence, event);
      map[run.id] = [...bySequence.values()].sort((a, b) => a.sequence - b.sequence);
    }
    return map;
  }, [historyQuery.data, extraEventsByRun]);
  const turns = useMemo(() => buildChatTurns(historyQuery.data?.runs ?? [], mergedEvents), [historyQuery.data, mergedEvents]);
  const omittedEventsByRun = useMemo(() => {
    const map: Record<string, number> = {};
    for (const run of historyQuery.data?.runs ?? []) {
      map[run.id] = fullTraceLoaded[run.id] ? 0 : historyQuery.data?.eventsByRun[run.id]?.omittedEvents ?? 0;
    }
    return map;
  }, [historyQuery.data, fullTraceLoaded]);

  const threads = threadsQuery.data?.threads ?? [];
  const currentThread = threads.find((thread) => thread.conversationId === conversationId);
  const runtimeLabel = runtimeObject ? `${providerDisplayName(runtimeObject.provider)} · ${runtimeObject.machineName}` : agent.runtimeId ?? locale.t('chat.runtimeUnboundHint');

  function selectConversation(next: string) {
    initializedRef.current = true;
    setConversationId(next);
    setRunLimit(20);
    setRecentOpen(false);
    setSendError(null);
    setActionError(null);
    setNetworkRetry(null);
  }

  async function sendOnce(attempt: SendAttempt): Promise<RunOutcome> {
    setSending(true);
    try {
      const payload: Record<string, unknown> = { agentId: agent.id, conversationId: attempt.conversationId, text: attempt.text };
      if (attempt.authorized) payload.authorized = true;
      if (attempt.inPlaceAuthorized) payload.inPlaceAuthorized = true;
      const outcome = await call<RunOutcome>('chat.send', payload, { workspaceId, requestId: attempt.requestId });
      if (outcome.status === 'queued') {
        if (attempt.mode === 'composer') clearDraftValue(workspaceId, attempt.conversationId);
        await queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });
      }
      return outcome;
    } finally {
      setSending(false);
    }
  }

  async function startSend(attempt: SendAttempt) {
    if (!attempt.text.trim() || sending || composerDisabled) return;
    const cleanAttempt = { ...attempt, text: attempt.text.trim() };
    try {
      const outcome = await sendOnce(cleanAttempt);
      if (outcome.status === 'queued') {
        setSendError(null);
        setNetworkRetry(null);
        return;
      }
      const scope = permissionScope(outcome.reason);
      if (scope && !attemptHasScope(cleanAttempt, scope)) {
        setSendError(null);
        setNetworkRetry(null);
        setPermissionPrompt({ ...cleanAttempt, scope });
      } else {
        setSendError(runOutcomeMessage(locale, outcome));
        setNetworkRetry(null);
      }
    } catch (cause) {
      setNetworkRetry(cleanAttempt);
      setSendError(locale.errorMessage(cause));
    }
  }

  function sendFromComposer() {
    if (!conversationId || !draft.trim() || sending || composerDisabled || permissionPrompt) return;
    void startSend({ text: draft, conversationId, requestId: crypto.randomUUID(), mode: 'composer' });
  }

  async function confirmPermissionPrompt(): Promise<boolean> {
    const prompt = permissionPrompt;
    if (!prompt) return false;
    const next: SendAttempt = {
      text: prompt.text,
      conversationId: prompt.conversationId,
      requestId: prompt.requestId,
      mode: prompt.mode,
      inPlaceAuthorized: prompt.scope === 'in_place' ? true : prompt.inPlaceAuthorized,
      authorized: prompt.scope === 'autonomy' ? true : prompt.authorized,
    };
    try {
      const outcome = await sendOnce(next);
      if (outcome.status === 'queued') {
        setNetworkRetry(null);
        setSendError(null);
        return true;
      }
      const nextScope = permissionScope(outcome.reason);
      if (nextScope && !attemptHasScope(next, nextScope)) {
        setPermissionPrompt({ ...next, scope: nextScope });
        return false;
      }
      setSendError(runOutcomeMessage(locale, outcome));
      setNetworkRetry(null);
      return true;
    } catch (cause) {
      setNetworkRetry(next);
      throw cause;
    }
  }

  async function cancelRun(runId: string) {
    setCancelingRunId(runId);
    setActionError(null);
    try {
      await call('run.cancel', { id: runId }, { workspaceId, requestId: crypto.randomUUID() });
      await queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] });
    } catch (cause) {
      setActionError(locale.errorMessage(cause));
    } finally {
      setCancelingRunId(null);
    }
  }

  async function restoreAgent() {
    setRestoring(true);
    setActionError(null);
    try {
      await call('agent.restore', { id: agent.id }, { workspaceId, requestId: crypto.randomUUID() });
      await Promise.all([invalidateTeam(queryClient), queryClient.invalidateQueries({ queryKey: ['runs', workspaceId] })]);
    } catch (cause) {
      setActionError(locale.errorMessage(cause));
    } finally {
      setRestoring(false);
    }
  }

  async function loadFullTrace(runId: string) {
    const omitted = historyQuery.data?.eventsByRun[runId]?.omittedEvents ?? 0;
    if (!omitted) return;
    setFullTraceLoadingRunId(runId);
    setActionError(null);
    try {
      const existing = [...(historyQuery.data?.eventsByRun[runId]?.events ?? []), ...(extraEventsByRun[runId] ?? [])];
      let cursor = existing.reduce((max, event) => Math.max(max, event.sequence), 0);
      const fetched: RunEvent[] = [];
      const seen = new Set(existing.map((event) => event.sequence));
      for (let page = 0; page < 100 && fetched.length < omitted; page += 1) {
        const batch = await call<RunEvent[]>('run.events', { runId, afterSequence: cursor, limit: 500 }, { workspaceId });
        if (!batch.length) break;
        for (const event of batch) {
          if (seen.has(event.sequence)) continue;
          seen.add(event.sequence);
          fetched.push(event);
        }
        const nextCursor = batch.reduce((max, event) => Math.max(max, event.sequence), cursor);
        if (nextCursor <= cursor) break;
        cursor = nextCursor;
      }
      setExtraEventsByRun((current) => ({ ...current, [runId]: [...(current[runId] ?? []), ...fetched] }));
      setFullTraceLoaded((current) => ({ ...current, [runId]: true }));
    } catch (cause) {
      setActionError(locale.errorMessage(cause));
    } finally {
      setFullTraceLoadingRunId(null);
    }
  }

  const statusStack = <>
    {runtimeObject && agent.runtimeId && runtimeObject.status !== 'online' ? <Notice tone="warning">{locale.t('chat.runtimeOfflineQueueHint')}</Notice> : null}
    {!agent.runtimeId ? <Notice tone="warning" actions={onEditAgent ? <Button size="sm" onClick={onEditAgent}>{locale.t('chat.editAgent')}</Button> : undefined}>{locale.t('chat.runtimeUnboundHint')}</Notice> : null}
    {agent.archivedAt ? <Notice tone="info" actions={<Button size="sm" busy={restoring} onClick={() => void restoreAgent()}>{locale.t('chat.restoreAgent')}</Button>}>{locale.t('chat.agentArchivedHint')}</Notice> : null}
    {(sendError || actionError) ? <Notice tone="error" onDismiss={() => { setSendError(null); setActionError(null); setNetworkRetry(null); }} dismissLabel={locale.t('common.close')}
      actions={networkRetry ? <Button size="sm" onClick={() => { const attempt = networkRetry; if (attempt) void startSend(attempt); }}>{locale.t('chat.retry')}</Button> : undefined}>{sendError ?? actionError}</Notice> : null}
  </>;

  function renderSurface(inDialog: boolean) {
    const displayTitle = currentThread?.title ?? (conversationId ? `${locale.t('chat.currentConversation')} · ${conversationId.slice(0, 8)}` : locale.t('chat.loading'));
    return <div className="multica-chat-surface">
      <div className="multica-chat-session-toolbar">
        <div className="multica-chat-conversation-heading"><strong>{displayTitle}</strong><span>{locale.t('chat.conversationAgentPrefix')}: {agent.name} · {runtimeLabel}</span></div>
        <div className="multica-chat-panel-actions">
          {historyQuery.data && historyQuery.data.runs.length >= runLimit && runLimit < 100 ? <Button variant="quiet" busy={historyQuery.isFetching} onClick={() => setRunLimit((value) => Math.min(100, value + 20))}>{locale.t('chat.loadOlder')}</Button> : null}
          <Button variant="quiet" onClick={() => { selectConversation(crypto.randomUUID()); }}>{locale.t('chat.newChat')}</Button>
          <Button ref={recentTriggerRef} variant="quiet" aria-haspopup="menu" aria-expanded={recentOpen} onClick={() => setRecentOpen((value) => !value)}>{locale.t('chat.recentChats')}</Button>
          {!inDialog ? <Button variant="secondary" onClick={() => { setRecentOpen(false); setDialogOpen(true); }}>{locale.t('chat.openInDialog')}</Button> : null}
        </div>
        {recentOpen ? <Popover anchorRef={recentTriggerRef} onClose={() => setRecentOpen(false)} role="menu" ariaLabel={locale.t('chat.recentChats')} preferredWidth={300} maxHeight={320} initialFocusRef={threads.length ? firstRecentRef : undefined}>
          {threads.length === 0 ? <p className="multica-chat-empty-menu">{locale.t('chat.noRecentChats')}</p> : threads.map((thread, index) => <button key={thread.conversationId} ref={index === 0 ? firstRecentRef : undefined} type="button" role="menuitem" className="multica-menu-item multica-chat-thread-option" onClick={() => selectConversation(thread.conversationId)}>
            <span className="multica-chat-thread-option-title">{thread.title}</span><small>{locale.t('chat.turnsCount', { count: thread.runCount })} · {locale.formatDate(thread.updatedAt)} · {locale.runStatusLabel(thread.lastStatus)}</small>
          </button>)}
        </Popover> : null}
      </div>
      <div className="multica-chat-status-stack">{statusStack}</div>
      {historyQuery.isPending ? <p className="multica-chat-loading" role="status">{locale.t('chat.loading')}</p> : null}
      {historyQuery.isError ? <Notice tone="error" actions={<Button size="sm" onClick={() => void historyQuery.refetch()}>{locale.t('chat.retry')}</Button>}>{locale.errorMessage(historyQuery.error)}</Notice> : null}
      <ChatView key={conversationId ?? 'unselected'} turns={turns}
        emptyState={<EmptyState title={locale.t('chat.emptyTitle', { name: agent.name })} description={locale.t('chat.emptyBody')} />}
        onCancelRun={(runId) => void cancelRun(runId)} onResendTurn={(turn) => {
          if (!conversationId) return;
          void startSend({ text: turn.userText, conversationId, requestId: crypto.randomUUID(), mode: 'resend' });
        }} resendDisabled={sending || composerDisabled}
        omittedEventsByRun={omittedEventsByRun} onLoadFullTrace={(runId) => void loadFullTrace(runId)} fullTraceLoadingRunId={fullTraceLoadingRunId} cancelingRunId={cancelingRunId} />
      <ChatComposer value={draft} onChange={(next) => { if (conversationId) setDraftValue(workspaceId, conversationId, next); }} onSend={sendFromComposer}
        disabled={composerDisabled || !conversationId} sending={sending} inputRef={textareaRef}
        footerNote={agent.workdirMode === 'in_place' && !composerDisabled ? locale.t('chat.confirmInPlaceTitle') : undefined} />
    </div>;
  }

  return <>
    <div className="multica-chat-panel">
      {dialogOpen ? <div className="multica-chat-inline-placeholder" role="status">{locale.t('chat.openInDialogHint')}</div> : renderSurface(false)}
    </div>
    {dialogOpen ? <Modal size="full" bodyLayout="fixed" title={agent.name} description={runtimeLabel} onClose={() => setDialogOpen(false)}>
      <div className="multica-chat-dialog-content">{renderSurface(true)}</div>
    </Modal> : null}
    {permissionPrompt ? <ConfirmDialog
      title={locale.t(permissionPrompt.scope === 'in_place' ? 'chat.confirmInPlaceTitle' : 'chat.confirmAutonomyTitle')}
      tone="primary"
      onClose={() => setPermissionPrompt(null)}
      confirmLabel={locale.t('chat.confirmSend')}
      onConfirm={confirmPermissionPrompt}
    ><p>{locale.t(permissionPrompt.scope === 'in_place' ? 'chat.confirmInPlaceBody' : 'chat.confirmAutonomyBody')}</p></ConfirmDialog> : null}
  </>;
}
