# Design

## Context

提案背景与三项用户决定（目标为 `KnowledgeNotesPlugin`、展示用 `ForceGraphView`、读取按纯图逻辑下沉）见 `proposal.md`；行为契约见 `specs/libs-graph-model/spec.md` 与 `specs/notes-knowledge-graph/spec.md`。本设计只展开实现机制、边界与取舍。

### 现状代码地图（已逐行核对）

| 环节 | 文件与位置 | 当前实现与约束 |
| --- | --- | --- |
| 链接提取（Host） | `KnowledgeNotesPlugin/src/host/foam-kernel.ts:117-153, 433-475` | 双链经 `foam-core` `resource.links`（`link.type === 'wikilink'`）并用 `resolveWikilinkTarget` 给出 `resolvedPath` / `ambiguousCandidates`；相对 Markdown 链接由 `extractRelativeMarkdownLinks` 用 `(?<!!)\[...\]\(...\)` 提取（排除图片语法、外部协议、`#` 锚点与非 `.md` 目标，剔除代码块/行内代码），库外路径 `normalizeRelativeLink` 抛错时 `normalizedPath = undefined` 但条目仍在 `note.links` 中（`broken: true`）。 |
| 建图（Host） | `src/host/foam-kernel.ts:620-649`（`VaultIndex.getGraph`） | 遍历 `this.notes` 手工构造 `GraphNodeData`，跳过歧义链接；对未解析链接在 `try/catch` 内算 `createPath`（越界/非法路径抛错 `continue`），生成 `missing:${createPath.toLowerCase()}` 占位；`${source}\u0000${target}` 去重边、去自环；正式节点 `localeCompare` 排序后追加未排序的占位 Map 值。注意：`VaultIndex` **已有 `this.graph` 字段**（`:504` 指向 `foam-core` 图实例，`:501` dispose），不能再用 `this.graph` 存缓存。 |
| 索引版本（Host） | `src/host/foam-kernel.ts:286, 499-515` | 索引原子替换时若指纹变化则 `this.revision += 1`；内容未变不增 `revision`（`:499-511` 在变更分支内递增）。 |
| Service 与路由 | `src/host/service.ts:224-228`；`src/host/routes.ts:22-24, 70-74` | `service.graph` 先 `await idx.ensureIndexed(signal)` 再返回 `{ graph: idx.getGraph(), revision: idx.revision }`；`routes.ts` 校验 `req.contractVersion === CONTRACT_VERSION`，`graph.get` 返回 `{ ok: true, vaultId, revision, result: result.graph }`（模型本体在 `result`，`revision` 在外层）。 |
| 共享契约 | `src/shared/contracts.ts:2, 127-142, 151-190` | `CONTRACT_VERSION = 1`；`GraphNodeData { id, title, kind: 'note' \| 'missing', folder, tags, createPath? }`；`KbAction` 含 `'graph.get'`，不含工具之外的图谱 action。`src/client/api.ts:6` 用 `CONTRACT_VERSION` 创建 `callKb`。 |
| Client 拉取与轮询 | `src/client/use-notes.ts:17-24, 88-106, 287-301, 354-379` | `loadData` 并发请求 `tree.list`/`overview.get`/`graph.get`/`trash.list`，`seq !== loadSeqRef.current` 或库切换时丢弃迟到结果，否则无条件 `setData`（产生新 `graph` 引用）并返回 `graph.result`；`sync` 仅在 `revision !== revisionRef.current` 时调 `loadData`；每 1500ms 且页面可见聚焦时 `sync(false)`，窗口 focus 时 `sync(true)`；初始恢复上次打开笔记检查 `graph?.nodes.some(n => n.id === last)`（`:362`）。 |
| Client 自研图逻辑 | `src/client/model.ts:74-144` | `FOLDER_COLORS` 8 色、`TAG_COLOR = '#2f9e6b'`、`folderColors`（按 `localeCompare` 排文件夹）、`toView`、`filterGraph`（query/showMissing/showTags/showOrphans，`tag:${tag}` 节点与边，孤立在标签边之后过滤）、`localGraph`（无向 BFS）。 |
| 非画布消费点 | `KnowledgeWorkbench.tsx:294-299, 350-362, 494`；`NotePane.tsx:55, 105`；`Sidebar.tsx:104, 118, 142` | 快速打开用 `kind === 'note'` + `title`/`id`；`openGraphNode` 处理 `tag:`、`missing`（`createPath`）与普通打开；`NotePane` 用 `kind === 'note'` 生成 `notePaths`（预览 `resolveLocal` 与编辑器补全）；`Sidebar` 标签树读 `data.graph.nodes` 的 `tags`，且用 `notes.data.graph` 引用身份作为 `note.search` effect 依赖（`:104,118`）。 |
| 现有画布与样式 | `GraphPage.tsx:1-68`；`ContextPanel.tsx:1-37`；`src/client/index.tsx:3,33`；`styles.css:245-271` | 两块画布 import `GraphView`；`GraphPage` 外层自绘 `.kb-graph-empty`（`:32`）并传 `insetLeft={232}`、`LARGE_VAULT = 3000`、`useStored('kb.graph', …)`、过滤输入与前 8 候选、图例与计数；`ContextPanel` 用 `localGraph(data.graph, path, depth)` 与 `useStored('kb.localDepth', 1)`，容器 `.kb-local-graph` 高 `220px`；`index.tsx` 注入 `[diagramCss, workspaceCss, markdownCss, graphCss, styles]`。 |
| 构建与纯度 | `KnowledgeNotesPlugin/scripts/build.mjs`；`scripts/check-bundle.mjs`；`tsconfig.json` | Host `platform: 'node'`、ESM、`external: ['@deepseek-ai/*', 'node:*', 'foam-core', 'minisearch', 'zod']`，**未配置 `.css` loader**（默认 `css` loader 会产外置 CSS 并生成 CSS import，Node 无法直接执行），Host 不得 import React。Client `platform: 'browser'`、CJS、`minify: true`、`.css: 'text'`、`jsx: 'automatic'`，仅 `PLATFORM_EXTERNALS`（`react`、`react/jsx-runtime`、`react-dom`、`react-dom/client`、cordis、slots）外置；纯度插件拦截 `node:`、未声明 `@deepseek-ai/*`、Host 专用的 `foam-core`/`minisearch`。`tsconfig` 为 `Bundler` + `allowImportingTsExtensions` + React types paths。 |
| 测试与许可基线 | `test/*.test.mjs`；`NOTICE`；`package.json` | 实施提案阶段实测：`KnowledgeNotesPlugin` 当前 `npm run check:build` 通过、`npm test` 28/28 通过。硬编码 `contractVersion: 1` 位于 `test/boot.test.mjs:40`、`test/knowledge-notes.test.mjs:73`、`test/workspace.test.mjs:162`。`NOTICE` 目前只列 `foam-core`、`minisearch`，`package.json` `files` 已含 `NOTICE`、`lib/` 等。`package.json` 与 lockfile 版本均为 `0.3.0`。 |

### `ForceGraphView` 已核实的内部行为（决定接入方式的事实依据）

来源：`libs/graph/ForceGraphView.tsx` 与 `libs/graph/force-graph-data.ts`：

- 工厂实例生命周期只由 `useEffect([props.createForceGraph])` 管理（`:578-605`）：引用改变会销毁重建；`onSelect`/`onNodeHover` 通过 `propsRef.current` 读取且不在任何 effect 依赖中，因此调用方传新的回调闭包**不会**重建引擎。
- 数据 effect `useEffect([props.nodes, props.edges, ready])` 调 `update`（`:607-617`）；`update` 先算 `forceGraphSignature`（节点 `id` 序列 + 边 `source/target` 序列，`:15-17` of `force-graph-data.ts`），签名相同则只 `refreshForceGraphAppearance` + `redraw` 并直接 return（`:492-496`），**不触碰坐标、`pinned` 或视角**。
- `pinOnDrag` 拖完写入 `fx/fy` 与 `pinned`（`:410-423`）；「取消固定」按钮仅在 `!compact && pinOnDrag && pins > 0` 时出现（`:649-657`），点击 `unpinAll` 调 `reheat` 但不销毁引擎。
- 双击已固定节点虽会 `release`，但 `onNodeClick` 每次单击已先触发 `onSelect`（`:394-398`）；在本插件全库单击会打开笔记并离开图谱页，因此本设计不把双击释放作为全库验收路径。
- `directed` 为 true 时 `linkDirectionalArrowLength` 为 6、`RelPos` 为 1（箭头位于目标端，`:186, 391-392`），双向边 `A→B` 与 `B→A` 的箭头各在两端，互不重叠；邻居高亮集合双向加入（`force-graph-data.ts:73-74`），与现有无向邻居高亮一致。
- 布局重热 effect 只依赖 `[props.insetLeft, props.cooldownTicks]`（`:623-625`）；`insetLeft` 固定 `232`、不传动态 `cooldownTicks` 即不会触发额外 `relayout`。
- `reducedMotion()` 为真时 `warmupTicks`（全量 300、增量 60）+ `cooldownTicks(0)`，布局同步完成且 `duration()` 为 0（`:53-54, 114, 250-261`）。
- 空数据时组件内置渲染 `.dshx-force-graph-message.is-empty`（`:646-648`），若外层再保留 `.kb-graph-empty` 会出现双份文案叠加。
- `force-graph` 模块加载即访问 `window`，并向 `document.head` 注入 `.force-graph-container` 与 `.float-tooltip-kap` 两条全局样式（`libs/graph/README.md:101, 169-176`）；`nodeLabel` 已被适配层设为 `() => ''`（`ForceGraphView.tsx:375`），内置悬浮提示不会使用。

## Goals / Non-Goals

**Goals:**

- 让 `KnowledgeNotesPlugin` 的 Host 建图输出、Client 筛选/标签/孤立点/局部邻域计算、非画布节点选择与相等性判断全部来自 `libs/graph` 同一纯模型模块，消除重复规则与分歧顺序。
- 让全库与局部两块画布都渲染 `libs/graph` 的 `ForceGraphView`，以稳定模块级工厂注入 `force-graph@1.52.1`，遵循 `libs/graph/README.md` 全部接入约束。
- 保证 `Sidebar` 搜索副作用、`GraphPage`/`ContextPanel` memo 与 `ForceGraphView` 签名机制在内容未变时不空转，同时让局部中心切换在手动平移后仍能正确居中。
- 把契约变更、依赖许可、版本三处同步与未提交工作区保护写成可机械检查的步骤。

**Non-Goals（设计层面补充边界）：**

- 不重写 `ForceGraphView.tsx`、`force-graph-data.ts`、`force-graph-types.ts`、`force-graph.css`、`GraphView.tsx`、`layout.ts`、`graph.css`；不从 `libs/graph` 删除 `GraphView`（`libs/graph/README.md:5` 与前置 spec 要求它继续作为零依赖默认组件存在）。
- 不把 `GraphNodeData` 的 `label`/`title` 双字段或 `missing`/`kind` 双标记冗余塞进契约；规范模型只保留一套正交字段，插件所有消费点同步改到新字段。
- 不把图谱缓存写入磁盘或 storage domain；图仍是从 Markdown 索引实时派生的易失视图。
- 不修改 `useNotes` 的轮询周期、自动保存状态机、笔记冲突流程或 `mainView` 条件渲染结构。

## Decisions

### D1 `libs/graph/model.ts` 独立纯子路径，禁止 Host 从桶入口导入

**选择**：新增 `libs/graph/model.ts`，`libs/graph/index.ts` 仅追加一行 `export * from './model.ts';`。`model.ts` 只允许 `import type { GraphViewEdge, GraphViewNode } from './GraphView.tsx';`，除此之外没有任何 `import` / `export ... from`。

**理由与替代方案**：
- 替代方案 A：Host 与 Client 都 `from '../../../libs/graph/index.ts'`。否决原因：`index.ts` 桶式导出 `styles.ts` 与 `GraphView.tsx`/`ForceGraphView.tsx`；Host esbuild 未设 `.css: 'text'` loader，`.css` 默认 loader 会生成伴随 CSS 文件与 `.css` import，Node 执行 `lib/index.js` 即失败，且会把 React 代码拉入 Host 模块图。
- 替代方案 B：只从子路径导入、不改 `index.ts`。否决原因：用户要求“全部改为 `libs/graph` 库”，`index.ts` 是手册标明的统一入口，补齐桶导出可让外部纯浏览器/工具测试从入口拿到模型 API；同时规范内部 Host/Client 按**职责子路径**精确导入（`model.ts`、`ForceGraphView.tsx`、`styles.ts`），避免拉入无关 CSS 文本。
- `import type` 会被 TypeScript/esbuild 完全擦除，因此即使类型上复用 `GraphViewNode` / `GraphViewEdge`，运行时产物也不含 React 或 `GraphView.tsx` 代码。
- 命名检查：已列出 `index.ts` 现有全部导出标识符，下面拟定导出名无一重名，`export *` 不会产生歧义导出。

**公开类型与函数签名（拟定，实施按此命名与契约）**：

```ts
import type { GraphViewEdge, GraphViewNode } from './GraphView.tsx';

export const GRAPH_TAG_PREFIX = 'tag:';
export const GRAPH_GROUP_PALETTE: readonly string[] = [
  '#5b7fe0', '#d9734e', '#a9744f', '#a46bd6',
  '#c9952b', '#d05a86', '#3d9bb3', '#8a9a3b',
];
export const GRAPH_TAG_COLOR = '#2f9e6b';

export interface GraphNodeInput {
  id: string;
  label: string;
  group?: string;
  tags?: readonly string[];
}

export interface GraphPlaceholderInput {
  id: string;
  label: string;
  group?: string;
  path?: string;
}

export interface GraphLinkInput {
  source: string;
  /** 已解析目标节点 id；未解析时省略并改传 placeholder。 */
  target?: string;
  /** target 缺省时的未创建占位节点描述。 */
  placeholder?: GraphPlaceholderInput;
  /** true 表示同名歧义链接：不生成边、不生成占位节点。 */
  ambiguous?: boolean;
}

export interface GraphBuildInput {
  nodes: readonly GraphNodeInput[];
  links: readonly GraphLinkInput[];
}

export interface GraphModelNode {
  id: string;
  label: string;
  group: string;
  tags: string[];
  missing: boolean;
  /** 占位节点对应的目标库内相对路径；普通节点不输出该键。 */
  path?: string;
}

export interface GraphModelEdge {
  source: string;
  target: string;
}

export interface GraphModel {
  nodes: GraphModelNode[];
  edges: GraphModelEdge[];
}

export interface GraphModelFilter {
  query?: string;
  showMissing?: boolean;
  showTags?: boolean;
  showOrphans?: boolean;
  /** 调用方预计算的色板；未传时由 graphGroupColors(model.nodes) 生成。 */
  groupColors?: ReadonlyMap<string, string>;
}

export interface GraphViewModel {
  nodes: GraphViewNode[];
  edges: GraphViewEdge[];
}

export function buildGraph(input: GraphBuildInput): GraphModel;
export function graphGroupColors(nodes: readonly GraphModelNode[]): Map<string, string>;
export function filterGraph(model: GraphModel, filter: GraphModelFilter): GraphViewModel;
export function localGraph(model: GraphModel, center: string, depth: number): GraphViewModel;
export function listGraphEntities(model: GraphModel): GraphModelNode[];
export function graphModelsEqual(a: GraphModel, b: GraphModel): boolean;
```

### D2 `buildGraph` 规范化、占位与排序算法

1. **比较器**：内部 `const compareCodeUnit = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);`。节点和边输出排序**不用 `localeCompare`**，保证 Node Host 与浏览器生成顺序不受 locale 环境影响、`forceGraphSignature` 输入稳定。
2. **真实节点登记**：按输入顺序遍历 `input.nodes`，用 `realIds: Set<string>` 去重（首个出现的同 `id` 条目生效）。规范化对象：
   - `id` 原样；`label` 原样（非字符串或空串的防御：输入类型已约束 string，运行时只做 `String` 不必要，信任类型但对 `id` 空串跳过登记更稳妥——空 `id` 不登记为真实节点）；
   - `group: node.group ?? ''`（空串合法，表示根目录）；
   - `tags: [...new Set(node.tags ?? [])].filter(Boolean).sort(compareCodeUnit)`（去重、去空、码元排序，因此即便输入 `tags` 顺序被打乱，输出仍完全一致）；
   - `missing: false`，**不写 `path` 键**。
3. **链接遍历与占位收集**：
   - 遍历 `input.links`：若 `link.ambiguous` 为真、或 `link.source` 不在 `realIds` 中，直接跳过（**不登记占位**）。
   - 确定 `targetId`：
     - `typeof link.target === 'string' && link.target.length > 0` → `targetId = link.target`；
     - 否则若 `link.placeholder && link.placeholder.id` 非空 → `targetId = link.placeholder.id`，并记录候选占位（仅当 `!realIds.has(targetId)` 时加入 `placeholders` Map，按 `id` 去重、首个生效；若与 `realIds` 冲突则不建占位，但下面若生成边会指向该真实 `id`）；
     - 否则跳过。
   - 若 `targetId === link.source`（自环）跳过。
   - 先收集候选边 `{ source: link.source, target: targetId }` 到 `Map<string, GraphModelEdge>`，key 为 `` `${source}\u0000${target}` ``（同键首个生效）。**收集阶段暂不凭悬空丢弃**；在占位合并完成后，用最终节点 ID 集合 `allIds = realIds ∪ placeholderIds` 统一过滤掉任一端不在 `allIds` 的边（正常上述分支已保证 target 在集合中，这层过滤兜底未来直接构造的调用）。
4. **排序与不可变性**：`nodes` = 真实节点数组（深拷贝了 `tags` 数组）+ 占位节点数组（`{ id, label, group: group ?? '', tags: [], missing: true, ...(path !== undefined ? { path } : {}) }`）合并后按 `id` 用 `compareCodeUnit` 排序；`edges` 从去重 Map 取值并按 `(source, target)` 依次用 `compareCodeUnit` 排序。所有输出对象与数组均为新建，不修改 `input` 中任何字段或数组顺序。

### D3 配色、筛选、局部邻域、非占位选择与相等比较细节

- **`graphGroupColors(nodes)`**：提取非空 `group` 去重后按 `localeCompare` 排序（**此处刻意保留原 `folderColors` 的 `localeCompare`**：这是纯视觉色板映射，不进 `forceGraphSignature`，保留它可避免中文目录名因换成码元排序而整体换色），依次映射到 `GRAPH_GROUP_PALETTE[i % GRAPH_GROUP_PALETTE.length]`。返回 `Map<string, string>`。
- **`filterGraph(model, filter)`**：
  - 默认参数：`query = ''`（内部 `.trim().toLowerCase()`）、`showMissing = false`、`showTags = false`、`showOrphans = true`；`colors = filter.groupColors ?? graphGroupColors(model.nodes)`。
  - 先筛 `model.nodes`：`(showMissing || !n.missing)` 且（`q` 为空或 `n.label.toLowerCase().includes(q)` 或 `n.id.toLowerCase().includes(q)`）。
  - 基础 `nodes` 映射：`{ id: n.id, label: n.label, ...(colors.get(n.group) !== undefined ? { color: colors.get(n.group) } : {}), hollow: n.missing }`——与现有 `toView` 一致：普通节点 `color` 来自分组（`group === ''` 时 `colors.get('')` 为 `undefined` → 不写 `color` 或写 `undefined` 均可，视图回退次要文字色），`hollow` 传布尔值（普通 `false`、占位 `true`）。为与现有 `toView` 结构对齐，统一输出 `{ id, label, color: colors.get(n.group), hollow: n.missing }`（`color` 值为 `undefined` 时 `forceGraph-data.ts` 克隆同样按回退色处理）。
  - 基础 `edges`：保留 `e.source` 与 `e.target` 都在上述已筛节点 ID 集合内的原边拷贝 `{ source, target }`（标签边在下一步追加，避免标签节点被误当普通端点过滤）。
  - `showTags`：遍历上述已筛节点的 `tags`（规范节点 tags 已排序，输出顺序天然确定）收集 `tagSet` 并追加 `{ source: n.id, target: GRAPH_TAG_PREFIX + tag }` 到 `edges`；随后把 `tagSet` 的键按 `compareCodeUnit` 排序后追加 `{ id: GRAPH_TAG_PREFIX + tag, label: '#' + tag, color: GRAPH_TAG_COLOR, hollow: false }` 到 `nodes`（显式排序标签节点，消除对 `Set` 遍历顺序的依赖）。若节点自身标签已重复，`buildGraph` 已去重，故同一节点到同一标签的边不会重复。
  - `showOrphans === false`：最后用 `edges` 两端 ID 建 `connected` 集合，过滤 `nodes` 为两端在 `connected` 中的节点。
  - 不修改 `model.nodes` / `model.edges` / `model.nodes[i].tags`。
- **`localGraph(model, center, depth)`**：
  - 先检查中心存在：`if (!model.nodes.some((n) => n.id === center)) return { nodes: [], edges: [] };`（满足 spec「中心不在模型节点中时返回空」）。
  - 规整深度：`const maxDepth = Number.isFinite(depth) ? Math.max(0, Math.floor(depth)) : 1;`（负数→0，小数向下取整，`NaN`/`Infinity`→1）。
  - 用 `model.edges` 建立双向邻接表（与原 `localGraph` 一致，邻域不按方向区分），`seen = new Set([center])`、逐层 BFS 扩展 `maxDepth` 轮；`seen` 去重使迭代轮数上限为 `min(maxDepth, |V|-1)`，即使传入超大 `depth` 也必然终止。
  - 返回 `{ nodes: model.nodes.filter(n => seen.has(n.id)).map(映射到视图节点), edges: model.edges.filter(e => seen.has(e.source) && seen.has(e.target)).map(...) }`，顺序遵循 `model` 已确定的顺序，边保留原方向。
- **`listGraphEntities(model)`**：返回 `model.nodes.filter((n) => !n.missing)`（新数组、原顺序）。所有“非占位笔记列表”调用方统一用它。
- **`graphModelsEqual(a, b)`**：`a === b` 先短路返回 `true`；否则比较 `nodes.length` 与 `edges.length`，再按下标逐项比较节点 `id`、`label`、`group`、`missing`、`path` 与 `tags` 数组（长度及逐项字符串），以及边 `source`、`target`。时间复杂度 O(|V|+|E|)、零字符串序列化分配；契约约定输入为 `buildGraph` 产出的规范排序模型（Client `graph.get` 返回的正是这种模型），因此逐项比较等价于内容相等。

### D4 Host 适配、缓存与 `CONTRACT_VERSION` 升级

**`src/shared/contracts.ts`**：
- `import type { GraphModel, GraphModelNode } from '../../../libs/graph/model.ts';`
- 保留 `GraphNodeData` 与 `GraphData` 名字作为类型别名以减少类型 import 扩散：`export type GraphNodeData = GraphModelNode; export type GraphData = GraphModel;`（也可由调用点直接用 `GraphModel`，两者等价）。
- `CONTRACT_VERSION` 改为 `2`。`KbAction` 不增删成员，`KbRequest`/`KbResponse` 信封不变。

**`VaultIndex.getGraph()`（`src/host/foam-kernel.ts`）**：
- 私有缓存字段命名 `private graphModelCache: { revision: number; data: GraphModel } | null = null;`（避开已有的 `this.graph` Foam 实例字段）。`dispose()`（或索引替换分支）无需手工清缓存——`revision` 每次原子索引变更递增，比对 `this.graphModelCache?.revision === this.revision` 即可命中/失效；若存在不增 `revision` 的索引重置路径（如无 vault 时初始化 `notes`），一并把 `this.graphModelCache = null` 放至与 `this.notes = nextNotes` 同一赋值处更稳妥。
- 函数体只做 **Foam/路径 → `GraphBuildInput` 适配**：
  ```ts
  const folderOf = (relPath: string) => (relPath.includes('/') ? relPath.slice(0, relPath.indexOf('/')) : '');
  const nodes: GraphNodeInput[] = [];
  const links: GraphLinkInput[] = [];
  for (const note of this.notes.values()) {
    nodes.push({ id: note.relPath, label: note.title, group: folderOf(note.relPath), tags: note.tags });
    for (const link of note.links) {
      if (link.ambiguousCandidates && link.ambiguousCandidates.length > 1) {
        links.push({ source: note.relPath, ambiguous: true });
        continue;
      }
      if (link.resolvedPath) {
        links.push({ source: note.relPath, target: link.resolvedPath });
        continue;
      }
      let createPath: string;
      try {
        createPath = link.kind === 'markdown'
          ? normalizeRelativeLink(note.relPath, link.target)
          : validateVaultRelativePath(/\.md$/i.test(link.target) ? link.target : `${link.target}.md`);
      } catch {
        // 越界或不合法路径整条不进入图谱构建输入，不产生占位节点或边。
        continue;
      }
      links.push({
        source: note.relPath,
        placeholder: {
          id: `missing:${createPath.toLowerCase()}`,
          label: path.posix.basename(createPath, '.md'),
          group: folderOf(createPath),
          path: createPath,
        },
      });
    }
  }
  return buildGraph({ nodes, links });
  ```
- 上述 `folderOf`、占位 `id`/`label`/`path` 规则与现有 `:624, 634-641` 完全一致（现有测试 `missing:ghost.md` → `label: 'ghost'`、`path: 'ghost.md'` 不变），排序由 `buildGraph` 统一为码元排序后，现有 fixture 的节点顺序 `['a.md', 'd/b.md', 'missing:ghost.md']` 依然成立（`'a' < 'd' < 'm'`）。
- `buildGraph` 从 `../../../libs/graph/model.ts` 导入（**绝不从 `../../../libs/graph/index.ts` 导入**）。
- `src/host/service.ts:224-228` 与 `src/host/routes.ts:70-74` 方法签名/分发不变（`GraphData` 别名已指向 `GraphModel`），`service.graph` 仍透传 `signal` 给 `ensureIndexed(signal)`。
- 测试硬编码版本同步：`test/boot.test.mjs:40`、`test/knowledge-notes.test.mjs:73`、`test/workspace.test.mjs:162` 的 `contractVersion: 1` 改为 `2`，并在路由测试新增 `contractVersion: 1` 返回 `INVALID_INPUT` 的断言。

### D5 Client 全部 `graph` 消费点收口清单

| 文件与位置 | 迁移后做法 |
| --- | --- |
| `src/client/use-notes.ts` | `VaultData.graph: GraphData`（别名已是 `GraphModel`）。`loadData` 的 `setData` 改为函数式更新：`setData((prev) => ({ tree: tree.result.tree, overview: overview.result, graph: graphModelsEqual(prev.graph, graph.result) ? prev.graph : graph.result, trash: trash.result }))`。`return graph.result` 保持不变（`:101` 初始恢复使用返回值，配合 `!n.missing && n.id === last` 判断）。`loadSeqRef` 与 `vid !== vaultRef.current` 检查原样保留，不新增整包 `AbortController`（见 D8）。`graphModelsEqual` 从 `../../../libs/graph/model.ts` 导入。 |
| `src/client/model.ts` | 删除 `GraphFilter`、`folderColors`、`FOLDER_COLORS`、`TAG_COLOR`、`toView`、`VisibleGraph`、`filterGraph`、`localGraph` 及对 `GraphData`/`GraphNodeData` 的相应 import；保留 `resolveLocal`、`linkNameFor`、`buildTagTree`、`flattenFolders`、`ancestorsOf`、`completionAt` 等非画布逻辑。`buildTagTree(notes: ReadonlyArray<{ tags: string[] }>)` 入参天然兼容 `GraphModelNode`（占位节点 `tags: []`）。 |
| `src/client/GraphPage.tsx` | 见 D6 展示部分；筛选与图例用 `filterGraph` 与 `graphGroupColors`，不再从 `./model.ts` 引图谱函数。 |
| `src/client/ContextPanel.tsx` | 见 D6 展示部分；`local` 改调 `libs/graph/model.ts` 的 `localGraph(data.graph, path, depth)`。 |
| `src/client/KnowledgeWorkbench.tsx`（`openGraphNode`，约 `:294-299`）与 `src/client/model.ts` | 在插件 `src/client/model.ts` 增加纯决策函数 `graphNodeAction(id: string, nodes: readonly GraphModelNode[], withMd: (p: string) => string): { kind: 'tag'; tag: string } \| { kind: 'missing'; path: string } \| { kind: 'open'; path: string } \| null`：先判 `id.startsWith(GRAPH_TAG_PREFIX)`（前缀常量从 `libs/graph/model.ts` 导入，返回 `{ kind: 'tag', tag: id.slice(GRAPH_TAG_PREFIX.length) }`），再在 `nodes` 中按 `id` 查找；找不到返回 `null`，`node.missing` 返回 `{ kind: 'missing', path: node.path ?? withMd(node.label) }`，其余返回 `{ kind: 'open', path: node.id }`。组件 `openGraphNode` 只按返回 `kind` 分发到 `searchByTag` / `offerCreate` / `openNote`（保留 `tag:` 分支原行为：`searchByTag` 只切侧栏搜索，不强改 `mainView`）。该函数属于插件动作路由，不放进 `libs/graph`。 |
| `src/client/KnowledgeWorkbench.tsx`（快速打开，约 `:353-357`）与 `src/client/model.ts` | 在插件 `model.ts` 新增纯选择器 `listQuickOpenNotes(graph: GraphModel, query: string)`：内部调用 `libs/graph` 的 `listGraphEntities(graph)`，再 `.filter((n) => n.label.toLowerCase().includes(query) \|\| n.id.toLowerCase().includes(query))`、按 `n.label.toLowerCase().startsWith(query)` 前缀优先排序、`.slice(0, 30)` 返回 `GraphModelNode[]`（排序前已经过 `.filter` 生成新数组，不会原地修改 `data.graph.nodes`）。`KnowledgeWorkbench` 只负责把结果 `.map` 成 `{ id: n.id, label: n.label, hint: n.id, icon: <Icon name="file" size={14} /> }` 以及空结果时的 `新建「…」` 占位项（`:358` 现有分支不变）。 |
| `src/client/NotePane.tsx`（`:55, 105`） | 用 `const entityNodes = useMemo(() => listGraphEntities(data.graph), [data.graph]);` 派生：`const notePaths = entityNodes.map((n) => n.id);`（供 `MarkdownPreview` 的 `notePaths`/`resolveLocal`）与编辑器 `notes={entityNodes.map((n) => ({ path: n.id, title: n.label }))}`（`Editor` props 期望 `{ path, title }`，此处仅做视图 props 字段映射，不再各自判断 `kind`）。需从 `react` 补 `useMemo` import。 |
| `src/client/Sidebar.tsx`（`:104, 142`） | `buildTagTree(notes.data.graph.nodes)` 调用不变；`const version = notes.data.graph;` 保留，但因 `loadData` 已用 `graphModelsEqual` 复用引用，图内容未变时 `version` 引用不变，不再触发 `note.search` 重查；图内容真变（含标签变化）时仍正常触发刷新。 |

自检约束：迁移完成后对 `KnowledgeNotesPlugin/src` 检索 `\.kind === 'note'`、`\.kind !== 'missing'`、`createPath`、`.folder`（在图谱上下文）、`filterGraph`/`localGraph` 从 `./model.ts` 导入，应只剩与图谱无关的 `TreeNode.kind`（如 `Sidebar.tsx:58-61`）或工具结果字段。测试 `test/workspace.test.mjs` 中直接测 `lib.filterGraph` / `lib.localGraph` 的用例改为测 `libs/graph/model.ts` 的**库函数**（传入规范 `GraphModel` fixture），并保留对插件 `model.ts` 非图谱函数（`buildTagTree`、`completionAt`、`resolveLocal` 等）的测试。注意 `test/workspace.test.mjs` 的 esbuild `stdin` 同时打包插件 `model.ts` 与 `libs/graph/model.ts` 时，**必须写 `export * as graphModel from '../libs/graph/model.ts';` 命名空间导出**，不能并列写两个 `export *`（两者都有 `filterGraph`/`localGraph` 同名导出，ESM 星号冲突会把这些名字从命名空间静默排除）。

### D6 展示迁移、`force-graph` 引擎模块与样式注入

1. **客户端专用引擎模块 `KnowledgeNotesPlugin/src/client/graph-engine.ts`**（新建）：
   ```ts
   import ForceGraph from 'force-graph';
   import type { ForceGraphFactory } from '../../../libs/graph/force-graph-types.ts';

   export const createForceGraph: ForceGraphFactory = (el) => new ForceGraph(el);
   ```
   - 模块顶层常量引用永久稳定，避免 `createForceGraph` 引用变化导致销毁重建（README `:97`）。
   - 使用 `new ForceGraph(el)`（README `:98`），不使用也不安装 `react-force-graph-2d`（README `:99`）。
   - 该文件**只被 Client 组件 import**；`scripts/build.mjs` 的 `createClientPurityPlugin` 不拦截 `force-graph`（非 `node:`、非 `foam-core`/`minisearch`、非 `@deepseek-ai/*`），因此 esbuild 会把 `force-graph` 及其依赖直接内联进 `lib/client.js`，由 Client bundle 顶部单一 React external 复用宿主 React。
   - 不从 `ForceGraphView` barrel `index.ts` 引组件以减少 `graph.css` 文本混入，组件统一 `import { ForceGraphView } from '../../../libs/graph/ForceGraphView.tsx';`（`ForceGraphView` 内部只 `import type` 引擎类型，自身不 `import 'force-graph'`，真正的引擎只经 `graph-engine.ts` 进入）。

2. **样式注入 `src/client/index.tsx`**：
   - 把 `import { graphCss } from '../../../libs/graph/styles.ts'` 替换为 `import { forceGraphCss } from '../../../libs/graph/styles.ts'`，第 33 行数组中 `graphCss(UI_SCOPE)` 替换为 `forceGraphCss(UI_SCOPE)`。
   - 令牌依据：`forceGraphCss` 自身不含设计令牌（`libs/graph/styles.ts:9` 注释），但现有数组第一项 `diagramCss(UI_SCOPE)` 内部拼装了 `${tokens}\n${components}\n${diagram}`（`libs/ui/styles.ts:10`），`tokens` 与 `sharedCss` 同源（`:7`），已包含 `--dshx-text`、`--dshx-text-2`、`--dshx-link`、`--dshx-bg` 等全部令牌；故**无需重复注入 `sharedCss`**（避免重复 `tokens`/`components` CSS 文本），保留 `diagramCss` 等其余项不动即可。
   - 作用域：`<UiScope scope={UI_SCOPE}>` 与根节点 `<div className="kb-root" data-dshx={scope}>`（`KnowledgeWorkbench.tsx:562-563`）均已存在，`UI_SCOPE = 'knowledge-notes'`。移除 `graphCss` 是安全的，因为 `force-graph.css:8` 已自行包含 `.dshx-force-graph .dshx-graph-probes` 探针样式，而插件内不再有 `GraphView` 使用 `.dshx-graph`。

3. **`GraphPage.tsx`**：
   - 保留 `LARGE_VAULT = 3000`、`useStored('kb.graph', { showMissing: false, showTags: false, showOrphans: null as boolean | null })`、`showOrphans = options.showOrphans ?? !large` 默认值、三个复选开关、图例结构与底部 `role="status"` 计数（`{visible.nodes.length} 个节点 · {visible.edges.length} 条连接`）。
   - `visible = useMemo(() => filterGraph(graph, { query, showMissing: options.showMissing, showTags: options.showTags, showOrphans }), [graph, query, options.showMissing, options.showTags, showOrphans])`；`colors = useMemo(() => graphGroupColors(graph.nodes), [graph])`（`filterGraph` 未传 `groupColors` 时内部调用同一个 `graphGroupColors(graph.nodes)`，两者输入一致、结果相等；也可把 `colors` 传进 `filterGraph` 的 `groupColors` 并加入 memo 依赖以省一次计算——推荐传 `groupColors: colors`，令 `colors` memo 放在 `visible` memo **之前**并声明进 `visible` 依赖数组）。
   - 全库 JSX（在 `.kb-graph-stage` 内）只渲染一个组件，**删除 `.kb-graph-empty` 外层覆盖 div**：
     ```tsx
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
       emptyText={query.trim() ? '没有匹配的节点' : '还没有可显示的节点。在笔记里写 [[另一篇笔记]] 就会连起来。'}
     />
     ```
   - 过滤输入框 `onKeyDown` 保留 `e.key === 'Enter' && !e.nativeEvent.isComposing && matches[0]` 后 `onOpenNode(matches[0].id)`，前 8 候选按钮 `onClick={() => onOpenNode(n.id)}` 不变。

4. **`ContextPanel.tsx`**：
   - 从 `notes` 解构补 `vaultId`：`const { note, draft, backlinks, data, vaultId } = notes;`；`local = useMemo(() => localGraph(data.graph, path, depth), [data.graph, path, depth])`。
   - `.kb-local-graph` 容器内替换为：
     ```tsx
     <ForceGraphView
       key={`${vaultId ?? 'none'}:${path}`}
       createForceGraph={createForceGraph}
       compact
       directed
       pinOnDrag={false}
       ariaLabel="当前笔记的局部图谱"
       nodes={local.nodes}
       edges={local.edges}
       activeId={path}
       onSelect={onOpenNode}
       emptyText="暂无关联图谱节点"
     />
     ```
   - 为什么加 `key`：`ForceGraphView` 内部 `touched` 在手动平移/缩放后变 `true`（`ForceGraphView.tsx:301, 333, 342, 409, 431`），`update` 只在 `!touched` 时自动 `fit`（`:526`）。不加 `key` 时切换中心笔记若 `touched` 为 true，新中心可能留在视野外。用 `${vaultId}:${path}` 作 `key` 后，切换中心或切库会卸载旧引擎（调用 `pauseAnimation`、`_destructor`、移除 DOM 与事件监听）并创建干净实例围绕新中心 `fit`；同中心下的普通轮询/数据更新 `key` 不变，保留位置和固定状态。
   - `compact` 下 `pinOnDrag={false}` 避免固定状态积累而紧凑模式又隐藏「取消固定」入口。

5. **插件 `src/client/styles.css` 微调**：
   - 删除不再使用的 `.kb-graph-empty { … }`（`:250`）。
   - 保留 `.kb-graph-stage { position: absolute; inset: 0; }` 与 `.kb-local-graph { height: 220px; … }`，两者给子组件提供确定的非零高度（README `:100` 要求父容器明确高度）；给 `.kb-local-graph` 追加 `overflow: hidden;` 使圆角裁剪内部 canvas 外缘，其他样式不动。

### D7 依赖安装落点、许可与版本/产物规则

- **依赖位置与版本**：在 `KnowledgeNotesPlugin` 目录内将 `force-graph` 加入 `dependencies` 并精确锁定 `"1.52.1"`（命令 `npm install --save-exact force-graph@1.52.1`，对齐 README `:35` 的安装方式且不引入 caret 漂移）。备选 `devDependencies`（本插件 `mermaid@11.14.0` 所在位置）经比较未选：两者都会由 esbuild 内联进预编译的 `lib/client.js`、运行时不从 `node_modules` 解析，选 `dependencies` 与手册原命令一致，且 Host `build.mjs` 的 `external` 是显式白名单数组而非按 `dependencies` 自动生成，不会把 `force-graph` 外部化到 Host。
- **npm 操作目录纪律**：根目录无 `package.json`，所有 `npm install` / `npm run build` / `npm run verify` 只在 `KnowledgeNotesPlugin/` 内执行；其他四个插件目录内只允许只读 `npm run check:build`，禁止对它们跑写盘 `npm run build` 或 `npm install`。
- **版本同步顺序**：先把 `KnowledgeNotesPlugin/package.json` 的 `version` 改为 `"0.4.0"`，再执行上述 `npm install --save-exact force-graph@1.52.1`（npm 会同步 lockfile 顶层 `version` 与 `packages[""].version` 及新增依赖树），随后用根 `AGENTS.md` 4.1.6 的扫描脚本验证 `package=0.4.0 / lock=0.4.0 / lockRoot=0.4.0` 三者一致。`engines.dsh`、`engines.node`、`peerDependencies` 与其他 `@deepseek-ai/dsh*` dev 版本本次不动（未升级 DSH 基线，适用 4.1.4 的“未受影响不改”）。`docs/dsh-market-submission.md` 无 `KnowledgeNotesPlugin` 条目（已 grep 确认），不向其硬加条目。
- **许可声明（MIT 合规）**：
  - `force-graph` 为 MIT，且会带入 `d3-*` 等传递依赖。批准后安装完成，在 `KnowledgeNotesPlugin` 内用 `npm ls --omit=dev --all` 与对比安装前后 `package-lock.json` 新增包清单，找出所有随 `lib/client.js` 分发的**新增**依赖，从各自 `node_modules/<pkg>/LICENSE*` / `package.json` 提取版权行与许可证文本。
  - 把这些许可证声明整理追加到 `KnowledgeNotesPlugin/NOTICE`（保留原有 `foam-core`、`minisearch` 内容不删），`NOTICE` 已在 `package.json` `files` 中，发布物会自带。esbuild 默认保留 `/*!` 法律注释在 bundle 末尾，实施期检查 `lib/client.js` 中也含引擎/依赖法律注释；不修改 `LICENSE` 本插件 MIT 正文。
- **重建与产物核对**：
  - `libs/` 改动后只有引用方需要重建。全仓 `src` 检索 `libs/graph` 只有 `KnowledgeNotesPlugin` 引用（且本次仅它消费 `model.ts` / `ForceGraphView`），因此只运行 `KnowledgeNotesPlugin` 的 `npm run build` 重建 `lib/index.js` 与 `lib/client.js`。
  - 其他四个插件不 import `libs/graph`，`index.ts` 新增 `export * from './model.ts'` 不会进入它们的依赖图，源码和 `lib/` 字节完全不变。
  - 文档更新：`libs/README.md` 的 `graph/` 行加入 `model.ts` 纯模型说明；`libs/graph/README.md` 新增「纯数据模型 `model.ts`」小节（列出 API、字段含义、排序与占位/歧义/自环规则，并显著写明 **Host/Node 环境必须从 `libs/graph/model.ts` 子路径导入，不要从含 CSS 的 `index.ts` 导入**）；`KnowledgeNotesPlugin/README.md` 更新「知识图谱」能力描述（`force-graph` 画布、方向箭头、拖动固定与取消固定、过滤与局部邻域规则不变），并新增 `## 0.4.0` 说明小节，明确写出 **BREAKING（内部 RPC）**：`graph.get` 节点字段改为 `label/group/missing/path?`、`CONTRACT_VERSION` 升为 `2`（外部旧 `contractVersion: 1` 调用需升级；Agent `kb_*` 工具不受影响）。

### D8 长任务、取消、错误与资源清理

- **Host 扫描与索引取消**：`graph.get` 沿用 `routes.ts` → `service.graph(vid, request.signal)` → `idx.ensureIndexed(signal)` 的 `AbortSignal` 链路；索引构建已有外部 signal 监听与 `buildAbort` 控制器（`foam-kernel.ts`），本变更不改其并发排队与原子替换语义。`buildGraph` 为纯内存 O(V log V + L log L) 同步计算，不做 IO、不启动 `ctx.jobs` 后台任务；图数据按 `revision` 缓存避免同版本重复 CPU。
- **Client 请求竞态与迟到丢弃**：保留 `use-notes.ts` 的 `loadSeqRef`（每次 `loadData` 自增）与 `vaultRef.current` 双重校验（`:89, 97`），迟到或跨库响应直接 `return null` 不 `setData`。**不额外给整个 `Promise.all` 加共享 `AbortController` 互相中止**：`loadData` 会并发拉 4 个端点，保存后触发的新一轮 `loadData` 若把上一轮 `tree.list`/`note` 相关请求粗暴 abort，容易引入非预期 `CANCELLED` 拒绝分支；现有序号丢弃已满足 spec「迟到响应不写入」，Host 侧请求仍在 `request.signal` 断开时可被取消。
- **错误兜底**：`graph.get` 失败走现有 `loadData` `catch` → `setLoadError` → 顶部 `Notice`（`KnowledgeWorkbench.tsx:564-568`），不会把异常抛进 React render；引擎层异常由 `ForceGraphView` 内部 try/catch 捕获（`ForceGraphView.tsx:588-599, 610-616`），在对应画布区域渲染 `${errorText ?? '图谱引擎不可用'}：…` 纯文本（可用默认 `errorText` 或传中文插件语境默认值即可，不修改公共组件）。
- **组件卸载清理**：`ForceGraphView` 卸载/换 `key`/`createForceGraph` 变化时执行 `controller.dispose()`（`pauseAnimation`、`_destructor`、清 tween 定时器、移除 host/window 监听、断开 `ResizeObserver`、`mount.replaceChildren()`、`mount.remove()`）。`GraphPage` 切回笔记视图时随 `mainView` 条件渲染自然卸载，无游离 canvas 或动画帧循环。`force-graph` 注入的两条全局 `<style>` 按公共库设计保留在 `document.head`，不自行手写删除（避免破坏同页其他使用 `force-graph` 的实例）。

### D9 配置项与本地偏好

- **Cordis / Bundle 配置**：`src/host/config.ts` Schema 与 `KnowledgeNotesConfig` 字段全部不变，`cordis.patch.yml` 内容不变，`agentWriteEnabled: true`、`ignoreGlobs`、`maxNoteBytes: 2097152`、`autoSaveDelayMs: 800`、`pollIntervalMs: 1500` 原样保留。不新增图谱专用 Cordis 配置项。
- **Host 持久化偏好**：`UserPreferences`（`storageDomain` 领域 schema）不新增字段、不做 storage migration。图谱纯数据仍由磁盘 Markdown 索引派生。
- **浏览器 `localStorage`（经 `libs/ui/use-stored.ts` 的 `useStored`）**：
  - `kb.graph`：结构 `{ showMissing: boolean, showTags: boolean, showOrphans: boolean | null }` 与现有存储 JSON 完全兼容（无需迁移键名或清用户旧值）；`showOrphans === null` 时按 `graph.nodes.length > 3000` 决定默认显示/隐藏孤立点。
  - `kb.localDepth`：取值 `'1' | '2'` 对应的数字 `1 | 2` 不变。
  - 过滤框 `query` 仍是 `useState('')` 临时状态，不持久化（与现状一致）。

### D10 插件目录、Bundle、外部/本地服务与工具面（仓库设计规则专项）

- **插件目录与 bundle 形态**：`KnowledgeNotesPlugin/` 目录位置与名称不变（本轮不迁 monorepo）；`package.json` 的 `name: "dsh-knowledge-notes-plugin"`、`main: "./lib/index.js"`、`exports`、`files`（已含 `NOTICE`）、`dsh.bundle.patch: "./cordis.patch.yml"`、`dsh.client`（`platform: "web"`, `immediately: true` 与两个 inject 项）均不改；Host `src/host/index.ts` 的 `inject = ['tools', 'storageDomain']` 与 Client `src/client/index.tsx` 的 `inject = ['slots']` 不变；产物仍是 ESM Host bundle + `window.__ModuleLoader__.load({ id: "dsh-knowledge-notes-plugin", … })` CJS Client bundle，无第二份 React。
- **外部/本地服务客户端边界**：本变更不接任何外部 HTTP/WebSocket 服务、不接本地第三方服务进程、不引入 ComfyUI / motion-anything 运行时或 Studio，也不修改 Electron 主进程。文件读取完全在插件 Host 进程内通过既有 `VaultFs` / `DshFsLike` 与 `foam-core` 索引完成，范围限定在已登记知识库根目录内并遵守 `ignoreGlobs`（含强制排除 `.foam/**`、`.obsidian/**`、`.git/**`、`node_modules/**`）、符号链接与 `maxNoteBytes` 既有规则。Client 只通过同源 `fetch` 调自身既有 `API_PATH = '/api/knowledge-notes'`。
- **工具面（Agent 工具与 UI slot）**：
  - 智能体工具保持现有 7 个：`kb_list`、`kb_search`、`kb_read`、`kb_backlinks`（只读）与 `kb_create`、`kb_append`、`kb_update`（写，`agentWriteEnabled` 控制注册，`tools/pre-execute` 审批钩子保持 `ask`）。**不新增 `kb_graph` 或任何图谱工具**，不改变 `tools.ts` 任何 schema 或 `src/host/index.ts` 的 `registerKnowledgeTools` 调用。
  - 内部 RPC `KbAction` 联合类型不变（复用 `'graph.get'`，不新增 action 名）；仅 `'graph.get'` 成功响应的 `result.nodes` 元素结构升级并配合 `CONTRACT_VERSION = 2` 版本门。
  - 不新增 `tool.call.toolview`、slot 或 `presentCall`/`presentResult` 展示卡；面板入口 `PANEL_KEY = 'knowledge-notes'`、`PANEL_LABEL = '笔记'`、图标、`order` 与侧栏 ribbon 均不变。
- **DSH API 真实性**：本设计只使用仓库现有代码已在用的 API（`ctx.get('fs')` / `ctx.get('directoryPicker')` 可选读取、`connection.fetch.register` 路由、`ctx.storageDomain`、`ctx.tools.register`、`ctx.effect`、`window.__ModuleLoader__`），不自造 `ctx.fs`、`uiWorkspace.pickDirectory` 等旧提案中未证实接口。

## Risks / Trade-offs

- **[Risk] Host 误从 `libs/graph/index.ts` 引模型导致 CSS/React 混入 Host 包** → 规范与任务双重限定 Host 只 `import { buildGraph } from '../../../libs/graph/model.ts'`；测试用 `platform: 'node'` 且无 `.css` loader 的 esbuild 打包入口并断言产物无 React/CSS/引擎代码；`check:bundle` 继续拦截 Host import React。
- **[Risk] `graph.get` 字段改名漏改某个非画布消费点（标签树、快速打开、补全、预览路径匹配）** → D5 表已穷举 grep 到的全部 `data.graph` / `GraphNodeData` 字段读取点；`tsc --noEmit` strict 编译会因 `title/kind/folder/createPath` 不存在而报错兜底；补 UI/模型层测试覆盖快速打开排除占位、标签树计数不变与 `openGraphNode` 三分支。
- **[Risk] `CONTRACT_VERSION` 升 2 后，已打开的旧面板标签页请求被 Host 拒绝** → 这是版本门的设计目的（比静默读到字段错位的数据更安全）；用户升级插件后需刷新面板或重启 DSH 使新旧 `client.js`/`index.js` 配对。README `0.4.0` 小节明确写出升级后需重载面板/重启宿主。
- **[Risk] 全库开启 `pinOnDrag` 后单击打开笔记离开图谱页，返回全库时位置与固定不跨页面驻留** → 这是现有 `GraphView` 在 `mainView` 条件渲染下的既有生命周期（组件卸载即销毁布局），本变更明确不扩大承诺；固定用于**停留在图谱页内整理排布**，跨次进入持久化坐标留给后续独立 change。
- **[Risk] `localGraph` 通过 `key` 重建导致同中心切换 1/2 层深度时如何处理** → `key` 只含 `${vaultId}:${path}`，**不含 `depth`**，所以在同一中心切换「1 层 / 2 层」只改 `nodes/edges`、不重建引擎（`>80%` 保留时增量布局并按 id 保留坐标）；只有切换中心笔记或切库才重建以重新居中。这是有意的取舍。
- **[Risk] `force-graph` 全局 `<style>` 无作用域且卸载残留** → 其两条规则只匹配 `.force-graph-container` 与 `.float-tooltip-kap`，本插件其他 DOM 与其他插件面板不使用这些类名；实施期在真实浏览器检查注入样式文本的 selector 列表并用 computedStyle 快照对比其他面板无变化。若未来其他插件也引入 `force-graph`，该类样式幂等且类名自有。
- **[Risk] Client `lib/client.js` 体积增长** → `force-graph` + d3 依赖在 minify 后会增加一定体积（参考前置适配层单独压缩约 12.7KB + 引擎本体与 d3 依赖，实施时实测记录，不预设未验证数字）；由于它已内联为单文件、运行时无额外网络请求，接受该体积换取成熟力导交互；若实测体积或加载时间异常，如实记录并告知用户，不私自改 WebGL 方案。
- **[Risk] `graphModelsEqual` 对非规范排序的调用方输入不判“集合相等”** → 该函数契约明确比较**序列逐项内容**，而所有生产路径（Host `buildGraph`）都输出码元排序的数组，因此生产调用满足前提；单测覆盖顺序不同的非规范输入不强制视为相等。
- **[Risk] 工作区已有大量未提交修改与未跟踪目录（含 `libs/`、`KnowledgeNotesPlugin` 多个文件）** → 实施前先把将改动的具体文件**复制备份到仓库外临时目录**并记录 SHA-256 清单；全程禁止 `git restore`、`git checkout --`、`git clean`、`git stash` 等破坏性命令；回滚从备份文件还原而非从 git HEAD 覆盖（避免抹掉前序未提交工作）；若实施中发现目标文件出现非本任务的外部并发修改，暂停并向用户说明。

## Migration Plan

1. **提案阶段（当前，已完成范围内操作）**：只创建 `openspec/changes/migrate-notes-graph-to-libs-graph/` 下的提案产物；不碰 `libs/`、任何插件目录、`docs/`、`thirdparty/`。用户明确批准本 change 后才开始下面步骤。
2. **实施前快照与基线**：
   - 在仓库外临时目录（如 `mktemp -d /tmp/notes-graph-mig.XXXXXX`）保存备份清单：
     - `libs/graph/` 全部现有文件与 `libs/README.md`；
     - `KnowledgeNotesPlugin/` 的 `src/`、`scripts/`、`test/`、`package.json`、`package-lock.json`、`NOTICE`、`README.md`、`cordis.patch.yml`、`lib/index.js`、`lib/client.js`；
     - 其余四个插件的 `lib/index.js`、`lib/client.js`（或各插件实际 `files` 对应 `lib/*.js`）SHA-256。
   - 记录当前 `git status --short`（仅存档到临时目录，不提交）；在 `KnowledgeNotesPlugin` 跑 `npm run typecheck && npm run check:build && npm run check:bundle && npm test` 记录基线（提案阶段实测 `check:build` 与 28 个测试已绿）；在其余四个插件各跑只读 `npm run check:build` 记录基线通过/失败状态。记录 `docs/how-to-build-a-dsh-plugin.md` SHA-256（当前 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded`）与 `libs/graph/GraphView.tsx` 等受保护文件哈希。
3. **自底向上实施**：
   - 第一步：`libs/graph/model.ts` + `index.ts` 一行导出 + 纯模型测试，先独立通过（此时不改插件代码也能单测）。
   - 第二步：`contracts.ts` 类型别名与 `CONTRACT_VERSION = 2`、Host `getGraph` 适配与缓存、Host 测试与 3 处测试版本号更新。
   - 第三步：Client 非画布消费点与 `use-notes` `graphModelsEqual` 引用复用、移除 `model.ts` 旧图谱函数（跑 `tsc` 检查引用完整性）。
   - 第四步：`package.json` version 改 `0.4.0` → 插件内 `npm install --save-exact force-graph@1.52.1` → 新增 `graph-engine.ts`、替换 `GraphPage`/`ContextPanel`/`index.tsx`/`styles.css` → 追加 `NOTICE` → 更新 README 文档。
   - 第五步：只在 `KnowledgeNotesPlugin` 跑 `npm run build` 生成新 `lib/`。
4. **部署/升级方式**：已安装旧版的用户在 DeepSeek Harness 桌面 App「设置 → 插件」更新本地目录 `KnowledgeNotesPlugin`，或测试 profile 用 `dsh plugin --profile <profile> add ./KnowledgeNotesPlugin` 更新；更新后刷新「笔记」面板或重启宿主，确保新 `client.js` 与新 Host 一起生效。
5. **回滚策略**（必须批准实施后才涉及）：
   - 若验收失败需回滚：用第 2 步临时目录里的**逐文件备份**还原本变更改过的 `libs/graph/index.ts`（或删除新增的 `model.ts`）、`libs` 两份 README、`KnowledgeNotesPlugin` 被改的源码/manifest/lockfile/NOTICE/README/`lib`，并恢复原有 `package.json` 依赖（在插件目录 `npm install` 按还原后的 `package.json` 同步 lockfile 或直接还原备份的 lockfile + `npm ci`），再运行一次该插件 `npm run build` 确认 `lib/` 与备份一致；最后重新安装/启用原 `0.3.0` 插件包。
   - **禁止用 `git checkout` / `git reset` 回滚**，因为相关文件在实施前就带有用户的未提交改动。

## 分阶段验收

每阶段未通过不得进入下一阶段或声称完成；所有临时构建/浏览器验证脚本放在仓库外临时目录（仓库内测试文件除外），结束后清理测试自己创建的临时文件。

### 阶段 1：纯模型与双端导入边界

- 单测覆盖 `buildGraph`（排列置换一致性、冻结输入不改写、`tags` 去重排序、重复/双向/自环/悬空源/越界经 Host 映射后不成边、占位合并与真实节点优先、`ambiguous` 跳过）、`graphGroupColors` 与 `filterGraph`（8 色与空 group、标签色与 `GRAPH_TAG_PREFIX`、大小写/空白 query、三开关与标签边后孤立判定）、`localGraph`（1/2 层、无向可达但保留有向边、中心缺失返回空、负数/小数/NaN 深度规整）、`listGraphEntities`、`graphModelsEqual`（`path`/`tags` 差异敏感）。
- 用 esbuild `platform: 'node'`、无 `.css` loader 打包一个只 `import { buildGraph } from '<abs>/libs/graph/model.ts'` 的虚拟入口：打包成功且产物无 `react`、`.css`、`force-graph`、npm 包引用；运行时 Node `import` 直接调用成功。
- 打包 `libs/graph/index.ts`（Client 模式 external react，且显式配置 `loader: { '.css': 'text' }` 并选取 `.js` 后缀的 `outputFiles` 产物导入执行）验证 `model.ts` 导出与 `GraphView`、`ForceGraphView`、`graphCss`、`forceGraphCss` 均存在且无重复导出冲突；`graphCss('knowledge-notes')` 输出与基线备份逐字节相同（SHA-256 一致），`GraphView.tsx`/`layout.ts`/`graph.css`/`ForceGraphView.tsx`/`force-graph-data.ts`/`force-graph.css` 哈希与实施前一致。Node 子路径 `model.ts` 打包（不配 `.css` loader、`write: false`）断言 `outputFiles.length === 1` 且为 `.js`，以此机械证明无外置 CSS 文件产生。

### 阶段 2：类型、Host 契约与标准 verify

- 在 `KnowledgeNotesPlugin` 依次通过：`npm run typecheck`、`npm run build`、`npm run verify`（内含 `typecheck`、`check:build`、`check:bundle`、`node --test test/*.test.mjs`）。
- Host 行为断言（`workspace.test.mjs` / `knowledge-notes.test.mjs` / `boot.test.mjs`）：`graph.get` 返回规范节点（无 `title/kind/folder/createPath` 键），`path` 正确，图片语法与外链不成节点/边，越界 `../` 链接不成占位；同一 `revision` 两次 `service.graph`/`getGraph` 复用同一模型对象；`contractVersion: 2` 成功、`contractVersion: 1` 返回 `INVALID_INPUT`；只注册 `/api/knowledge-notes` 与原 7 个工具、写工具仍走 `ask` 审批；`cordis.patch.yml` 未变。
- 静态扫描：`KnowledgeNotesPlugin/src` 无 `GraphView` 导入或 `<GraphView` JSX；`force-graph` 字面 import 只出现在 `src/client/graph-engine.ts`；`src/host` 与 `src/shared` 无 `force-graph`；Host `lib/index.js` 无 `require("react")`/`from "react"`、`.css` import 或 `force-graph` 引擎代码；Client `lib/client.js` 含 ModuleLoader 包装、不含第二份 React 内部标记、`graphCss` 未再注入而 `forceGraphCss` 规则全部位于 `:where([data-dshx="knowledge-notes"])` 下。

### 阶段 3：组件生命周期与真实 `force-graph` 浏览器验证

- **组件层（JSDOM + React 19 + 受控模拟引擎，放插件测试文件或临时测试脚本）**：
  - 多次 re-render（包括更换 `onSelect` 闭包引用、`activeId` 改变、深/浅主题切换）时 `createForceGraph` 调用次数为 1（`key` 不变时）；数据签名未变时模拟引擎 `graphData` 不被重新设置。
  - `ContextPanel` 同中心切 `1 层 ↔ 2 层`（`key` 不变）不重建引擎；切换中心路径后旧实例 `pauseAnimation`/`_destructor` 被调用且挂载 DOM 被清空、新实例围绕新中心创建。
  - 全库空数据/无匹配只存在 1 条 `.dshx-force-graph-message.is-empty` 文本且 `.kb-graph-empty` 数量为 0；工厂抛错时显示错误文字且外层编辑器/大纲占位仍渲染。
  - `useNotes`/`loadData` 层验证 `graphModelsEqual` 复用 `graph` 引用，导致以 `data.graph` 为依赖的搜索 effect 在图内容不变时不重跑（可用受控 `callKb` 替身 + React 测试组件断言请求次数）。
- **真实 `force-graph@1.52.1`（仓库外临时目录，Playwright 驱动无头 Chrome；本机前置适配层已用该方式跑通）**：
  - 直接挂载使用 `KnowledgeNotesPlugin` 同款 `createForceGraph` 与 props 的 `ForceGraphView`（或挂载打包后的 `GraphPage`），验证：目标端箭头绘制、节点颜色与图例色板一致、悬停非邻居 alpha 下降、单击节点触发 `onSelect`、拖动后固定并点「取消固定」释放且引擎未重建、缩放三按钮、`insetLeft` 让位、键盘方向键/`+`/`-`/`0`、深色切换后颜色变化且坐标/视角不变、`page.emulateMedia({ reducedMotion: 'reduce' })` 下直接稳定、卸载后无残留 `.force-graph-container` DOM 与活动动画帧。
  - 读取 `document.head` 新增 `<style>` 内容，确认仅包含 `.force-graph-container` 与 `.float-tooltip-kap` 选择器；放置一个模拟其他插件面板的普通 DOM，对比打开图谱前后其 `getComputedStyle` 关键属性无变化。

### 阶段 4：许可、版本、跨插件与受保护文件核对

- 运行根 `AGENTS.md` 4.1.6 版本扫描脚本，确认所有声明 `dsh.bundle` 插件版本与各自 lockfile 一致；其中 `KnowledgeNotesPlugin` 三处均为 `0.4.0`，其余插件版本号与实施前相同。
- `NOTICE` 含 `force-graph@1.52.1` 及本次新增分发依赖的版权与许可文本，`package.json` `files` 仍包含 `NOTICE`；README 与 `libs` 文档已按 D7 更新。
- 四个未接入插件：`lib/` 全部产物文件 SHA-256 与实施前快照一致，源码/`package.json`/lockfile 未被本任务触碰，只读 `npm run check:build` 结果与实施前基线一致（若基线本身因用户并行改动失败，如实记录基线失败原文，证明不是本变更引入）。
- `docs/how-to-build-a-dsh-plugin.md` SHA-256 仍为 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded`；`thirdparty/` 无改动；无 `.env` 或密钥写入。
- 运行 `openspec validate migrate-notes-graph-to-libs-graph --strict` 通过；运行 `openspec validate --all --strict` 检查仓库整体（若其他未归档 change 有既有失败，逐项区分记录，不代改其他 change）。

### 阶段 5：真实 DSH 人工验收（不可由单测或临时浏览器代替）

- 在独立测试 profile（桌面 App 的 `desktop` profile 由 Electron 独占，按 `AGENTS.md` 第 4 节使用自定义 profile 或在桌面测试配置「设置 → 插件」安装）安装更新后的 `./KnowledgeNotesPlugin` 并重载面板，人工逐项走查并记录结果：
  1. 全库图谱：方向箭头、分组色与图例一致、过滤输入与三个开关、无匹配单一空态、拖动节点固定与「取消固定」、点击普通节点打开并返回笔记视图、开启「未创建」点击占位弹应用内确认后新建、点击标签节点打开标签搜索。
  2. 右栏局部图谱：1/2 层切换不重建画布、手动平移局部图后切换到另一篇笔记能重新居中、点击邻居打开对应笔记、出链/反链/大纲/标签区正常。
  3. 读取收口：侧栏标签树计数与快速打开、`[[` 补全候选与迁移前一致且不含未创建占位；只新建空文件夹时搜索结果不闪动重查；外部编辑器改链接后聚焦/同步使图谱更新。
  4. 主题、性能与共存：深/浅主题切换不重排；后台轮询不重置手动视角；系统减少动态效果下立即可用；切换其他插件面板后返回，双方样式无串扰；关闭再打开图谱多次后 DevTools 中无残留画布 DOM 或持续 CPU 占用。
- 上述人工验收完成且用户明确确认验收、要求归档之前，本 change 的 tasks 保持人工项未勾选、不执行 `openspec archive`。
- 后续归档顺序（写入 `tasks.md` Workflow follow-up）：先归档 `add-notes-knowledge-graph`（11/11 已完成）以及建议先归档的 `add-libs-force-graph-adapter`（15/15 已完成），再归档本变更；归档后检查 `openspec/specs/notes-knowledge-graph/spec.md` 同时含前置 4 条与本变更 5 条要求、无同名 Requirement，且新 capability `libs-graph-model` 已生成。

## Open Questions

无影响 spec、方案或任务拆分的未决问题。原始路径歧义（`WechatArticlePlugin` vs `KnowledgeNotesPlugin`）、展示组件（`ForceGraphView`）与「读取」落地口径（纯图逻辑下沉）均已在 2026-12-29 由用户逐项确认。实施期唯一如实留待实测记录、且不预先声称通过的事项是 `force-graph` 在本插件完整面板内的真实浏览器表现与体积增量（已在 Risks 与分阶段验收中规定测量与处置方式）。
