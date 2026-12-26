import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ProviderEvent, ProviderResult } from '../src/shared/runtime-protocol/index.ts';
import { CodexAdapter, filterCodexArgs } from '../src/host/agent/providers/codex.ts';
import { CodexProtocol } from '../src/host/agent/providers/codex-protocol.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import type { ProviderExecution } from '../src/host/agent/providers/types.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FAKE = fileURLToPath(new URL('./fixtures/fake-codex-app-server.ts', import.meta.url));
const GOLDEN = fileURLToPath(new URL('./fixtures/providers/codex/normal.jsonl', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

interface FakeOptions {
  sessionId?: string | null;
  handshakeTimeoutMs?: number;
  receiptTimeoutMs?: number;
  interact?: (execution: ProviderExecution) => Promise<void>;
}

async function startFake(t: TestContext, mode: string, options: FakeOptions = {}) {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-codex-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'codex.ts');
  copyFileSync(FAKE, executable);
  writeFileSync(executable, readFileSync(executable, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
  chmodSync(executable, 0o755);
  const requestLog = path.join(root, 'requests.jsonl');
  const rawLog = new FileRawLog(path.join(root, 'raw.jsonl'));
  const adapter = new CodexAdapter(executable, {
    handshakeTimeoutMs: options.handshakeTimeoutMs,
    receiptTimeoutMs: options.receiptTimeoutMs,
  });
  const controller = new AbortController();
  const execution = await adapter.execute({
    runId: crypto.randomUUID(), issueId: crypto.randomUUID(), prompt: 'Implement the fixture', instructions: '',
    model: null, customArgs: [], cwd: root,
    env: { FAKE_CODEX_MODE: mode, FAKE_CODEX_LOG: requestLog, SYNTHETIC_SECRET: 'secret-value' },
    secretValues: ['secret-value'], sessionId: options.sessionId ?? null,
    permissionMode: 'isolated-autonomous', signal: controller.signal, rawLog, maxLineBytes: 65536,
  });
  t.after(async () => {
    await execution.stop();
    await rawLog.close();
  });
  return { execution, rawLog, requestLog, root };
}

async function runFake(t: TestContext, mode: string, options: FakeOptions = {}) {
  const started = await startFake(t, mode, options);
  const events: ProviderEvent[] = [];
  const [result] = await Promise.all([
    started.execution.result,
    (async () => { for await (const event of started.execution.events) events.push(event); })(),
    (async () => {
      await started.execution.ready;
      await options.interact?.(started.execution);
    })(),
  ]);
  await started.execution.stop();
  await started.rawLog.close();
  return { result, events, requestLog: started.requestLog, root: started.root };
}

test('Codex golden notifications retain one final answer, tool evidence, and current-turn usage', () => {
  const protocol = new CodexProtocol();
  protocol.threadId = 'thread-golden';
  const events: ProviderEvent[] = [];
  for (const line of readFileSync(GOLDEN, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const message = JSON.parse(line);
    events.push(...protocol.normalize(message.method, message.params));
  }
  const result = protocol.final({ code: 0, stderr: '', durationMs: 10, continuity: 'new', cancelled: false });
  assert.equal(result.status, 'completed');
  assert.equal(result.output, 'Implemented by golden Codex');
  assert.equal(result.sessionId, 'thread-golden');
  assert.equal(result.usage.codex?.inputTokens, 20);
  assert.equal(events.filter((event) => event.type === 'message').map((event) => event.content).join(''), 'Implemented by golden Codex');
  assert.ok(events.some((event) => event.type === 'tool_use'));
  assert.ok(events.some((event) => event.type === 'tool_result'));
});

test('fake Codex completes JSON-RPC, normalizes tools and unknown notifications, and redacts stderr/stdout', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { result, events, requestLog, root } = await runFake(t, 'normal');
  assert.equal(result.status, 'completed');
  assert.equal(result.output, 'Implemented by fake Codex');
  assert.equal(result.sessionId, 'thread-1');
  assert.equal(result.usage.codex?.inputTokens, 12);
  assert.ok(events.some((event) => event.type === 'unknown' && event.providerType === 'future/notification'));
  assert.equal(JSON.stringify(events).includes('secret-value'), false);
  assert.equal(readFileSync(path.join(root, 'raw.jsonl'), 'utf8').includes('secret-value'), false);
  const requests = readFileSync(requestLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(requests.map((request) => request.method), ['initialize', 'thread/start', 'turn/start']);
  assert.deepEqual(requests.map((request) => request.id), [1, 2, 3]);
  assert.deepEqual(filterCodexArgs(['--listen', 'ws://unsafe', '--flag']), { args: ['--flag'], blocked: ['--listen'] });
});

test('Codex handles delayed responses, approval replies, and unsupported server requests', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const delayed = await runFake(t, 'out-of-order');
  assert.equal(delayed.result.status, 'completed');
  const approval = await runFake(t, 'approval');
  assert.equal(approval.result.status, 'completed');
  const frames = readFileSync(approval.requestLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.ok(frames.some((frame) => frame.id === 99 && frame.result?.decision === 'accept'));
  const unsupported = await runFake(t, 'unknown-request');
  assert.equal(unsupported.result.status, 'failed');
  assert.match(unsupported.result.error ?? '', /Codex turn did not complete|Codex|failed/);
});

test('Codex resume acceptance and rejection preserve visible continuity', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const resumed = await runFake(t, 'normal', { sessionId: 'thread-old' });
  assert.equal(resumed.result.continuity, 'resumed');
  assert.equal(resumed.result.sessionId, 'thread-old');
  let requests = readFileSync(resumed.requestLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(requests.map((request) => request.method), ['initialize', 'thread/resume', 'turn/start']);
  const fallback = await runFake(t, 'resume-reject', { sessionId: 'missing-thread' });
  assert.equal(fallback.result.status, 'completed');
  assert.equal(fallback.result.continuity, 'fresh-fallback');
  assert.ok(fallback.events.some((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback'));
  requests = readFileSync(fallback.requestLog, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(requests.map((request) => request.method), ['initialize', 'thread/resume', 'thread/start', 'turn/start']);
});

test('Codex steering uses the active turn and interrupt waits for its completion', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  let accepted = false;
  const steered = await runFake(t, 'wait-steer', {
    interact: async (execution) => { accepted = (await execution.steer('Continue with tests')).accepted; },
  });
  assert.equal(accepted, true);
  assert.equal(steered.result.status, 'completed');
  let interrupted = false;
  const cancelled = await runFake(t, 'wait-interrupt', {
    interact: async (execution) => {
      interrupted = (await execution.interrupt()).accepted;
      await execution.stop();
    },
  });
  assert.equal(interrupted, true);
  assert.equal(cancelled.result.status, 'cancelled');
});

test('empty turns, startup timeout, and process crash remain diagnosable without fake success', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const empty = await runFake(t, 'empty');
  assert.equal(empty.result.status, 'completed');
  assert.equal(empty.result.output, '');
  const timeout = await startFake(t, 'timeout', { handshakeTimeoutMs: 30 });
  await assert.rejects(timeout.execution.result, /initialize timed out/);
  await timeout.execution.stop();
  await timeout.rawLog.close();
  const crash = await startFake(t, 'crash');
  await assert.rejects(crash.execution.result, /exited before answering/);
  await crash.execution.stop();
  await crash.rawLog.close();
  assert.match(readFileSync(path.join(crash.root, 'raw.jsonl'), 'utf8'), /synthetic codex crash/);
});
