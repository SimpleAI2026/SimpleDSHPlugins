import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkRealSmokeAuthorization } from '../scripts/smoke-guard.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

test('smoke authorization requires BOTH MULTICA_RUN_REAL_AGENT_SMOKE=1 and --authorize', () => {
  assert.equal(checkRealSmokeAuthorization({}, []).ok, false);
  assert.equal(checkRealSmokeAuthorization({ MULTICA_RUN_REAL_AGENT_SMOKE: 'true' }, ['--authorize']).ok, false);
  assert.equal(checkRealSmokeAuthorization({ MULTICA_RUN_REAL_AGENT_SMOKE: '1' }, []).ok, false);
  assert.equal(checkRealSmokeAuthorization({}, ['--authorize']).ok, false);
  assert.equal(checkRealSmokeAuthorization({ MULTICA_RUN_REAL_AGENT_SMOKE: '1' }, ['--authorize']).ok, true);
});

test('real-kimi and real-dsh smoke scripts exit 2 before any CLI execution or repository write when unauthorized', (t) => {
  const root = mkdtempSync(path.join(TMP_ROOT, 'smoke-guard-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const sentinel = path.join(root, 'real-cli-was-executed');
  const fakeKimi = path.join(root, 'kimi');
  const fakeDsh = path.join(root, 'dsh');
  for (const file of [fakeKimi, fakeDsh]) {
    writeFileSync(file, `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(sentinel)}, 'executed');\n`);
    chmodSync(file, 0o755);
  }

  const smokeCases = [
    { script: 'scripts/real-kimi-smoke.mjs', baseArgs: [] },
    { script: 'scripts/real-dsh-smoke.mjs', baseArgs: [] },
    { script: 'scripts/real-agent-smoke.mjs', baseArgs: ['--provider', 'claude'] },
    { script: 'scripts/real-parallel-smoke.mjs', baseArgs: [] },
  ];
  for (const { script, baseArgs } of smokeCases) {
    for (const { envExtra, args } of [
      { envExtra: {}, args: [] },
      { envExtra: { MULTICA_RUN_REAL_AGENT_SMOKE: '1' }, args: [] },
      { envExtra: {}, args: ['--authorize'] },
    ]) {
      const result = spawnSync(process.execPath, [path.join(ROOT, script), ...baseArgs, ...args], {
        env: {
          PATH: root,
          HOME: root,
          MULTICA_KIMI_PATH: fakeKimi,
          MULTICA_DSH_PATH: fakeDsh,
          ...envExtra,
        },
        encoding: 'utf8',
        timeout: 10000,
        shell: false,
      });
      assert.equal(result.status, 2, `${script} must exit 2 when unauthorized (env=${JSON.stringify(envExtra)}, args=${args.join(',')})`);
      assert.equal(existsSync(sentinel), false, 'smoke script never executed the configured CLI without dual authorization');
    }
  }

  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.scripts['smoke:kimi'], 'node scripts/real-kimi-smoke.mjs');
  assert.ok(pkg.scripts['smoke:parallel']?.includes('real-parallel-smoke.mjs'));
  assert.ok(pkg.scripts['test:e2e:p8']?.includes('e2e-p8-workflow.mjs'));
  assert.ok(pkg.scripts['test:process-audit']?.includes('audit-test-processes.mjs'));
  assert.equal(pkg.scripts['smoke:dsh'], 'node scripts/real-dsh-smoke.mjs');
  assert.equal(pkg.scripts.test, 'node --test test/*.test.ts', 'default npm test never invokes smoke scripts');
});
