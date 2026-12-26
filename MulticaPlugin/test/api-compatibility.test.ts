import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import type { Context } from '@deepseek-ai/cordis';
import type { ConnectionFetchRoute, HostConnectionFetch } from '@deepseek-ai/dsh-client-connection';
import type { CredentialProvider } from '@deepseek-ai/dsh-credentials';
import type { JobRegistry, JobSpec } from '@deepseek-ai/dsh-jobs';
import type { ILayout } from '@deepseek-ai/dsh-client-ui-layout/client';
import type { ToolCallOwnerProps } from '@deepseek-ai/dsh-client-ui-tool/client';

function typeAssertions(ctx: Context, layout: ILayout, toolCall: ToolCallOwnerProps) {
  const credentials: CredentialProvider = ctx.credentials;
  const jobs: JobRegistry = ctx.jobs;
  const jobStart: (spec: JobSpec) => unknown = ctx.jobs.start.bind(ctx.jobs);
  const fetchRegistry: HostConnectionFetch = ctx.connection.fetch;
  const route: ConnectionFetchRoute = {
    path: '/api/multica',
    methods: ['POST'],
    requestBody: 'buffered',
    fetch: async () => new Response('{}'),
  };
  void credentials;
  void jobs;
  void jobStart;
  void fetchRegistry;
  void route;
  void toolCall;
  layout.selectPanel(null);
}
void typeAssertions;

test('the active Node runtime provides synchronous SQLite', () => {
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('CREATE TABLE probe (value INTEGER)');
    db.prepare('INSERT INTO probe VALUES (?)').run(1);
    const row = db.prepare('SELECT value FROM probe').get() as { value: number };
    assert.equal(row.value, 1);
  } finally {
    db.close();
  }
});
