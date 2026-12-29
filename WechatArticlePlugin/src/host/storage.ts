import { defineDomain, domainTable, type Domain, type DomainFacility } from '@deepseek-ai/dsh-storage-domain';
import { z } from 'zod';
import type {
  ArticleDraft,
  DraftLibraryState,
  DraftSavePatch,
  DraftStyle,
  DraftSummary,
  DraftUiPrefs,
  ExposedThemeId,
  ThemeParams,
} from '../shared/contracts.ts';
import { deriveDraftTitle } from '../shared/draft-utils.ts';
import { WxError } from './errors.ts';

/** v1 是单份全局草稿，v2 是草稿表 + 全局指针。 */
export const STORAGE_SCHEMA_VERSION = 2;
/** 宿主要求领域名匹配 ^[a-z][a-z0-9_]*$。 */
export const STORAGE_DOMAIN_NAME = 'wechat_article';
export const LEGACY_DRAFT_ID = 'legacy-1';
const MAX_PREVIEW_DEVICE_ID_LENGTH = 64;

const themeParamsSchema = z.object({ primaryColor: z.string().optional(), fontSize: z.number().optional() });

const draftSchema = z.object({
  id: z.string().min(1),
  title: z.string(),
  titleMode: z.enum(['auto', 'manual']),
  markdown: z.string(),
  sourcePath: z.string().optional(),
  sourceVersion: z.string().optional(),
  // 不限定枚举：主题集合变化时旧草稿仍能打开。
  themeId: z.string(),
  themeParams: themeParamsSchema,
  linkToFootnote: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  revision: z.number().int().positive(),
});

/** v1 的全局草稿形状，仅用于读取迁移；新写入永不再产生。 */
const legacyDraftSchema = z.object({
  markdown: z.string(),
  sourcePath: z.string().optional(),
  themeId: z.string(),
  themeParams: themeParamsSchema,
  linkToFootnote: z.boolean(),
  revision: z.number(),
  updatedAt: z.string(),
});

const globalV2Schema = z.object({
  schemaVersion: z.literal(2),
  activeDraftId: z.string().nullable(),
  ui: z.object({ previewDeviceId: z.string() }),
  lastStyle: z.object({ themeId: z.string(), themeParams: themeParamsSchema, linkToFootnote: z.boolean() }).optional(),
  updatedAt: z.string(),
});

const globalSchema = z.union([globalV2Schema, legacyDraftSchema]);

type GlobalV2 = z.infer<typeof globalV2Schema>;
type LegacyDraft = z.infer<typeof legacyDraftSchema>;

function emptyGlobal(): GlobalV2 {
  return { schemaVersion: 2, activeDraftId: null, ui: { previewDeviceId: 'auto' }, updatedAt: new Date().toISOString() };
}

function domainSpec(initial: GlobalV2) {
  return defineDomain({
    name: STORAGE_DOMAIN_NAME,
    version: STORAGE_SCHEMA_VERSION,
    // v1 文件被后端接受后由 DraftStore.open 在内存里迁移并写成 v2 戳。
    compatibleVersions: [1],
    tables: { drafts: domainTable<string, ArticleDraft>(draftSchema) },
    global: { schema: globalSchema, initial },
  });
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function storageError(cause: unknown, prefix: string): WxError {
  return new WxError('STORAGE_UNAVAILABLE', `${prefix}：${cause instanceof Error ? cause.message : String(cause)}`);
}

export interface CreateDraftInput {
  style?: DraftStyle;
  title?: string;
  markdown?: string;
  sourcePath?: string;
  sourceVersion?: string;
}

export class DraftStore {
  private domain: Domain<ReturnType<typeof domainSpec>> | null = null;
  private opening: Promise<void> | null = null;
  private global: GlobalV2;
  private drafts = new Map<string, ArticleDraft>();
  private closed = false;
  private seq = 0;
  private readonly facility: DomainFacility;
  private readonly spec: ReturnType<typeof domainSpec>;
  private readonly defaultTheme: ExposedThemeId;
  private readonly defaultLinkToFootnote: boolean;
  private readonly maxSourceBytes: number;

  constructor(options: {
    facility: DomainFacility;
    defaultTheme: ExposedThemeId;
    linkToFootnote: boolean;
    maxSourceBytes: number;
  }) {
    this.facility = options.facility;
    this.defaultTheme = options.defaultTheme;
    this.defaultLinkToFootnote = options.linkToFootnote;
    this.maxSourceBytes = options.maxSourceBytes;
    this.global = emptyGlobal();
    this.spec = domainSpec(this.global);
  }

  /** 打开一次并复用；失败后下一次调用会重试。 */
  open(): Promise<void> {
    if (this.closed) return Promise.reject(new WxError('STORAGE_UNAVAILABLE', 'Storage domain is closed'));
    this.opening ??= this.facility.open(this.spec).then(
      async (domain) => {
        try {
          await this.load(domain);
        } catch (cause) {
          await domain.close().catch(() => {});
          throw cause instanceof WxError ? cause : storageError(cause, '无法打开本地存储');
        }
      },
    ).catch((cause: unknown) => {
      this.opening = null;
      throw cause instanceof WxError ? cause : storageError(cause, '无法打开本地存储');
    });
    return this.opening;
  }

  private async load(domain: Domain<ReturnType<typeof domainSpec>>): Promise<void> {
    const raw = domain.global.get() as unknown;
    const table = domain.table('drafts');
    const drafts = new Map<string, ArticleDraft>();
    for (const [key, value] of table.entries()) {
      drafts.set(key, clone(value));
    }

    let global: GlobalV2;
    const v2 = globalV2Schema.safeParse(raw);
    if (v2.success) {
      global = v2.data;
    } else {
      const legacy = legacyDraftSchema.safeParse(raw);
      if (!legacy.success) {
        throw new WxError('STORAGE_UNAVAILABLE', '草稿存储格式无法识别，已保留原数据');
      }
      // D2：先写草稿记录，再替换全局指针；第二步失败时旧全局仍在，重开可幂等重试。
      const draft = migrateLegacyDraft(legacy.data);
      await table.put(draft.id, draft);
      global = { schemaVersion: 2, activeDraftId: draft.id, ui: { previewDeviceId: 'auto' }, updatedAt: new Date().toISOString() };
      await domain.global.set(global);
      drafts.set(draft.id, draft);
    }

    // 活动指针指向不存在的草稿：回落到最近更新的一份，库为空则清空指针。
    if (global.activeDraftId !== null && !drafts.has(global.activeDraftId)) {
      const recent = mostRecent(drafts);
      global = { ...global, activeDraftId: recent?.id ?? null, updatedAt: new Date().toISOString() };
      await domain.global.set(global);
    }

    this.drafts = drafts;
    this.global = global;
    this.domain = domain;
  }

  private requireDomain(): Domain<ReturnType<typeof domainSpec>> {
    if (this.closed || !this.domain) throw new WxError('STORAGE_UNAVAILABLE', 'Storage domain is closed');
    return this.domain;
  }

  private summaries(): DraftSummary[] {
    return [...this.drafts.values()]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
      .map((d) => ({
        id: d.id,
        title: d.title,
        titleMode: d.titleMode,
        ...(d.sourcePath ? { sourcePath: d.sourcePath } : {}),
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
        revision: d.revision,
      }));
  }

  async getLibraryState(): Promise<DraftLibraryState> {
    await this.open();
    return clone({ drafts: this.summaries(), activeDraftId: this.global.activeDraftId, ui: this.global.ui });
  }

  async listDrafts(): Promise<DraftSummary[]> {
    await this.open();
    return clone(this.summaries());
  }

  async getDraft(id?: string): Promise<ArticleDraft | null> {
    await this.open();
    const target = id ?? this.global.activeDraftId;
    if (!target) return null;
    const draft = this.drafts.get(target);
    return draft ? clone(draft) : null;
  }

  async findDraftBySourcePath(sourcePath: string): Promise<ArticleDraft | undefined> {
    await this.open();
    const matches = [...this.drafts.values()]
      .filter((d) => d.sourcePath === sourcePath)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return matches[0] ? clone(matches[0]) : undefined;
  }

  async createDraft(input: CreateDraftInput = {}): Promise<ArticleDraft> {
    await this.open();
    const domain = this.requireDomain();
    const active = this.global.activeDraftId ? this.drafts.get(this.global.activeDraftId) : undefined;
    const source = input.style ?? active ?? this.global.lastStyle;
    const style: DraftStyle = source
      ? { themeId: source.themeId, themeParams: clone(source.themeParams), linkToFootnote: source.linkToFootnote }
      : { themeId: this.defaultTheme, themeParams: {}, linkToFootnote: this.defaultLinkToFootnote };

    const markdown = input.markdown ?? '';
    if (Buffer.byteLength(markdown, 'utf8') > this.maxSourceBytes) {
      throw new WxError('SOURCE_TOO_LARGE', `Markdown source exceeds maxSourceBytes (${this.maxSourceBytes} bytes)`);
    }
    const now = new Date().toISOString();
    let id = '';
    do {
      id = `draft-${Date.now().toString(36)}-${(++this.seq).toString(36)}`;
    } while (this.drafts.has(id));
    const title = input.title?.trim() || deriveDraftTitle(markdown);
    const draft: ArticleDraft = {
      id,
      title,
      titleMode: 'auto',
      markdown,
      ...(input.sourcePath ? { sourcePath: input.sourcePath } : {}),
      ...(input.sourcePath && input.sourceVersion ? { sourceVersion: input.sourceVersion } : {}),
      ...style,
      createdAt: now,
      updatedAt: now,
      revision: 1,
    };

    const previousGlobal = this.global;
    this.drafts.set(id, draft);
    this.global = { ...this.global, activeDraftId: id, updatedAt: now };
    try {
      await domain.table('drafts').put(id, draft);
      await domain.global.set(this.global);
    } catch (cause) {
      if (this.drafts.get(id) === draft) this.drafts.delete(id);
      this.global = previousGlobal;
      await domain.table('drafts').delete(id).catch(() => {});
      throw storageError(cause, '创建草稿失败');
    }
    return clone(draft);
  }

  async saveDraft(idInput: string | undefined, expectedRevision: number, patch: DraftSavePatch): Promise<ArticleDraft> {
    await this.open();
    const domain = this.requireDomain();
    const id = idInput ?? this.global.activeDraftId;
    if (!id) throw new WxError('NOT_FOUND', '当前没有活动草稿');
    const previous = this.drafts.get(id);
    if (!previous) throw new WxError('NOT_FOUND', '草稿不存在');
    if (expectedRevision !== previous.revision) {
      throw new WxError('DRAFT_CONFLICT', '草稿已被其他窗口更新', {
        expectedRevision,
        currentRevision: previous.revision,
        currentDraft: clone(previous),
      });
    }
    if (patch.markdown !== undefined && Buffer.byteLength(patch.markdown, 'utf8') > this.maxSourceBytes) {
      throw new WxError('SOURCE_TOO_LARGE', `Markdown source exceeds maxSourceBytes (${this.maxSourceBytes} bytes)`);
    }

    const next = applyPatch(previous, patch);
    if (next.titleMode === 'manual' && !next.title.trim()) {
      throw new WxError('INVALID_INPUT', '手动标题不能为空');
    }
    next.revision = previous.revision + 1;
    next.updatedAt = new Date().toISOString();

    // revision 检查与内存更新之间没有 await，并发保存只有一个能通过。
    this.drafts.set(id, next);
    try {
      await domain.table('drafts').put(id, next);
    } catch (cause) {
      if (this.drafts.get(id) === next) this.drafts.set(id, previous);
      throw storageError(cause, '写入本地存储失败');
    }
    if (patch.themeId !== undefined || patch.themeParams !== undefined || patch.linkToFootnote !== undefined) {
      await this.rememberStyle(next);
    }
    return clone(next);
  }

  /** 记住最近保存的样式；写入失败只记日志，不影响已经成功的草稿保存。 */
  private async rememberStyle(style: DraftStyle): Promise<void> {
    const domain = this.requireDomain();
    const previous = this.global;
    const next: GlobalV2 = {
      ...previous,
      lastStyle: { themeId: style.themeId, themeParams: clone(style.themeParams), linkToFootnote: style.linkToFootnote },
      updatedAt: new Date().toISOString(),
    };
    this.global = next;
    try {
      await domain.global.set(next);
    } catch (cause) {
      if (this.global === next) this.global = previous;
      console.warn(`[wechat-article] 记录最近样式失败：${cause instanceof Error ? cause.message : String(cause)}`);
    }
  }

  /** 记录草稿绑定的源文件与版本。属于元数据，不递增 revision，避免其他窗口的正文保存被误判冲突。 */
  async bindFile(id: string, sourcePath: string, sourceVersion: string): Promise<ArticleDraft> {
    await this.open();
    const domain = this.requireDomain();
    const previous = this.drafts.get(id);
    if (!previous) throw new WxError('NOT_FOUND', '草稿不存在');
    const next: ArticleDraft = { ...previous, sourcePath, sourceVersion };
    this.drafts.set(id, next);
    try {
      await domain.table('drafts').put(id, next);
    } catch (cause) {
      if (this.drafts.get(id) === next) this.drafts.set(id, previous);
      throw storageError(cause, '写入本地存储失败');
    }
    return clone(next);
  }

  async renameDraft(id: string, expectedRevision: number, title: string): Promise<ArticleDraft> {
    const trimmed = title.trim();
    if (!trimmed) throw new WxError('INVALID_INPUT', '草稿标题不能为空');
    return this.saveDraft(id, expectedRevision, { title: trimmed, titleMode: 'manual' });
  }

  async deleteDraft(id: string, expectedRevision: number): Promise<{ drafts: DraftSummary[]; activeDraftId: string | null }> {
    await this.open();
    const domain = this.requireDomain();
    const previous = this.drafts.get(id);
    if (!previous) throw new WxError('NOT_FOUND', '草稿不存在');
    if (expectedRevision !== previous.revision) {
      throw new WxError('DRAFT_CONFLICT', '草稿已被其他窗口更新', {
        expectedRevision,
        currentRevision: previous.revision,
        currentDraft: clone(previous),
      });
    }

    const previousGlobal = this.global;
    this.drafts.delete(id);
    const remaining = mostRecent(this.drafts);
    const nextActive = previousGlobal.activeDraftId === id ? (remaining?.id ?? null) : previousGlobal.activeDraftId;
    const nextGlobal: GlobalV2 | null =
      nextActive !== previousGlobal.activeDraftId
        ? { ...previousGlobal, activeDraftId: nextActive, updatedAt: new Date().toISOString() }
        : null;
    if (nextGlobal) this.global = nextGlobal;
    try {
      await domain.table('drafts').delete(id);
      if (nextGlobal) await domain.global.set(nextGlobal);
    } catch (cause) {
      this.drafts.set(id, previous);
      this.global = previousGlobal;
      await domain.table('drafts').put(id, previous).catch(() => {});
      throw storageError(cause, '删除草稿失败');
    }
    return clone({ drafts: this.summaries(), activeDraftId: this.global.activeDraftId });
  }

  async setActive(id: string): Promise<string> {
    await this.open();
    const domain = this.requireDomain();
    if (!this.drafts.has(id)) throw new WxError('NOT_FOUND', '草稿不存在');
    if (this.global.activeDraftId === id) return id;
    const previousGlobal = this.global;
    const nextGlobal: GlobalV2 = { ...previousGlobal, activeDraftId: id, updatedAt: new Date().toISOString() };
    this.global = nextGlobal;
    try {
      await domain.global.set(nextGlobal);
    } catch (cause) {
      this.global = previousGlobal;
      throw storageError(cause, '切换活动草稿失败');
    }
    return id;
  }

  async getUi(): Promise<DraftUiPrefs> {
    await this.open();
    return clone(this.global.ui);
  }

  async saveUi(patch: Partial<DraftUiPrefs>): Promise<DraftUiPrefs> {
    await this.open();
    const domain = this.requireDomain();
    const nextUi: DraftUiPrefs = { ...this.global.ui };
    if (patch.previewDeviceId !== undefined) {
      const value = typeof patch.previewDeviceId === 'string' ? patch.previewDeviceId.trim() : '';
      if (!value || value.length > MAX_PREVIEW_DEVICE_ID_LENGTH) {
        throw new WxError('INVALID_INPUT', 'previewDeviceId must be a non-empty short string');
      }
      nextUi.previewDeviceId = value;
    }
    if (nextUi.previewDeviceId === this.global.ui.previewDeviceId) return clone(nextUi);
    const previousGlobal = this.global;
    const nextGlobal: GlobalV2 = { ...previousGlobal, ui: nextUi, updatedAt: new Date().toISOString() };
    this.global = nextGlobal;
    try {
      await domain.global.set(nextGlobal);
    } catch (cause) {
      this.global = previousGlobal;
      throw storageError(cause, '保存预览偏好失败');
    }
    return clone(nextUi);
  }

  async close(): Promise<void> {
    this.closed = true;
    await this.opening?.catch(() => {});
    const domain = this.domain;
    this.domain = null;
    await domain?.close();
  }
}

function migrateLegacyDraft(legacy: LegacyDraft): ArticleDraft {
  const themeParams: ThemeParams = { ...legacy.themeParams };
  return {
    id: LEGACY_DRAFT_ID,
    title: deriveDraftTitle(legacy.markdown),
    titleMode: 'auto',
    markdown: legacy.markdown,
    ...(legacy.sourcePath ? { sourcePath: legacy.sourcePath } : {}),
    themeId: legacy.themeId,
    themeParams,
    linkToFootnote: legacy.linkToFootnote,
    createdAt: legacy.updatedAt,
    updatedAt: legacy.updatedAt,
    revision: Math.max(1, Math.trunc(legacy.revision)),
  };
}

function applyPatch(previous: ArticleDraft, patch: DraftSavePatch): ArticleDraft {
  const next: ArticleDraft = { ...previous, themeParams: { ...previous.themeParams } };
  if (patch.markdown !== undefined) next.markdown = patch.markdown;
  if (patch.themeId !== undefined) next.themeId = patch.themeId;
  if (patch.themeParams !== undefined) next.themeParams = { ...patch.themeParams };
  if (patch.linkToFootnote !== undefined) next.linkToFootnote = patch.linkToFootnote;
  if (patch.sourcePath === null) delete next.sourcePath;
  else if (patch.sourcePath !== undefined) next.sourcePath = patch.sourcePath;
  // 换了源文件后旧版本号不再适用。
  if (next.sourcePath !== previous.sourcePath) delete next.sourceVersion;
  if (patch.titleMode !== undefined) next.titleMode = patch.titleMode;
  if (patch.title !== undefined) {
    next.title = patch.title.trim() || deriveDraftTitle(next.markdown);
  } else if (next.titleMode === 'auto' && patch.markdown !== undefined) {
    next.title = deriveDraftTitle(next.markdown);
  }
  return next;
}

function mostRecent(drafts: Map<string, ArticleDraft>): ArticleDraft | undefined {
  return [...drafts.values()].sort(
    (a, b) => b.updatedAt.localeCompare(a.updatedAt) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  )[0];
}
