import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Context } from '@deepseek-ai/cordis';
import type { MyCreatorPluginConfig } from './types.ts';
import { Config, assertValidConfig } from './config/schema.ts';
import { createConfigStore } from './config/store.ts';
import { createMediaService } from './media/service.ts';
import { createSubmissionStore } from './media/submissions.ts';
import { createUiBridge } from './ui/bridge.ts';
import { registerRoutes } from './routes/register.ts';
import { registerTools } from './tools/register.ts';
import { registerBundledSkills } from './skills/register.ts';
import { registerOutlineGuard } from './hooks/outline-guard.ts';

export { Config };
export const name = 'mycreator';
export const inject = ['tools'];

function resolvePackageRoot(): string {
  let cur = dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 3; i += 1) {
    if (existsSync(join(cur, 'package.json'))) return cur;
    cur = dirname(cur);
  }
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

export async function apply(ctx: Context, rawConfig: MyCreatorPluginConfig = {}) {
  assertValidConfig(rawConfig);

  const packageRoot = resolvePackageRoot();
  const configStore = createConfigStore(rawConfig.stateDir);
  const resolvedConfig = await configStore.resolveConfig(rawConfig, ctx);

  const getDefaultWorkspace = (): string | undefined => {
    try {
      const wsReg = (ctx as any).get?.('workspaceRegistry');
      const listed = typeof wsReg?.list === 'function' ? wsReg.list() : undefined;
      if (Array.isArray(listed) && listed[0]?.cwd) return listed[0].cwd;
    } catch {
      /* ignore */
    }
    try {
      const wd = (ctx as any).get?.('workingDirectory');
      if (wd && typeof wd.path === 'string' && wd.path) return wd.path;
      // In real DSH 0.2.2-rc.5, workingDirectory.current(session) requires a Session argument;
      // only call zero-arg current() when length === 0 (e.g. unit test mocks).
      if (wd && typeof wd.current === 'function' && wd.current.length === 0) return wd.current();
    } catch {
      /* ignore */
    }
    return undefined;
  };

  const diag = { registered: false, error: null as string | null, connection: false };
  const media = createMediaService(
    resolvedConfig,
    getDefaultWorkspace,
    (channelId: string) => configStore.isChannelVerified(channelId),
  );
  const submissions = createSubmissionStore(configStore.submissionsDir, media);
  const uiBridge = createUiBridge();

  registerBundledSkills(ctx, packageRoot);
  registerOutlineGuard(ctx);
  registerTools({ ctx, media, submissions, uiBridge, getDefaultWorkspace });
  registerRoutes({ ctx, media, diag, configStore, submissions, uiBridge, getDefaultWorkspace, packageRoot });
}

export default { name, inject, Config, apply };
