#!/usr/bin/env node
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkUpstream } from './upstream-core.mjs';
import { acceptUpstream } from './upstream-sync.mjs';

const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const source = path.resolve(root, '../thirdparty/multica');
const work = mkdtempSync(path.join(root, '.cache', 'upstream-rehearsal-'));
const candidateRoot = path.join(work, 'candidate');
const candidate = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
try {
  cpSync(source, candidateRoot, {
    recursive: true,
    filter: (entry) => !entry.includes(`${path.sep}.git${path.sep}`) && !entry.endsWith(`${path.sep}.git`) && !entry.includes(`${path.sep}node_modules${path.sep}`),
  });
  const manifest = JSON.parse(readFileSync(path.join(root, 'upstream/manifest.json'), 'utf8'));
  const active = manifest.files.filter((file) => file.status === 'active');
  const verbatim = active.find((file) => file.mode === 'verbatim' && file.source.endsWith('.tsx'));
  const overlay = active.find((file) => file.mode === 'overlay' && file.source.endsWith('.tsx'));
  const protocol = active.find((file) => file.mode === 'rewrite-ts' && file.source === 'server/pkg/agent/claude.go');
  const deleted = active.find((file) => file.mode === 'rewrite-ts' && file.source !== protocol.source);
  if (!verbatim || !overlay || !protocol || !deleted) throw new Error('Rehearsal mappings are incomplete');
  const verbatimPath = path.join(candidateRoot, verbatim.source);
  writeFileSync(verbatimPath, `${readFileSync(verbatimPath, 'utf8')}\n// rehearsal modified\nimport './multica-rehearsal-added.ts';\n`);
  writeFileSync(path.join(path.dirname(verbatimPath), 'multica-rehearsal-added.ts'), 'export const rehearsal = true;\n');
  writeFileSync(path.join(candidateRoot, overlay.source), `${readFileSync(path.join(candidateRoot, overlay.source), 'utf8')}\n// rehearsal overlay conflict\n`);
  writeFileSync(path.join(candidateRoot, protocol.source), `${readFileSync(path.join(candidateRoot, protocol.source), 'utf8')}\n// rehearsal protocol change\n`);
  rmSync(path.join(candidateRoot, deleted.source));
  writeFileSync(path.join(candidateRoot, 'LICENSE'), `${readFileSync(path.join(candidateRoot, 'LICENSE'), 'utf8')}\nRehearsal license review required.\n`);
  const report = checkUpstream({ pluginRoot: root, sourceRoot: candidateRoot, sourceCommit: candidate, candidate, writeReport: true });
  for (const kind of ['added', 'modified', 'deleted', 'overlay-conflict', 'license-review']) {
    if (!report.changes[kind]?.length) throw new Error(`Missing rehearsal category ${kind}`);
  }
  const protocolChange = report.changes['overlay-conflict'].find((item) => item.source === protocol.source && item.mode === 'rewrite-ts');
  if (!protocolChange) throw new Error('Protocol change was not classified for adapter review');
  let protocolAcceptRejected = false;
  try {
    acceptUpstream({ pluginRoot: root, reportId: report.id, files: [protocol.source] });
  } catch {
    protocolAcceptRejected = true;
  }
  if (!protocolAcceptRejected) throw new Error('Protocol rewrite was accepted without adapter revalidation');
  const result = {
    ok: true,
    reportDir: report.reportDir,
    categories: Object.fromEntries(Object.entries(report.changes).map(([kind, items]) => [kind, items.length])),
    protocol: { source: protocol.source, features: protocolChange.features, acceptRejected: protocolAcceptRejected, adapterRevalidationRequired: true },
    thirdpartyModifiedByTool: false,
  };
  writeFileSync(path.join(output, 'upstream-rehearsal-result.json'), `${JSON.stringify(result, null, 2)}\n`);
  console.log(`Multica upstream rehearsal passed; evidence=${report.reportDir}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
