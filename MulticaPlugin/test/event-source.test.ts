import assert from 'node:assert/strict';
import test from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { applyEventToQueryCache, createEventSource, optimisticUpdate } from '../src/client/api/event-source.ts';
import type { MulticaEvent } from '../src/shared/contracts/index.ts';

function event(seq: number, type = 'issue.updated'): MulticaEvent {
  return {
    seq,
    workspaceId: crypto.randomUUID(),
    type,
    entityId: 'entity-1',
    entityVersion: seq,
    occurredAt: new Date().toISOString(),
  };
}

test('event source orders, deduplicates, drains pages, and schedules visible polling', async () => {
  const workspaceId = crypto.randomUUID();
  const received: number[] = [];
  let callCount = 0;
  let scheduledDelay = 0;
  const source = createEventSource({
    workspaceId,
    activePollMs: 1000,
    hiddenPollMs: 5000,
    schedule: (_callback, delay) => {
      scheduledDelay = delay;
      return 1;
    },
    unschedule: () => {},
    call: async <T>(_action: string, payload: unknown): Promise<T> => {
      callCount += 1;
      const afterSeq = (payload as { afterSeq: number }).afterSeq;
      if (afterSeq === 0) return {
        events: [event(2), event(1), event(2)],
        nextSeq: 2,
        reset: false,
        hasMore: true,
      } as T;
      return { events: [], nextSeq: afterSeq, reset: false, hasMore: false } as T;
    },
    onEvent: (item) => { received.push(item.seq); },
  });
  source.start();
  await source.idle();
  assert.deepEqual(received, [1, 2]);
  assert.equal(source.cursor, 2);
  assert.equal(callCount, 2);
  assert.equal(scheduledDelay, 1000);
  source.stop();
});

test('reset waits for a snapshot and hidden polling uses the longer interval', async () => {
  const workspaceId = crypto.randomUUID();
  let resets = 0;
  let scheduledDelay = 0;
  const source = createEventSource({
    workspaceId,
    isVisible: () => false,
    schedule: (_callback, delay) => { scheduledDelay = delay; return 1; },
    unschedule: () => {},
    call: async <T>(): Promise<T> => ({
      events: [event(9)],
      nextSeq: 10,
      reset: true,
      hasMore: false,
    } as T),
    onEvent: () => {},
    onReset: () => { resets += 1; },
  });
  source.start();
  await source.idle();
  assert.equal(resets, 1);
  assert.equal(source.cursor, 10);
  assert.equal(scheduledDelay, 5000);
  source.stop();
});

test('optimistic updates roll back and invalidate on failure', async (t) => {
  const queryClient = new QueryClient();
  t.after(() => queryClient.clear());
  const queryKey = ['issue', 'issue-1'] as const;
  queryClient.setQueryData(queryKey, { status: 'todo' });
  let reported = false;
  const result = await optimisticUpdate<{ status: string }>({
    queryClient,
    queryKey,
    update: (current) => ({ status: current?.status === 'todo' ? 'in_progress' : 'todo' }),
    mutate: async () => { throw new Error('rejected'); },
    onError: () => { reported = true; },
  });
  assert.equal(result, false);
  assert.equal(reported, true);
  assert.deepEqual(queryClient.getQueryData(queryKey), { status: 'todo' });
  assert.equal(queryClient.getQueryState(queryKey)?.isInvalidated, true);
  queryClient.setQueryData(['issues'], []);
  const issueEvent = event(1, 'issue.updated');
  await applyEventToQueryCache(queryClient, issueEvent);
  assert.equal(queryClient.getQueryState(['issues'])?.isInvalidated, true);
  queryClient.clear();
});


test('Host-advertised polling intervals override Client defaults', async () => {
  let scheduledDelay = 0;
  const source = createEventSource({
    workspaceId: crypto.randomUUID(),
    schedule: (_callback, delay) => { scheduledDelay = delay; return 1; },
    unschedule: () => {},
    call: async <T>(): Promise<T> => ({ events: [], nextSeq: 0, reset: false, hasMore: false, pollMs: 250, hiddenPollMs: 9000 } as T),
    onEvent: () => {},
  });
  source.start();
  await source.idle();
  assert.equal(scheduledDelay, 250);
  source.stop();
});


test('TEST-18d every Host event invalidates a query and dead comment roots stay inert', async (t) => {
  const queryClient = new QueryClient();
  t.after(() => queryClient.clear());
  const roots = ['issues', 'issue', 'activity', 'runs', 'team', 'inbox', 'workspaces', 'attachments', 'projects', 'labels'];
  const hostTypes = [
    'workspace.created', 'workspace.updated', 'issue.created', 'issue.updated', 'issue.deleted', 'issue.commented', 'issue.mentioned',
    'issue.relation_added', 'issue.relation_removed', 'issue.blockers_done', 'issue.subscription', 'issue.unsubscribed',
    'run.queued', 'run.status', 'run.event', 'run.completed', 'run.continuity', 'run.workdir', 'run.diff',
    'attachment.created', 'project.created', 'label.created', 'inbox.created', 'inbox.read', 'inbox.read_all', 'inbox.archived',
    'inbox.restored', 'inbox.snoozed', 'inbox.snooze_ended', 'inbox.undo', 'inbox.preference', 'agent.created', 'agent.updated',
    'agent.environment', 'agent.archived', 'agent.restored', 'runtime.updated', 'squad.created', 'squad.updated', 'squad.archived', 'squad.delegated',
  ];
  for (const type of hostTypes) {
    for (const root of roots) queryClient.setQueryData([root], { stale: false });
    await applyEventToQueryCache(queryClient, event(1, type));
    assert.ok(roots.some((root) => queryClient.getQueryState([root])?.isInvalidated), `${type} must invalidate at least one query root`);
    queryClient.clear();
  }
  for (const root of roots) queryClient.setQueryData([root], { stale: false });
  await applyEventToQueryCache(queryClient, event(1, 'comment.created'));
  assert.equal(roots.some((root) => queryClient.getQueryState([root])?.isInvalidated), false, 'dead comment event roots must not be registered');
});
