// 右栏：当前笔记的局部图谱（按需 Host 子图）、大纲、出链、反向链接与标签。
import { useEffect, useMemo, useRef, useState } from 'react';
import { ForceGraphView } from '../../../libs/graph/ForceGraphView.tsx';
import { filterGraph, graphGroupColors, type GraphModelNode } from '../../../libs/graph/model.ts';
import { outlineOf, parseMarkdown } from '../../../libs/markdown/parse.ts';
import { SegmentedControl } from '../../../libs/ui/controls.tsx';
import { Icon } from '../../../libs/ui/icons.tsx';
import { useStored } from '../../../libs/ui/use-stored.ts';
import type { GraphData, NoteLinkRef } from '../shared/contracts.ts';
import { callKb } from './api.ts';
import { createForceGraph } from './graph-engine.ts';
import type { Notes } from './use-notes.ts';

const EMPTY_LOCAL: GraphData = { nodes: [], edges: [] };

export function ContextPanel({ notes, onOpenNode, onOpen, onOpenLink, onJump, onTag, fetchLocalGraph }: {
  notes: Notes;
  onOpenNode: (id: string, sourceNodes?: GraphModelNode[]) => void;
  onOpen: (path: string) => void;
  onOpenLink: (link: NoteLinkRef) => void;
  onJump: (line: number) => void;
  onTag: (tag: string) => void;
  fetchLocalGraph?: (path: string, depth: number, signal?: AbortSignal) => Promise<GraphData>;
}) {
  const { note, draft, backlinks, vaultId, revision } = notes;
  const [depth, setDepth] = useStored<1 | 2>('kb.localDepth', 1);
  const path = note?.path ?? '';
  const [localModel, setLocalModel] = useState<GraphData>(EMPTY_LOCAL);
  const seqRef = useRef(0);
  const fetchLocalGraphRef = useRef(fetchLocalGraph);
  fetchLocalGraphRef.current = fetchLocalGraph;

  useEffect(() => {
    if (!vaultId || !path) {
      setLocalModel(EMPTY_LOCAL);
      return;
    }
    const seq = ++seqRef.current;
    const ctrl = new AbortController();
    setLocalModel(EMPTY_LOCAL);
    const fetcher = fetchLocalGraphRef.current;
    const promise = fetcher
      ? fetcher(path, depth, ctrl.signal)
      : callKb<GraphData>('graph.local', { path, depth }, { vaultId, signal: ctrl.signal }).then((r) => r.result);
    promise.then((g) => {
      if (!ctrl.signal.aborted && seq === seqRef.current) setLocalModel(g);
    }).catch(() => {
      if (!ctrl.signal.aborted && seq === seqRef.current) setLocalModel(EMPTY_LOCAL);
    });
    return () => ctrl.abort();
  }, [vaultId, path, depth, revision]);

  const local = useMemo(() => filterGraph(localModel, { showMissing: true, groupColors: graphGroupColors(localModel.nodes) }), [localModel]);
  const outline = useMemo(() => outlineOf(parseMarkdown(draft)), [draft]);
  if (!note) return <div className="kb-hint">打开笔记后显示它的链接与大纲。</div>;

  const outgoing = [...new Map(note.links.map((l) => [l.resolvedPath ?? l.target, l])).values()];

  return (
    <>
      <div className="kb-section-head">
        <h4 className="kb-section-title">局部图谱</h4>
        <SegmentedControl<'1' | '2'> ariaLabel="局部图谱层数" size="sm" value={String(depth) as '1' | '2'} onChange={(v) => setDepth(v === '2' ? 2 : 1)} options={[{ value: '1', label: '1 层' }, { value: '2', label: '2 层' }]} />
      </div>
      <div className="kb-local-graph">
        <ForceGraphView
          key={`local:${vaultId ?? 'none'}`}
          createForceGraph={createForceGraph}
          compact
          directed
          pinOnDrag={false}
          cooldownTicks={60}
          refitKey={`${path}:${depth}`}
          ariaLabel="当前笔记的局部图谱"
          nodes={local.nodes}
          edges={local.edges}
          activeId={path}
          onSelect={(id) => onOpenNode(id, localModel.nodes)}
          emptyText="暂无关联图谱节点"
        />
      </div>

      <h4 className="kb-section-title">大纲 {outline.length}</h4>
      <nav aria-label="大纲">
        {outline.length === 0 && <div className="kb-hint">没有标题</div>}
        {outline.map((h) => (
          <button key={h.line} type="button" className="kb-row" style={{ paddingLeft: 8 + (h.level - 1) * 12 }} onClick={() => onJump(h.line)}>
            <span className="kb-row-name">{h.text}</span>
          </button>
        ))}
      </nav>

      <h4 className="kb-section-title">出链 {outgoing.length}</h4>
      <div>
        {outgoing.length === 0 && <div className="kb-hint">暂无出链</div>}
        {outgoing.map((l) => (
          <button key={l.resolvedPath ?? l.target} type="button" className={`kb-row ${l.broken ? 'is-broken' : ''}`} title={l.broken ? '尚未创建' : l.resolvedPath} onClick={() => onOpenLink(l)}>
            <Icon name={l.broken ? 'plus' : 'file'} size={14} /><span className="kb-row-name">{l.alias ?? l.target}</span>
          </button>
        ))}
      </div>

      <h4 className="kb-section-title">反向链接 {backlinks.length}</h4>
      {backlinks.length === 0 && <div className="kb-hint">暂无反向链接</div>}
      {backlinks.map((bl, i) => (
        <button key={`${bl.sourcePath}-${bl.line}-${i}`} type="button" className="kb-card" onClick={() => onOpen(bl.sourcePath)}>
          <span className="kb-card-title">{bl.sourceTitle}</span>
          <span className="kb-card-meta">{bl.sourcePath}:{bl.line}</span>
          <span className="kb-card-excerpt">{bl.excerpt}</span>
        </button>
      ))}

      {note.tags.length > 0 && (
        <>
          <h4 className="kb-section-title">标签</h4>
          <div className="kb-tags">
            {note.tags.map((t) => <button key={t} type="button" className="kb-tag" onClick={() => onTag(t)}>#{t}</button>)}
          </div>
        </>
      )}
    </>
  );
}
