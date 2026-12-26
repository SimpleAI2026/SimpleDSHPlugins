import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { Context } from '@deepseek-ai/cordis';
import { assertValidConfig, DEFAULT_CONFIG, resolveStateDir, type MulticaConfig } from '../src/host/config.ts';
import { createHostLifecycle } from '../src/host/lifecycle.ts';

const WORKSPACE_TMP = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));

function config(overrides: Partial<MulticaConfig> = {}): MulticaConfig {
  return { ...DEFAULT_CONFIG, providerPaths: {}, enabledProviders: [...DEFAULT_CONFIG.enabledProviders], ...overrides };
}

function context() {
  const disposers: Array<(() => void) | void> = [];
  const ctx = {
    effect(setup: () => (() => void) | void) {
      disposers.push(setup());
    },
  } as unknown as Context;
  return { ctx, dispose: () => disposers.forEach((dispose) => dispose?.()) };
}

test('rejects invalid concurrency, provider, and executable configuration', () => {
  assert.throws(() => assertValidConfig(config({ globalMaxConcurrentRuns: 0 })), /globalMaxConcurrentRuns/);
  assert.throws(() => assertValidConfig(config({ enabledProviders: ['claude', 'claude'] })), /duplicates/);
  assert.throws(() => assertValidConfig(config({ providerPaths: { claude: 'claude --debug' } })), /absolute executable/);
  assert.throws(() => assertValidConfig(config({ hiddenEventPollMs: 100, eventPollMs: 1000 })), /hiddenEventPollMs/);
});

test('uses DSH_HOME plugin state and cleans up on Cordis disposal', (t: TestContext) => {
  mkdirSync(WORKSPACE_TMP, { recursive: true });
  const home = mkdtempSync(path.join(WORKSPACE_TMP, 'multica-host-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const previous = process.env.DSH_HOME;
  process.env.DSH_HOME = home;
  t.after(() => {
    if (previous === undefined) delete process.env.DSH_HOME;
    else process.env.DSH_HOME = previous;
  });
  const { ctx, dispose } = context();
  const lifecycle = createHostLifecycle(ctx, config());
  const expected = resolveStateDir(config(), { DSH_HOME: home });
  assert.equal(lifecycle.stateDir, expected);
  assert.equal(lifecycle.isActive(), true);
  assert.ok(expected.startsWith(home));
  assert.ok(!expected.startsWith(path.resolve(fileURLToPath(new URL('..', import.meta.url)))));
  for (const directory of ['attachments', 'run-logs', 'worktrees', 'bridge', 'backups']) {
    assert.equal(existsSync(path.join(expected, directory)), true);
  }
  dispose();
  assert.equal(lifecycle.isActive(), false);
});

test('a fresh plugin fiber has independent lifecycle state', (t: TestContext) => {
  const home = mkdtempSync(path.join(WORKSPACE_TMP, 'multica-host-reload-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const first = context();
  const firstLifecycle = createHostLifecycle(first.ctx, config({ stateDir: path.join(home, 'state') }));
  first.dispose();
  assert.equal(firstLifecycle.isActive(), false);
  const second = context();
  const secondLifecycle = createHostLifecycle(second.ctx, config({ stateDir: path.join(home, 'state') }));
  assert.equal(secondLifecycle.isActive(), true);
  assert.notEqual(firstLifecycle, secondLifecycle);
  second.dispose();
  assert.equal(secondLifecycle.isActive(), false);
});
