import type { Context } from '@deepseek-ai/cordis';
import type { DomainFacility } from '@deepseek-ai/dsh-storage-domain';
import { Config, normalizeConfig, type KnowledgeNotesConfig } from './config.ts';
import { registerKnowledgeRoutes } from './routes.ts';
import { KnowledgeService, type DirectoryPickerLike } from './service.ts';
import { VaultStore } from './storage.ts';
import { registerKnowledgeTools } from './tools.ts';
import type { DshFsLike } from './vault-fs.ts';

export { Config } from './config.ts';
export const name = 'knowledge-notes';
export const inject = ['tools', 'storageDomain'];

export function apply(ctx: Context, rawConfig?: Partial<KnowledgeNotesConfig>): void {
  const config = normalizeConfig(rawConfig);
  const store = new VaultStore((ctx as unknown as { storageDomain: DomainFacility }).storageDomain);
  // fs 与 directoryPicker 是可选能力：用 ctx.get 在使用时读取，不声明为启动依赖。
  const optional = <T>(key: string) => (ctx as unknown as { get(k: string): unknown }).get(key) as T | undefined;
  const service = new KnowledgeService({
    config,
    store,
    getFs: () => optional<DshFsLike>('fs'),
    getDirectoryPicker: () => optional<DirectoryPickerLike>('directoryPicker'),
  });

  void service.ready().catch(() => {
    // 失败原因在每次接口调用时返回给面板
  });

  const routes = registerKnowledgeRoutes(ctx, service);
  const disposeTools = registerKnowledgeTools(ctx, service);

  ctx.effect(() => async () => {
    disposeTools();
    await routes.dispose();
    // 等领域关闭完成，避免热重载时同名领域仍处于打开状态。
    await service.dispose();
  });
}

export default { name, inject, Config, apply };
