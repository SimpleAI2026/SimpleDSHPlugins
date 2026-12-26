import assert from 'node:assert/strict';
import test, { type TestContext } from 'node:test';
import { createInboxFixture } from './inbox-fixture.ts';

test('Issue list projects the newest Run per Issue and preserves never-run items', async (t: TestContext) => {
  const fixture = createInboxFixture(t);
  const withRuns = await fixture.issue('Multiple runs');
  const withoutRuns = await fixture.issue('Never run');
  fixture.run(withRuns.id, 'completed');
  const queued = fixture.run(withRuns.id, 'queued');
  fixture.raw.prepare('UPDATE runs SET created_at=? WHERE id=?').run('2027-01-01T00:00:00.000Z', queued);
  const list = fixture.issues.list(fixture.workspace.id, { limit: 10 });
  const projected = list.items.find((item) => item.id === withRuns.id);
  const empty = list.items.find((item) => item.id === withoutRuns.id);
  assert.equal(projected?.latestRun?.id, queued);
  assert.equal(projected?.latestRun?.status, 'queued');
  assert.equal(empty?.latestRun, null);
});

test('Issue list uses one batch Run query and breaks same-millisecond ties by id', async (t: TestContext) => {
  const fixture = createInboxFixture(t);
  const issue = await fixture.issue('Same timestamp');
  const other = await fixture.issue('Other item');
  const first = fixture.run(issue.id, 'completed');
  const second = fixture.run(issue.id, 'queued');
  const sameTime = '2026-01-01T00:00:00.000Z';
  fixture.raw.prepare('UPDATE runs SET created_at=? WHERE id IN (?,?)').run(sameTime, first, second);
  const originalPrepare = fixture.raw.prepare.bind(fixture.raw);
  let batchQueries = 0;
  Object.assign(fixture.raw, {
    prepare(sql: string) {
      if (sql.includes('SELECT * FROM runs WHERE workspace_id=? AND issue_id IN')) batchQueries += 1;
      return originalPrepare(sql);
    },
  });
  t.after(() => { Object.assign(fixture.raw, { prepare: originalPrepare }); });
  const list = fixture.issues.list(fixture.workspace.id, { limit: 2 });
  assert.equal(batchQueries, 1);
  assert.equal(list.items.length, 2);
  assert.equal(list.items.find((item) => item.id === issue.id)?.latestRun?.id, [first, second].sort().at(-1));
  assert.equal(list.items.find((item) => item.id === other.id)?.latestRun, null);
});
