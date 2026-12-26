import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { ProviderRegistry, RuntimeService } from '../src/host/agent/providers/registry.ts';
import { FakeProviderAdapter } from './fixtures/fake-provider.ts';
import { createInboxFixture } from './inbox-fixture.ts';

const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
const FIXTURE = fileURLToPath(new URL('./fixtures/fake-probe-cli.ts', import.meta.url));
mkdirSync(TMP_ROOT, { recursive: true });

function setup(t: TestContext) {
  const bin = mkdtempSync(path.join(TMP_ROOT, 'multica-probe-bin-'));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  const writeExecutable = (name: string) => {
    const target = path.join(bin, name);
    copyFileSync(FIXTURE, target);
    const source = readFileSync(target, 'utf8').replace(/^#!.*$/m, `#!${process.execPath}`);
    writeFileSync(target, source);
    chmodSync(target, 0o755);
    assert.equal(readFileSync(target, 'utf8').split('\n')[0], `#!${process.execPath}`);
    return target;
  };
  for (const name of ['claude', 'codex', 'agy']) writeExecutable(name);
  const fixture = createInboxFixture(t);
  const registry = new ProviderRegistry({
    environment: { PATH: bin },
    machineId: 'machine',
    machineName: 'Local',
    enabledProviders: ['claude', 'codex', 'antigravity'],
  });
  const runtimes = new RuntimeService(fixture.db, registry);
  return { ...fixture, bin, registry, runtimes, writeExecutable };
}

test('fake PATH detects three stable runtimes, models, and repeated scans without duplicates', { skip: process.platform === 'win32' }, async (t) => {
  const fixture = setup(t);
  const adapter = new FakeProviderAdapter('claude');
  fixture.registry.register(adapter);
  assert.equal(fixture.registry.adapter('claude'), adapter);
  const first = await fixture.runtimes.scan(fixture.workspace.id);
  assert.deepEqual(first.map((probe) => probe.status), ['online', 'online', 'online'], JSON.stringify(first));
  assert.deepEqual(first.map((probe) => probe.version), ['claude 1.4.0', 'codex 1.4.0', 'agy 1.4.0']);
  assert.ok(first.every((probe) => probe.capabilities.structuredEvents && probe.capabilities.resume));
  assert.ok(first.every((probe) => probe.models.includes('synthetic-test-model')));
  const ids = (fixture.raw.prepare('SELECT id FROM runtimes ORDER BY provider').all() as Array<{ id: string }>).map((row) => row.id);
  assert.equal(ids.length, 3);
  await fixture.runtimes.scan(fixture.workspace.id);
  assert.deepEqual((fixture.raw.prepare('SELECT id FROM runtimes ORDER BY provider').all() as Array<{ id: string }>).map((row) => row.id), ids);

  unlinkSync(path.join(fixture.bin, 'codex'));
  const missing = await fixture.runtimes.scan(fixture.workspace.id);
  assert.equal(missing.find((probe) => probe.provider === 'codex')?.status, 'unavailable');
  assert.equal(missing.find((probe) => probe.provider === 'claude')?.status, 'online');
  assert.equal(missing.find((probe) => probe.provider === 'antigravity')?.status, 'online');
  const claudeCalls = readFileSync(path.join(fixture.bin, 'claude.calls.jsonl'), 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(claudeCalls[0], ['--version']);
  assert.deepEqual(claudeCalls[1], ['--help']);
  assert.equal(claudeCalls[2]?.[0], '--print');
  assert.ok(claudeCalls.every((args) => !args.includes('--models')));
});

test('an absolute executable path is used literally without shell interpretation', { skip: process.platform === 'win32' }, async (t) => {
  const fixture = setup(t);
  const executable = fixture.writeExecutable('claude;echo-injected');
  const registry = new ProviderRegistry({
    providerPaths: { claude: executable },
    enabledProviders: ['claude'],
    environment: { PATH: '' },
    machineId: 'machine',
  });
  const result = await registry.probe('claude');
  assert.equal(result.status, 'online', JSON.stringify(result));
  assert.equal(result.executablePath, executable);
  assert.equal(existsSync(path.join(fixture.bin, 'echo-injected')), false);
  const calls = readFileSync(`${executable}.calls.jsonl`, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
  assert.deepEqual(calls[0], ['--version']);
});
