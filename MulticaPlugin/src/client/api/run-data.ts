import { useCallback, useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { runEventSchema, type RunEvent } from '../../shared/runtime-protocol/index.ts';
import type { HostCall } from '../types.ts';
import type { RunRecord } from '@multica/views/issues/components/issue-run-timeline';
import { createEventSource } from './event-source.ts';

export function useRuns(call: HostCall, workspaceId: string | undefined, issueId: string | null) {
  return useQuery({
    queryKey: ['runs', workspaceId, issueId],
    enabled: Boolean(workspaceId && issueId),
    queryFn: () => call<RunRecord[]>('run.list', { issueId, limit: 200 }, { workspaceId }),
  });
}

export function useRunEvents(call: HostCall, workspaceId: string, runId: string, active: boolean) {
  const [events, setEvents] = useState<RunEvent[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(true);
  const [resetCount, setResetCount] = useState(0);
  const [droppedBefore, setDroppedBefore] = useState(0);
  const cursor = useRef(0);
  const bySequence = useRef(new Map<number, RunEvent>());
  const inFlight = useRef<Promise<void> | null>(null);
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);

  const load = useCallback((reset: boolean): Promise<void> => {
    const requestGeneration = generation.current;
    const requestController = controller.current;
    const previous = inFlight.current ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(async () => {
      const isCurrent = () => generation.current === requestGeneration && !requestController?.signal.aborted;
      if (reset && isCurrent()) {
        cursor.current = 0;
        bySequence.current.clear();
        setEvents([]);
        setResetCount((value) => value + 1);
      }
      try {
        let hasMore = true;
        while (hasMore && isCurrent()) {
          const page = await call<RunEvent[]>('run.events', { runId, afterSequence: cursor.current, limit: 200 }, {
            workspaceId,
            signal: requestController?.signal,
          });
          if (!isCurrent()) return;
          const parsed = page.map((event) => runEventSchema.parse(event));
          const previousCursor = cursor.current;
          for (const event of parsed) {
            if (event.sequence <= cursor.current) continue;
            bySequence.current.set(event.sequence, event);
            cursor.current = Math.max(cursor.current, event.sequence);
          }
          const ordered = [...bySequence.current.values()].sort((a, b) => a.sequence - b.sequence);
          if (ordered.length > 10000) {
            const dropped = ordered.length - 10000;
            bySequence.current = new Map(ordered.slice(dropped).map((event) => [event.sequence, event]));
            setDroppedBefore((value) => value + dropped);
            setEvents(ordered.slice(dropped));
          } else {
            setEvents(ordered);
          }
          hasMore = parsed.length === 200 && cursor.current > previousCursor;
        }
        if (isCurrent()) setError(null);
      } catch (cause) {
        if (isCurrent()) setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        if (isCurrent()) setPending(false);
      }
    });
    inFlight.current = next;
    void next.then(() => {
      if (inFlight.current === next) inFlight.current = null;
    });
    return next;
  }, [call, runId, workspaceId]);

  useEffect(() => {
    if (!active) return;
    const local = new AbortController();
    controller.current = local;
    generation.current += 1;
    setPending(true);
    setError(null);
    void load(true);
    const source = createEventSource({
      workspaceId,
      call,
      isVisible: () => typeof document === 'undefined' || document.visibilityState !== 'hidden',
      onEvent: (event) => event.type === 'run.event' && event.entityId === runId ? load(false) : undefined,
      onReset: () => load(true),
      onError: (cause) => setError(cause instanceof Error ? cause.message : String(cause)),
    });
    source.start();
    return () => {
      source.stop();
      local.abort();
      if (controller.current === local) controller.current = null;
      generation.current += 1;
      setPending(false);
    };
  }, [active, call, load, runId, workspaceId]);

  return { events, error, pending, resetCount, droppedBefore, refresh: () => load(false) };
}
