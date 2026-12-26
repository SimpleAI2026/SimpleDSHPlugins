#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const tests = ['test/release-recovery.test.ts', 'test/recovery.test.ts', 'test/supervisor.test.ts'];
const result = spawnSync(process.execPath, ['--test', ...tests], { cwd: root, encoding: 'utf8', shell: false, maxBuffer: 8 * 1024 * 1024 });
if (result.status !== 0) {
  process.stderr.write(`${result.stdout}${result.stderr}`);
  process.exit(result.status ?? 1);
}
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const report = {
  ok: true,
  tests,
  checks: [
    'consistent-backup-before-migration',
    'failed-migration-rollback',
    'backup-restore',
    'host-crash-recovery-without-double-execution',
    'plugin-disable-active-run-cleanup',
    'queued-runs-preserved',
  ],
};
writeFileSync(path.join(output, 'recovery-result.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`Multica recovery checks passed; evidence=${path.join(output, 'recovery-result.json')}`);
