#!/usr/bin/env node
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { FileRawLog } from '../src/host/agent/stream.ts';
import { DshAdapter } from '../src/host/agent/providers/dsh.ts';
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
  provider: 'dsh',
  status: 'not-tested',
  cliVersion: null,
  profile: 'multica',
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
  const registry = new ProviderRegistry({ enabledProviders: ['dsh'], environment: process.env });
  const executable = argValue(argv, '--executable') ?? process.env.MULTICA_DSH_PATH ?? registry.executable('dsh');
  if (!executable) {
    evidence.checks.probe = 'not-tested';
    throw new Error('dsh CLI was not found; real DeepSeek runtime smoke cannot run');
  }
  fixture = createSmokeRepository('dsh-').fixture;
  const repository = path.join(fixture, 'repository');
  evidence.repository = repository;
  const dshHome = argValue(argv, '--dsh-home') ?? process.env.DSH_HOME;
  const adapter = new DshAdapter(executable, { baseEnv: process.env, ...(dshHome ? { dshHome } : {}), probeTimeoutMs: 30000, modelsTimeoutMs: 30000 });

  const probe = await adapter.probe(executable);
  evidence.cliVersion = probe.version;
  evidence.probe = { status: probe.status, profileVerdict: probe.profileVerdict ?? null, capabilities: probe.capabilities, modelCount: probe.models.length, error: probe.modelError ?? null };
  if (probe.status !== 'online') {
    evidence.checks.probe = probe.profileVerdict === 'missing-profile' || probe.profileVerdict === 'needs-migration' ? 'not-tested' : 'failed';
    evidence.status = evidence.checks.probe === 'not-tested' ? 'not-tested' : 'failed';
    if (evidence.status === 'failed') {
      fail(new Error(probe.modelError ?? 'dsh profile probe failed'));
    } else {
      evidence.skipReason = probe.modelError ?? 'dsh multica profile is not installed; install an explicit reviewed bundle first';
    }
    throw new Error(probe.modelError ?? 'dsh multica profile is not ready');
  }
  evidence.checks.probe = 'passed';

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

  const marker = `multica-dsh-${crypto.randomUUID()}`;
  const first = await runOnce(`Create dsh-smoke.txt containing exactly ${marker}. Then reply with ${marker}.`);
  const deltaMessages = first.events.filter((event) => event.type === 'message' && event.delta);
  evidence.firstRun = { status: first.result.status, eventCount: first.events.length, deltaMessages: deltaMessages.length, failureReason: first.result.failureReason, continuity: first.result.continuity };
  evidence.effectiveModel = first.result.effectiveModel ?? null;
  evidence.checks.write = first.result.status === 'completed' && existsSync(path.join(repository, 'dsh-smoke.txt')) && readFileSync(path.join(repository, 'dsh-smoke.txt'), 'utf8').includes(marker) ? 'passed' : 'failed';
  evidence.checks.stream = deltaMessages.length > 0 ? 'passed' : 'failed';
  evidence.checks.modelSelection = requestedModel && first.result.status === 'completed' && (first.result.effectiveModel === requestedModel || Object.keys(first.result.usage).includes(requestedModel)) ? 'passed' : requestedModel ? 'failed' : 'not-tested';
  evidence.sessionId = first.result.sessionId;
  if (first.result.error) fail(new Error(first.result.error));

  if (first.result.sessionId) {
    const second = await runOnce('Read dsh-smoke.txt and reply with its exact content. Do not modify files.', first.result.sessionId);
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
  if (evidence.status === 'not-tested' && evidence.skipReason) {
    // Missing profile / explicit non-tested precondition: keep explanatory text out of errors.
  } else if (evidence.status === 'not-tested' && !evidence.checks.probe) {
    evidence.checks.probe = 'not-tested';
    evidence.skipReason = cause instanceof Error ? cause.message : String(cause);
  } else {
    fail(cause);
  }
  if (evidence.checks.probe === 'failed') evidence.status = 'failed';
} finally {
  save();
}

console.log(`Real dsh smoke: ${evidence.status}; evidence=${fixture ? path.join(fixture, 'result.json') : 'unwritten'}`);
if (evidence.status !== 'passed') process.exitCode = 2;
