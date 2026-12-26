import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  buildChildEnvironment,
  cleanupProcessTree,
  PROCESS_CLEANUP_CONFIRM_MS,
  PROCESS_TERMINATE_GRACE_MS,
  spawnManagedProcess,
  type ManagedProcess,
} from '../src/host/agent/process.ts';
import { WindowsProcessTree } from '../src/host/agent/process-windows.ts';
import type { ProcessTree } from '../src/host/agent/process-tree.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });
const FIXTURE = fileURLToPath(new URL('./fixtures/fake-process-tree.ts', import.meta.url));

async function waitForFile(filePath: string): Promise<void> {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    if (existsSync(filePath)) return;
    await new Promise<void>((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Timed out waiting for ${filePath}`);
}

async function launchTree(t: TestContext, options: { ignoreParent?: boolean; ignoreChild?: boolean; abort?: boolean } = {}) {
  const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-process-'));
  const metadata = path.join(stateDir, 'pids.json');
  const controller = new AbortController();
  const managed = spawnManagedProcess({
    executable: process.execPath,
    args: [FIXTURE, 'parent', metadata, options.ignoreParent ? 'ignore' : 'respect', options.ignoreChild ? 'ignore' : 'respect'],
    signal: options.abort ? controller.signal : undefined,
    terminateGraceMs: 50,
    cleanupConfirmMs: 1000,
    pollIntervalMs: 5,
  });
  let pid = -1;
  t.after(async () => {
    const result = await managed.stop();
    if (!result.confirmed && pid > 0 && process.platform !== 'win32') {
      try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ }
    }
    await managed.done;
    rmSync(stateDir, { recursive: true, force: true });
  });
  await managed.ready;
  await waitForFile(metadata);
  if (options.ignoreChild) await waitForFile(`${metadata}.ready`);
  let pids: { parent: number; child: number } | null = null;
  for (let attempt = 0; attempt < 200 && !pids; attempt += 1) {
    try {
      pids = JSON.parse(readFileSync(metadata, 'utf8')) as { parent: number; child: number };
    } catch (cause) {
      if (!(cause instanceof SyntaxError)) throw cause;
      await new Promise<void>((resolve) => setTimeout(resolve, 5));
    }
  }
  assert.ok(pids);
  pid = pids.parent;
  return { managed, controller, pids };
}

function assertGroupGone(pid: number): void {
  assert.throws(() => process.kill(-pid, 0), (cause: unknown) => (cause as NodeJS.ErrnoException).code === 'ESRCH');
}

test('managed spawn uses an environment allowlist and preserves literal arguments', async (t) => {
  const managed = spawnManagedProcess({
    executable: process.execPath,
    args: ['-e', 'process.stdout.write(JSON.stringify({argument:process.argv[1],path:process.env.PATH,nodeOptions:process.env.NODE_OPTIONS,token:process.env.TEST_TOKEN}))', '; process.exit(42)'],
    baseEnv: { PATH: '/safe/bin', NODE_OPTIONS: '--require unsafe', LD_PRELOAD: 'unsafe.so' },
    env: { TEST_TOKEN: 'synthetic-token' },
  });
  let stdout = '';
  managed.child.stdout!.setEncoding('utf8');
  managed.child.stdout!.on('data', (chunk: string) => { stdout += chunk; });
  await managed.ready;
  const result = await managed.done;
  assert.equal(result.code, 0);
  assert.deepEqual(JSON.parse(stdout), {
    argument: '; process.exit(42)', path: '/safe/bin', token: 'synthetic-token',
  });
  const environment = buildChildEnvironment({}, { Path: 'C:\\Windows', NODE_OPTIONS: 'unsafe', HOME: '/home/test' });
  assert.deepEqual(environment, { Path: 'C:\\Windows', HOME: '/home/test' });
  assert.equal(PROCESS_TERMINATE_GRACE_MS, 2000);
  assert.equal(PROCESS_CLEANUP_CONFIRM_MS, 10000);
  const missing = spawnManagedProcess({ executable: path.join(TMP_ROOT, 'definitely-missing-executable'), args: [] });
  await assert.rejects(missing.ready, /ENOENT/);
  assert.equal((await missing.done).code, null);
});

test('cancellation terminates a child and grandchild in the Unix process group', { skip: process.platform === 'win32' }, async (t) => {
  const { managed, controller } = await launchTree(t, { abort: true });
  controller.abort();
  const cleanup = await managed.stop();
  assert.deepEqual(cleanup, { confirmed: true, forced: false, diagnostics: [] });
  assert.equal((await managed.done).code, 0);
  assertGroupGone(managed.pid);
});

test('cleanup escalates to SIGKILL when a grandchild ignores SIGTERM after the leader exits', { skip: process.platform === 'win32' }, async (t) => {
  const { managed, pids } = await launchTree(t, { ignoreChild: true });
  const cleanup = await managed.stop();
  assert.equal(cleanup.confirmed, true);
  assert.equal(cleanup.forced, true);
  assert.deepEqual(cleanup.diagnostics, []);
  await managed.done;
  assertGroupGone(pids.parent);
});

test('cleanup failure reports signal errors and confirmation timeout', async () => {
  const signals: NodeJS.Signals[] = [];
  const tree: ProcessTree = {
    description: 'fake-tree',
    signal(signal) {
      signals.push(signal);
      throw new Error(`EPERM: synthetic ${signal} denial`);
    },
    isAlive: () => true,
  };
  const cleanup = await cleanupProcessTree(tree, { terminateGraceMs: 5, cleanupConfirmMs: 10, pollIntervalMs: 1 });
  assert.equal(cleanup.confirmed, false);
  assert.equal(cleanup.forced, true);
  assert.deepEqual(signals, ['SIGTERM', 'SIGKILL']);
  assert.match(cleanup.diagnostics.join('\n'), /EPERM: synthetic SIGTERM denial/);
  assert.match(cleanup.diagnostics.join('\n'), /EPERM: synthetic SIGKILL denial/);
  assert.match(cleanup.diagnostics.join('\n'), /not confirmed within 10ms/);
});

test('Windows cleanup uses taskkill with tree traversal and requires command confirmation', async () => {
  const calls: Array<{ executable: string; args: string[] }> = [];
  const tree = new WindowsProcessTree(321, async (executable, args) => {
    calls.push({ executable, args });
    return { code: 0, stdout: 'synthetic success', stderr: '' };
  });
  const cleanup = await cleanupProcessTree(tree, { terminateGraceMs: 1, cleanupConfirmMs: 5, pollIntervalMs: 1 });
  assert.deepEqual(cleanup, { confirmed: true, forced: false, diagnostics: [] });
  assert.deepEqual(calls, [{ executable: 'taskkill', args: ['/PID', '321', '/T', '/F'] }]);

  const failed = new WindowsProcessTree(654, async () => ({ code: 1, stdout: '', stderr: 'synthetic access denied' }));
  const failure = await cleanupProcessTree(failed, { terminateGraceMs: 1, cleanupConfirmMs: 2, pollIntervalMs: 1 });
  assert.equal(failure.confirmed, false);
  assert.equal(failure.forced, true);
  assert.match(failure.diagnostics.join('\n'), /synthetic access denied/);
});
