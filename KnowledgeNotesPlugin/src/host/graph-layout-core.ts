import { forceCenter, forceLink, forceManyBody, forceSimulation } from 'd3-force';

export const LAYOUT_VERSION = 3;

export interface LayoutParams {
  theta: number;
  distanceMax: number;
  alphaDecay: number;
  maxTicks: number;
  alphaMin: number;
}

export interface ForceLayoutInput {
  count: number;
  /** 扁平整数对 [s0, t0, s1, t1, ...] 或二元组数组。 */
  edges: number[] | Array<[number, number]> | ArrayLike<number>;
  groups?: string[];
  params?: Partial<LayoutParams>;
  initialPositions?: ArrayLike<number>;
}

export function layoutParamsForCount(count: number, override?: Partial<LayoutParams>): LayoutParams {
  const base: LayoutParams =
    count < 800
      ? { theta: 0.9, distanceMax: 100000, alphaDecay: 0.035, maxTicks: 160, alphaMin: 0.005 }
      : count < 4000
        ? { theta: 1.2, distanceMax: 700, alphaDecay: 0.045, maxTicks: 120, alphaMin: 0.005 }
        : { theta: 1.2, distanceMax: 700, alphaDecay: 0.06, maxTicks: 80, alphaMin: 0.005 };
  if (!override) return base;
  return {
    theta: override.theta ?? base.theta,
    distanceMax: override.distanceMax ?? base.distanceMax,
    alphaDecay: override.alphaDecay ?? base.alphaDecay,
    maxTicks: override.maxTicks ?? base.maxTicks,
    alphaMin: override.alphaMin ?? base.alphaMin,
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const GOLDEN_ANGLE = 2.399963229728653;

export function computeSeedPositions(count: number, groups?: string[], initial?: ArrayLike<number>, rScale = 60): Float64Array {
  const out = new Float64Array(Math.max(0, count) * 2);
  const rMax = rScale * Math.sqrt(Math.max(count, 1) / Math.PI);
  const groupAngles = new Map<string, number>();
  if (groups) {
    const distinct = [...new Set(groups.filter(Boolean))].sort();
    distinct.forEach((g, idx) => groupAngles.set(g, (idx / Math.max(1, distinct.length)) * Math.PI * 2));
  }

  for (let i = 0; i < count; i++) {
    let x: number | undefined;
    let y: number | undefined;
    if (initial && initial.length >= 2 * count) {
      const ix = Number(initial[2 * i]);
      const iy = Number(initial[2 * i + 1]);
      if (Number.isFinite(ix) && Number.isFinite(iy)) { x = ix; y = iy; }
    }
    if (x === undefined || y === undefined) {
      const r = rMax * Math.sqrt((i + 0.5) / Math.max(1, count));
      const angle = i * GOLDEN_ANGLE;
      x = r * Math.cos(angle);
      y = r * Math.sin(angle);
      if (groups) {
        const g = groups[i] ?? '';
        const ga = groupAngles.get(g);
        if (ga !== undefined) {
          const offset = rMax * 0.18;
          x += Math.cos(ga) * offset;
          y += Math.sin(ga) * offset;
        }
      } else {
        const jitter = (hashString(String(i)) % 1000) / 1000 * Math.PI * 2;
        x += Math.cos(jitter) * 1.5;
        y += Math.sin(jitter) * 1.5;
      }
    }
    out[2 * i] = x;
    out[2 * i + 1] = y;
  }
  return out;
}

interface SimNode {
  i: number;
  x: number;
  y: number;
}

function normalizeEdges(edges: ForceLayoutInput['edges'], count: number): Array<{ source: number; target: number }> {
  const pairs: Array<{ source: number; target: number }> = [];
  const pushPair = (s: number, t: number) => {
    if (!Number.isInteger(s) || !Number.isInteger(t) || s < 0 || t < 0 || s >= count || t >= count || s === t) return;
    pairs.push({ source: s, target: t });
  };
  if (Array.isArray(edges) && (edges.length === 0 || Array.isArray(edges[0]))) {
    for (const pair of edges as Array<[number, number]>) pushPair(Number(pair[0]), Number(pair[1]));
  } else {
    const flat = edges as ArrayLike<number>;
    for (let i = 0; i + 1 < flat.length; i += 2) pushPair(Number(flat[i]), Number(flat[i + 1]));
  }
  return pairs;
}

function buildSim(input: ForceLayoutInput, params: LayoutParams) {
  const seed = computeSeedPositions(input.count, input.groups, input.initialPositions);
  const nodes: SimNode[] = new Array(input.count);
  for (let i = 0; i < input.count; i++) nodes[i] = { i, x: seed[2 * i]!, y: seed[2 * i + 1]! };
  const links = normalizeEdges(input.edges, input.count);

  const sim = forceSimulation(nodes)
    .force('link', forceLink<SimNode, { source: number; target: number }>(links).id((d) => d.i).distance(60))
    .force('charge', forceManyBody().strength(-120).theta(params.theta).distanceMax(params.distanceMax))
    .force('center', forceCenter(0, 0))
    .alphaDecay(params.alphaDecay)
    .alphaMin(params.alphaMin)
    .stop();
  return { sim, nodes };
}

function extractPositions(nodes: SimNode[]): Float64Array {
  const out = new Float64Array(nodes.length * 2);
  for (let i = 0; i < nodes.length; i++) {
    const x = nodes[i]!.x;
    const y = nodes[i]!.y;
    out[2 * i] = Number.isFinite(x) ? Math.round(x * 100) / 100 : 0;
    out[2 * i + 1] = Number.isFinite(y) ? Math.round(y * 100) / 100 : 0;
  }
  return out;
}

export function computeForceLayout(input: ForceLayoutInput): { positions: Float64Array; ticks: number } {
  const params = layoutParamsForCount(input.count, input.params);
  const { sim, nodes } = buildSim(input, params);
  let ticks = 0;
  while (ticks < params.maxTicks && sim.alpha() >= params.alphaMin) {
    sim.tick();
    ticks++;
  }
  return { positions: extractPositions(nodes), ticks };
}

export interface ChunkedLayoutStepper {
  step: (sliceBudgetMs?: number) => { done: boolean; ticks: number; sliceMs: number };
  result: () => Float64Array;
}

/** 主线程分片回退：每个 slice 最多运行 sliceBudgetMs（外加单次 tick 时间）就交还调用方让出事件循环。 */
export function createChunkedLayout(input: ForceLayoutInput): ChunkedLayoutStepper {
  const params = layoutParamsForCount(input.count, input.params);
  const { sim, nodes } = buildSim(input, params);
  let ticks = 0;
  let done = false;

  return {
    step(sliceBudgetMs = 12) {
      const start = performance.now();
      let sliceTicks = 0;
      while (ticks < params.maxTicks && sim.alpha() >= params.alphaMin) {
        sim.tick();
        ticks++;
        sliceTicks++;
        if (performance.now() - start >= sliceBudgetMs) break;
      }
      if (ticks >= params.maxTicks || sim.alpha() < params.alphaMin) done = true;
      return { done, ticks: sliceTicks, sliceMs: performance.now() - start };
    },
    result() {
      return extractPositions(nodes);
    },
  };
}
