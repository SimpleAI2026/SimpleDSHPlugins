export type CompositeBoardId = 'intelligence' | 'coding' | 'agentic' | 'cost' | 'speed' | 'context';
export type SourceId = 'aa' | 'aa_time' | 'aa_ttft' | 'lmarena' | 'openrouter' | 'github';

export interface CompositeSourceMeta {
  id: SourceId;
  name: string;
  url: string;
  updatedAt: string;
  license: string;
  status: 'ok' | 'excluded' | 'empty';
  count: number;
  screenshots?: string[];
}

export interface SourceDetailItem {
  sourceName: string;
  rawValue: number;
  normalizedScore: number | null;
  baseWeight: number;
  effectiveWeight: number;
  url: string | null;
}

export interface CompositeModelEntry {
  rank: number;
  canonicalId: string;
  model: string;
  vendor: string;
  effortTier: string;
  openWeights: boolean;
  releaseDate: string | null;
  isNew: boolean;
  compositeScore: number | null;
  displayValue: number | null;
  coverageCount: number;
  totalBoardSources: number;
  lowCoverage: boolean;
  intelligenceScore: number | null;
  costPerTaskUsd: number | null;
  blendedUsdPerM: number | null;
  timePerTaskMin: number | null;
  ttftSec: number | null;
  contextWindow: number | null;
  sourcesDetail: Partial<Record<SourceId, SourceDetailItem>>;
}

export interface CompositeBoard {
  id: CompositeBoardId;
  title: string;
  subtitle: string;
  description: string;
  direction: '越高越好' | '越低越好';
  metricLabel: string;
  unit: string;
  capabilityBoard: boolean;
  weights: Partial<Record<SourceId, number>>;
  mainCount: number;
  lowCoverageCount: number;
  entries: CompositeModelEntry[];
}

export interface ModelLeaderboardsSnapshot {
  schemaVersion: 2;
  source: string;
  snapshotDate: string;
  capturedAt: string;
  distributionMode: 'local-personal-only' | 'public-three-source' | 'licensed-public';
  artificialAnalysisIncluded: boolean;
  artificialAnalysisNotice: string;
  sources: CompositeSourceMeta[];
  boards: CompositeBoard[];
}

export interface CompositeFilterState {
  boardId: CompositeBoardId;
  openWeightsFilter: 'all' | 'proprietary' | 'open';
  vendor: string;
  query: string;
  onlyNew: boolean;
  includeLowCoverage: boolean;
  limit: number;
  sortBy: 'rank' | 'compositeScore' | 'cost' | 'speed' | 'context';
  sortDir: 'asc' | 'desc';
}

export interface ParetoPoint {
  entry: CompositeModelEntry;
  cost: number;
  score: number;
  onFrontier: boolean;
}

export interface ParetoDataset {
  points: ParetoPoint[];
  frontier: [number, number][];
  excludedCount: number;
}

export interface SourceBreakdownDataset {
  models: string[];
  entries: CompositeModelEntry[];
  series: {
    id: SourceId;
    name: string;
    values: (number | null)[];
  }[];
}

export function createInitialCompositeFilter(snapshot: ModelLeaderboardsSnapshot): CompositeFilterState {
  const firstId = snapshot.boards[0]?.id ?? 'intelligence';
  return {
    boardId: firstId,
    openWeightsFilter: 'all',
    vendor: 'all',
    query: '',
    onlyNew: false,
    includeLowCoverage: false,
    limit: 15,
    sortBy: 'rank',
    sortDir: 'asc',
  };
}

export function listVendors(board: CompositeBoard | undefined): string[] {
  if (!board) return [];
  const counts = new Map<string, number>();
  for (const e of board.entries) {
    counts.set(e.vendor, (counts.get(e.vendor) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([v]) => v);
}

export function filterCompositeEntries(
  board: CompositeBoard | undefined,
  state: CompositeFilterState,
): CompositeModelEntry[] {
  if (!board) return [];
  const q = state.query.trim().toLowerCase();
  const filtered = board.entries.filter((e) => {
    if (!state.includeLowCoverage && e.lowCoverage) return false;
    if (state.openWeightsFilter === 'open' && !e.openWeights) return false;
    if (state.openWeightsFilter === 'proprietary' && e.openWeights) return false;
    if (state.vendor !== 'all' && e.vendor !== state.vendor) return false;
    if (state.onlyNew && !e.isNew) return false;
    if (q) {
      const hay = `${e.model} ${e.vendor} ${e.canonicalId} ${e.effortTier}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = state.sortDir === 'asc' ? 1 : -1;
  return [...filtered].sort((a, b) => {
    if (state.sortBy === 'rank') return (a.rank - b.rank) * dir;
    if (state.sortBy === 'compositeScore') {
      return ((a.compositeScore ?? -1) - (b.compositeScore ?? -1)) * dir;
    }
    if (state.sortBy === 'cost') {
      const aNull = a.costPerTaskUsd == null;
      const bNull = b.costPerTaskUsd == null;
      if (aNull !== bNull) return aNull ? 1 : -1;
      if (aNull && bNull) return (a.blendedUsdPerM ?? Infinity) - (b.blendedUsdPerM ?? Infinity);
      return ((a.costPerTaskUsd as number) - (b.costPerTaskUsd as number)) * dir;
    }
    if (state.sortBy === 'speed') {
      const aNull = a.timePerTaskMin == null;
      const bNull = b.timePerTaskMin == null;
      if (aNull !== bNull) return aNull ? 1 : -1;
      if (aNull && bNull) return a.rank - b.rank;
      return ((a.timePerTaskMin as number) - (b.timePerTaskMin as number)) * dir;
    }
    if (state.sortBy === 'context') {
      return ((a.contextWindow ?? 0) - (b.contextWindow ?? 0)) * dir;
    }
    return a.rank - b.rank;
  });
}

export function buildParetoDataset(snapshot: ModelLeaderboardsSnapshot, entries: CompositeModelEntry[]): ParetoDataset {
  const intelBoard = snapshot.boards.find((b) => b.id === 'intelligence');
  const intelScoreById = new Map<string, number>();
  for (const e of intelBoard?.entries ?? []) {
    if (typeof e.compositeScore === 'number') intelScoreById.set(e.canonicalId, e.compositeScore);
  }

  const raw: { entry: CompositeModelEntry; cost: number; score: number }[] = [];
  let excludedCount = 0;
  for (const e of entries) {
    const cost = e.costPerTaskUsd;
    const score = intelScoreById.get(e.canonicalId) ?? e.compositeScore;
    if (cost == null || cost <= 0 || score == null || !Number.isFinite(score)) {
      excludedCount++;
      continue;
    }
    raw.push({ entry: e, cost, score });
  }

  // Compute Pareto frontier (lower cost, higher score)
  const sortedByCost = [...raw].sort((a, b) => a.cost - b.cost || b.score - a.score);
  const frontierSet = new Set<string>();
  const frontier: [number, number][] = [];
  let bestScore = -Infinity;
  for (const p of sortedByCost) {
    if (p.score > bestScore) {
      bestScore = p.score;
      frontierSet.add(p.entry.canonicalId);
      frontier.push([p.cost, p.score]);
    }
  }

  return {
    points: raw.map((p) => ({ ...p, onFrontier: frontierSet.has(p.entry.canonicalId) })),
    frontier,
    excludedCount,
  };
}

export function buildSourceBreakdownDataset(board: CompositeBoard, entries: CompositeModelEntry[], limit = 10): SourceBreakdownDataset {
  const top = entries.slice(0, limit);
  const activeSources = (Object.keys(board.weights) as SourceId[]).filter((id) =>
    top.some((e) => e.sourcesDetail[id]?.normalizedScore != null),
  );
  const labels: Record<SourceId, string> = {
    aa: 'Artificial Analysis',
    aa_time: 'Artificial Analysis（任务耗时）',
    aa_ttft: 'Artificial Analysis（首字延迟 TTFT）',
    lmarena: 'LMArena',
    github: 'GitHub 快照',
    openrouter: 'OpenRouter',
  };
  return {
    models: top.map((e) => e.model),
    entries: top,
    series: activeSources.map((id) => ({
      id,
      name: labels[id],
      values: top.map((e) => e.sourcesDetail[id]?.normalizedScore ?? null),
    })),
  };
}

export function formatContextWindow(tokens: number | null): string {
  if (tokens == null || !Number.isFinite(tokens) || tokens <= 0) return '—';
  if (tokens >= 1_000_000) return `${Number((tokens / 1_000_000).toFixed(2))}M`;
  if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}K`;
  return String(tokens);
}

export function formatUsd(val: number | null): string {
  if (val == null || !Number.isFinite(val)) return '—';
  if (val === 0) return '$0.00';
  if (val < 0.1) return `$${val.toFixed(4)}`;
  return `$${val.toFixed(2)}`;
}

export function formatUsdPerM(val: number | null): string {
  if (val == null || !Number.isFinite(val)) return '—';
  return `${formatUsd(val)}/M`;
}

export function formatSourceRawValue(boardId: CompositeBoard['id'], sourceId: SourceId, rawValue: number): string {
  if (boardId === 'cost') {
    return sourceId === 'aa' ? `${formatUsd(rawValue)}/任务` : `${formatUsd(rawValue)}/M tokens`;
  }
  if (boardId === 'speed') {
    return sourceId === 'aa_ttft' ? `${rawValue.toFixed(2)} s (TTFT)` : `${rawValue.toFixed(1)} min`;
  }
  if (boardId === 'context') return formatContextWindow(rawValue);
  return String(rawValue);
}

export function formatBoardValue(board: CompositeBoard, entry: CompositeModelEntry): string {
  if (board.id === 'cost') {
    return board.unit === 'USD/M' ? formatUsdPerM(entry.blendedUsdPerM) : formatUsd(entry.costPerTaskUsd);
  }
  if (board.id === 'speed') return entry.timePerTaskMin != null ? `${entry.timePerTaskMin.toFixed(1)} min` : '—';
  if (board.id === 'context') return formatContextWindow(entry.contextWindow);
  return entry.compositeScore != null ? entry.compositeScore.toFixed(1) : '—';
}

export function truncateLabel(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(1, maxLen - 1))}…`;
}

export function escapeHtml(input: string): string {
  return String(input)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
