import type {
  ArticleDraft,
  DraftLibraryState,
  DraftSavePatch,
  DraftStyle,
  DraftSummary,
  DraftUiPrefs,
  WxAction,
} from '../shared/contracts.ts';
import { deriveDraftTitle } from '../shared/draft-utils.ts';

export type SaveStatus = 'idle' | 'pending' | 'saving' | 'saved' | 'error' | 'conflict';

export interface ConflictState {
  serverDraft: ArticleDraft;
  local: ArticleDraft;
}

export interface DraftSessionState {
  loaded: boolean;
  drafts: DraftSummary[];
  active: ArticleDraft | null;
  activeDraftId: string | null;
  ui: DraftUiPrefs;
  saveStatus: SaveStatus;
  saveError: string | null;
  conflict: ConflictState | null;
}

export type SessionNoticeKind = 'ok' | 'warn' | 'error';

export interface DraftApi {
  call<T>(action: WxAction, payload?: Record<string, unknown>): Promise<{ result: T }>;
}

export interface DraftSessionOptions {
  api: DraftApi;
  onNotice?: (kind: SessionNoticeKind, text: string) => void;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
  contentDebounceMs?: number;
  styleDebounceMs?: number;
  prefsDebounceMs?: number;
}

type DirtyKey = 'markdown' | 'title' | 'titleMode' | 'style';
type TimerKind = 'content' | 'style' | 'prefs';

interface ErrorLike {
  code?: string;
  message?: string;
  details?: Record<string, unknown>;
}

function errorCode(err: unknown): string | undefined {
  return typeof err === 'object' && err !== null && typeof (err as ErrorLike).code === 'string'
    ? (err as ErrorLike).code
    : undefined;
}

function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === 'string') return err;
  if (typeof err === 'object' && err !== null && typeof (err as ErrorLike).message === 'string') {
    return (err as ErrorLike).message as string;
  }
  return String(err);
}

function styleOf(draft: DraftStyle): DraftStyle {
  return { themeId: draft.themeId, themeParams: { ...draft.themeParams }, linkToFootnote: draft.linkToFootnote };
}

function summaryOf(draft: ArticleDraft): DraftSummary {
  return {
    id: draft.id,
    title: draft.title,
    titleMode: draft.titleMode,
    ...(draft.sourcePath ? { sourcePath: draft.sourcePath } : {}),
    createdAt: draft.createdAt,
    updatedAt: draft.updatedAt,
    revision: draft.revision,
  };
}

/**
 * 草稿库客户端状态机（不依赖 React / DOM）。
 * - 内存编辑值即时读取，预览不等保存；
 * - 脏字段按 400ms（样式）/ 700ms（正文）防抖，经单一串行保存队列以补丁方式提交；
 * - 切换、新建、删除前先 flush；失败或冲突保留本地输入。
 */
export class DraftSession {
  private state: DraftSessionState;
  private readonly listeners = new Set<(state: DraftSessionState) => void>();
  private readonly api: DraftApi;
  private readonly onNotice: (kind: SessionNoticeKind, text: string) => void;
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (handle: unknown) => void;
  private readonly contentDebounceMs: number;
  private readonly styleDebounceMs: number;
  private readonly prefsDebounceMs: number;
  private readonly timers: Partial<Record<TimerKind, unknown>> = {};
  private readonly dirty = new Set<DirtyKey>();
  private inflight: Promise<boolean> | null = null;
  private disposed = false;

  constructor(options: DraftSessionOptions) {
    this.api = options.api;
    this.onNotice = options.onNotice ?? (() => {});
    this.setTimer = options.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
    this.clearTimer = options.clearTimer ?? ((handle) => clearTimeout(handle as ReturnType<typeof setTimeout>));
    this.contentDebounceMs = options.contentDebounceMs ?? 700;
    this.styleDebounceMs = options.styleDebounceMs ?? 400;
    this.prefsDebounceMs = options.prefsDebounceMs ?? 300;
    this.state = {
      loaded: false,
      drafts: [],
      active: null,
      activeDraftId: null,
      ui: { previewDeviceId: 'auto' },
      saveStatus: 'idle',
      saveError: null,
      conflict: null,
    };
  }

  getState(): DraftSessionState {
    return this.state;
  }

  subscribe(listener: (state: DraftSessionState) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private setState(partial: Partial<DraftSessionState>): void {
    if (this.disposed) return;
    this.state = { ...this.state, ...partial };
    for (const listener of this.listeners) listener(this.state);
  }

  private notice(kind: SessionNoticeKind, text: string): void {
    this.onNotice(kind, text);
  }

  private cancelTimer(kind: TimerKind): void {
    const handle = this.timers[kind];
    if (handle !== undefined) {
      this.clearTimer(handle);
      delete this.timers[kind];
    }
  }

  private schedule(kind: TimerKind): void {
    this.cancelTimer(kind);
    if (this.disposed) return;
    const ms = kind === 'content' ? this.contentDebounceMs : kind === 'style' ? this.styleDebounceMs : this.prefsDebounceMs;
    this.timers[kind] = this.setTimer(() => {
      delete this.timers[kind];
      if (kind === 'prefs') void this.savePrefs();
      else void this.flush();
    }, ms);
  }

  /** 挂载时恢复草稿列表、活动草稿与界面偏好。 */
  async load(): Promise<void> {
    try {
      const { result: library } = await this.api.call<DraftLibraryState>('draft.list');
      let active: ArticleDraft | null = null;
      if (library.activeDraftId) {
        const got = await this.api.call<{ draft: ArticleDraft | null; ui: DraftUiPrefs }>('draft.get', { id: library.activeDraftId });
        active = got.result.draft;
      }
      this.dirty.clear();
      this.setState({
        loaded: true,
        drafts: library.drafts,
        activeDraftId: library.activeDraftId,
        active,
        ui: library.ui,
        saveStatus: 'idle',
        saveError: null,
        conflict: null,
      });
    } catch (err) {
      this.setState({ loaded: true });
      this.notice('error', `加载草稿失败：${errorMessage(err)}`);
    }
  }

  async refreshLibrary(): Promise<void> {
    try {
      const { result } = await this.api.call<DraftLibraryState>('draft.list');
      this.setState({ drafts: result.drafts, activeDraftId: result.activeDraftId, ui: result.ui });
    } catch {
      /* 列表刷新失败不阻断编辑 */
    }
  }

  editMarkdown(markdown: string): void {
    const active = this.state.active;
    if (!active) return;
    const next: ArticleDraft = { ...active, markdown };
    if (active.titleMode === 'auto') {
      next.title = deriveDraftTitle(markdown);
      this.dirty.add('title');
      this.dirty.add('titleMode');
    }
    this.dirty.add('markdown');
    this.markEdited({ active: next });
    this.schedule('content');
  }

  setStyle(patch: Partial<DraftStyle>): void {
    const active = this.state.active;
    if (!active) return;
    const next: ArticleDraft = {
      ...active,
      ...(patch.themeId !== undefined ? { themeId: patch.themeId } : {}),
      ...(patch.themeParams !== undefined ? { themeParams: { ...patch.themeParams } } : {}),
      ...(patch.linkToFootnote !== undefined ? { linkToFootnote: patch.linkToFootnote } : {}),
    };
    if (next.themeId === active.themeId && next.linkToFootnote === active.linkToFootnote
      && JSON.stringify(next.themeParams) === JSON.stringify(active.themeParams)) return;
    this.dirty.add('style');
    this.markEdited({ active: next });
    this.schedule('style');
  }

  /** 读取任一草稿的最新内容：当前草稿取内存值（含未保存的输入），其他草稿从 Host 读取，不切换活动草稿。 */
  async resolveDraft(id: string): Promise<ArticleDraft> {
    const active = this.state.active;
    if (active && active.id === id) return active;
    const { result } = await this.api.call<{ draft: ArticleDraft | null }>('draft.get', { id });
    if (!result.draft) {
      await this.refreshLibrary();
      throw new Error('草稿不存在');
    }
    return result.draft;
  }

  /** Host 写盘后更新源文件绑定；只改元数据，不覆盖本地尚未保存的编辑。 */
  applyFileBinding(draft: ArticleDraft): void {
    const binding = { sourcePath: draft.sourcePath, sourceVersion: draft.sourceVersion };
    const active = this.state.active;
    this.setState({
      ...(active && active.id === draft.id ? { active: { ...active, ...binding } } : {}),
      drafts: this.state.drafts.map((item) => (item.id === draft.id ? { ...item, sourcePath: draft.sourcePath } : item)),
    });
  }

  private markEdited(partial: Partial<DraftSessionState>): void {
    const status = this.state.conflict ? 'conflict' : this.state.saveStatus === 'saving' ? 'saving' : 'pending';
    this.setState({ ...partial, saveStatus: status, saveError: null });
  }

  private buildPatch(active: ArticleDraft, keys: ReadonlySet<DirtyKey>): DraftSavePatch | null {
    const patch: DraftSavePatch = {};
    if (keys.has('markdown')) patch.markdown = active.markdown;
    if (keys.has('title')) patch.title = active.title;
    if (keys.has('titleMode')) patch.titleMode = active.titleMode;
    if (keys.has('style')) {
      patch.themeId = active.themeId;
      patch.themeParams = { ...active.themeParams };
      patch.linkToFootnote = active.linkToFootnote;
    }
    return Object.keys(patch).length > 0 ? patch : null;
  }

  /** 立即提交当前脏字段；返回是否已全部保存（冲突未解决时返回 false）。 */
  async flush(): Promise<boolean> {
    this.cancelTimer('content');
    this.cancelTimer('style');
    while (this.inflight) {
      await this.inflight;
    }
    if (this.state.conflict) return false;
    const active = this.state.active;
    if (!active || this.dirty.size === 0) return true;
    const keys = new Set(this.dirty);
    this.dirty.clear();
    const patch = this.buildPatch(active, keys);
    if (!patch) return true;

    this.setState({ saveStatus: 'saving', saveError: null });
    const run = this.doSave(active.id, active.revision, patch, keys);
    this.inflight = run;
    const ok = await run;
    if (this.inflight === run) this.inflight = null;
    if (ok && this.dirty.size > 0 && !this.disposed) {
      // 在途期间又有新编辑：立即续传，避免等待防抖。
      return this.flush();
    }
    return ok;
  }

  private async doSave(id: string, expectedRevision: number, patch: DraftSavePatch, keys: ReadonlySet<DirtyKey>): Promise<boolean> {
    try {
      const { result } = await this.api.call<{ draft: ArticleDraft }>('draft.save', { id, expectedRevision, patch });
      const saved = result.draft;
      const local = this.state.active;
      if (local && local.id === id) {
        const merged: ArticleDraft = { ...saved, themeParams: { ...saved.themeParams } };
        // 仍在途期间产生的本地编辑优先，不被服务端响应覆盖。
        if (this.dirty.has('markdown')) merged.markdown = local.markdown;
        if (this.dirty.has('title')) merged.title = local.title;
        if (this.dirty.has('titleMode')) merged.titleMode = local.titleMode;
        if (this.dirty.has('style')) {
          merged.themeId = local.themeId;
          merged.themeParams = { ...local.themeParams };
          merged.linkToFootnote = local.linkToFootnote;
        }
        this.upsertSummary(merged);
        this.setState({
          active: merged,
          activeDraftId: id,
          saveStatus: this.dirty.size > 0 ? 'pending' : 'saved',
          saveError: null,
        });
      }
      return true;
    } catch (err) {
      for (const key of keys) this.dirty.add(key);
      const code = errorCode(err);
      const local = this.state.active;
      if (code === 'DRAFT_CONFLICT' && local && local.id === id) {
        const serverDraft = (err as ErrorLike).details?.currentDraft as ArticleDraft | undefined;
        if (serverDraft) {
          this.setState({
            saveStatus: 'conflict',
            saveError: '草稿已被其他窗口更新',
            conflict: { serverDraft, local },
          });
          return false;
        }
      }
      this.setState({ saveStatus: 'error', saveError: `保存失败：${errorMessage(err)}` });
      return false;
    }
  }

  private upsertSummary(draft: ArticleDraft): void {
    const summary = summaryOf(draft);
    const rest = this.state.drafts.filter((item) => item.id !== draft.id);
    this.setState({ drafts: [summary, ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)) });
  }

  /** 手动重命名：活动草稿走保存队列，其他草稿直接带 revision 改名。 */
  async renameDraft(id: string, title: string): Promise<boolean> {
    const trimmed = title.trim();
    if (!trimmed) {
      this.notice('warn', '草稿标题不能为空');
      return false;
    }
    const active = this.state.active;
    if (active && active.id === id) {
      const next: ArticleDraft = { ...active, title: trimmed, titleMode: 'manual' };
      this.dirty.add('title');
      this.dirty.add('titleMode');
      this.markEdited({ active: next });
      const ok = await this.flush();
      if (ok) this.notice('ok', `已重命名为「${trimmed}」`);
      return ok;
    }
    const summary = this.state.drafts.find((item) => item.id === id);
    if (!summary) return false;
    try {
      const { result } = await this.api.call<{ draft: ArticleDraft }>('draft.rename', {
        id,
        expectedRevision: summary.revision,
        title: trimmed,
      });
      const rest = this.state.drafts.filter((item) => item.id !== id);
      this.setState({ drafts: [summaryOf(result.draft), ...rest].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id)) });
      return true;
    } catch (err) {
      this.notice('warn', `重命名失败：${errorMessage(err)}`);
      await this.refreshLibrary();
      return false;
    }
  }

  async switchDraft(id: string): Promise<boolean> {
    if (this.state.active?.id === id) return true;
    if (!(await this.flush())) {
      this.notice('warn', '当前草稿尚未保存，无法切换');
      return false;
    }
    try {
      await this.api.call('draft.setActive', { id });
      const { result } = await this.api.call<{ draft: ArticleDraft | null }>('draft.get', { id });
      if (!result.draft) {
        this.notice('warn', '草稿不存在');
        await this.refreshLibrary();
        return false;
      }
      this.dirty.clear();
      this.setState({
        active: result.draft,
        activeDraftId: id,
        saveStatus: 'saved',
        saveError: null,
        conflict: null,
      });
      return true;
    } catch (err) {
      this.notice('error', `切换草稿失败：${errorMessage(err)}`);
      return false;
    }
  }

  async createDraft(): Promise<boolean> {
    if (!(await this.flush())) {
      this.notice('warn', '当前草稿尚未保存，无法新建');
      return false;
    }
    try {
      const active = this.state.active;
      const payload: Record<string, unknown> = active ? { style: styleOf(active) } : {};
      const { result } = await this.api.call<{ draft: ArticleDraft } & DraftLibraryState>('draft.create', payload);
      this.dirty.clear();
      this.setState({
        active: result.draft,
        activeDraftId: result.draft.id,
        drafts: result.drafts,
        ui: result.ui,
        saveStatus: 'saved',
        saveError: null,
        conflict: null,
      });
      return true;
    } catch (err) {
      this.notice('error', `新建草稿失败：${errorMessage(err)}`);
      return false;
    }
  }

  async deleteDraft(id: string): Promise<boolean> {
    const isActive = this.state.active?.id === id;
    if (isActive && !(await this.flush())) {
      this.notice('warn', '当前草稿尚未保存，无法删除');
      return false;
    }
    const target = isActive ? this.state.active : this.state.drafts.find((item) => item.id === id);
    if (!target) return false;
    try {
      const { result } = await this.api.call<{ drafts: DraftSummary[]; activeDraftId: string | null }>('draft.delete', {
        id,
        expectedRevision: target.revision,
      });
      if (isActive) {
        let active: ArticleDraft | null = null;
        if (result.activeDraftId) {
          const got = await this.api.call<{ draft: ArticleDraft | null }>('draft.get', { id: result.activeDraftId });
          active = got.result.draft;
        }
        this.dirty.clear();
        this.setState({
          drafts: result.drafts,
          activeDraftId: result.activeDraftId,
          active,
          saveStatus: 'idle',
          saveError: null,
          conflict: null,
        });
      } else {
        this.setState({ drafts: result.drafts, activeDraftId: result.activeDraftId });
      }
      this.notice('ok', '草稿已删除');
      return true;
    } catch (err) {
      this.notice('warn', `删除失败：${errorMessage(err)}`);
      await this.refreshLibrary();
      return false;
    }
  }

  async retrySave(): Promise<boolean> {
    if (this.state.conflict) return false;
    return this.flush();
  }

  /** 冲突处理：放弃本地改动，加载服务端版本。 */
  reloadFromConflict(): void {
    const conflict = this.state.conflict;
    if (!conflict) return;
    this.dirty.clear();
    this.upsertSummary(conflict.serverDraft);
    this.setState({
      active: conflict.serverDraft,
      activeDraftId: conflict.serverDraft.id,
      saveStatus: 'saved',
      saveError: null,
      conflict: null,
    });
  }

  /** 冲突处理：把本地内容另存为新草稿，不覆盖服务端版本。 */
  async saveConflictAsNew(): Promise<boolean> {
    const conflict = this.state.conflict;
    if (!conflict) return false;
    const local = conflict.local;
    try {
      const created = await this.api.call<{ draft: ArticleDraft } & DraftLibraryState>('draft.create', { style: styleOf(local) });
      const { result } = await this.api.call<{ draft: ArticleDraft }>('draft.save', {
        id: created.result.draft.id,
        expectedRevision: created.result.draft.revision,
        patch: {
          markdown: local.markdown,
          title: local.title,
          titleMode: local.titleMode,
          themeId: local.themeId,
          themeParams: { ...local.themeParams },
          linkToFootnote: local.linkToFootnote,
          ...(local.sourcePath ? { sourcePath: local.sourcePath } : {}),
        },
      });
      this.dirty.clear();
      this.upsertSummary(result.draft);
      this.setState({
        active: result.draft,
        activeDraftId: result.draft.id,
        saveStatus: 'saved',
        saveError: null,
        conflict: null,
      });
      await this.refreshLibrary();
      this.notice('ok', '本地内容已另存为新草稿');
      return true;
    } catch (err) {
      this.notice('error', `另存为新草稿失败：${errorMessage(err)}`);
      return false;
    }
  }

  setPreviewDevice(id: string): void {
    if (this.state.ui.previewDeviceId === id) return;
    this.setState({ ui: { ...this.state.ui, previewDeviceId: id } });
    this.schedule('prefs');
  }

  private async savePrefs(): Promise<void> {
    const previewDeviceId = this.state.ui.previewDeviceId;
    try {
      const { result } = await this.api.call<{ ui: DraftUiPrefs }>('prefs.save', { previewDeviceId });
      // 期间用户可能又切了设备，只接受与当前值一致的响应。
      if (this.state.ui.previewDeviceId === previewDeviceId) {
        this.setState({ ui: result.ui });
      }
    } catch (err) {
      this.notice('warn', `预览设备偏好保存失败：${errorMessage(err)}`);
    }
  }

  /** 测试与退出前调用：立即提交待写入的偏好。 */
  async flushPrefs(): Promise<void> {
    this.cancelTimer('prefs');
    await this.savePrefs();
  }

  /** 采用 file.open 已在 Host 侧新建或激活的草稿。 */
  async adoptDraft(draft: ArticleDraft): Promise<void> {
    this.dirty.clear();
    this.setState({ active: draft, activeDraftId: draft.id, saveStatus: 'saved', saveError: null, conflict: null });
    await this.refreshLibrary();
  }

  /** 面板卸载：取消防抖定时器（待保存内容由组件在离开前显式 flush）。 */
  dispose(): void {
    this.cancelTimer('content');
    this.cancelTimer('style');
    this.cancelTimer('prefs');
    this.disposed = true;
    this.listeners.clear();
  }
}
