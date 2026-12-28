import type { ArticleDraft, ExposedThemeId } from '../shared/contracts.ts';
import { WxError } from './errors.ts';

export const STORAGE_SCHEMA_VERSION = 1;
export const STORAGE_DOMAIN_NAME = 'dsh-wechat-article-plugin';

export interface StorageDomainHandle {
  get?(key: string): Promise<unknown> | unknown;
  set?(key: string, value: unknown): Promise<void> | void;
  close?(): Promise<void> | void;
}

export interface StorageDomainService {
  open?(name: string, options?: { version?: number }): Promise<StorageDomainHandle> | StorageDomainHandle;
}

function defaultDraft(defaultTheme: ExposedThemeId, linkToFootnote: boolean): ArticleDraft {
  return {
    markdown: '# 公众号文章标题\n\n在这里开始编写 Markdown，右侧实时预览公众号排版效果。\n\n## 示例流程图\n\n```mermaid\ngraph LR\n  A[Markdown] --> B[文颜排版]\n  B --> C[复制到公众号]\n```\n',
    themeId: defaultTheme,
    themeParams: {},
    linkToFootnote,
    revision: 1,
    updatedAt: new Date().toISOString(),
  };
}

export class DraftStore {
  private handle: StorageDomainHandle | null = null;
  private draft: ArticleDraft;
  private closed = false;
  private readonly service?: StorageDomainService;
  private initialized = false;

  constructor(options: { service?: StorageDomainService; defaultTheme: ExposedThemeId; linkToFootnote: boolean }) {
    this.service = options.service;
    this.draft = defaultDraft(options.defaultTheme, options.linkToFootnote);
  }

  async open(): Promise<void> {
    if (this.closed) throw new WxError('STORAGE_UNAVAILABLE', 'Storage domain is closed');
    if (this.initialized) return;
    if (this.service && typeof this.service.open === 'function') {
      this.handle = await this.service.open(STORAGE_DOMAIN_NAME, { version: STORAGE_SCHEMA_VERSION });
      const raw = this.handle?.get ? await this.handle.get('draft') : undefined;
      if (raw && typeof raw === 'object' && typeof (raw as ArticleDraft).markdown === 'string') {
        this.draft = raw as ArticleDraft;
      }
    }
    this.initialized = true;
  }

  getDraft(): ArticleDraft {
    if (this.closed) throw new WxError('STORAGE_UNAVAILABLE', 'Storage domain is closed');
    return structuredClone(this.draft);
  }

  async saveDraft(next: Omit<ArticleDraft, 'revision' | 'updatedAt'>, expectedRevision?: number): Promise<ArticleDraft> {
    if (this.closed) throw new WxError('STORAGE_UNAVAILABLE', 'Storage domain is closed');
    if (expectedRevision !== undefined && expectedRevision !== this.draft.revision) {
      throw new WxError('DRAFT_CONFLICT', 'Draft was updated in another window', {
        expectedRevision,
        currentRevision: this.draft.revision,
        currentDraft: this.draft,
      });
    }
    const updated: ArticleDraft = {
      ...next,
      revision: this.draft.revision + 1,
      updatedAt: new Date().toISOString(),
    };
    if (this.handle && typeof this.handle.set === 'function') {
      await this.handle.set('draft', updated);
    }
    this.draft = updated;
    return structuredClone(updated);
  }

  async close(): Promise<void> {
    this.closed = true;
    const h = this.handle;
    this.handle = null;
    if (h && typeof h.close === 'function') await h.close();
  }
}
