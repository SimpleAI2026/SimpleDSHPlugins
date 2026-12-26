import { eventsPullResultSchema, type MulticaEvent } from '../../shared/contracts/index.ts';
import type { QueryClient, QueryKey } from '@tanstack/react-query';

interface EventSourceOptions {
  workspaceId: string;
  call: <T>(action: string, payload: unknown, options?: { signal?: AbortSignal }) => Promise<T>;
  onEvent: (event: MulticaEvent) => void | Promise<void>;
  onReset?: () => void | Promise<void>;
  onError?: (error: unknown) => void;
  activePollMs?: number;
  hiddenPollMs?: number;
  isVisible?: () => boolean;
  schedule?: (callback: () => void, delay: number) => unknown;
  unschedule?: (handle: unknown) => void;
}

export function createEventSource(options: EventSourceOptions) {
  let cursor = 0;
  let stopped = true;
  let timer: unknown = null;
  let controller: AbortController | null = null;
  let inFlight: Promise<void> | null = null;
  let activePollMs = options.activePollMs ?? 1000;
  let hiddenPollMs = options.hiddenPollMs ?? 5000;
  const schedule = options.schedule ?? ((callback: () => void, delay: number) => setTimeout(callback, delay));
  const unschedule = options.unschedule ?? ((handle: unknown) => clearTimeout(handle as ReturnType<typeof setTimeout>));

  function scheduleNext() {
    if (stopped || timer !== null) return;
    const visible = options.isVisible?.() ?? true;
    timer = schedule(() => {
      timer = null;
      void pull();
    }, visible ? activePollMs : hiddenPollMs);
  }

  function pull(): Promise<void> {
    if (inFlight) return inFlight;
    const current = new AbortController();
    controller = current;
    let pending: Promise<void> | null = null;
    pending = (async () => {
      try {
        let hasMore = false;
        do {
          const raw = await options.call('events.pull', {
            workspaceId: options.workspaceId,
            afterSeq: cursor,
            limit: 200,
          }, { signal: current.signal });
          if (stopped || current.signal.aborted) return;
          const page = eventsPullResultSchema.parse(raw);
          if (page.pollMs) activePollMs = page.pollMs;
          if (page.hiddenPollMs) hiddenPollMs = page.hiddenPollMs;
          if (page.reset) {
            await options.onReset?.();
            cursor = page.nextSeq;
          } else {
            const ordered = [...page.events].sort((a, b) => a.seq - b.seq);
            for (const event of ordered) {
              if (event.seq <= cursor) continue;
              await options.onEvent(event);
              cursor = event.seq;
            }
          }
          hasMore = page.hasMore;
        } while (hasMore && !stopped && !current.signal.aborted);
      } catch (cause) {
        if (!stopped && !current.signal.aborted) options.onError?.(cause);
      } finally {
        if (inFlight === pending) inFlight = null;
        if (controller === current) controller = null;
        scheduleNext();
      }
    })();
    inFlight = pending;
    return pending;
  }

  return {
    start() {
      if (!stopped) return;
      stopped = false;
      void pull();
    },
    stop() {
      stopped = true;
      if (timer !== null) {
        unschedule(timer);
        timer = null;
      }
      controller?.abort();
      controller = null;
    },
    refresh: pull,
    idle: () => inFlight ?? Promise.resolve(),
    get cursor() { return cursor; },
  };
}

function eventQueryRoots(type: string): readonly string[] {
  if (type === 'issue.commented' || type === 'issue.mentioned') return ['issues', 'issue', 'activity', 'inbox'];
  if (type.startsWith('issue.')) return ['issues', 'issue', 'inbox'];
  if (type.startsWith('run.')) return ['runs', 'issues', 'issue', 'activity', 'team'];
  if (type.startsWith('attachment.')) return ['attachments'];
  if (type.startsWith('project.')) return ['projects'];
  if (type.startsWith('label.')) return ['labels'];
  if (type.startsWith('inbox.')) return ['inbox'];
  if (type.startsWith('agent.') || type.startsWith('runtime.') || type.startsWith('squad.')) return ['team'];
  if (type.startsWith('workspace.')) return ['workspaces'];
  return [];
}

export async function applyEventToQueryCache(queryClient: QueryClient, event: MulticaEvent): Promise<void> {
  const keys = eventQueryRoots(event.type);
  await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey: [queryKey] })));
}

export async function optimisticUpdate<T>({
  queryClient,
  queryKey,
  update,
  mutate,
  onError,
}: {
  queryClient: QueryClient;
  queryKey: QueryKey;
  update: (current: T | undefined) => T;
  mutate: () => Promise<unknown>;
  onError?: (error: unknown) => void;
}): Promise<boolean> {
  await queryClient.cancelQueries({ queryKey });
  const snapshot = queryClient.getQueryData<T>(queryKey);
  queryClient.setQueryData<T>(queryKey, (current) => update(current));
  try {
    await mutate();
    return true;
  } catch (cause) {
    if (snapshot === undefined) queryClient.removeQueries({ queryKey });
    else queryClient.setQueryData<T>(queryKey, snapshot);
    onError?.(cause);
    return false;
  } finally {
    await queryClient.invalidateQueries({ queryKey });
  }
}
