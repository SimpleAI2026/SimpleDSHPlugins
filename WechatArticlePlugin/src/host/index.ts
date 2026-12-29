import type { Context } from '@deepseek-ai/cordis';
import type { DomainFacility } from '@deepseek-ai/dsh-storage-domain';
import { Config, normalizeConfig, type WechatArticleConfig } from './config.ts';
import type { DirectoryPickerLike } from './folders.ts';
import { registerWechatRoutes } from './routes.ts';
import { DraftStore } from './storage.ts';
import { registerWechatTools } from './tools.ts';

export { Config } from './config.ts';
export const name = 'wechat-article';
export const inject = ['tools', 'storageDomain'];

export function apply(ctx: Context, rawConfig?: Partial<WechatArticleConfig>): void {
  const config = normalizeConfig(rawConfig);
  const draftStore = new DraftStore({
    facility: (ctx as unknown as { storageDomain: DomainFacility }).storageDomain,
    defaultTheme: config.defaultTheme,
    linkToFootnote: config.linkToFootnote,
    maxSourceBytes: config.maxSourceBytes,
  });
  const panelAuthorizedDirs = new Set<string>();

  void draftStore.open().catch(() => {});

  const routes = registerWechatRoutes(ctx, {
    config,
    draftStore,
    panelAuthorizedDirs,
    // directoryPicker 是可选能力：使用时读取，不声明为启动依赖。
    getDirectoryPicker: () => (ctx as unknown as { get?(name: string): unknown }).get?.('directoryPicker') as DirectoryPickerLike | undefined,
  });
  const disposeTools = registerWechatTools(ctx, config);

  ctx.effect(() => async () => {
    disposeTools();
    panelAuthorizedDirs.clear();
    await routes.dispose();
    // 等领域关闭完成，避免热重载时同名领域仍处于打开状态。
    await draftStore.close();
  });
}

export default { name, inject, Config, apply };
