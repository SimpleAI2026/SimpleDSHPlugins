import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Config, DEFAULT_CONFIG, assertValidConfig, type MulticaConfig } from '../src/host/config.ts';
import { providerIdSchema } from '../src/shared/runtime-protocol/index.ts';
import { ProviderRegistry } from '../src/host/agent/providers/registry.ts';
import { ClaudeAdapter } from '../src/host/agent/providers/claude.ts';
import { CodexAdapter } from '../src/host/agent/providers/codex.ts';
import { AntigravityAdapter } from '../src/host/agent/providers/antigravity.ts';
import { KimiAdapter } from '../src/host/agent/providers/kimi.ts';
import { DshAdapter } from '../src/host/agent/providers/dsh.ts';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TMP_ROOT = path.resolve(fileURLToPath(new URL('../../.session_tmps', import.meta.url)));
mkdirSync(TMP_ROOT, { recursive: true });

function fullConfig(overrides: Partial<MulticaConfig> = {}): MulticaConfig {
  return { ...DEFAULT_CONFIG, providerPaths: {}, enabledProviders: [...DEFAULT_CONFIG.enabledProviders], ...overrides };
}

test('five ProviderIds and default enabledProviders / cordis.patch.yml are aligned', () => {
  assert.deepEqual(providerIdSchema.options, ['claude', 'codex', 'antigravity', 'kimi', 'dsh']);
  assert.deepEqual(DEFAULT_CONFIG.enabledProviders, ['claude', 'codex', 'antigravity', 'kimi', 'dsh']);
  assert.deepEqual(DEFAULT_CONFIG.dshProfileBundle, '');
  assert.equal(DEFAULT_CONFIG.defaultWorkspaceName, 'default');
  const patch = readFileSync(path.join(ROOT, 'cordis.patch.yml'), 'utf8');
  assert.match(patch, /defaultWorkspaceName:\s*default(?:\s|$)/);
  assert.match(patch, /enabledProviders:\s*\[claude,\s*codex,\s*antigravity,\s*kimi,\s*dsh\]/);
  assert.match(patch, /dshProfileBundle:\s*''/);
  assert.match(patch, /allowInPlace:\s*true(?:\s|$)/);
  assert.equal(DEFAULT_CONFIG.allowInPlace, true);
  assert.equal((Config({} as unknown as MulticaConfig) as MulticaConfig).allowInPlace, true);
  assert.equal((Config({ allowInPlace: false } as unknown as MulticaConfig) as MulticaConfig).allowInPlace, false);
});

test('Config schema and assertValidConfig accept five providers and safe paths, reject unknown/relative/unsafe values', () => {
  const absDir = mkdtempSync(path.join(TMP_ROOT, 'multica-cfg-paths-'));
  try {
    const paths = {
      claude: path.join(absDir, 'claude'),
      codex: path.join(absDir, 'codex'),
      antigravity: path.join(absDir, 'agy'),
      kimi: path.join(absDir, 'kimi'),
      dsh: path.join(absDir, 'dsh'),
    };
    const valid = fullConfig({ providerPaths: paths, enabledProviders: ['kimi', 'dsh'] });
    assert.doesNotThrow(() => assertValidConfig(valid));
    assert.doesNotThrow(() => assertValidConfig(fullConfig({ enabledProviders: ['claude', 'codex', 'antigravity', 'kimi', 'dsh'] })));

    assert.throws(() => assertValidConfig(fullConfig({ enabledProviders: ['gemini'] as never })), /unsupported provider/);
    assert.throws(() => assertValidConfig(fullConfig({ enabledProviders: ['kimi', 'kimi'] })), /duplicates/);
    assert.throws(() => assertValidConfig(fullConfig({ providerPaths: { kimi: 'kimi' } })), /absolute executable/);
    assert.throws(() => assertValidConfig(fullConfig({ providerPaths: { dsh: './dsh' } })), /absolute executable/);
    assert.throws(() => assertValidConfig(fullConfig({ providerPaths: { unknown: path.join(absDir, 'x') } as never })), /absolute executable|unsupported/);
    assert.throws(() => assertValidConfig(fullConfig({ dshProfileBundle: '--force' })), /dshProfileBundle/);
    assert.throws(() => assertValidConfig(fullConfig({ dshProfileBundle: 'pkg\n--evil' })), /dshProfileBundle/);
    assert.throws(() => assertValidConfig(fullConfig({ dshProfileBundle: 'a\0b' })), /dshProfileBundle/);

    // Schemastery Config schema validates defaults and partial legacy configs.
    const legacy = Config({ enabledProviders: ['claude', 'codex'] } as unknown as MulticaConfig) as MulticaConfig;
    assert.deepEqual(legacy.enabledProviders, ['claude', 'codex']);
    assert.equal(legacy.dshProfileBundle, '');
    assert.deepEqual(legacy.providerPaths, {});
    const defaulted = Config({} as unknown as MulticaConfig) as MulticaConfig;
    assert.deepEqual(defaulted.enabledProviders, ['claude', 'codex', 'antigravity', 'kimi', 'dsh']);
    assert.equal(defaulted.locale, 'followDSH');
    assert.equal(defaulted.defaultWorkspaceName, 'default');
  } finally {
    rmSync(absDir, { recursive: true, force: true });
  }
});

test('Host source registers all five adapters without three-value Provider cast, and registry dispatches all five', () => {
  const hostSource = readFileSync(path.join(ROOT, 'src/host/index.ts'), 'utf8');
  for (const name of ['ClaudeAdapter', 'CodexAdapter', 'AntigravityAdapter', 'KimiAdapter', 'DshAdapter']) {
    assert.ok(hostSource.includes(`registry.register(new ${name}(`), `Host must register ${name}`);
  }
  assert.ok(!hostSource.includes("'claude' | 'codex' | 'antigravity'"), 'three-value provider assertion removed from Host');
  const supervisorSource = readFileSync(path.join(ROOT, 'src/host/agent/supervisor.ts'), 'utf8');
  assert.ok(!supervisorSource.includes("'claude' | 'codex' | 'antigravity'"), 'three-value provider assertion absent from Supervisor');

  const registry = new ProviderRegistry({ enabledProviders: ['claude', 'codex', 'antigravity', 'kimi', 'dsh'], environment: { PATH: '' } });
  registry.register(new ClaudeAdapter('claude'));
  registry.register(new CodexAdapter('codex'));
  registry.register(new AntigravityAdapter('agy', { stateDir: '/tmp/multica-test-state' }));
  registry.register(new KimiAdapter('kimi'));
  registry.register(new DshAdapter('dsh'));
  assert.deepEqual(registry.enabledProviders.map((provider) => registry.adapter(provider).id), ['claude', 'codex', 'antigravity', 'kimi', 'dsh']);
});
