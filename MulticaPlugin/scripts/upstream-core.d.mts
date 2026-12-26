export interface UpstreamIssue {
  code: string;
  message: string;
  path?: string;
  source?: string;
  mode?: string;
  mirror?: string;
  previousHash?: string;
  nextHash?: string;
  features?: string[];
}

export interface UpstreamReport {
  id: string;
  generatedAt: string;
  baselineCommit: string;
  candidateCommit: string;
  sourceRoot: string;
  ok: boolean;
  errors: UpstreamIssue[];
  warnings: UpstreamIssue[];
  changes: Record<'added' | 'modified' | 'deleted' | 'overlay-conflict' | 'license-review', UpstreamIssue[]>;
  summary: { capabilities: number; features: number; mappings: number; planned: number };
  reportDir?: string;
}

export const DEFAULT_PLUGIN_ROOT: string;
export function sha256File(filePath: string): string;
export function assertPortableRelative(value: string, label?: string): string;
export function resolveInside(root: string, relative: string, label: string): string;
export function readGitCommit(sourceRoot: string): string;
export function walkFiles(root: string, prefix?: string): string[];
export function writeUpstreamReport(pluginRoot: string, report: UpstreamReport): string;
export function checkUpstream(options?: {
  pluginRoot?: string;
  sourceRoot?: string;
  candidate?: string | null;
  sourceCommit?: string;
  allowPlanned?: boolean;
  writeReport?: boolean;
}): UpstreamReport;
