#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const tests = [
  'test/security-audit.test.ts',
  'test/upstream-check.test.ts',
  'test/api.test.ts',
  'test/agent-bridge.test.ts',
  'test/stream.test.ts',
  'test/process.test.ts',
  'test/tool-ui.test.ts',
];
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
    'attachment-and-upstream-path-traversal',
    'cross-workspace-resource-isolation',
    'malformed-and-oversized-bridge-protocol',
    'secret-redaction',
    'run-token-replay-and-revocation',
    'process-tree-cleanup',
    'historical-toolview-no-side-effects',
  ],
};
writeFileSync(path.join(output, 'security-result.json'), `${JSON.stringify(report, null, 2)}\n`);
console.log(`Multica security checks passed; evidence=${path.join(output, 'security-result.json')}`);
