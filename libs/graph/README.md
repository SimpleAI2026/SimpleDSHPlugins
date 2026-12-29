# libs/graph — 知识图谱

本目录提供两个知识图谱组件，共用同一套节点和边的数据结构：

- `GraphView`：零依赖的自研 Canvas 2D 力导图，是默认选择。KnowledgeNotesPlugin 目前使用它。
- `ForceGraphView`：基于 [force-graph](https://github.com/vasturiano/force-graph) 的可选适配层。引擎由使用方插件自行安装并传入，本目录不依赖、也不内置 `force-graph`。

## 文件

| 文件 | 内容 |
| --- | --- |
| `GraphView.tsx` | 零依赖图谱组件，以及 `GraphViewNode`、`GraphViewEdge`、`GraphViewProps` |
| `layout.ts` | `GraphView` 使用的 Barnes-Hut 力导布局 |
| `graph.css` | `GraphView` 样式 |
| `ForceGraphView.tsx` | `force-graph` 适配组件及 `ForceGraphViewProps` |
| `force-graph-types.ts` | `force-graph` 的最小结构化类型：`ForceGraphFactory`、`ForceGraphInstance` 等 |
| `force-graph-data.ts` | 数据克隆、无效边过滤、邻居计算和位置保留 |
| `model.ts` | 零运行时依赖的纯数据模型：图构建/规范化、分组配色、筛选、局部邻域、非占位选择与模型相等比较 |
| `force-graph.css` | `ForceGraphView` 样式 |
| `styles.ts` | 导出 `graphCss(scope)` 和 `forceGraphCss(scope)` |
| `index.ts` | 统一入口，导出两个组件、`layout.ts`、两份样式函数、纯模型 `model.ts` 和相关类型 |

原有按文件路径导入 `GraphView.tsx`、`styles.ts` 的方式仍然可用。

## 依赖规则

与 `libs/README.md` 相同：本目录只依赖 `react`、`react-dom` 和 `libs/` 内部的相对导入。组件不 `import` CSS。

## 使用手册

### 1. 在使用方插件安装 force-graph

在插件目录（例如 `MyPlugin/`）中安装：

```sh
npm install force-graph@1.52.1
```

不要在 `libs/` 下安装依赖。本适配层以 `force-graph` 1.52.1 验证；其他版本缺少的方法会被跳过。`force-graph` 使用 MIT 许可，随插件发布时请保留它和其依赖的许可证声明。

### 2. 注入样式

`forceGraphCss(scope)` 不含设计令牌，需要和 `libs/ui/styles.ts` 的 `sharedCss(scope)` 一起注入。面板根节点要带 `data-dshx="<作用域>"`。

```ts
import { sharedCss } from '../../libs/ui/styles.ts';
import { installStyle } from '../../libs/ui/style.ts';
import { forceGraphCss } from '../../libs/graph/index.ts';

installStyle({
  id: 'my-plugin-graph-style',
  plugin: 'my-plugin',
  css: `${sharedCss('my-plugin')}\n${forceGraphCss('my-plugin')}`,
});
```

从 `index.ts` 导入会带上 CSS 文本，所以插件需要 `declare module '*.css'` 声明，并在构建中把 `.css` 设为 `text` loader。如果只想单独导入组件，可以从 `libs/graph/ForceGraphView.tsx` 导入。

### 3. 传入引擎并渲染

```tsx
import ForceGraph from 'force-graph';
import {
  ForceGraphView,
  type ForceGraphFactory,
  type GraphViewEdge,
  type GraphViewNode,
} from '../../libs/graph/index.ts';

// 定义在组件外部，保持函数引用稳定。
const createForceGraph: ForceGraphFactory = (el) => new ForceGraph(el);

export function KnowledgeGraph({ nodes, edges, activeId, open }: {
  nodes: GraphViewNode[];
  edges: GraphViewEdge[];
  activeId?: string;
  open: (id: string) => void;
}) {
  return (
    <div data-dshx="my-plugin" style={{ height: 480 }}>
      <ForceGraphView
        createForceGraph={createForceGraph}
        nodes={nodes}
        edges={edges}
        activeId={activeId}
        onSelect={open}
        ariaLabel="知识图谱"
        directed
        pinOnDrag
      />
    </div>
  );
}
```

相对路径按插件源码所在位置调整。

- `createForceGraph` 变化时，组件会销毁旧实例并重新创建。请把工厂函数放在模块顶层，或用 `useCallback` 固定引用，不要在每次渲染时直接写 `createForceGraph={(el) => new ForceGraph(el)}`。
- 请用 `new ForceGraph(el)` 创建实例，不要把构造函数当作普通函数调用。
- `react-force-graph-2d` 是 React 组件，不能传给 `createForceGraph`。
- 组件填满父容器的宽高，父容器需要有明确高度。
- `force-graph` 在模块加载时访问 `window`，只能在浏览器端引入。

### 4. 数据

```ts
interface GraphViewNode { id: string; label: string; color?: string; hollow?: boolean }
interface GraphViewEdge { source: string; target: string }
```

- 组件会先克隆节点和边，`force-graph` 对坐标和 `source` / `target` 的改写不会影响调用方的数据。
- 端点不存在的边和自环会被忽略。
- 只修改标题、颜色或 `hollow` 时仅重绘；节点集合或边集合变化时会重新计算布局，并按节点 id 保留已有位置和固定状态。

### 5. 属性

与 `GraphView` 相同的属性：

| 属性 | 类型 | 说明 |
| --- | --- | --- |
| `nodes` | `ReadonlyArray<GraphViewNode>` | 节点 |
| `edges` | `ReadonlyArray<GraphViewEdge>` | 边，方向为 `source` → `target` |
| `activeId` | `string` | 当前焦点节点，用强调色显示 |
| `onSelect` | `(id: string) => void` | 点击节点时调用 |
| `ariaLabel` | `string` | 无障碍名称 |
| `compact` | `boolean` | 局部图谱：始终显示标签，不显示缩放按钮 |
| `insetLeft` | `number` | 左侧被浮层占用的宽度。容器宽度减去它大于 360 时，适应窗口会避开该区域 |

`ForceGraphView` 新增的属性：

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `createForceGraph` | `ForceGraphFactory` | 必填 | 接收容器元素并返回 `force-graph` 实例 |
| `directed` | `boolean` | `false` | 在边的目标端绘制方向箭头 |
| `pinOnDrag` | `boolean` | `false` | 拖动节点后固定在松开处。双击已固定节点可单独释放；非 `compact` 模式下点「取消固定」释放全部 |
| `showLabels` | `'auto' \| 'always' \| 'never'` | `'auto'` | `auto` 与 `GraphView` 规则相同；`always` 始终显示；`never` 不显示 |
| `nodeColor` | `string \| (node) => string \| undefined` | 无 | 覆盖节点颜色；函数返回空时回退到 `node.color` 或次要文字色 |
| `linkColor` | `string \| (edge) => string \| undefined` | 无 | 覆盖连线基础色，仍按默认透明度绘制 |
| `cooldownTicks` | `number` | `120`（非外部坐标模式） | 布局迭代次数上限；外部坐标静态模式固定为 `0` |
| `positions` | `ReadonlyMap<string, { x: number; y: number }>` | 无 | 可选外部预计算坐标；传入后按 `positionsKey` 静态呈现 |
| `positionsKey` | `string` | 无 | 外部坐标版本标识；与图结构签名一起决定是否重设坐标 |
| `staticLayout` | `boolean` | 传 `positions` 时为 `true` | 静态呈现控制；`true` 时引擎力学 tick 预算为 0 |
| `refitKey` | `string` | 无 | 变化时复用引擎实例重新适应窗口（如局部图切中心笔记） |
| `onNodeHover` | `(id: string \| null) => void` | 无 | 悬停进入或离开节点 |
| `onBackgroundClick` | `() => void` | 无 | 点击图谱空白处 |
| `emptyText` | `string` | 「暂无图谱数据」 | 没有节点时的提示 |
| `errorText` | `string` | 「图谱引擎不可用」 | 引擎创建失败时的提示前缀 |
| `className` | `string` | 无 | 追加到根元素的类名 |

#### 外部预计算坐标与静态呈现

使用方可以在插件自己的 Worker 或其他线程预先算好布局后，把坐标通过 `positions` 与版本标识 `positionsKey` 传入 `ForceGraphView`（本目录不依赖任何第三方布局库，坐标只是普通数据）：

- 首次或 `positionsKey` 变化时，组件把坐标写入内部克隆节点（调用方冻结的 `nodes`/`edges`/坐标对象不会被修改），按 `warmupTicks(0)`、`cooldownTicks(0)` 静态绘制；用户手动固定（pin）的节点坐标优先于外部坐标。
- 节点/边结构签名和 `positionsKey` 都未变时，不会重设 `graphData` 或重启布局；只改标题/颜色时也只刷新外观。
- 用户未手动平移/缩放视角时组件会自动适应窗口（仍遵守 `insetLeft` 让位）；用户已手动调整视角后，迟到的新坐标版本应用不会强行覆盖用户视角。显式传入变化的 `refitKey` 或点击适应窗口 / 按 `0` 时才重新适应窗口。
- 自定义节点绘制与指针命中区域绘制均带视口裁剪（圆体与标签分别留余量，视口外节点不执行 `arc`/`fill`），文本字体按次设置一次，连线与箭头颜色字符串在重绘前预计算。

### 6. 交互

- 滚轮缩放，拖动空白处平移，拖动节点移动位置。
- 悬停节点会高亮它、直接邻居和相连的边，其余内容变淡。
- 右下角按钮可放大、缩小和适应窗口。
- 图谱获得焦点后：方向键平移，`+` / `=` 放大，`-` 缩小，`0` 适应窗口。
- 图谱画在 Canvas 上，键盘无法逐个选中节点。需要键盘选择节点时，请在旁提供列表。
- 系统开启「减少动态效果」时，布局直接算完，视图切换不做动画。
- 深浅主题跟随 DSH 的 `data-ds-dark-theme`，颜色取自 `--dshx-text`、`--dshx-text-2`、`--dshx-link`、`--dshx-bg`。

## 与 GraphView 的差异

| 项目 | `GraphView` | `ForceGraphView` |
| --- | --- | --- |
| 依赖 | 无第三方依赖 | 使用方安装 `force-graph` |
| 布局和交互 | 自研 | 由 `force-graph`（d3-force）完成 |
| 方向箭头、拖动后固定 | 不支持 | `directed`、`pinOnDrag` |
| 自定义颜色和标签 | 只有 `node.color` | 另有 `nodeColor`、`linkColor`、`showLabels` |
| 样式 | `graphCss(scope)` | `forceGraphCss(scope)` |

两者节点半径、标签和高亮规则一致，但布局算法不同，同一份数据的排布不会完全相同。

## 纯数据模型 model.ts

`model.ts` 把「已解析的节点与链接 → 规范图 → 视图数据」中的纯数据逻辑集中为纯函数，与展示组件（`GraphView` / `ForceGraphView`）和布局组件解耦：它不 import React（只有 `import type`）、CSS、`node:` 模块或任何 npm 包，也不做文件 IO、Markdown/Foam 链接解析或网络请求。你可以只用 `model.ts` 配合任意画布，也可以把结果直接传给 `GraphView` 或 `ForceGraphView` 的 `nodes` / `edges`。

> **导入路径警告（Host / Node 必读）**：Node / Host 环境或没有给 esbuild 配置 `.css` 为 `text` loader 的打包环境，**必须**从子路径 `libs/graph/model.ts` 导入纯模型，**不要**从 `libs/graph/index.ts` 导入——`index.ts` 还会导出 `styles.ts` 和 React 组件（含 `.css` 导入），会让无 `.css` loader 的 Host 打包产生外置 CSS 和 CSS import。浏览器 Client 若只需纯模型，同样推荐直接导入 `model.ts` 子路径；`index.ts` 桶入口也会导出这些函数供需要统一入口的浏览器代码使用。

### 字段与类型

```ts
interface GraphNodeInput { id: string; label: string; group?: string; tags?: readonly string[] }
interface GraphPlaceholderInput { id: string; label: string; group?: string; path?: string }
interface GraphLinkInput {
  source: string;
  target?: string;              // 已解析目标节点 id；未解析时省略并改传 placeholder
  placeholder?: GraphPlaceholderInput;
  ambiguous?: boolean;          // true：歧义链接，不生成边也不生成占位节点
}
interface GraphBuildInput { nodes: readonly GraphNodeInput[]; links: readonly GraphLinkInput[] }

interface GraphModelNode {
  id: string;
  label: string;                // 视图显示名（如笔记标题）
  group: string;                // 分组名（缺省 ''，用于分组配色与图例）
  tags: string[];               // 去重、去空、按码元排序后的副本（占位节点为 []）
  missing: boolean;             // 是否未创建占位节点
  path?: string;                // 占位节点的目标相对路径；普通节点不输出该键
}
interface GraphModelEdge { source: string; target: string } // 有向边 source → target
interface GraphModel { nodes: GraphModelNode[]; edges: GraphModelEdge[] }

interface GraphModelFilter {
  query?: string;               // 对 label 与 id 去空白、不区分大小写的子串匹配
  showMissing?: boolean;        // 默认 false
  showTags?: boolean;           // 默认 false
  showOrphans?: boolean;        // 默认 true
  groupColors?: ReadonlyMap<string, string>;
}
```

常量导出：`GRAPH_TAG_PREFIX`（`'tag:'`）、`GRAPH_GROUP_PALETTE`（8 个默认分组色：`#5b7fe0`、`#d9734e`、`#a9744f`、`#a46bd6`、`#c9952b`、`#d05a86`、`#3d9bb3`、`#8a9a3b`）、`GRAPH_TAG_COLOR`（`'#2f9e6b'`）。

### 函数签名与规则

- `buildGraph(input: GraphBuildInput): GraphModel`
  - 真实节点按 `id` 去重（空 `id` 跳过，同 `id` 首个生效）；`group` 缺省 `''`；`tags` 去重去空并按码元排序。
  - 链接来源不在真实节点中、或 `ambiguous: true`、或 `target` 与 `placeholder` 均缺失时跳过且不产生占位；占位 `id` 与真实节点 `id` 冲突时不建占位（链接指向该真实节点）。
  - 自环与终点不在最终节点集合中的边跳过；按有序 `(source, target)` 去重，方向保留（`A → B` 与 `B → A` 可同时存在）。
  - `nodes` 按 `id` 码元排序、`edges` 按 `source` 再 `target` 码元排序（不依赖运行时 `locale`）；不修改入参，冻结输入可直接传入。
- `graphGroupColors(nodes: readonly GraphModelNode[]): Map<string, string>`：非空 `group` 去重按 `localeCompare` 排序后循环映射到 `GRAPH_GROUP_PALETTE`；空 `group` 不占槽位、也不在 Map 中（视图回退次要文字色）。
- `filterGraph(model: GraphModel, filter?: GraphModelFilter): GraphViewModel`（`{ nodes: GraphViewNode[]; edges: GraphViewEdge[] }`）：节点 `label` 取模型 `label`，`hollow` 取 `missing`，`color` 取所属 `group` 的色板色；开启 `showTags` 时按当前可见节点携带的非空标签生成 `tag:<标签>` 节点（`label` 为 `#标签`、颜色 `GRAPH_TAG_COLOR`、标签节点按码元排序）与对应连线；关闭 `showOrphans` 时在最后按所有剩余连线过滤孤立节点。返回的 `nodes`/`edges` 可直接传给两个视图组件。
- `localGraph(model: GraphModel, center: string, depth: number): GraphViewModel`：中心不在 `model.nodes` 中时返回 `{ nodes: [], edges: [] }`；`depth` 规整为非负整数（负数归 `0`、小数向下取整、`NaN`/`Infinity` 归 `1`），按不区分方向的邻接做有界 BFS，返回集合内节点和两端都在集合内的模型原边（保留有向 `source`/`target`）。
- `listGraphEntities(model: GraphModel): GraphModelNode[]`：返回 `missing === false` 节点的新数组（保持模型顺序），适合快速打开、补全等非占位候选。
- `graphModelsEqual(a: GraphModel, b: GraphModel): boolean`：按序列逐项比较节点 `id/label/group/missing/path/tags` 与边 `source/target`；用于规范排序模型的 O(n) 内容相等判断（例如 Host 重复拉取时复用前端原引用）。

### 示例

以下示例中的 `./libs/graph/model.ts` 以仓库根目录为基准；插件 `src/` 中使用时按相对位置调整（例如从 `KnowledgeNotesPlugin/src/host/` 导入写 `../../../libs/graph/model.ts`）。

Host / Node 侧构建规范图（从子路径导入）：

```ts
import { buildGraph, type GraphModel } from './libs/graph/model.ts';

export function buildExampleGraph(): GraphModel {
  return buildGraph({
    nodes: [
      { id: 'a.md', label: 'Alpha', group: 'notes', tags: ['topic'] },
      { id: 'dir/b.md', label: 'Beta', group: 'dir' },
    ],
    links: [
      { source: 'a.md', target: 'dir/b.md' },
      { source: 'a.md', placeholder: { id: 'missing:todo.md', label: 'todo', group: '', path: 'todo.md' } },
    ],
  });
}
```

共享或浏览器侧组织视图数据（仍只依赖纯子路径）：

```ts
import {
  filterGraph,
  localGraph,
  graphGroupColors,
  listGraphEntities,
  graphModelsEqual,
  GRAPH_TAG_PREFIX,
  type GraphModel,
} from './libs/graph/model.ts';

export function organizeExampleGraph(model: GraphModel) {
  const groupColors = graphGroupColors(model.nodes);
  const fullView = filterGraph(model, { query: '', showMissing: true, showTags: true, showOrphans: true, groupColors });
  const neighbors = localGraph(model, 'a.md', 1);
  const candidates = listGraphEntities(model).map((n) => ({ id: n.id, label: n.label }));
  const firstTagNode = fullView.nodes.find((n) => n.id.startsWith(GRAPH_TAG_PREFIX));
  const unchanged = graphModelsEqual(model, model);
  return { fullView, neighbors, candidates, firstTagId: firstTagNode?.id, unchanged };
}
```

## 注意事项

### force-graph 的全局样式

`force-graph` 加载时会向 `document.head` 注入两段不带作用域的 `<style>`：

- `.force-graph-container`：控制图谱画布的显示和鼠标指针样式。
- `.float-tooltip-kap`：引擎自带悬浮提示的样式。本组件已关闭这个提示。

这两段样式不在 `:where([data-dshx="…"])` 内，组件卸载后也不会移除。它们只匹配 `force-graph` 自己使用的类名，一般不会影响其他界面。

### 失败处理

`createForceGraph` 缺失、抛出异常或返回值无效时，组件在图谱区域内显示文字提示，不会让整个面板崩溃。

### 规模

Canvas 2D 适合数百到数千个节点；接入外部预计算坐标（`positions`/`positionsKey`）与视口裁剪后，本适配层可在静态呈现 1 万节点级图谱时避免主线程力导迭代，并保持平移缩放不逐帧重算包围盒。节点规模达到数万或需要更高帧率时，可考虑 `sigma.js` 这类 WebGL 方案，本目录不提供。

## 参考项目

- [vasturiano/force-graph](https://github.com/vasturiano/force-graph)：适配层对接的 Canvas 2D 力导图谱控件，MIT 许可。
- [foambubble/foam](https://github.com/foambubble/foam)：Foam 的 `packages/foam-graph` 使用 `force-graph` 和 `d3-force` 绘制笔记图谱。
- [TriliumNext/Trilium](https://github.com/TriliumNext/Trilium)：Trilium 依赖 `force-graph` 绘制图谱。
- [silverbulletmd/silverbullet](https://github.com/silverbulletmd/silverbullet)：SilverBullet 依赖 `force-graph` 和 `d3-force`。

其他对比过但未采用的方案：`sigma.js`、`cytoscape.js`、`@antv/g6`、`reagraph`、`@cosmos.gl/graph`、`vis-network`、`@xyflow/react`。Quartz 和 Logseq 使用 d3 布局加 PixiJS 渲染，思源笔记是自研实现。

本目录没有复制上述项目的源码，也没有把它们加入 `libs/` 的依赖。
