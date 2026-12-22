import { composeAiDispatchPrompt, createDispatchRequestId, NEW_SESSION_TARGET, type AiDispatchAdmission, type AiDispatchIntent, type AiDispatchOutcome } from './ai-dispatch.ts';
import { observable } from './observable.ts';

export interface AiState {
  /** The session picker is open for this intent. */
  intent: AiDispatchIntent | null;
  target: string;
  busy: boolean;
  error: string;
  /** The one AI action in progress, from the click until its result or a stop. */
  pending: { intent: AiDispatchIntent; session: AiDispatchAdmission | null } | null;
  success: { sessionId: string; label: string } | null;
  incomplete: { sessionId: string; label: string; reason: string } | null;
}

const initial: AiState = { intent: null, target: '', busy: false, error: '', pending: null, success: null, incomplete: null };

/**
 * Owns the dispatch-and-wait of one AI action. It lives with the plugin, so leaving
 * the workbench after admission neither aborts the wait nor drops the reply.
 */
export function createAiController({ call, t, say }: {
  call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>;
  t: (key: string) => string;
  say: (message: string) => void;
}) {
  const state = observable<AiState>(initial);
  const patch = (next: Partial<AiState>) => state.set((current) => ({ ...current, ...next }));
  let abort: AbortController | null = null;
  let attempt = 0;
  let inFlight = false;
  let resolvePending: ((outcome: AiDispatchOutcome) => void) | null = null;
  let preparedPaths: string[] | null = null;
  let createdSession = '';
  let requestId = '';

  const reset = () => {
    abort = null;
    inFlight = false;
    preparedPaths = null;
    createdSession = '';
    requestId = '';
  };

  const settle = (outcome: AiDispatchOutcome) => {
    const resolve = resolvePending;
    resolvePending = null;
    reset();
    patch({ pending: null });
    resolve?.(outcome);
  };

  const open = (intent: AiDispatchIntent): Promise<AiDispatchOutcome> => {
    if (resolvePending) {
      say(t('aiDispatchBusy'));
      return Promise.resolve({ status: 'busy' });
    }
    attempt += 1;
    abort?.abort();
    reset();
    const pending = new Promise<AiDispatchOutcome>((resolve) => { resolvePending = resolve; });
    state.set({ ...initial, intent, pending: { intent, session: null } });
    return pending;
  };

  const select = (target: string) => {
    if (!inFlight) patch({ target, error: '' });
  };

  /** Closes the picker before anything was admitted. */
  const cancel = (silent = false) => {
    const { intent } = state.get();
    if (!intent) return;
    attempt += 1;
    abort?.abort();
    patch({ intent: null, target: '', busy: false, error: '', incomplete: null });
    if (!silent) say(intent.cancelMessage || t('aiDispatchCancelled'));
    settle({ status: 'cancelled' });
  };

  /** Stops waiting for an admitted prompt; the Agent keeps running in its session. */
  const stop = () => {
    const { pending } = state.get();
    if (!pending?.session) return;
    attempt += 1;
    abort?.abort();
    patch({ incomplete: { sessionId: pending.session.sessionId, label: pending.session.label, reason: 'stopped' } });
    settle({ status: 'cancelled' });
  };

  const confirm = async ({ workspace, labelOf }: { workspace: string; labelOf: (sessionId: string) => string }) => {
    const { intent, target } = state.get();
    if (!intent || !target || inFlight) return;
    const controller = new AbortController();
    const current = ++attempt;
    abort = controller;
    inFlight = true;
    patch({ busy: true, error: '' });
    let admitted = false;
    let sessionId = '';
    let beforeSeq: number | null = null;
    let label = '';
    let sentId = '';
    try {
      let paths = preparedPaths;
      if (intent.images && intent.images.length > 0 && paths === null) {
        const prepared = await call('session_prepare_images', { workspace: workspace || undefined, images: intent.images }, controller.signal);
        if (current !== attempt) return;
        const next = Array.isArray(prepared?.images)
          ? prepared.images.map((image: any) => (typeof image?.path === 'string' ? image.path : '')).filter(Boolean)
          : [];
        if (next.length !== intent.images.length) throw new Error(t('aiDispatchFailed'));
        preparedPaths = next;
        paths = next;
      }

      sessionId = target === NEW_SESSION_TARGET ? createdSession : target;
      if (target === NEW_SESSION_TARGET && !sessionId) {
        const created = await call('session_create', { workspace: workspace || undefined }, controller.signal);
        if (current !== attempt) return;
        sessionId = typeof created?.sessionId === 'string' ? created.sessionId.trim() : '';
        if (!sessionId) throw new Error(t('aiDispatchFailed'));
        createdSession = sessionId;
      }

      if (!requestId) requestId = createDispatchRequestId();
      sentId = requestId;
      const prompt = composeAiDispatchPrompt(intent, paths ?? []);
      const result = await call('session_prompt', { sessionId, prompt, requestId: sentId }, controller.signal);
      if (current !== attempt) return;
      if (result?.accepted !== true || !Number.isSafeInteger(result?.beforeSeq)) throw new Error(t('aiDispatchFailed'));
      beforeSeq = result.beforeSeq as number;
      admitted = true;

      label = labelOf(sessionId);
      const admission = { sessionId, requestId: sentId, label };
      try {
        intent.onAdmitted?.(admission);
      } catch {
        /* 发起组件的遮罩更新失败不应中断已经受理的等待。 */
      }
      patch({ intent: null, target: '', busy: false, error: '', success: null, incomplete: null, pending: { intent, session: admission } });

      const waited = await call('session_wait', { sessionId, afterSeq: beforeSeq }, controller.signal);
      if (current !== attempt) return;
      if (waited?.completed === true) {
        const text = typeof waited?.text === 'string' ? waited.text.trim() : '';
        if (text) {
          patch({ success: { sessionId, label } });
          settle({ status: 'completed', sessionId, requestId: sentId, text });
          return;
        }
        patch({ incomplete: { sessionId, label, reason: 'empty' } });
        settle({ status: 'incomplete', sessionId, requestId: sentId, reason: 'empty' });
        return;
      }
      const reason = typeof waited?.reason === 'string' && waited.reason ? waited.reason : 'incomplete';
      patch({ incomplete: { sessionId, label, reason } });
      settle({ status: 'incomplete', sessionId, requestId: sentId, reason });
    } catch (error: any) {
      if (current !== attempt) return;
      if (!admitted) {
        abort = null;
        inFlight = false;
        patch({ busy: false, ...(controller.signal.aborted ? {} : { error: error?.message || t('aiDispatchFailed') }) });
        return;
      }
      patch({ incomplete: { sessionId, label, reason: 'error' } });
      settle({ status: 'incomplete', sessionId, requestId: sentId, reason: 'error', message: error?.message });
    }
  };

  return {
    state,
    open,
    select,
    cancel,
    confirm,
    stop,
    /** The workbench closed: nothing that was not admitted may stay pending. */
    leave() {
      if (state.get().intent) cancel(true);
    },
    dismissSuccess: () => patch({ success: null }),
    dismissIncomplete: () => patch({ incomplete: null }),
    dispose() {
      attempt += 1;
      abort?.abort();
      settle({ status: 'cancelled' });
    },
  };
}

export type AiController = ReturnType<typeof createAiController>;
