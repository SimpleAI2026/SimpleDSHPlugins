#!/usr/bin/env node
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { checkUpstream, DEFAULT_PLUGIN_ROOT } from './upstream-core.mjs';

export function parseUpstreamCheckArgs(argv) {
  const options = { allowPlanned: false, writeReport: false, json: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--allow-planned') options.allowPlanned = true;
    else if (arg === '--report') options.writeReport = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--source') options.sourceRoot = path.resolve(argv[++index] ?? '');
    else if (arg === '--candidate') options.candidate = argv[++index];
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (options.candidate) options.writeReport = true;
  return options;
}

function main() {
  const options = parseUpstreamCheckArgs(process.argv.slice(2));
  const report = checkUpstream({ pluginRoot: DEFAULT_PLUGIN_ROOT, ...options });
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else {
    console.log(`Multica upstream ${report.ok ? 'PASS' : 'FAIL'}`);
    console.log(`baseline=${report.baselineCommit} candidate=${report.candidateCommit}`);
    console.log(`features=${report.summary.features} mappings=${report.summary.mappings} planned=${report.summary.planned}`);
    for (const item of report.warnings) console.warn(`warning [${item.code}] ${item.message}`);
    for (const item of report.errors) console.error(`error [${item.code}] ${item.message}`);
    if (report.reportDir) console.log(`report=${report.reportDir}`);
  }
  if (!report.ok) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
