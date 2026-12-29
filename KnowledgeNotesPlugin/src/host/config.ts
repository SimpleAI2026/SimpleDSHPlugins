import Schema from '@deepseek-ai/schemastery';

export interface KnowledgeNotesConfig {
  agentWriteEnabled: boolean;
  ignoreGlobs: string[];
  maxNoteBytes: number;
  autoSaveDelayMs: number;
  pollIntervalMs: number;
  persistentIndexCache: boolean;
  graphPrelayoutEnabled: boolean;
  graphPrelayoutTimeoutMs: number;
}

export const DEFAULT_IGNORE_GLOBS = [
  '.foam/**',
  '.obsidian/**',
  '.git/**',
  'node_modules/**',
];

export const DEFAULT_CONFIG: KnowledgeNotesConfig = {
  agentWriteEnabled: true,
  ignoreGlobs: [...DEFAULT_IGNORE_GLOBS],
  maxNoteBytes: 2 * 1024 * 1024,
  autoSaveDelayMs: 800,
  pollIntervalMs: 1500,
  persistentIndexCache: true,
  graphPrelayoutEnabled: true,
  graphPrelayoutTimeoutMs: 15000,
};

export const Config = Schema.object({
  agentWriteEnabled: Schema.boolean().default(DEFAULT_CONFIG.agentWriteEnabled).description('Register Agent write tools (still requires per-call DSH user approval)'),
  ignoreGlobs: Schema.array(Schema.string()).default([...DEFAULT_IGNORE_GLOBS]).description('Glob patterns excluded from vault tree and indexing'),
  maxNoteBytes: Schema.number().min(1024).max(64 * 1024 * 1024).default(DEFAULT_CONFIG.maxNoteBytes).description('Maximum note size in bytes for indexing and editing'),
  autoSaveDelayMs: Schema.number().min(200).max(30000).default(DEFAULT_CONFIG.autoSaveDelayMs).description('Debounce delay in ms before auto-saving notes'),
  pollIntervalMs: Schema.number().min(500).max(60000).default(DEFAULT_CONFIG.pollIntervalMs).description('Revision polling interval in ms while panel is focused'),
  persistentIndexCache: Schema.boolean().default(DEFAULT_CONFIG.persistentIndexCache).description('Persist derived index snapshot and graph layout cache under .foam/cache'),
  graphPrelayoutEnabled: Schema.boolean().default(DEFAULT_CONFIG.graphPrelayoutEnabled).description('Precompute full graph layout in a background Worker thread'),
  graphPrelayoutTimeoutMs: Schema.number().min(1000).max(60000).default(DEFAULT_CONFIG.graphPrelayoutTimeoutMs).description('Timeout in ms before falling back to chunked main-thread graph layout'),
});

export function normalizeConfig(raw?: Partial<KnowledgeNotesConfig>): KnowledgeNotesConfig {
  const merged: KnowledgeNotesConfig = {
    agentWriteEnabled: typeof raw?.agentWriteEnabled === 'boolean' ? raw.agentWriteEnabled : DEFAULT_CONFIG.agentWriteEnabled,
    ignoreGlobs: Array.isArray(raw?.ignoreGlobs) ? raw.ignoreGlobs.filter((g): g is string => typeof g === 'string' && g.trim().length > 0) : [...DEFAULT_IGNORE_GLOBS],
    maxNoteBytes: typeof raw?.maxNoteBytes === 'number' && Number.isFinite(raw.maxNoteBytes) ? raw.maxNoteBytes : DEFAULT_CONFIG.maxNoteBytes,
    autoSaveDelayMs: typeof raw?.autoSaveDelayMs === 'number' && Number.isFinite(raw.autoSaveDelayMs) ? raw.autoSaveDelayMs : DEFAULT_CONFIG.autoSaveDelayMs,
    pollIntervalMs: typeof raw?.pollIntervalMs === 'number' && Number.isFinite(raw.pollIntervalMs) ? raw.pollIntervalMs : DEFAULT_CONFIG.pollIntervalMs,
    persistentIndexCache: raw?.persistentIndexCache !== undefined ? raw.persistentIndexCache : DEFAULT_CONFIG.persistentIndexCache,
    graphPrelayoutEnabled: raw?.graphPrelayoutEnabled !== undefined ? raw.graphPrelayoutEnabled : DEFAULT_CONFIG.graphPrelayoutEnabled,
    graphPrelayoutTimeoutMs: raw?.graphPrelayoutTimeoutMs !== undefined ? raw.graphPrelayoutTimeoutMs : DEFAULT_CONFIG.graphPrelayoutTimeoutMs,
  };
  if (typeof merged.persistentIndexCache !== 'boolean') {
    throw new Error('config.persistentIndexCache must be a boolean (true or false)');
  }
  if (typeof merged.graphPrelayoutEnabled !== 'boolean') {
    throw new Error('config.graphPrelayoutEnabled must be a boolean (true or false)');
  }
  if (typeof merged.graphPrelayoutTimeoutMs !== 'number' || !Number.isFinite(merged.graphPrelayoutTimeoutMs) || merged.graphPrelayoutTimeoutMs < 1000 || merged.graphPrelayoutTimeoutMs > 60000) {
    throw new Error('config.graphPrelayoutTimeoutMs must be a number between 1000 and 60000 (ms)');
  }
  if (merged.maxNoteBytes < 1024 || merged.maxNoteBytes > 64 * 1024 * 1024) {
    throw new Error('config.maxNoteBytes must be between 1024 and 67108864');
  }
  if (merged.autoSaveDelayMs < 200 || merged.autoSaveDelayMs > 30000) {
    throw new Error('config.autoSaveDelayMs must be between 200 and 30000');
  }
  if (merged.pollIntervalMs < 500 || merged.pollIntervalMs > 60000) {
    throw new Error('config.pollIntervalMs must be between 500 and 60000');
  }
  // Always include mandatory exclusions
  for (const mandatory of DEFAULT_IGNORE_GLOBS) {
    if (!merged.ignoreGlobs.includes(mandatory)) merged.ignoreGlobs.push(mandatory);
  }
  return merged;
}
