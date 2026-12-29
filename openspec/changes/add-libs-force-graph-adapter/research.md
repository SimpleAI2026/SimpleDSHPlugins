# 调研：GitHub 上的 TypeScript 知识图谱控件

调研日期：2026-12-29（Asia/Shanghai）。

## 1. 原始需求与现状

用户原文：

> 其中 KnowledgeNotesPlugin 使用了知识图片，不需要重新实现，调研各个相关的 github 项目，知识图谱 ts 的控件有哪些，放到 libs 中，然后我来引入

现状（读源码确认）：

- `libs/graph/` 由 `add-notes-knowledge-graph` 新增，包含 `layout.ts`（Barnes-Hut 力导布局纯函数）、`GraphView.tsx`（Canvas 2D 绘制与指针交互）、`graph.css` 和 `styles.ts`（导出 `graphCss(scope)`）。当前没有 `index.ts`。
- `GraphView` 支持缩放、平移、拖动节点、悬停高亮邻居、局部图谱（`compact`）、左侧浮层让位（`insetLeft`）、深浅主题和键盘操作（方向键平移，`+` / `-` 缩放，`0` 适应窗口）。拖动结束后节点会解除固定。
- `KnowledgeNotesPlugin` 直接按文件路径导入：`GraphPage.tsx` 和 `ContextPanel.tsx` 导入 `libs/graph/GraphView.tsx`，`index.tsx` 导入 `graphCss`。
- `GraphView` 的数据类型是 `GraphViewNode`（`id`、`label`、可选 `color`、可选 `hollow`）和 `GraphViewEdge`（`source`、`target`）。属性为 `nodes`、`edges`、`activeId`、`onSelect`、`ariaLabel`、`compact`、`insetLeft`，没有 `className`。
- `libs/README.md` 规定 `libs/` 只能依赖 react、react-dom；组件不 import CSS；公共 CSS 规则写在 `:where([data-dshx="__SCOPE__"])` 内。

## 2. TypeScript 图谱控件对比

下表为 2026-12-29 核对的 GitHub 与 npm 信息。体积为 npm 发布包中浏览器构建的大小。

| 项目 / npm 包 | Stars | 许可 | 最近更新 | 渲染 | 压缩 / gzip | 适配说明 |
| --- | --- | --- | --- | --- | --- | --- |
| [vasturiano/force-graph](https://github.com/vasturiano/force-graph)（`force-graph` 1.52.1） | 2,188 | MIT | 2026-11-27 | Canvas 2D | 223 KB / 77 KB | 框架无关、带 TS 类型，交互与自定义绘制适合知识图谱 |
| [vasturiano/react-force-graph](https://github.com/vasturiano/react-force-graph)（`react-force-graph-2d` 1.29.4） | 3,406 | MIT | 2026-12-20 | Canvas 2D | 247 KB / 86 KB | `force-graph` 的 React 封装，peer `react: *` |
| [jacomyal/sigma.js](https://github.com/jacomyal/sigma.js)（`sigma` 4.1.4）+ `@react-sigma/core` 6.0.0 + `graphology` 0.26.0 | 12,288 | MIT | 2026-12-23 | WebGL | 396 KB / 105 KB | 需配合 `graphology`（约 13 KB gzip），面向数万级节点，中小图谱偏重 |
| [cytoscape/cytoscape.js](https://github.com/cytoscape/cytoscape.js)（`cytoscape` 3.35.1） | 11,350 | MIT | 2026-12-10 | Canvas | 452 KB / 144 KB | 布局算法与图分析强，Obsidian 的 Juggl 插件用它 |
| [antvis/G6](https://github.com/antvis/G6)（`@antv/g6` 5.1.1） | 12,448 | MIT | 2026-12-24 | Canvas / SVG / WebGL | 1.49 MB / 429 KB | 功能最全但体积偏大 |
| [reaviz/reagraph](https://github.com/reaviz/reagraph)（`reagraph` 4.32.0） | 1,111 | Apache-2.0 | 2026-06-25 | WebGL（three.js） | 1.45 MB / 417 KB | React 原生但依赖 `three`，包体很大 |
| [cosmosgl/graph](https://github.com/cosmosgl/graph)（`@cosmos.gl/graph` 3.6.2） | 1,329 | MIT | 2026-12-26 | WebGL | 842 KB / 227 KB | 另需 `luma.gl`。注意旧包 `@cosmograph/cosmos` 2.6.x 是 CC-BY-NC-4.0，不能用于本项目 |
| [visjs/vis-network](https://github.com/visjs/vis-network)（`vis-network` 10.3.18） | 3,659 | Apache-2.0 / MIT | 2026-12-29 | Canvas | 661 KB / 158 KB | 通用网络图，体积和 API 偏老 |
| [d3/d3-force](https://github.com/d3/d3-force)（`d3-force` 3.0.1） | 2,024 | ISC | 2026-12-17 | 仅布局 | 16 KB / 6 KB | 只算坐标，渲染仍需自写 |
| [xyflow/xyflow](https://github.com/xyflow/xyflow)（`@xyflow/react` 13.1.0） | 39,528 | MIT | 2026-12-24 | DOM / SVG | 267 KB / 92 KB | 面向流程和节点编辑器，不带力导布局，不适合知识图谱 |
| relation-graph（`relation-graph-react` 2.2.11） | 2,285 | MIT | 2026-05-20 | DOM / SVG | 458 KB / 111 KB | 偏关系树与流程图风格 |
| [apache/echarts](https://github.com/apache/echarts) 6.1.0（graph 系列） | 68,079 | Apache-2.0 | 2026-12-27 | Canvas / SVG | 475 KB / 164 KB | 图表库，Obsidian 式图谱交互需额外补写 |

## 3. 笔记类开源项目的图谱选型

2026-12-29 查看各仓库的依赖清单和图谱源码：

| 项目 | 仓库 | 图谱实现 |
| --- | --- | --- |
| Foam | [foambubble/foam](https://github.com/foambubble/foam) | `packages/foam-graph` 依赖 `force-graph` `^1.51.0` 和 `d3-force` |
| Trilium | [TriliumNext/Trilium](https://github.com/TriliumNext/Trilium) | 依赖 `force-graph` `1.52.1` 和 `d3-force-3d` |
| SilverBullet | [silverbulletmd/silverbullet](https://github.com/silverbulletmd/silverbullet) | 依赖 `force-graph` `^1.51.4` 和 `d3-force` |
| Quartz | [jackyzha0/quartz](https://github.com/jackyzha0/quartz) | d3 力导布局 + PixiJS（`pixi.js`）渲染 |
| Logseq | [logseq/logseq](https://github.com/logseq/logseq) | `d3-force` 布局 + PixiJS 渲染（`extensions/graph/pixi`） |
| 思源笔记 | [siyuan-note/siyuan](https://github.com/siyuan-note/siyuan) | 自研：`app/src/layout/dock/graph/` 中有布局 Worker、四叉树斥力近似，以及 Canvas 和 WebGL 渲染器 |
| Obsidian Juggl | [HEmile/juggl](https://github.com/HEmile/juggl) | `cytoscape` 及多个布局扩展 |

结论：`force-graph` 是笔记类项目中使用最多的现成控件；`libs/graph/` 现有实现与思源笔记一样走自研路线。

## 4. force-graph 1.52.1 行为核对

在仓库外的临时目录下载 `force-graph@1.52.1`，阅读其类型声明和源码，并用 jsdom 实际运行，得到以下与适配层设计相关的事实：

- 默认导出是构造函数，README 用法为 `new ForceGraph(element)`。类型声明写作 `constructor(element: HTMLElement)`。
- 数据通过 `graphData({ nodes, links })` 传入。**传入的对象会被原地修改**：节点被写入 `index`、`x`、`y`、`vx`、`vy` 和内部字段 `__indexColor`；连线的 `source`、`target` 由 id 字符串被替换为节点对象引用，并写入 `index`、`__indexColor`、`__controlPoints`。`graphData()` 返回的就是这些对象。
- 每次设置 `graphData` 都会把布局的 alpha 重置为 1。如果新节点对象没有 `x`、`y`，位置会重新随机生成，整图会重新排布。
- 拖动节点时会设置 `fx`、`fy`；拖动结束时，如果拖动开始前 `fx`、`fy` 未定义，会被恢复为 `undefined`，即默认不固定。
- `_destructor()` 会调用 `pauseAnimation()` 并清空数据，但**不会移除**它创建的 `.force-graph-container` DOM。
- 模块加载或首次创建实例时，会向 `document.head` 注入两段全局样式：`.force-graph-container ...` 和 `.float-tooltip-kap ...`。这些样式不在插件作用域内。
- 方向箭头由 `linkDirectionalArrowLength` 等属性控制；视图控制有 `zoom`、`centerAt`、`zoomToFit`、`getGraphBbox`、`graph2ScreenCoords`；模拟控制有 `warmupTicks`、`cooldownTicks`、`d3ReheatSimulation`。

## 5. 调研后的用户决定（2026-12-29）

> 用 force-graph 在 libs/graph/ 新增适配层（使用方传入引擎）

因此本变更只规划 `libs/graph/` 中的可选适配层，不接入任何插件。
