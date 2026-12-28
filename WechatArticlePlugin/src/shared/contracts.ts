export const API_PATH = '/api/wechat-article';
export const CONTRACT_VERSION = 1;
export const COMPAT_PROFILE_VERSION = '2026-12-27-v1';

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

export interface ArticleDraft {
  markdown: string;
  sourcePath?: string;
  themeId: ExposedThemeId;
  themeParams: ThemeParams;
  linkToFootnote: boolean;
  revision: number;
  updatedAt: string;
}

export type WxAction =
  | 'draft.get'
  | 'draft.save'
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
