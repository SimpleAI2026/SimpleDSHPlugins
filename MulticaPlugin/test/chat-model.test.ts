import assert from 'node:assert/strict';
import test from 'node:test';
import { buildChatTurn, buildChatTurns, deriveThreadTitle, summarizeToolInput } from '../src/client/app/chat-model.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import type { ProviderEvent, RunEvent } from '../src/shared/runtime-protocol/index.ts';

function run(id: string, overrides: Partial<RunView> = {}): RunView {
  return {
    id, workspaceId: 'ws', issueId: null, agentId: 'agent', runtimeId: 'runtime', status: 'completed', attempt: 1, retryOf: null,
    prompt: 'user prompt', output: null, error: null, failureReason: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:01.000Z', completedAt: '2026-01-01T00:00:01.000Z',
    triggerType: 'chat', triggerId: 'thread', triggerMemberId: null, squadId: null, providerSessionId: 'S', lease: null, continuity: 'new',
    workdirMode: 'worktree', workdirPath: '/tmp', baseCommit: null, branch: null, permissionMode: 'default', authorizedAt: null,
    pid: null, processStartedAt: null, processFingerprint: null, processCleanupConfirmed: true, usage: {}, revision: 1, startedAt: null,
    model: null, reasoningEffort: null, effectiveModel: null, effectiveReasoningEffort: null, modelSnapshotSource: 'agent', ...overrides,
  };
}

let seq = 0;
function ev(event: ProviderEvent, sequence = ++seq): RunEvent {
  return { id: crypto.randomUUID(), runId: 'r', sequence, provider: 'claude', providerType: event.type, event, truncated: false, omittedBytes: 0, createdAt: '2026-01-01T00:00:00.000Z' };
}

test('message delta/final deduplication, replacement and text continuity breaks', () => {
  const turn = buildChatTurn(run('r'), [
    ev({ type: 'message', content: 'Hello ', delta: true }, 1),
    ev({ type: 'message', content: 'world', delta: true }, 2),
    ev({ type: 'message', content: 'Hello world!', delta: false }, 3),
    ev({ type: 'tool_use', callId: 'c1', tool: 'Bash', input: { command: 'echo ok' } }, 4),
    ev({ type: 'message', content: 'After tool', delta: true }, 5),
    ev({ type: 'message', content: ' ignored whitespace  ', delta: false }, 6),
    ev({ type: 'thinking', content: 'plan ', delta: true }, 7),
    ev({ type: 'thinking', content: 'more', delta: true }, 8),
    ev({ type: 'message', content: 'Final paragraph', delta: false }, 9),
  ]);
  const texts = turn.blocks.flatMap((block) => block.kind === 'text' ? [block.text] : []);
  assert.deepEqual(texts, ['Hello world!', 'After tool', ' ignored whitespace  ', 'Final paragraph']);
  const thinking = turn.blocks.filter((block) => block.kind === 'thinking');
  assert.deepEqual(thinking, [{ kind: 'thinking', text: 'plan more' }]);
});

test('tools pair by callId with orphan fallback, no protocol bubbles, output fallback and error rules', () => {
  const turn = buildChatTurn(run('r'), [
    ev({ type: 'tool_use', callId: 'a', tool: 'Bash', input: { command: "bash -lc 'npm test'" } }, 1),
    ev({ type: 'tool_use', callId: 'b', tool: 'Read', input: { file_path: '/a/b/notes.md' } }, 2),
    ev({ type: 'tool_result', callId: 'b', tool: 'Read', output: 'notes body' }, 3),
    ev({ type: 'tool_result', callId: 'a', tool: 'Bash', output: 'PASS', failed: false }, 4),
    ev({ type: 'tool_result', callId: 'orphan', tool: 'Glob', output: 'files' }, 5),
    ev({ type: 'status', status: 'steering_accepted' }, 6),
    ev({ type: 'usage', model: 'm', usage: {} }, 7),
    ev({ type: 'unknown', providerType: 'raw', raw: { huge: true } }, 8),
  ]);
  const tools = turn.blocks.filter((block) => block.kind === 'tool');
  assert.equal(tools.length, 3);
  assert.deepEqual(tools.map((block) => block.kind === 'tool' ? block.callId : ''), ['a', 'b', 'orphan']);
  assert.equal(tools[0]?.kind === 'tool' ? tools[0].resultText : '', 'PASS');
  assert.equal(tools[1]?.kind === 'tool' ? tools[1].resultText : '', 'notes body');
  assert.equal(tools[0]?.kind === 'tool' ? tools[0].summary : '', 'npm test');
  assert.equal(tools[1]?.kind === 'tool' ? tools[1].summary : '', 'b/notes.md');
  assert.equal(turn.blocks.some((block) => block.kind === 'text'), false);

  const fallback = buildChatTurn(run('r2', { output: 'Final answer from run' }), [ev({ type: 'thinking', content: 'only thought', delta: true }, 1)]);
  assert.equal(fallback.blocks.at(-1)?.kind, 'text');
  const lastBlock = fallback.blocks.at(-1);
  assert.equal(lastBlock?.kind === 'text' ? lastBlock.text : '', 'Final answer from run');

  const failed = buildChatTurn(run('r3', { status: 'failed', error: 'Network timeout' }), [
    ev({ type: 'error', message: 'Network timeout', retryable: true }, 1),
    ev({ type: 'error', message: 'Specific connection refused detail', retryable: true }, 2),
  ]);
  assert.equal(failed.errorText, 'Network timeout\nSpecific connection refused detail');
  const cancelled = buildChatTurn(run('r4', { status: 'cancelled', error: 'Cancelled by user' }), [ev({ type: 'error', message: 'Cancelled by user', retryable: false }, 1)]);
  assert.equal(cancelled.errorText, null);
});

test('turn ordering, tool input priority/120 truncation and thread titles', () => {
  const first = run('b', { createdAt: '2026-01-02T00:00:00.000Z' });
  const second = run('a', { createdAt: '2026-01-01T00:00:00.000Z' });
  assert.deepEqual(buildChatTurns([first, second], {}).map((item) => item.runId), ['a', 'b']);
  assert.equal(summarizeToolInput({ query: 'search first', command: 'other' }), 'search first');
  assert.equal(summarizeToolInput({ path: '/very/deep/tree/file.ts', pattern: 'pattern-later' }), 'tree/file.ts');
  assert.equal(summarizeToolInput({ pattern: 'needle' }), 'needle');
  assert.equal(summarizeToolInput({ command: `sh -c "${'x'.repeat(150)}"` }).length, 121);
  assert.equal(summarizeToolInput({ description: 'desc' }), 'desc');
  assert.equal(summarizeToolInput({ prompt: 'prompt text' }), 'prompt text');
  assert.equal(summarizeToolInput({ skill: 'skill-name' }), 'skill-name');
  assert.equal(summarizeToolInput({ other: 'fallback value' }), 'fallback value');
  assert.equal(summarizeToolInput({}), '');
  assert.equal(deriveThreadTitle('  hello\n  world  '), 'hello world');
  assert.equal(Array.from(deriveThreadTitle('字'.repeat(50))).length, 41);
});
