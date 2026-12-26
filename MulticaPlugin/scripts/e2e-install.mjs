#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DSH = process.env.DSH_CLI ?? '/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh';
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const home = mkdtempSync(path.join(output, 'install-home-'));
const env = { ...process.env, DSH_HOME: home };
function dsh(args) {
  const result = spawnSync(DSH, args, { cwd: root, env, encoding: 'utf8', shell: false, maxBuffer: 4 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(`${args.join(' ')} failed: ${result.stderr}${result.stdout}`);
  return result.stdout;
}
const checks = [];
dsh(['--profile', 'multica-dev', '--from-default-profile', 'web', '--dump-config']);
dsh(['plugin', '--profile', 'multica-dev', 'add', root]);
const installed = dsh(['--profile', 'multica-dev', '--dump-config']);
if (!installed.includes('dsh-multica-plugin')) throw new Error('Installed plugin layer is missing');
checks.push('clean-install');
dsh(['plugin', '--profile', 'multica-dev', 'add', root]);
const upgraded = dsh(['--profile', 'multica-dev', '--dump-config']);
if (!upgraded.includes('dsh-multica-plugin')) throw new Error('Upgrade lost the plugin layer');
checks.push('repeat-add-upgrade');
dsh(['plugin', '--profile', 'multica-dev', 'remove', 'dsh-multica-plugin']);
const removed = dsh(['--profile', 'multica-dev', '--dump-config']);
if (removed.includes('dsh-multica-plugin')) throw new Error('Uninstall left the plugin layer behind');
checks.push('uninstall');
writeFileSync(path.join(output, 'install-result.json'), `${JSON.stringify({ ok: true, checks, isolatedDshHome: home }, null, 2)}\n`);
console.log(`Multica clean install/upgrade/uninstall checks passed; evidence=${path.join(output, 'install-result.json')}`);
