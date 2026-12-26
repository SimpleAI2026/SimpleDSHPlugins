#!/usr/bin/env node
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkUpstream, DEFAULT_PLUGIN_ROOT, readGitCommit, resolveInside, sha256File } from './upstream-core.mjs';

export function acceptUpstream({ pluginRoot = DEFAULT_PLUGIN_ROOT, reportId, files }) {
  if (!files?.length) throw new Error('Select at least one reviewed file with --file <source>');
  const reportPath = resolveInside(pluginRoot, `.cache/upstream/${reportId}/report.json`, 'candidate report');
  const report = JSON.parse(readFileSync(reportPath, 'utf8'));
  const manifestPath = resolveInside(pluginRoot, 'upstream/manifest.json', 'manifest');
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (report.baselineCommit !== manifest.upstream.commit) {
    throw new Error('The plugin baseline changed after the candidate report was created');
  }
  if (report.changes['license-review'].length > 0) {
    throw new Error('License changes require a separate explicit review before accepting files');
  }
  const accepted = [];
  for (const source of files) {
    const change = report.changes.modified.find((item) => item.source === source);
    if (!change || change.mode !== 'verbatim') {
      throw new Error(`Only reviewed, modified verbatim files can be accepted: ${source}`);
    }
    const mapping = manifest.files.find((file) => file.source === source && file.mode === 'verbatim');
    if (!mapping || mapping.status !== 'active') throw new Error(`No active verbatim mapping: ${source}`);
    const sourcePath = resolveInside(report.sourceRoot, source, 'candidate source');
    const mirrorPath = resolveInside(pluginRoot, mapping.mirror, 'mirror');
    const actualHash = sha256File(sourcePath);
    if (actualHash !== change.nextHash) {
      throw new Error(`Candidate content changed after report generation: ${source}`);
    }
    copyFileSync(sourcePath, mirrorPath);
    mapping.sourceSha256 = actualHash;
    mapping.mirrorSha256 = sha256File(mirrorPath);
    accepted.push(source);
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  return { accepted, baselineCommit: manifest.upstream.commit, candidateCommit: report.candidateCommit };
}

function parseArgs(argv) {
  const options = { files: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--plugin-root') options.pluginRoot = path.resolve(argv[++index] ?? '');
    else if (arg === '--source') options.sourceRoot = path.resolve(argv[++index] ?? '');
    else if (arg === '--candidate') options.candidate = argv[++index];
    else if (arg === '--accept') options.accept = argv[++index];
    else if (arg === '--file') options.files.push(argv[++index]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  const pluginRoot = options.pluginRoot ?? DEFAULT_PLUGIN_ROOT;
  if (options.accept) {
    const result = acceptUpstream({ pluginRoot, reportId: options.accept, files: options.files });
    console.log(JSON.stringify(result, null, 2));
    console.log('The accepted baseline remains unchanged; run all mapped tests before updating it.');
    return;
  }
  if (!options.candidate) throw new Error('Use --candidate <commit> or --accept <report-id> --file <source>');
  const sourceRoot = options.sourceRoot ?? path.resolve(pluginRoot, '../thirdparty/multica');
  const actualCommit = readGitCommit(sourceRoot);
  if (actualCommit !== options.candidate) throw new Error(`Candidate does not match source HEAD: ${actualCommit}`);
  const report = checkUpstream({
    pluginRoot,
    candidate: options.candidate,
    sourceRoot,
    allowPlanned: true,
    writeReport: true,
  });
  console.log(`Candidate report: ${report.reportDir}`);
  for (const [kind, items] of Object.entries(report.changes)) console.log(`${kind}: ${items.length}`);
  console.log('Review report.md, then accept individual verbatim files with --file.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main();
  } catch (cause) {
    console.error(cause instanceof Error ? cause.message : String(cause));
    process.exitCode = 1;
  }
}
