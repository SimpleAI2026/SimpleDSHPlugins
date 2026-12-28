import { spawnSync } from 'node:child_process';
export async function dismissPreviewNotice(page) {
  const button = page.getByRole('button', { name: /^(继续|Continue)$/ });
  const visible = await button.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false);
  if (visible) await button.click();
}

export async function dismissOnboarding(page) {
  const close = page.getByRole('button', { name: /^(关闭|Close)$/ });
  const visible = await close.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false);
  if (visible) await close.click();
}

export async function openMultica(page) {
  await dismissPreviewNotice(page);
  await dismissOnboarding(page);
  await page.getByRole('button', { name: 'Multica', exact: true }).click({ timeout: 5000 });
  await page.locator('.multica-plugin').waitFor({ state: 'visible' });
  await dismissOnboarding(page);
}

/**
 * Installs a staged plugin bundle into an isolated profile. When the running DSH is
 * newer than the plugin's declared engines range, accepts the risk for that exact
 * plugin/DSH version inside the temporary profile only (never a user profile).
 */
export function installPluginBundle({ dsh, profile, bundle, env, cwd, version }) {
  const run = (args) => spawnSync(dsh, args, { cwd, env, encoding: 'utf8', shell: false, maxBuffer: 4 * 1024 * 1024 });
  const addArgs = ['plugin', '--profile', profile, 'add', bundle];
  let result = run(addArgs);
  if (result.status !== 0 && /allow-version/.test(result.stderr ?? '')) {
    const dshVersion = (run(['-V']).stdout ?? '').trim().split(/\s+/).pop();
    if (!dshVersion) throw new Error(`Unable to read DSH version: ${result.stderr}`);
    const allow = run(['plugin', '--profile', profile, 'allow-version', `dsh-multica-plugin@${version}`, '--dsh-version', dshVersion, '--accept-risk']);
    if (allow.status !== 0) throw new Error(`allow-version failed: ${allow.error ?? allow.stderr}`);
    console.warn(`[harness] accepted incompatible plugin ${version} for isolated DSH ${dshVersion}`);
    result = run(addArgs);
  }
  if (result.status !== 0) throw new Error(`${addArgs.join(' ')} failed: ${result.error ?? result.stderr}`);
  return result;
}
