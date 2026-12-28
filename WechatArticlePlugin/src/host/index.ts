import type { Context } from '@deepseek-ai/cordis';
import { Config, normalizeConfig, type WechatArticleConfig } from './config.ts';
import { registerWechatRoutes } from './routes.ts';
import { DraftStore, type StorageDomainService } from './storage.ts';
import { registerWechatTools } from './tools.ts';

export { Config } from './config.ts';
export const name = 'wechat-article';
export const inject = ['tools'];

export function apply(ctx: Context, rawConfig?: Partial<WechatArticleConfig>): void {
  const config = normalizeConfig(rawConfig);
  const dshStorage = (ctx as unknown as { storageDomain?: StorageDomainService }).storageDomain;
  const draftStore = new DraftStore({
    service: dshStorage,
    defaultTheme: config.defaultTheme,
    linkToFootnote: config.linkToFootnote,
  });
  const panelAuthorizedDirs = new Set<string>();

  void draftStore.open().catch(() => {});

  const routes = registerWechatRoutes(ctx, { config, draftStore, panelAuthorizedDirs });
  const disposeTools = registerWechatTools(ctx, config);

  ctx.effect(() => () => {
    disposeTools();
    void routes.dispose();
    void draftStore.close();
    panelAuthorizedDirs.clear();
  });
}

export default { name, inject, Config, apply };
