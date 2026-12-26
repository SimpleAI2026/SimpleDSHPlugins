import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { JobHooks, JobSpec } from '@deepseek-ai/dsh-jobs';
import type { ToolRunContext } from '@deepseek-ai/dsh-tools';
import { JobProjectionService } from '../src/host/jobs.ts';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces,
    issues: fixture.issues,
    inbox: fixture.inbox,
    comments: fixture.comments,
    defaultWorkdir: () => process.cwd(),
    allowInPlace: false,
    isolatedAutonomy: true,
  });
  const specs: Array<{ spec: JobSpec; hooks: JobHooks; id: string }> = [];
  const jobs = {
    start(spec: JobSpec) {
      const id = `multica-run-${specs.length + 1}`;
      const hooks = spec.run({ id, append: () => undefined, updateProgress: () => undefined } as any);
      specs.push({ spec, hooks, id });
      return id;
    },
  };
  const ctx = { get: (name: string) => name === 'jobs' ? jobs : undefined } as unknown as Context;
  const projection = new JobProjectionService(ctx, runs, { pollMs: 2 });
  const exec = {
    callId: 'call-1', rootCallId: 'call-1', agent: { id: 'session-1' }, signal: new AbortController().signal,
    deferContext: () => undefined, concludeTurn: () => undefined,
  } as unknown as ToolRunContext;
  return { ...fixture, runs, specs, projection, exec };
}

async function issueRun(fixture: ReturnType<typeof setup>, title: string) {
  const issue = (await fixture.issues.create(fixture.workspace.id, { title, assigneeType: 'agent', assigneeId: fixture.agentId, suppressDispatch: true, requestId: crypto.randomUUID() })).issue;
  const result = fixture.runs.dispatch({
    workspaceId: fixture.workspace.id, issueId: issue.id, assigneeType: 'agent', assigneeId: fixture.agentId, triggerType: 'manual', prompt: title,
  });
  return { issue, runId: result.runId! };
}

test('job projection is optional, deduplicated and maps Run cancellation and completion', async (t) => {
  const fixture = setup(t);
  const first = await issueRun(fixture, 'Projected cancel');
  const jobId = fixture.projection.project(fixture.workspace.id, first.runId, fixture.exec);
  assert.equal(jobId, 'multica-run-1');
  assert.equal(fixture.projection.project(fixture.workspace.id, first.runId, fixture.exec), jobId);
  assert.equal(fixture.specs.length, 1);
  assert.equal(fixture.specs[0]!.spec.owner, 'session-1');
  assert.deepEqual(fixture.specs[0]!.spec.toolCall, { callId: 'call-1', rootCallId: 'call-1' });
  fixture.specs[0]!.hooks.cancel('test cancellation');
  assert.equal((await fixture.specs[0]!.hooks.done).status, 'killed');
  assert.equal(fixture.runs.get(fixture.workspace.id, first.runId)!.status, 'cancelled');

  const second = await issueRun(fixture, 'Projected completion');
  await fixture.runs.transition(fixture.workspace.id, second.runId, 'dispatched', { lease: 'job-lease' });
  await fixture.runs.transition(fixture.workspace.id, second.runId, 'running');
  const secondJobId = fixture.projection.project(fixture.workspace.id, second.runId, fixture.exec);
  await fixture.runs.finalize(fixture.workspace.id, second.runId, { status: 'completed', output: 'Done' });
  assert.equal((await fixture.specs[1]!.hooks.done).status, 'completed');
  assert.equal(secondJobId, 'multica-run-2');
  fixture.projection.stop();
  const unavailable = new JobProjectionService({ get: () => undefined } as unknown as Context, fixture.runs);
  const third = await issueRun(fixture, 'No job service');
  assert.equal(unavailable.project(fixture.workspace.id, third.runId, fixture.exec), null);
  assert.equal(fixture.runs.get(fixture.workspace.id, third.runId)!.status, 'queued');
});

test('SQLite recovery does not depend on a job registry and stopping projection does not cancel Runs', async (t) => {
  const fixture = setup(t);
  const queued = await issueRun(fixture, 'Queued recovery');
  const running = await issueRun(fixture, 'Running recovery');
  await fixture.runs.transition(fixture.workspace.id, running.runId, 'dispatched', { lease: 'recovery-lease' });
  await fixture.runs.transition(fixture.workspace.id, running.runId, 'running');
  fixture.projection.project(fixture.workspace.id, queued.runId, fixture.exec);
  fixture.projection.stop();
  assert.equal((await fixture.specs[0]!.hooks.done).status, 'killed');
  assert.equal(fixture.runs.get(fixture.workspace.id, queued.runId)!.status, 'queued');

  const recovered = await fixture.runs.recover(fixture.workspace.id);
  assert.deepEqual(recovered.recovered, [running.runId]);
  assert.equal(fixture.runs.get(fixture.workspace.id, queued.runId)!.status, 'queued');
  assert.equal(fixture.runs.get(fixture.workspace.id, running.runId)!.failureReason, 'runtime_recovery');
});
