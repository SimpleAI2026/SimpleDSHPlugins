import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { buildArtifacts, mergeClientSources } from '../scripts/build.mjs';

const PROJECT_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

test('builds deterministic Host, Client, and shared entry points', async () => {
  const first = await buildArtifacts({ write: false });
  const second = await buildArtifacts({ write: false });
  assert.equal(first.hostCode, second.hostCode);
  assert.equal(first.clientCode, second.clientCode);
  assert.deepEqual(first.shared, second.shared);
  assert.match(first.hostCode, /multica/);
  assert.match(first.clientCode, /window\.__ModuleLoader__\.load/);
  assert.deepEqual(Object.keys(first.shared).sort(), ['contracts', 'domain', 'runtime-protocol']);
});

test('overlays replace matching upstream files while preserving other mirrors', (t: TestContext) => {
  const root = mkdtempSync(path.join(PROJECT_ROOT, '.cache', 'build-merge-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const upstream = path.join(root, 'upstream');
  const overlays = path.join(root, 'overlays');
  mkdirSync(path.join(upstream, 'ui'), { recursive: true });
  mkdirSync(path.join(overlays, 'ui'), { recursive: true });
  writeFileSync(path.join(upstream, 'ui/a.ts'), 'upstream-a');
  writeFileSync(path.join(upstream, 'ui/b.ts'), 'upstream-b');
  writeFileSync(path.join(overlays, 'ui/a.ts'), 'overlay-a');
  const target = mergeClientSources({ upstreamRoot: upstream, overlayRoot: overlays, targetRoot: path.join(root, 'merged') });
  assert.equal(readFileSync(path.join(target, 'ui/a.ts'), 'utf8'), 'overlay-a');
  assert.equal(readFileSync(path.join(target, 'ui/b.ts'), 'utf8'), 'upstream-b');
});
