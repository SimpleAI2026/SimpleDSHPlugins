import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';
import { PLATFORM_EXTERNALS } from './build.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
assert.equal(manifest.type, 'module', 'package.json must be ESM');
assert.equal(manifest.main, './lib/index.js', 'main must point to ./lib/index.js');
assert.equal(manifest.exports?.['.'], './lib/index.js', 'exports["."] must point to ./lib/index.js');
assert.equal(manifest.exports?.['./client'], './lib/client.js', 'exports["./client"] must point to ./lib/client.js');
assert.equal(manifest.dsh?.bundle?.patch, './cordis.patch.yml', 'dsh.bundle.patch must be declared');
assert.equal(manifest.dsh?.client?.platform, 'web', 'dsh.client.platform must be web');
assert.equal(manifest.dsh?.client?.immediately, true, 'dsh.client.immediately must be true');
assert.ok(Array.isArray(manifest.dsh?.client?.inject), 'dsh.client.inject must be an array');
assert.ok(manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-layout'), 'dsh.client.inject must include ui-layout');
assert.ok(typeof manifest.engines?.dsh === 'string' && manifest.engines.dsh.length > 0, 'engines.dsh must be declared');
assert.equal(Object.keys(manifest.dependencies ?? {}).length, 0, 'runtime dependencies must stay empty');

const patchYaml = await readFile(join(root, 'cordis.patch.yml'), 'utf8');
assert.ok(patchYaml.includes(`name: ${manifest.name}`), 'cordis.patch.yml must reference package name');

for (const file of ['lib/index.js', 'lib/client.js', 'lib/creator_api_sdk/index.js', 'lib/creator_api_sdk/index.d.ts', 'NOTICE', 'LICENSE', 'README.md']) {
  const info = await stat(join(root, file));
  assert.ok(info.size > 0, `${file} must exist and be non-empty`);
}

const clientCode = await readFile(join(root, 'lib/client.js'), 'utf8');
assert.ok(clientCode.includes(`window.__ModuleLoader__.load({ id: ${JSON.stringify(manifest.name)}`), 'client.js must register via __ModuleLoader__.load');

const requiredMatches = [...clientCode.matchAll(/require\(["']([^"']+)["']\)/g)].map((m) => m[1]);
for (const mod of requiredMatches) {
  if (mod.startsWith('@deepseek-ai/') || mod.startsWith('react')) {
    assert.ok(PLATFORM_EXTERNALS.includes(mod), `Disallowed external require in client bundle: ${mod}`);
  }
}

let loaded;
const reactMock = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Fragment: Symbol('Fragment'),
  useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v }),
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn,
};
vm.runInNewContext(clientCode, {
  window: { __ModuleLoader__: { load: (def) => { loaded = def; } } },
  document: { documentElement: { lang: 'zh-CN' } },
  navigator: { language: 'zh-CN' },
}, { filename: 'lib/client.js' });

assert.equal(loaded?.id, manifest.name, 'loaded module id must match package name');
const clientPlugin = loaded.factory((name) => {
  if (name === 'react') return reactMock;
  if (name === 'react/jsx-runtime') return { jsx: reactMock.createElement, jsxs: reactMock.createElement, Fragment: reactMock.Fragment };
  if (name === 'react-dom') return { createPortal: (children) => children };
  throw new Error(`Unexpected runtime require during smoke load: ${name}`);
});
assert.equal(typeof clientPlugin.apply, 'function', 'client plugin must export apply(ctx)');

const hostPlugin = await import(pathToFileURL(join(root, 'lib/index.js')).href);
assert.equal(typeof hostPlugin.apply, 'function', 'host plugin must export apply(ctx, config)');
assert.ok(hostPlugin.Config, 'host plugin must export Schemastery Config schema');
const sdk = await import(pathToFileURL(join(root, 'lib/creator_api_sdk/index.js')).href);
assert.equal(typeof sdk.createCreatorClient, 'function', 'creator_api_sdk must export createCreatorClient');
assert.equal(manifest.exports?.['./creator_api_sdk']?.import, './lib/creator_api_sdk/index.js');

console.log(`Bundle check passed for ${manifest.name}: Host + Client contracts valid.`);
