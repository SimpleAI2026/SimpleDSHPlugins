import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ProviderEvent } from '../src/shared/runtime-protocol/index.ts';
import { AntigravityAdapter, filterAntigravityArgs } from '../src/host/agent/providers/antigravity.ts';
import { AntigravityProtocol, normalizeAntigravityToolInput } from '../src/host/agent/providers/antigravity-protocol.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import type { ProviderExecution } from '../src/host/agent/providers/types.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FAKE = fileURLToPath(new URL('./fixtures/fake-antigravity-cli.ts', import.meta.url));
const GOLDEN = fileURLToPath(new URL('./fixtures/providers/antigravity/normal.jsonl', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

interface FakeOptions {
  sessionId?: string | null;
  startupTimeoutMs?: number;
  maxLineBytes?: number;
  hookSteer?: (input: { runId: string; conversationId: string; cwd: string; guidance: string }) => Promise<{ accepted: boolean; receipt?: string }>;
  interact?: (execution: ProviderExecution) => Promise<void>;
}

async function startFake(t: TestContext, mode: string, options: FakeOptions = {}) {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-agy-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'agy.ts');
  copyFileSync(FAKE, executable);
  writeFileSync(executable, readFileSync(executable, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
  chmodSync(executable, 0o755);
  const argumentLog = path.join(root, 'args.json');
  const rawLog = new FileRawLog(path.join(root, 'raw.jsonl'));
  const adapter = new AntigravityAdapter(executable, {
    stateDir: root,
    startupTimeoutMs: options.startupTimeoutMs,
    hookSteer: options.hookSteer,
  });
  const controller = new AbortController();
  const execution = await adapter.execute({
    runId: crypto.randomUUID(), issueId: crypto.randomUUID(), prompt: 'Implement the fixture', instructions: '',
    model: null, customArgs: [], cwd: root,
    env: { FAKE_AGY_MODE: mode, FAKE_AGY_ARGS: argumentLog, SYNTHETIC_SECRET: 'secret-value' },
    secretValues: ['secret-value'], sessionId: options.sessionId ?? null,
    permissionMode: 'isolated-autonomous', signal: controller.signal, rawLog,
    maxLineBytes: options.maxLineBytes ?? 65536,
  });
  t.after(async () => {
    await execution.stop();
    await rawLog.close();
  });
  return { execution, rawLog, argumentLog, root };
}

async function runFake(t: TestContext, mode: string, options: FakeOptions = {}) {
  const started = await startFake(t, mode, options);
  const events: ProviderEvent[] = [];
  const [result] = await Promise.all([
    started.execution.result,
    (async () => { for await (const event of started.execution.events) events.push(event); })(),
    (async () => {
      if (!options.interact) return;
      await started.execution.ready;
      await options.interact(started.execution);
    })(),
  ]);
  await started.execution.stop();
  await started.rawLog.close();
  return { result, events, argumentLog: started.argumentLog, root: started.root };
}

test('Antigravity golden JSONL retains tool ERROR, canonical text, conversation, and usage', () => {
  const protocol = new AntigravityProtocol();
  const events: ProviderEvent[] = [];
  for (const line of readFileSync(GOLDEN, 'utf8').split('\n')) {
    if (line.trim()) events.push(...protocol.normalize(JSON.parse(line)));
  }
  const result = protocol.final({ code: 0, stderr: '', durationMs: 1, continuity: 'new', cancelled: false, logPath: path.join(TMP_ROOT, 'missing-log') });
  assert.equal(result.status, 'completed');
  assert.equal(result.output, 'Completed with a visible tool error');
  assert.equal(result.sessionId, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  assert.equal(result.usage['antigravity-test']?.inputTokens, 8);
  const toolResult = events.find((event) => event.type === 'tool_result');
  assert.equal(toolResult?.failed, true);
  assert.match(toolResult?.output ?? '', /TOOL_ERROR: synthetic failure/);
});

test('Antigravity normalizes tools without duplicate steps and keeps text and usage separate', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { result, events, root } = await runFake(t, 'normal');
  assert.equal(result.status, 'completed');
  assert.equal(result.output, 'Implemented by fake Antigravity');
  assert.equal(result.sessionId, 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
  assert.equal(result.usage['antigravity-test']?.inputTokens, 10);
  assert.deepEqual(normalizeAntigravityToolInput({ CommandLine: 'echo fixture', CodeContent: '' }), { command: 'echo fixture', content: '' });
  assert.equal(events.filter((event) => event.type === 'tool_use').length, 1);
  assert.equal(events.filter((event) => event.type === 'tool_result').length, 1);
  assert.equal(events.filter((event) => event.type === 'message').map((event) => event.content).join(''), result.output);
  assert.equal(JSON.stringify(events).includes('secret-value'), false);
  assert.equal(readFileSync(path.join(root, 'raw.jsonl'), 'utf8').includes('secret-value'), false);
});

test('Antigravity preserves all 400 tool lifecycles under bounded-consumer backpressure', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { result, events } = await runFake(t, 'burst');
  assert.equal(result.status, 'completed');
  assert.equal(new Set(events.filter((event) => event.type === 'tool_use').map((event) => event.callId)).size, 400);
  assert.equal(new Set(events.filter((event) => event.type === 'tool_result').map((event) => event.callId)).size, 400);
});

test('tool ERROR is terminal and later DONE snapshots cannot duplicate or hide it', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { events } = await runFake(t, 'tool-error');
  const results = events.filter((event) => event.type === 'tool_result');
  assert.equal(results.length, 1);
  assert.equal(results[0]?.failed, true);
  assert.ok(results[0]?.output.includes('TOOL_ERROR: synthetic failure'));
});

test('empty stdout recovers only the current transcript turn and otherwise fails visibly', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const recovered = await runFake(t, 'empty');
  assert.equal(recovered.result.status, 'completed');
  assert.equal(recovered.result.output, 'Recovered current answer');
  assert.equal(recovered.result.output.includes('old answer'), false);
  assert.ok(recovered.events.some((event) => event.type === 'message' && event.content === 'Recovered current answer'));
  const missing = await runFake(t, 'empty-no-transcript');
  assert.equal(missing.result.status, 'failed');
  assert.match(missing.result.error ?? '', /without stdout/);
});

test('Antigravity resume rejection starts a marked fresh conversation', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { result, events, argumentLog } = await runFake(t, 'resume-reject', { sessionId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' });
  assert.equal(result.status, 'completed');
  assert.equal(result.continuity, 'fresh-fallback');
  assert.ok(events.some((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback'));
  assert.equal(readFileSync(argumentLog, 'utf8').includes('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), false);
  assert.deepEqual(filterAntigravityArgs(['--conversation', 'other', '-i']).blocked, ['--conversation', '-i'].sort());
});

test('Antigravity steering requires an explicit hook receipt and unsupported interrupt still cleans up', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  let withoutHook = true;
  await runFake(t, 'normal', {
    interact: async (execution) => { withoutHook = (await execution.steer('Continue')).accepted; },
  });
  assert.equal(withoutHook, false);
  let withHook = false;
  await runFake(t, 'normal', {
    hookSteer: async ({ conversationId, guidance }) => ({ accepted: conversationId.length > 0 && guidance === 'Continue', receipt: 'hook-receipt' }),
    interact: async (execution) => { withHook = (await execution.steer('Continue')).accepted; },
  });
  assert.equal(withHook, true);
  let interruptAccepted = true;
  const cancelled = await runFake(t, 'wait-cancel', {
    interact: async (execution) => {
      interruptAccepted = (await execution.interrupt()).accepted;
      await execution.stop();
    },
  });
  assert.equal(interruptAccepted, false);
  assert.equal(cancelled.result.status, 'cancelled');
});

test('startup timeout cleans the process tree and oversized input does not hide later results', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const timeout = await runFake(t, 'hang', { startupTimeoutMs: 30 });
  assert.equal(timeout.result.status, 'failed');
  assert.equal(timeout.result.failureReason, 'provider_timeout');
  assert.equal(timeout.result.retryable, true);
  const oversized = await runFake(t, 'oversized', { maxLineBytes: 256 });
  assert.equal(oversized.result.status, 'completed');
  assert.equal(oversized.result.output, 'Implemented by fake Antigravity');
  assert.ok(oversized.events.some((event) => event.type === 'unknown' && event.providerType === 'truncated-json'));
});

test('plain-text compatibility preserves content without stream-json', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { result, events } = await runFake(t, 'plain');
  assert.equal(result.status, 'completed');
  assert.equal(result.output, 'Plain answer');
  assert.equal(events.map((event) => event.type === 'message' ? event.content : '').join(''), 'Plain answer');
});
