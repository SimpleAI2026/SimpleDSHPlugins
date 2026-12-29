import assert from 'node:assert/strict';
import test from 'node:test';
import { createInboxTool, createTeamTool } from '../src/host/tools/inbox-team.ts';
import { createRunTool } from '../src/host/tools/run.ts';
import { createIssueTool, createWorkspaceTool } from '../src/host/tools/workspace-issue.ts';
import { bridgeRequestSchema } from '../src/shared/agent-bridge-protocol/index.ts';

/** Every string enum a tool's input schema declares under `action`. */
function actions(tool: unknown): string[] {
  const text = JSON.stringify(tool);
  const match = text.match(/"action":\{[^}]*?"enum":\[([^\]]*)\]/);
  assert.ok(match, text.slice(0, 200));
  return JSON.parse(`[${match[1]}]`) as string[];
}

test('the review loop adds no model tool action and no Bridge action, and the Bridge still cannot mark done', () => {
  /** Schemas are declared without touching the services, so none are needed. */
  const build = (factory: unknown) => (factory as (...services: object[]) => unknown)({}, {}, {}, {});
  assert.deepEqual(actions(build(createRunTool)), ['dispatch', 'list', 'get', 'events', 'cancel', 'retry', 'steer']);
  assert.deepEqual(actions(build(createIssueTool)), ['list', 'get', 'create', 'update', 'comment', 'relation.add', 'relation.remove', 'subscribe', 'delete']);
  assert.ok(actions(build(createWorkspaceTool)).length === 4);
  assert.ok(actions(build(createInboxTool)).length === 11);
  assert.ok(actions(build(createTeamTool)).length === 16);

  const base = { version: 1, requestId: crypto.randomUUID(), runId: crypto.randomUUID(), workspaceId: crypto.randomUUID(), token: 'x'.repeat(32) };
  const issueId = crypto.randomUUID();
  assert.deepEqual(bridgeRequestSchema.options.map((option) => option.shape.action.value), ['issue.comment', 'issue.status', 'squad.delegate']);
  assert.equal(bridgeRequestSchema.safeParse({ ...base, action: 'issue.status', payload: { issueId, status: 'done' } }).success, false);
  assert.equal(bridgeRequestSchema.safeParse({ ...base, action: 'issue.status', payload: { issueId, status: 'in_review' } }).success, true);
});
