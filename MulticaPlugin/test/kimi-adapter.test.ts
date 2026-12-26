import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ProviderEvent } from '../src/shared/runtime-protocol/index.ts';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import { AcpClient, AcpRpcError } from '../src/host/agent/providers/acp-client.ts';
import { KimiAdapter } from '../src/host/agent/providers/kimi.ts';
import {
  isAcpResumeRejected,
  kimiPermissionResponse,
  kimiToolNameFromTitle,
  kimiSupportsThinkingEfforts,
} from '../src/host/agent/providers/kimi-protocol.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FAKE = fileURLToPath(new URL('./fixtures/fake-kimi-acp.ts', import.meta.url));
const GOLDEN = fileURLToPath(new URL('./fixtures/providers/kimi/golden-turn.json', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

interface FakeHandle {
  root: string;
  executable: string;
  logPath: string;
  readLog: () => Array<{ dir: string; msg: Record<string, unknown> }>;
  readRpc: () => Array<Record<string, unknown>>;
}

function makeFake(t: TestContext, config: Record<string, unknown> = {}, name = 'kimi'): FakeHandle {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-kimi-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, name);
  copyFileSync(FAKE, executable);
  writeFileSync(executable, readFileSync(executable, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
  chmodSync(executable, 0o755);
  writeFileSync(`${executable}.config.json`, JSON.stringify(config));
  const logPath = `${executable}.rpc.jsonl`;
  const readLog = () => existsSync(logPath)
    ? readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    : [];
  return { root, executable, logPath, readLog, readRpc: () => readLog().filter((entry) => entry.dir === 'in').map((entry) => entry.msg) };
}

async function runAdapter(t: TestContext, options: {
  config?: Record<string, unknown>;
  executableName?: string;
  prompt?: string;
  instructions?: string;
  model?: string | null;
  reasoningEffort?: string | null;
  sessionId?: string | null;
  permissionMode?: string;
  customArgs?: string[];
  promptTimeoutMs?: number;
  requestTimeoutMs?: number;
  drainQuietMs?: number;
  drainMaxMs?: number;
  maxLineBytes?: number;
  env?: Record<string, string>;
  terminateGraceMs?: number;
  cleanupConfirmMs?: number;
  signal?: AbortSignal;
  interact?: (execution: Awaited<ReturnType<KimiAdapter['execute']>>, fake: FakeHandle) => Promise<void>;
} = {}) {
  const fake = makeFake(t, options.config ?? {}, options.executableName);
  const adapter = new KimiAdapter(fake.executable, {
    baseEnv: { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: fake.root },
    promptTimeoutMs: options.promptTimeoutMs,
    requestTimeoutMs: options.requestTimeoutMs ?? 4000,
    startupTimeoutMs: 5000,
    drainQuietMs: options.drainQuietMs ?? 80,
    drainMaxMs: options.drainMaxMs ?? 700,
    discoveryTimeoutMs: 5000,
  });
  const rawLog = new FileRawLog(path.join(fake.root, 'raw.jsonl'));
  const controller = new AbortController();
  const execution = await adapter.execute({
    runId: crypto.randomUUID(),
    issueId: crypto.randomUUID(),
    prompt: options.prompt ?? 'Implement the fixture',
    instructions: options.instructions ?? '',
    model: options.model ?? null,
    reasoningEffort: options.reasoningEffort ?? null,
    customArgs: options.customArgs ?? [],
    cwd: fake.root,
    env: { HOME: fake.root, ...options.env },
    secretValues: ['sk-live-secret999', ...(options.env ? Object.values(options.env) : [])],
    sessionId: options.sessionId ?? null,
    permissionMode: options.permissionMode ?? 'isolated-autonomous',
    signal: options.signal ?? controller.signal,
    rawLog,
    maxLineBytes: options.maxLineBytes ?? 65536,
    terminateGraceMs: options.terminateGraceMs ?? 300,
    cleanupConfirmMs: options.cleanupConfirmMs ?? 3000,
  });
  const events: ProviderEvent[] = [];
  const consume = (async () => { for await (const event of execution.events) events.push(event); })();
  let result;
  try {
    [result] = await Promise.all([
      execution.result,
      consume,
      options.interact ? options.interact(execution, fake).then(() => undefined) : Promise.resolve(),
    ]);
  } finally {
    await execution.stop();
    await consume.catch(() => undefined);
    await rawLog.close();
  }
  return { result, events, fake, execution };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForFile(filePath: string, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!existsSync(filePath)) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${filePath}`);
    await sleep(20);
  }
}

test('Kimi tool title normalization matches Kimi and Hermes conventions', () => {
  assert.equal(kimiToolNameFromTitle('Read file: /tmp/foo.go'), 'read_file');
  assert.equal(kimiToolNameFromTitle('Write file: a.txt'), 'write_file');
  assert.equal(kimiToolNameFromTitle('Edit: a.ts'), 'edit_file');
  assert.equal(kimiToolNameFromTitle('patch (replace): x'), 'edit_file');
  assert.equal(kimiToolNameFromTitle('Run command: ls -la'), 'terminal');
  assert.equal(kimiToolNameFromTitle('Shell'), 'terminal');
  assert.equal(kimiToolNameFromTitle('Grep: pattern'), 'search_files');
  assert.equal(kimiToolNameFromTitle('Web search: dsh'), 'web_search');
  assert.equal(kimiToolNameFromTitle('Fetch: https://example.com'), 'web_fetch');
  assert.equal(kimiToolNameFromTitle('My Custom Tool: arg'), 'my_custom_tool');
  assert.equal(kimiToolNameFromTitle('', 'execute'), 'terminal');
});

test('ACP transport correlates out-of-order concurrent responses by id', { skip: process.platform === 'win32' }, async (t) => {
  const fake = makeFake(t, { deferMethods: ['test/slow-a', 'test/slow-b'] });
  const managed = spawnManagedProcess({
    executable: fake.executable,
    args: ['acp'],
    cwd: fake.root,
    baseEnv: { PATH: path.dirname(process.execPath), HOME: fake.root },
    terminateGraceMs: 300,
  });
  const client = new AcpClient(managed, { maxLineBytes: 65536, secrets: [] });
  t.after(async () => { await client.stop(); });
  await managed.ready;
  const firstPromise = client.request('test/slow-a', { n: 1 }, 3000);
  const secondPromise = client.request('test/slow-b', { n: 2 }, 3000);
  const [first, second] = await Promise.all([firstPromise, secondPromise]);
  assert.deepEqual(first, { echoMethod: 'test/slow-a', echoedId: 1 });
  assert.deepEqual(second, { echoMethod: 'test/slow-b', echoedId: 2 });
  const rpc = fake.readRpc();
  assert.deepEqual(rpc.map((frame) => frame.method), ['test/slow-a', 'test/slow-b']);
});

test('Kimi golden ACP transcript produces normalized tools, thinking, usage and result', { skip: process.platform === 'win32' }, async (t) => {
  const golden = JSON.parse(readFileSync(GOLDEN, 'utf8')) as { responses: Record<string, string[]> };
  const { result, events } = await runAdapter(t, { config: { goldenResponses: golden.responses } });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.output, 'Saved notes.txt');
  assert.equal(result.sessionId, 'ses-golden');
  assert.equal(result.continuity, 'new');
  assert.deepEqual(result.usage['kimi-code/k3'], { inputTokens: 50, outputTokens: 12 });
  assert.ok(events.some((event) => event.type === 'thinking' && event.content === 'Plan the edit'));
  const toolUse = events.filter((event) => event.type === 'tool_use');
  assert.equal(toolUse.length, 1);
  assert.deepEqual(toolUse[0], { type: 'tool_use', callId: 'g-call-1', tool: 'write_file', input: { path: 'notes.txt', content: 'hi' } });
  assert.ok(events.some((event) => event.type === 'tool_result' && event.callId === 'g-call-1' && event.output === 'wrote 2 bytes'));
});

test('Kimi half-lines, invalid JSON, unknown notifications and stderr stay bounded and non-fatal', { skip: process.platform === 'win32' }, async (t) => {
  const { result, events } = await runAdapter(t, { config: { mode: 'half-line' } });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.output, 'Half line works');
  const unknowns = events.filter((event) => event.type === 'unknown');
  assert.ok(unknowns.some((event) => event.type === 'unknown' && event.providerType === 'invalid-json'));
  assert.ok(unknowns.some((event) => event.type === 'unknown' && event.providerType === 'kimi/custom_notification'));
});

test('Kimi launches without shell, filters managed args, and prompt timeout fails as provider_timeout', { skip: process.platform === 'win32' }, async (t) => {
  const ok = await runAdapter(t, {
    executableName: 'kimi;printf-pwned',
    customArgs: ['--model', 'evil', '-p', 'evil2', '--session=x', '--resume', 'y', '--output-format', 'json', 'acp', '--custom-flag'],
    config: { mode: 'normal' },
  });
  assert.equal(ok.result.status, 'completed');
  const argv = JSON.parse(readFileSync(`${ok.fake.executable}.argv.json`, 'utf8')) as string[];
  assert.deepEqual(argv, ['acp', '--custom-flag']);

  const timeout = await runAdapter(t, { config: { mode: 'hang' }, promptTimeoutMs: 300 });
  assert.equal(timeout.result.status, 'failed', JSON.stringify(timeout.result));
  assert.equal(timeout.result.failureReason, 'provider_timeout');
  assert.equal(timeout.result.retryable, true);
});

test('Kimi resume drops history replay, extracts post-tool deliverable, and never bills context occupancy', { skip: process.platform === 'win32' }, async (t) => {
  const { result, events } = await runAdapter(t, {
    sessionId: 'ses-old-1',
    config: { mode: 'deliverable' },
  });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.continuity, 'resumed');
  assert.equal(result.sessionId, 'ses-old-1');
  assert.equal(result.output, 'Final answer');
  assert.deepEqual(result.usage, {}, 'usage_update {used,size} is context occupancy, not billing tokens');
  const text = events.filter((event) => event.type === 'message').map((event) => event.type === 'message' ? event.content : '').join('');
  assert.ok(!text.includes('HISTORY_REPLAY_OLD_TURN'), 'history replay must not reach current turn transcript');
  assert.ok(!text.includes('OLD_HISTORY'));
  assert.ok(!events.some((event) => event.type === 'tool_use' && event.callId === 'old-call'));
  assert.ok(text.includes('Let me inspect the repository first. '));

  const toolUses = events.filter((event) => event.type === 'tool_use');
  assert.deepEqual(toolUses.map((event) => [event.type === 'tool_use' ? event.callId : '', event.type === 'tool_use' ? event.tool : '']), [
    ['tc-1', 'read_file'],
    ['tc-2', 'terminal'],
    ['tc-3', 'edit_file'],
  ]);
  const tc2 = toolUses.find((event) => event.type === 'tool_use' && event.callId === 'tc-2');
  assert.deepEqual(tc2 && tc2.type === 'tool_use' ? tc2.input : null, { command: 'ls -la' }, 'streamed args parse once at completion, not duplicated');
  const failedResult = events.find((event) => event.type === 'tool_result' && event.failed);
  assert.ok(failedResult && failedResult.type === 'tool_result' && failedResult.callId === 'tc-3' && failedResult.output === 'permission denied');
});

test('Kimi empty output, refusal, and non-end_turn stop reasons never report success', { skip: process.platform === 'win32' }, async (t) => {
  const empty = await runAdapter(t, { config: { mode: 'empty' } });
  assert.equal(empty.result.status, 'failed');
  assert.equal(empty.result.failureReason, 'empty_output');

  const refusal = await runAdapter(t, { config: { promptStopReason: 'refusal' } });
  assert.equal(refusal.result.status, 'failed');
  assert.match(refusal.result.error ?? '', /refused/i);

  const capped = await runAdapter(t, { config: { promptStopReason: 'max_tokens' } });
  assert.equal(capped.result.status, 'failed');
  assert.match(capped.result.error ?? '', /output length limit/);
});

test('Kimi promotes stderr terminal provider errors (including unterminated final line) and redacts secrets', { skip: process.platform === 'win32' }, async (t) => {
  const failed = await runAdapter(t, {
    config: { stderrNoNewline: 'provider.api_error: 401 Error: invalid api key sk-live-secret999' },
  });
  assert.equal(failed.result.status, 'failed', JSON.stringify(failed.result));
  assert.match(failed.result.error ?? '', /provider error|401/i);
  assert.ok(!failed.result.error?.includes('sk-live-secret999'), 'secret must be redacted from provider error');

  const transientRecovered = await runAdapter(t, {
    config: { stderrBeforeResponse: 'provider.api_error: 429 rate limit, retrying (attempt 1/3)\n' },
  });
  assert.equal(transientRecovered.result.status, 'completed', '429 retry warning followed by success stays completed');

  const retriesExhausted = await runAdapter(t, {
    config: {
      stderrBeforeResponse: 'provider.api_error: 429 rate limit\n',
      updates: [
        { sessionUpdate: 'agent_message_chunk', content: { type: 'text', text: 'API call failed after 3 retries: HTTP 429 rate limit' } },
      ],
    },
  });
  assert.equal(retriesExhausted.result.status, 'failed', 'adapter give-up turn fails even before tool call and outside deliverable');
});

test('Kimi uses session wire log for usage and main-turn failure verdict, excluding prior turns', { skip: process.platform === 'win32' }, async (t) => {
  const kimiHome = mkdtempSync(path.join(TMP_ROOT, 'kimi-wire-home-'));
  t.after(() => rmSync(kimiHome, { recursive: true, force: true }));
  const now = Date.now();
  const { result } = await runAdapter(t, {
    sessionId: 'ses-wire-1',
    model: null,
    env: { KIMI_CODE_HOME: kimiHome },
    config: {
      wireRecords: [
        { type: 'usage.record', time: now - 120000, model: 'kimi-code/old', usage: { inputOther: 9999, output: 999 } },
        { type: 'usage.record', time: now + 60000, model: 'kimi-code/k3', usage: { inputOther: 300, inputCacheRead: 50, output: 12 } },
        { type: 'usage.record', time: now + 61000, model: 'kimi-code/k3', usage: { inputOther: 20, inputCacheRead: 10, output: 5 } },
      ],
    },
  });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.deepEqual(result.usage['kimi-code/k3'], { inputTokens: 320, cacheReadTokens: 60, outputTokens: 17 });
  assert.equal(result.usage['kimi-code/old'], undefined);

  const failed = await runAdapter(t, {
    env: { KIMI_CODE_HOME: kimiHome },
    config: {
      wireRecords: [
        { type: 'agent.turn.ended', time: now + 60000, outcome: 'failed', errorMessage: { message: 'OAuthConnectionError: refresh token expired' } },
      ],
    },
  });
  assert.equal(failed.result.status, 'failed', 'wire turn.ended failure overrides end_turn success');
  assert.match(failed.result.error ?? '', /OAuthConnectionError/);
});

test('Kimi models() discovers models.availableModels and configOptions without sending a prompt, and probe() validates ACP', { skip: process.platform === 'win32' }, async (t) => {
  const fake = makeFake(t, {
    configOptions: [
      { id: 'model', category: 'model', currentValue: 'kimi-code/k3', options: [{ value: 'kimi-code/k3', name: 'K3' }] },
      { id: 'thinking', category: 'thought_level', currentValue: 'low', options: [{ value: 'low', name: 'Low' }, { value: 'high', name: 'High' }, { value: 'max', name: 'Max' }] },
    ],
  });
  const adapter = new KimiAdapter(fake.executable, {
    baseEnv: { PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`, HOME: fake.root },
    discoveryTimeoutMs: 5000,
  });
  const catalog = await adapter.models({ executablePath: fake.executable });
  assert.equal(catalog.status, 'ready', JSON.stringify(catalog));
  assert.equal(catalog.items.length, 2);
  const k3 = catalog.items.find((item) => item.id === 'kimi-code/k3')!;
  assert.equal(k3.isDefault, true);
  assert.deepEqual(k3.efforts.map((effort) => effort.id), ['low', 'high', 'max']);
  assert.equal(k3.defaultEffort, 'low');
  const coding = catalog.items.find((item) => item.id === 'kimi-code/kimi-for-coding')!;
  assert.equal(coding.isDefault, false);
  assert.deepEqual(coding.efforts, []);
  assert.ok(!fake.readRpc().some((msg) => msg.method === 'session/prompt'), 'catalog discovery must never send session/prompt');

  const probe = await adapter.probe(fake.executable);
  assert.equal(probe.status, 'online', JSON.stringify(probe));
  assert.equal(probe.capabilities.structuredEvents, true);
  assert.equal(probe.capabilities.interrupt, true);
  assert.equal(probe.capabilities.resume, true);
  assert.ok(probe.models.includes('kimi-code/kimi-for-coding'));

  assert.equal(kimiSupportsThinkingEfforts('0.28.1'), false);
  assert.equal(kimiSupportsThinkingEfforts('0.29.0'), true);

  const configOnly = makeFake(t, {
    modelsBlock: null,
    agentInfoVersion: '0.28.1',
    configOptions: [
      { type: 'select', id: 'model', name: 'Model', category: 'model', currentValue: 'kimi-code/k3', options: [
        { value: 'kimi-code/k3', name: 'K3' },
        { value: 'custom/provider:model-1', name: 'Custom Full ID' },
      ] },
      { id: 'thinking', category: 'thought_level', currentValue: 'high', options: [{ value: 'high', name: 'High' }] },
    ],
  }, 'kimi-config-only');
  const configAdapter = new KimiAdapter(configOnly.executable, { baseEnv: { PATH: path.dirname(process.execPath), HOME: configOnly.root } });
  const configCatalog = await configAdapter.models();
  assert.equal(configCatalog.status, 'ready');
  assert.deepEqual(configCatalog.items.map((item) => item.id), ['kimi-code/k3', 'custom/provider:model-1']);
  assert.equal(configCatalog.items[0]!.isDefault, true);
  assert.deepEqual(configCatalog.items[0]!.efforts, [], 'Kimi <0.29 does not honour thinking levels, so catalog omits them');

  const broken = makeFake(t, { failAcpLaunch: true }, 'kimi-broken');
  const brokenAdapter = new KimiAdapter(broken.executable, { baseEnv: { PATH: path.dirname(process.execPath), HOME: broken.root }, discoveryTimeoutMs: 2000 });
  const brokenProbe = await brokenAdapter.probe(broken.executable);
  assert.equal(brokenProbe.status, 'offline', 'CLI that fails ACP handshake must not be marked online');
  assert.equal(brokenProbe.capabilities.structuredEvents, false);
  const brokenModels = await brokenAdapter.models();
  assert.equal(brokenModels.status, 'unavailable');
  assert.deepEqual(brokenModels.items, []);
});

test('Kimi applies model and effort before session/prompt and records effective values', { skip: process.platform === 'win32' }, async (t) => {
  const { result, fake } = await runAdapter(t, {
    model: 'kimi-code/kimi-for-coding',
    reasoningEffort: 'high',
  });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.effectiveModel, 'kimi-code/kimi-for-coding');
  assert.equal(result.effectiveReasoningEffort, 'high');
  const rpc = fake.readRpc();
  const methods = rpc.map((msg) => String(msg.method));
  assert.ok(methods.indexOf('session/set_model') < methods.indexOf('session/prompt'));
  assert.ok(methods.indexOf('session/set_config_option') < methods.indexOf('session/prompt'));
  assert.ok(methods.indexOf('session/set_model') < methods.indexOf('session/set_config_option'));
  const setModel = rpc.find((msg) => msg.method === 'session/set_model')!;
  assert.deepEqual(setModel.params, { sessionId: 'ses-fake-1', modelId: 'kimi-code/kimi-for-coding' });
  const setConfig = rpc.find((msg) => msg.method === 'session/set_config_option')!;
  assert.deepEqual(setConfig.params, { sessionId: 'ses-fake-1', configId: 'thinking', value: 'high' });
});

test('Kimi model/effort rejection or non-confirmation fails before any prompt is sent', { skip: process.platform === 'win32' }, async (t) => {
  const cases: Array<{ name: string; config: Record<string, unknown>; model?: string; reasoningEffort?: string }> = [
    { name: 'set_model rpc error', model: 'kimi-code/nonexistent', config: { setModelError: { code: -32602, message: 'unknown model' } } },
    { name: 'effort rpc error', reasoningEffort: 'max', config: { effortBehavior: 'error' } },
    { name: 'effort wrong currentValue', reasoningEffort: 'high', config: { effortBehavior: 'wrong-value' } },
    { name: 'effort missing currentValue', reasoningEffort: 'high', config: { effortBehavior: 'omit' } },
  ];
  for (const entry of cases) {
    const { result, fake } = await runAdapter(t, { model: entry.model ?? null, reasoningEffort: entry.reasoningEffort ?? null, config: entry.config });
    assert.equal(result.status, 'failed', `${entry.name}: must fail`);
    assert.equal(result.failureReason, 'model_error', `${entry.name}: ${JSON.stringify(result)}`);
    assert.equal(result.retryable, false);
    assert.equal(result.sessionId, null, `${entry.name}: never-prompted fresh session id is withheld`);
    assert.ok(!fake.readRpc().some((msg) => msg.method === 'session/prompt'), `${entry.name}: session/prompt must not be sent`);
  }

  const unadvertised = await runAdapter(t, {
    reasoningEffort: 'max',
    config: { configOptions: [{ id: 'thinking', category: 'thought_level', currentValue: 'low', options: [{ value: 'low', name: 'Low' }] }] },
  });
  assert.equal(unadvertised.result.status, 'failed');
  assert.equal(unadvertised.result.failureReason, 'model_error');
  assert.ok(!unadvertised.fake.readRpc().some((msg) => msg.method === 'session/prompt'));
});

test('Kimi default model and effort omit overrides and keep session defaults', { skip: process.platform === 'win32' }, async (t) => {
  const { result, fake } = await runAdapter(t, { model: null, reasoningEffort: null });
  assert.equal(result.status, 'completed');
  const methods = fake.readRpc().map((msg) => String(msg.method));
  assert.ok(!methods.includes('session/set_model'));
  assert.ok(!methods.includes('session/set_config_option'));
  assert.ok(methods.includes('session/prompt'));
  assert.equal(result.effectiveModel, 'kimi-code/k3');
});

test('Kimi resume rejection falls back to fresh session visibly, while non-rejection errors do not', { skip: process.platform === 'win32' }, async (t) => {
  const fallback = await runAdapter(t, {
    sessionId: 'dead-session',
    config: {
      resumeRejectSession: 'dead-session',
      resumeReject: { code: -32602, message: 'Invalid session identifier', data: { session_id: 'Session not found' } },
    },
  });
  assert.equal(fallback.result.status, 'completed', JSON.stringify(fallback.result));
  assert.equal(fallback.result.continuity, 'fresh-fallback');
  assert.equal(fallback.result.sessionId, 'ses-fake-1');
  assert.ok(fallback.events.some((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback' && event.sessionId === 'dead-session'));
  const rpc = fallback.fake.readRpc();
  assert.equal(rpc.filter((msg) => msg.method === 'session/resume').length, 1);
  assert.ok(rpc.some((msg) => msg.method === 'session/new'));

  const nonRejection = await runAdapter(t, {
    sessionId: 'ses-mcp-broken',
    config: {
      resumeAlwaysReject: { code: -32000, message: 'MCP server connection failed for session' },
    },
  });
  assert.equal(nonRejection.result.status, 'failed');
  assert.equal(nonRejection.result.continuity, 'resumed');
  assert.ok(!nonRejection.events.some((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback'));
  assert.ok(!nonRejection.fake.readRpc().some((msg) => msg.method === 'session/new'), 'infrastructure failure must not fork conversation');

  const sessionNotFoundAtModel = await runAdapter(t, {
    sessionId: 'dead-at-set-model',
    model: 'kimi-code/k3',
    config: {
      setModelErrorSession: 'dead-at-set-model',
      setModelError: { code: -32602, message: 'Session not found', data: { session_id: 'Session not found' } },
    },
  });
  assert.equal(sessionNotFoundAtModel.result.status, 'completed', JSON.stringify(sessionNotFoundAtModel.result));
  assert.equal(sessionNotFoundAtModel.result.continuity, 'fresh-fallback');
  assert.equal(sessionNotFoundAtModel.result.effectiveModel, 'kimi-code/k3');

  const sessionNotFoundAtPrompt = await runAdapter(t, {
    sessionId: 'dead-at-prompt',
    config: { promptSessionNotFoundFor: 'dead-at-prompt' },
  });
  assert.equal(sessionNotFoundAtPrompt.result.status, 'completed', JSON.stringify(sessionNotFoundAtPrompt.result));
  assert.equal(sessionNotFoundAtPrompt.result.continuity, 'fresh-fallback');
});

test('Kimi resume rejection predicate rejects auth/cwd/param confusion shapes', () => {
  assert.equal(isAcpResumeRejected({ code: -32602, rpcMessage: 'Invalid session identifier abc', dataText: '' }), false);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32602, 'Invalid session identifier 27d8031c')), true);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32603, 'Session not found')), true);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32602, 'No session found with id ses_abc')), true);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32602, 'Invalid session parameters: cwd must be absolute')), false);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32602, 'unknown session capability requested')), false);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32603, 'invalid token for session abc')), false);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32603, 'cwd does not exist for session abc')), false);
  assert.equal(isAcpResumeRejected(new AcpRpcError('session/resume', -32000, 'Authentication failed for session')), false);
});

test('Kimi permissions never approve in default mode, pick only safe grants in isolated mode, and fail closed with JSON-RPC errors', { skip: process.platform === 'win32' }, async (t) => {
  const permFile = (fake: FakeHandle, id = 'perm-server-1') => `${fake.executable}.server-response-${id}.json`;

  const defaultMode = await runAdapter(t, {
    permissionMode: 'default',
    config: { mode: 'permission', permissionFollowupText: 'Tool skipped, still finished.' },
  });
  assert.equal(defaultMode.result.status, 'completed');
  assert.equal(defaultMode.result.output, 'Tool skipped, still finished.');
  const defaultResponse = JSON.parse(readFileSync(permFile(defaultMode.fake), 'utf8'));
  assert.equal(defaultResponse.id, 'perm-server-1');
  assert.deepEqual(defaultResponse.result, { outcome: { outcome: 'selected', optionId: 'opt-reject' } });

  const isolatedSingle = await runAdapter(t, { permissionMode: 'isolated-autonomous', config: { mode: 'permission' } });
  assert.equal(JSON.parse(readFileSync(permFile(isolatedSingle.fake), 'utf8')).result.outcome.optionId, 'opt-once');

  const sessionScoped = await runAdapter(t, {
    permissionMode: 'isolated-autonomous',
    config: {
      mode: 'permission',
      permissionOptions: [
        { optionId: 'opt-once', kind: 'allow_once' },
        { optionId: 'allow_session', kind: 'allow_always' },
        { optionId: 'opt-always', kind: 'allow_always' },
        { optionId: 'opt-reject', kind: 'reject_once' },
      ],
    },
  });
  assert.equal(JSON.parse(readFileSync(permFile(sessionScoped.fake), 'utf8')).result.outcome.optionId, 'allow_session');

  const choiceQuestion = await runAdapter(t, {
    permissionMode: 'isolated-autonomous',
    config: {
      mode: 'permission',
      permissionTitle: 'AskUserQuestion',
      permissionOptions: [
        { optionId: 'q0_opt_0', kind: 'allow_once' },
        { optionId: 'q0_opt_1', kind: 'allow_once' },
        { optionId: 'q0_skip', kind: 'reject_once' },
      ],
    },
  });
  assert.equal(JSON.parse(readFileSync(permFile(choiceQuestion.fake), 'utf8')).result.outcome.optionId, 'q0_skip');

  const noSafeOption = await runAdapter(t, {
    permissionMode: 'isolated-autonomous',
    config: {
      mode: 'permission',
      permissionOptions: [
        { optionId: 'q0_opt_0', kind: 'allow_once' },
        { optionId: 'q0_opt_1', kind: 'allow_once' },
        { optionId: 'opt-always', kind: 'allow_always' },
      ],
    },
  });
  const failedClosed = JSON.parse(readFileSync(permFile(noSafeOption.fake), 'utf8'));
  assert.ok(failedClosed.error && !failedClosed.result, 'no safely selectable option returns JSON-RPC error');
  assert.notEqual(failedClosed.error.code, undefined);
  assert.notEqual(failedClosed.result?.outcome?.outcome, 'cancelled');

  const pureDenied = kimiPermissionResponse({ toolCall: { title: 'Bash' }, options: [{ optionId: 'only-always', kind: 'allow_always' }] }, 'default');
  assert.ok((pureDenied as { jsonrpcError?: { code: number } }).jsonrpcError?.code);
});

test('Kimi unknown server requests get -32601 error responses without hanging the turn', { skip: process.platform === 'win32' }, async (t) => {
  const { result, fake } = await runAdapter(t, {
    config: { extraServerRequest: { method: 'terminal/create', params: { command: 'ls' } }, permissionFollowupText: 'Continued after unknown server request.' },
  });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.output, 'Continued after unknown server request.');
  const response = JSON.parse(readFileSync(`${fake.executable}.server-response-srv-extra-1.json`, 'utf8'));
  assert.equal(response.id, 'srv-extra-1');
  assert.equal(response.error.code, -32601);
});

test('Kimi session/cancel and unresponsive cancel both settle once with cancelled status and clean process trees', { skip: process.platform === 'win32' }, async (t) => {
  const graceful = await runAdapter(t, {
    config: { mode: 'hang', cancelBehavior: 'respond-cancelled', spawnGrandchild: true },
    interact: async (execution, fake) => {
      await waitForFile(`${fake.executable}.rpc.jsonl`);
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (fake.readRpc().some((msg) => msg.method === 'session/prompt')) break;
        await sleep(20);
      }
      const receipt = await execution.interrupt();
      assert.equal(receipt.accepted, true);
      assert.equal(receipt.receipt, 'ses-fake-1');
    },
  });
  assert.equal(graceful.result.status, 'cancelled', JSON.stringify(graceful.result));
  const cancelFrame = graceful.fake.readRpc().find((msg) => msg.method === 'session/cancel');
  assert.ok(cancelFrame, 'session/cancel notification sent');
  assert.deepEqual(cancelFrame.params, { sessionId: 'ses-fake-1' });

  const ignored = await runAdapter(t, {
    config: { mode: 'hang', cancelBehavior: 'ignore', spawnGrandchild: true },
    interact: async (execution, fake) => {
      for (let attempt = 0; attempt < 100; attempt += 1) {
        if (fake.readRpc().some((msg) => msg.method === 'session/prompt')) break;
        await sleep(20);
      }
      const receipt = await execution.interrupt();
      assert.equal(receipt.accepted, true);
      await execution.stop();
    },
  });
  assert.equal(ignored.result.status, 'cancelled', 'unanswered cancel still terminates once as cancelled');
  assert.ok(ignored.fake.readRpc().some((msg) => msg.method === 'session/cancel'));
  const grandchildPid = Number(readFileSync(`${ignored.fake.executable}.grandchild.pid`, 'utf8'));
  assert.throws(() => process.kill(grandchildPid, 0), /ESRCH/, 'grandchild process in group must be cleaned up');
});

test('Kimi cancel racing with resume rejection never starts a fresh fallback', { skip: process.platform === 'win32' }, async (t) => {
  const { result, events, fake } = await runAdapter(t, {
    sessionId: 'dead-but-cancelled',
    config: {
      resumeRejectSession: 'dead-but-cancelled',
      resumeDelayMs: 350,
      resumeReject: { code: -32602, message: 'Session not found' },
    },
    interact: async (execution) => {
      for (let attempt = 0; attempt < 100; attempt += 1) {
      }
      await sleep(80);
      const receipt = await execution.interrupt();
      assert.equal(receipt.accepted, true);
    },
  });
  assert.equal(result.status, 'cancelled', JSON.stringify(result));
  assert.equal(events.filter((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback').length, 0);
  assert.ok(!fake.readRpc().some((msg) => msg.method === 'session/new'), 'no fresh session after cancelled resume');
});
