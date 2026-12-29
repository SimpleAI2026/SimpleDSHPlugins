import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { GraphLayoutData } from '../shared/contracts.ts';
import type { GraphModelNode } from '../../../libs/graph/model.ts';
import { callKb } from './api.ts';
import { GraphPage } from './GraphPage.tsx';
import type { Notes } from './use-notes.ts';

const GOLDEN_ANGLE = 2.399963229728653;
const SEED_R_SCALE = 60;

export function computeSeedPositionsMap(graph: { nodes: ReadonlyArray<{ id: string }> }): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  const total = Math.max(graph.nodes.length, 1);
  const rMax = SEED_R_SCALE * Math.sqrt(total / Math.PI);
  graph.nodes.forEach((n, i) => {
    const r = rMax * Math.sqrt((i + 0.5) / total);
    const angle = i * GOLDEN_ANGLE;
    out.set(n.id, { x: r * Math.cos(angle), y: r * Math.sin(angle) });
  });
  return out;
}

export function FullGraphContainer({
  notes,
  onOpenNode,
}: {
  notes: Notes;
  onOpenNode: (id: string, sourceNodes: GraphModelNode[]) => void;
}) {
  const vaultId = notes.vaultId ?? '';
  const graph = notes.data.graph;
  const ensureGraph = notes.ensureGraph;

  const [layoutInfo, setLayoutInfo] = useState<{ key: string; map: Map<string, { x: number; y: number }>; nonce: number } | null>(null);
  const [disabledPrelayout, setDisabledPrelayout] = useState(false);
  const [relayoutNonce, setRelayoutNonce] = useState(0);
  const [manualFitKey, setManualFitKey] = useState<string | undefined>(undefined);
  const consumedRelayoutRef = useRef(0);

  // 按需加载全图；revision 变化时刷新，内容未变时 ensureGraph 内部复用 graph 引用
  useEffect(() => {
    if (!vaultId) return;
    void ensureGraph(vaultId);
  }, [vaultId, notes.revision, ensureGraph]);

  useEffect(() => {
    setLayoutInfo(null);
    setDisabledPrelayout(false);
    setManualFitKey(undefined);
  }, [vaultId]);

  // 拉取或复用 Host 预布局坐标；图谱模型拓扑变化时重新请求（同拓扑 Host 命中缓存快速返回）
  const graphRef = graph;
  useEffect(() => {
    if (!vaultId || !graphRef.nodes.length) {
      setLayoutInfo(null);
      return;
    }
    const ctrl = new AbortController();
    const requestedNonce = relayoutNonce;
    const isForce = requestedNonce > consumedRelayoutRef.current;
    consumedRelayoutRef.current = requestedNonce;
    callKb<GraphLayoutData>('graph.layout', isForce ? { force: true } : {}, { vaultId, signal: ctrl.signal })
      .then((res) => {
        if (ctrl.signal.aborted || res.result.state === 'disabled') {
          if (!ctrl.signal.aborted && res.result?.state === 'disabled') setDisabledPrelayout(true);
          return;
        }
        const map = new Map<string, { x: number; y: number }>();
        for (const [id, pair] of Object.entries(res.result.positions)) {
          if (Array.isArray(pair) && pair.length === 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1])) map.set(id, { x: pair[0], y: pair[1] });
        }
        setDisabledPrelayout(false);
        if (isForce) setManualFitKey(`relayout:${requestedNonce}`);
        setLayoutInfo((prev) => ({ key: res.result.layoutKey, map, nonce: (prev?.nonce ?? 0) + 1 }));
      })
      .catch((err) => {
        if (ctrl.signal.aborted || (err as { name?: string })?.name === 'AbortError') return;
        // 预布局请求失败：保留已可用全图，回退引擎有界预算布局
        setDisabledPrelayout(true);
      });
    return () => ctrl.abort();
  }, [vaultId, graphRef, relayoutNonce]);

  const seedMap = useMemo(() => computeSeedPositionsMap(graph), [graph]);
  const useStaticPositions = !disabledPrelayout && (layoutInfo !== null || graph.nodes.length > 0);

  const positions = useMemo(() => {
    if (disabledPrelayout) return undefined;
    if (layoutInfo) return layoutInfo.map;
    return seedMap;
  }, [disabledPrelayout, layoutInfo, seedMap]);

  const positionsKey = disabledPrelayout
    ? undefined
    : layoutInfo
      ? `${layoutInfo.key}#${layoutInfo.nonce}`
      : `seed:${vaultId}:${graph.nodes.length}:${graph.nodes[0]?.id ?? ''}`;

  const onRelayout = useCallback(() => {
    setDisabledPrelayout(false);
    setRelayoutNonce((n) => n + 1);
  }, []);

  return (
    <GraphPage
      graph={graph}
      activePath={notes.note?.path}
      onOpenNode={(id) => onOpenNode(id, graph.nodes)}
      positions={positions}
      positionsKey={positionsKey}
      staticLayout={useStaticPositions}
      cooldownTicks={disabledPrelayout ? 90 : undefined}
      refitKey={disabledPrelayout ? undefined : manualFitKey}
      onRelayout={onRelayout}
    />
  );
}
