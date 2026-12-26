import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ProviderEvent } from '../src/shared/runtime-protocol/index.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import { DshAdapter } from '../src/host/agent/providers/dsh.ts';
import {
  dshExecutableCandidates,
  findDshExecutableOnDisk,
  inspectDshProfileManifest,
  resolveDshHome,
  validateDshBundleSource,
} from '../src/host/agent/providers/dsh-profile.ts';
import { parseDshModelId } from '../src/host/agent/providers/dsh-protocol.ts';
import { ProviderRegistry, RuntimeService } from '../src/host/agent/providers/registry.ts';
import { createTeamActions } from '../src/host/modules/team/actions.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FAKE = fileURLToPath(new URL('./fixtures/fake-dsh-stdio.ts', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

const INSTALLED_MANIFEST = {
  dependencies: { '@multica-ai/dsh-runtime': '1.0.0' },
  dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@multica-ai/dsh-runtime'] } },
};

interface DshFixture {
  root: string;
  fakeHome: string;
  dshHome: string;
  executable: string;
  defaultProfileDir: string;
  baseEnv: NodeJS.ProcessEnv;
  manifestPath: string;
  writeManifest: (value: unknown | string) => string;
  manifestRaw: () => string | null;
  calls: () => Array<{ kind: string; args: string[]; pluginArgv?: string[] }>;
  commands: () => Array<Record<string, unknown>>;
}

function setup(t: TestContext, config: Record<string, unknown> = {}): DshFixture {
  const root = mkdtempSync(path.join(TMP_ROOT, 'multica-dsh-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const fakeHome = path.join(root, 'home');
  const dshHome = path.join(fakeHome, '.dsh');
  mkdirSync(dshHome, { recursive: true });
  // A FIFO at the default profile manifest blocks forever if any code tries to read it.
  const defaultProfileDir = path.join(dshHome, 'profiles', 'default');
  mkdirSync(defaultProfileDir, { recursive: true });
  const fifo = path.join(defaultProfileDir, 'package.json');
  if (process.platform !== 'win32') {
    const mkfifo = spawnSync('mkfifo', [fifo], { encoding: 'utf8' });
    assert.equal(mkfifo.status, 0, mkfifo.stderr);
  }
  writeFileSync(path.join(defaultProfileDir, 'sentinel.txt'), 'default-profile-must-stay-untouched');

  const executable = path.join(root, 'dsh');
  copyFileSync(FAKE, executable);
  writeFileSync(executable, readFileSync(executable, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`));
  chmodSync(executable, 0o755);
  writeFileSync(`${executable}.config.json`, JSON.stringify(config));

  const baseEnv: NodeJS.ProcessEnv = {
    PATH: `${path.dirname(process.execPath)}:/usr/bin:/bin`,
    HOME: fakeHome,
    DSH_HOME: dshHome,
    SYNTHETIC_DSH_TOKEN: 'tok-dsh-secret-987654',
  };
  const manifestPath = path.join(dshHome, 'profiles', 'multica', 'package.json');
  return {
    root,
    fakeHome,
    dshHome,
    executable,
    defaultProfileDir,
    baseEnv,
    manifestPath,
    writeManifest: (value) => {
      mkdirSync(path.dirname(manifestPath), { recursive: true });
      const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      writeFileSync(manifestPath, text);
      return text;
    },
    manifestRaw: () => existsSync(manifestPath) ? readFileSync(manifestPath, 'utf8') : null,
    calls: () => existsSync(`${executable}.calls.jsonl`)
      ? readFileSync(`${executable}.calls.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
      : [],
    commands: () => existsSync(`${executable}.commands.jsonl`)
      ? readFileSync(`${executable}.commands.jsonl`, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
      : [],
  };
}

function makeAdapter(fake: DshFixture, overrides: Record<string, unknown> = {}): DshAdapter {
  return new DshAdapter(fake.executable, {
    baseEnv: fake.baseEnv,
    dshHome: fake.dshHome,
    probeTimeoutMs: 1500,
    modelsTimeoutMs: 3000,
    cancelGraceMs: 300,
    postResultGraceMs: 300,
    ...overrides,
  });
}

async function runAdapter(t: TestContext, fake: DshFixture, options: {
  model?: string | null;
  reasoningEffort?: string | null;
  sessionId?: string | null;
  customArgs?: string[];
  prompt?: string;
  instructions?: string;
  interact?: (execution: Awaited<ReturnType<DshAdapter['execute']>>) => Promise<void>;
  stopAfterFrame?: RegExp;
  adapterOptions?: Record<string, unknown>;
} = {}) {
  const adapter = makeAdapter(fake, options.adapterOptions);
  const runId = crypto.randomUUID();
  const rawLogPath = path.join(fake.root, `raw-${runId}.jsonl`);
  const rawLog = new FileRawLog(rawLogPath);
  const controller = new AbortController();
  const execution = await adapter.execute({
    runId,
    issueId: crypto.randomUUID(),
    prompt: options.prompt ?? 'Create the requested artifact',
    instructions: options.instructions ?? '',
    model: options.model ?? null,
    reasoningEffort: options.reasoningEffort ?? null,
    customArgs: options.customArgs ?? [],
    cwd: fake.root,
    env: { HOME: fake.fakeHome, DSH_HOME: fake.dshHome },
    secretValues: ['tok-dsh-secret-987654', runId],
    sessionId: options.sessionId ?? null,
    permissionMode: 'isolated-autonomous',
    signal: controller.signal,
    rawLog,
    maxLineBytes: 65536,
    terminateGraceMs: 300,
    cleanupConfirmMs: 3000,
  });
  const events: ProviderEvent[] = [];
  const consume = (async () => { for await (const event of execution.events) events.push(event); })();
  async function stopAfterFrame(pattern: RegExp) {
    // Synchronize on the adapter's observed output, not on machine-dependent startup time.
    await waitFor(() => existsSync(rawLogPath) && readFileSync(rawLogPath, 'utf8').split('\n').some((line) => pattern.test(line)));
    await execution.stop();
  }
  let result;
  try {
    [result] = await Promise.all([
      execution.result,
      consume,
      options.interact ? options.interact(execution) : options.stopAfterFrame ? stopAfterFrame(options.stopAfterFrame) : Promise.resolve(),
    ]);
  } finally {
    await execution.stop();
    await consume.catch(() => undefined);
    await rawLog.close();
  }
  return { result, events, execution };
}

function sleep(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function waitFor(condition: () => boolean, timeoutMs = 4000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error('Timed out waiting for condition');
    await sleep(20);
  }
}

test('DSH CLI discovery prefers explicit override and PATH, then isolated Desktop shims', { skip: process.platform === 'win32' }, (t) => {
  const fake = setup(t);
  const emptyPathDir = path.join(fake.root, 'empty-bin');
  mkdirSync(emptyPathDir, { recursive: true });
  const isolatedHome = path.join(fake.root, 'isolated-home');
  const shimBin = path.join(isolatedHome, 'Library', 'Application Support', 'DSH Desktop', 'host-commands', 'default', 'generations', 'gen1', 'bin');
  mkdirSync(shimBin, { recursive: true });
  const shimDsh = path.join(shimBin, 'dsh');
  copyFileSync(fake.executable, shimDsh);
  chmodSync(shimDsh, 0o755);

  const candidates = dshExecutableCandidates({ env: { HOME: isolatedHome }, platform: 'darwin', home: isolatedHome });
  assert.equal(candidates[0], shimDsh, 'generated Desktop shims outrank app-bundle script');
  assert.equal(findDshExecutableOnDisk({ env: { HOME: isolatedHome }, platform: 'darwin', home: isolatedHome }), shimDsh);

  const registryWithShim = new ProviderRegistry({ environment: { PATH: emptyPathDir, HOME: isolatedHome }, enabledProviders: ['dsh'] });
  assert.equal(registryWithShim.executable('dsh'), shimDsh);

  const registryWithPath = new ProviderRegistry({ environment: { PATH: `${fake.root}${path.delimiter}${shimBin}`, HOME: isolatedHome }, enabledProviders: ['dsh'] });
  assert.equal(registryWithPath.executable('dsh'), fake.executable);

  const missingOverride = new ProviderRegistry({ providerPaths: { dsh: path.join(fake.root, 'absent-dsh') }, environment: { PATH: fake.root }, enabledProviders: ['dsh'] });
  assert.equal(missingOverride.executable('dsh'), null);
  assert.equal(resolveDshHome({ env: { HOME: fake.fakeHome } }), fake.dshHome);
});

test('DSH probe classifies five states without reading default profile or modifying user config', { timeout: 30000, skip: process.platform === 'win32' }, async (t) => {
  // A. missing profile: do not even run --probe
  const missing = setup(t);
  const missingAdapter = makeAdapter(missing);
  const missingProbe = await missingAdapter.probe(missing.executable);
  assert.equal(missingProbe.status, 'unavailable');
  assert.equal(missingProbe.profileVerdict, 'missing-profile');
  assert.equal(missingProbe.capabilities.structuredEvents, false);
  assert.ok(!missing.calls().some((call) => call.kind === 'probe'), '--probe must not run against a missing manifest');
  assert.equal(missing.manifestRaw(), null);

  // Refused-install skeleton also counts as missing, not installed.
  missing.writeManifest({ dependencies: {}, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } } });
  assert.equal(inspectDshProfileManifest(missing.dshHome).present, false);
  assert.equal((await missingAdapter.probe(missing.executable)).profileVerdict, 'missing-profile');
  assert.ok(!missing.calls().some((call) => call.kind === 'probe'));

  // B. needs-migration: existing bridge dependencies / legacy bundle -> manual repair, never overwritten
  for (const manifest of [
    { dependencies: { '@multica-ai/dsh-runtime': '0.9.0' }, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } } },
    { dependencies: { '@acme/other-bridge': '1.0.0' }, dsh: { profile: { bundles: ['@acme/other-bridge'] } } },
    { dsh: { profile: { bundles: ['dsh-profile-multica'] } } },
  ]) {
    const migr = setup(t);
    const original = migr.writeManifest(manifest);
    const probe = await makeAdapter(migr).probe(migr.executable);
    assert.equal(probe.status, 'unavailable');
    assert.equal(probe.profileVerdict, 'needs-migration');
    assert.ok(!migr.calls().some((call) => call.kind === 'probe'), 'needs-migration must not run --probe over a custom profile');
    assert.equal(migr.manifestRaw(), original, 'existing manifest must never be modified by probe');
    assert.ok(probe.modelError?.includes('manual repair') || probe.modelError?.includes('refusing'));
  }

  // C. protocol incompatible (frame version / wrong runtime / compatibility refusals)
  for (const [probeMode, expectedVerdict] of [
    ['incompatible-version', 'incompatible'],
    ['wrong-runtime', 'incompatible'],
    ['incompatible-bridge', 'needs-migration'],
    ['incompatible-core', 'needs-migration'],
  ] as const) {
    const f = setup(t, { probeMode });
    f.writeManifest(INSTALLED_MANIFEST);
    const before = f.manifestRaw();
    const probe = await makeAdapter(f).probe(f.executable);
    assert.equal(probe.status, 'unavailable', probeMode);
    assert.equal(probe.profileVerdict, expectedVerdict, probeMode);
    assert.equal(f.manifestRaw(), before);
  }

  // D. transient probe failure / timeout -> offline (temporarily unavailable), credentials scrubbed, other runtimes unblocked
  const transient = setup(t, { probeMode: 'transient' });
  transient.writeManifest(INSTALLED_MANIFEST);
  const transientProbe = await makeAdapter(transient).probe(transient.executable);
  assert.equal(transientProbe.status, 'offline');
  assert.equal(transientProbe.profileVerdict, 'unavailable');
  assert.ok(!transientProbe.modelError?.includes('secretpass'), 'URL userinfo password must be redacted');

  const hanging = setup(t, { probeMode: 'hang' });
  hanging.writeManifest(INSTALLED_MANIFEST);
  const hangProbe = await makeAdapter(hanging, { probeTimeoutMs: 300 }).probe(hanging.executable);
  assert.equal(hangProbe.status, 'offline');
  assert.equal(hangProbe.profileVerdict, 'unavailable');

  // E. online profile with noisy stdout before probe JSON, and default profile untouched across all cases
  const online = setup(t, { noisyProbeStdout: true });
  online.writeManifest(INSTALLED_MANIFEST);
  const onlineProbe = await makeAdapter(online).probe(online.executable);
  assert.equal(onlineProbe.status, 'online', JSON.stringify(onlineProbe));
  assert.equal(onlineProbe.profileVerdict, 'ok');
  assert.ok(onlineProbe.models.includes('deepseek-official/deepseek-v4-flash'));
  assert.ok(!existsSync(`${online.executable}.default-profile-touched`));
});

test('RuntimeService keeps other runtimes online when dsh profile is missing or slow and scans concurrently', { timeout: 20000, skip: process.platform === 'win32' }, async (t) => {
  const fake = setup(t, { probeMode: 'hang' });
  fake.writeManifest(INSTALLED_MANIFEST);
  // Fake claude script that responds to --version, --help and list_models via stdin.
  const fakeClaude = path.join(fake.root, 'claude');
  writeFileSync(fakeClaude, `#!${process.execPath}\nconst args = process.argv.slice(2);\nif (args.includes('--version')) { process.stdout.write('claude 1.0.0\\n'); process.exit(0); }\nif (args.includes('--help')) { process.stdout.write('--output-format stream-json --resume\\n'); process.exit(0); }\nlet s = ''; process.stdin.on('data', (c) => s += c); process.stdin.on('end', () => { process.stdout.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: 'multica-list-models', response: { models: [{ value: 'claude-fake', resolvedModel: 'claude-fake' }] } } }) + '\\n'); });\n`);
  chmodSync(fakeClaude, 0o755);
  fake.baseEnv.PATH = fake.root;
  const inbox = createInboxFixture(t);
  const registry = new ProviderRegistry({
    providerPaths: { dsh: fake.executable, claude: fakeClaude },
    enabledProviders: ['claude', 'dsh'],
    environment: fake.baseEnv,
  });
  registry.register(makeAdapter(fake, { baseEnv: { ...fake.baseEnv, PATH: fake.root }, probeTimeoutMs: 800 }));
  const service = new RuntimeService(inbox.db, registry);
  const started = Date.now();
  const probes = await service.scan(inbox.workspace.id);
  assert.ok(Date.now() - started < 10000);
  const claude = probes.find((probe) => probe.provider === 'claude')!;
  const dsh = probes.find((probe) => probe.provider === 'dsh')!;
  assert.equal(claude.status, 'online', JSON.stringify(claude));
  assert.equal(dsh.status, 'offline');
  assert.equal(dsh.profileVerdict, 'unavailable');
});

test('DSH stdio execute normalizes frames, filters foreign request_id, redacts secrets and survives half-lines', { skip: process.platform === 'win32' }, async (t) => {
  const fake = setup(t, {
    scenario: 'normal',
    emitWrongRequestFrame: true,
    emitInvalidJsonLine: true,
    halfLineFrame: true,
    emitUnknownVersionFrame: true,
    finalText: 'DSH canonical output',
  });
  const { result, events } = await runAdapter(t, fake, {
    customArgs: ['--profile', 'default', '--model', 'evil', '--list-models'],
    prompt: 'Do the task',
    instructions: 'Follow instructions',
  });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.sessionId, 'dsh-ses-1');
  assert.equal(result.output, 'DSH canonical output');
  assert.equal(result.continuity, 'new');
  assert.equal(result.effectiveModel, 'deepseek-official/deepseek-v4-flash');
  assert.deepEqual(result.usage['deepseek-official/deepseek-v4-flash'], { inputTokens: 12, outputTokens: 3, cacheReadTokens: 2 });

  const texts = events.filter((event) => event.type === 'message').map((event) => event.type === 'message' ? event.content : '').join('');
  assert.ok(!texts.includes('WRONG REQUEST TEXT'), 'frames with another request_id must be ignored');
  assert.ok(texts.includes('DSH canonical output') && texts.includes(' tail'), 'half-line frame reassembled');
  assert.ok(!events.some((event) => event.type === 'result' as string));
  assert.ok(!events.some((event) => event.type === 'message' && event.content === 'WRONG RESULT'));
  assert.ok(events.some((event) => event.type === 'tool_use' && event.tool === 'bash'));
  assert.ok(events.some((event) => event.type === 'tool_result' && event.output === '/work'));
  assert.ok(events.some((event) => event.type === 'unknown' && event.providerType === 'invalid-json'));
  assert.ok(events.some((event) => event.type === 'unknown' && event.providerType === 'unsupported-version'));

  const argvCalls = fake.calls().filter((call) => call.kind === 'stdio');
  assert.equal(argvCalls.length, 1);
  assert.deepEqual(argvCalls[0]!.args, ['--profile', 'multica', '--stdio']);
  assert.ok(!existsSync(`${fake.executable}.default-profile-touched`));

  const commands = fake.commands().filter((cmd) => cmd.type === 'execute');
  assert.equal(commands.length, 1);
  assert.equal(commands[0]!.v, 1);
  assert.match(String(commands[0]!.prompt), /Follow instructions[\s\S]*Do the task/);
  assert.deepEqual(commands[0]!.mcp_servers, []);
  assert.equal(commands[0]!.model, undefined);
  assert.equal(commands[0]!.resume_session_id, undefined);
  const stdioEnv = JSON.parse(readFileSync(`${fake.executable}.stdio-env.json`, 'utf8'));
  assert.equal(stdioEnv.DSH_HOME, fake.dshHome, 'child receives the isolated DSH_HOME');
});

test('DSH stdio protocol failures fail explicitly: protocol_error, wrong runtime, exit before ready, exit without result, lingering process', { skip: process.platform === 'win32' }, async (t) => {
  const protocolError = await runAdapter(t, setup(t, { forceProtocolError: { code: 'invalid_command', message: 'bad execute shape' } }), {});
  assert.equal(protocolError.result.status, 'failed');
  assert.equal(protocolError.result.failureReason, 'protocol_error');
  assert.match(protocolError.result.error ?? '', /invalid_command: bad execute shape/);
  assert.ok(protocolError.events.some((event) => event.type === 'error'));

  const unsupportedOnly = await runAdapter(t, setup(t, { scenario: 'no-result-keep-alive', emitUnknownVersionFrame: true }), {
    stopAfterFrame: /"v":99,"type":"text"/,
  });
  assert.equal(unsupportedOnly.result.status, 'failed');
  assert.equal(unsupportedOnly.result.failureReason, 'protocol_error');
  assert.match(unsupportedOnly.result.error ?? '', /unsupported protocol version 99/);

});

test('DSH wrong runtime and missing terminal result are never reported as completed', { skip: process.platform === 'win32' }, async (t) => {
  const wrongRuntime = await runAdapter(t, setup(t, { scenario: 'wrong-runtime-ready' }), {
    stopAfterFrame: /"type":"ready","runtime":"other"/,
  });
  assert.equal(wrongRuntime.result.status, 'failed');
  assert.match(wrongRuntime.result.error ?? '', /unexpected runtime other/);

  const beforeReady = await runAdapter(t, setup(t, { scenario: 'exit-before-ready' }), {});
  assert.equal(beforeReady.result.status, 'failed');
  assert.equal(beforeReady.result.failureReason, 'startup_error');
  assert.match(beforeReady.result.error ?? '', /cannot boot profile/);

  const noResult = await runAdapter(t, setup(t, { scenario: 'exit-after-ready-no-result' }), {});
  assert.equal(noResult.result.status, 'failed');
  assert.equal(noResult.result.failureReason, 'stream_missing_result');
  assert.match(noResult.result.error ?? '', /without a terminal result/);

  const lingerFake = setup(t, { scenario: 'result-then-linger' });
  const linger = await runAdapter(t, lingerFake, { adapterOptions: { postResultGraceMs: 150 } });
  assert.equal(linger.result.status, 'completed');
  assert.equal(linger.result.output, 'finished text');
  await waitFor(() => {
    try { process.kill(linger.execution.pid!, 0); return false; } catch (cause) { return (cause as NodeJS.ErrnoException).code === 'ESRCH'; }
  }, 4000);
});

test('DSH model catalog preserves full provider/model IDs, same-label routes, defaults and efforts, and handles empty/error/version cases', { skip: process.platform === 'win32' }, async (t) => {
  const modelsList = [
    { id: 'deepseek-official/deepseek-v4-flash', label: 'DeepSeek V4 Flash', provider: 'deepseek-official', default: true, thinking: { supported_levels: [{ value: 'low', label: 'Low' }, { value: 'high', label: 'High' }], default_level: 'high' } },
    { id: 'openrouter/deepseek-v4-flash', label: 'DeepSeek V4 Flash', provider: 'openrouter', default: false, thinking: { supported_levels: [{ value: 'high', label: 'High' }] } },
  ];
  const fake = setup(t, { modelsList, modelsTrailingLine: 'dsh noise line' });
  const catalog = await makeAdapter(fake).models({ executablePath: fake.executable });
  assert.equal(catalog.status, 'ready', JSON.stringify(catalog));
  assert.equal(catalog.items.length, 2);
  assert.deepEqual(catalog.items.map((item) => item.id), ['deepseek-official/deepseek-v4-flash', 'openrouter/deepseek-v4-flash']);
  assert.equal(catalog.items[0]!.label, catalog.items[1]!.label);
  assert.equal(catalog.items[0]!.isDefault, true);
  assert.equal(catalog.items[1]!.isDefault, false);
  assert.deepEqual(catalog.items[0]!.efforts.map((item) => item.id), ['low', 'high']);
  assert.equal(catalog.items[0]!.defaultEffort, 'high');
  assert.equal(catalog.items[1]!.defaultEffort, undefined);

  const emptyFake = setup(t, { modelsList: [] });
  const emptyCatalog = await makeAdapter(emptyFake).models({ executablePath: emptyFake.executable });
  assert.equal(emptyCatalog.status, 'empty');
  assert.deepEqual(emptyCatalog.items, []);

  const errFake = setup(t, { modelsError: true });
  errFake.baseEnv.SYNTHETIC_DSH_TOKEN = 'tok-dsh-secret-987654';
  const errCatalog = await makeAdapter(errFake).models({ executablePath: errFake.executable });
  assert.equal(errCatalog.status, 'unavailable');
  assert.deepEqual(errCatalog.items, []);

  const badVer = setup(t, { modelsProtocolVersion: 2 });
  const badVerCatalog = await makeAdapter(badVer).models({ executablePath: badVer.executable });
  assert.equal(badVerCatalog.status, 'error');
});

test('DSH model ID parser validates provider/model and decodes URI segments', () => {
  assert.deepEqual(parseDshModelId('deepseek-official/deepseek-v4%2Fflash'), { provider: 'deepseek-official', id: 'deepseek-v4/flash' });
  assert.deepEqual(parseDshModelId('openrouter/deepseek/deepseek-v4'), { provider: 'openrouter', id: 'deepseek/deepseek-v4' });
  assert.equal(parseDshModelId(''), null);
  assert.equal(parseDshModelId(null), null);
  for (const invalid of ['deepseek-v4-flash', '/model', 'provider/', '%E0%A4%A/model', 'provider/%0A']) {
    assert.throws(() => parseDshModelId(invalid), (cause: unknown) => (cause as { failureReason?: string }).failureReason === 'model_error', invalid);
  }
});

test('DSH execute sends decoded model + reasoning_effort; invalid IDs fail before spawn; model/effort refusal fails without tools or fallback', { skip: process.platform === 'win32' }, async (t) => {
  const okFake = setup(t);
  const ok = await runAdapter(t, okFake, { model: 'deepseek-official/deepseek-v4%2Fflash', reasoningEffort: 'high' });
  assert.equal(ok.result.status, 'completed');
  const execCmd = okFake.commands().find((cmd) => cmd.type === 'execute')!;
  assert.deepEqual(execCmd.model, { provider: 'deepseek-official', id: 'deepseek-v4/flash' });
  assert.equal(execCmd.reasoning_effort, 'high');

  for (const invalid of ['plain-model-name', '/missing-provider', 'provider/']) {
    const invalidFake = setup(t);
    await assert.rejects(runAdapter(t, invalidFake, { model: invalid }), (cause: unknown) => (cause as { failureReason?: string }).failureReason === 'model_error');
    assert.ok(!invalidFake.calls().some((call) => call.kind === 'stdio'), `no stdio process may be spawned for invalid model ${invalid}`);
    assert.equal(invalidFake.commands().length, 0);
  }

  const modelRejectedFake = setup(t, { scenario: 'model-rejected' });
  const modelRejected = await runAdapter(t, modelRejectedFake, { model: 'deepseek-official/not-allowed' });
  assert.equal(modelRejected.result.status, 'failed');
  assert.equal(modelRejected.result.failureReason, 'model_error');
  assert.equal(modelRejected.result.retryable, false);
  assert.equal(modelRejected.result.continuity, 'new');
  assert.ok(!modelRejected.events.some((event) => event.type === 'tool_use' || event.type === 'message'));
  assert.equal(modelRejectedFake.commands().filter((cmd) => cmd.type === 'execute').length, 1, 'model rejection never retries or forks session');

  const effortRejectedFake = setup(t, { scenario: 'model-rejected', rejectEffortCode: 'unsupported_effort' });
  const effortRejected = await runAdapter(t, effortRejectedFake, { model: 'deepseek-official/deepseek-v4-flash', reasoningEffort: 'ultra' });
  assert.equal(effortRejected.result.status, 'failed');
  assert.equal(effortRejected.result.failureReason, 'model_error');
  assert.ok(!effortRejected.events.some((event) => event.type === 'tool_use' || event.type === 'message'));
  assert.equal(effortRejectedFake.commands().filter((cmd) => cmd.type === 'execute').length, 1);
});

test('DSH resume_rejected triggers one fresh fallback with visible status; non-rejection failure does not duplicate execution', { skip: process.platform === 'win32' }, async (t) => {
  const fake = setup(t, { scenario: 'resume-rejected' });
  const { result, events } = await runAdapter(t, fake, { sessionId: 'stale-session-id' });
  assert.equal(result.status, 'completed', JSON.stringify(result));
  assert.equal(result.continuity, 'fresh-fallback');
  assert.equal(result.sessionId, 'dsh-ses-fresh');
  assert.equal(events.filter((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback').length, 1);
  const executes = fake.commands().filter((cmd) => cmd.type === 'execute');
  assert.equal(executes.length, 2);
  assert.equal(executes[0]!.resume_session_id, 'stale-session-id');
  assert.equal(executes[1]!.resume_session_id, undefined);

  const protoRejectFake = setup(t, { scenario: 'resume-rejected', rejectViaProtocolError: true });
  const protoReject = await runAdapter(t, protoRejectFake, { sessionId: 'stale-session-id' });
  assert.equal(protoReject.result.status, 'completed', JSON.stringify(protoReject.result));
  assert.equal(protoReject.result.continuity, 'fresh-fallback');

  const nonRejectFake = setup(t, { scenario: 'failed-no-resume-flag' });
  const nonReject = await runAdapter(t, nonRejectFake, { sessionId: 'still-valid-session' });
  assert.equal(nonReject.result.status, 'failed');
  assert.equal(nonReject.result.continuity, 'resumed');
  assert.equal(nonRejectFake.commands().filter((cmd) => cmd.type === 'execute').length, 1, 'non-rejection failure must not re-run the prompt');
  assert.ok(!nonReject.events.some((event) => event.type === 'status' && event.status === 'continuity_fresh_fallback'));
});

test('DSH cancel frame, ignored cancel process-tree cleanup, and cancel/result race settle with one result', { skip: process.platform === 'win32' }, async (t) => {
  const gracefulFake = setup(t, { scenario: 'hang', cancelBehavior: 'respond' });
  const graceful = await runAdapter(t, gracefulFake, {
    interact: async (execution) => {
      await waitFor(() => gracefulFake.commands().some((cmd) => cmd.type === 'execute'));
      const receipt = await execution.interrupt();
      assert.equal(receipt.accepted, true);
      assert.equal(typeof receipt.receipt, 'string');
    },
  });
  assert.equal(graceful.result.status, 'cancelled', JSON.stringify(graceful.result));
  const gracefulReqId = gracefulFake.commands().find((cmd) => cmd.type === 'execute')!.request_id;
  assert.ok(gracefulFake.commands().some((cmd) => cmd.type === 'cancel' && cmd.request_id === gracefulReqId));

  const ignoredFake = setup(t, { scenario: 'hang', cancelBehavior: 'ignore', spawnGrandchild: true });
  let interruptMs = 0;
  const ignored = await runAdapter(t, ignoredFake, {
    adapterOptions: { cancelGraceMs: 300 },
    interact: async (execution) => {
      await waitFor(() => ignoredFake.commands().some((cmd) => cmd.type === 'execute'));
      const started = Date.now();
      await execution.interrupt();
      interruptMs = Date.now() - started;
      await execution.stop();
    },
  });
  assert.equal(ignored.result.status, 'cancelled');
  assert.ok(interruptMs >= 250 && interruptMs < 2000, `cancel grace bounded (took ${interruptMs}ms)`);
  assert.ok(ignoredFake.commands().some((cmd) => cmd.type === 'cancel'), 'cancel frame was delivered before escalation');
  const grandchildPid = Number(readFileSync(`${ignoredFake.executable}.grandchild.pid`, 'utf8'));
  assert.throws(() => process.kill(grandchildPid, 0), /ESRCH/, 'grandchild tree reaped');

  const raceFake = setup(t, { scenario: 'result-then-linger' });
  const race = await runAdapter(t, raceFake, {
    adapterOptions: { postResultGraceMs: 1000 },
    interact: async (execution) => {
      await waitFor(() => raceFake.commands().some((cmd) => cmd.type === 'execute'));
      await sleep(150);
      await execution.interrupt();
      await execution.stop();
    },
  });
  assert.equal(race.result.status, 'completed', 'result already received wins over later cancel');
  assert.equal(race.result.sessionId, 'dsh-ses-1');
});

test('DSH bundle source validator rejects option injection, shell metacharacters, relative paths and missing files', () => {
  for (const bad of [
    '', '   ', '--force', '-y', 'pkg; touch /tmp/pwn', 'pkg|sh', 'pkg&&id', '`id`', '$(id)', 'pkg>file',
    'a\nb', 'a\0b', './relative-bundle', 'bundle1,bundle2', 'https://user:pass@example.com/bundle.tgz', `x${'a'.repeat(600)}`,
  ]) {
    assert.equal(validateDshBundleSource(bad).ok, false, `must reject ${JSON.stringify(bad)}`);
  }
  assert.equal(validateDshBundleSource('@multica-ai/dsh-runtime@1.0.0').ok, true);
  assert.equal(validateDshBundleSource('@multica-ai/dsh-runtime').ok, true);
  assert.equal(validateDshBundleSource('dsh-runtime@next').ok, true);
});

test('DSH profile install refuses unconfirmed, missing, malicious and existing-profile sources with zero writes or plugin add', { timeout: 30000, skip: process.platform === 'win32' }, async (t) => {
  const localDir = path.join(mkdtempSync(path.join(TMP_ROOT, 'dsh-bundle-src-')), 'bundle');
  mkdirSync(localDir, { recursive: true });
  t.after(() => rmSync(path.dirname(localDir), { recursive: true, force: true }));

  const fake = setup(t);
  const adapter = makeAdapter(fake);
  const refusedCases: Array<{ confirm: boolean; bundle?: string }> = [
    { confirm: false, bundle: '@multica-ai/dsh-runtime' },
    { confirm: true, bundle: '' },
    { confirm: true, bundle: undefined },
    { confirm: true, bundle: '--force' },
    { confirm: true, bundle: '@multica-ai/dsh-runtime;touch' },
    { confirm: true, bundle: path.join(fake.root, 'nonexistent-bundle-dir') },
    { confirm: true, bundle: './relative-path' },
  ];
  for (const input of refusedCases) {
    const outcome = await adapter.installProfile({ confirm: input.confirm, bundle: input.bundle });
    assert.equal(outcome.install.attempted, false);
    assert.equal(outcome.install.status, 'refused');
    assert.equal(outcome.install.installed, false);
    assert.ok(!fake.calls().some((call) => call.kind === 'plugin-add'), `plugin add never ran for ${JSON.stringify(input)}`);
    assert.equal(fake.manifestRaw(), null, 'profile manifest must not be created on refusal');
    assert.equal(existsSync(`${fake.executable}.default-profile-touched`), false);
  }

  // Existing usable profile -> refused, unchanged, no plugin add
  const beforeCount = fake.calls().filter((call) => call.kind === 'plugin-add').length;
  fake.writeManifest(INSTALLED_MANIFEST);
  const existingRaw = fake.manifestRaw();
  const existingResult = await adapter.installProfile({ confirm: true, bundle: localDir });
  assert.equal(existingResult.install.status, 'refused');
  assert.equal(existingResult.install.attempted, false);
  assert.equal(fake.manifestRaw(), existingRaw);
  assert.equal(fake.calls().filter((call) => call.kind === 'plugin-add').length, beforeCount);

  // Existing needs-migration config -> refused
  const migrationFake = setup(t);
  const migrationRaw = migrationFake.writeManifest({ dependencies: { 'custom-bridge': '1.0.0' }, dsh: { profile: { bundles: ['custom-bridge'] } } });
  const migrationResult = await makeAdapter(migrationFake).installProfile({ confirm: true, bundle: '@multica-ai/dsh-runtime' });
  assert.equal(migrationResult.install.status, 'refused');
  assert.equal(migrationResult.install.attempted, false);
  assert.equal(migrationFake.manifestRaw(), migrationRaw);
  assert.ok(!migrationFake.calls().some((call) => call.kind === 'plugin-add'));

  // multica_team agent tool must NOT expose runtime.installProfile; only explicit Host UI action exists
  const actions = createTeamActions({} as never, {} as never, {} as never, {} as never);
  assert.ok(actions['runtime.installProfile']);
  assert.equal(actions['runtime.installProfile']!.input.safeParse({ id: crypto.randomUUID(), confirm: false, extra: true }).success, false);
});

test('DSH install failures and exit-0-without-profile are not claimed online, with redacted diagnostics', { skip: process.platform === 'win32' }, async (t) => {
  const failFake = setup(t, { installBehavior: 'fail' });
  const failOutcome = await makeAdapter(failFake).installProfile({ confirm: true, bundle: '@multica-ai/dsh-runtime' });
  assert.equal(failOutcome.install.status, 'failed');
  assert.equal(failOutcome.install.attempted, true);
  assert.equal(failOutcome.probe.status, 'unavailable');
  assert.ok(!failOutcome.install.reason.includes('hunter2'), 'registry URL password must be redacted from install reason');
  const addCall = failFake.calls().find((call) => call.kind === 'plugin-add')!;
  assert.deepEqual(addCall.pluginArgv, ['plugin', '--profile', 'multica', 'add', '@multica-ai/dsh-runtime']);

  const skeletonFake = setup(t, { installBehavior: 'exit-zero-no-manifest' });
  const skeletonOutcome = await makeAdapter(skeletonFake).installProfile({ confirm: true, bundle: '@multica-ai/dsh-runtime' });
  assert.equal(skeletonOutcome.install.status, 'failed');
  assert.match(skeletonOutcome.install.reason, /without creating a usable multica profile/);
  assert.notEqual(skeletonOutcome.probe.status, 'online');
});

test('DSH confirmed install runs exact argv (local path with spaces as one arg), then re-probes and reports the re-probe verdict', { skip: process.platform === 'win32' }, async (t) => {
  const root = mkdtempSync(path.join(TMP_ROOT, 'dsh-local-bundle-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const bundleDir = path.join(root, 'reviewed bundle');
  mkdirSync(bundleDir);

  const fake = setup(t);
  const adapter = makeAdapter(fake);
  const outcome = await adapter.installProfile({ confirm: true, bundle: bundleDir });
  assert.equal(outcome.install.installed, true, JSON.stringify(outcome));
  assert.equal(outcome.probe.status, 'online', 're-probe after install reports online');
  assert.equal(fake.manifestRaw() !== null, true);
  const calls = fake.calls();
  const addIndex = calls.findIndex((call) => call.kind === 'plugin-add');
  const probeAfterAdd = calls.findIndex((call, index) => index > addIndex && call.kind === 'probe');
  assert.ok(addIndex >= 0 && probeAfterAdd > addIndex, 'probe must run AFTER plugin add completes');
  assert.deepEqual(calls[addIndex]!.pluginArgv, ['plugin', '--profile', 'multica', 'add', bundleDir]);

  // Installer exits 0 and writes manifest, but subsequent probe says incompatible -> reported unavailable, never online.
  const incompatibleFake = setup(t, { probeMode: 'incompatible-version' });
  const incompatibleOutcome = await makeAdapter(incompatibleFake).installProfile({ confirm: true, bundle: '@multica-ai/dsh-runtime' });
  assert.equal(incompatibleOutcome.install.installed, true);
  assert.equal(incompatibleOutcome.probe.status, 'unavailable');
  assert.equal(incompatibleOutcome.probe.profileVerdict, 'incompatible');

  // Host action wiring + RuntimeService.installProfile updates persisted runtime row after re-probe.
  const serviceFake = setup(t);
  const inbox = createInboxFixture(t);
  const registry = new ProviderRegistry({
    providerPaths: { dsh: serviceFake.executable },
    enabledProviders: ['dsh'],
    environment: { ...serviceFake.baseEnv, HOME: serviceFake.fakeHome, DSH_HOME: serviceFake.dshHome },
  });
  const dshAdapter = makeAdapter(serviceFake, { baseEnv: registry.baseEnvironment() });
  registry.register(dshAdapter);
  const service = new RuntimeService(inbox.db, registry);
  await service.scan(inbox.workspace.id);
  const runtimeRow = service.list(inbox.workspace.id).find((entry) => entry.provider === 'dsh')!;
  assert.equal(runtimeRow.status, 'unavailable');
  const actions = createTeamActions({} as never, service, {} as never, {} as never);
  const handlerResult = await actions['runtime.installProfile']!.handle(
    { id: runtimeRow.id, bundle: bundleDir, confirm: true } as never,
    { workspaceId: inbox.workspace.id, requestId: crypto.randomUUID() } as never,
  ) as { install: { installed: boolean }; runtime: { status: string } };
  assert.equal(handlerResult.install.installed, true);
  assert.equal(handlerResult.runtime.status, 'online');
  assert.equal(service.list(inbox.workspace.id).find((entry) => entry.provider === 'dsh')!.status, 'online');
  assert.equal(statSync(serviceFake.manifestPath).isFile(), true);
});
