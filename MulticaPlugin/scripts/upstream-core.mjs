import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadAndValidateManifest } from './manifest-schema.mjs';
import { assertPortableRelative, resolveInside, walkFiles } from './upstream-fs.mjs';
import { scanUpstreamImports } from './upstream-imports.mjs';

export { assertPortableRelative, resolveInside, walkFiles } from './upstream-fs.mjs';

export const DEFAULT_PLUGIN_ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));

export function sha256File(filePath) {
  return createHash('sha256').update(readFileSync(filePath)).digest('hex');
}

export function readGitCommit(sourceRoot) {
  return execFileSync('git', ['-C', sourceRoot, 'rev-parse', 'HEAD'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

function error(code, message, extra = {}) {
  return { code, message, ...extra };
}

function warning(code, message, extra = {}) {
  return { code, message, ...extra };
}

function checkExisting(filePath, root, relative, label, errors, code) {
  try {
    const resolved = resolveInside(root, relative, label);
    if (!existsSync(resolved)) {
      errors.push(error(code, `${label} is missing: ${relative}`, { path: relative }));
      return null;
    }
    return resolved;
  } catch (cause) {
    errors.push(error('unsafe-path', cause instanceof Error ? cause.message : String(cause), { path: relative }));
    return null;
  }
}

function reportMarkdown(report) {
  const lines = [
    '# Multica upstream check',
    '',
    `- Baseline: \`${report.baselineCommit}\``,
    `- Candidate: \`${report.candidateCommit}\``,
    `- Status: ${report.ok ? 'PASS' : 'FAIL'}`,
    `- Errors: ${report.errors.length}`,
    `- Warnings: ${report.warnings.length}`,
    '',
    '## Errors',
    '',
    ...(report.errors.length ? report.errors.map((item) => `- [${item.code}] ${item.message}`) : ['- None']),
    '',
    '## Warnings',
    '',
    ...(report.warnings.length ? report.warnings.map((item) => `- [${item.code}] ${item.message}`) : ['- None']),
    '',
  ];
  for (const [kind, items] of Object.entries(report.changes)) {
    lines.push(`## ${kind}`, '', ...(items.length ? items.map((item) => `- ${item.source ?? item.path}: ${item.message ?? ''}`) : ['- None']), '');
  }
  return lines.join('\n');
}

export function writeUpstreamReport(pluginRoot, report) {
  const directory = resolveInside(pluginRoot, `.cache/upstream/${report.id}`, 'report directory');
  mkdirSync(directory, { recursive: true });
  writeFileSync(path.join(directory, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(path.join(directory, 'report.md'), reportMarkdown(report));
  return directory;
}

export function checkUpstream({
  pluginRoot = DEFAULT_PLUGIN_ROOT,
  sourceRoot = path.resolve(pluginRoot, '../thirdparty/multica'),
  candidate = null,
  sourceCommit,
  allowPlanned = false,
  writeReport = false,
} = {}) {
  const resolvedPluginRoot = realpathSync(pluginRoot);
  const resolvedSourceRoot = realpathSync(sourceRoot);
  const manifestPath = resolveInside(resolvedPluginRoot, 'upstream/manifest.json', 'manifest');
  const schemaPath = resolveInside(resolvedPluginRoot, 'upstream/manifest.schema.json', 'manifest schema');
  const manifest = loadAndValidateManifest(manifestPath, schemaPath);
  const baselineCommit = manifest.upstream.commit;
  const actualSourceCommit = sourceCommit ?? readGitCommit(resolvedSourceRoot);
  const candidateCommit = actualSourceCommit;
  if (!/^[0-9a-f]{40}$/.test(candidateCommit)) throw new Error(`Invalid source commit: ${candidateCommit}`);
  if (candidate && candidate !== actualSourceCommit) {
    throw new Error(`Candidate ${candidate} does not match source HEAD ${actualSourceCommit}`);
  }
  const errors = [];
  const warnings = [];
  const changes = { added: [], modified: [], deleted: [], 'overlay-conflict': [], 'license-review': [] };

  if (candidateCommit !== baselineCommit) {
    const item = error(
      'baseline-mismatch',
      `Source commit ${candidateCommit} differs from manifest baseline ${baselineCommit}`,
      { baselineCommit, candidateCommit },
    );
    if (candidate) warnings.push(item);
    else errors.push(item);
  }

  const fileBySource = new Map();
  for (const [index, file] of manifest.files.entries()) {
    let portableSource;
    try {
      portableSource = assertPortableRelative(file.source, `files[${index}].source`);
    } catch (cause) {
      errors.push(error('unsafe-path', cause instanceof Error ? cause.message : String(cause), { path: file.source }));
      continue;
    }
    if (fileBySource.has(portableSource) && file.mode !== 'rewrite-ts') {
      errors.push(error('duplicate-source', `Duplicate non-rewrite source: ${portableSource}`, { path: portableSource }));
    }
    fileBySource.set(portableSource, file);
    const sourcePath = checkExisting(resolvedSourceRoot, resolvedSourceRoot, portableSource, 'upstream source', errors, 'missing');
    if (candidate && !sourcePath) {
      changes.deleted.push(error('deleted', `Mapped source was deleted: ${portableSource}`, {
        source: portableSource,
        mode: file.mode,
        features: file.features,
      }));
    }
    if (file.status === 'planned') {
      const item = warning('planned', `Planned mapping is not implemented: ${portableSource}`, { path: portableSource });
      if (allowPlanned) warnings.push(item);
      else errors.push(item);
      continue;
    }
    if (!file.sourceSha256) {
      errors.push(error('missing-source-hash', `Active mapping lacks sourceSha256: ${portableSource}`, { path: portableSource }));
    } else if (sourcePath) {
      const actualHash = sha256File(sourcePath);
      if (actualHash !== file.sourceSha256) {
        const item = error('modified', `Upstream source hash differs from accepted baseline: ${portableSource}`, {
          source: portableSource,
          mode: file.mode,
          mirror: file.mirror,
          previousHash: file.sourceSha256,
          nextHash: actualHash,
          features: file.features,
        });
        if (candidate && file.mode === 'verbatim') changes.modified.push(item);
        else if (candidate) changes['overlay-conflict'].push(item);
        else errors.push({ ...item, code: 'source-drift' });
      }
    }
    for (const test of file.tests ?? []) {
      checkExisting(resolvedPluginRoot, resolvedPluginRoot, test, 'mapped test', errors, 'missing-test');
    }
    if (file.mode === 'rewrite-ts') {
      if (!file.target) errors.push(error('missing-target', `rewrite-ts mapping lacks target: ${portableSource}`));
      else checkExisting(resolvedPluginRoot, resolvedPluginRoot, file.target, 'rewrite target', errors, 'missing-target');
      continue;
    }
    if (file.mode === 'excluded') {
      if (!file.reason) errors.push(error('missing-exclusion-reason', `Excluded mapping lacks reason: ${portableSource}`));
      continue;
    }
    if (!file.mirror) {
      errors.push(error('missing-mirror', `${file.mode} mapping lacks mirror: ${portableSource}`));
      continue;
    }
    const mirrorPath = checkExisting(resolvedPluginRoot, resolvedPluginRoot, file.mirror, 'mirror', errors, 'missing');
    if (mirrorPath) {
      const mirrorHash = sha256File(mirrorPath);
      if (file.mirrorSha256 !== mirrorHash) {
        errors.push(error('hash-mismatch', `Mirror content hash differs from manifest: ${file.mirror}`, { path: file.mirror }));
      }
      if (file.mode === 'verbatim' && sourcePath && mirrorHash !== sha256File(sourcePath)) {
        errors.push(error('hash-mismatch', `Verbatim mirror differs from upstream: ${portableSource}`, { path: portableSource }));
      }
    }
    if (file.mode === 'overlay') {
      if (!file.overlay) errors.push(error('missing-overlay', `Overlay mapping lacks overlay: ${portableSource}`));
      else {
        const overlayPath = checkExisting(resolvedPluginRoot, resolvedPluginRoot, file.overlay, 'overlay', errors, 'missing-overlay');
        if (overlayPath && file.overlaySha256 && file.overlaySha256 !== sha256File(overlayPath)) {
          errors.push(error('hash-mismatch', `Overlay content hash differs from manifest: ${file.overlay}`, { path: file.overlay }));
        }
      }
    }
  }

  for (const feature of manifest.features) {
    for (const source of feature.entries) {
      checkExisting(resolvedSourceRoot, resolvedSourceRoot, source, `feature ${feature.id} entry`, errors, 'missing');
    }
    if (!allowPlanned) {
      for (const target of feature.pluginEntries) {
        checkExisting(resolvedPluginRoot, resolvedPluginRoot, target, `feature ${feature.id} plugin entry`, errors, 'missing-target');
      }
      for (const test of feature.tests) {
        checkExisting(resolvedPluginRoot, resolvedPluginRoot, test, `feature ${feature.id} test`, errors, 'missing-test');
      }
    }
  }

  for (const [name, expectedHash] of [['LICENSE', manifest.upstream.licenseSha256], ['NOTICE', manifest.upstream.noticeSha256]]) {
    const upstreamPath = checkExisting(resolvedSourceRoot, resolvedSourceRoot, name, `upstream ${name}`, errors, 'missing-license');
    const copiedPath = checkExisting(resolvedPluginRoot, resolvedPluginRoot, name, `plugin ${name}`, errors, 'missing-license');
    if (!expectedHash) {
      errors.push(error('missing-license-hash', `Manifest lacks ${name} hash`));
      continue;
    }
    if (upstreamPath && sha256File(upstreamPath) !== expectedHash) {
      const item = error('license-review', `${name} changed at the candidate source`, { path: name });
      if (candidate) changes['license-review'].push(item);
      else errors.push(item);
    }
    if (copiedPath && sha256File(copiedPath) !== expectedHash) {
      errors.push(error('hash-mismatch', `Packaged ${name} differs from manifest`, { path: name }));
    }
  }

  const expectedMirrors = new Set(manifest.files.filter((file) => file.status === 'active' && file.mirror).map((file) => file.mirror));
  const expectedOverlays = new Set(manifest.files.filter((file) => file.status === 'active' && file.overlay).map((file) => file.overlay));
  for (const file of walkFiles(path.join(resolvedPluginRoot, 'upstream'), 'upstream')) {
    if (['upstream/manifest.json', 'upstream/manifest.schema.json'].includes(file)) continue;
    if (!expectedMirrors.has(file)) errors.push(error('extra', `Unregistered mirror file: ${file}`, { path: file }));
  }
  for (const file of walkFiles(path.join(resolvedPluginRoot, 'overlays'), 'overlays')) {
    if (!expectedOverlays.has(file)) errors.push(error('extra', `Unregistered overlay file: ${file}`, { path: file }));
  }

  const imports = scanUpstreamImports({
    sourceRoot: resolvedSourceRoot,
    pluginRoot: resolvedPluginRoot,
    manifest,
    allowPlanned,
  });
  errors.push(...imports.errors);
  warnings.push(...imports.warnings);
  changes.added.push(...imports.added);

  const id = candidate ? `${candidate}-${randomUUID().slice(0, 8)}` : baselineCommit;
  const report = {
    id,
    generatedAt: new Date().toISOString(),
    baselineCommit,
    candidateCommit,
    sourceRoot: resolvedSourceRoot,
    ok: errors.length === 0,
    errors,
    warnings,
    changes,
    summary: {
      capabilities: manifest.capabilities.length,
      features: manifest.features.length,
      mappings: manifest.files.length,
      planned: manifest.files.filter((file) => file.status === 'planned').length,
    },
  };
  if (writeReport) report.reportDir = writeUpstreamReport(resolvedPluginRoot, report);
  return report;
}
