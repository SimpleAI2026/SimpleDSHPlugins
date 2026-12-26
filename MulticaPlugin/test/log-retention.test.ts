import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { pruneRawLogs } from '../src/host/agent/log-retention.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

test('raw log retention removes only expired inactive Run logs', (t: TestContext) => {
  mkdirSync(TMP_ROOT, { recursive: true });
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-log-retention-'));
  t.after(() => rmSync(stateDir, { recursive: true, force: true }));
  const directory = path.join(stateDir, 'run-logs');
  mkdirSync(directory, { recursive: true });
  for (const name of ['active', 'expired', 'recent']) writeFileSync(path.join(directory, `${name}.jsonl`), 'synthetic');
  for (const name of ['active', 'expired']) {
    const date = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000);
    utimesSync(path.join(directory, `${name}.jsonl`), date, date);
  }
  const removed = pruneRawLogs(stateDir, 30, new Set(['active']));
  assert.equal(removed, 1);
  assert.equal(existsSync(path.join(directory, 'active.jsonl')), true);
  assert.equal(existsSync(path.join(directory, 'expired.jsonl')), false);
  assert.equal(existsSync(path.join(directory, 'recent.jsonl')), true);
});
