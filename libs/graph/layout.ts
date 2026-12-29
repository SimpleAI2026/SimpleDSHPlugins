/* 力导向布局：斥力用 Barnes-Hut 四叉树近似，边为弹簧，外加向心力。纯函数，无 DOM 依赖。 */

export interface SimNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
  /** 拖动中的节点不受力。 */
  pinned: boolean;
}

export interface Simulation {
  nodes: SimNode[];
  alpha: number;
  /** 推进一步；返回是否仍需继续。 */
  tick(): boolean;
  reheat(alpha?: number): void;
}

export interface SimulationOptions {
  repulsion?: number;
  linkDistance?: number;
  gravity?: number;
}

const ALPHA_MIN = 0.005;
const ALPHA_DECAY = 0.0228;
const VELOCITY_KEEP = 0.6;
const THETA_SQUARED = 0.81;
const MAX_DEPTH = 24;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

interface Quad {
  x: number;
  y: number;
  size: number;
  mass: number;
  cx: number;
  cy: number;
  point: number;
  children: Array<Quad | undefined> | null;
}

const quad = (x: number, y: number, size: number): Quad => ({ x, y, size, mass: 0, cx: 0, cy: 0, point: -1, children: null });

function insert(cell: Quad, index: number, nodes: SimNode[], depth: number): void {
  const node = nodes[index]!;
  const previousMass = cell.mass;
  const previousX = cell.cx;
  const previousY = cell.cy;
  cell.mass += 1;
  cell.cx = (previousX * previousMass + node.x) / cell.mass;
  cell.cy = (previousY * previousMass + node.y) / cell.mass;
  if (previousMass === 0) {
    cell.point = index;
    return;
  }
  // 坐标几乎重合时不再细分，避免无限递归。
  if (depth >= MAX_DEPTH) return;
  const place = (i: number) => {
    const p = nodes[i]!;
    const half = cell.size / 2;
    const right = p.x >= cell.x + half ? 1 : 0;
    const bottom = p.y >= cell.y + half ? 1 : 0;
    const slot = right + bottom * 2;
    cell.children![slot] ??= quad(cell.x + right * half, cell.y + bottom * half, half);
    insert(cell.children![slot]!, i, nodes, depth + 1);
  };
  if (!cell.children) {
    cell.children = [undefined, undefined, undefined, undefined];
    place(cell.point);
    cell.point = -1;
  }
  place(index);
}

function repel(cell: Quad, index: number, node: SimNode, strength: number): void {
  let dx = cell.cx - node.x;
  let dy = cell.cy - node.y;
  let d2 = dx * dx + dy * dy;
  if (cell.children && cell.size * cell.size >= THETA_SQUARED * d2) {
    for (const child of cell.children) if (child) repel(child, index, node, strength);
    return;
  }
  if (!cell.children && cell.point === index && cell.mass === 1) return;
  if (d2 === 0) {
    // 完全重合：按序号给一个确定的方向推开。
    dx = Math.cos(index * GOLDEN_ANGLE);
    dy = Math.sin(index * GOLDEN_ANGLE);
    d2 = 1;
  }
  const force = (strength * cell.mass) / Math.max(d2, 25);
  node.vx -= dx * force;
  node.vy -= dy * force;
}

export function createSimulation(
  count: number,
  links: ReadonlyArray<readonly [number, number]>,
  initial: (index: number) => { x: number; y: number } | undefined = () => undefined,
  { repulsion = 900, linkDistance = 60, gravity = 0.06 }: SimulationOptions = {},
): Simulation {
  let known = 0;
  const nodes: SimNode[] = Array.from({ length: count }, (_, i) => {
    const previous = initial(i);
    if (previous) known += 1;
    const radius = 14 * Math.sqrt(i + 0.5);
    return {
      x: previous?.x ?? radius * Math.cos(i * GOLDEN_ANGLE),
      y: previous?.y ?? radius * Math.sin(i * GOLDEN_ANGLE),
      vx: 0,
      vy: 0,
      degree: 0,
      pinned: false,
    };
  });
  const edges = links.filter(([a, b]) => a !== b && nodes[a] && nodes[b]);
  for (const [a, b] of edges) {
    nodes[a]!.degree += 1;
    nodes[b]!.degree += 1;
  }

  const simulation: Simulation = {
    nodes,
    // 大部分节点已有位置时只做轻微调整，避免整图重新洗牌。
    alpha: count > 0 && known / count > 0.8 ? 0.15 : 1,
    reheat(alpha = 0.3) {
      simulation.alpha = Math.max(simulation.alpha, alpha);
    },
    tick() {
      const { alpha } = simulation;
      if (alpha < ALPHA_MIN || nodes.length === 0) return false;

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
      const root = quad(minX, minY, Math.max(maxX - minX, maxY - minY, 1) + 1);
      for (let i = 0; i < nodes.length; i++) insert(root, i, nodes, 0);
      for (let i = 0; i < nodes.length; i++) repel(root, i, nodes[i]!, repulsion * alpha);

      for (const [a, b] of edges) {
        const source = nodes[a]!;
        const target = nodes[b]!;
        const dx = target.x + target.vx - source.x - source.vx || 0.1;
        const dy = target.y + target.vy - source.y - source.vy || 0.1;
        const length = Math.hypot(dx, dy);
        const force = ((length - linkDistance) / length) * alpha / Math.min(source.degree, target.degree);
        const bias = source.degree / (source.degree + target.degree);
        target.vx -= dx * force * bias;
        target.vy -= dy * force * bias;
        source.vx += dx * force * (1 - bias);
        source.vy += dy * force * (1 - bias);
      }

      for (const n of nodes) {
        if (n.pinned) {
          n.vx = 0;
          n.vy = 0;
          continue;
        }
        n.vx = (n.vx - n.x * gravity * alpha) * VELOCITY_KEEP;
        n.vy = (n.vy - n.y * gravity * alpha) * VELOCITY_KEEP;
        n.x += n.vx;
        n.y += n.vy;
      }
      simulation.alpha = alpha * (1 - ALPHA_DECAY);
      return simulation.alpha >= ALPHA_MIN;
    },
  };
  return simulation;
}
