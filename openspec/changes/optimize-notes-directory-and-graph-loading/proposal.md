# Proposal

## Why

`KnowledgeNotesPlugin` 在大知识库下加载目录与加载知识图谱都很慢，根因不是单点渲染问题，而是「目录树、标签、快速打开、局部图谱、全库图谱共用同一次全量内容索引与同一份全量 `GraphModel`」加上「任何文件写入或窗口聚焦都全库重读重建索引」的架构耦合。

本机（macOS / APFS 本地 NVMe、Node v25.8、OS 页缓存预热后）对当前源码实测的基线如下，可作为 10 倍提速的对账起点：

| 场景 | 当前实测耗时 | 主要根因（代码已核实） |
| --- | --- | --- |
| 冷加载目录 `getTree`（2 万篇 `.md`，几乎无链接） | 约 2,578 ms | 目录树也阻塞等待全量内容索引；`scanMarkdownFiles` 串行递归 + 每节点冗余 `lstat`；`readNote` 每文件约 10 次路径/`lstat`/`realpath` 系统调用 |
| 冷加载目录 `getTree`（5 千篇 × 15 条双链，共 7.5 万链接） | 约 16,909 ms | 其中约 15.5 s 来自 `resolveWikilinkTarget` 对每条无 `/` 双链遍历全部 `contentMap.keys()` 做 `basename`+`toLowerCase`（O(链接数 × 笔记数)） |
| 聚焦触发 `index.refresh`（2 万篇、磁盘零变化） | 约 896 ms | 全库重读文件并 `JSON.stringify` + SHA-1 全文指纹；客户端每 1.5 s 还用 `tree.list` 全量拉树仅为读 `revision` |
| 修改 1 篇笔记并保存 `saveNote`（2 万篇） | 约 2,498 ms（客户端另发 4 个全量刷新请求 + 2 个元数据请求） | 单文件保存后调用全量 `idx.rebuild()`；改名甚至首尾各全量 rebuild 一次；`overview.get` 每次全量扫描排序且不缓存 |
| 全库图谱力导布局（主线程 `d3-force` 实测物理耗时） | 3 千节点/1.2 万边约 1,477 ms；1 万节点/4 万边约 5,869 ms；2 万节点/7.5 万边约 13,048 ms（均未含画布绘制） | `warmupTicks(0)` + `cooldownTicks(Infinity)` 在主线程跑约 230 tick；每 tick 调 `fit(0)`（`getGraphBbox` 全扫 + zoom/centerAt）；`force-graph` 默认不做视口裁剪且每帧 `indexBy` 重分组全部连线；1 万节点带绘制约 10–15 s 卡死主线程 |

因此需要一次性治理数据通道、索引维护方式与图谱布局/渲染链路，目标是在统一基准负载下实现端到端至少 10 倍提速，同时不牺牲链接消歧精度、CAS 防覆盖安全与回收站/重命名既有语义。

## What Changes

- **目录加载与索引解耦、分阶段就绪**：
  - 目录扫描改为有界并发 `readdir(withFileTypes)` 队列（直接利用 `Dirent` 判断目录/文件/符号链接，取消逐节点 `lstat`，复用排序比较器），`.md` 大小校验用有界并发 `stat`；目录树在「文件扫描完成」即返回并展示，不再等待 Foam 解析、双链解析与 MiniSearch 全文索引完成。
  - 批量索引读文件改为基于已验证目录链的文件描述符读取（`open` 带 `O_NOFOLLOW` + `handle.stat` 前后校验 + `read`），保留路径越界、符号链接、`.foam` 内部目录、`maxNoteBytes`、NUL/非 UTF-8 拒绝规则；单篇 `note.read` 不再阻塞等待全库索引完成（按磁盘最新内容与单篇元数据立即返回）。
  - 双链解析预建 basename/小写路径映射并对同一 `target` 记忆化解析结果，复杂度从 O(链接数 × 笔记数) 降为 O(唯一目标数)；元数据提取合并为单遍扫描并消除重复 `extractHeadings`/`stripCodeBlocks`；移除未被读取的 `FoamTags` 全量构建；MiniSearch 用 `addAllAsync` 分块在后台构建，不阻塞目录、笔记打开与图谱数据。
- **增量索引与轻量对账替代全量重建**：
  - 维护反向链接索引（出链/入链/按目标文本索引）与文件 `(size, mtimeMs, ino)` 元数据缓存；插件自身 `createNote`/`saveNote`/`createFolder`/`deleteNote`/`restoreTrash`/`renameOrMoveNote` 只重解析实际变化文件并在同步提交段一次性更新索引后递增一次 `revision`，对外仍保持「写接口返回时索引已一致、未变化刷新 `revision` 不变」。
  - 外部变化通过 `fs.watch`（不支持时回退有界元数据扫描）与聚焦/手动刷新触发「仅比文件元数据 + 仅读变化文件」的增量对账，去掉全库内容 SHA-1 指纹；可选持久化派生索引快照（存于库内 `.foam/cache/`，带配置哈希与逐文件 stat 校验、损坏自动全量重建回退、原子写入），跨重启避免重复解析未变笔记。
  - `overview`、`graph` 模型、标签树、树结构按 `revision`/输入哈希缓存；反向链接走预建反向索引；`planRenameEdits` 用反向索引只处理引用方并并行 CAS 预读，改名去掉首尾两次全库 rebuild。
  - `VaultStore` 提供只读访问避免每次请求 `structuredClone` 全量偏好；`lastOpenedNoteByVault` 仅在值变化时写盘。
- **数据通道瘦身与按需加载**：
  - 新增轻量 `index.status`（返回精确 `noteCount`/`linkCount`/`tagCount`/`revision` 与索引阶段，字节级小响应）替代每 1.5 s 拉全量 `tree.list`；`pollIntervalMs` 真正用于该轻量轮询，聚焦同步走快速增量 `index.refresh`。
  - `tree.list` 默认返回目录扫描即可确定的结构，元数据阶段完成后如 `abnormal` 集合变化再触发一次轻量树刷新；`tags` 层级树、全库 `GraphModel`、局部邻域子图、未保存双链批量解析改为各自按需/小载荷接口（`tags.list`、`graph.local`、`note.resolveLink` 路由接通，或复用 `graph.get` 规范模型）。
  - `graph.get` 规范契约（`CONTRACT_VERSION = 2` 与 `result` 的 `{ nodes, edges }` 字段）保持不变；客户端进入「知识图谱」主视图或后台空闲预取时才拉取全库图，不再在打开知识库时并发拉全图供标签/补全/快速打开/预览/上次打开恢复使用。快速打开与 `[[` 补全改调 Host 有界候选查询（不含占位节点，返回可直接插入的无歧义链接名）。保持快速打开前缀优先、上限 30、补全键盘可选与三类节点点击语义。
- **大目录客户端渲染瘦身**：
  - `Sidebar` 的 `items`/`folders`/标签树记忆化；`libs/ui/tree.tsx` 增加固定行距虚拟窗口渲染（真实浏览器按滚动视口只挂载可见行与 overscan 行，键盘上下/左右/回车与选中滚动可见行为不变；`clientHeight` 为 0 的测试环境回退全量行渲染）；展开集合持久化改为防抖写 `localStorage`，避免在 `setState` updater 内同步 `JSON.stringify` 大数组。
- **大图谱预布局、布局缓存与画布渲染优化**：
  - 新增 Host `worker_threads` 预布局（使用显式依赖 `d3-force` 2D，独立构建为自包含 `lib/graph-layout-worker.js`；不修改 `libs/graph` 的零第三方依赖约束），按拓扑结构哈希计算/缓存节点坐标（内存 + `.foam/cache/` 有界持久缓存）；大图默认采用调优后的 Barnes-Hut `theta`/`distanceMax` 与有限 tick 预算，首屏先以确定性种子坐标（或上次缓存坐标）静态立即渲染，后台算好后按少量检查点/最终结果应用坐标，主线程不做全图力学迭代。
  - `ForceGraphView` 新增可选外部坐标 props（缺省行为与现有契约完全兼容），坐标未变或数据未变时复用实例与视角、不重启布局；调整 `fit(0)` 只在初次载入/尺寸变化（未手动调整视角时）/引擎停止或显式点击适应窗口时执行，不再每 tick 执行；开启 `nodeCanvasObject` 与 `nodePointerAreaPaint` 的视口裁剪、画布标签字体/对齐状态按批设置、预计算连线/箭头透明度颜色字符串消除每帧分配；后台不可见或引擎停止后暂停不必要重绘。支持「重新布局」显式触发重新计算。`libs/graph/model.ts` 的 `localGraph` 邻接表按模型 WeakMap 记忆化（纯函数输出不变）。
- **长任务取消、降级与配置项**：
  - 目录扫描、批量解析、索引快照构建、Worker 预布局均检查 `AbortSignal`/取消令牌；切换知识库、离开图谱视图或插件 `dispose()` 时中止/终止不再需要的任务并清理 Worker、watcher 与定时器；Worker 创建或运行失败时回退到分片让出的主线程有界布局，`.foam` 缓存读写失败或校验失败时回退无缓存全量流程，均不报错阻断笔记使用。
  - 新增带上下限校验的配置项（持久索引缓存开关、预布局开关/超时上限、大库阈值等）并纳入 `Config` Schema 与 `normalizeConfig` 校验；保持 `config.ts` 现有非法配置加载期报错行为。

**明确不做的范围**：

- 不修改 `docs/how-to-build-a-dsh-plugin.md`，不修改 `thirdparty/` 任何既有文件；不改动 `KnowledgeNotesPlugin` 的 Bundle 形态（`dsh.bundle`、`cordis.patch.yml`、`main`/`exports`、Client `window.__ModuleLoader__.load` 单文件形式均不变）。
- 不新增重型依赖、不引入浏览器端内嵌第三方图谱运行时以外的引擎、不改动 `GraphView`/`layout.ts`/`graph.css` 与 `workspace.css` 的既有行为输出。
- 不改变 7 个 `kb_*` 智能体工具的名称、参数、返回边界与写工具逐次审批（`pre-execute` `ask`）规则；不放宽 CAS `expectedVersion`、回收站 `.foam/trash`、路径与符号链接安全规则；不改动 `STORAGE_SCHEMA_VERSION` 与既有持久化字段语义。
- 不承诺把 HTML 编辑器换成所见即所得、不做 Canvas 白板、不做多标签页；不处理与本性能目标无关的其他插件 UI 改版。
- 不把「模型自测数字」当作 DSH 实测验收：最终以可复现基准脚本 + `npm run verify` + DSH 面板实测为准。

**已验证事实与待核实假设的区分**：

- 已验证（本地代码阅读 + 本机实测）：上表全部耗时数据；`foam-core@0.55.0` 的 `Resource` 含 `title`/`sections`/`tags`/`links`，`FoamWorkspace` 有 `set`/`delete`/`fetchAndSet`，`FoamGraph` 有增量事件钩子（本方案为精确控制双链消歧口径仍自管 `notes`/`links`/反向索引，Foam 仅用于单文件解析与改名 wikilink 计算）；`minisearch@7.3.0` 提供 `addAllAsync`/`replace`/`discard`；`force-graph@1.52.1` 默认无 `nodeVisibility` 视口裁剪、每帧 `indexBy` 分组连线、`cooldownTicks` 默认 `Infinity`、`cooldownTime` 默认 15000 ms、`graphData` 更新会把 `alpha` 重置为 1 并触发 `onFinishUpdate` 自动重缩放；`cooldownTicks(0)` 时 `layoutTick` 首帧即停止且不执行 `forceLayout.tick()`，预设 `x/y` 会被 d3 保留。`d3-force@3.0.1` 与 `@types/d3-force@3.0.10` 已存在于插件 `node_modules` 与 `package-lock.json`（当前为传递依赖 `dev: true`）。Node 22+（`engines.node >= 22`）支持 `node:worker_threads`、`fs.open`/`O_NOFOLLOW`、`fs.watch` 递归监听（macOS/Windows 原生，Linux 自 Node 19.1 起支持）。当前仓库 `openspec/specs/` 尚未归档任何基线 spec（`openspec list --specs` 为空），本机 OpenSpec 2.2.0 对 `MODIFIED` 可通过 `validate --strict`（exit 0，输出归档前置 INFO），归档前须先归档对应基线 change。
- 推断/待实施期核实：DSH 桌面端 Electron 环境中 `connection.fetch` 请求体/响应当前均为 buffered JSON（已核实现有代码用法，新增接口沿用同一模式，不假设未记载的服务端推送 API）；外部卷/网络卷上 `fs.watch` 事件可能丢失，需回退元数据扫描兜底；预布局 Worker 在 DSH 桌面打包安装目录（含 `app.asar` 或真实 `lib/` 目录）下的加载路径需在 DSH 实测中验证，失败时回退分片主线程布局；APFS 上 `mtimeMs` 为亚毫秒浮点精度，其他文件系统若时间粒度较粗以 `(size, mtimeMs, ctimeMs, ino)` 联合判断并对 `fs.watch` 命中路径强制内容复核。

## Capabilities

### New Capabilities

- `notes-large-vault-performance`: 大规模知识库（万级笔记、十万级链接/边）下目录首屏、单文件写入与外部对账、全库与局部图谱加载的可量化时延与 ≥10 倍提速验收口径、索引/预布局后台任务的可观测性、取消、隔离与回退一致性。

### Modified Capabilities

- `knowledge-base-management`: 修改 `目录树浏览`（目录扫描完成即可浏览，不等待全文与图谱索引；大目录虚拟滚动下展开/折叠/键盘可达与忽略规则不变）。
- `knowledge-notes-dsh-plugin`: 修改 `索引与外部变化`（增量索引、分阶段就绪、`.foam/cache` 派生快照可丢弃可回退、外部变化增量对账）与 `配置与持久状态`（新增性能相关配置项的 Schema 与非法值报错；偏好只在值变化时落盘，重启恢复语义不变）。
- `notes-knowledge-graph`: 修改 `客户端图谱读取一致性与全部消费点`（非画布消费点改为读取对应轻量索引切片或 Host 查询结果，不再强制共用 `graph.get` 全量图；保留引用复用、跨库迟到响应丢弃、非占位候选与三类节点点击语义）与 `图谱视图切换、空态与引擎降级`（局部中心切换复用引擎实例并重置适应窗口；支持外部预计算坐标静态呈现）。另以 `ADDED` 增加按需全库图与局部子图读取、Host 预计算布局与重新布局需求。
- `libs-force-graph-adapter`: 仅 `ADDED` 新需求（`ForceGraphView` 可选外部坐标 props 与视口裁剪/绘制状态批处理）；既有 `createForceGraph` 注入、零第三方依赖、克隆不改输入、同结构不重热、交互/键盘/深浅主题/减少动态效果/清理与降级/样式作用域要求全部保留。

## Impact

- **代码范围**：
  - `KnowledgeNotesPlugin`：`src/host/`（`foam-kernel.ts`、`vault-fs.ts`、`service.ts`、`routes.ts`、`config.ts`、`storage.ts`、新增预布局 Worker 与快照缓存模块）、`src/shared/contracts.ts`（仅追加可选字段与新 action 类型，`CONTRACT_VERSION` 保持 `2`）、`src/client/`（`use-notes.ts`、`KnowledgeWorkbench.tsx`、`Sidebar.tsx`、`GraphPage.tsx`、`ContextPanel.tsx`、`NotePane.tsx`、`markdown-preview.tsx`、`model.ts`）、`scripts/build.mjs`（额外产出并校验 `lib/graph-layout-worker.js`）、`scripts/check-bundle.mjs`（补充 Worker 产物检查，不放松 Client 纯净性规则）、`test/*.mjs`（更新有意变更契约的测试并新增性能/差分等价/Worker/虚拟滚动测试）。
  - `libs/`：`libs/graph/ForceGraphView.tsx`、`libs/graph/force-graph-data.ts`、`libs/graph/force-graph-types.ts`（如需补充最小结构化方法声明）、`libs/graph/model.ts`（`localGraph` 内部邻接表记忆化）、`libs/graph/README.md`、`libs/README.md`、`libs/ui/tree.tsx`（虚拟窗口用内联样式，不改 `workspace.css`/`styles.ts` 输出）。经全仓库检索，`libs/graph/*`、`ui/tree.tsx` 与 `workspaceCss` 当前仅被 `KnowledgeNotesPlugin` 引用；`GraphView`、`layout.ts` 不改。
- **Host ↔ Client RPC**：路径仍为 `/api/knowledge-notes`，`contractVersion` 仍为 `2`；`graph.get`、`tree.list`、`overview.get` 既有字段保持兼容（仅新增可选字段），新增 `index.status`、`graph.local`、`graph.layout`、`tags.list` 等纯增量 action 并接通已声明未路由的 `note.resolveLink`（批量有上限）。升级后仍建议重载面板使 Client 与 Host 配对运行（README 写明）。
- **依赖、构建产物与版本**：`d3-force@3.0.1` 从传递依赖提升为 `dependencies` 直接依赖，`@types/d3-force@3.0.10` 加入 `devDependencies`，在 `KnowledgeNotesPlugin/` 内同步 `package-lock.json`（含顶层与 `packages[""].version`）；无重型或新增外部下载依赖。新增发布文件 `lib/graph-layout-worker.js`（已覆盖在 `files: ["lib/"]` 内），重建并提交 `lib/index.js`、`lib/client.js` 与 `lib/graph-layout-worker.js`。`KnowledgeNotesPlugin` 版本按 `AGENTS.md` 4.1 从 `0.4.0` 升 MINOR 至 `0.5.0`，同步 README 发布说明与版本引用扫描；其余插件不 bump（实施末用 4.1 脚本扫描并核对其他插件 `lib/` 未变化）。
- **归档前置顺序**：当前 `openspec/specs/` 为空。本变更含 5 个 `MODIFIED` 需求，实施完成后执行 `openspec archive optimize-notes-directory-and-graph-loading` 之前，必须先归档提供基线 spec 的在途变更：`add-knowledge-base-notes-plugin`、`add-notes-knowledge-graph`、`migrate-notes-graph-to-libs-graph`、`add-libs-force-graph-adapter`（若归档顺序调整，也须确保上述 capability 的基线 spec 已含被 MODIFIED 的原需求且全部原 Scenario 标题保留）。在基线未归档前，`openspec validate <change-id> --strict` 预期 exit 0 并仅输出上述 INFO 提示。
