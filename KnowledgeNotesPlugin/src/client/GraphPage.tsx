import { useMemo, useState } from 'react';
import { ForceGraphView } from '../../../libs/graph/ForceGraphView.tsx';
import { GRAPH_TAG_COLOR, filterGraph, graphGroupColors } from '../../../libs/graph/model.ts';
import { Button } from '../../../libs/ui/controls.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import { useStored } from '../../../libs/ui/use-stored.ts';
import type { GraphData } from '../shared/contracts.ts';
import { createForceGraph } from './graph-engine.ts';

const LARGE_VAULT = 3000;

export interface GraphPageProps {
  graph: GraphData;
  activePath?: string;
  onOpenNode: (id: string) => void;
  positions?: ReadonlyMap<string, { x: number; y: number }>;
  positionsKey?: string;
  staticLayout?: boolean;
  cooldownTicks?: number;
  refitKey?: string;
  onRelayout?: () => void;
}

export function GraphPage({ graph, activePath, onOpenNode, positions, positionsKey, staticLayout, cooldownTicks, refitKey, onRelayout }: GraphPageProps) {
  const [query, setQuery] = useState('');
  const large = graph.nodes.length > LARGE_VAULT;
  const [options, setOptions] = useStored('kb.graph', { showMissing: false, showTags: false, showOrphans: null as boolean | null });
  const showOrphans = options.showOrphans ?? !large;
  const colors = useMemo(() => graphGroupColors(graph.nodes), [graph]);
  const visible = useMemo(
    () => filterGraph(graph, { query, showMissing: options.showMissing, showTags: options.showTags, showOrphans, groupColors: colors }),
    [graph, query, options.showMissing, options.showTags, showOrphans, colors],
  );
  const matches = query.trim() ? visible.nodes.slice(0, 8) : [];

  const toggle = (label: string, checked: boolean, patch: Partial<typeof options>) => (
    <label className="kb-check">
      <input type="checkbox" checked={checked} onChange={() => setOptions({ ...options, ...patch })} />
      {label}
    </label>
  );

  return (
    <div className="kb-graph-page">
      <div className="kb-graph-stage">
        <ForceGraphView
          createForceGraph={createForceGraph}
          ariaLabel="知识图谱"
          insetLeft={232}
          nodes={visible.nodes}
          edges={visible.edges}
          activeId={activePath}
          onSelect={onOpenNode}
          directed
          pinOnDrag
          positions={positions}
          positionsKey={positionsKey}
          staticLayout={staticLayout}
          cooldownTicks={cooldownTicks}
          refitKey={refitKey}
          emptyText={query.trim() ? '没有匹配的节点' : '还没有可显示的节点。在笔记里写 [[另一篇笔记]] 就会连起来。'}
        />
      </div>
      <div className="kb-graph-panel">
        <input
          className="dshx-input"
          type="search"
          aria-label="过滤图谱节点"
          placeholder="按标题或路径过滤…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing && matches[0]) onOpenNode(matches[0].id); }}
        />
        {matches.length > 0 && (
          <div>
            {matches.map((n) => (
              <button key={n.id} type="button" className="kb-row" onClick={() => onOpenNode(n.id)}>
                <Icon name="file" size={13} /><span className="kb-row-name">{n.label}</span>
              </button>
            ))}
          </div>
        )}
        {toggle('未创建的笔记', options.showMissing, { showMissing: !options.showMissing })}
        {toggle('标签', options.showTags, { showTags: !options.showTags })}
        {toggle('孤立笔记', showOrphans, { showOrphans: !showOrphans })}
        {onRelayout && <Button size="sm" onClick={onRelayout}>重新布局</Button>}
        {large && options.showOrphans === null && <div className="kb-hint">节点较多，默认隐藏孤立笔记。</div>}
        {(colors.size > 0 || options.showTags) && (
          <ul className="kb-legend" aria-label="图例">
            {[...colors].slice(0, 8).map(([folder, color]) => <li key={folder}><i style={{ background: color }} />{folder}</li>)}
            {options.showTags && <li><i style={{ background: GRAPH_TAG_COLOR }} />标签</li>}
          </ul>
        )}
        <div className="kb-card-meta" role="status">{visible.nodes.length} 个节点 · {visible.edges.length} 条连接</div>
      </div>
    </div>
  );
}
