/**
 * force-graph 的最小结构化类型。
 * 这里不导入 force-graph；使用方插件自行安装该包，再通过 ForceGraphFactory 传入实例。
 */

export interface ForceGraphNodeObject {
  id: string;
  label: string;
  color?: string;
  hollow?: boolean;
  degree?: number;
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
  fx?: number;
  fy?: number;
}

export interface ForceGraphLinkObject {
  source: string | ForceGraphNodeObject;
  target: string | ForceGraphNodeObject;
  /** 引擎会把 source/target 换成节点对象，这里保留原始 id。 */
  sourceId?: string;
  targetId?: string;
}

export interface ForceGraphData {
  nodes: ForceGraphNodeObject[];
  links: ForceGraphLinkObject[];
}

export interface ForceGraphTransform {
  k: number;
  x: number;
  y: number;
}

export type ForceGraphAccessor<T, R> = R | ((item: T) => R);

export interface ForceGraphBbox {
  x: [number, number];
  y: [number, number];
}

/**
 * 适配层用到的 force-graph 接口。
 * 方法采用方法签名声明，以便真实的 ForceGraph 实例可以直接赋值；调用前检查方法是否存在。
 */
export interface ForceGraphInstance {
  graphData(): ForceGraphData;
  graphData(data: ForceGraphData): unknown;
  width?(px: number): unknown;
  height?(px: number): unknown;
  backgroundColor?(color: string): unknown;
  nodeId?(key: string): unknown;
  nodeRelSize?(size: number): unknown;
  nodeVal?(value: ForceGraphAccessor<ForceGraphNodeObject, number>): unknown;
  nodeLabel?(label: ForceGraphAccessor<ForceGraphNodeObject, string>): unknown;
  nodeCanvasObject?(fn: (node: ForceGraphNodeObject, ctx: CanvasRenderingContext2D, scale: number) => void): unknown;
  nodeCanvasObjectMode?(mode: ForceGraphAccessor<ForceGraphNodeObject, 'replace' | 'before' | 'after'>): unknown;
  nodeAutoColorBy?(value: null): unknown;
  nodePointerAreaPaint?(fn: (node: ForceGraphNodeObject, color: string, ctx: CanvasRenderingContext2D, scale: number) => void): unknown;
  linkColor?(color: ForceGraphAccessor<ForceGraphLinkObject, string>): unknown;
  linkWidth?(width: ForceGraphAccessor<ForceGraphLinkObject, number>): unknown;
  linkPointerAreaPaint?(fn: (link: ForceGraphLinkObject, color: string, ctx: CanvasRenderingContext2D, scale: number) => void): unknown;
  linkDirectionalArrowLength?(length: ForceGraphAccessor<ForceGraphLinkObject, number>): unknown;
  linkDirectionalArrowRelPos?(pos: number): unknown;
  linkDirectionalArrowColor?(color: ForceGraphAccessor<ForceGraphLinkObject, string>): unknown;
  onNodeClick?(fn: (node: ForceGraphNodeObject, event: MouseEvent) => void): unknown;
  onNodeHover?(fn: (node: ForceGraphNodeObject | null, previous: ForceGraphNodeObject | null) => void): unknown;
  onNodeDrag?(fn: (node: ForceGraphNodeObject) => void): unknown;
  onNodeDragEnd?(fn: (node: ForceGraphNodeObject) => void): unknown;
  onBackgroundClick?(fn: (event: MouseEvent) => void): unknown;
  onZoom?(fn: (transform: ForceGraphTransform) => void): unknown;
  onEngineTick?(fn: () => void): unknown;
  onEngineStop?(fn: () => void): unknown;
  zoom?(): number;
  zoom?(scale: number, durationMs?: number): unknown;
  centerAt?(): { x: number; y: number };
  centerAt?(x?: number, y?: number, durationMs?: number): unknown;
  zoomToFit?(durationMs?: number, padding?: number): unknown;
  getGraphBbox?(): ForceGraphBbox | null;
  warmupTicks?(ticks: number): unknown;
  cooldownTicks?(ticks: number): unknown;
  d3Force?(name: 'link' | 'charge' | 'center'): unknown;
  d3AlphaMin?(alphaMin: number): unknown;
  d3ReheatSimulation?(): unknown;
  pauseAnimation?(): unknown;
  resumeAnimation?(): unknown;
  _destructor?(): void;
}

/** 使用方传入：接收容器元素，返回 force-graph 实例。 */
export type ForceGraphFactory = (element: HTMLElement) => ForceGraphInstance;
