# Design

## Context

见 proposal.md 和 [research.md](./research.md)。`libs/` 是由各插件 esbuild 内联的公共源码，只能依赖 react、react-dom。`libs/graph/` 现有 `GraphView` 被 `KnowledgeNotesPlugin` 按文件路径导入，是零依赖的默认图谱组件。`libs/diagram/` 已经采用「公共库只定义结构化接口，使用方注入引擎」的方式，本变更沿用这一方式。

已证实的 DSH 能力：现有插件使用 `dsh.bundle` 和现有面板入口。本变更不新增 DSH API，也不接入任何插件面板。

## Goals / Non-Goals

**Goals:**

- 在 `libs/graph/` 提供可选的 `ForceGraphView`，让使用方插件传入自己安装的 `force-graph`，即可获得成熟的 Canvas 2D 图谱交互，而不必重写布局和绘制。
- 属性与现有 `GraphView` 兼容，使用方可以在两者之间切换，数据不用转换。
- 保持 `libs/` 依赖规则，现有 `GraphView` 和 `graphCss` 的行为与输出不变。

**Non-Goals:**

- 不接入或修改任何插件。
- 不替换现有 `GraphView`，不在 `libs/` 安装 `force-graph`。

## Decisions

### D1. 文件划分

| 路径 | 职责 |
| --- | --- |
| `libs/graph/force-graph-types.ts` | `force-graph` 的最小结构化类型：`ForceGraphFactory`、`ForceGraphInstance`、`ForceGraphNodeObject`、`ForceGraphLinkObject` |
| `libs/graph/force-graph-data.ts` | 纯函数：克隆节点和边、过滤无效边、计算邻居、按 id 保留位置与固定状态、生成数据签名 |
| `libs/graph/ForceGraphView.tsx` | React 组件：创建和销毁引擎实例、同步数据与属性、主题取色、自定义绘制、工具栏、键盘、错误兜底 |
| `libs/graph/force-graph.css` | 适配层样式，规则全部位于 `:where([data-dshx="__SCOPE__"])` 内 |
| `libs/graph/styles.ts` | 现有 `graphCss(scope)` 不变；新增独立导出 `forceGraphCss(scope)` |
| `libs/graph/index.ts` | 统一导出 `GraphView`、其类型、`layout.ts`、`graphCss`、`ForceGraphView`、其类型和 `forceGraphCss` |
| `libs/graph/README.md` | 使用手册与参考项目 |

样式不放进 `graph.css`，而是单独成文件并单独导出。`KnowledgeNotesPlugin` 已经引入 `graphCss`，如果改动 `graph.css`，它的产物会随之变化。单独导出后，未引入适配层的插件不会打包这些样式。

### D2. 引擎注入与结构化类型

`libs/graph/` 不导入 `force-graph`，只声明用到的那部分接口。方法都声明为可选，便于兼容不同版本，并在调用前检查是否存在。

```ts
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
}

type Accessor<T, R> = R | ((item: T) => R);

export interface ForceGraphInstance {
  graphData(): { nodes: ForceGraphNodeObject[]; links: ForceGraphLinkObject[] };
  graphData(data: { nodes: ForceGraphNodeObject[]; links: ForceGraphLinkObject[] }): ForceGraphInstance;
  width?(px: number): ForceGraphInstance;
  height?(px: number): ForceGraphInstance;
  backgroundColor?(color: string): ForceGraphInstance;
  nodeId?(key: string): ForceGraphInstance;
  nodeRelSize?(size: number): ForceGraphInstance;
  nodeVal?(value: Accessor<ForceGraphNodeObject, number>): ForceGraphInstance;
  nodeLabel?(label: Accessor<ForceGraphNodeObject, string>): ForceGraphInstance;
  nodeCanvasObject?(fn: (node: ForceGraphNodeObject, ctx: CanvasRenderingContext2D, scale: number) => void): ForceGraphInstance;
  nodeCanvasObjectMode?(mode: 'replace' | 'before' | 'after'): ForceGraphInstance;
  nodePointerAreaPaint?(fn: (node: ForceGraphNodeObject, color: string, ctx: CanvasRenderingContext2D, scale: number) => void): ForceGraphInstance;
  linkColor?(color: Accessor<ForceGraphLinkObject, string>): ForceGraphInstance;
  linkWidth?(width: Accessor<ForceGraphLinkObject, number>): ForceGraphInstance;
  linkDirectionalArrowLength?(length: Accessor<ForceGraphLinkObject, number>): ForceGraphInstance;
  linkDirectionalArrowRelPos?(pos: number): ForceGraphInstance;
  linkDirectionalArrowColor?(color: Accessor<ForceGraphLinkObject, string>): ForceGraphInstance;
  onNodeClick?(fn: (node: ForceGraphNodeObject, event: MouseEvent) => void): ForceGraphInstance;
  onNodeHover?(fn: (node: ForceGraphNodeObject | null, previous: ForceGraphNodeObject | null) => void): ForceGraphInstance;
  onNodeDragEnd?(fn: (node: ForceGraphNodeObject) => void): ForceGraphInstance;
  onBackgroundClick?(fn: (event: MouseEvent) => void): ForceGraphInstance;
  onZoom?(fn: (transform: { k: number; x: number; y: number }) => void): ForceGraphInstance;
  onEngineStop?(fn: () => void): ForceGraphInstance;
  zoom(): number;
  zoom(scale: number, durationMs?: number): ForceGraphInstance;
  centerAt(x?: number, y?: number, durationMs?: number): ForceGraphInstance;
  zoomToFit?(durationMs?: number, padding?: number): ForceGraphInstance;
  getGraphBbox?(): { x: [number, number]; y: [number, number] } | null;
  warmupTicks?(ticks: number): ForceGraphInstance;
  cooldownTicks?(ticks: number): ForceGraphInstance;
  d3ReheatSimulation?(): ForceGraphInstance;
  pauseAnimation?(): ForceGraphInstance;
  resumeAnimation?(): ForceGraphInstance;
  _destructor?(): void;
}

/** 使用方传入：接收容器元素，返回 force-graph 实例。 */
export type ForceGraphFactory = (element: HTMLElement) => ForceGraphInstance;
```

`force-graph` 1.52.1 的默认导出是构造函数，使用方这样传入：

```tsx
import ForceGraph from 'force-graph';
import { ForceGraphView, type ForceGraphFactory } from '../../libs/graph/index.ts';

const createForceGraph: ForceGraphFactory = (element) => new ForceGraph(element);

<ForceGraphView createForceGraph={createForceGraph} ariaLabel="知识图谱" nodes={nodes} edges={edges} onSelect={open} />
```

如果直接把构造函数当作工厂调用（不使用 `new`），在部分打包结果中可能失败，因此手册统一写成 `(element) => new ForceGraph(element)`。`react-force-graph-2d` 是 React 组件而不是命令式实例，不在本适配层的支持范围内。

### D3. 组件属性

```ts
export interface ForceGraphViewProps {
  // 与 GraphView 相同
  nodes: ReadonlyArray<GraphViewNode>;
  edges: ReadonlyArray<GraphViewEdge>;
  activeId?: string;
  onSelect: (id: string) => void;
  ariaLabel: string;
  compact?: boolean;
  insetLeft?: number;

  // 引擎注入
  createForceGraph: ForceGraphFactory;

  // 可选增强
  directed?: boolean;
  pinOnDrag?: boolean;
  showLabels?: 'auto' | 'always' | 'never';
  nodeColor?: string | ((node: GraphViewNode) => string | undefined);
  linkColor?: string | ((edge: GraphViewEdge) => string | undefined);
  cooldownTicks?: number;
  onNodeHover?: (id: string | null) => void;
  onBackgroundClick?: () => void;
  emptyText?: string;
  errorText?: string;
  className?: string;
}
```

- 与 `GraphView` 相同的属性含义不变。`GraphView` 目前没有 `className`，`className` 只是 `ForceGraphView` 的附加属性，追加到根元素的类名上。
- `directed` 默认 `false`，与 `GraphView` 一样画无向连线；为 `true` 时在连线末端绘制方向箭头。
- `pinOnDrag` 默认 `false`，与 `GraphView` 一样在拖动结束后释放节点；为 `true` 时拖动结束后保留 `fx`、`fy`。双击已固定的节点，或点击工具栏的「取消固定」按钮，可解除固定。
- `showLabels` 默认 `'auto'`，规则与 `GraphView` 相同：`compact`、当前节点、悬停节点及其邻居显示标签；其余节点在缩放不小于 0.75，或连接数不小于 5 且缩放不小于 0.35 时显示。`'always'` 始终显示，`'never'` 不显示。
- `cooldownTicks` 传给引擎，控制布局迭代次数。
- `emptyText` 在没有节点时显示，默认「暂无图谱数据」。`errorText` 是引擎不可用时的提示前缀。

### D4. 数据克隆与增量更新

`force-graph` 会原地修改传入的节点和连线对象（见 research.md 第 4 节）。因此：

1. 适配层不把调用方的 `nodes`、`edges` 直接交给引擎，而是生成新的节点对象 `{ id, label, color, hollow, degree }` 和新的连线对象 `{ source, target }`。
2. 忽略端点不存在的边和自环，与 `GraphView` 一致。`degree` 按过滤后的边计算。
3. 与 `GraphView` 一样，用节点 id 集合和边集合生成签名。签名不变（只改了标题或颜色）时，只更新克隆对象上的 `label`、`color`、`hollow` 并重绘，不重新设置 `graphData`，避免布局重新加热。
4. 签名变化时，从引擎当前的 `graphData()` 读取旧节点，按 id 把 `x`、`y`、`vx`、`vy` 以及已固定的 `fx`、`fy` 复制到新克隆的同 id 节点上。大部分节点已有位置时，布局只做轻微调整。
5. 已固定节点的 id 另存一份集合，数据更新后重新写回 `fx`、`fy`。

### D5. 绘制与视觉一致性

用 `nodeCanvasObject` 并设置 `nodeCanvasObjectMode('replace')` 自行绘制节点，视觉规则与 `GraphView` 对齐：

- 半径 `4 + min(9, sqrt(degree) * 2)`。
- 普通节点填充 `node.color`，缺省用次要文字色；`hollow` 节点用背景色填充并描边；`activeId` 节点用强调色填充并加粗描边。
- 标签画在节点下方，超过 28 个字符时截断并加省略号，字号随缩放调整，与 `GraphView` 相同。
- `nodePointerAreaPaint` 按同样的半径绘制命中区域，保证悬停和点击范围与看到的节点一致。
- 悬停某节点时，该节点、直接邻居和相连的边保持原样，其余节点和边变淡；相连的边用强调色。
- 连线默认使用次要文字色并降低透明度；`linkColor` 可覆盖。`directed` 为 `true` 时绘制箭头，箭头停在目标节点边缘。

### D6. 主题

- 复用 `useDarkTheme()` 跟随 DSH 深色主题开关。
- 复用 `GraphView` 的探针元素结构（`dshx-graph-probes` 下的 `text`、`muted`、`accent`、`background`），通过 `getComputedStyle` 读取 `--dshx-text`、`--dshx-text-2`、`--dshx-link`、`--dshx-bg` 的实际颜色，因为 Canvas 不能直接使用 CSS 变量。
- 主题变化后重新读取颜色并重绘，不重建引擎，也不重置布局。
- 画布背景设为透明（`backgroundColor('rgba(0,0,0,0)')`），由面板背景决定底色。

### D7. 交互、工具栏与键盘

- 点击节点调用 `onSelect(id)`；点击空白处调用可选的 `onBackgroundClick()`。悬停变化时调用可选的 `onNodeHover(id | null)`。
- 滚轮缩放、拖动画布平移、拖动节点由 `force-graph` 自带交互完成。
- 非 `compact` 模式显示与 `GraphView` 相同的右下角缩放按钮：放大、缩小、适应窗口；`pinOnDrag` 为 `true` 且存在固定节点时，额外显示「取消固定」。`compact` 模式不显示按钮，并始终显示标签。
- 适应窗口：读取 `getGraphBbox()`，按 `GraphView` 的规则计算缩放和平移，包括 `compact` 的较小边距，以及 `width - insetLeft > 360` 时才让出 `insetLeft`。布局停止（`onEngineStop`）前，如果用户没有手动缩放或平移，自动适应窗口。如果 `getGraphBbox` 不可用，退回 `zoomToFit`。
- 键盘：容器可聚焦（`tabIndex=0`），方向键平移，`+` / `=` 放大，`-` 缩小，`0` 适应窗口，与 `GraphView` 一致。
- 无障碍：容器使用 `role="img"`，`aria-label` 与 `GraphView` 使用相同格式，包含节点数和键盘说明。Canvas 图谱无法逐节点键盘选择，这一点在手册中说明。
- `prefers-reduced-motion: reduce` 时，设置 `warmupTicks` 预先完成布局、`cooldownTicks(0)`，并让缩放、平移和适应窗口的动画时长为 0。

### D8. 生命周期与错误处理

- 挂载时在容器内创建一个专用的挂载元素，调用 `createForceGraph(mount)`，再设置尺寸、样式和事件回调。
- 用 `ResizeObserver` 监听容器尺寸，调用 `width()`、`height()` 更新画布。
- `createForceGraph` 变化时，先销毁旧实例再创建新实例。
- 卸载时依次调用 `pauseAnimation?.()`、`_destructor?.()`，断开 `ResizeObserver`，移除事件监听，并清空挂载元素。`_destructor()` 不会移除引擎创建的 DOM，所以需要手动清空。
- 以下情况不抛出异常，而是在组件内显示错误提示，插件面板其他部分不受影响：`createForceGraph` 缺失或不是函数；调用时抛出异常；返回值没有 `graphData` 方法。错误提示使用纯文本，不插入 HTML。
- 引擎运行期间的回调（如 `onSelect`）抛出的异常不由适配层吞掉，保持与 `GraphView` 一致。

### D9. 插件目录、Bundle、服务与工具边界

- 不新增插件目录，不改变任何插件的 `package.json`、bundle 字段、`cordis.patch.yml` 或入口。
- 纯浏览器端渲染，不连接外部或本地服务，不新增 Host 路由，不新增或修改智能体工具。
- 不新增配置项或环境变量。组件属性即全部配置。
- 长任务：布局由 `force-graph` 在动画帧中推进，卸载时暂停并销毁。

### D10. 分阶段验收

1. 类型检查：在未安装 `force-graph` 的条件下，对 `libs/graph/` 运行 `tsc --noEmit`。
2. 单元测试：在仓库外临时目录运行，覆盖数据克隆与不修改输入、无效边过滤、位置保留、签名判断、结构化类型兼容和依赖边界。
3. 打包检查：打包 `libs/graph/index.ts`，外部依赖只能是 `react`、`react/jsx-runtime`，产物中不包含 `force-graph`。
4. 独立浏览器验证：在仓库外临时页面中安装真实的 `force-graph` 1.52.1，用无头浏览器检查渲染、悬停高亮、点击选择、缩放按钮、`insetLeft`、`compact`、方向箭头、固定与取消固定、深浅主题、增量更新位置保留、空数据和错误兜底、卸载后 DOM 清理。
5. 不影响现有插件：对各插件运行只读的 `npm run check:build`，并对比实施前后 `libs/` 现有文件和插件文件，确认现有 `GraphView`、`layout.ts`、`graph.css` 未改动，插件源码、产物和版本未改动。

测试放在仓库外的临时目录，复用本机已有的 TypeScript、esbuild、React 和 jsdom；真实 `force-graph` 只安装在仓库外的临时目录。

## Risks / Trade-offs

- [`force-graph` 会向 `document.head` 注入不带作用域的全局样式 `.force-graph-container` 和 `.float-tooltip-kap`] → 这些样式由使用方安装的引擎注入，适配层无法阻止。它们只针对 `force-graph` 自己的类名，不影响其他插件；在手册中说明。
- [`force-graph` 版本差异导致个别方法不存在] → 结构化类型中的方法多为可选，调用前检查；以 1.52.1 为验收版本。
- [自定义绘制与 `GraphView` 的视觉细节可能有差异] → 复用相同的半径、标签和透明度规则，在独立浏览器验证中对比截图。
- [大数据量时自定义绘制的性能] → 知识图谱通常为数百到数千节点；手册说明超大图谱可考虑 WebGL 方案，本期不实现。
- [与工作区中未提交的 `libs/` 改动重叠] → 实施前重新检查工作区，只新增文件，并只在 `libs/graph/styles.ts` 末尾追加导出。

## Migration Plan

用户明确批准后实施。无需迁移数据。回滚时删除新增文件，移除 `libs/graph/styles.ts` 中新增的 `forceGraphCss` 导出，并还原 `libs/README.md` 的登记。现有 `GraphView` 使用方不受影响。插件接入由用户之后自己决定。

## Open Questions

- 用户之后在 `KnowledgeNotesPlugin` 中是替换 `GraphView`，还是作为可切换的选项，由用户接入时决定，不影响本变更。
