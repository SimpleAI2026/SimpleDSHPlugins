import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { AgentBridgeServer } from '../src/host/agent/bridge/server.ts';
import { AgentBridgeService } from '../src/host/agent/bridge/service.ts';
import { bridgeCommandPath, ensureBridgeCommand } from '../src/host/agent/bridge/command.ts';
import { AgentSupervisor } from '../src/host/agent/supervisor.ts';
import { RunPermissionService } from '../src/host/agent/permissions.ts';
import { buildSquadLeaderContext, shellQuote } from '../src/host/agent/squad-context.ts';
import { SquadService } from '../src/host/modules/team/squad-service.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import type { RunView } from '../src/host/modules/run/repository.ts';
import type { ProviderExecutionInput } from '../src/host/agent/providers/types.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const BRIDGE_CLI = fileURLToPath(new URL('../src/host/agent/bridge/cli.ts', import.meta.url));

test('squad leader context lists available members, truncates long text and stays absent without members', () => {
  assert.equal(buildSquadLeaderContext({ squadName: 'Delivery', issueId: 'i', issueIdentifier: 'MUL-1', members: [], delegateCommand: '/x/bin/dsh-multica-bridge' }), null);
  const long = `Line one\n${'word '.repeat(120)}`;
  const context = buildSquadLeaderContext({
    squadName: 'Delivery  squad', issueId: '11111111-1111-4111-8111-111111111111', issueIdentifier: 'MUL-7',
    members: [{ id: '22222222-2222-4222-8222-222222222222', name: 'Reviewer', description: long }],
    delegateCommand: "/Applications/My Plugins/bin/dsh-multica-bridge",
  });
  assert.ok(context);
  assert.match(context, /Delivery squad/);
  assert.match(context, /MUL-7/);
  assert.match(context, /Reviewer \(agentId: 22222222-2222-4222-8222-222222222222\): Line one word/);
  assert.ok(!context.includes('word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word word'), 'long descriptions are bounded');
  assert.ok(context.includes(shellQuote('/Applications/My Plugins/bin/dsh-multica-bridge')), 'command path is shell-quoted');
  assert.match(context, /squad\.delegate/);
  assert.ok(!context.includes('\nLine one'), 'description newlines are collapsed');
});

test('bridge launcher is generated under stateDir/bin and quotes paths', (t) => {
  const dir = mkdtempSync(path.join(process.cwd(), '.cache', 'bridge-command-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const posix = ensureBridgeCommand({ stateDir: dir, cliPath: "/tmp/My Plugins/it's/cli.js", execPath: '/usr/local/bin/node', platform: 'linux' });
  assert.equal(posix, bridgeCommandPath(dir, 'linux'));
  assert.equal(statSync(posix).mode & 0o111, 0o111, 'launcher is executable');
  const script = readFileSync(posix, 'utf8');
  assert.match(script, /^#!\/bin\/sh\nELECTRON_RUN_AS_NODE=1 exec/);
  assert.ok(script.includes(`'/tmp/My Plugins/it'\\''s/cli.js'`));
  assert.ok(script.includes(`'${'/usr/local/bin/node'}'`));
  const windows = ensureBridgeCommand({ stateDir: dir, cliPath: 'C:\\Plugins\\cli.js', execPath: 'C:\\Program Files\\node.exe', platform: 'win32' });
  assert.ok(windows.endsWith('dsh-multica-bridge.cmd'));
  assert.match(readFileSync(windows, 'utf8'), /ELECTRON_RUN_AS_NODE=1/);
});

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  fixture.raw.prepare('UPDATE agents SET instructions=?, permission_mode=? WHERE id=?').run('Base leader instructions', 'default', fixture.agentId);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => process.cwd(), allowInPlace: false, isolatedAutonomy: true,
  });
  const squads = new SquadService(fixture.db);
  const now = new Date().toISOString();
  const insertAgent = (name: string, description: string, archived: boolean) => {
    const id = crypto.randomUUID();
    fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,description,runtime_id,model,workdir_mode,permission_mode,archived_at,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(id, fixture.workspace.id, fixture.owner.id, name, description, fixture.runtimeId, 'model-x', 'worktree', 'default', archived ? now : null, now, now);
    return id;
  };
  return { ...fixture, runs, squads, memberId: insertAgent('Reviewer', 'Reviews API changes', false), archivedId: insertAgent('Retired', 'Old member', true) };
}

async function issueAndRun(fixture: ReturnType<typeof setup>, squadId: string) {
  const issue = (await fixture.issues.create(fixture.workspace.id, { title: 'Squad task', assigneeType: 'squad', assigneeId: squadId, requestId: crypto.randomUUID() })).issue;
  return { issue, squadId };
}

async function executeWithCapture(fixture: ReturnType<typeof setup>, runId: string) {
  const run = fixture.runs.get(fixture.workspace.id, runId)!;
  await fixture.runs.transition(fixture.workspace.id, runId, 'dispatched', { lease: crypto.randomUUID() });
  const captured: ProviderExecutionInput[] = [];
  const workdirs = {
    prepare: async (value: RunView) => ({ runId: value.id, workspaceId: value.workspaceId, originalPath: process.cwd(), actualPath: process.cwd(), mode: 'worktree' as const, baseCommit: null, branch: null, authorized: false }),
    existing: () => ({ mode: 'worktree' }), summarize: async () => ({ filesChanged: 0, additions: 0, deletions: 0, untrackedFiles: 0 }), release: () => undefined,
  };
  const permissions = new RunPermissionService(fixture.db, fixture.runs, { allowInPlace: false, isolatedAutonomy: true, confirm: async () => false });
  const supervisor = new AgentSupervisor(fixture.db, fixture.runs, workdirs as any, permissions, {
    stateDir: fixture.stateDir, eventMaxBytes: 4096, rawLogMaxBytes: 65536, bridgeCliPath: BRIDGE_CLI,
    resolveAdapter: () => ({ id: 'claude', execute: async (input: ProviderExecutionInput) => {
      captured.push(input);
      return { pid: 4321, processStartedAt: new Date().toISOString(), events: (async function* () { yield { type: 'message' as const, content: 'done', delta: false }; })(),
        result: Promise.resolve({ status: 'completed' as const, output: 'done', error: null, durationMs: 1, sessionId: 'S1', continuity: 'new' as const, failureReason: null, retryable: false, usage: {} }),
        steer: async () => ({ accepted: false }), interrupt: async () => ({ accepted: true }), stop: async () => ({ confirmed: true, diagnostics: [] }) };
    } }) as any,
    loadSecrets: async () => ({}),
  });
  await supervisor.execute(run);
  assert.ok(captured[0], 'provider received the execution input');
  return captured[0];
}

test('only the squad leader receives member list and delegate command; stored prompt is unchanged', async (t) => {
  const fixture = setup(t);
  const squad = await fixture.squads.create(fixture.workspace.id, { name: 'Delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, fixture.memberId], requestId: crypto.randomUUID() });
  fixture.raw.prepare('INSERT INTO squad_members (squad_id,agent_id,created_at) VALUES (?,?,?)').run(squad.id, fixture.archivedId, new Date().toISOString());
  const { issue } = await issueAndRun(fixture, squad.id);
  const dispatched = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'squad', assigneeId: squad.id, triggerType: 'assigned', prompt: 'Original task text' });
  assert.equal(dispatched.status, 'queued');
  const leaderInput = await executeWithCapture(fixture, dispatched.runId!);
  assert.ok(leaderInput.instructions.startsWith('Base leader instructions\n\n## Squad delegation'));
  assert.match(leaderInput.instructions, new RegExp(`Reviewer \\(agentId: ${fixture.memberId}\\): Reviews API changes`));
  assert.ok(!leaderInput.instructions.includes(fixture.archivedId), 'archived members are not offered');
  assert.ok(leaderInput.instructions.includes(path.join(fixture.stateDir, 'bin', 'dsh-multica-bridge')), 'generated launcher path is embedded');
  assert.ok(existsSync(path.join(fixture.stateDir, 'bin', 'dsh-multica-bridge')));
  assert.equal(leaderInput.prompt, 'Original task text');
  assert.equal(fixture.runs.get(fixture.workspace.id, dispatched.runId!)?.prompt, 'Original task text');

  const delegated = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.memberId, squadId: squad.id, allowConcurrent: true, triggerType: 'comment', triggerId: dispatched.runId, prompt: 'Review it' });
  assert.equal(delegated.status, 'queued');
  const memberInput = await executeWithCapture(fixture, delegated.runId!);
  assert.ok(!memberInput.instructions.includes('## Squad delegation'), 'delegated members do not get delegation instructions');

  const chatRunId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO runs (id,workspace_id,issue_id,agent_id,runtime_id,squad_id,status,trigger_type,trigger_id,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at)
    VALUES (?,?,NULL,?,?,?,'queued','chat',?,'Hello','worktree',?,'isolated-autonomous',?,?)`).run(chatRunId, fixture.workspace.id, fixture.agentId, fixture.runtimeId, squad.id, crypto.randomUUID(), process.cwd(), now, now);
  const chatInput = await executeWithCapture(fixture, chatRunId);
  assert.ok(!chatInput.instructions.includes('## Squad delegation'), 'direct chat never gets squad context');
});

test('generated launcher delegates through the real bridge socket without Multica on PATH', async (t) => {
  const fixture = setup(t);
  const squad = await fixture.squads.create(fixture.workspace.id, { name: 'Delivery', leaderAgentId: fixture.agentId, memberIds: [fixture.agentId, fixture.memberId], requestId: crypto.randomUUID() });
  const { issue } = await issueAndRun(fixture, squad.id);
  const dispatched = fixture.runs.dispatch({ workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'squad', assigneeId: squad.id, triggerType: 'assigned', prompt: 'Delegate please' });
  await fixture.runs.transition(fixture.workspace.id, dispatched.runId!, 'dispatched', { lease: 'leader-lease' });
  await fixture.runs.transition(fixture.workspace.id, dispatched.runId!, 'running');
  const service = new AgentBridgeService(fixture.db, { workspaces: fixture.workspaces, issues: fixture.issues, comments: fixture.comments, runs: fixture.runs });
  const server = new AgentBridgeServer(fixture.stateDir, fixture.runs, service);
  t.after(() => server.stopAll());
  const credentials = await server.start(dispatched.runId!);
  const command = ensureBridgeCommand({ stateDir: fixture.stateDir, cliPath: BRIDGE_CLI });
  const env = { PATH: '/usr/bin:/bin', HOME: fixture.stateDir, DSH_MULTICA_BRIDGE_SOCKET: credentials.socketPath, DSH_MULTICA_BRIDGE_TOKEN: credentials.token, DSH_MULTICA_RUN_ID: dispatched.runId!, DSH_MULTICA_WORKSPACE_ID: fixture.workspace.id };
  const run = (agentId: string, prompt: string) => new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve, reject) => {
    const child = spawn(command, ['squad.delegate', JSON.stringify({ issueId: issue.id, agentId, prompt })], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => { stdout += chunk; });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => { stderr += chunk; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); reject(new Error('delegate command timed out')); }, 20000);
    child.on('error', (error) => { clearTimeout(timer); reject(error); });
    child.on('close', (status) => { clearTimeout(timer); resolve({ status, stdout, stderr }); });
  });
  const ok = await run(fixture.memberId, 'Review API changes');
  assert.equal(ok.status, 0, ok.stderr);
  const result = JSON.parse(ok.stdout) as { runId: string; agentId: string };
  assert.equal(result.agentId, fixture.memberId);
  const delegated = fixture.runs.get(fixture.workspace.id, result.runId)!;
  assert.equal(delegated.agentId, fixture.memberId);
  assert.equal(delegated.squadId, squad.id);
  assert.equal(delegated.issueId, issue.id);
  assert.equal(delegated.triggerType, 'comment');
  assert.equal(delegated.triggerId, dispatched.runId);
  assert.equal(delegated.prompt, 'Review API changes');
  assert.equal((fixture.raw.prepare(`SELECT count(*) AS count FROM agent_audit WHERE run_id=? AND action='bridge.squad.delegate'`).get(dispatched.runId!) as { count: number }).count, 1);

  const outsiderId = crypto.randomUUID();
  const now = new Date().toISOString();
  fixture.raw.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?)`)
    .run(outsiderId, fixture.workspace.id, fixture.owner.id, 'Outsider', fixture.runtimeId, 'worktree', 'default', now, now);
  const before = Number((fixture.raw.prepare('SELECT count(*) AS count FROM runs').get() as { count: number }).count);
  const rejected = await run(outsiderId, 'Should fail');
  assert.notEqual(rejected.status, 0);
  assert.match(rejected.stderr, /does not belong to this Squad/);
  assert.equal(Number((fixture.raw.prepare('SELECT count(*) AS count FROM runs').get() as { count: number }).count), before);
});
