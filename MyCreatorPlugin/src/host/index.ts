import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Context } from '@deepseek-ai/cordis';
import type { MyCreatorPluginConfig } from './types.ts';
import { Config, assertValidConfig } from './config/schema.ts';
import { createConfigStore } from './config/store.ts';
import { createMediaPreferencesStore, mediaProfileStateDir } from './config/media-preferences.ts';
import { createMediaService } from './media/service.ts';
import { createSubmissionStore } from './media/submissions.ts';
import { createAutoSave } from './media/auto-save.ts';
import { createPrivateAssetStore } from './media/private-assets.ts';
import { createUiBridge } from './ui/bridge.ts';
import { registerRoutes } from './routes/register.ts';
import { registerTools } from './tools/register.ts';
import { registerBundledSkills } from './skills/register.ts';
import { registerOutlineGuard } from './hooks/outline-guard.ts';
import { createNovelService } from './novel/service.ts';
import { createNovelLibrary } from './novel/library.ts';
import { createNovelSessions } from './novel/sessions.ts';
import { agentModelPreference, applyAgentModel } from './llm/agent-model.ts';
import { NovelError } from './novel/errors.ts';
import { assertNovelPipelineTree } from './novel/files.ts';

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
  const mediaStateDir = mediaProfileStateDir(configStore.stateDir, process.env, (ctx as any).get?.('profileContext'));
  const mediaPreferences = createMediaPreferencesStore(mediaStateDir);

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
  const submissions = createSubmissionStore(join(mediaStateDir, 'submissions'), media, {
    privateAssets: createPrivateAssetStore(join(mediaStateDir, 'references')),
    legacyDirectory: configStore.submissionsDir,
  });
  const autoSave = createAutoSave({ ctx, media, submissions, isEnabled: () => media.getConfig().autoSaveEnabled !== false });
  ctx.effect(() => () => autoSave.dispose(), 'mycreator: auto-save cleanup');
  const uiBridge = createUiBridge();
  const host = ctx as any;
  const novelLibrary = createNovelLibrary({
    directory: join(mediaStateDir, 'novels'),
    workspaceRegistry: () => host.get?.('workspaceRegistry'),
    workspaceController: () => host.get?.('workspaceController'),
    hasActiveRun: (path) => novel.hasActiveRun(path),
  });
  const novelSessions = createNovelSessions(ctx);
  const requireRegisteredRoot = async (root: string) => {
    const work = await novelLibrary.findByPath(root);
    if (!work) throw new NovelError('novel_library_required', '小说未登记，请从「我的作品」打开');
    return work;
  };
  const novel = createNovelService(ctx, {
    async templateForRoot(root) {
      const { templateId, templateVersion } = await requireRegisteredRoot(root);
      if (templateId && typeof templateVersion === 'number') return { templateId, templateVersion };
    },
    async assertSession(root, sessionId, signal) {
      const work = await requireRegisteredRoot(root);
      await novelSessions.assert(work, sessionId, signal);
    },
    async assertRunRoot(root) {
      const work = await requireRegisteredRoot(root);
      const current = await novelLibrary.resolve(work.novelId, { write: true });
      assertNovelPipelineTree(current.path);
    },
    async applyAgentModel(sessionId) {
      await applyAgentModel(ctx, sessionId, agentModelPreference(media.getConfig()));
    },
  });

  registerBundledSkills(ctx, packageRoot);
  registerOutlineGuard(ctx);
  registerTools({ ctx, media, submissions, uiBridge, novel, novelLibrary, novelSessions, getDefaultWorkspace });
  registerRoutes({ ctx, media, diag, configStore, submissions, autoSave, uiBridge, novel, novelLibrary, novelSessions, mediaPreferences, getDefaultWorkspace, packageRoot });
  try {
    autoSave.resumePending();
  } catch {
    /* 恢复失败不影响插件启动；进行中的提交仍可通过客户端轮询刷新 */
  }
}

export default { name, inject, Config, apply };
