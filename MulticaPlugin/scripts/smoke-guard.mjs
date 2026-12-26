import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const REAL_SMOKE_ENV = 'MULTICA_RUN_REAL_AGENT_SMOKE';

export function pluginRoot() {
  return path.resolve(fileURLToPath(new URL('..', import.meta.url)));
}

export function checkRealSmokeAuthorization(env = process.env, argv = process.argv.slice(2)) {
  if (env[REAL_SMOKE_ENV] !== '1') {
    return { ok: false, reason: `Real agent smoke is disabled. Explicit authorization requires ${REAL_SMOKE_ENV}=1 AND --authorize.` };
  }
  if (!argv.includes('--authorize')) {
    return { ok: false, reason: `Missing explicit --authorize flag. Both ${REAL_SMOKE_ENV}=1 and --authorize are required.` };
  }
  return { ok: true, reason: null };
}

export function createSmokeRepository(prefix) {
  const base = path.join(pluginRoot(), '.cache', 'smoke');
  mkdirSync(base, { recursive: true });
  const fixture = mkdtempSync(path.join(base, prefix));
  const repository = path.join(fixture, 'repository');
  mkdirSync(repository, { recursive: true });
  const git = (...args) => {
    const result = spawnSync('git', ['-C', repository, ...args], { shell: false, encoding: 'utf8' });
    if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  };
  git('init');
  git('config', 'user.email', 'multica-smoke@example.invalid');
  git('config', 'user.name', 'Multica Smoke');
  writeFileSync(path.join(repository, 'README.md'), '# Multica synthetic smoke\n');
  git('add', 'README.md');
  git('commit', '-m', 'Initial smoke fixture');
  return { fixture, repository };
}

export function argValue(argv, flag) {
  const inline = argv.find((arg) => arg.startsWith(`${flag}=`));
  if (inline) return inline.slice(flag.length + 1);
  const index = argv.indexOf(flag);
  return index >= 0 ? argv[index + 1] : undefined;
}
