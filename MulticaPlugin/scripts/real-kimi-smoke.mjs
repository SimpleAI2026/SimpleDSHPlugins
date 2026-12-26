#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FileRawLog } from '../src/host/agent/stream.ts';
import { KimiAdapter } from '../src/host/agent/providers/kimi.ts';
import { ProviderRegistry } from '../src/host/agent/providers/registry.ts';
import { redactText } from '../src/host/secrets.ts';
import { argValue, checkRealSmokeAuthorization, createSmokeRepository } from './smoke-guard.mjs';

const argv = process.argv.slice(2);
const authorization = checkRealSmokeAuthorization(process.env, argv);
if (!authorization.ok) {
  console.error(authorization.reason);
  process.exit(2);
}

const secrets = Object.values(process.env).filter((value) => typeof value === 'string' && value.length >= 4);
const evidence = {
  provider: 'kimi',
  status: 'not-tested',
  cliVersion: null,
  model: null,
  effectiveModel: null,
  reasoningEffort: argValue(argv, '--effort') ?? null,
  probe: null,
  checks: {},
  errors: [],
  startedAt: new Date().toISOString(),
};

let fixture = null;
function fail(cause) {
  evidence.errors.push(redactText(cause instanceof Error ? cause.message : String(cause), secrets));
}
function save() {
  if (!fixture) return;
  evidence.completedAt = new Date().toISOString();
  writeFileSync(path.join(fixture, 'result.json'), `${JSON.stringify(evidence, null, 2)}\n`);
}

try {
  fixture = createSmokeRepository('kimi-').fixture;
  const repository = path.join(fixture, 'repository');
  evidence.repository = repository;
  const registry = new ProviderRegistry({ enabledProviders: ['kimi'], environment: process.env });
  const executable = argValue(argv, '--executable') ?? process.env.MULTICA_KIMI_PATH ?? registry.executable('kimi');
  if (!executable) {
    evidence.status = 'not-tested';
    evidence.checks.probe = 'not-tested';
    throw new Error('kimi CLI was not found');
  }
  const adapter = new KimiAdapter(executable, { discoveryTimeoutMs: 30000, startupTimeoutMs: 30000 });
  const probe = await adapter.probe(executable);
  evidence.cliVersion = probe.version;
  evidence.probe = { status: probe.status, capabilities: probe.capabilities, modelCount: probe.models.length, error: probe.modelError ?? null };
  evidence.checks.probe = probe.status === 'online' ? 'passed' : 'failed';
  if (probe.status !== 'online') throw new Error(probe.modelError ?? 'kimi ACP probe failed');

  const catalog = await adapter.models({ executablePath: executable });
  evidence.catalog = { status: catalog.status, count: catalog.items.length, error: catalog.error ?? null };
  evidence.checks.modelCatalog = catalog.status === 'ready' ? 'passed' : catalog.status === 'empty' ? 'failed' : 'not-tested';
  const requestedModel = argValue(argv, '--model') ?? catalog.items.find((item) => item.isDefault)?.id ?? catalog.items[0]?.id ?? null;
  evidence.model = requestedModel;
  const effort = evidence.reasoningEffort;

  async function runOnce(prompt, sessionId = null) {
    const runId = crypto.randomUUID();
    const rawLog = new FileRawLog(path.join(fixture, `${runId}.jsonl`));
    const controller = new AbortController();
    const execution = await adapter.execute({
      runId,
      issueId: crypto.randomUUID(),
      prompt,
      instructions: 'Work only inside the given synthetic repository. Do not install dependencies or touch paths outside it.',
      model: requestedModel,
      reasoningEffort: effort,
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
      return { result, events };
    } finally {
      await execution.stop();
      await rawLog.close();
    }
  }

  const marker = `multica-kimi-${crypto.randomUUID()}`;
  const first = await runOnce(`Create kimi-smoke.txt containing exactly ${marker}. Then reply with ${marker}.`);
  const deltaMessages = first.events.filter((event) => event.type === 'message' && event.delta);
  evidence.firstRun = { status: first.result.status, eventCount: first.events.length, deltaMessages: deltaMessages.length, failureReason: first.result.failureReason, continuity: first.result.continuity };
  evidence.effectiveModel = first.result.effectiveModel ?? null;
  evidence.checks.write = first.result.status === 'completed' && existsSync(path.join(repository, 'kimi-smoke.txt')) && readFileSync(path.join(repository, 'kimi-smoke.txt'), 'utf8').includes(marker) ? 'passed' : 'failed';
  evidence.checks.stream = deltaMessages.length > 0 ? 'passed' : 'failed';
  if (requestedModel) {
    evidence.checks.modelSelection = first.result.status === 'completed' && first.result.effectiveModel === requestedModel ? 'passed' : 'failed';
  } else evidence.checks.modelSelection = 'not-tested';
  evidence.sessionId = first.result.sessionId;
  if (first.result.error) fail(new Error(first.result.error));

  if (first.result.sessionId) {
    const second = await runOnce(`Read kimi-smoke.txt and reply with its exact content. Do not modify files.`, first.result.sessionId);
    evidence.checks.resume = second.result.status === 'completed' && second.result.continuity === 'resumed' ? 'passed' : 'failed';
    evidence.continuity = second.result.continuity;
    evidence.secondRun = { status: second.result.status, failureReason: second.result.failureReason, error: second.result.error };
  } else {
    evidence.checks.resume = 'not-tested';
  }

  const cancelLog = new FileRawLog(path.join(fixture, 'cancel.jsonl'));
  const pending = await adapter.execute({
    runId: crypto.randomUUID(), issueId: crypto.randomUUID(),
    prompt: 'Run a shell command that sleeps for 30 seconds, then stop when interrupted.',
    instructions: 'Work only in this repository.', model: requestedModel, reasoningEffort: null, customArgs: [],
    cwd: repository, env: {}, secretValues: [], sessionId: null, permissionMode: 'isolated-autonomous',
    signal: new AbortController().signal, rawLog: cancelLog, maxLineBytes: 262144,
  });
  const cancelEvents = [];
  const consuming = (async () => { for await (const event of pending.events) cancelEvents.push(event); })();
  await new Promise((resolve) => setTimeout(resolve, 2500));
  const interruptReceipt = await pending.interrupt();
  await pending.stop();
  const cancelResult = await Promise.race([
    pending.result,
    new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error('Cancellation result timed out')), 15000); timer.unref?.(); }),
  ]);
  await consuming;
  await cancelLog.close();
  evidence.checks.cancel = cancelResult.status === 'cancelled' ? 'passed' : 'failed';
  evidence.cancelRun = { status: cancelResult.status, interruptAccepted: interruptReceipt.accepted, eventCount: cancelEvents.length };

  const failedChecks = Object.values(evidence.checks).filter((value) => value === 'failed').length;
  const notTestedChecks = Object.values(evidence.checks).filter((value) => value === 'not-tested').length;
  evidence.status = failedChecks || evidence.errors.length ? 'failed' : notTestedChecks ? 'not-tested' : 'passed';
} catch (cause) {
  fail(cause);
  if (evidence.status !== 'failed') evidence.status = evidence.checks.probe === 'failed' ? 'failed' : 'not-tested';
  if (evidence.checks.probe === 'failed') evidence.status = 'failed';
} finally {
  save();
}

console.log(`Real kimi smoke: ${evidence.status}; evidence=${fixture ? path.join(fixture, 'result.json') : 'unwritten'}`);
if (evidence.status !== 'passed') process.exitCode = 2;
