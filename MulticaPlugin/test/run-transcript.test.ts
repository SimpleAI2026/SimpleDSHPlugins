import assert from 'node:assert/strict';
import test from 'node:test';
import type { RunEvent } from '../src/shared/runtime-protocol/index.ts';
import { buildSteps } from '../overlays/packages/views/common/task-transcript/build-steps.ts';
import { redactSecrets } from '../upstream/packages/core/security/redact-secrets.ts';

function event(sequence: number, value: RunEvent['event'], createdAt: string): RunEvent {
  return {
    id: crypto.randomUUID(), runId: crypto.randomUUID(), sequence, provider: 'claude', providerType: value.type,
    event: value, truncated: false, omittedBytes: 0, createdAt,
  };
}

test('transcript pairs calls by opaque ID, keeps orphan results, and retains unknown events', () => {
  const runId = crypto.randomUUID();
  const first = event(1, { type: 'tool_use', callId: 'a', tool: 'Read', input: { path: 'a.ts' } }, '2026-01-01T00:00:00.000Z');
  const second = event(2, { type: 'tool_use', callId: 'b', tool: 'Read', input: { path: 'b.ts' } }, '2026-01-01T00:00:01.000Z');
  const secondResult = event(3, { type: 'tool_result', callId: 'b', tool: 'Read', output: 'second' }, '2026-01-01T00:00:03.000Z');
  const orphan = event(4, { type: 'tool_result', callId: 'missing', tool: 'Bash', output: 'orphan' }, '2026-01-01T00:00:04.000Z');
  const unknown = event(5, { type: 'unknown', providerType: 'future_event', raw: { value: 1 } }, '2026-01-01T00:00:05.000Z');
  for (const item of [first, second, secondResult, orphan, unknown]) item.runId = runId;
  const steps = buildSteps([first, second, secondResult, orphan, unknown]);
  assert.equal(steps.length, 4);
  assert.equal(steps[0]?.kind, 'call');
  assert.equal(steps[1]?.kind, 'call');
  assert.equal(steps[1]?.kind === 'call' && steps[1].result?.sequence, 3);
  assert.equal(steps[1]?.kind === 'call' && steps[1].durationMs, 2000);
  assert.equal(steps[2]?.kind === 'call' && steps[2].result?.sequence, 4);
  assert.equal(steps[3]?.kind, 'unknown');
});

test('client-side fallback redacts common secrets without changing ordinary output', () => {
  const token = `ghp_${'a'.repeat(36)}`;
  assert.equal(redactSecrets(`GitHub token: ${token}`).includes(token), false);
  assert.equal(redactSecrets('ordinary test output'), 'ordinary test output');
});
