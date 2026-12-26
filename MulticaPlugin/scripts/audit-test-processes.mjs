#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Runs the default test suite with sentinel executables prepended on PATH for all five
// provider CLIs. Any test that accidentally resolves a provider CLI via PATH hits our
// sentinel (never the real binary), records argv, and exits 97.
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const work = mkdtempSync(path.join(root, '.cache', 'process-audit-'));
const bin = path.join(work, 'sentinel-bin');
const logPath = path.join(work, 'sentinel-calls.jsonl');
mkdirSync(bin, { recursive: true });
const sentinelSource = `#!${process.execPath}
const fs = require('node:fs');
const entry = { argv: process.argv.slice(2), parentPid: process.ppid, bin: __filename, at: new Date().toISOString() };
fs.appendFileSync(${JSON.stringify(logPath)}, JSON.stringify(entry) + '\\n');
process.stderr.write('SENTINEL_PROVIDER_CLI_EXECUTED: ' + process.argv[1] + '\\n');
process.exit(97);
`;
for (const name of ['agy', 'claude', 'codex', 'kimi', 'dsh']) {
  const target = path.join(bin, name);
  writeFileSync(target, sentinelSource);
  chmodSync(target, 0o755);
}

const extraArgs = process.argv.slice(2);
const targets = extraArgs.length
  ? extraArgs
  : fs.readdirSync(path.join(root, 'test')).filter((name) => name.endsWith('.test.ts')).map((name) => path.join(root, 'test', name));

const startedAt = new Date().toISOString();
let finalOk = false;
try {
  const result = spawnSync(process.execPath, ['--test', '--test-reporter=spec', ...targets], {
    cwd: root,
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH ?? ''}` },
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    shell: false,
  });
  const exitCode = result.status ?? 1;
  const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`;
  const calls = existsSync(logPath)
    ? readFileSync(logPath, 'utf8').trim().split('\n').filter(Boolean).map((line) => JSON.parse(line))
    : [];
  const summaryMatch = output.match(/ℹ pass (\d+)/);
  const failMatch = output.match(/ℹ fail (\d+)/);
  finalOk = exitCode === 0 && calls.length === 0;
  const report = {
    ok: finalOk,
    startedAt,
    completedAt: new Date().toISOString(),
    testExitCode: exitCode,
    sentinelExecutions: calls,
    providerCliNamesAudited: ['agy', 'claude', 'codex', 'kimi', 'dsh'],
    passCount: summaryMatch ? Number(summaryMatch[1]) : null,
    failCount: failMatch ? Number(failMatch[1]) : null,
    profileInstallsDuringAudit: calls.filter((call) => Array.isArray(call.argv) && call.argv[0] === 'plugin' && call.argv.includes('add')).length,
    evidenceNote: 'Sentinel executables on PATH intercepted any accidental provider CLI resolution without invoking real provider binaries.',
  };
  const reportPath = path.join(root, '.cache', 'e2e', 'test-process-audit.json');
  mkdirSync(path.dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`);
  if (!report.ok || extraArgs.includes('--verbose')) {
    console.error(output.split('\n').slice(-120).join('\n'));
  }
  console.log(`Default test process audit: ok=${report.ok}, sentinelExecutions=${calls.length}, pass=${report.passCount}, fail=${report.failCount}, evidence=${reportPath}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}

process.exit(finalOk ? 0 : 1);
