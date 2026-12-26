#!/usr/bin/env node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { ProviderRegistry } from '../src/host/agent/providers/registry.ts';
import { ClaudeAdapter } from '../src/host/agent/providers/claude.ts';
import { CodexAdapter } from '../src/host/agent/providers/codex.ts';
import { AntigravityAdapter } from '../src/host/agent/providers/antigravity.ts';
import { FileRawLog } from '../src/host/agent/stream.ts';
import { redactText } from '../src/host/secrets.ts';
import { checkRealSmokeAuthorization } from './smoke-guard.mjs';

const provider = process.argv.find((arg) => arg.startsWith('--provider='))?.split('=')[1] ?? process.argv[process.argv.indexOf('--provider') + 1];
const auth = checkRealSmokeAuthorization(process.env, process.argv.slice(2));
if (!['claude', 'codex', 'antigravity'].includes(provider ?? '') || !auth.ok) {
  console.error(auth.reason ?? 'Usage: MULTICA_RUN_REAL_AGENT_SMOKE=1 node scripts/real-agent-smoke.mjs --provider <claude|codex|antigravity> --authorize');
  process.exit(2);
}
const modelArg = process.argv.find((arg) => arg.startsWith('--model='))?.slice(8) ?? (process.argv.includes('--model') ? process.argv[process.argv.indexOf('--model') + 1] : null);
const effortArg = process.argv.find((arg) => arg.startsWith('--effort='))?.slice(9) ?? (process.argv.includes('--effort') ? process.argv[process.argv.indexOf('--effort') + 1] : null);
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/smoke');
mkdirSync(output, { recursive: true });
const fixture = mkdtempSync(path.join(output, `${provider}-`));
const repository = path.join(fixture, 'repository');
mkdirSync(repository, { recursive: true });
function git(...args) {
  const result = spawnSync('git', ['-C', repository, ...args], { shell: false, encoding: 'utf8' });
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
}
git('init');
git('config', 'user.email', 'multica-smoke@example.invalid');
git('config', 'user.name', 'Multica Smoke');
writeFileSync(path.join(repository, 'README.md'), '# Multica synthetic smoke\n');
git('add', 'README.md');
git('commit', '-m', 'Initial smoke fixture');
const marker = `multica-smoke-${crypto.randomUUID()}`;
const secretValues = Object.values(process.env).filter((value) => value && value.length >= 4);
const evidence = {
  provider,
  status: 'not-tested',
  cliVersion: null,
  probe: null,
  checks: {},
  errors: [],
  repository,
  startedAt: new Date().toISOString(),
};
function fail(cause) {
  evidence.errors.push(redactText(cause instanceof Error ? cause.message : String(cause), secretValues));
}
function save() {
  evidence.completedAt = new Date().toISOString();
  writeFileSync(path.join(fixture, 'result.json'), `${JSON.stringify(evidence, null, 2)}\n`);
}

let registry;
try {
  registry = new ProviderRegistry({ enabledProviders: [provider] });
  const executable = registry.executable(provider);
  if (!executable) throw new Error(`${provider} CLI is not installed`);
  let adapter;
  if (provider === 'claude') adapter = new ClaudeAdapter(executable, { receiptTimeoutMs: 3000 });
  else if (provider === 'codex') adapter = new CodexAdapter(executable, { handshakeTimeoutMs: 20000, receiptTimeoutMs: 3000 });
  else adapter = new AntigravityAdapter(executable, { stateDir: fixture, startupTimeoutMs: 20000 });
  registry.register(adapter);
  const probe = await registry.probe(provider);
  evidence.probe = { status: probe.status, capabilities: probe.capabilities, models: probe.models, error: probe.error };
  evidence.cliVersion = probe.version;
  evidence.checks.probe = probe.status === 'online' ? 'passed' : 'failed';
  if (probe.status !== 'online') throw new Error(probe.error ?? `${provider} probe failed`);

  async function execute(prompt, sessionId = null) {
    const runId = crypto.randomUUID();
    const rawLog = new FileRawLog(path.join(fixture, `${runId}.jsonl`));
    const controller = new AbortController();
    const execution = await adapter.execute({
      runId,
      issueId: crypto.randomUUID(),
      prompt,
      instructions: 'Work only in this synthetic repository. Do not install dependencies or access other paths.',
      model: modelArg,
      reasoningEffort: effortArg,
      customArgs: [],
      cwd: repository,
      env: {},
      secretValues: [],
      sessionId,
      permissionMode: 'isolated-autonomous',
      signal: controller.signal,
      rawLog,
      maxLineBytes: 262144,
    });
    const events = [];
    try {
      const [result] = await Promise.all([
        execution.result,
        (async () => { for await (const event of execution.events) events.push(event); })(),
      ]);
      return { result, events, execution };
    } finally {
      await execution.stop();
      await rawLog.close();
    }
  }

  const first = await execute(`Create multica-smoke.txt containing exactly ${marker}. Then reply with ${marker}.`);
  evidence.checks.start = first.result.status === 'completed' ? 'passed' : 'failed';
  evidence.checks.stream = first.events.length > 0 ? 'passed' : 'failed';
  const filePath = path.join(repository, 'multica-smoke.txt');
  evidence.checks.write = existsSync(filePath) && readFileSync(filePath, 'utf8').includes(marker) ? 'passed' : 'failed';
  evidence.sessionId = first.result.sessionId;
  evidence.firstRun = { status: first.result.status, eventCount: first.events.length, eventTypes: [...new Set(first.events.map((event) => event.type))], failureReason: first.result.failureReason };
  if (first.result.status !== 'completed') fail(new Error(first.result.error ?? 'First real run failed'));
  if (evidence.checks.write !== 'passed') fail(new Error('The real CLI did not write the expected marker file'));

  const second = await execute(`Confirm multica-smoke.txt exists and reply with ${marker}. Do not change other files.`, first.result.sessionId);
  evidence.checks.resume = second.result.status === 'completed' && second.result.sessionId ? 'passed' : 'failed';
  evidence.continuity = second.result.continuity;
  evidence.secondRun = { status: second.result.status, eventCount: second.events.length, failureReason: second.result.failureReason };
  if (second.result.status !== 'completed') fail(new Error(second.result.error ?? 'Resume run failed'));

  const cancelRawLog = new FileRawLog(path.join(fixture, 'cancel.jsonl'));
  const pending = await adapter.execute({
    runId: crypto.randomUUID(), issueId: crypto.randomUUID(),
    prompt: 'Start a command that sleeps for 30 seconds, then stop when interrupted.',
    instructions: 'Use only this synthetic repository.', model: null, customArgs: [], cwd: repository,
    env: {}, secretValues: [], sessionId: second.result.sessionId, permissionMode: 'isolated-autonomous',
    signal: new AbortController().signal, rawLog: cancelRawLog, maxLineBytes: 262144,
  });
  const cancelEvents = [];
  const consuming = (async () => { for await (const event of pending.events) cancelEvents.push(event); })();
  await Promise.race([pending.ready ?? Promise.resolve(), new Promise((resolve) => setTimeout(resolve, 5000))]);
  evidence.interruptAccepted = (await pending.interrupt()).accepted;
  await pending.stop();
  const cancelResult = await Promise.race([pending.result, new Promise((_, reject) => setTimeout(() => reject(new Error('Cancellation timed out')), 15000))]);
  await consuming;
  await pending.stop();
  await cancelRawLog.close();
  evidence.checks.cancel = ['cancelled', 'failed'].includes(cancelResult.status) ? 'passed' : 'failed';
  evidence.cancelRun = { status: cancelResult.status, eventCount: cancelEvents.length };
  evidence.status = evidence.errors.length === 0 && Object.values(evidence.checks).every((value) => value === 'passed') ? 'passed' : 'failed';
} catch (cause) {
  fail(cause);
  evidence.status = evidence.cliVersion ? 'failed' : 'not-tested';
} finally {
  save();
}
console.log(`Real ${provider} smoke: ${evidence.status}; evidence=${path.join(fixture, 'result.json')}`);
if (evidence.status !== 'passed') process.exitCode = 2;
