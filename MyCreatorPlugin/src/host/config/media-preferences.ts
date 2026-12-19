import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { emptyMediaPreferences, mergeMediaPreference, normalizeMediaPreferences, parseMediaPreferencePatch } from '../../shared/media-preferences.ts';

const MAX_PREFERENCES_BYTES = 128 * 1024;

/** Profile boot provides profileContext before mounting bundles. Shell env is only a compatibility fallback. */
export function mediaProfileStateDir(stateDir: string, env: NodeJS.ProcessEnv = process.env, profileContext?: { dir?: unknown; name?: unknown }): string {
  const runtimeDir = typeof profileContext?.dir === 'string' ? profileContext.dir.trim() : '';
  const runtimeName = typeof profileContext?.name === 'string' ? profileContext.name.trim() : '';
  const dir = runtimeDir && isAbsolute(runtimeDir) ? runtimeDir : (!runtimeName ? env.DSH_PROFILE_DIR?.trim() : undefined);
  const profile = runtimeName || env.DSH_PROFILE?.trim();
  const identity = dir && isAbsolute(dir) ? `dir:${dir}` : profile ? `profile:${profile}` : '';
  if (identity) return join(stateDir, 'media-profiles', createHash('sha256').update(identity).digest('hex'));
  return join(stateDir, 'media-standalone');
}

const storeFailure = () => Object.assign(new Error('无法保存媒体偏好；当前选择仍可使用'), { code: 'media_preferences_unavailable' });

export function createMediaPreferencesStore(directory: string) {
  const filename = join(directory, 'preferences.v1.json');
  function read() {
    try {
      if (statSync(filename).size > MAX_PREFERENCES_BYTES) return emptyMediaPreferences();
      return normalizeMediaPreferences(JSON.parse(readFileSync(filename, 'utf8')));
    } catch (error) {
      if (error instanceof SyntaxError || (error as NodeJS.ErrnoException)?.code === 'ENOENT') return emptyMediaPreferences();
      throw storeFailure();
    }
  }
  function write(raw: unknown) {
    const patch = parseMediaPreferencePatch(raw);
    if (!patch) throw Object.assign(new Error('媒体偏好参数无效'), { code: 'media_preferences_invalid' });
    const next = mergeMediaPreference(read(), patch);
    const bytes = JSON.stringify(next);
    if (Buffer.byteLength(bytes) > MAX_PREFERENCES_BYTES) throw storeFailure();
    const temp = join(directory, `.preferences-${randomUUID()}`);
    try {
      mkdirSync(directory, { mode: 0o700, recursive: true });
      writeFileSync(temp, bytes, { flag: 'wx', mode: 0o600 });
      renameSync(temp, filename);
    } catch {
      try { unlinkSync(temp); } catch { /* already absent */ }
      throw storeFailure();
    }
    return next;
  }
  return { read, write };
}
