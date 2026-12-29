import { useEffect, useRef } from 'react';
import { useDarkTheme } from '../ui/use-dark-theme.ts';
import { createSimulation, type SimNode, type Simulation } from './layout.ts';

export interface GraphViewNode {
  id: string;
  label: string;
  /** 节点颜色；缺省用次要文字色。 */
  color?: string;
  /** 空心节点（如尚未创建的目标）。 */
  hollow?: boolean;
}

export interface GraphViewEdge {
  source: string;
  target: string;
}

export interface GraphViewProps {
  nodes: ReadonlyArray<GraphViewNode>;
  edges: ReadonlyArray<GraphViewEdge>;
  /** 当前焦点节点，用强调色描边。 */
  activeId?: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  /** 小尺寸图（局部图谱）：始终显示标签、不显示缩放按钮。 */
  compact?: boolean;
  /** 左侧被浮层占用的宽度，适应窗口时避开。 */
  insetLeft?: number;
}

interface Scene {
  nodes: ReadonlyArray<GraphViewNode>;
  sim: Simulation;
  links: Array<[number, number]>;
  neighbors: Array<Set<number>>;
}

interface Controller {
  update(nodes: ReadonlyArray<GraphViewNode>, edges: ReadonlyArray<GraphViewEdge>): void;
  redraw(): void;
  zoom(factor: number): void;
  fit(): void;
  dispose(): void;
}

const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const radiusOf = (node: SimNode) => 4 + Math.min(9, Math.sqrt(node.degree) * 2);

function createController(
  canvas: HTMLCanvasElement,
  probes: HTMLElement,
  getProps: () => GraphViewProps,
): Controller {
  let scene: Scene = { nodes: [], sim: createSimulation(0, []), links: [], neighbors: [] };
  let signature = '';
  let positions = new Map<string, { x: number; y: number }>();
  const view = { scale: 1, x: 0, y: 0 };
  let width = 0;
  let height = 0;
  let frame = 0;
  let touched = false;
  let hover = -1;
  let drag: { index: number; startX: number; startY: number; lastX: number; lastY: number; moved: boolean } | null = null;

  const color = (name: string) => {
    const probe = probes.querySelector<HTMLElement>(`[data-probe="${name}"]`);
    return (probe && getComputedStyle(probe).color) || '#888';
  };

  const fit = () => {
    const { nodes } = scene.sim;
    if (!nodes.length || !width || !height) return;
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x);
      maxY = Math.max(maxY, n.y);
    }
    const { compact, insetLeft = 0 } = getProps();
    const padding = compact ? 56 : 96;
    // 画布太窄时不再让位，否则图会缩得看不清。
    const inset = width - insetLeft > 360 ? insetLeft : 0;
    view.scale = Math.max(0.05, Math.min(1.6, (width - inset) / (maxX - minX + padding), height / (maxY - minY + padding)));
    view.x = inset / 2 - ((minX + maxX) / 2) * view.scale;
    view.y = -((minY + maxY) / 2) * view.scale;
  };

  const draw = () => {
    const context = canvas.getContext?.('2d');
    if (!context) return;
    const { activeId, compact } = getProps();
    const ratio = window.devicePixelRatio || 1;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    context.translate(width / 2 + view.x, height / 2 + view.y);
    context.scale(view.scale, view.scale);

    const text = color('text');
    const muted = color('muted');
    const accent = color('accent');
    const background = color('background');
    const focus = hover >= 0 ? hover : -1;
    const lit = (i: number) => focus < 0 || i === focus || scene.neighbors[focus]?.has(i);

    context.lineWidth = 1 / view.scale;
    for (const [a, b] of scene.links) {
      const on = focus >= 0 && (a === focus || b === focus);
      context.globalAlpha = focus < 0 ? 0.28 : on ? 0.9 : 0.07;
      context.strokeStyle = on ? accent : muted;
      context.beginPath();
      context.moveTo(scene.sim.nodes[a]!.x, scene.sim.nodes[a]!.y);
      context.lineTo(scene.sim.nodes[b]!.x, scene.sim.nodes[b]!.y);
      context.stroke();
    }

    context.textAlign = 'center';
    context.textBaseline = 'top';
    const fontSize = 11 / Math.min(1.4, Math.max(view.scale, 0.6));
    context.font = `${fontSize}px ${getComputedStyle(canvas).fontFamily || 'sans-serif'}`;
    scene.nodes.forEach((node, i) => {
      const point = scene.sim.nodes[i]!;
      const radius = radiusOf(point);
      const active = node.id === activeId;
      context.globalAlpha = lit(i) ? 1 : 0.18;
      context.beginPath();
      context.arc(point.x, point.y, radius, 0, Math.PI * 2);
      context.fillStyle = node.hollow ? background : active ? accent : node.color ?? muted;
      context.fill();
      if (node.hollow || active) {
        context.lineWidth = (active ? 2.5 : 1.2) / view.scale;
        context.strokeStyle = active ? accent : node.color ?? muted;
        context.stroke();
      }
      const showLabel = compact || active || (focus >= 0 ? lit(i) : view.scale >= 0.75 || (point.degree >= 5 && view.scale >= 0.35));
      if (showLabel && lit(i)) {
        context.fillStyle = text;
        const label = node.label.length > 28 ? `${node.label.slice(0, 27)}…` : node.label;
        context.fillText(label, point.x, point.y + radius + 3);
      }
    });
    context.globalAlpha = 1;
  };

  const step = () => {
    frame = 0;
    const active = scene.sim.tick();
    if (!touched) fit();
    draw();
    if (active) schedule();
  };
  const schedule = () => {
    if (!frame) frame = requestAnimationFrame(step);
  };
  const settle = () => {
    for (let i = 0; i < 400 && scene.sim.tick(); i++);
    if (!touched) fit();
    draw();
  };
  const start = () => (reducedMotion() ? settle() : schedule());

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    width = rect.width;
    height = rect.height;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    if (!touched) fit();
    draw();
  };
  const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
  observer?.observe(canvas);
  resize();

  const toWorld = (event: { clientX: number; clientY: number }) => {
    const rect = canvas.getBoundingClientRect();
    const sx = event.clientX - rect.left - width / 2;
    const sy = event.clientY - rect.top - height / 2;
    return { sx, sy, x: (sx - view.x) / view.scale, y: (sy - view.y) / view.scale };
  };
  const hit = (event: { clientX: number; clientY: number }) => {
    const p = toWorld(event);
    for (let i = scene.sim.nodes.length - 1; i >= 0; i--) {
      const node = scene.sim.nodes[i]!;
      if (Math.hypot(node.x - p.x, node.y - p.y) <= radiusOf(node) + 4 / view.scale) return i;
    }
    return -1;
  };
  const zoomAt = (factor: number, sx: number, sy: number) => {
    const next = Math.max(0.05, Math.min(4, view.scale * factor));
    view.x = sx - ((sx - view.x) * next) / view.scale;
    view.y = sy - ((sy - view.y) * next) / view.scale;
    view.scale = next;
    touched = true;
    draw();
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    canvas.setPointerCapture?.(event.pointerId);
    const index = hit(event);
    drag = { index, startX: event.clientX, startY: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false };
  };
  const onPointerMove = (event: PointerEvent) => {
    if (!drag) {
      const next = hit(event);
      if (next !== hover) {
        hover = next;
        canvas.style.cursor = next >= 0 ? 'pointer' : 'grab';
        draw();
      }
      return;
    }
    if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > 4) drag.moved = true;
    if (!drag.moved) return;
    touched = true;
    if (drag.index >= 0) {
      const node = scene.sim.nodes[drag.index]!;
      const p = toWorld(event);
      node.pinned = true;
      node.x = p.x;
      node.y = p.y;
      if (reducedMotion()) draw();
      else {
        scene.sim.reheat(0.3);
        schedule();
      }
    } else {
      view.x += event.clientX - drag.lastX;
      view.y += event.clientY - drag.lastY;
      draw();
    }
    drag.lastX = event.clientX;
    drag.lastY = event.clientY;
  };
  const onPointerUp = (event: PointerEvent) => {
    const current = drag;
    drag = null;
    if (!current || current.index < 0) return;
    const node = scene.sim.nodes[current.index];
    if (node) node.pinned = false;
    if (!current.moved && event.type === 'pointerup') {
      const id = scene.nodes[current.index]?.id;
      if (id !== undefined) getProps().onSelect(id);
    }
  };
  const onLeave = () => {
    if (drag || hover < 0) return;
    hover = -1;
    draw();
  };
  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const p = toWorld(event);
    zoomAt(Math.exp(-event.deltaY * 0.0015), p.sx, p.sy);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const pan: Record<string, [number, number]> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
    if (pan[event.key]) {
      view.x += pan[event.key]![0];
      view.y += pan[event.key]![1];
      touched = true;
      draw();
    } else if (event.key === '+' || event.key === '=') zoomAt(1.25, 0, 0);
    else if (event.key === '-') zoomAt(0.8, 0, 0);
    else if (event.key === '0') {
      touched = false;
      fit();
      draw();
    } else return;
    event.preventDefault();
  };

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointermove', onPointerMove);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('wheel', onWheel, { passive: false });
  canvas.addEventListener('keydown', onKeyDown);

  return {
    update(nodes, edges) {
      // 只有节点集合或边变化时才重排；改标题、颜色只重绘。
      const next = `${nodes.map((n) => n.id).join('\u0000')}\u0001${edges.map((e) => `${e.source}\u0002${e.target}`).join('\u0000')}`;
      if (next === signature) {
        scene = { ...scene, nodes };
        draw();
        return;
      }
      signature = next;
      scene.nodes.forEach((node, i) => {
        const point = scene.sim.nodes[i];
        if (point) positions.set(node.id, { x: point.x, y: point.y });
      });
      const index = new Map(nodes.map((n, i) => [n.id, i]));
      const links: Array<[number, number]> = [];
      const neighbors = nodes.map(() => new Set<number>());
      for (const edge of edges) {
        const a = index.get(edge.source);
        const b = index.get(edge.target);
        if (a === undefined || b === undefined || a === b) continue;
        links.push([a, b]);
        neighbors[a]!.add(b);
        neighbors[b]!.add(a);
      }
      scene = { nodes, links, neighbors, sim: createSimulation(nodes.length, links, (i) => positions.get(nodes[i]!.id)) };
      hover = -1;
      drag = null;
      start();
    },
    redraw: draw,
    zoom: (factor) => zoomAt(factor, 0, 0),
    fit() {
      touched = false;
      fit();
      draw();
    },
    dispose() {
      cancelAnimationFrame(frame);
      frame = 0;
      observer?.disconnect();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('wheel', onWheel);
      canvas.removeEventListener('keydown', onKeyDown);
      positions = new Map();
    },
  };
}

/** 画布关系图：缩放、平移、拖动节点、悬停高亮邻居、点击选择。 */
export function GraphView(props: GraphViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const probesRef = useRef<HTMLSpanElement>(null);
  const controller = useRef<Controller | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;
  const dark = useDarkTheme();

  useEffect(() => {
    const next = createController(canvasRef.current!, probesRef.current!, () => propsRef.current);
    controller.current = next;
    return () => {
      next.dispose();
      controller.current = null;
    };
  }, []);
  useEffect(() => { controller.current?.update(props.nodes, props.edges); }, [props.nodes, props.edges]);
  useEffect(() => { controller.current?.redraw(); }, [props.activeId, dark]);

  return (
    <div className={`dshx-graph ${props.compact ? 'is-compact' : ''}`}>
      <canvas ref={canvasRef} className="dshx-graph-canvas" role="img" tabIndex={0} aria-label={`${props.ariaLabel}（${props.nodes.length} 个节点，方向键平移，加减号缩放，0 适应窗口）`} />
      <span ref={probesRef} className="dshx-graph-probes" aria-hidden="true">
        <span data-probe="text" />
        <span data-probe="muted" />
        <span data-probe="accent" />
        <span data-probe="background" />
      </span>
      {!props.compact && (
        <div className="dshx-graph-zoom">
          <button type="button" aria-label="放大" title="放大" onClick={() => controller.current?.zoom(1.3)}>+</button>
          <button type="button" aria-label="缩小" title="缩小" onClick={() => controller.current?.zoom(1 / 1.3)}>−</button>
          <button type="button" aria-label="适应窗口" title="适应窗口" onClick={() => controller.current?.fit()}>⤢</button>
        </div>
      )}
    </div>
  );
}
