export const API_PATH = '/api/wechat-article';
export const CONTRACT_VERSION = 2;
export const COMPAT_PROFILE_VERSION = '2026-12-28-v2';

export type WxErrorCode =
  | 'SOURCE_TOO_LARGE'
  | 'OUTPUT_TOO_LARGE'
  | 'UNKNOWN_THEME'
  | 'INVALID_THEME_PARAM'
  | 'PATH_OUTSIDE_SCOPE'
  | 'SYMLINK_FORBIDDEN'
  | 'FILE_EXISTS'
  | 'NOT_FOUND'
  | 'HOST_UNSUPPORTED'
  | 'DRAFT_CONFLICT'
  | 'STALE_VERSION'
  | 'STORAGE_UNAVAILABLE'
  | 'INVALID_INPUT'
  | 'CANCELLED'
  | 'INTERNAL_ERROR';

export interface WxErrorEnvelope {
  code: WxErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export type ExposedThemeId = 'default' | 'orangeheart' | 'lapis';

export interface ThemeParams {
  primaryColor?: string;
  fontSize?: number;
}

export interface ThemeDescriptor {
  id: ExposedThemeId;
  name: string;
  description: string;
  license: string;
  defaultPrimaryColor: string;
  defaultFontSize: number;
  supportsPrimaryColor: boolean;
  supportsFontSize: boolean;
}

/** 草稿样式：主题、主题参数与外链脚注开关。themeId 保持 string，旧草稿在主题集合变化后仍可打开。 */
export interface DraftStyle {
  themeId: string;
  themeParams: ThemeParams;
  linkToFootnote: boolean;
}

export interface ArticleSource {
  markdown: string;
  sourcePath?: string;
  themeId: ExposedThemeId;
  themeParams?: ThemeParams;
  linkToFootnote?: boolean;
}

export interface Diagnostic {
  code: string;
  severity: 'info' | 'warning' | 'error';
  message: string;
  snippet?: string;
  suggestion?: string;
}

export interface ArticleAsset {
  id: string;
  kind: 'local-image' | 'remote-image' | 'mermaid-diagram' | 'math-svg';
  src?: string;
  mimeType: string;
  bytes: number;
  status: 'embedded' | 'remote-unfetched' | 'requires-client-render' | 'degraded' | 'rejected';
  reason?: string;
}

export type DiagramStatus = 'none' | 'rendered' | 'partial' | 'requires_client_render' | 'degraded';

export interface RenderedArticle {
  title: string;
  html: string;
  documentHtml: string;
  renderer: 'client' | 'host';
  themeId: ExposedThemeId;
  diagnostics: Diagnostic[];
  assets: ArticleAsset[];
  diagramStatus: DiagramStatus;
  selfContained: boolean;
  compatProfileVersion: string;
}

export type TitleMode = 'auto' | 'manual';

/** 草稿库中的一份草稿。 */
export interface ArticleDraft extends DraftStyle {
  id: string;
  title: string;
  titleMode: TitleMode;
  markdown: string;
  sourcePath?: string;
  /** 最近一次读取或写入源文件时的版本，用于保存回原文件时识别外部修改。 */
  sourceVersion?: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

/** 草稿列表项：不含正文，供列表渲染。 */
export interface DraftSummary {
  id: string;
  title: string;
  titleMode: TitleMode;
  sourcePath?: string;
  createdAt: string;
  updatedAt: string;
  revision: number;
}

export interface DraftUiPrefs {
  previewDeviceId: string;
}

export interface DraftLibraryState {
  drafts: DraftSummary[];
  activeDraftId: string | null;
  ui: DraftUiPrefs;
}

export interface DraftSavePatch {
  markdown?: string;
  title?: string;
  titleMode?: TitleMode;
  sourcePath?: string | null;
  themeId?: string;
  themeParams?: ThemeParams;
  linkToFootnote?: boolean;
}

/** file.open 的返回：created 表示新建了绑定草稿；existing 表示库中已有同路径草稿，等待用户选择。 */
export interface FileOpenResult {
  status: 'created' | 'existing';
  draftId: string;
  path: string;
  draft: ArticleDraft;
  file: { content: string; version: string };
}

/** native：系统对话框的结果（取消时 path 为 null）；browse：需在应用内浏览；unavailable：宿主没有选择器。 */
export type FolderPickResult =
  | { kind: 'native'; path: string | null }
  | { kind: 'browse' }
  | { kind: 'unavailable' };

export interface FolderListing {
  path: string;
  crumbs: Array<{ name: string; path: string }>;
  entries: Array<{ name: string; path: string }>;
  truncated: boolean;
}

export interface FolderFile {
  name: string;
  path: string;
  sizeBytes: number;
  updatedAt: string;
}

export interface FolderFilesResult {
  path: string;
  files: FolderFile[];
  truncated: boolean;
}

export type WxAction =
  | 'folder.pick'
  | 'folder.browse'
  | 'folder.files'
  | 'draft.list'
  | 'draft.get'
  | 'draft.create'
  | 'draft.save'
  | 'draft.rename'
  | 'draft.delete'
  | 'draft.setActive'
  | 'prefs.save'
  | 'themes.list'
  | 'article.check'
  | 'file.open'
  | 'file.save'
  | 'file.saveAs'
  | 'asset.read'
  | 'export.html';

export interface WxRequest {
  contractVersion: number;
  action: WxAction;
  payload?: Record<string, unknown>;
}

export interface WxResponse<T = unknown> {
  ok: boolean;
  revision?: number;
  compatProfileVersion?: string;
  result?: T;
  error?: WxErrorEnvelope;
}
