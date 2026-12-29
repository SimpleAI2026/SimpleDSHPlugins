import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { RunService } from '../src/host/modules/run/service.ts';
import { createInboxFixture } from './inbox-fixture.ts';

async function setup(t: TestContext) {
  const fixture = createInboxFixture(t);
  const runs = new RunService(fixture.db, {
    workspaces: fixture.workspaces, issues: fixture.issues, inbox: fixture.inbox, comments: fixture.comments,
    defaultWorkdir: () => '/tmp/multica-attention', allowInPlace: true, isolatedAutonomy: true,
  });
  const ws = fixture.workspace.id;
  let clock = Date.parse('2026-01-01T00:00:00.000Z');
  const issue = async (title: string, status = 'todo') => {
    const created = await fixture.issue(title);
    clock += 1000;
    fixture.raw.prepare('UPDATE issues SET status=?,updated_at=? WHERE id=?').run(status, new Date(clock).toISOString(), created.id);
    return created;
  };
  const run = (issueId: string, status: string, extra: { started?: boolean; reason?: string } = {}) => {
    const id = fixture.run(issueId, status);
    clock += 1000;
    const at = new Date(clock).toISOString();
    fixture.raw.prepare('UPDATE runs SET created_at=?,started_at=?,failure_reason=? WHERE id=?')
      .run(at, extra.started === false ? null : at, extra.reason ?? null, id);
    return id;
  };
  const list = (filter: Record<string, unknown> = {}) => fixture.issues.list(ws, { sort: 'attention', ...filter });
  return { ...fixture, ws, runs, createIssue: issue, addRun: run, list };
}

const grouped = (page: { items: Array<{ title: string; attentionGroup?: string }> }) => page.items.map((item) => `${item.attentionGroup}:${item.title}`);

test('issues are grouped by what needs the user, each exactly once and in priority order', async (t) => {
  const fixture = await setup(t);
  await fixture.createIssue('done', 'done');
  await fixture.createIssue('plain', 'todo');
  await fixture.createIssue('review', 'in_review');
  await fixture.createIssue('stuck', 'blocked');
  const running = await fixture.createIssue('running', 'in_progress');
  fixture.addRun(running.id, 'running');
  const failed = await fixture.createIssue('failed', 'todo');
  fixture.addRun(failed.id, 'failed');
  const skipped = await fixture.createIssue('failed then skipped follow-up', 'todo');
  fixture.addRun(skipped.id, 'failed');
  fixture.addRun(skipped.id, 'cancelled', { started: false, reason: 'source_run_failed' });
  const retrying = await fixture.createIssue('retrying', 'in_progress');
  fixture.addRun(retrying.id, 'failed');
  fixture.addRun(retrying.id, 'queued', { started: false });
  const recovered = await fixture.createIssue('failed then succeeded', 'in_progress');
  fixture.addRun(recovered.id, 'failed');
  fixture.addRun(recovered.id, 'completed');
  const closedFailure = await fixture.createIssue('cancelled after failure', 'cancelled');
  fixture.addRun(closedFailure.id, 'failed');
  const waiting = await fixture.createIssue('waits for another', 'todo');
  const blocker = await fixture.createIssue('the other', 'todo');
  await fixture.issues.addBlocker(fixture.ws, waiting.id, blocker.id, 'block-1');

  const page = fixture.list();
  const byGroup = (name: string) => page.items.filter((item) => item.attentionGroup === name).map((item) => item.title).sort();
  assert.deepEqual(byGroup('needs_you'), ['failed', 'failed then skipped follow-up', 'review', 'stuck', 'waits for another']);
  assert.deepEqual(byGroup('active'), ['retrying', 'running']);
  assert.deepEqual(byGroup('other'), ['failed then succeeded', 'plain', 'the other']);
  assert.deepEqual(byGroup('closed'), ['cancelled after failure', 'done']);
  const order = page.items.map((item) => item.attentionGroup);
  assert.deepEqual(order, [...order].sort((a, b) => ['needs_you', 'active', 'other', 'closed'].indexOf(a!) - ['needs_you', 'active', 'other', 'closed'].indexOf(b!)));
  assert.deepEqual(page.groups, { needs_you: 5, active: 2, other: 3, closed: 2 });
  assert.equal(new Set(page.items.map((item) => item.id)).size, page.total);
});

test('an old issue waiting for review is on the first page and counts cover every page', async (t) => {
  const fixture = await setup(t);
  await fixture.createIssue('old review', 'in_review');
  for (let index = 0; index < 5; index += 1) await fixture.createIssue(`newer ${index}`);
  const first = fixture.list({ limit: 2 });
  assert.equal(grouped(first)[0], 'needs_you:old review');
  assert.deepEqual(first.groups, { needs_you: 1, active: 0, other: 5, closed: 0 });
  const second = fixture.list({ limit: 2, cursor: first.nextCursor! });
  assert.equal(second.items.length, 2);
  assert.equal(second.items.some((item) => first.items.some((other) => other.id === item.id)), false);
  assert.equal(fixture.issues.list(fixture.ws, {}).items[0]!.title, 'newer 4', 'the default order is unchanged');
  assert.equal(fixture.issues.list(fixture.ws, {}).groups, undefined);
});

test('an exact identifier is the first search result', async (t) => {
  const fixture = await setup(t);
  for (let index = 0; index < 12; index += 1) await fixture.createIssue(`task ${index}`);
  assert.equal(fixture.issues.list(fixture.ws, { query: 'mul-1' }).items[0]!.identifier, 'MUL-1');
});

test('lists carry a redacted one-line activity for running work and totals for finished work, without per-row queries', async (t) => {
  const fixture = await setup(t);
  const issues: Array<{ issue: { id: string }; runId: string }> = [];
  for (let index = 0; index < 6; index += 1) {
    const created = await fixture.createIssue(`busy ${index}`, 'in_progress');
    const runId = fixture.addRun(created.id, 'running');
    await fixture.runs.appendEvent(fixture.ws, runId, 'claude', 'tool_use', { type: 'tool_use', callId: 'a', tool: 'Read', input: { file_path: 'old.ts' } });
    await fixture.runs.appendEvent(fixture.ws, runId, 'claude', 'tool_use', { type: 'tool_use', callId: 'b', tool: 'Bash', input: { command: `pnpm test\n  --token sk-synthetic-secret ${'x'.repeat(400)}` } }, { secrets: ['sk-synthetic-secret'] });
    await fixture.runs.appendEvent(fixture.ws, runId, 'claude', 'message', { type: 'message', content: 'thinking aloud', delta: false });
    issues.push({ issue: created, runId });
  }
  const finished = await fixture.createIssue('finished', 'in_review');
  const finishedRun = fixture.addRun(finished.id, 'completed');
  fixture.raw.prepare(`INSERT INTO run_workdirs (run_id,workspace_id,original_path,actual_path,mode,diff_summary_json,created_at,updated_at)
    VALUES (?,?,'/repo','/worktree','worktree',?,?,?)`).run(finishedRun, fixture.ws, JSON.stringify({ filesChanged: 2, additions: 7, deletions: 1, untrackedFiles: 1 }), new Date().toISOString(), new Date().toISOString());

  let statements = 0;
  const prepare = fixture.raw.prepare.bind(fixture.raw);
  fixture.raw.prepare = ((sql: string) => { if (/run_events|run_workdirs/.test(sql)) statements += 1; return prepare(sql); }) as typeof fixture.raw.prepare;
  const page = fixture.list();
  fixture.raw.prepare = prepare;
  assert.equal(statements, 2, 'one query for activities and one for totals');

  const busy = page.items.find((item) => item.id === issues[0]!.issue.id)!.latestRun!;
  assert.match(busy.activity!, /^Bash: pnpm test --token \[REDACTED\] x+…$/);
  assert.ok(busy.activity!.length <= 120);
  assert.ok(busy.startedAt);
  const done = page.items.find((item) => item.id === finished.id)!.latestRun!;
  assert.deepEqual(done.changes, { files: 3, additions: 7, deletions: 1 });
  assert.equal(done.activity, undefined);

  const listed = fixture.runs.list(fixture.ws, { active: true });
  assert.equal(listed.length, 6);
  assert.ok(listed.every((run) => run.activity?.startsWith('Bash: pnpm test')));
});

test('a queued follow-up does not hide the run that is executing', async (t) => {
  const fixture = await setup(t);
  const created = await fixture.createIssue('two runs', 'in_progress');
  const running = fixture.addRun(created.id, 'running');
  fixture.addRun(created.id, 'queued', { started: false });
  assert.equal(fixture.list().items[0]!.latestRun!.id, running);
});
