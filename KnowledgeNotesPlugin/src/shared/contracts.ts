import type { GraphModel, GraphModelNode } from '../../../libs/graph/model.ts';

export const API_PATH = '/api/knowledge-notes';
export const CONTRACT_VERSION = 2;

export type KbErrorCode =
  | 'VAULT_NOT_FOUND'
  | 'VAULT_UNAVAILABLE'
  | 'PATH_OUTSIDE_VAULT'
  | 'SYMLINK_FORBIDDEN'
  | 'STALE_VERSION'
  | 'NAME_CONFLICT'
  | 'NOT_FOUND'
  | 'UNSUPPORTED_ENCODING'
  | 'FILE_TOO_LARGE'
  | 'INVALID_INPUT'
  | 'STORAGE_UNAVAILABLE'
  | 'CANCELLED'
  | 'AMBIGUOUS_LINK'
  | 'READONLY_FILE'
  | 'INTERNAL_ERROR';

export interface KbErrorEnvelope {
  code: KbErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

export interface VaultRecord {
  id: string;
  name: string;
  rootPath: string;
  addedAt: string;
}

export interface VaultStatus extends VaultRecord {
  available: boolean;
  unavailableReason?: string;
  revision: number;
  indexed: boolean;
}

export interface TreeNode {
  name: string;
  path: string;
  kind: 'folder' | 'note' | 'abnormal';
  reason?: string;
  children?: TreeNode[];
}

export interface NoteLinkRef {
  raw: string;
  kind: 'wikilink' | 'markdown';
  target: string;
  alias?: string;
  heading?: string;
  line: number;
  resolvedPath?: string;
  ambiguousCandidates?: string[];
  broken: boolean;
}

export interface BacklinkItem {
  sourcePath: string;
  sourceTitle: string;
  line: number;
  excerpt: string;
  kind: 'wikilink' | 'markdown';
}

export interface NoteDocument {
  vaultId: string;
  path: string;
  title: string;
  content: string;
  version: string;
  sizeBytes: number;
  tags: string[];
  headings: Array<{ level: number; text: string; line: number }>;
  links: NoteLinkRef[];
  readOnly: boolean;
  readOnlyReason?: string;
  frontmatterWarning?: string;
}

export interface SearchHit {
  path: string;
  title: string;
  score: number;
  matchedInTitle: boolean;
  tags: string[];
  line?: number;
  excerpt?: string;
  insertText?: string;
}

export type IndexStageName = 'idle' | 'scanning' | 'tree' | 'metadata' | 'search' | 'ready';

export interface IndexStatusData {
  revision: number;
  stage: IndexStageName;
  treeReady: boolean;
  metadataReady: boolean;
  searchReady: boolean;
  noteCount: number;
  linkCount: number;
  tagCount: number;
}

export interface TagTreeData {
  id: string;
  label: string;
  count: number;
  children?: TagTreeData[];
}

export interface GraphLayoutData {
  layoutKey: string;
  state: 'ready' | 'disabled';
  positions: Record<string, [number, number]>;
  graphRevision: number;
}

export interface NoteMetaFields {
  title: string;
  tags: string[];
  headings: Array<{ level: number; text: string; line: number }>;
  links: NoteLinkRef[];
}

export interface VaultOverview {
  vaultId: string;
  revision: number;
  noteCount: number;
  linkCount: number;
  tagCount: number;
  tags: Array<{ tag: string; count: number }>;
  orphanNotes: Array<{ path: string; title: string }>;
  brokenLinks: Array<{ sourcePath: string; sourceTitle: string; target: string; line: number; kind: 'wikilink' | 'markdown' }>;
  abnormalFiles: Array<{ path: string; reason: string }>;
}

export interface TrashManifest {
  id: string;
  originalPath: string;
  deletedAt: string;
  kind: 'note' | 'folder';
}

export interface RenamePlanItem {
  sourcePath: string;
  editCount: number;
  kind: 'wikilink' | 'markdown' | 'both';
}

export interface RenameResult {
  oldPath: string;
  newPath: string;
  updatedFiles: string[];
  pendingFiles: Array<{ path: string; reason: string }>;
  skippedAmbiguous: number;
}

export type GraphNodeData = GraphModelNode;
export type GraphData = GraphModel;

export interface UserPreferences {
  activeVaultId: string | null;
  lastOpenedNoteByVault: Record<string, string>;
  previewMode: 'split' | 'edit' | 'preview';
  bookmarksByVault?: Record<string, string[]>;
}

export type KbAction =
  | 'vault.list'
  | 'vault.add'
  | 'vault.remove'
  | 'vault.select'
  | 'directory.pick'
  | 'preference.set'
  | 'tree.list'
  | 'graph.get'
  | 'folder.create'
  | 'note.read'
  | 'note.search'
  | 'note.quickOpen'
  | 'note.backlinks'
  | 'note.resolveLink'
  | 'overview.get'
  | 'index.status'
  | 'graph.local'
  | 'graph.layout'
  | 'tags.list'
  | 'note.stat'
  | 'index.refresh'
  | 'asset.read'
  | 'note.create'
  | 'note.save'
  | 'note.rename'
  | 'note.move'
  | 'note.delete'
  | 'trash.list'
  | 'trash.restore';

export interface KbRequest {
  contractVersion: number;
  action: KbAction;
  vaultId?: string;
  payload?: Record<string, unknown>;
}

export interface KbResponse<T = unknown> {
  ok: boolean;
  vaultId?: string;
  revision?: number;
  result?: T;
  error?: KbErrorEnvelope;
}
