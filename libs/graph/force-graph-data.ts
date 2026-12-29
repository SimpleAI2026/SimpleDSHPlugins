import type { GraphViewEdge, GraphViewNode } from './GraphView.tsx';
import type { ForceGraphData, ForceGraphLinkObject, ForceGraphNodeObject } from './force-graph-types.ts';

export interface ForceGraphSnapshot extends ForceGraphData {
  byId: Map<string, ForceGraphNodeObject>;
  neighbors: Map<string, Set<string>>;
}

export interface PinnedPosition {
  x: number;
  y: number;
}

/** 节点集合和边集合的签名；签名不变时只需重绘。 */
export function forceGraphSignature(nodes: ReadonlyArray<GraphViewNode>, edges: ReadonlyArray<GraphViewEdge>): string {
  return `${nodes.map((n) => n.id).join('\u0000')}\u0001${edges.map((e) => `${e.source}\u0002${e.target}`).join('\u0000')}`;
}

export function linkSourceId(link: ForceGraphLinkObject): string {
  return link.sourceId ?? (typeof link.source === 'string' ? link.source : link.source.id);
}

export function linkTargetId(link: ForceGraphLinkObject): string {
  return link.targetId ?? (typeof link.target === 'string' ? link.target : link.target.id);
}

const finite = (value: number | undefined): value is number => typeof value === 'number' && Number.isFinite(value);

/**
 * 克隆出交给引擎的数据。忽略端点不存在的边和自环；按 id 沿用旧节点的位置和已固定的坐标。
 * 不修改调用方传入的数组和对象。
 */
export function buildForceGraphData(
  nodes: ReadonlyArray<GraphViewNode>,
  edges: ReadonlyArray<GraphViewEdge>,
  previous: ReadonlyArray<ForceGraphNodeObject> = [],
  pinned: ReadonlyMap<string, PinnedPosition> = new Map(),
  externalPositions?: ReadonlyMap<string, { x: number; y: number }>,
): ForceGraphSnapshot {
  const before = new Map<string, ForceGraphNodeObject>();
  for (const node of previous) before.set(node.id, node);

  const clones: ForceGraphNodeObject[] = [];
  const byId = new Map<string, ForceGraphNodeObject>();
  const neighbors = new Map<string, Set<string>>();
  for (const node of nodes) {
    const clone: ForceGraphNodeObject = { id: node.id, label: node.label, color: node.color, hollow: node.hollow, degree: 0 };
    const old = before.get(node.id);
    if (old && finite(old.x) && finite(old.y)) {
      clone.x = old.x;
      clone.y = old.y;
      if (finite(old.vx)) clone.vx = old.vx;
      if (finite(old.vy)) clone.vy = old.vy;
    }
    if (externalPositions) {
      const ext = externalPositions.get(node.id);
      if (ext && finite(ext.x) && finite(ext.y)) {
        clone.x = ext.x;
        clone.y = ext.y;
        clone.vx = 0;
        clone.vy = 0;
      }
    }
    const pin = pinned.get(node.id);
    if (pin) {
      clone.x = clone.fx = pin.x;
      clone.y = clone.fy = pin.y;
      clone.vx = clone.vy = 0;
    }
    clones.push(clone);
    byId.set(clone.id, clone);
    neighbors.set(clone.id, new Set());
  }

  const links: ForceGraphLinkObject[] = [];
  for (const edge of edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target || source.id === target.id) continue;
    links.push({ source: source.id, target: target.id, sourceId: source.id, targetId: target.id });
    source.degree = (source.degree ?? 0) + 1;
    target.degree = (target.degree ?? 0) + 1;
    neighbors.get(source.id)!.add(target.id);
    neighbors.get(target.id)!.add(source.id);
  }

  // 增量更新时，新节点从相邻的已有节点附近开始布局。
  if (before.size) {
    clones.forEach((clone, index) => {
      if (finite(clone.x) && finite(clone.y)) return;
      for (const id of neighbors.get(clone.id)!) {
        const anchor = byId.get(id);
        if (anchor && before.has(id) && finite(anchor.x) && finite(anchor.y)) {
          const angle = index * 2.399963;
          clone.x = anchor.x + Math.cos(angle) * 20;
          clone.y = anchor.y + Math.sin(angle) * 20;
          break;
        }
      }
    });
  }

  return { nodes: clones, links, byId, neighbors };
}

/** 签名不变时只刷新显示字段，保留坐标。 */
export function refreshForceGraphAppearance(snapshot: ForceGraphSnapshot, nodes: ReadonlyArray<GraphViewNode>): void {
  nodes.forEach((node, index) => {
    const clone = snapshot.nodes[index]?.id === node.id ? snapshot.nodes[index] : snapshot.byId.get(node.id);
    if (!clone) return;
    clone.label = node.label;
    clone.color = node.color;
    clone.hollow = node.hollow;
  });
}

/** 用和 GraphView 相同的规则计算节点半径。 */
export function forceGraphRadius(node: ForceGraphNodeObject): number {
  return 4 + Math.min(9, Math.sqrt(node.degree ?? 0) * 2);
}
