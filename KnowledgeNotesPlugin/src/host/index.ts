import type { Context } from '@deepseek-ai/cordis';
import { Config, normalizeConfig, type KnowledgeNotesConfig } from './config.ts';
import { registerKnowledgeRoutes } from './routes.ts';
import { KnowledgeService, type DirectoryPickerLike } from './service.ts';
import { VaultStore, type StorageDomainService } from './storage.ts';
import { registerKnowledgeTools } from './tools.ts';
import type { DshFsLike } from './vault-fs.ts';

export { Config } from './config.ts';
export const name = 'knowledge-notes';
export const inject = ['tools'];

export function apply(ctx: Context, rawConfig?: Partial<KnowledgeNotesConfig>): void {
  const config = normalizeConfig(rawConfig);
  const dshStorage = (ctx as unknown as { storageDomain?: StorageDomainService }).storageDomain;
  const dshFs = (ctx as unknown as { fs?: DshFsLike }).fs;
  const directoryPicker = (ctx as unknown as { directoryPicker?: DirectoryPickerLike }).directoryPicker;

  const store = new VaultStore({ service: dshStorage, memoryFallback: true });
  const service = new KnowledgeService({
    config,
    store,
    dshFs,
    directoryPicker,
  });

  void service.init().catch(() => {
    // Runtime storage unavailability is surfaced cleanly on API calls
  });

  const routes = registerKnowledgeRoutes(ctx, service);
  const disposeTools = registerKnowledgeTools(ctx, service);

  ctx.effect(() => () => {
    disposeTools();
    void routes.dispose();
    void service.dispose();
  });
}

export default { name, inject, Config, apply };
