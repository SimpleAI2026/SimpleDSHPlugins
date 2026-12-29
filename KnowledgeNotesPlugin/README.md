# KnowledgeNotesPlugin (`dsh-knowledge-notes-plugin`)

「笔记」面板：DeepSeek Harness（DSH）本地 Markdown 知识库与笔记插件（初版）。

## 能力

本地 Markdown 知识库，可直接打开已有的 Obsidian 文件夹；笔记始终是磁盘上的纯 Markdown。

- **知识图谱**：全库图谱与当前笔记的局部图谱（1 或 2 层）统一由 `libs/graph` 的 `ForceGraphView`（`force-graph@1.52.1` 引擎）渲染。带链接方向箭头（source → target），支持滚轮缩放、拖动平移与节点、拖动后固定与「取消固定」、悬停高亮邻居、点击打开；按标题或路径过滤，可开关未创建的笔记、标签、孤立笔记；节点颜色随顶层文件夹，画布跟随 DSH 深浅主题。全图只在切到图谱视图时才通过 `graph.get` 按需拉取；局部图走 Host `graph.local` 子图接口，切换中心笔记或 1↔2 层复用同一画布实例并重新适应窗口。全图先以确定性黄金角种子坐标静态呈现（无需等待主线程力学迭代），Host Worker 预布局坐标返回后一次性应用（用户已手动调整视角时不强制改变其视口）；过滤面板提供「重新布局」按钮（调 `graph.layout` 带 `force: true` 重算并适应窗口）；预布局关闭、超时或 Worker 不可用时自动回退到让出主线程的有界布局。
- **整理**：可折叠目录树、新建文件夹、移动与重命名（链接一并更新）、层级标签树、大纲、出链与反向链接、今日笔记（`daily/YYYY-MM-DD.md`）、收藏、孤立笔记与失效链接统计、回收站（`.foam/trash/`，可恢复）。
- **大库性能**：索引按「目录扫描 → 链接/标签元数据 → 全文检索」分阶段推进——目录扫描完成即可浏览目录树与打开笔记，单篇保存、改名与外部变化只做增量索引更新（不重读全库正文、不重算全库指纹），可安全删除的派生快照缓存于 `.foam/cache/` 加速跨重启恢复；默认开启后台图谱预布局（Worker 线程计算、坐标缓存），失败时自动回退到分片让出的主线程布局。
- **按需加载与轮询**：面板首屏只并发请求轻量 `tree.list` 与 O(1) `index.status`（目录树按可视窗口虚拟渲染，大目录不全量挂载 DOM；状态栏计数直接读 `index.status` 的 `noteCount`/`linkCount`）；标签树（`tags.list`）、概览全表（`overview.get`）、回收站（`trash.list`）只在切到对应侧栏标签时请求。轮询与窗口聚焦对账改走百字节级 `index.refresh`，仅 `revision` 变化才刷新目录与当前激活切片；保存时用 `note.save` 返回的 `meta` 原地更新标题/标签/链接/标题大纲，只并发刷新反链与轻量目录状态，不重新下载整篇正文；定时对账先用 `note.stat` 比对版本，一致则不重拉正文也不触发编辑器重渲染。
- **编辑与阅读**：`[[` 笔记补全改为防抖 40ms 查询 Host `note.quickOpen`（`limit: 8`、`forCompletion: true`，同名笔记用 `insertText` 路径消歧，候选只含真实笔记）；`#` 标签补全在需要时按需加载 `tags.list` 并用记忆化标签树提供候选；预览对尚未索引的未保存双链按 `(vaultId, linkRevision, target)` 缓存并防抖批量（每批最多 200 个目标）调用 `note.resolveLink` 解析，解析返回前保持普通链接样式不闪断链标记，已索引链接优先精确匹配。⌘B 加粗、⌘I 斜体、⌘⇧K 链接；预览支持表格、任务列表（可点击勾选）、标注块、front matter、库内图片与 Mermaid。原始 HTML 按文本显示，不加载库外资源。
- **导航**：⌘K / ⌘O 快速打开（防抖 50ms 调 Host `note.quickOpen`，`limit: 30`，只返回真实笔记、前缀优先，无匹配时保留「新建「…」」项，不再依赖全量图谱节点）、⌘P 命令面板、⌘E 切换编辑与阅读、前进后退、可拖宽的侧栏与右栏。
- **安全**：800ms 自动保存并校验文件版本；外部修改在窗口重新聚焦时同步，与本地修改冲突时由你选择。目录扫描只使用 `Dirent` 类型并跳过符号链接，批量索引读取使用 `O_NOFOLLOW` 文件描述符并做打开后双重 `stat` 校验，不跟随符号链接逃逸库外。
- **智能体工具**：只读 `kb_list` / `kb_search` / `kb_read` / `kb_backlinks`；写入 `kb_create` / `kb_append` / `kb_update`（默认开启，每次经 DSH 审批，带 `expectedVersion` 防覆盖）。

暂不支持：Canvas 白板、数据库视图、模板、多标签页、所见即所得编辑、Obsidian 插件语法、同步。

## 配置项

插件配置（Schemastery `Config`）包含：

- `agentWriteEnabled`（默认 `true`）：注册智能体写入工具（每次写入仍需 DSH 用户审批）。
- `ignoreGlobs`（默认 `['.foam/**', '.obsidian/**', '.git/**', 'node_modules/**']`）：目录与索引忽略的 glob（内置忽略目录始终生效）。
- `maxNoteBytes`（默认 `2097152`，范围 `1024–67108864`）：单篇笔记可索引/可编辑的字节上限。
- `autoSaveDelayMs`（默认 `800`，范围 `200–30000`）：编辑器自动保存防抖毫秒数。
- `pollIntervalMs`（默认 `1500`，范围 `500–60000`）：面板聚焦时轻量状态对账的轮询间隔毫秒数。
- `persistentIndexCache`（默认 `true`）：是否在知识库 `.foam/cache/` 下持久化派生索引快照与图谱布局坐标缓存（纯加速层，可删除、可关闭，关闭后不创建/不读写该缓存目录）。
- `graphPrelayoutEnabled`（默认 `true`）：是否在后台 Worker 线程预计算全库图谱布局并缓存坐标（关闭或 Worker 不可用时回退到让出主线程的分片布局）。
- `graphPrelayoutTimeoutMs`（默认 `15000`，范围 `1000–60000`）：单次预布局超时毫秒数，超时后自动回退到分片布局。

> 缓存与预布局说明：默认开启的派生缓存写入知识库 `.foam/cache/`（`index-snapshot.json.gz` 索引快照与 `layout-*.json` 布局坐标，各有独立大小与数量上限）。它们全部可从 Markdown 原文件重建，**任何时候都可以手动删除**，不会改动笔记内容或修改时间。全库图谱预布局在 Host `worker_threads` Worker（`lib/graph-layout-worker.js`，基于 `d3-force`）中执行并复用坐标；Worker 构造失败、超时或异常退出时自动切换为按 12ms 时间片让出主线程的分片布局；将 `persistentIndexCache` 设为 `false` 或 `graphPrelayoutEnabled` 设为 `false` 可分别关闭磁盘缓存和后台预布局。

## Host↔Client RPC 兼容性

Host 路由仍为 `POST /api/knowledge-notes`，`CONTRACT_VERSION` 保持 `2`；`graph.get` 返回的规范 `GraphData`（`{ nodes, edges }` 及 `label`/`group`/`missing`/`path?` 字段）与 `tree.list`、`overview.get` 字段保持不变，`contractVersion: 1` 请求仍返回 `INVALID_INPUT`。本版本只做向后兼容增量：新增只读轻量 action（`index.status`、`tags.list`、`graph.local`、`graph.layout`、`note.stat`），路由接通批量双链解析 `note.resolveLink`（单次最多前 200 个目标），并为 `note.quickOpen` 增加可选参数 `forCompletion`（仅开启时结果附加 `insertText`）、为 `note.save`/`note.create` 结果增加可选 `meta`、为 `vault.list` 结果增加 `pollIntervalMs`。升级插件后请重载「笔记」面板或重启 DSH 宿主，使新版 Client 与 Host 配对运行。

## 构建产物与文件组成

`npm run build` 生成三个发布产物（均在 `files` 的 `lib/` 内）：

- `lib/index.js`：Host 插件入口（Cordis `apply`、HTTP RPC 路由、`kb_*` 工具、索引与 Worker 调度）。
- `lib/client.js`：Client「笔记」面板单文件 bundle（`window.__ModuleLoader__.load` 形式）。
- `lib/graph-layout-worker.js`：Host 预布局 Worker 入口（由 `node:worker_threads` 按 `lib/index.js` 同目录路径加载，内联 `d3-force` 2D 力学计算，不依赖浏览器环境）。

## 本地安装

```bash
dsh plugin --profile <your-profile> add ./KnowledgeNotesPlugin
```

或在 DeepSeek Harness 桌面 App 的「设置 → 插件」页面选择本地目录 `KnowledgeNotesPlugin` 安装。

## 0.5.0

- **大目录分阶段加载与增量索引**：索引拆分为「目录扫描 → 链接/标签元数据 → 全文检索」三阶段；目录扫描完成即可浏览目录树与直接打开单篇笔记（`note.read` 不再阻塞等待全库索引），5 千篇高密双链场景冷 `tree.list` 从约 12.6 s 降至百毫秒级。目录/批量扫描改为有界并发 `readdir(withFileTypes)`、`Dirent` 判型、`O_NOFOLLOW` 文件描述符读取，单遍提取元数据、basename Map O(1) 双链解析（同名/大小写/消歧优先级不变）。插件内新建、保存、改名、移入回收站、恢复与外部磁盘变更全部改为增量索引更新并维护反向链接倒排；`planRenameEdits` 按精确区间规划改名链接更新，CAS 版本冲突保护、回收站、符号链接与编码拒绝规则保持不变。可选派生快照写入 `.foam/cache/index-snapshot.json.gz`（逐文件签名 + SHA-1 校验 + 原子写入，损坏自动回退重建，可安全删除）。
- **写操作与外部同步提速**：`note.save`/`note.create` 返回可选 `meta`（`title`/`tags`/`headings`/`links`），面板保存后原地更新元数据并只刷新反链与轻量目录状态，不再重拉整篇正文；外部对账先 `note.stat` 比对版本，相同不重读正文也不触发编辑器重渲染；轮询与聚焦同步改走轻量增量 `index.refresh`（磁盘零变化时响应为百字节级且 `revision` 不变），定时器真正使用 `pollIntervalMs`（`vault.list` 下发）。
- **Host Worker 图谱预布局与坐标缓存**：新增后台 Worker（`lib/graph-layout-worker.js`，基于 `d3-force@3.0.1`）预计算全库图谱布局，支持内存 LRU 与 `.foam/cache/layout-<layoutKey>.json` 磁盘缓存（按拓扑 `layoutKey` 命中）；画布先以确定性黄金角种子坐标静态呈现，预布局返回后再应用坐标（用户已手动调整视角时不覆盖其视口）。Worker 构造失败、超时（`graphPrelayoutTimeoutMs`）或异常退出自动回退到 12 ms 时间片分片让出的主线程有界布局；新增过滤面板「重新布局」按钮显式触发 `force: true` 重算。
- **按需图谱/标签/补全接口与画布/目录渲染优化**：全库图只在切到图谱视图时拉取（`graph.get` 契约字段不变），局部图改调 `graph.local`（切中心与 1↔2 层复用引擎实例并适应窗口），标签树改调 `tags.list`，快速打开与 `[[` 补全改调 Host `note.quickOpen`（`forCompletion: true` 附 `insertText` 消歧，只含真实笔记），未保存双链预览经 `note.resolveLink` 批量（≤200）解析且返回前不闪断链；侧栏标签/概览/回收站切到对应 tab 才加载。`libs/graph` 的 `ForceGraphView` 增加外部坐标与视口裁剪/绘制状态批处理，`libs/ui` 的 `Tree` 增加固定行距虚拟窗口渲染（大目录只挂载可视窗口与 overscan 行，键盘导航保持跨窗口滚动聚焦）。
- **新增配置项（关闭方式）**：`persistentIndexCache`（默认 `true`，设 `false` 后不创建/不读写 `.foam/cache/` 索引快照与磁盘布局缓存）、`graphPrelayoutEnabled`（默认 `true`，设 `false` 后不启动 Worker 预布局，回退有界引擎布局）、`graphPrelayoutTimeoutMs`（默认 `15000` ms，范围 `1000–60000`）、`pollIntervalMs`（默认 `1500` ms，范围 `500–60000`）。
- **Host↔Client RPC 兼容说明**：HTTP 路径仍为 `/api/knowledge-notes`，`CONTRACT_VERSION` 保持 `2`，`graph.get` 的 `{ nodes, edges }` 字段与 `tree.list`/`overview.get` 既有字段保持兼容；本次只做向后兼容增量——新增只读 action（`index.status`、`graph.local`、`graph.layout`、`tags.list`、`note.stat`），接通 `note.resolveLink` 批量解析，`note.quickOpen` 增加可选 `forCompletion`、`note.save`/`note.create` 增加可选 `meta`、`vault.list` 增加可选 `pollIntervalMs`；`contractVersion: 1` 旧请求仍返回 `INVALID_INPUT`。
- **依赖与发版**：`d3-force@3.0.1` 提升为 `dependencies` 直接依赖（`@types/d3-force@3.0.10` 为 `devDependencies`），Worker 内联包许可已补入 `NOTICE`；版本由 `0.4.0` 升至 `0.5.0`（MINOR：新增用户可见能力且无破坏性 RPC 变更），`package.json` 与 `package-lock.json`（顶层及 `packages[""].version`）同步为 `0.5.0`。
- **升级提示**：升级插件后请重载「笔记」面板或重启 DSH 宿主，使新版 Client（`lib/client.js`）与新 Host（`lib/index.js`）配对运行。`.foam/cache/` 下派生缓存均为纯加速层，任何时候可手动删除，不会修改用户笔记内容与修改时间。

## 0.4.0

- 知识图谱展示与读取收口：全库与局部画布从 `GraphView` 统一迁移到 `libs/graph` 的 `ForceGraphView`（在插件内注入 `force-graph@1.52.1` 引擎并注入 `forceGraphCss`）；图谱的构建/规范化、筛选、标签与孤立点处理、局部邻域 BFS 下沉到 `libs/graph` 纯模型 `model.ts`，Host 建图缓存、快速打开、`[[` 补全、预览路径匹配与标签树共用同一份规范 `GraphModel`（注：客户端侧从 0.5.0 起改为按需切片与 Host 查询，不再默认全量拉取 `graph.get` 派生局部图/快速打开/补全/标签树，详见上方「能力」）。
- **BREAKING（插件内部 Host↔Client RPC）**：`graph.get` 的 `result.nodes` 元素字段从 `title` / `kind` / `folder` / `createPath` 改为 `label` / `group` / `missing` / `path?`（普通节点 `missing: false` 无 `path`，未创建占位 `missing: true` 且带目标 `path`）；`CONTRACT_VERSION` 从 `1` 升为 `2`。`contractVersion: 1` 的旧请求会被路由拒绝并返回 `INVALID_INPUT`，不再返回图数据。
- 不变的部分：HTTP 路径仍为 `/api/knowledge-notes`，智能体工具仍只有原 7 个 `kb_*` 工具（名称、参数与写工具审批规则不变），`cordis.patch.yml` 配置项与本地存储结构不变。
- 升级提示：从 `0.3.0` 或更早版本升级到 `0.4.0` 后，请重载「笔记」面板或重启 DSH 宿主，使新版 Client（`lib/client.js`）与新 Host（`lib/index.js`）配对运行；若升级前已打开旧面板，旧面板发出的 `contractVersion: 1` 请求会被拒绝，重载后即恢复。

