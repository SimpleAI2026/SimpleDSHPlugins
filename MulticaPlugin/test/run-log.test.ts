import assert from 'node:assert/strict';
import test from 'node:test';
import { buildRunTimeline, formatRunDuration, type RunRecord } from '../overlays/packages/views/issues/components/issue-run-timeline.ts';

function run(id: string, status: RunRecord['status'], createdAt: string): RunRecord {
  return {
    id, workspaceId: crypto.randomUUID(), issueId: crypto.randomUUID(), agentId: crypto.randomUUID(), runtimeId: crypto.randomUUID(),
    status, attempt: 1, retryOf: null, providerSessionId: null, failureReason: null, createdAt, updatedAt: createdAt,
    completedAt: status === 'completed' ? '2026-01-01T00:02:00.000Z' : null,
    triggerType: 'assigned', workdirPath: '/synthetic/worktree', branch: null, permissionMode: 'default', continuity: 'new',
    output: null, error: null, usage: {}, revision: 1, startedAt: status === 'queued' ? null : createdAt,
  };
}

test('run timeline keeps active work visible and computes provider-reported usage without prices', () => {
  const queued = run(crypto.randomUUID(), 'queued', '2026-01-01T00:00:00.000Z');
  const running = run(crypto.randomUUID(), 'running', '2026-01-01T00:01:00.000Z');
  const completed = run(crypto.randomUUID(), 'completed', '2026-01-01T00:00:30.000Z');
  completed.usage = { model: { inputTokens: 10, outputTokens: 4 } };
  const timeline = buildRunTimeline([completed, running, queued], Date.parse('2026-01-01T00:03:00.000Z'));
  assert.equal(timeline.activeCount, 2);
  assert.equal(timeline.failedCount, 0);
  assert.equal(timeline.inputTokens, 10);
  assert.equal(timeline.outputTokens, 4);
  assert.deepEqual(timeline.runs.map((item) => item.task.id), [queued.id, completed.id, running.id]);
  assert.equal(timeline.runs.find((item) => item.task.id === completed.id)?.durationMs, 90000);
  assert.equal(formatRunDuration(90000), '1m 30s');
  assert.equal(formatRunDuration(null), '—');
});
