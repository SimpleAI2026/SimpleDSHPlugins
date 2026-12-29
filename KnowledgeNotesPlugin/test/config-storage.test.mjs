import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import path from 'node:path';
import { before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const require = createRequire(path.join(root, 'package.json'));

let Config;
let DEFAULT_CONFIG;
let normalizeConfig;
let VaultStore;

before(async () => {
  const bundle = await build({
    stdin: {
      resolveDir: root,
      loader: 'ts',
      contents: "export { Config, DEFAULT_CONFIG, normalizeConfig } from './src/host/config.ts';\nexport { VaultStore } from './src/host/storage.ts';",
    },
    bundle: true,
    platform: 'node',
    format: 'cjs',
    external: ['zod', '@deepseek-ai/*'],
    write: false,
  });
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', bundle.outputFiles[0].text)(require, mod, mod.exports);
  ({ Config, DEFAULT_CONFIG, normalizeConfig, VaultStore } = mod.exports);
});

function createMockFacility() {
  let stored = { schemaVersion: 1, vaults: [], preferences: { activeVaultId: null, lastOpenedNoteByVault: {}, previewMode: 'split' } };
  return {
    facility: {
      async open(spec) {
        return {
          global: {
            get: () => structuredClone(stored),
            set: async (next) => { stored = structuredClone(next); },
          },
          close: async () => {},
        };
      },
    },
    getStored: () => structuredClone(stored),
  };
}

describe('KnowledgeNotes config performance options', () => {
  it('provides defaults and valid overrides for performance settings', () => {
    const def = normalizeConfig({});
    assert.equal(def.persistentIndexCache, true);
    assert.equal(def.graphPrelayoutEnabled, true);
    assert.equal(def.graphPrelayoutTimeoutMs, 15000);

    const custom = normalizeConfig({
      persistentIndexCache: false,
      graphPrelayoutEnabled: false,
      graphPrelayoutTimeoutMs: 5000,
    });
    assert.equal(custom.persistentIndexCache, false);
    assert.equal(custom.graphPrelayoutEnabled, false);
    assert.equal(custom.graphPrelayoutTimeoutMs, 5000);
  });

  it('rejects invalid boolean switches naming the exact field', () => {
    for (const bad of ['true', 1, 0, null, {}]) {
      assert.throws(() => normalizeConfig({ persistentIndexCache: bad }), (err) => {
        assert.match(err.message, /config\.persistentIndexCache/);
        return true;
      });
      assert.throws(() => normalizeConfig({ graphPrelayoutEnabled: bad }), (err) => {
        assert.match(err.message, /config\.graphPrelayoutEnabled/);
        return true;
      });
    }
  });

  it('rejects out-of-range or non-number graphPrelayoutTimeoutMs naming bounds', () => {
    for (const bad of [999, 60001, NaN, Infinity, '15000', null, true]) {
      assert.throws(() => normalizeConfig({ graphPrelayoutTimeoutMs: bad }), (err) => {
        assert.match(err.message, /config\.graphPrelayoutTimeoutMs/);
        assert.match(err.message, /1000/);
        assert.match(err.message, /60000/);
        return true;
      });
    }
    assert.equal(normalizeConfig({ graphPrelayoutTimeoutMs: 1000 }).graphPrelayoutTimeoutMs, 1000);
    assert.equal(normalizeConfig({ graphPrelayoutTimeoutMs: 60000 }).graphPrelayoutTimeoutMs, 60000);
  });

  it('keeps legacy config validation behavior unchanged', () => {
    assert.throws(() => normalizeConfig({ maxNoteBytes: 10 }), /config\.maxNoteBytes/);
    assert.throws(() => normalizeConfig({ autoSaveDelayMs: 100 }), /config\.autoSaveDelayMs/);
    assert.throws(() => normalizeConfig({ pollIntervalMs: 100 }), /config\.pollIntervalMs/);
    assert.equal(normalizeConfig({ autoSaveDelayMs: 'non-number' }).autoSaveDelayMs, DEFAULT_CONFIG.autoSaveDelayMs);
  });

  it('exposes new fields on exported Schemastery Config', () => {
    const resolved = Config({});
    assert.equal(resolved.persistentIndexCache, true);
    assert.equal(resolved.graphPrelayoutEnabled, true);
    assert.equal(resolved.graphPrelayoutTimeoutMs, 15000);
  });
});

describe('VaultStore peekState read-only fast path', () => {
  it('returns stable reference without cloning and never pollutes internal state via getState copies', async () => {
    const { facility } = createMockFacility();
    const store = new VaultStore(facility);
    await store.open();
    const p1 = store.peekState();
    const p2 = store.peekState();
    assert.equal(p1, p2);

    const copy = store.getState();
    assert.notEqual(copy, p1);
    copy.preferences.activeVaultId = 'mutated-copy';
    assert.equal(store.peekState().preferences.activeVaultId, null);
    await store.close();
    assert.throws(() => store.peekState(), (e) => e.code === 'STORAGE_UNAVAILABLE');
  });

  it('does not lose concurrent saveState updates and persists to domain', async () => {
    const { facility, getStored } = createMockFacility();
    const store = new VaultStore(facility);
    await store.open();
    await Promise.all([
      store.saveState({ ...store.peekState(), preferences: { ...store.peekState().preferences, previewMode: 'edit' } }),
      store.saveState({ ...store.peekState(), preferences: { ...store.peekState().preferences, activeVaultId: 'v1' } }),
    ]);
    assert.equal(store.peekState().preferences.previewMode, 'edit');
    assert.equal(store.peekState().preferences.activeVaultId, 'v1');
    assert.equal(getStored().preferences.activeVaultId, 'v1');
    await store.close();
  });
});
