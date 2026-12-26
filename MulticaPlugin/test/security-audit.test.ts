import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { AttachmentService } from '../src/host/modules/issue/attachment-service.ts';
import { bridgeRequestSchema } from '../src/shared/agent-bridge-protocol/index.ts';
import { redactText } from '../src/host/secrets.ts';
import { createInboxFixture } from './inbox-fixture.ts';

test('attachment paths and Workspace boundaries reject traversal and cross-Workspace reads', async (t: TestContext) => {
  const fixture = createInboxFixture(t);
  const attachments = new AttachmentService(fixture.db, fixture.stateDir);
  const issue = await fixture.issue('Security attachment');
  await assert.rejects(attachments.create({
    workspaceId: fixture.workspace.id,
    ownerType: 'issue',
    ownerId: issue.id,
    filename: '../escape.txt',
    contentType: 'text/plain',
    bytes: new TextEncoder().encode('blocked'),
  }), /must not contain a path/);
  const created = await attachments.create({
    workspaceId: fixture.workspace.id,
    ownerType: 'issue',
    ownerId: issue.id,
    filename: 'safe.txt',
    contentType: 'text/plain',
    bytes: new TextEncoder().encode('safe'),
  });
  const other = await fixture.workspaces.create({ name: 'Other', requestId: crypto.randomUUID(), idempotencyWorkspaceId: fixture.workspace.id });
  assert.throws(() => attachments.read(other.id, created.id), /Attachment not found/);
  const outside = path.join(path.dirname(fixture.stateDir), 'outside.txt');
  writeFileSync(outside, 'safe');
  fixture.raw.prepare('UPDATE attachments SET relative_path=? WHERE id=?').run('../outside.txt', created.id);
  assert.throws(() => attachments.read(fixture.workspace.id, created.id), /escapes the state directory/);
});

test('protocol allowlists and redaction reject shell actions and sensitive output', () => {
  assert.equal(bridgeRequestSchema.safeParse({
    version: 1,
    requestId: crypto.randomUUID(),
    runId: crypto.randomUUID(),
    workspaceId: crypto.randomUUID(),
    token: 'x'.repeat(43),
    action: 'shell.execute',
    payload: { command: 'echo forbidden' },
  }).success, false);
  assert.equal(redactText('stderr contains synthetic-secret', ['synthetic-secret']), 'stderr contains [REDACTED]');
});
