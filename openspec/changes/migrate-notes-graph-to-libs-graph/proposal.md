# Proposal

## 原始需求与用户决定（2026-12-29）

> 现在要将 /Volumes/my/github/SimpleDSHPlugins/WechatArticlePlugin 的知识图谱展示全部改为：libs/graph，其中这里有使用方法，将知识图谱的展示和读取全部改为 libs/graph 库，先详细分析，然后给出 openspec

只读核查与用户逐项确认后，范围按以下三项决定收敛（本变更据此覆盖原消息中的目录字面写法）：

1. **目标插件改为 `KnowledgeNotesPlugin`**：`WechatArticlePlugin` 实测不存在知识图谱或图谱读取链路（`src/shared/contracts.ts:176-194` 的 `WxAction` 无 `graph.*`；Host 仅有 `wechat_article_themes`、`wechat_article_check`、`wechat_article_convert` 三个工具；测试里的 `graph TD` 是文章 Mermaid 流程图源码）。仓库内唯一已有知识图谱的是 `KnowledgeNotesPlugin`，且前一个变更 `add-libs-force-graph-adapter` 的原始需求正是围绕 `KnowledgeNotesPlugin` 的知识图谱展开。
2. **展示统一改为 `ForceGraphView`**：按 `libs/graph/README.md` 使用手册，由使用方插件安装 `force-graph@1.52.1`、在模块顶层提供稳定的 `createForceGraph` 工厂并注入 `forceGraphCss(scope)`；不再由 `KnowledgeNotesPlugin` 渲染 `GraphView`。
3. **「读取」按纯图逻辑下沉落地**：在 `libs/graph` 新增零运行时依赖的纯图谱模型函数（由已解析的文档与链接构建图、规范化、视图映射与分组配色、筛选/标签合成/孤立点处理、局部邻域 BFS、非占位节点选择、模型相等性比较）；文件 IO、Foam 索引与链接解析、路径边界校验、HTTP RPC 留在插件侧，`libs/` 仍不依赖 `node:` 模块或其他 npm 包。

本阶段只写 OpenSpec 提案。未经用户对**本变更**明确批准，不修改 `libs/` 与任何插件源码、不安装依赖、不重建 `lib/`、不 `git commit` / `push`、不归档任何 change。

## Why

`KnowledgeNotesPlugin` 当前虽然已经在两块画布上使用 `libs/graph` 的 `GraphView`（`src/client/GraphPage.tsx:33`、`src/client/ContextPanel.tsx:36`），但图谱的“读取与组织”是分裂的：

- Host `VaultIndex.getGraph()`（`src/host/foam-kernel.ts:620-649`）自行拼装节点、`missing:` 占位、去重边与排序，且正式笔记用 `localeCompare` 排序、占位节点按插入顺序追加，输出顺序口径不一致。
- Client `src/client/model.ts:74-144` 自研 `folderColors`、`filterGraph`、`localGraph`；`KnowledgeWorkbench.tsx`、`NotePane.tsx`、`Sidebar.tsx` 又分别手写 `n.kind === 'note'` / `n.kind === 'missing'` 来消费 `data.graph.nodes`，共用同一数据却各自解释字段。
- `use-notes.ts` 的 `loadData` 每次返回新拉取的 `graph` 对象都会替换 `data.graph` 引用（`src/client/use-notes.ts:99`），而 `Sidebar.tsx:104` 用 `notes.data.graph` 的对象身份作为 `note.search` 副作用依赖；图谱数据一旦原地全量替换，画布 memo、局部图 memo 和标签/搜索副作用都会被连带触发。
- `add-libs-force-graph-adapter` 已在 `libs/graph/` 交付 `ForceGraphView` 与 `forceGraphCss`，并在其 Non-Goals 中明确「插件接入由用户之后另行决定并编写 OpenSpec」。现在正是把该能力接入 `KnowledgeNotesPlugin`、并借纯模型收口图谱读取组织逻辑的时机。

### 已证实能力与待核实项

- **已由源码/本地文档证实**：`KnowledgeNotesPlugin` 使用单一路由 `POST /api/knowledge-notes` 与 action 分发（`src/host/routes.ts`），`graph.get` 已存在；Host 通过 `ensureIndexed(signal)` 支持取消信号；`libs/` 通过相对路径 import 由各插件 esbuild 内联，`KnowledgeNotesPlugin` 的 Client 构建支持 `.css: text` 并外置 React（`scripts/build.mjs:54-70`）；`ForceGraphView` 支持 `createForceGraph`、`directed`、`pinOnDrag`、`compact`、`insetLeft`、`emptyText`、`errorText` 等属性，且 `force-graph` 在模块加载时访问 `window`（`libs/graph/README.md:97-101`）。
- **实施前/实施期需实测、当前不作已完成声称**：`force-graph@1.52.1` 装入 `KnowledgeNotesPlugin` 后的类型兼容、内联后 `lib/client.js` 体积与真实浏览器表现、与插件内 Mermaid 等其他库共存时的样式隔离、全局 `.force-graph-container` / `.float-tooltip-kap` 样式对同宿主其他面板的影响，以及本插件画布在真实 DSH 桌面/CLI 宿主中的点击、固定、缩放与减少动态效果表现。

## What Changes

- **新增 `libs/graph` 纯模型模块 `model.ts`**：提供规范图模型类型（节点 `id`、`label`、`group`、`tags`、`missing`、可选 `path`，边 `source` → `target`）与纯函数：
  - `buildGraph`：从已存在节点与带解析结果的链接输入构建图（占位节点去重与真实节点优先、歧义链接跳过、自环与悬空端点过滤、按有序端点对去重边、按确定性的码元顺序统一排序节点与边）。
  - `graphGroupColors` 与默认色板/标签色常量：保留现有 8 组分组色与 `#2f9e6b` 标签色，图例与画布颜色同源。
  - `filterGraph`：输出 `GraphViewNode[]` / `GraphViewEdge[]`，支持标题/路径（`label`/`id`）子串过滤与未创建、标签、孤立节点开关，标签节点 ID 使用统一 `tag:` 前缀常量。
  - `localGraph`：以中心节点做无向 BFS 邻域（深度规整为非负整数），返回视图数据；中心不在图中时返回空节点与空边。
  - `listGraphEntities` 与 `graphModelsEqual`：非占位节点选择器（供快速打开、补全等共用）与按节点/边完整内容逐项比较的相等函数（供保留 Client `graph` 引用）。
  - 纯模型文件只使用 `import type` 引用 `GraphView.tsx` 的类型，运行时不 import React、CSS、`node:` 或其他 npm 包；通过子路径 `libs/graph/model.ts` 供 Host 安全导入，同时从 `libs/graph/index.ts` 桶入口补导出。
- **Host 建图与读取契约收口**：
  - `VaultIndex.getGraph()` 保留 Foam 链接解析结果、`ambiguousCandidates` 歧义判定、`normalizeRelativeLink` / `validateVaultRelativePath` 路径规范化与越界拒绝、`missing:${createPath.toLowerCase()}` 占位 ID 与顶层目录 `group` 提取，把节点/边组装与去重排序委托给 `buildGraph`，并按 `revision` 缓存结果。
  - `graph.get` 的 `result` 改为返回上述规范 `GraphModel`（节点字段为 `label` / `group` / `missing` / `path?`，取代 `title` / `folder` / `kind` / `createPath`）。**BREAKING（插件内部 Host↔Client RPC 契约）**：`CONTRACT_VERSION` 从 `1` 升为 `2`，`contractVersion: 1` 请求继续被路由拒绝为 `INVALID_INPUT`；同版本打包的 Client 同步改用 `CONTRACT_VERSION`。
  - 保持 `/api/knowledge-notes` 路径、`KbRequest`/`KbResponse` 外层信封、storage domain 结构与 7 个 `kb_*` 智能体工具名称、参数与审批策略不变。
- **Client 读取与全部 `graph` 消费点收口**：
  - `src/client/model.ts` 移除自研 `filterGraph`、`localGraph`、`folderColors` 等图谱逻辑（保留 `buildTagTree`、补全、本地链接解析等非图谱或辅助函数）。
  - `loadData` 请求结果使用规范 `GraphModel`，并用 `graphModelsEqual` 在内容未变时复用上一份 `graph` 引用，避免 `Sidebar` 搜索副作用与画布 memo 空转；保留 `loadSeqRef` 与 `vaultRef` 迟到结果丢弃保护。
  - `GraphPage`、`ContextPanel`、`KnowledgeWorkbench`（`openGraphNode`、快速打开）、`NotePane`（`notePaths`、编辑器补全候选）、`Sidebar`（标签树）及初始恢复上次打开笔记逻辑统一适配规范字段与 `libs/graph` 选择器/常量。
- **全库与局部展示统一改用 `ForceGraphView`**：
  - 新增客户端专用引擎模块（如 `src/client/graph-engine.ts`），集中 `import ForceGraph from 'force-graph'` 并在模块顶层导出唯一的 `createForceGraph: ForceGraphFactory = (el) => new ForceGraph(el)`；严禁在 Host/shared/工具模块引用 `force-graph`，严禁使用 `react-force-graph-2d`。
  - `GraphPage.tsx` 与 `ContextPanel.tsx` 全部改渲染 `ForceGraphView`，插件 `src/` 不再 import 或渲染 `GraphView`。
  - `src/client/index.tsx` 注入 `forceGraphCss(UI_SCOPE)` 替换不再使用的 `graphCss(UI_SCOPE)`；`diagramCss(UI_SCOPE)` 已包含 `tokens.css`（与 `sharedCss` 同源令牌），作用域 `data-dshx="knowledge-notes"` 与 `<UiScope>` 保持现状。
  - 全库图谱开启 `directed` 与 `pinOnDrag`，保留 `insetLeft={232}` 与左侧过滤面板，空态文案改由 `ForceGraphView` 的 `emptyText` 单一呈现（移除外层重复的 `.kb-graph-empty` 覆盖层）；局部图谱使用 `compact`、`directed`、`pinOnDrag={false}`，并以 `${vaultId}:${path}` 作为 `key`，使用户手动平移过局部图后切换中心笔记也能重新居中显示新中心。
  - 单击节点行为保持既有用户路径：普通笔记节点打开该笔记并切换回笔记主视图（按现有 `mainView` 条件渲染规则卸载图谱组件）；`missing` 占位节点经应用内确认后新建对应 `path`；`tag:` 节点搜索该标签。全库 `pinOnDrag` 的固定状态在停留在图谱页内有效，解除固定的确定性验收路径为右下角出现的「取消固定」按钮（不把会被单击打开打断的「双击已固定节点」作为本插件验收路径）。
  - 分组色板、图例、过滤开关及其 `localStorage` 键 `kb.graph`、局部深度键 `kb.localDepth` 与默认值保持兼容；图谱偏好不写入知识库或 Host 配置。
- **版本、依赖、许可与文档**：
  - `KnowledgeNotesPlugin` 版本 `0.3.0` → `0.4.0`（新增用户可见行为扩展，且按根 `AGENTS.md` 4.1.2 对 0.x 破坏性内部契约变更升 MINOR 并在 README 明示），同步 `package.json`、`package-lock.json` 顶层 `version` 与 `packages[""].version`。
  - 在 `KnowledgeNotesPlugin` 安装并精确锁定 `force-graph@1.52.1`（对齐 `libs/graph/README.md` 已验证版本），同步 lockfile，将其内联进 `lib/client.js`；在已随 `files` 发布的 `NOTICE` 中补充 `force-graph` 及随包分发依赖的许可证声明。
  - 更新 `libs/README.md`、`libs/graph/README.md` 登记纯模型 API 与纯子路径导入约束；更新 `KnowledgeNotesPlugin/README.md` 的图谱说明、`0.4.0` 变更与 `graph.get` 契约/`CONTRACT_VERSION` 变更说明。

## Non-Goals（明确不做）

- 不修改 `WechatArticlePlugin` 的任何源码、配置、依赖、版本或 `lib/` 产物；不把文章内 Mermaid 图表（含 `graph TD` 流程图）替换成知识图谱。
- 不删除或改变 `libs/graph/GraphView.tsx`、`layout.ts`、`graph.css`、`graphCss(scope)`、`ForceGraphView.tsx`、`force-graph-data.ts`、`force-graph-types.ts`、`force-graph.css`、`forceGraphCss(scope)` 的既有行为与导出签名。若实施中实测发现 `ForceGraphView` 存在阻塞缺陷，先停止并回报用户决定是否另开公共库修复 change，不在本变更中顺手改写公共画布。
- 不把 `node:fs`、目录扫描、`foam-core` 解析、HTTP RPC、React 组件或 `force-graph` 引擎放进 `libs/` 或 `libs/graph/model.ts`；不在 `libs/` 目录安装 npm 依赖。
- 不新增 HTTP 路由路径、Host 服务 `inject`、智能体工具或修改现有 7 个 `kb_*` 工具契约与审批门槛；不修改 `cordis.patch.yml` 的 `agentWriteEnabled`、`ignoreGlobs`、`maxNoteBytes`、`autoSaveDelayMs`、`pollIntervalMs` 等配置项。
- 不做图谱拖拽连线建链、3D/WebGL 渲染、DAG/层级专用布局或数万节点 WebGL 方案；不改变链接方向语义以外的 Foam 链接解析规则与歧义处理规则。
- 不在未获本变更批准前实施任何业务代码或依赖安装；不代为归档 `add-notes-knowledge-graph`、`add-libs-force-graph-adapter` 或其他活动 change；不执行 `git commit` / `push`。

## Capabilities

### New Capabilities

- `libs-graph-model`：`libs/graph` 中不依赖 DOM、Node 或第三方包的纯图谱数据模型，覆盖建图规范化、确定性排序、视图映射与配色、过滤/标签/孤立点、局部邻域、非占位节点选择与相等性比较，以及 Host/Client 均可安全按子路径导入的边界。
- `notes-knowledge-graph`：`KnowledgeNotesPlugin` 知识图谱的统一 `GraphModel` 读取契约、Host 与 Client 各消费点收口、`ForceGraphView` 全库与局部图谱展示、交互与稳定性、降级与多插件共存。

  说明：`notes-knowledge-graph` 能力名与未归档的 `add-notes-knowledge-graph` 相同（当前 `openspec list --specs` 为 `No specs found`，`openspec/specs/` 无已归档基线）。为避免 OpenSpec 2.2.0 归档器拒绝「目标 spec 尚不存在」的 `MODIFIED` 操作，本变更沿用仓库先例（如 `polish-wechat-article-workbench-ui`），在该 capability 下只追加**名称互不重复**的 `ADDED` Requirements，且新增要求与 `add-notes-knowledge-graph` 现有四条要求（`全库图谱`、`图谱过滤`、`局部图谱`、`图谱稳定与可达`）不矛盾。后续归档顺序 MUST 为先归档 `add-notes-knowledge-graph`（并建议先归档已完成的 `add-libs-force-graph-adapter`），再归档本变更。

### Modified Capabilities

无。`openspec/specs/` 尚无已归档基线。

## Impact

- **公共源码与文档**：
  - 新增 `libs/graph/model.ts`；修改 `libs/graph/index.ts`（仅追加 `export * from './model.ts';`）。
  - 修改文档 `libs/README.md`（`graph/` 行补充 `model.ts` 纯模型说明）、`libs/graph/README.md`（补充纯模型 API 与「Host 必须从 `libs/graph/model.ts` 子路径导入，勿从含 CSS 的 `index.ts` 导入」说明）。
  - 纯文档改动本身不改任何未引用 `model.ts` 插件的打包输入；`GraphView.tsx` 等既有文件哈希保持不变。
- **`KnowledgeNotesPlugin` 源码**：
  - 共享契约：`src/shared/contracts.ts`（`GraphNodeData`/`GraphData` 改为规范模型类型别名或直接使用 `GraphModel`，`CONTRACT_VERSION` 改为 `2`）。
  - Host：`src/host/foam-kernel.ts`（`getGraph()` 调 `buildGraph` 并按 `revision` 缓存；仅做 Foam 链接/路径适配）；`src/host/service.ts` 与 `src/host/routes.ts` 类型同步（路由分发结构不变）；`src/host/tools.ts` 预期不改。
  - Client：新增 `src/client/graph-engine.ts`（浏览器专用 `ForceGraph` 工厂）；修改 `src/client/GraphPage.tsx`、`ContextPanel.tsx`、`src/client/index.tsx`、`src/client/use-notes.ts`、`src/client/model.ts`、`src/client/KnowledgeWorkbench.tsx`、`src/client/NotePane.tsx`、`src/client/Sidebar.tsx`、`src/client/styles.css`（移除不再使用的 `.kb-graph-empty` 规则，按需补齐 `ForceGraphView` 容器/错误态外观微调）。
- **依赖、许可与发布物**：
  - `KnowledgeNotesPlugin/package.json`：`version` `0.3.0` → `0.4.0`，新增精确版本 `force-graph`（`1.52.1`）依赖；`cordis.patch.yml`、`dsh.bundle`、peer/engines（本次不升级 DSH 基线）不变。
  - `KnowledgeNotesPlugin/package-lock.json`：同步 `version`、`packages[""].version` 与 `force-graph@1.52.1` 及其传递依赖条目。
  - `KnowledgeNotesPlugin/NOTICE`：追加 `force-graph@1.52.1` 及内联进发布包的相关第三方许可/版权声明（`NOTICE` 已在 `package.json` `files` 中，不另造未打包的许可文件）。
  - `KnowledgeNotesPlugin/README.md`：更新图谱能力说明，写明 `0.4.0` 与 `graph.get` 节点字段及 `CONTRACT_VERSION` 2 的内部契约变更。
  - `KnowledgeNotesPlugin/lib/index.js`、`lib/client.js`：实施批准后用 `npm run build` 重新生成。Host `lib/index.js` 内联纯 `model.ts`，不得包含 `react`、`force-graph` 或 `.css` 导入；Client `lib/client.js` 内联 `ForceGraphView` 与 `force-graph`，保持单一 React 运行时与 ModuleLoader 包装。
- **测试**：
  - 更新 `test/workspace.test.mjs`（纯模型与 Host `graph.get` 用例改测规范字段与库函数）、`test/boot.test.mjs` 与 `test/knowledge-notes.test.mjs`（硬编码 `contractVersion: 1` 改为 `2` 并补旧版本拒绝断言）。
  - 新增图谱模型/读取契约与 `ForceGraphView` 集成测试文件（沿用仓库 esbuild 内存打包 + `node --test` 模式，组件交互用 React + JSDOM + 模拟引擎验证挂载/更新/卸载与回调，真实 `force-graph` 用无头浏览器在临时目录验证）。
- **其他插件与发版核对**：
  - 其他插件（`WechatArticlePlugin`、`MyCreatorPlugin`、`Star500Plugin`、`MulticaPlugin`）源码与 `lib/` 零写入，实施前后各自 `npm run check:build`（只读比对，不跑写盘 `build`）结果与基线一致；`KnowledgeNotesPlugin` 之外的插件版本号不 bump。
  - 仓库工作区当前存在大量用户/前序变更留下的未提交改动，`KnowledgeNotesPlugin` 也在其中；实施第 0 步必须先记录现状文件哈希与 `npm run check:build` / `npm test` 基线，只在基线之上做增量修改，严禁覆盖或回滚无关未提交改动。
