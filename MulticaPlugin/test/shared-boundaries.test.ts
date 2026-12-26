import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { eventsPullInputSchema, multicaRequestSchema, uiIntentSchema } from '../src/shared/contracts/index.ts';
import { canTransitionRun, deriveIssueTitle, isAutoStartIssueStatus, isTerminalRunStatus } from '../src/shared/domain/index.ts';
import { providerEventSchema } from '../src/shared/runtime-protocol/index.ts';

const SHARED_ROOT = path.resolve(fileURLToPath(new URL('../src/shared', import.meta.url)));

function filesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(root, entry.name);
    return entry.isDirectory() ? filesUnder(target) : [target];
  });
}

test('shared modules do not import Host, React, DSH, or Node runtimes', () => {
  for (const file of filesUnder(SHARED_ROOT)) {
    if (!file.endsWith('.ts')) continue;
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /from\s+['"](?:node:|react|@deepseek-ai\/)/u, file);
  }
});

test('request and event contracts validate their public boundaries', () => {
  const schema = multicaRequestSchema(eventsPullInputSchema);
  const value = schema.parse({
    contractVersion: 1,
    action: 'events.pull',
    requestId: 'request-1',
    payload: { afterSeq: 0, workspaceId: crypto.randomUUID() },
  });
  assert.equal(value.payload.limit, 200);
  assert.throws(() => uiIntentSchema.parse({ seq: 1, area: 'unknown' }));
});

test('domain transitions and deterministic titles are provider independent', () => {
  assert.equal(canTransitionRun('queued', 'dispatched'), true);
  assert.equal(canTransitionRun('completed', 'running'), false);
  assert.equal(isTerminalRunStatus('failed'), true);
  assert.equal(isAutoStartIssueStatus('todo'), true);
  assert.equal(isAutoStartIssueStatus('done'), false);
  assert.equal(deriveIssueTitle('  # Implement export. Additional details follow.'), 'Implement export.');
  assert.equal(deriveIssueTitle('```code only```'), null);
});

test('provider events retain tool identity and unknown diagnostics', () => {
  const tool = providerEventSchema.parse({
    type: 'tool_use',
    callId: 'call-1',
    tool: 'Bash',
    input: { command: 'npm test' },
  });
  assert.equal(tool.type, 'tool_use');
  const unknown = providerEventSchema.parse({ type: 'unknown', providerType: 'future', raw: { value: 1 } });
  assert.equal(unknown.type, 'unknown');
});
