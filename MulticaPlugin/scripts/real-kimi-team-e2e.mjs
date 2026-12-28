#!/usr/bin/env node
// Real-provider verification for Multica Team features: real DSH Host + real Kimi CLI (ACP).
// Requires explicit authorization: MULTICA_RUN_REAL_AGENT_SMOKE=1 and --authorize.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { spawnManagedProcess } from '../src/host/agent/process.ts';
import { argValue, checkRealSmokeAuthorization } from './smoke-guard.mjs';
import { dismissOnboarding, dismissPreviewNotice, installPluginBundle } from './e2e-helpers.mjs';

const argv = process.argv.slice(2);
const authorization = checkRealSmokeAuthorization(process.env, argv);
if (!authorization.ok) {
  console.error(authorization.reason);
  process.exit(2);
}
const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const outputRoot = path.join(root, '.cache/e2e/kimi-team');
mkdirSync(outputRoot, { recursive: true });
const home = mkdtempSync(path.join(outputRoot, 'home-'));
const repository = path.join(home, 'fixture-repo');
mkdirSync(repository, { recursive: true });
const MODEL = argValue(argv, '--model') ?? 'kimi-code/k3.2-flash';
const EFFORT = argValue(argv, '--effort') ?? '';
const git = (...args) => {
  const result = spawnSync('git', ['-C', repository, ...args], { encoding: 'utf8', shell: false });
  if (result.status !== 0) throw new Error(result.stderr);
};
git('init');
git('config', 'user.email', 'multica-smoke@example.invalid');
git('config', 'user.name', 'Multica Smoke');
writeFileSync(path.join(repository, 'README.md'), '# Kimi team verification fixture\n');
git('add', 'README.md');
git('commit', '-m', 'Initial fixture');

const manifest = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
const DSH_VERSION = (spawnSync(DSH, ['-V'], { encoding: 'utf8' }).stdout ?? '').trim().split(/\s+/).pop() || 'unknown';
const profileEnv = { ...process.env, DSH_HOME: home };
const init = spawnSync(DSH, ['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config'], { cwd: root, env: profileEnv, encoding: 'utf8', shell: false, maxBuffer: 2 * 1024 * 1024 });
if (init.status !== 0) throw new Error(`DSH profile init failed: ${init.error ?? init.stderr}`);
installPluginBundle({ dsh: DSH, profile: 'multica-dev', bundle: root, env: profileEnv, cwd: root, version: manifest.version });
writeFileSync(path.join(home, 'profiles/multica-dev/cordis.patch.yml'), `# Real Kimi team verification\n- id: multica\n  name: dsh-multica-plugin\n  config:\n    enabledProviders: [kimi]\n    isolatedAutonomy: true\n    allowInPlace: false\n    globalMaxConcurrentRuns: 4\n    runtimeMaxConcurrentRuns: 2\n    agentMaxConcurrentRuns: 1\n`);

let server = null;
let browser = null;
let page = null;
let serverUrl = '';
let serverErrors = '';
let workspaceId = '';
async function startServer() {
  const managed = spawnManagedProcess({ executable: DSH, args: ['--profile', 'multica-dev', '--no-open', '--port', '0'], baseEnv: process.env, env: { DSH_HOME: home }, cwd: home });
  managed.child.stderr.setEncoding('utf8');
  managed.child.stderr.on('data', (chunk) => { serverErrors += chunk; });
  managed.child.stdout.setEncoding('utf8');
  serverUrl = await new Promise((resolve, reject) => {
    let text = '';
    const timer = setTimeout(() => reject(new Error(`DSH startup timed out: ${serverErrors.slice(-800)}`)), 30000);
    managed.child.stdout.on('data', (chunk) => { text += chunk; const match = text.match(/dsh web: (http\S+)/); if (match) { clearTimeout(timer); resolve(match[1]); } });
    managed.done.then(() => { if (!serverUrl) { clearTimeout(timer); reject(new Error(`DSH exited before startup: ${serverErrors.slice(-800)}`)); } });
  });
  server = managed;
}
async function stopServer() {
  if (!server) return;
  const current = server;
  server = null;
  await current.stop();
  await current.done;
}
async function hostCall(action, payload = {}, requestId = crypto.randomUUID()) {
  const result = await page.evaluate(async ({ action, payload, workspaceId, requestId }) => {
    const response = await fetch('/api/multica', {
      method: 'POST', credentials: 'include', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ contractVersion: 1, action, workspaceId: workspaceId || undefined, requestId, payload }),
    });
    const body = await response.json();
    return { status: response.status, body };
  }, { action, payload, workspaceId, requestId });
  if (result.status < 200 || result.status >= 300 || !result.body.ok) throw new Error(`${action} failed: HTTP ${result.status} ${JSON.stringify(result.body.error ?? result.body).slice(0, 400)}`);
  return result.body.result;
}
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const isTerminal = (run) => ['completed', 'failed', 'cancelled'].includes(run.status);
async function waitForRun(runId, predicate, description, timeoutMs = 240000) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    const run = await hostCall('run.get', { id: runId });
    last = run;
    if (predicate(run)) return run;
    await delay(1000);
  }
  throw new Error(`Timed out waiting for ${description}: status=${last?.status} error=${last?.error ?? ''} runId=${runId}`);
}
async function runEvents(runId) {
  try {
    const events = await hostCall('run.events', { runId, afterSequence: 0, limit: 1000 });
    return Array.isArray(events) ? events : [];
  } catch { return []; }
}
function toolSummary(events) {
  const calls = [];
  for (const item of events) {
    const event = item.event ?? item;
    if (event.type === 'tool_use') calls.push(String(event.tool ?? event.name ?? 'tool'));
  }
  return calls;
}
const cases = [];
const artifacts = { conversations: {}, runs: {}, issues: {}, squads: {} };
async function testCase(id, title, fn) {
  const started = Date.now();
  const record = { id, title, status: 'failed', durationMs: 0, evidence: {}, error: null };
  try {
    const evidence = await fn(record);
    record.evidence = evidence ?? {};
    record.status = 'passed';
    console.log(`PASS ${id} ${title} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  } catch (cause) {
    record.status = 'failed';
    record.error = (cause instanceof Error ? cause.message : String(cause)).slice(0, 600);
    console.log(`FAIL ${id} ${title}: ${record.error}`);
  }
  record.durationMs = Date.now() - started;
  cases.push(record);
  writeFileSync(path.join(outputRoot, 'result.json'), `${JSON.stringify({ model: MODEL, effort: EFFORT, dshVersion: DSH_VERSION, cases, artifacts }, null, 2)}\n`);
  return record;
}

const instructions = 'You are a precise verification assistant. Follow the requested reply format exactly and keep replies short.';
const agentDefaults = (name, extra = {}) => ({ name, description: 'Kimi verification agent', instructions, runtimeId: kimiRuntimeId, model: MODEL, reasoningEffort: EFFORT || null, customArgs: [], maxConcurrentTasks: 1, workdirMode: 'worktree', workdirPath: repository, permissionMode: 'isolated-autonomous', ...extra });
let kimiRuntimeId = '';
let runtimeView = null;
let chatAgent = null;
let helperAgent = null;
let leaderAgent = null;
let memberAgent = null;
let extraAgent = null;
let squad = null;
let s3LeaderRunId = null;
let s3MemberRunId = null;

try {
  await startServer();
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
  const workspaces = await hostCall('workspace.list', {});
  workspaceId = workspaces.currentWorkspaceId;

  await testCase('R1', 'Kimi 运行时检测在线', async () => {
    await hostCall('runtime.probe', {});
    const runtimes = await hostCall('runtime.list', {});
    runtimeView = runtimes.find((item) => item.provider === 'kimi') ?? null;
    if (!runtimeView) throw new Error('runtime.list has no kimi runtime');
    kimiRuntimeId = runtimeView.id;
    artifacts.runtime = { id: runtimeView.id, provider: runtimeView.provider, status: runtimeView.status, cliVersion: runtimeView.cliVersion, machineName: runtimeView.machineName };
    if (runtimeView.status !== 'online') throw new Error(`Kimi runtime status is ${runtimeView.status}: ${runtimeView.modelError ?? ''}`);
    if (!runtimeView.cliVersion) throw new Error('Kimi CLI version missing');
    return { status: runtimeView.status, cliVersion: runtimeView.cliVersion };
  });
  if (!kimiRuntimeId) throw new Error('Kimi runtime unavailable; later cases cannot run');

  await testCase('R2', '模型目录包含 kimi-code/k3.2-flash 并记录推理等级可用性', async () => {
    const items = runtimeView.modelCatalogItems ?? [];
    const target = items.find((item) => item.id === MODEL);
    artifacts.modelCatalog = items.map((item) => ({ id: item.id, efforts: (item.efforts ?? []).map((effort) => effort.id) }));
    if (!target) throw new Error(`catalog lacks ${MODEL}; got ${items.map((item) => item.id).join(', ')}`);
    if (EFFORT && !(target.efforts ?? []).some((effort) => effort.id === EFFORT)) throw new Error(`catalog efforts for ${MODEL} lack ${EFFORT}: ${JSON.stringify(target.efforts)}`);
    return { model: MODEL, label: target.label, efforts: target.efforts.map((effort) => effort.id), effortSelectable: target.efforts.length > 0 };
  });

  await testCase('A1', '创建并编辑智能体: 模型与运行时持久化', async () => {
    const created = await hostCall('agent.create', agentDefaults('Kimi Chat Assistant'));
    chatAgent = created.agent;
    if (chatAgent.model !== MODEL || (chatAgent.reasoningEffort ?? null) !== (EFFORT || null)) throw new Error(`created agent model/effort mismatch: ${chatAgent.model}/${chatAgent.reasoningEffort}`);
    if ((chatAgent.reasoningEffort ?? null) !== (EFFORT || null)) throw new Error(`created agent effort mismatch: ${chatAgent.reasoningEffort}`);
    const other = (runtimeView.modelCatalogItems ?? []).find((item) => item.id !== MODEL && item.id.startsWith('kimi-code/'));
    if (other) {
      const moved = await hostCall('agent.update', { id: chatAgent.id, model: other.id });
      if (moved.agent.model !== other.id) throw new Error('update did not persist model');
      chatAgent = (await hostCall('agent.update', { id: chatAgent.id, model: MODEL })).agent;
    }
    const fetched = await hostCall('agent.get', { id: chatAgent.id });
    if (fetched.model !== MODEL || fetched.runtimeId !== kimiRuntimeId) throw new Error('agent.get does not reflect saved model/runtime');
    artifacts.agents = { ...(artifacts.agents ?? {}), chat: chatAgent.id };
    return { agentId: chatAgent.id, model: fetched.model, reasoningEffort: fetched.reasoningEffort, editedModelRoundTrip: Boolean(other) };
  });

  await testCase('A2', '直接对话首轮: 回复含随机标记且生效模型一致', async () => {
    const token = `KIMI-A2-${crypto.randomUUID().slice(0, 8)}`;
    const conversationId = crypto.randomUUID();
    artifacts.conversations.a2 = conversationId;
    const sent = await hostCall('chat.send', { agentId: chatAgent.id, conversationId, text: `Reply with exactly this token and nothing else: ${token}` });
    if (sent.status !== 'queued') throw new Error(`chat.send status ${sent.status} ${sent.reason ?? ''}`);
    const run = await waitForRun(sent.runId, isTerminal, 'A2 chat completion');
    artifacts.runs.a2 = run.id;
    const events = await runEvents(run.id);
    const evidence = { runId: run.id, status: run.status, effectiveModel: run.effectiveModel, effectiveReasoningEffort: run.effectiveReasoningEffort, continuity: run.continuity, output: (run.output ?? '').slice(0, 200), tools: toolSummary(events), eventCount: events.length };
    if (run.status !== 'completed') throw new Error(`run ${run.status}: ${run.error ?? 'no error'}`);
    if (!(run.output ?? '').includes(token)) throw new Error(`output lacks token ${token}: ${JSON.stringify((run.output ?? '').slice(0, 200))}`);
    if (run.effectiveModel !== MODEL) throw new Error(`effectiveModel ${run.effectiveModel} != ${MODEL}`);
    return { ...evidence, token };
  });

  await testCase('A3', '同会话续跑: 第二轮复述首轮标记且 continuity=resumed', async () => {
    const first = artifacts.runs.a2 ? await hostCall('run.get', { id: artifacts.runs.a2 }) : null;
    const token = first?.output?.match(/KIMI-A2-[0-9a-f]{8}/)?.[0];
    if (!token) throw new Error('A2 token unavailable for resume check');
    const sent = await hostCall('chat.send', { agentId: chatAgent.id, conversationId: artifacts.conversations.a2, text: 'Repeat the exact token you replied with in your previous message. Reply with the token only.' });
    if (sent.status !== 'queued') throw new Error(`chat.send status ${sent.status} ${sent.reason ?? ''}`);
    const run = await waitForRun(sent.runId, isTerminal, 'A3 resumed chat');
    artifacts.runs.a3 = run.id;
    const events = await runEvents(run.id);
    const evidence = { runId: run.id, status: run.status, continuity: run.continuity, effectiveModel: run.effectiveModel, output: (run.output ?? '').slice(0, 200), tools: toolSummary(events) };
    if (run.status !== 'completed') throw new Error(`run ${run.status}: ${run.error ?? ''}`);
    if (run.continuity !== 'resumed') throw new Error(`continuity is ${run.continuity}`);
    if (!(run.output ?? '').includes(token)) throw new Error(`output lacks token ${token}`);
    return evidence;
  });

  await testCase('A4', '同会话连发两轮: 顺序完成', async () => {
    const conversationId = crypto.randomUUID();
    const t1 = `KIMI-Q1-${crypto.randomUUID().slice(0, 8)}`;
    const t2 = `KIMI-Q2-${crypto.randomUUID().slice(0, 8)}`;
    const first = await hostCall('chat.send', { agentId: chatAgent.id, conversationId, text: `Reply with exactly: ${t1}` });
    const second = await hostCall('chat.send', { agentId: chatAgent.id, conversationId, text: `Reply with exactly: ${t2}` });
    if (first.status !== 'queued' || second.status !== 'queued') throw new Error(`send statuses ${first.status}/${second.status}`);
    const secondWhileFirstActive = (await hostCall('run.get', { id: second.runId })).status === 'queued';
    const r1 = await waitForRun(first.runId, isTerminal, 'A4 first turn');
    const r2 = await waitForRun(second.runId, isTerminal, 'A4 second turn');
    artifacts.runs.a4 = [r1.id, r2.id];
    artifacts.conversations.a4 = conversationId;
    const evidence = { runIds: [r1.id, r2.id], statuses: [r1.status, r2.status], secondQueuedWhileFirstActive: secondWhileFirstActive, orderPreserved: Date.parse(r2.createdAt) >= Date.parse(r1.createdAt), continuity2: r2.continuity, outputs: [(r1.output ?? '').slice(0, 120), (r2.output ?? '').slice(0, 120)] };
    if (r1.status !== 'completed' || r2.status !== 'completed') throw new Error(`statuses ${r1.status}/${r2.status}: ${r1.error ?? ''} ${r2.error ?? ''}`);
    if (!(r1.output ?? '').includes(t1) || !(r2.output ?? '').includes(t2)) throw new Error('outputs do not match the queued order');
    if (!evidence.orderPreserved) throw new Error('second run was created before the first');
    return evidence;
  });

  await testCase('A5', '运行中取消: 终态 cancelled 且清理确认', async () => {
    const conversationId = crypto.randomUUID();
    const sent = await hostCall('chat.send', { agentId: chatAgent.id, conversationId, text: 'Use your shell tool to run the command: sleep 25. After the command finishes, reply DONE.' });
    if (sent.status !== 'queued') throw new Error(`chat.send status ${sent.status}`);
    const running = await waitForRun(sent.runId, (run) => run.status === 'running', 'A5 running', 120000);
    const cancelled = await hostCall('run.cancel', { id: sent.runId });
    const final = await waitForRun(sent.runId, isTerminal, 'A5 cancellation', 60000);
    artifacts.runs.a5 = final.id;
    artifacts.conversations.a5 = conversationId;
    const evidence = { runId: final.id, statusBeforeCancel: running.status, cancelStatus: cancelled.run?.status, finalStatus: final.status, processCleanupConfirmed: final.processCleanupConfirmed, startedAt: running.startedAt, completedAt: final.completedAt };
    if (final.status !== 'cancelled') throw new Error(`final status ${final.status}: ${final.error ?? ''}`);
    if (final.processCleanupConfirmed !== true) throw new Error(`processCleanupConfirmed=${final.processCleanupConfirmed}`);
    return evidence;
  });

  await testCase('A6', '分派任务: 智能体在 worktree 写入文件并在任务下产生结果评论', async () => {
    const token = `KIMI-A6-${crypto.randomUUID().slice(0, 8)}`;
    const instruction = `Create a file named kimi-a6.txt in the current working directory containing exactly ${token}. Do not modify any other file. Reply with the token.`;
    const created = await hostCall('issue.create', { title: 'Kimi A6 write marker file', description: instruction, assigneeType: 'agent', assigneeId: chatAgent.id });
    const issue = created.issue;
    artifacts.issues.a6 = issue.id;
    let runId = created.runOutcome?.runId ?? null;
    if (!runId) {
      const dispatched = await hostCall('run.dispatch', { issueId: issue.id, assigneeType: 'agent', assigneeId: chatAgent.id, prompt: instruction });
      if (dispatched.status !== 'queued') throw new Error(`dispatch status ${dispatched.status} ${dispatched.reason ?? ''}`);
      runId = dispatched.runId;
    }
    const run = await waitForRun(runId, isTerminal, 'A6 issue run');
    artifacts.runs.a6 = run.id;
    const events = await runEvents(run.id);
    const worktreeFile = path.join(run.workdirPath, 'kimi-a6.txt');
    const fileContent = existsSync(worktreeFile) ? readFileSync(worktreeFile, 'utf8').trim() : null;
    const comments = await hostCall('issue.comments', { issueId: issue.id });
    const list = Array.isArray(comments) ? comments : comments.items ?? comments.comments ?? [];
    const agentComment = list.find((comment) => comment.authorId === chatAgent.id && (comment.content ?? '').includes(token));
    const evidence = { issueId: issue.id, runId: run.id, status: run.status, effectiveModel: run.effectiveModel, workdir: run.workdirPath, fileWritten: fileContent === token, commentPresent: Boolean(agentComment), output: (run.output ?? '').slice(0, 200), tools: toolSummary(events), commentCount: list.length };
    if (run.status !== 'completed') throw new Error(`run ${run.status}: ${run.error ?? ''}`);
    if (fileContent !== token) throw new Error(`worktree file mismatch: ${JSON.stringify(fileContent)} at ${run.workdirPath}`);
    if (!agentComment) throw new Error('completed run did not add an agent comment containing the token');
    return { ...evidence, token };
  });

  await testCase('A7', '复制、归档、恢复智能体: 归档后拒绝发送, 恢复后可对话', async () => {
    const copied = await hostCall('agent.copy', { id: chatAgent.id, name: `Kimi Helper ${crypto.randomUUID().slice(0, 4)}` });
    helperAgent = copied.agent;
    artifacts.agents.helper = helperAgent.id;
    await hostCall('agent.archive', { id: helperAgent.id });
    const conversationId = crypto.randomUUID();
    const blocked = await hostCall('chat.send', { agentId: helperAgent.id, conversationId, text: 'Hello while archived' });
    if (blocked.status !== 'blocked') throw new Error(`archived agent send was not blocked: ${JSON.stringify(blocked).slice(0, 200)}`);
    await hostCall('agent.restore', { id: helperAgent.id });
    const token = `KIMI-A7-${crypto.randomUUID().slice(0, 8)}`;
    const sent = await hostCall('chat.send', { agentId: helperAgent.id, conversationId, text: `Reply with exactly: ${token}` });
    if (sent.status !== 'queued') throw new Error(`restored agent send status ${sent.status} ${sent.reason ?? ''}`);
    const run = await waitForRun(sent.runId, isTerminal, 'A7 restored agent chat');
    artifacts.runs.a7 = run.id;
    const evidence = { archivedSendStatus: blocked.status, archivedSendReason: blocked.reason, restoredSendStatus: sent.status, runId: run.id, status: run.status, output: (run.output ?? '').slice(0, 160) };
    if (run.status !== 'completed' || !(run.output ?? '').includes(token)) throw new Error(`restored chat failed: ${run.status} ${run.error ?? ''}`);
    return evidence;
  });

  await testCase('R3', '运行时绑定: 绑定智能体出现在该运行时下并完成一轮对话', async () => {
    const agents = await hostCall('agent.list', { includeArchived: true });
    const bound = agents.filter((agent) => agent.runtimeId === kimiRuntimeId);
    const chatBound = bound.find((agent) => agent.id === chatAgent.id);
    if (!chatBound) throw new Error('chat agent is not bound to the Kimi runtime');
    const run = await hostCall('run.get', { id: artifacts.runs.a2 });
    if (run.status !== 'completed') throw new Error('bound agent has no completed chat run');
    return { runtimeId: kimiRuntimeId, boundAgentNames: bound.map((agent) => agent.name), completedRunId: run.id, runtimeStatus: runtimeView.status };
  });

  await testCase('S1', '创建小队: 负责人与成员持久化', async () => {
    leaderAgent = (await hostCall('agent.create', agentDefaults('Kimi Squad Leader', { instructions: 'You are the leader of a Multica squad. When asked to delegate, follow the Squad delegation section in your instructions and run the delegate command with your shell tool. Keep replies short.' }))).agent;
    memberAgent = (await hostCall('agent.create', agentDefaults('Kimi Squad Member', { instructions: 'You are a squad member. Follow the delegated prompt exactly and keep replies short.' }))).agent;
    extraAgent = (await hostCall('agent.create', agentDefaults('Kimi Squad Observer', { instructions }))).agent;
    squad = await hostCall('squad.create', { name: 'Kimi Verification Squad', leaderAgentId: leaderAgent.id, memberIds: [leaderAgent.id, memberAgent.id, extraAgent.id] });
    const fetched = await hostCall('squad.get', { id: squad.id });
    artifacts.squads.main = squad.id;
    artifacts.agents = { ...(artifacts.agents ?? {}), leader: leaderAgent.id, member: memberAgent.id, observer: extraAgent.id };
    if (fetched.leaderAgentId !== leaderAgent.id) throw new Error('leader not persisted');
    for (const id of [leaderAgent.id, memberAgent.id, extraAgent.id]) if (!fetched.memberIds.includes(id)) throw new Error(`member ${id} missing`);
    if (fetched.archivedAt) throw new Error('squad unexpectedly archived');
    return { squadId: squad.id, leader: leaderAgent.name, members: fetched.members.map((member) => ({ name: member.name, leader: member.leader })) };
  });

  await testCase('S2', '分派任务给小队: 负责人启动并收到成员名单', async () => {
    const prompt = 'From your squad delegation instructions, read the available members. Reply with the agentId of the available squad member and nothing else. Do not delegate yet.';
    const created = await hostCall('issue.create', { title: 'Kimi S2 leader context', description: prompt, assigneeType: 'squad', assigneeId: squad.id });
    const issue = created.issue;
    artifacts.issues.s2 = issue.id;
    let runId = created.runOutcome?.runId ?? null;
    if (!runId) {
      const dispatched = await hostCall('run.dispatch', { issueId: issue.id, assigneeType: 'squad', assigneeId: squad.id, prompt });
      if (dispatched.status !== 'queued') throw new Error(`dispatch status ${dispatched.status} ${dispatched.reason ?? ''}`);
      runId = dispatched.runId;
    }
    const run = await waitForRun(runId, isTerminal, 'S2 leader run');
    artifacts.runs.s2 = run.id;
    const events = await runEvents(run.id);
    const output = run.output ?? '';
    const evidence = { issueId: issue.id, runId: run.id, agentId: run.agentId, squadId: run.squadId, status: run.status, effectiveModel: run.effectiveModel, output: output.slice(0, 300), tools: toolSummary(events), storedPrompt: run.prompt };
    if (run.agentId !== leaderAgent.id || run.squadId !== squad.id) throw new Error(`run not bound to squad leader: agent=${run.agentId} squad=${run.squadId}`);
    if (run.status !== 'completed') throw new Error(`leader run ${run.status}: ${run.error ?? ''}`);
    const memberIds = [memberAgent.id, extraAgent.id];
    if (!memberIds.some((id) => output.includes(id))) throw new Error(`leader output does not contain any available member agentId: ${JSON.stringify(output.slice(0, 200))}`);
    if (output.includes(leaderAgent.id)) throw new Error('leader listed itself as a delegable member');
    if (run.prompt !== `${issue.title}\n\n${prompt}` && !run.prompt.includes(prompt)) throw new Error('stored prompt was rewritten');
    return evidence;
  });

  await testCase('S3', '真实委派: 负责人调用委派命令, 成员运行被创建并完成', async () => {
    const token = `KIMI-S3-${crypto.randomUUID().slice(0, 8)}`;
    const memberPrompt = `Reply with exactly this token and nothing else: ${token}`;
    const prompts = [
      `Use your shell tool to run the squad.delegate command from your Squad delegation instructions. Delegate to ${memberAgent.name} (agentId ${memberAgent.id}) with the prompt: ${memberPrompt} . The command prints a runId; reply with that runId and nothing else. Do not do the member's work yourself.`,
      `Run the squad.delegate command from your Squad delegation instructions with your shell tool. Delegate to ${memberAgent.name} (agentId ${memberAgent.id}) with the prompt: ${memberPrompt} . Reply with the runId it prints and nothing else.`,
    ];
    const attempts = [];
    let memberRunId = null;
    for (const [index, prompt] of prompts.entries()) {
      const created = await hostCall('issue.create', { title: `Kimi S3 real delegation attempt ${index + 1}`, description: prompt, assigneeType: 'squad', assigneeId: squad.id });
      const issue = created.issue;
      let leaderRunId = created.runOutcome?.runId ?? null;
      if (!leaderRunId) {
        const dispatched = await hostCall('run.dispatch', { issueId: issue.id, assigneeType: 'squad', assigneeId: squad.id, prompt });
        if (dispatched.status !== 'queued') throw new Error(`dispatch status ${dispatched.status} ${dispatched.reason ?? ''}`);
        leaderRunId = dispatched.runId;
      }
      const leaderRun = await waitForRun(leaderRunId, isTerminal, `S3 leader attempt ${index + 1}`, 300000);
      const events = await runEvents(leaderRun.id);
      const runs = await hostCall('run.list', { issueId: issue.id, limit: 50 });
      const memberRunSummary = runs.find((run) => run.agentId === memberAgent.id && run.triggerId === leaderRun.id);
      attempts.push({ attempt: index + 1, issueId: issue.id, leaderRunId: leaderRun.id, leaderStatus: leaderRun.status, leaderError: leaderRun.error, output: (leaderRun.output ?? '').slice(0, 300), tools: toolSummary(events), delegatedRunFound: Boolean(memberRunSummary) });
      if (memberRunSummary) {
        memberRunId = memberRunSummary.id;
        artifacts.issues.s3 = issue.id;
        artifacts.runs.s3 = { leader: leaderRun.id, member: memberRunId, attempts: attempts.map((attempt) => attempt.leaderRunId) };
        break;
      }
      if (leaderRun.status !== 'completed') break;
    }
    const evidence = { issueId: artifacts.issues.s3 ?? null, leaderRunId: attempts.at(-1)?.leaderRunId ?? null, memberRunId, attempts, memberOutput: null, memberTools: [] };
    if (!memberRunId) throw new Error(`leader never delegated after ${attempts.length} attempt(s): ${JSON.stringify(attempts.map((attempt) => ({ status: attempt.leaderStatus, tools: attempt.tools, output: attempt.output }))).slice(0, 500)}`);
    s3LeaderRunId = attempts.at(-1).leaderRunId;
    s3MemberRunId = memberRunId;
    const memberRun = await waitForRun(memberRunId, isTerminal, 'S3 member run', 240000);
    const memberEvents = await runEvents(memberRun.id);
    evidence.memberOutput = (memberRun.output ?? '').slice(0, 200);
    evidence.memberTools = toolSummary(memberEvents);
    evidence.memberStatus = memberRun.status;
    evidence.memberTriggerType = memberRun.triggerType;
    if (memberRun.status !== 'completed' || !(memberRun.output ?? '').includes(token)) throw new Error(`member run failed or output lacks token: ${memberRun.status} ${memberRun.error ?? ''} ${evidence.memberOutput}`);
    return evidence;
  });

  await testCase('S4', '委派结果回写: 成员产出出现在原任务评论中', async () => {
    if (!s3MemberRunId) throw new Error('S3 produced no member run');
    const issueId = artifacts.issues.s3;
    const comments = await hostCall('issue.comments', { issueId });
    const list = Array.isArray(comments) ? comments : comments.items ?? comments.comments ?? [];
    const memberComment = list.find((comment) => comment.authorId === memberAgent.id && (comment.content ?? '').includes('KIMI-S3-'));
    const activities = await hostCall('issue.activity', { issueId });
    const activityList = Array.isArray(activities) ? activities : activities.items ?? activities.activities ?? [];
    const evidence = { issueId, commentCount: list.length, memberComment: memberComment ? { id: memberComment.id, authorId: memberComment.authorId, content: (memberComment.content ?? '').slice(0, 160), sourceRunId: memberComment.sourceRunId ?? null } : null, delegatedActivity: activityList.filter((item) => item.kind === 'squad.delegated').map((item) => item.id) };
    if (!memberComment) throw new Error('no comment authored by the delegated member contains the member output token');
    return evidence;
  });

  await testCase('S5', '负责人归档后分派被阻止且不更换负责人', async () => {
    if (!squad) throw new Error('S1 produced no squad');
    await hostCall('agent.archive', { id: leaderAgent.id });
    const created = await hostCall('issue.create', { title: 'Kimi S5 archived leader', description: 'Should be blocked.', assigneeType: 'squad', assigneeId: squad.id });
    artifacts.issues.s5 = created.issue.id;
    const autoOutcome = created.runOutcome ?? null;
    const before = await hostCall('run.list', { issueId: created.issue.id, limit: 50 });
    const dispatched = await hostCall('run.dispatch', { issueId: created.issue.id, assigneeType: 'squad', assigneeId: squad.id, prompt: 'This must not run' });
    const after = await hostCall('run.list', { issueId: created.issue.id, limit: 50 });
    const fetched = await hostCall('squad.get', { id: squad.id });
    const evidence = { createOutcome: autoOutcome, dispatchStatus: dispatched.status, reason: dispatched.reason ?? null, runsBefore: before.length, runsAfter: after.length, leaderUnchanged: fetched.leaderAgentId === leaderAgent.id, leaderAvailable: fetched.leaderAvailable };
    await hostCall('agent.restore', { id: leaderAgent.id });
    if (dispatched.status !== 'blocked' || dispatched.reason !== 'squad_leader_unavailable') throw new Error(`unexpected dispatch outcome: ${JSON.stringify(evidence)}`);
    if (after.length !== 0) throw new Error('a run was created for the archived leader');
    if (!evidence.leaderUnchanged) throw new Error('leader was replaced');
    return evidence;
  });
} catch (cause) {
  console.error(`Real Kimi team E2E stopped: ${cause instanceof Error ? cause.message : String(cause)}`);
  process.exitCode = 1;
} finally {
  // Best-effort UI screenshots for the report.
  if (page && serverUrl && cases.some((item) => item.id === 'S1' && item.status === 'passed')) {
    try {
      await page.goto(serverUrl, { waitUntil: 'domcontentloaded' });
      await page.reload({ waitUntil: 'domcontentloaded' });
      await dismissPreviewNotice(page);
      await dismissOnboarding(page);
      const entry = page.locator('button[aria-label="Multica"]').first();
      await entry.waitFor({ timeout: 8000 });
      await entry.click();
      await page.locator('section.multica-plugin').waitFor({ state: 'visible', timeout: 8000 });
      await page.locator('.multica-top-nav [data-area="team"]').click();
      await page.locator('.multica-team-list-row').first().waitFor({ timeout: 8000 });
      await page.screenshot({ path: path.join(outputRoot, 'ui-team-agents.png') });
      await page.getByRole('tab', { name: /^(运行时|Runtimes)$/ }).click();
      await page.locator('.multica-runtime-chat-section').waitFor({ timeout: 8000 }).catch(() => {});
      await page.screenshot({ path: path.join(outputRoot, 'ui-team-runtimes.png') });
      await page.getByRole('tab', { name: /^(小队|Squads)$/ }).click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: path.join(outputRoot, 'ui-team-squads.png') });
      artifacts.screenshots = ['ui-team-agents.png', 'ui-team-runtimes.png', 'ui-team-squads.png'];
    } catch (cause) {
      artifacts.screenshotError = String(cause).split('\n')[0].slice(0, 200);
    }
  }
  if (browser) await browser.close().catch(() => {});
  await stopServer().catch(() => {});
  const passed = cases.filter((item) => item.status === 'passed').length;
  const summary = { model: MODEL, effort: EFFORT, cases: cases.map((item) => ({ id: item.id, status: item.status, durationMs: item.durationMs, error: item.error })), passed, failed: cases.length - passed, evidenceDir: home, artifacts };
  writeFileSync(path.join(outputRoot, 'result.json'), `${JSON.stringify({ ...summary, full: cases }, null, 2)}\n`);
  console.log(`Real Kimi team E2E: ${passed}/${cases.length} cases passed. result=${path.join(outputRoot, 'result.json')}`);
  if (passed !== cases.length || cases.length === 0) process.exitCode = 1;
  void serverErrors;
}

