import { useEffect, useRef, useState } from 'react';
import { useDarkTheme } from '../ui/use-dark-theme.ts';
import type { GraphViewEdge, GraphViewNode, GraphViewProps } from './GraphView.tsx';
import {
  buildForceGraphData,
  forceGraphRadius,
  forceGraphSignature,
  linkSourceId,
  linkTargetId,
  refreshForceGraphAppearance,
  type ForceGraphSnapshot,
  type PinnedPosition,
} from './force-graph-data.ts';
import type { ForceGraphFactory, ForceGraphInstance, ForceGraphLinkObject, ForceGraphNodeObject, ForceGraphTransform } from './force-graph-types.ts';

export type ForceGraphLabelMode = 'auto' | 'always' | 'never';

export interface ForceGraphViewProps extends GraphViewProps {
  /** 创建 force-graph 实例，例如 (element) => new ForceGraph(element)。引用变化时会重建实例。 */
  createForceGraph: ForceGraphFactory;
  /** 在连线的目标端绘制方向箭头。 */
  directed?: boolean;
  /** 拖动节点后将其固定在松开的位置。 */
  pinOnDrag?: boolean;
  /** 标签显示方式，默认 auto。 */
  showLabels?: ForceGraphLabelMode;
  /** 覆盖节点填充色。 */
  nodeColor?: string | ((node: GraphViewNode) => string | undefined);
  /** 覆盖连线颜色。 */
  linkColor?: string | ((edge: GraphViewEdge) => string | undefined);
  /** 布局迭代次数上限。 */
  cooldownTicks?: number;
  /** 可选外部预计算坐标（按节点 id），配合 positionsKey 静态呈现，主线程不做力学迭代。 */
  positions?: ReadonlyMap<string, { x: number; y: number }>;
  /** 外部坐标版本标识；仅版本或图结构变化时才重设坐标。 */
  positionsKey?: string;
  /** 静态呈现控制，传入 positions 时默认 true。 */
  staticLayout?: boolean;
  /** 变化时显式适应窗口（用于局部图切中心等场景，复用引擎实例）。 */
  refitKey?: string;
  onNodeHover?: (id: string | null) => void;
  onBackgroundClick?: () => void;
  /** 没有节点时显示的文字。 */
  emptyText?: string;
  /** 引擎不可用时的提示前缀。 */
  errorText?: string;
  className?: string;
}

interface Controller {
  update(nodes: ReadonlyArray<GraphViewNode>, edges: ReadonlyArray<GraphViewEdge>): void;
  sync(): void;
  relayout(): void;
  redraw(): void;
  syncRefit(): void;
  zoom(factor: number): void;
  fit(): void;
  unpinAll(): void;
  dispose(): void;
}

const finiteNum = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const REDUCED_MOTION_TICKS = 300;
const INSET_MIN_WIDTH = 360;

const alphaCache = new Map<string, string>();
function withAlpha(color: string, alpha: number): string {
  const key = `${color}|${alpha}`;
  const cached = alphaCache.get(key);
  if (cached) return cached;
  let result = color;
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/.exec(color.trim());
  const hex = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(color.trim());
  if (rgb) {
    const base = rgb[4] === undefined ? 1 : Number(rgb[4]);
    result = `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${+(base * alpha).toFixed(3)})`;
  } else if (hex) {
    const digits = hex[1]!.length <= 4 ? [...hex[1]!].map((c) => c + c).join('') : hex[1]!;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(digits.slice(i, i + 2), 16));
    const base = digits.length === 8 ? parseInt(digits.slice(6, 8), 16) / 255 : 1;
    result = `rgba(${r}, ${g}, ${b}, ${+(base * alpha).toFixed(3)})`;
  } else if (typeof CSS === 'undefined' || CSS.supports('color', `color-mix(in srgb, ${color} 50%, transparent)`)) {
    result = `color-mix(in srgb, ${color} ${Math.round(alpha * 100)}%, transparent)`;
  }
  if (alphaCache.size > 500) alphaCache.clear();
  alphaCache.set(key, result);
  return result;
}

function teardown(engine: ForceGraphInstance | undefined, mount: HTMLElement) {
  try { if (typeof engine?.pauseAnimation === 'function') engine.pauseAnimation(); } catch { /* 忽略清理异常 */ }
  try { if (typeof engine?._destructor === 'function') engine._destructor(); } catch { /* 忽略清理异常 */ }
  mount.replaceChildren();
}

function createController(
  engine: ForceGraphInstance,
  host: HTMLElement,
  mount: HTMLElement,
  probes: HTMLElement,
  getProps: () => ForceGraphViewProps,
  onPinsChanged: (count: number) => void,
): Controller {
  let disposed = false;
  let snapshot: ForceGraphSnapshot = buildForceGraphData([], []);
  let signature: string | null = null;
  let appliedPositionsKey: string | undefined;
  let appliedRefitKey: string | undefined;
  let didInitialFit = false;
  let boundsDirty = true;
  let cachedBounds = { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  let lastTextCtx: CanvasRenderingContext2D | null = null;
  let lastTextFont = '';
  let lastTextFill = '';
  const preColors = { linkBase: 'rgba(136,136,136,0.28)', linkHover: 'rgba(136,136,136,0.9)', arrowBase: 'rgba(136,136,136,0.6)' };
  let sources = new Map<string, GraphViewNode>();
  const pinned = new Map<string, PinnedPosition>();
  let hover: string | null = null;
  let width = 0;
  let height = 0;
  let touched = false;
  let programmatic = false;
  let tweening = false;
  let tweenTimer: ReturnType<typeof setTimeout> | undefined;
  let pointerDown = false;
  let transform: ForceGraphTransform = { k: 1, x: 0, y: 0 };
  let fittedScale: number | null = null;
  let lastClick: { id: string; at: number } | null = null;
  let colors = { text: '#888', muted: '#888', accent: '#888', background: '#888', font: 'sans-serif' };
  const hasBackground = { current: false };

  const duration = () => (reducedMotion() ? 0 : 280);
  const call = <K extends keyof ForceGraphInstance>(name: K, ...args: unknown[]): unknown => {
    const method = engine[name] as unknown;
    return typeof method === 'function' ? (method as (...a: unknown[]) => unknown).apply(engine, args) : undefined;
  };

  const readColors = () => {
    const probe = (name: string) => {
      const element = probes.querySelector<HTMLElement>(`[data-probe="${name}"]`);
      return (element && getComputedStyle(element).color) || '#888';
    };
    colors = {
      text: probe('text'),
      muted: probe('muted'),
      accent: probe('accent'),
      background: probe('background'),
      font: getComputedStyle(host).fontFamily || 'sans-serif',
    };
    refreshPreColors();
  };

  const isExternalStatic = () => Boolean(getProps().positions && getProps().staticLayout !== false);

  const refreshPreColors = () => {
    const custom = getProps().linkColor;
    const base = typeof custom === 'string' && custom ? custom : colors.muted;
    preColors.linkBase = withAlpha(base, hover === null ? 0.28 : 0.07);
    preColors.linkHover = withAlpha(colors.accent, 0.9);
    preColors.arrowBase = withAlpha(base, 0.6);
  };

  const getBounds = () => {
    if (boundsDirty) {
      const k = transform.k > 0 ? transform.k : 1;
      const hw = width > 0 ? width / (2 * k) : 0;
      const hh = height > 0 ? height / (2 * k) : 0;
      cachedBounds = { minX: transform.x - hw, maxX: transform.x + hw, minY: transform.y - hh, maxY: transform.y + hh };
      boundsDirty = false;
    }
    return cachedBounds;
  };

  const scale = () => {
    const value = call('zoom');
    return typeof value === 'number' && value > 0 ? value : transform.k;
  };
  const center = () => {
    const value = call('centerAt') as { x: number; y: number } | null | undefined;
    return value && typeof value.x === 'number' ? value : { x: transform.x, y: transform.y };
  };
  const setView = (next: { k?: number; x?: number; y?: number }, ms: number) => {
    programmatic = true;
    transform = { k: next.k ?? transform.k, x: next.x ?? transform.x, y: next.y ?? transform.y };
    boundsDirty = true;
    clearTimeout(tweenTimer);
    tweening = ms > 0;
    if (ms > 0) tweenTimer = setTimeout(() => { tweening = false; }, ms + 50);
    try {
      if (next.k !== undefined) call('zoom', next.k, ms);
      if (next.x !== undefined || next.y !== undefined) call('centerAt', next.x, next.y, ms);
    } finally {
      programmatic = false;
    }
  };

  const fit = (ms: number) => {
    if (disposed || !snapshot.nodes.length || !width || !height) return;
    didInitialFit = true;
    const { compact, insetLeft = 0 } = getProps();
    const padding = compact ? 56 : 96;
    const inset = width - insetLeft > INSET_MIN_WIDTH ? insetLeft : 0;
    if (typeof engine.getGraphBbox !== 'function') {
      programmatic = true;
      try { call('zoomToFit', ms, padding / 2); } finally { programmatic = false; }
      return;
    }
    const bbox = engine.getGraphBbox();
    if (!bbox) return;
    const [minX, maxX] = bbox.x;
    const [minY, maxY] = bbox.y;
    if (![minX, maxX, minY, maxY].every(Number.isFinite)) return;
    const k = Math.max(0.05, Math.min(1.6, (width - inset) / (maxX - minX + padding), height / (maxY - minY + padding)));
    fittedScale = k;
    setView({ k, x: (minX + maxX) / 2 - inset / 2 / k, y: (minY + maxY) / 2 }, ms);
  };

  const lit = (id: string) => hover === null || id === hover || !!snapshot.neighbors.get(hover)?.has(id);

  const linkColorOf = (link: ForceGraphLinkObject) => {
    const custom = getProps().linkColor;
    if (typeof custom === 'function') {
      const source = linkSourceId(link);
      const target = linkTargetId(link);
      const on = hover !== null && (source === hover || target === hover);
      const base = custom({ source, target }) || colors.muted;
      return on ? withAlpha(colors.accent, 0.9) : withAlpha(base, hover === null ? 0.28 : 0.07);
    }
    if (hover === null) return preColors.linkBase;
    return linkSourceId(link) === hover || linkTargetId(link) === hover ? preColors.linkHover : preColors.linkBase;
  };
  const arrowLength = () => (getProps().directed ? 6 : 0);
  const arrowColorOf = (link: ForceGraphLinkObject) => {
    if (hover !== null || typeof getProps().linkColor === 'function') return linkColorOf(link);
    return preColors.arrowBase;
  };

  const nodeInViewport = (node: ForceGraphNodeObject, extraMargin: number, k: number): boolean => {
    if (width <= 0 || height <= 0) return true;
    const r = forceGraphRadius(node) + extraMargin / (k > 0 ? k : 1);
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const b = getBounds();
    return x >= b.minX - r && x <= b.maxX + r && y >= b.minY - r && y <= b.maxY + r;
  };

  const paintNode = (node: ForceGraphNodeObject, ctx: CanvasRenderingContext2D, k: number) => {
    const x = node.x ?? 0;
    const y = node.y ?? 0;
    const props = getProps();
    const radius = forceGraphRadius(node);
    const active = node.id === props.activeId;
    const degree = node.degree ?? 0;
    const on = lit(node.id);
    const circleVisible = nodeInViewport(node, 8, k);
    const custom = typeof props.nodeColor === 'function' ? (circleVisible ? props.nodeColor(sources.get(node.id) ?? { id: node.id, label: node.label, color: node.color, hollow: node.hollow }) : undefined) : props.nodeColor;
    const fill = custom || node.color || colors.muted;

    if (circleVisible) {
      ctx.globalAlpha = on ? 1 : 0.18;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = node.hollow ? colors.background : active ? colors.accent : fill;
      ctx.fill();
      if (node.hollow || active) {
        ctx.lineWidth = (active ? 2.5 : 1.2) / k;
        ctx.strokeStyle = active ? colors.accent : fill;
        ctx.stroke();
      }
      if (pinned.has(node.id)) {
        ctx.beginPath();
        ctx.arc(x, y, radius + 2.5 / k, 0, Math.PI * 2);
        ctx.setLineDash([2 / k, 2 / k]);
        ctx.lineWidth = 1.2 / k;
        ctx.strokeStyle = colors.text;
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    const mode = props.showLabels ?? 'auto';
    const show = mode === 'always'
      || (mode === 'auto' && on && (props.compact || active || (hover !== null ? on : k >= 0.75 || (degree >= 5 && k >= 0.35))));
    if (show) {
      const fontSize = 11 / Math.min(1.4, Math.max(k, 0.6));
      const label = node.label.length > 28 ? `${node.label.slice(0, 27)}…` : node.label;
      const labelHalfWidth = label.length * fontSize * 0.55;
      const labelY = y + radius + 3;
      const b = getBounds();
      const labelVisible = width <= 0 || height <= 0 || (
        x >= b.minX - labelHalfWidth && x <= b.maxX + labelHalfWidth
        && labelY >= b.minY - fontSize * 2 && labelY <= b.maxY + fontSize * 2
      );
      if (labelVisible) {
        const fontStr = `${fontSize}px ${colors.font}`;
        if (lastTextCtx !== ctx || lastTextFont !== fontStr) { ctx.font = fontStr; lastTextFont = fontStr; }
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        if (lastTextCtx !== ctx || lastTextFill !== colors.text) { ctx.fillStyle = colors.text; lastTextFill = colors.text; }
        lastTextCtx = ctx;
        ctx.globalAlpha = on ? 1 : 0.18;
        ctx.fillText(label, x, labelY);
      }
    }
    ctx.globalAlpha = 1;
  };

  // 重新设置一个样式属性即可让引擎重绘，不会重启布局。
  const redraw = () => {
    if (disposed) return;
    refreshPreColors();
    if (typeof engine.linkColor === 'function') engine.linkColor(linkColorOf);
    else if (typeof engine.nodeCanvasObject === 'function') engine.nodeCanvasObject(paintNode);
    else setView({ k: scale() }, 0);
  };

  const configureLayout = (incremental: boolean) => {
    if (isExternalStatic()) {
      call('warmupTicks', 0);
      call('cooldownTicks', 0);
      return;
    }
    const reduced = reducedMotion();
    const limit = getProps().cooldownTicks;
    const cooldown = typeof limit === 'number' && Number.isFinite(limit) && limit >= 0 ? limit : 120;
    if (reduced) {
      const base = incremental ? 60 : REDUCED_MOTION_TICKS;
      const largeCap = snapshot.nodes.length > 2000 ? Math.min(base, 80) : base;
      call('warmupTicks', Math.min(cooldown, largeCap));
      call('cooldownTicks', 0);
    } else {
      call('warmupTicks', 0);
      call('cooldownTicks', incremental ? Math.min(cooldown, 60) : cooldown);
    }
  };

  const setPins = () => onPinsChanged(pinned.size);
  const release = (id: string) => {
    pinned.delete(id);
    const node = snapshot.byId.get(id);
    if (node) {
      node.fx = undefined;
      node.fy = undefined;
    }
  };
  const reheat = () => {
    if (isExternalStatic()) {
      call('warmupTicks', 0);
      call('cooldownTicks', 0);
      call('graphData', { nodes: snapshot.nodes, links: snapshot.links });
      redraw();
      return;
    }
    configureLayout(true);
    if (reducedMotion()) {
      call('graphData', { nodes: snapshot.nodes, links: snapshot.links });
    } else {
      call('d3ReheatSimulation');
    }
  };

  const resize = () => {
    if (disposed) return;
    const rect = host.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (!w || !h || (w === width && h === height)) return;
    width = w;
    height = h;
    programmatic = true;
    try {
      call('width', w);
      call('height', h);
    } finally {
      programmatic = false;
    }
    boundsDirty = true;
    if (!touched) fit(0);
    redraw();
  };

  const zoomBy = (factor: number) => {
    touched = true;
    fittedScale = null;
    setView({ k: Math.max(0.05, Math.min(4, scale() * factor)) }, duration());
  };
  const refit = () => {
    touched = false;
    fit(duration());
  };

  const nodeAt = (event: MouseEvent): string | null => {
    const rect = mount.getBoundingClientRect();
    const sx = event.clientX - rect.left - width / 2;
    const sy = event.clientY - rect.top - height / 2;
    const k = scale();
    const c = center();
    const wx = c.x + sx / k;
    const wy = c.y + sy / k;
    for (let i = snapshot.nodes.length - 1; i >= 0; i--) {
      const node = snapshot.nodes[i]!;
      if (node.x === undefined || node.y === undefined) continue;
      if (Math.hypot(node.x - wx, node.y - wy) <= forceGraphRadius(node) + 4 / k) return node.id;
    }
    if (lastClick && Date.now() - lastClick.at < 600) return lastClick.id;
    return null;
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const pan: Record<string, [number, number]> = { ArrowLeft: [-40, 0], ArrowRight: [40, 0], ArrowUp: [0, -40], ArrowDown: [0, 40] };
    const move = pan[event.key];
    if (move) {
      const c = center();
      const k = scale();
      touched = true;
      setView({ x: c.x + move[0] / k, y: c.y + move[1] / k }, 0);
    } else if (event.key === '+' || event.key === '=') zoomBy(1.25);
    else if (event.key === '-') zoomBy(0.8);
    else if (event.key === '0') refit();
    else return;
    event.preventDefault();
  };
  const onWheel = () => {
    touched = true;
    fittedScale = null;
  };
  const onPointerDown = () => { pointerDown = true; };
  const onPointerUp = () => { pointerDown = false; };
  const onLeave = () => {
    if (hover === null) return;
    hover = null;
    redraw();
    getProps().onNodeHover?.(null);
  };
  const onDoubleClick = (event: MouseEvent) => {
    if (!pinned.size) return;
    const id = nodeAt(event);
    if (id === null || !pinned.has(id)) return;
    release(id);
    setPins();
    reheat();
    redraw();
  };

  const configure = () => {
    call('backgroundColor', 'rgba(0,0,0,0)');
    // 间距接近 GraphView 的力导布局。
    const link = call('d3Force', 'link') as { distance?: (value: number) => unknown } | undefined;
    if (typeof link?.distance === 'function') link.distance(60);
    const charge = call('d3Force', 'charge') as { strength?: (value: number) => unknown } | undefined;
    if (typeof charge?.strength === 'function') charge.strength(-120);
    call('d3AlphaMin', 0.005);
    call('nodeId', 'id');
    call('nodeRelSize', 1);
    call('nodeVal', (node: ForceGraphNodeObject) => forceGraphRadius(node) ** 2);
    // 标签已画在画布上，关闭引擎自带的悬浮提示。
    call('nodeLabel', () => '');
    // 字符串参数会被引擎当作属性名，这里必须传函数。
    call('nodeCanvasObjectMode', () => 'replace');
    // 关闭引擎自动着色，缺省颜色仍用次要文字色。
    call('nodeAutoColorBy', null);
    call('nodeCanvasObject', paintNode);
    call('nodePointerAreaPaint', (node: ForceGraphNodeObject, color: string, ctx: CanvasRenderingContext2D, k: number) => {
      if (!nodeInViewport(node, 8, k || 1)) return;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(node.x ?? 0, node.y ?? 0, forceGraphRadius(node) + 4 / (k || 1), 0, Math.PI * 2);
      ctx.fill();
    });
    call('linkWidth', 1);
    call('linkColor', linkColorOf);
    // 连线不参与命中，点击连线处按空白处理。
    call('linkPointerAreaPaint', () => {});
    call('linkDirectionalArrowLength', arrowLength);
    call('linkDirectionalArrowRelPos', 1);
    call('linkDirectionalArrowColor', arrowColorOf);
    call('onNodeClick', (node: ForceGraphNodeObject) => {
      if (disposed) return;
      lastClick = { id: node.id, at: Date.now() };
      getProps().onSelect(node.id);
    });
    call('onNodeHover', (node: ForceGraphNodeObject | null) => {
      if (disposed) return;
      const next = node?.id ?? null;
      if (next === hover) return;
      hover = next;
      redraw();
      getProps().onNodeHover?.(next);
    });
    call('onNodeDrag', () => {
      touched = true;
    });
    call('onNodeDragEnd', (node: ForceGraphNodeObject) => {
      if (disposed) return;
      touched = true;
      if (getProps().pinOnDrag && node.x !== undefined && node.y !== undefined) {
        node.fx = node.x;
        node.fy = node.y;
        pinned.set(node.id, { x: node.x, y: node.y });
        setPins();
      } else {
        node.fx = undefined;
        node.fy = undefined;
      }
      redraw();
    });
    call('onZoom', (next: ForceGraphTransform) => {
      if (disposed) return;
      const previous = transform;
      transform = { k: next.k, x: next.x, y: next.y };
      if (programmatic) return;
      if (pointerDown) {
        touched = true;
        fittedScale = null;
        return;
      }
      // force-graph 在数据就绪后会按节点数重设缩放；未手动调整时改回适应窗口。
      if (!tweening && !touched && fittedScale !== null && next.k !== fittedScale && previous.k !== next.k) {
        queueMicrotask(() => { if (!touched) fit(0); });
      }
    });
    call('onEngineTick', () => {
      boundsDirty = true;
    });
    call('onEngineStop', () => {
      boundsDirty = true;
      if (!disposed && !touched && !didInitialFit) fit(0);
    });
  };

  const syncBackground = () => {
    const wants = typeof getProps().onBackgroundClick === 'function';
    if (wants === hasBackground.current) return;
    hasBackground.current = wants;
    call('onBackgroundClick', wants ? () => { if (!disposed) getProps().onBackgroundClick?.(); } : undefined);
  };

  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
  const dispose = () => {
    if (disposed) return;
    disposed = true;
    observer?.disconnect();
    clearTimeout(tweenTimer);
    host.removeEventListener('keydown', onKeyDown);
    host.removeEventListener('wheel', onWheel, true);
    host.removeEventListener('pointerdown', onPointerDown, true);
    window.removeEventListener('pointerup', onPointerUp, true);
    window.removeEventListener('pointercancel', onPointerUp, true);
    host.removeEventListener('pointerleave', onLeave);
    host.removeEventListener('dblclick', onDoubleClick);
    teardown(engine, mount);
  };
  host.addEventListener('keydown', onKeyDown);
  host.addEventListener('wheel', onWheel, { capture: true, passive: true });
  host.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
  window.addEventListener('pointerup', onPointerUp, { capture: true, passive: true });
  window.addEventListener('pointercancel', onPointerUp, { capture: true, passive: true });
  host.addEventListener('pointerleave', onLeave);
  host.addEventListener('dblclick', onDoubleClick);
  observer?.observe(host);
  try {
    configure();
    readColors();
    syncBackground();
    resize();
  } catch (error) {
    dispose();
    throw error;
  }

  return {
    update(nodes, edges) {
      if (disposed) return;
      sources = new Map(nodes.map((node) => [node.id, node]));
      const next = forceGraphSignature(nodes, edges);
      const props = getProps();
      const external = isExternalStatic();
      const nextPosKey = external ? (props.positionsKey ?? '__positions__') : undefined;
      const positionsVersionChanged = nextPosKey !== appliedPositionsKey;
      if (next === signature && !positionsVersionChanged) {
        refreshForceGraphAppearance(snapshot, nodes);
        redraw();
        return;
      }
      signature = next;
      const current = engine.graphData()?.nodes ?? [];
      const previous = current.length ? current : snapshot.nodes;
      for (const [id, pin] of pinned) {
        const live = previous.find((node) => node.id === id);
        if (live && live.fx !== undefined && live.fy !== undefined) {
          pin.x = live.fx;
          pin.y = live.fy;
        }
      }
      const ids = new Set(nodes.map((node) => node.id));
      let dropped = false;
      for (const id of [...pinned.keys()]) {
        if (!ids.has(id)) {
          pinned.delete(id);
          dropped = true;
        }
      }
      if (dropped) setPins();
      if (hover !== null) {
        hover = null;
        queueMicrotask(() => { if (!disposed) getProps().onNodeHover?.(null); });
      }
      const known = new Set(previous.map((node) => node.id));
      const kept = nodes.filter((node) => known.has(node.id)).length;
      const incremental = previous.length > 0 && kept > nodes.length * 0.8;
      snapshot = buildForceGraphData(nodes, edges, previous, pinned, external && positionsVersionChanged ? props.positions : undefined);
      if (external) {
        // Apply externalPositions again only for nodes that still have no finite coordinates (e.g. newly visible nodes)
        if (props.positions) {
          for (const n of snapshot.nodes) {
            if (!finiteNum(n.x) || !finiteNum(n.y)) {
              const p = props.positions.get(n.id);
              if (p && finiteNum(p.x) && finiteNum(p.y)) { n.x = p.x; n.y = p.y; }
            }
          }
        }
        const total = Math.max(snapshot.nodes.length, 1);
        const rMax = 60 * Math.sqrt(total / Math.PI);
        for (let i = 0; i < snapshot.nodes.length; i++) {
          const n = snapshot.nodes[i]!;
          if (!finiteNum(n.x) || !finiteNum(n.y)) {
            const r = rMax * Math.sqrt((i + 0.5) / total);
            const angle = i * 2.399963229728653;
            n.x = r * Math.cos(angle);
            n.y = r * Math.sin(angle);
            n.vx = 0;
            n.vy = 0;
          }
        }
      }
      configureLayout(incremental);
      engine.graphData({ nodes: snapshot.nodes, links: snapshot.links });
      appliedPositionsKey = nextPosKey;
      if (!touched) fit(0);
      redraw();
    },
    sync() {
      if (disposed) return;
      syncBackground();
      if (!getProps().pinOnDrag && pinned.size) {
        for (const id of [...pinned.keys()]) release(id);
        setPins();
        reheat();
      }
      readColors();
      redraw();
    },
    relayout() {
      if (disposed) return;
      const limit = getProps().cooldownTicks;
      if (isExternalStatic()) {
        configureLayout(false);
        if (!touched) fit(0);
        redraw();
        return;
      }
      if (reducedMotion()) configureLayout(false);
      else if (typeof limit === 'number' && Number.isFinite(limit) && limit >= 0) call('cooldownTicks', limit);
      else call('cooldownTicks', Infinity);
      if (!touched) fit(duration());
    },
    redraw() {
      if (disposed) return;
      readColors();
      redraw();
    },
    syncRefit() {
      if (disposed) return;
      const rk = getProps().refitKey;
      if (rk !== undefined && rk === appliedRefitKey) return;
      if (rk === undefined && appliedRefitKey === undefined) return;
      appliedRefitKey = rk;
      touched = false;
      fit(reducedMotion() ? 0 : duration());
    },
    zoom: zoomBy,
    fit: refit,
    unpinAll() {
      if (disposed || !pinned.size) return;
      for (const id of [...pinned.keys()]) release(id);
      setPins();
      reheat();
      redraw();
    },
    dispose,
  };
}

/** 由使用方传入 force-graph 引擎的知识图谱：接口与 GraphView 兼容。 */
export function ForceGraphView(props: ForceGraphViewProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const probesRef = useRef<HTMLSpanElement>(null);
  const controller = useRef<Controller | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const dark = useDarkTheme();
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(0);
  const [pins, setPins] = useState(0);

  useEffect(() => {
    const host = hostRef.current!;
    const mount = document.createElement('div');
    mount.className = 'dshx-force-graph-mount';
    host.appendChild(mount);
    setError(null);
    setPins(0);

    let engine: ForceGraphInstance | undefined;
    const factory = props.createForceGraph;
    try {
      if (typeof factory !== 'function') throw new Error('未提供 createForceGraph');
      engine = factory(mount);
      if (!engine || typeof engine.graphData !== 'function') throw new Error('createForceGraph 没有返回有效的 force-graph 实例');
      const next = createController(engine, host, mount, probesRef.current!, () => propsRef.current, setPins);
      controller.current = next;
      setReady((value) => value + 1);
    } catch (cause) {
      if (mount.childNodes.length || !engine) teardown(engine, mount);
      controller.current = null;
      setError(cause instanceof Error ? cause.message : String(cause));
    }
    return () => {
      controller.current?.dispose();
      controller.current = null;
      mount.remove();
    };
  }, [props.createForceGraph]);

  useEffect(() => {
    const current = controller.current;
    if (!current) return;
    try {
      current.update(props.nodes, props.edges);
    } catch (cause) {
      current.dispose();
      controller.current = null;
      setError(cause instanceof Error ? cause.message : String(cause));
    }
  }, [props.nodes, props.edges, props.positions, props.positionsKey, props.staticLayout, ready]);

  useEffect(() => {
    controller.current?.syncRefit();
  }, [props.refitKey, ready]);

  useEffect(() => {
    controller.current?.sync();
  }, [ready, dark, props.activeId, props.compact, props.directed, props.pinOnDrag, props.showLabels, props.nodeColor, props.linkColor, props.onBackgroundClick]);

  useEffect(() => {
    controller.current?.relayout();
  }, [props.insetLeft, props.cooldownTicks]);

  const classes = ['dshx-force-graph', props.compact ? 'is-compact' : '', props.className ?? ''].filter(Boolean).join(' ');

  return (
    <div className={classes}>
      <div
        ref={hostRef}
        className="dshx-force-graph-canvas"
        role="img"
        tabIndex={0}
        aria-label={`${props.ariaLabel}（${props.nodes.length} 个节点，方向键平移，加减号缩放，0 适应窗口）`}
      />
      <span ref={probesRef} className="dshx-graph-probes" aria-hidden="true">
        <span data-probe="text" />
        <span data-probe="muted" />
        <span data-probe="accent" />
        <span data-probe="background" />
      </span>
      {error !== null ? (
        <div className="dshx-force-graph-message is-error" role="status">{`${props.errorText ?? '图谱引擎不可用'}：${error}`}</div>
      ) : !props.nodes.length ? (
        <div className="dshx-force-graph-message is-empty" role="status">{props.emptyText ?? '暂无图谱数据'}</div>
      ) : null}
      {!props.compact && error === null && (
        <div className="dshx-force-graph-zoom">
          <button type="button" aria-label="放大" title="放大" onClick={() => controller.current?.zoom(1.3)}>+</button>
          <button type="button" aria-label="缩小" title="缩小" onClick={() => controller.current?.zoom(1 / 1.3)}>−</button>
          <button type="button" aria-label="适应窗口" title="适应窗口" onClick={() => controller.current?.fit()}>⤢</button>
          {props.pinOnDrag && pins > 0 && (
            <button type="button" className="dshx-force-graph-unpin" aria-label="取消固定" title="取消固定" onClick={() => controller.current?.unpinAll()}>取消固定</button>
          )}
        </div>
      )}
    </div>
  );
}
