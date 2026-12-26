import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { checkUpstream, sha256File, type UpstreamReport } from '../scripts/upstream-core.mjs';
import { acceptUpstream } from '../scripts/upstream-sync.mjs';

const PROJECT_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const BASELINE = '1111111111111111111111111111111111111111';
const CAPABILITIES = [
  'multica-issue-tracking',
  'multica-inbox',
  'multica-team-management',
  'multica-agent-execution',
  'multica-dsh-workbench',
  'multica-upstream-synchronization',
];

function write(root: string, relative: string, content: string | Uint8Array) {
  const target = path.join(root, ...relative.split('/'));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
  return target;
}

function fixture(t: TestContext) {
  mkdirSync(path.join(PROJECT_ROOT, '.cache'), { recursive: true });
  const root = mkdtempSync(path.join(PROJECT_ROOT, '.cache', 'upstream-check-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const plugin = path.join(root, 'plugin');
  const upstream = path.join(root, 'upstream');
  const source = 'packages/views/test.tsx';
  write(upstream, source, 'export const value = 1;\n');
  write(upstream, 'LICENSE', 'test license\n');
  write(upstream, 'NOTICE', 'test notice\n');
  write(plugin, `upstream/${source}`, readFileSync(path.join(upstream, source)));
  write(plugin, 'LICENSE', 'test license\n');
  write(plugin, 'NOTICE', 'test notice\n');
  write(plugin, 'src/client/app/Test.tsx', 'export const Test = () => null;\n');
  write(plugin, 'test/client/test.test.ts', '// fixture\n');
  copyFileSync(path.join(PROJECT_ROOT, 'upstream/manifest.schema.json'), write(plugin, 'upstream/manifest.schema.json', ''));
  const features = Array.from({ length: 22 }, (_, index) => ({
    id: `feature.f${String(index).padStart(2, '0')}`,
    capability: CAPABILITIES[index % CAPABILITIES.length],
    entries: [source],
    pluginEntries: ['src/client/app/Test.tsx'],
    tests: ['test/client/test.test.ts'],
  }));
  const manifest = {
    schemaVersion: 1,
    upstream: {
      repository: 'fixture',
      commit: BASELINE,
      description: 'fixture',
      syncedAt: '2026-01-01T00:00:00Z',
      licenseSha256: sha256File(path.join(upstream, 'LICENSE')),
      noticeSha256: sha256File(path.join(upstream, 'NOTICE')),
    },
    capabilities: CAPABILITIES,
    features,
    files: [{
      source,
      mirror: `upstream/${source}`,
      mode: 'verbatim',
      features: ['feature.f00'],
      tests: ['test/client/test.test.ts'],
      status: 'active',
      sourceSha256: sha256File(path.join(upstream, source)),
      mirrorSha256: sha256File(path.join(plugin, 'upstream', source)),
    }],
    clientSupportFiles: [],
    externalDependencies: [],
  };
  write(plugin, 'upstream/manifest.json', `${JSON.stringify(manifest, null, 2)}\n`);
  return { plugin, upstream, manifestPath: path.join(plugin, 'upstream/manifest.json'), source };
}

function codes(report: UpstreamReport) {
  return report.errors.map((item) => item.code);
}

test('accepts a clean baseline', (t) => {
  const { plugin, upstream } = fixture(t);
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, true, JSON.stringify(report.errors));
  assert.deepEqual(report.errors, []);
});

test('rejects a missing mirror', (t) => {
  const { plugin, upstream, source } = fixture(t);
  rmSync(path.join(plugin, 'upstream', source));
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('missing'));
});

test('rejects an extra mirror', (t) => {
  const { plugin, upstream } = fixture(t);
  write(plugin, 'upstream/packages/views/extra.ts', 'export {};\n');
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('extra'));
});

test('rejects mirror hash drift', (t) => {
  const { plugin, upstream, source } = fixture(t);
  write(plugin, `upstream/${source}`, 'export const value = 2;\n');
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('hash-mismatch'));
});

test('rejects a source commit different from the baseline', (t) => {
  const { plugin, upstream } = fixture(t);
  const report = checkUpstream({
    pluginRoot: plugin,
    sourceRoot: upstream,
    sourceCommit: '2222222222222222222222222222222222222222',
  });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('baseline-mismatch'));
});

test('rejects a source path outside the upstream root', (t) => {
  const { plugin, upstream, manifestPath } = fixture(t);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.files[0].source = '../outside.ts';
  writeFileSync(manifestPath, JSON.stringify(manifest));
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('unsafe-path'));
});

test('reports a newly introduced upstream import', (t) => {
  const { plugin, upstream, source } = fixture(t);
  write(upstream, 'packages/views/new.ts', 'export const added = true;\n');
  write(upstream, source, "import { added } from './new.ts';\nexport const value = added;\n");
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('unregistered-import'));
  assert.ok(report.changes.added.some((item) => item.source === 'packages/views/new.ts'));
});

test('accepts an explicitly excluded upstream import', (t) => {
  const { plugin, upstream, source, manifestPath } = fixture(t);
  const excludedSource = 'packages/views/excluded.ts';
  write(upstream, excludedSource, 'export const excluded = true;\n');
  write(upstream, source, "import { excluded } from './excluded.ts';\nexport const value = excluded;\n");
  write(plugin, `upstream/${source}`, readFileSync(path.join(upstream, source)));
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.files[0].sourceSha256 = sha256File(path.join(upstream, source));
  manifest.files[0].mirrorSha256 = sha256File(path.join(plugin, 'upstream', source));
  manifest.files.push({
    source: excludedSource,
    mode: 'excluded',
    features: ['feature.f00'],
    tests: [],
    status: 'active',
    sourceSha256: sha256File(path.join(upstream, excludedSource)),
    reason: 'Unsupported fixture feature',
  });
  writeFileSync(manifestPath, JSON.stringify(manifest));
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, true, JSON.stringify(report.errors));
});

test('rejects an unregistered client page', (t) => {
  const { plugin, upstream } = fixture(t);
  write(plugin, 'src/client/app/ExtraPage.tsx', 'export const ExtraPage = () => null;\n');
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: BASELINE });
  assert.equal(report.ok, false);
  assert.ok(codes(report).includes('unregistered-client-file'));
});

test('accepts only an explicitly reviewed verbatim modification without advancing the baseline', (t) => {
  const { plugin, upstream, source } = fixture(t);
  const candidate = '3333333333333333333333333333333333333333';
  write(upstream, source, 'export const value = 3;\n');
  const report = checkUpstream({
    pluginRoot: plugin,
    sourceRoot: upstream,
    sourceCommit: candidate,
    candidate,
    writeReport: true,
  });
  assert.equal(report.changes.modified.length, 1, JSON.stringify(report.errors));
  const result = acceptUpstream({ pluginRoot: plugin, reportId: report.id, files: [source] });
  assert.deepEqual(result.accepted, [source]);
  assert.equal(result.baselineCommit, BASELINE);
  assert.equal(readFileSync(path.join(plugin, 'upstream', source), 'utf8'), 'export const value = 3;\n');
  const manifest = JSON.parse(readFileSync(path.join(plugin, 'upstream/manifest.json'), 'utf8'));
  assert.equal(manifest.upstream.commit, BASELINE);
  assert.equal(manifest.files[0].sourceSha256, sha256File(path.join(upstream, source)));
  assert.ok(report.reportDir);
  assert.ok(report.reportDir.startsWith(path.join(plugin, '.cache', 'upstream')));
});

test('reports overlay conflicts and refuses to auto-accept them', (t) => {
  const { plugin, upstream, source, manifestPath } = fixture(t);
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  manifest.files[0].mode = 'overlay';
  manifest.files[0].overlay = 'overlays/packages/views/test.tsx';
  writeFileSync(manifestPath, JSON.stringify(manifest));
  write(plugin, manifest.files[0].overlay, 'export const value = 0;\n');
  const candidate = '4444444444444444444444444444444444444444';
  write(upstream, source, 'export const value = 4;\n');
  const report = checkUpstream({
    pluginRoot: plugin,
    sourceRoot: upstream,
    sourceCommit: candidate,
    candidate,
    writeReport: true,
  });
  assert.equal(report.changes['overlay-conflict'].length, 1);
  assert.throws(
    () => acceptUpstream({ pluginRoot: plugin, reportId: report.id, files: [source] }),
    /Only reviewed, modified verbatim/,
  );
  assert.equal(readFileSync(path.join(plugin, 'upstream', source), 'utf8'), 'export const value = 1;\n');
});

test('reports deleted sources at a candidate commit', (t) => {
  const { plugin, upstream, source } = fixture(t);
  const candidate = '5555555555555555555555555555555555555555';
  rmSync(path.join(upstream, source));
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: candidate, candidate });
  assert.equal(report.changes.deleted.length, 1);
  assert.equal(report.changes.deleted[0]?.source, source);
});

test('reports license changes as a separate review gate', (t) => {
  const { plugin, upstream } = fixture(t);
  const candidate = '6666666666666666666666666666666666666666';
  write(upstream, 'LICENSE', 'changed license\n');
  const report = checkUpstream({ pluginRoot: plugin, sourceRoot: upstream, sourceCommit: candidate, candidate });
  assert.equal(report.changes['license-review'].length, 1);
  assert.equal(report.changes['license-review'][0]?.path, 'LICENSE');
});

test('runs the documented candidate and accept CLI flow in a temporary git upstream', (t) => {
  const { plugin, upstream, source } = fixture(t);
  write(upstream, source, 'export const value = 7;\n');
  execFileSync('git', ['init', '--quiet'], { cwd: upstream });
  execFileSync('git', ['add', '.'], { cwd: upstream });
  execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', 'commit', '--quiet', '-m', 'candidate'], { cwd: upstream });
  const candidate = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: upstream, encoding: 'utf8' }).trim();
  const candidateOutput = execFileSync(process.execPath, [
    'scripts/upstream-sync.mjs',
    '--plugin-root', plugin,
    '--candidate', candidate,
    '--source', upstream,
  ], { cwd: PROJECT_ROOT, encoding: 'utf8' });
  const reportLine = candidateOutput.split('\n').find((line) => line.startsWith('Candidate report: '));
  assert.ok(reportLine);
  const reportDir = reportLine.slice('Candidate report: '.length);
  assert.ok(reportDir.startsWith(path.join(plugin, '.cache', 'upstream')), JSON.stringify({ reportDir, expected: path.join(plugin, '.cache', 'upstream') }));
  execFileSync(process.execPath, [
    'scripts/upstream-sync.mjs',
    '--plugin-root', plugin,
    '--accept', path.basename(reportDir),
    '--file', source,
  ], { cwd: PROJECT_ROOT, encoding: 'utf8' });
  assert.equal(readFileSync(path.join(plugin, 'upstream', source), 'utf8'), 'export const value = 7;\n');
  const manifest = JSON.parse(readFileSync(path.join(plugin, 'upstream/manifest.json'), 'utf8'));
  assert.equal(manifest.upstream.commit, BASELINE);
});
