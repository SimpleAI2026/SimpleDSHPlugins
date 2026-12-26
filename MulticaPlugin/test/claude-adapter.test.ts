import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ClaudeAdapter } from '../src/host/agent/providers/claude.ts';
import { ClaudeProtocol, filterClaudeArgs, parseClaudeModels } from '../src/host/agent/providers/claude-protocol.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import type { ProviderEvent } from '../src/shared/runtime-protocol/index.ts';
import type { ProviderExecution } from '../src/host/agent/providers/types.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FAKE = fileURLToPath(new URL('./fixtures/fake-claude-cli.ts', import.meta.url));
const GOLDEN = fileURLToPath(new URL('../upstream/server/pkg/agent/testdata/claude-code-2.1.280-background-ends-before-result.jsonl', import.meta.url));
const MODELS = fileURLToPath(new URL('../upstream/server/pkg/agent/testdata/claude-code-2.1.258-list-models.jsonl', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

async function runFake(
  t: TestContext,
  mode: string,
  customArgs: string[] = [],
  options: {
    sessionId?: string | null;
    receiptTimeoutMs?: number;
    interact?: (execution: ProviderExecution) => Promise<void>;
  } = {},
) {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-claude-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const executable = path.join(root, 'claude.ts');
  copyFileSync(FAKE, executable);
  writeFileSync(executable, readFileSync(executable, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
  chmodSync(executable, 0o755);
  const argumentLog = path.join(root, 'args.json');
  const rawLog = new FileRawLog(path.join(root, 'raw.jsonl'));
  const adapter = new ClaudeAdapter(executable, { receiptTimeoutMs: options.receiptTimeoutMs });
  const controller = new AbortController();
  const execution = await adapter.execute({
    runId: crypto.randomUUID(), issueId: crypto.randomUUID(), prompt: 'Implement the fixture', instructions: '',
    model: null, customArgs, cwd: root,
    env: { FAKE_CLAUDE_MODE: mode, FAKE_CLAUDE_LOG: argumentLog, SYNTHETIC_SECRET: 'secret-value' },
    secretValues: ['secret-value'],
    sessionId: options.sessionId ?? null, permissionMode: 'isolated-autonomous', signal: controller.signal, rawLog, maxLineBytes: 65536,
  });
  t.after(async () => {
    await execution.stop();
    await rawLog.close();
  });
  const events: ProviderEvent[] = [];
  const [result] = await Promise.all([
    execution.result,
    (async () => { for await (const event of execution.events) events.push(event); })(),
    options.interact?.(execution) ?? Promise.resolve(),
  ]);
  await execution.stop();
  await rawLog.close();
  return { result, events, argumentLog, root };
}

test('upstream golden stream preserves terminal answer, tools, session, and usage', () => {
  const protocol = new ClaudeProtocol();
  const events: ProviderEvent[] = [];
  for (const line of readFileSync(GOLDEN, 'utf8').split('\n')) {
    if (line.trim()) events.push(...protocol.normalize(JSON.parse(line)));
  }
  const result = protocol.final({ code: 0, stderr: '', durationMs: 10, continuity: 'new', sessionId: null });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.output, 'collected');
  assert.equal(result.sessionId, '2aa008be-bf8c-4978-af79-6aba7025e308');
  assert.ok(events.some((event) => event.type === 'tool_use' && event.callId === 'toolu_89632e1a596547e5a7d8'));
  assert.ok(events.some((event) => event.type === 'tool_result'));
  assert.ok(Object.keys(result.usage).includes('claude-sonnet-4-5'));
  const modelCatalog = parseClaudeModels(JSON.parse(readFileSync(MODELS, 'utf8').trim()));
  assert.ok(modelCatalog.includes('default'));
  assert.ok(modelCatalog.includes('sonnet'));
});

test('fake Claude handles half lines, unknown events, tools, redaction, usage, and protected arguments', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const { result, events, argumentLog, root } = await runFake(t, 'normal', ['--output-format', 'json', '--permission-mode=bypassPermissions', '--max-turns', '2']);
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.output, 'Implemented by fake Claude');
  assert.equal(result.sessionId, 'claude-session-1');
  assert.ok(events.some((event) => event.type === 'unknown' && event.providerType === 'future_event'));
  assert.ok(events.some((event) => event.type === 'tool_use'));
  assert.ok(events.some((event) => event.type === 'tool_result'));
  assert.ok(events.some((event) => event.type === 'usage' && event.usage.inputTokens === 10));
  assert.equal(JSON.stringify(events).includes('secret-value'), false);
  assert.equal(readFileSync(path.join(root, 'raw.jsonl'), 'utf8').includes('secret-value'), false);
  const args = JSON.parse(readFileSync(argumentLog, 'utf8')) as string[];
  assert.equal(args.filter((arg) => arg === '--output-format').length, 1);
  assert.equal(args.includes('json'), false);
  assert.ok(args.includes('--max-turns'));
  assert.deepEqual(filterClaudeArgs(['--resume', 'old', '--safe']).blocked, ['--resume']);
});

test('fake Claude answers control requests and drains startup output before the prompt', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const control = await runFake(t, 'control');
  assert.equal(control.result.status, 'completed');
  assert.equal(control.result.output, 'Control response accepted');
  const burst = await runFake(t, 'burst');
  assert.equal(burst.result.status, 'completed');
  assert.ok(burst.events.filter((event) => event.type === 'status' && event.status === 'working').length >= 512);
});

test('error results and empty stdout remain diagnosable failures', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const error = await runFake(t, 'error');
  assert.equal(error.result.status, 'failed');
  assert.equal(error.result.failureReason, 'authentication', JSON.stringify(error.result));
  assert.equal(error.result.retryable, false);
  assert.equal(error.result.output, '');
  const empty = await runFake(t, 'empty');
  assert.equal(empty.result.status, 'failed');
  assert.equal(empty.result.failureReason, 'stream_missing_result');
  assert.equal(empty.result.output, '');
});


test('resume rejection starts a visible fresh fallback while accepted resume keeps continuity', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  const resumed = await runFake(t, 'normal', [], { sessionId: 'old-session' });
  assert.equal(resumed.result.continuity, 'resumed');
  const args = JSON.parse(readFileSync(resumed.argumentLog, 'utf8')) as string[];
  assert.ok(args.includes('--resume'));
  assert.ok(args.includes('old-session'));
  const fallback = await runFake(t, 'resume-reject', [], { sessionId: 'missing-session' });
  assert.equal(fallback.result.status, 'completed');
  assert.equal(fallback.result.output, 'Implemented by fake Claude');
  assert.equal(fallback.result.continuity, 'fresh-fallback');
  assert.ok(fallback.events.some((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback'));
});

test('steering requires a matching command receipt and interrupt returns a cancelled Run after cleanup', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  let steering: { accepted: boolean; receipt?: string } | null = null;
  const accepted = await runFake(t, 'wait-steer', [], {
    interact: async (execution) => { steering = await execution.steer('Use the fallback'); },
  });
  assert.equal(steering!.accepted, true);
  assert.ok(steering!.receipt);
  assert.equal(accepted.result.output, 'Steering accepted');

  let interrupt: { accepted: boolean; receipt?: string } | null = null;
  const cancelled = await runFake(t, 'interrupt', [], {
    interact: async (execution) => {
      interrupt = await execution.interrupt();
      await execution.stop();
    },
  });
  assert.equal(interrupt!.accepted, true);
  assert.equal(cancelled.result.status, 'cancelled');
});

test('steering and interrupt without acknowledgements never claim injection', { skip: process.platform === 'win32', timeout: 5000 }, async (t) => {
  let steeringAccepted = true;
  let interruptAccepted = true;
  const result = await runFake(t, 'no-ack', [], {
    receiptTimeoutMs: 30,
    interact: async (execution) => {
      steeringAccepted = (await execution.steer('No receipt')).accepted;
      interruptAccepted = (await execution.interrupt()).accepted;
      await execution.stop();
    },
  });
  assert.equal(steeringAccepted, false);
  assert.equal(interruptAccepted, false);
  assert.equal(result.result.status, 'cancelled');
});
