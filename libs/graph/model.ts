import type { GraphViewEdge, GraphViewNode } from './GraphView.tsx';

export const GRAPH_TAG_PREFIX = 'tag:';
export const GRAPH_GROUP_PALETTE: readonly string[] = [
  '#5b7fe0', '#d9734e', '#a9744f', '#a46bd6',
  '#c9952b', '#d05a86', '#3d9bb3', '#8a9a3b',
];
export const GRAPH_TAG_COLOR = '#2f9e6b';

export interface GraphNodeInput {
  id: string;
  label: string;
  group?: string;
  tags?: readonly string[];
}

export interface GraphPlaceholderInput {
  id: string;
  label: string;
  group?: string;
  path?: string;
}

export interface GraphLinkInput {
  source: string;
  target?: string;
  placeholder?: GraphPlaceholderInput;
  ambiguous?: boolean;
}

export interface GraphBuildInput {
  nodes: readonly GraphNodeInput[];
  links: readonly GraphLinkInput[];
}

export interface GraphModelNode {
  id: string;
  label: string;
  group: string;
  tags: string[];
  missing: boolean;
  path?: string;
}

export interface GraphModelEdge {
  source: string;
  target: string;
}

export interface GraphModel {
  nodes: GraphModelNode[];
  edges: GraphModelEdge[];
}

export interface GraphModelFilter {
  query?: string;
  showMissing?: boolean;
  showTags?: boolean;
  showOrphans?: boolean;
  groupColors?: ReadonlyMap<string, string>;
}

export interface GraphViewModel {
  nodes: GraphViewNode[];
  edges: GraphViewEdge[];
}

const compareCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function buildGraph(input: GraphBuildInput): GraphModel {
  const realMap = new Map<string, GraphModelNode>();
  for (const node of input.nodes) {
    if (!node || typeof node.id !== 'string' || node.id.length === 0 || realMap.has(node.id)) continue;
    realMap.set(node.id, {
      id: node.id,
      label: node.label,
      group: node.group ?? '',
      tags: [...new Set(node.tags ?? [])].filter((t): t is string => typeof t === 'string' && t.length > 0).sort(compareCodeUnit),
      missing: false,
    });
  }

  const placeholders = new Map<string, GraphModelNode>();
  const edgeMap = new Map<string, GraphModelEdge>();
  for (const link of input.links) {
    if (!link || link.ambiguous || !realMap.has(link.source)) continue;
    let targetId = '';
    if (typeof link.target === 'string' && link.target.length > 0) {
      targetId = link.target;
    } else if (link.placeholder && typeof link.placeholder.id === 'string' && link.placeholder.id.length > 0) {
      const p = link.placeholder;
      targetId = p.id;
      if (!realMap.has(targetId) && !placeholders.has(targetId)) {
        placeholders.set(targetId, {
          id: targetId,
          label: p.label,
          group: p.group ?? '',
          tags: [],
          missing: true,
          ...(p.path !== undefined ? { path: p.path } : {}),
        });
      }
    } else {
      continue;
    }
    if (targetId === link.source) continue;
    const key = `${link.source}\u0000${targetId}`;
    if (!edgeMap.has(key)) edgeMap.set(key, { source: link.source, target: targetId });
  }

  const nodes = [...realMap.values(), ...placeholders.values()].sort((a, b) => compareCodeUnit(a.id, b.id));
  const allIds = new Set(nodes.map((n) => n.id));
  const edges = [...edgeMap.values()]
    .filter((e) => allIds.has(e.source) && allIds.has(e.target))
    .sort((a, b) => compareCodeUnit(a.source, b.source) || compareCodeUnit(a.target, b.target));
  return { nodes, edges };
}

const groupColorCollator = new Intl.Collator();
const localAdjacencyCache = new WeakMap<GraphModel, Map<string, string[]>>();

export function graphGroupColors(nodes: readonly GraphModelNode[]): Map<string, string> {
  const groups = [...new Set(nodes.map((n) => n.group).filter(Boolean))].sort((a, b) => groupColorCollator.compare(a, b));
  return new Map(groups.map((group, i) => [group, GRAPH_GROUP_PALETTE[i % GRAPH_GROUP_PALETTE.length]!]));
}

const toViewNode = (node: GraphModelNode, colors: ReadonlyMap<string, string>): GraphViewNode => ({
  id: node.id,
  label: node.label,
  color: colors.get(node.group),
  hollow: node.missing,
});

export function filterGraph(model: GraphModel, filter: GraphModelFilter = {}): GraphViewModel {
  const query = (filter.query ?? '').trim().toLowerCase();
  const showMissing = filter.showMissing ?? false;
  const showTags = filter.showTags ?? false;
  const showOrphans = filter.showOrphans ?? true;
  const colors = filter.groupColors ?? graphGroupColors(model.nodes);

  const baseNodes = model.nodes.filter(
    (n) => (showMissing || !n.missing) && (!query || n.label.toLowerCase().includes(query) || n.id.toLowerCase().includes(query)),
  );
  const ids = new Set(baseNodes.map((n) => n.id));
  let nodes: GraphViewNode[] = baseNodes.map((n) => toViewNode(n, colors));
  const edges: GraphViewEdge[] = model.edges
    .filter((e) => ids.has(e.source) && ids.has(e.target))
    .map((e) => ({ source: e.source, target: e.target }));

  if (showTags) {
    const tags = new Set<string>();
    for (const node of baseNodes) {
      for (const tag of node.tags) {
        if (!tag) continue;
        tags.add(tag);
        edges.push({ source: node.id, target: `${GRAPH_TAG_PREFIX}${tag}` });
      }
    }
    for (const tag of [...tags].sort(compareCodeUnit)) {
      nodes.push({ id: `${GRAPH_TAG_PREFIX}${tag}`, label: `#${tag}`, color: GRAPH_TAG_COLOR, hollow: false });
    }
  }

  if (!showOrphans) {
    const connected = new Set<string>();
    for (const e of edges) {
      connected.add(e.source);
      connected.add(e.target);
    }
    nodes = nodes.filter((n) => connected.has(n.id));
  }

  return { nodes, edges };
}

export function localGraph(model: GraphModel, center: string, depth: number): GraphViewModel {
  if (!model.nodes.some((n) => n.id === center)) return { nodes: [], edges: [] };
  const maxDepth = Number.isFinite(depth) ? Math.max(0, Math.floor(depth)) : 1;
  let adjacent = localAdjacencyCache.get(model);
  if (!adjacent) {
    adjacent = new Map<string, string[]>();
    for (const { source, target } of model.edges) {
      (adjacent.get(source) ?? adjacent.set(source, []).get(source)!).push(target);
      (adjacent.get(target) ?? adjacent.set(target, []).get(target)!).push(source);
    }
    localAdjacencyCache.set(model, adjacent);
  }
  const seen = new Set<string>([center]);
  let frontier = [center];
  for (let level = 0; level < maxDepth && frontier.length > 0; level++) {
    const next: string[] = [];
    for (const id of frontier) {
      for (const neighbor of adjacent.get(id) ?? []) {
        if (seen.has(neighbor)) continue;
        seen.add(neighbor);
        next.push(neighbor);
      }
    }
    frontier = next;
  }
  const colors = graphGroupColors(model.nodes);
  return {
    nodes: model.nodes.filter((n) => seen.has(n.id)).map((n) => toViewNode(n, colors)),
    edges: model.edges
      .filter((e) => seen.has(e.source) && seen.has(e.target))
      .map((e) => ({ source: e.source, target: e.target })),
  };
}

export function listGraphEntities(model: GraphModel): GraphModelNode[] {
  return model.nodes.filter((n) => !n.missing);
}

export function graphModelsEqual(a: GraphModel, b: GraphModel): boolean {
  if (a === b) return true;
  if (a.nodes.length !== b.nodes.length || a.edges.length !== b.edges.length) return false;
  for (let i = 0; i < a.nodes.length; i++) {
    const x = a.nodes[i]!;
    const y = b.nodes[i]!;
    if (x.id !== y.id || x.label !== y.label || x.group !== y.group || x.missing !== y.missing || x.path !== y.path) return false;
    if (x.tags.length !== y.tags.length) return false;
    for (let j = 0; j < x.tags.length; j++) {
      if (x.tags[j] !== y.tags[j]) return false;
    }
  }
  for (let i = 0; i < a.edges.length; i++) {
    if (a.edges[i]!.source !== b.edges[i]!.source || a.edges[i]!.target !== b.edges[i]!.target) return false;
  }
  return true;
}
