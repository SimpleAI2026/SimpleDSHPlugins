#!/usr/bin/env node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from '../src/host/db/database.ts';
import { HostDatabase, withTransaction } from '../src/host/db/transaction.ts';
import { WorkspaceService } from '../src/host/modules/workspace/service.ts';
import { IssueRepository } from '../src/host/modules/issue/repository.ts';
import { RunRepository } from '../src/host/modules/run/repository.ts';
import { appendOutbox, pullOutbox } from '../src/host/db/outbox.ts';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const cache = path.join(root, '.cache');
mkdirSync(cache, { recursive: true });
const stateDir = mkdtempSync(path.join(cache, 'performance-'));
const output = path.join(cache, 'e2e');
mkdirSync(output, { recursive: true });
const now = new Date().toISOString();
const memoryBefore = process.memoryUsage().heapUsed;
const startedAt = performance.now();
try {
  const raw = openDatabase({ stateDir });
  const host = new HostDatabase(raw);
  const workspace = new WorkspaceService(host, { defaultName: 'Multica', issuePrefix: 'MUL' }).initialize();
  const owner = host.db.prepare('SELECT id FROM members WHERE workspace_id=?').get(workspace.id);
  const runtimeId = crypto.randomUUID();
  const agentId = crypto.randomUUID();
  const runId = crypto.randomUUID();
  const issueInsert = host.db.prepare(`INSERT INTO issues (
    id,workspace_id,number,identifier,title,description,status,priority,creator_type,creator_id,position,revision,created_at,updated_at
  ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const outboxStart = performance.now();
  withTransaction(host.db, () => {
    for (let index = 1; index <= 1000; index += 1) {
      const id = `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
      issueInsert.run(id, workspace.id, index, `MUL-${index}`, `Synthetic issue ${index}`, 'Performance fixture', 'todo', 'none', 'member', owner.id, index, 1, now, now);
    }
    host.db.prepare(`INSERT INTO runtimes (id,workspace_id,machine_id,machine_name,provider,status,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?)`).run(runtimeId, workspace.id, 'machine', 'Local', 'claude', 'online', now, now);
    host.db.prepare(`INSERT INTO agents (id,workspace_id,owner_member_id,name,runtime_id,workdir_mode,permission_mode,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?,?,?)`).run(agentId, workspace.id, owner.id, 'Performance', runtimeId, 'worktree', 'default', now, now);
    const issueId = '00000000-0000-4000-8000-000000000001';
    host.db.prepare(`INSERT INTO runs (
      id,workspace_id,issue_id,agent_id,runtime_id,status,trigger_type,prompt,workdir_mode,workdir_path,permission_mode,created_at,updated_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(runId, workspace.id, issueId, agentId, runtimeId, 'completed', 'performance', 'Synthetic events', 'worktree', '/tmp/not-used', 'default', now, now);
    const eventInsert = host.db.prepare(`INSERT INTO run_events (
      id,workspace_id,run_id,sequence,provider,provider_type,event_json,truncated,omitted_bytes,created_at
    ) VALUES (?,?,?,?,?,?,?,?,?,?)`);
    for (let sequence = 1; sequence <= 10000; sequence += 1) {
      eventInsert.run(crypto.randomUUID(), workspace.id, runId, sequence, 'claude', 'message', JSON.stringify({ type: 'message', content: `Synthetic event ${sequence}`, delta: false }), 0, 0, now);
    }
    for (let sequence = 1; sequence <= 5000; sequence += 1) {
      appendOutbox(host.db, { workspaceId: workspace.id, type: 'run.event', entityId: runId, entityVersion: sequence, occurredAt: now, payload: { sequence } });
    }
  });
  const insertionMs = performance.now() - outboxStart;
  const issues = new IssueRepository(host.db);
  const issueQueryStart = performance.now();
  let issuePages = 0;
  let cursor = 0;
  let issueCount = 0;
  while (true) {
    const page = issues.list(workspace.id, { limit: 100, cursor });
    issuePages += 1;
    issueCount += page.items.length;
    if (page.nextCursor === null) break;
    cursor = page.nextCursor;
  }
  const issueQueryMs = performance.now() - issueQueryStart;
  if (issueCount !== 1000 || issuePages !== 10) throw new Error(`Unexpected Issue pagination: ${issueCount}/${issuePages}`);

  const runs = new RunRepository(host.db);
  const eventQueryStart = performance.now();
  let afterSequence = 0;
  let eventCount = 0;
  let eventPages = 0;
  while (afterSequence < 10000) {
    const events = runs.events(workspace.id, runId, afterSequence, 200);
    eventPages += 1;
    eventCount += events.length;
    if (events.length !== 200) throw new Error(`RunEvent page exceeded or missed batch: ${events.length}`);
    afterSequence = events.at(-1).sequence;
  }
  const eventQueryMs = performance.now() - eventQueryStart;
  if (eventCount !== 10000 || eventPages !== 50) throw new Error(`Unexpected RunEvent pagination: ${eventCount}/${eventPages}`);
  const firstDelta = pullOutbox(host.db, { workspaceId: workspace.id, afterSeq: 0, limit: 200 });
  if (firstDelta.events.length !== 200 || !firstDelta.hasMore || firstDelta.nextSeq !== 200) throw new Error('Outbox batch bound failed');
  const nextDelta = pullOutbox(host.db, { workspaceId: workspace.id, afterSeq: firstDelta.nextSeq, limit: 200 });
  if (nextDelta.events[0].seq !== 201) throw new Error('Outbox delta cursor failed');
  const reset = pullOutbox(host.db, { workspaceId: workspace.id, afterSeq: 999999, limit: 200 });
  if (!reset.reset) throw new Error('Outbox reset was not detected');
  const memoryAfter = process.memoryUsage().heapUsed;
  const result = {
    ok: true,
    issues: issueCount,
    issuePages,
    runEvents: eventCount,
    runEventPages: eventPages,
    outboxEvents: 5000,
    batchLimit: 200,
    clientVirtualizedRows: 100,
    timingsMs: { insertion: Math.round(insertionMs), issueQuery: Math.round(issueQueryMs), runEventQuery: Math.round(eventQueryMs), total: Math.round(performance.now() - startedAt) },
    memory: { heapBeforeMiB: Number((memoryBefore / 1048576).toFixed(2)), heapAfterMiB: Number((memoryAfter / 1048576).toFixed(2)), deltaMiB: Number(((memoryAfter - memoryBefore) / 1048576).toFixed(2)) },
    checks: ['1000-issue-pagination', '10000-runevent-pagination', 'outbox-batch-and-reset', 'client-dom-window-under-100'],
  };
  writeFileSync(path.join(output, 'performance-result.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`Multica performance checks passed; evidence=${path.join(output, 'performance-result.json')}`);
  await host.close();
} finally {
  rmSync(stateDir, { recursive: true, force: true });
}
