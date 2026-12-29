# Design

## Context

动机与基线实测数字见 `proposal.md` 的 Why，行为契约见 `specs/` 下 5 份 delta（1 个新 capability、4 个既有 capability）。本节只列影响技术选型的代码现状与仓库硬约束。

### 现状关键事实（代码已核实）

- **Host 索引（`KnowledgeNotesPlugin/src/host/foam-kernel.ts`）**：`VaultIndex.build()` 每次全量执行：串行目录 `readdir` + 每节点 `lstat`（`vault-fs.ts` `scanMarkdownFiles`）→ 每篇 `readNote`（`resolveContainedPath` 逐段 `lstat` + `realpath` + 可选 `dshFs.resolve/contains` + 读前后各一次 `lstat` + SHA-256）→ 全库 `[path, content]` 数组 `JSON.stringify` + SHA-1 作为 `fingerprint` → `FoamWorkspace.fromProviders`（内部再次 `parser.parse` 全部文件并驻留全部 AST/`TrieMap`）→ `FoamGraph.fromWorkspaceInBatches`（每 50 篇 `setTimeout(0)` 暂停一次）→ 从不被读取的 `FoamTags.fromWorkspace` → 每篇再跑 3 遍 `stripCodeBlocksAndInlineCode`（`extractTitle` 内 `extractHeadings`、`extractHeadings`、Markdown 链接提取各一遍）+ O(N) `resolveWikilinkTarget` 遍历 + `miniSearch.addAll` 同步全量分词建索引。`rebuild()` 通过 `this.queue` 串行化，所有写接口（`service.ts`）都 `await idx.rebuild()` 后才返回，`renameOrMoveNote` 首尾各调用一次。
- **服务与路由（`service.ts`、`routes.ts`）**：`getTree`/`graph`/`readNote`/`search`/`quickOpen`/`backlinks`/`overview` 全部 `await idx.ensureIndexed(signal)`（共享 `building` Promise，调用方取消只结束自身等待）。`getOverview` 不缓存，每次遍历全部笔记/链接并用 `localeCompare` 排序；`getBacklinks` 每次线性扫描全部笔记链接；`readNote` 每次把 `lastOpenedNoteByVault` 写回 `store.saveState`（`structuredClone` 全量 state + `domain.global.set`）；`VaultStore.getState()` 每次返回 `structuredClone`，`getVaultIndex` 每个 API 请求都调一次。`contracts.ts` 已声明 `'note.resolveLink'` 与 `'note.quickOpen'`，`note.quickOpen` 已路由，前端却完全没调用（`KnowledgeWorkbench`/`Editor`/`NotePane`/`ContextPanel`/`Sidebar` 全部消费 `data.graph`）。
- **客户端（`use-notes.ts`、`KnowledgeWorkbench.tsx`、`ContextPanel.tsx`、`libs/graph/ForceGraphView.tsx`）**：
  - `loadData` 并发拉 `tree.list` + `overview.get` + `graph.get` + `trash.list`；`performSave` 后调 `loadData` + `refreshMeta`（`note.read` 拉全量正文 + `note.backlinks`）；`sync(false)` 每 1500 ms（硬编码 `POLL_MS`，忽略 `config.pollIntervalMs`）调 `tree.list` 整树只为读 envelope `revision`；`focus` 事件调 `sync(true)` → `index.refresh` 全库重扫重读；`reconcileNote` 每次 `note.read` 全量正文并触发 Host 偏好落盘。
  - 打开笔记后默认展开 `ContextPanel`（`kb.contextOpen` 默认 `true`），其中 `localGraph(data.graph, path, depth)` 每次遍历全库全部边建邻接 Map（`libs/graph/model.ts`），且 `<ForceGraphView key={`${vaultId}:${path}`}>` 每换一篇笔记销毁重建一个 `force-graph` 实例。
  - `GraphPage` 用 `filterGraph` 过滤全图后交给 `ForceGraphView`；`ForceGraphView` `configureLayout` 设 `warmupTicks(0)`、`cooldownTicks(Infinity)`、`d3AlphaMin(0.005)`，`onEngineTick` 每次都 `fit(0)`。`force-graph@1.52.1` 内部（`node_modules/force-graph/dist/force-graph.mjs` 已核实）：
    - 引擎用 `d3-force-3d`（2D 模式）跑 `forceSimulation`，`cooldownTicks` 默认 `Infinity`、`cooldownTime` 默认 `15000` ms、`d3AlphaDecay` 默认 `0.0228`（alpha 从 1 降到 `0.005` 需约 230 tick）。
    - `graphData(...)` 更新会执行 `forceLayout.stop().alpha(1)` 重新加热并 `resetCountdown()`，`onFinishUpdate` 时若当前缩放仍等于引擎上次自设值还会自动 `zoom.scaleTo(ZOOM2NODES_FACTOR / cbrt(N))`。
    - `layoutTick` 先判断 `++cntTicks > cooldownTicks || elapsed > cooldownTime || alpha < alphaMin`，命中停止条件则**不执行** `forceLayout.tick()` 而直接停止并回调 `onEngineStop`；因此先设 `cooldownTicks(0)` 再调 `graphData` 可做到零主线程物理 tick 静态渲染。
    - d3 `forceSimulation.nodes()` 只初始化 `x/y` 为 `NaN`/undefined 的节点，预设的有限 `x/y` 会被保留。
    - 画布 `paintNodes`/`paintLinks` 只用 `nodeVisibility`/`linkVisibility`（默认 `true`）过滤，**不做视口裁剪**；连线每帧用 `indexBy` 按颜色/宽度/虚线分组；`linkPointerAreaPaint` 本插件已置空函数，指针命中主要走引擎内部阴影画布与 `nodePointerAreaPaint`。

### 仓库与运行时硬约束

1. **Bundle 与打包形态不变**：`KnowledgeNotesPlugin/package.json` 仍是 `dsh.bundle.patch: ./cordis.patch.yml`、ESM Host `lib/index.js`、CJS Client `lib/client.js`（由 `scripts/build.mjs` 包进 `window.__ModuleLoader__.load({ id: "dsh-knowledge-notes-plugin", ... })`）。`scripts/build.mjs` 的 `createClientPurityPlugin` 禁止 Client 出现 `node:`、`foam-core`、`minisearch`、未声明 `@deepseek-ai/*` 与第二份 React；`scripts/check-bundle.mjs` 校验 `ModuleLoader` 包装、无 Node 内置模块、无 `foam-core/scripting`、Host 不引 React。任何 Worker 方案都**不得**把 `worker_threads`、`d3-force` 或 Node 内置模块带进 Client bundle。
2. **`libs/` 纯净规则**（`libs/README.md` 与 `libs-force-graph-adapter` 需求）：`libs/graph` 与 `libs/ui` 只能依赖 `react`/`react-dom` 与内部相对导入，**不得** import `d3-force`、`force-graph`、`node:` 或插件代码；组件不 import CSS，公共样式只从 `styles.ts` 导出。因此 `libs/graph` 里只能做纯数据模型、坐标应用与 Canvas 绘制优化，预布局物理引擎由插件 Host 侧提供坐标。经全仓库检索，`libs/graph/*`、`ui/tree.tsx`、`workspaceCss` 当前只被 `KnowledgeNotesPlugin` 引用；`GraphView.tsx`/`layout.ts`/`graph.css`/`workspace.css`/`styles.ts` 不改即可保证其他插件产物不变。
3. **DSH API 边界（不自造 API）**：Host 只使用现有已验证的 Cordis/DSH 接口：`inject: ['tools', 'storageDomain']`、可选 `ctx.get('connection')` → `connection.fetch.register({ path, methods: ['POST'], requestBody: 'buffered', fetch })` 返回标准 `Response`、`ctx.get('fs')`（可选 `DshFsLike`）、`ctx.get('directoryPicker')`、`ctx.storageDomain.open(domainSpec)`（`domain.global.get/set` 与 `domain.close`）、`ctx.tools.register(defineTool(...))`、`ctx.on('tools/pre-execute', ...)`、`ctx.effect` 与 `ctx.inject`。不引入文档未证实的 DSH 服务端推送/WebSocket/Host 内部方法；长任务进度与结果仍通过标准 buffered HTTP JSON 请求响应或轮询 `index.status` 传递。`node:worker_threads`、`node:fs/promises`、`node:zlib` 属于 Node 22+ 平台内置能力，运行在 Host 进程，不进 Client。

## Goals / Non-Goals

**Goals:**

- 冷启动目录可见不依赖正文解析/全文索引：20k 笔记扫描阶段在参考机 ≤ 150 ms 完成，`tree.list` P50 ≤ 250 ms；5k×15 双链库 `tree.list` P50 ≤ 200 ms，元数据全部链接解析就绪 P50 ≤ 1.6 s（对 16.9 s 基线 ≥10 倍）。
- 写操作与聚焦对账近常数复杂度（相对库规模）：单篇 `note.save`（含同步一致的元数据、反向链接、图缓存失效与 MiniSearch 增量）目标 5–20 ms、预算上限 P50 ≤ 100 ms；零变化 `index.refresh` P50 ≤ 90 ms（原型实测 20k `readdir`+`stat` 元数据扫描 P50 约 38–44 ms）。
- 1 万节点 / 4 万边全库图谱：缓存命中再次打开 `settledMs` ≤ 500 ms 静态呈现；未命中缓存首屏确定性种子坐标静态出图 < 300 ms、预布局在 Host Worker 线程完成（主线程力学 tick 为 0，Host API 并发 P95 ≤ 50 ms），端到端「打开到稳定可交互」`firstInteractiveMs`（首屏确定性位置出图且可交互、不等后台预布局收敛）对当前 DSH 基线 ≥10 倍，同时披露最终预布局收敛 `settledMs`；平移缩放不做每帧全图 bbox 重算与视口外节点绘制。
- 增量索引对全部查询输出与全量冷重建严格等价（差分测试强制验证），CAS、路径/符号链接/编码大小限制、回收站、审批门禁不降级。
- 扩展 DSH API 能力为**纯增量可选字段与新 action**：`CONTRACT_VERSION` 保持 `2`，`graph.get` 规范契约逐字不变，旧 `contractVersion: 1` 请求仍被拒绝。

**Non-Goals:**

- 不重写编辑器内核（不换成 CodeMirror/Monaco，不引入 WYSIWYG）；`Editor` 的 textarea 输入保留，仅把补全候选来源改为 Host 查询并减少父组件无效 props 重建。
- 不改 `GraphView.tsx`、`layout.ts`、`graph.css`、`workspace.css`、`styles.ts`、`use-stored.ts` 的既有输出；不在 `libs/` 内引入任何第三方布局/图谱依赖。
- 不做跨插件索引进程外守护服务、不做分布式缓存、不改 `dsh-storage-domain` 表结构（`STORAGE_SCHEMA_VERSION` 保持 1，`tables` 保持 `{}`）。
- 不为未安装 `force-graph` 的环境提供新依赖安装引导以外的新功能（`force-graph` 已是本插件直接依赖，`createForceGraph` 注入方式不变）。

## Decisions

### D1. 用三阶段索引状态机替代单一 `isIndexed` 全量闸门，去掉长驻重型 Foam 对象

**选择**：`VaultIndex` 内部维护显式阶段标志 `treeReady`、`metadataReady`、`searchReady`（替代仅以 `workspace && miniSearch` 判断），保留 `VaultIndex.queue` 作为所有**元数据提交**的唯一串行化队列，并保证每次「异步读取/解析 → 同步内存提交」两段式执行（同步提交段内部没有任何 `await`，JS 单线程保证读者只看到完整快照）。

各阶段持有数据（均为自管轻量结构，不再长期驻留 `FoamWorkspace`/`FoamGraph`/`FoamTags` 及其完整 AST）：

| 阶段 | 输入 | 产出的内存结构 | 完成的读取接口 |
| --- | --- | --- | --- |
| 1. 目录扫描 `tree` | 磁盘 `readdir`+大小 `stat`（D2） | `scannedNotes`（`relPath`、`size`）、`folders: string[]`、`scanAbnormal: Map<relPath, reason>`、`fileStatMap: Map<relPath, FileSig>`、`treeCache`（`TreeNode[]`） | `tree.list`（`ensureTree`） |
| 2. 元数据 `metadata` | 阶段 1 文件 + 快照命中项 + 仅对未命中/变更文件读正文解析 | `notes: Map<relPath, IndexedNoteMeta>`（含 `title`/`titleLower`/`pathLower`/`tags`/`headings`/`links`（内部附行内起止字符偏移）/`content`/`lines`）、`basenameExact`、`basenameLower`、`lowerRelToPaths`、`outLinksBySource`、`inLinkSources`（权威反向目标→来源集合）、`sourcesByLookupKey`、`fileStatMap`、`tagCounts`、精确计数器 `noteCount`/`linkCount`/`tagCount` | `overview.get`、`graph.get`、`graph.local`、`graph.layout`、`tags.list`、`note.backlinks`、`note.quickOpen`、`note.resolveLink`、`note.read`（仅用缓存元数据加速） |
| 3. 全文检索 `search` | 阶段 2 的 `title`/`path`/`content`/`tags` | `miniSearch` 实例与 `searchReadyPromise` | `note.search`（非空 query 时 `await ensureSearch`；`query` 为空纯标签筛选只需 `ensureMetadata`） |

- `isIndexed()`（`vault.list` 的 `indexed` 字段）返回 `metadataReady`；现有测试只在 mock 数据里提供该布尔字段，无行为断言依赖它等于全文就绪。
- `revision` 规则：
  - 初始 0；阶段 1 首次提交变为 1（若新 `KnowledgeService` 冷启动前已有快照也只算一次提交）。
  - 阶段 2 提交使元数据/链接/abnormal 相对当前已发布状态发生变化时 `revision + 1`（典型冷启动从 1 变 2）。
  - 每次增量写入/外部对账提交：仅当树条目、abnormal、标题、标签、链接、路径集合或 `noteCount`/`linkCount`/`tagCount` 任一实际变化时 `revision + 1`；纯 body 变化但链接/标签/标题均未变时仍递增一次（因为 `note` 元数据与搜索文档可能变，且 `lastOpened` 语义保持单调递增可预期），但用单独脏标记 `graphDirty`/`overviewDirty`/`treeDirty` 只失效受影响缓存。
  - 全文检索完成**不递增** `revision`（只把 `stage` 从 `'metadata'` 推进到 `'search'`/`'ready'`），避免全文建好触发客户端重拉图谱与重排。
  - 磁盘零变化且快照/内存一致的 `index.refresh`：`revision` 严格不变（对应现有 `workspace.test.mjs` 测试）。
- 快照校验与首屏交互：`VaultIndex` 启动后台流水 `startPipeline()`，阶段 1 先尝试读持久快照（D6）并做快速元数据扫描校验；若快照完整有效，直接以快照元数据 + 磁盘差异补丁一次性进入 `metadataReady`（冷重启无变更时阶段 2 几乎零解析）；否则阶段 1 提交目录树后立刻后台推进阶段 2 与阶段 3。`tree.list` 只 `await ensureTree(signal)`，其余接口按上表 `await ensureMetadata(signal)` 或 `await ensureSearch(signal)`。沿用并抽出现有 `waitForShared(promise, signal)` 帮助函数：调用方 `signal` abort 只 `reject(new KbError('CANCELLED', ...))` 并移除监听，不 abort 共享构建本身。
- `tree.list` 的异常项两阶段一致性：扫描阶段已知大小超限 `abnormal`（`reason` 字符串保持 ``File exceeds maxNoteBytes (${size} bytes)`` 不变）；NUL/非 UTF-8 异常在阶段 2 提交时并入 `abnormalFiles` 并置 `treeDirty` → 若 `abnormal` 集合与阶段 1 不同则 `revision` 递增并刷新 `treeCache`。阶段 2 完成前 `overview`/`graph`/`note.backlinks` 因 `await ensureMetadata` 不会读到半解析数据；`kb_list` 工具内部调 `service.getTree` 时传内部选项 `{ fullMetadata: true }`（或 `kb_list` 先 `ensureMetadata`），使智能体拿到的 `kind: 'abnormal'` 永远包含编码异常判定，而用户界面目录树能在扫描后几十毫秒先显示。

**备选方案与否决理由**：
- *保留 `FoamWorkspace`/`FoamGraph` 并用 `workspace.set/delete` + `graph.monitor()` 增量更新*：虽然 `foam-core` 支持增量事件，但 `FoamGraph` 的链接解析走 `workspace.resolveLink`/`workspace.find`，其目录 index 与引用歧义规则与本插件 `resolveWikilinkTarget` 的显式 basename 消歧口径不完全一致（现有代码也只取 Foam wikilink 原始列表后自行解析），同时 `FoamWorkspace` 驻留全部 `Resource` AST（`sections`/`blocks`/`tasks`/`footnotes`）内存大，`computeWikilinkRenameEdits` 内部仍会 `buildFutureWorkspace` 全量复制 TrieMap（O(N)）。去掉长驻 Foam 三件套、只保留 `createMarkdownParser` 做纯函数单篇解析，内存和增量路径都更可控。
- *阶段 1 目录树就用无 `stat` 的 `readdir` 结果先出、大小超限后补*：需要额外一次树刷新且 `abnormal` 闪动；20k 文件并发 64/128 的 `stat` 实测只增加约 30–40 ms（合计约 40 ms），扫描阶段一次性带大小 `stat` 更稳。

### D2. 高速目录扫描与基于已验证目录链的文件描述符读取

**扫描 `scanMarkdownFiles` / `scanFileStats`（`vault-fs.ts`）**：
- 用动态任务数组 + `inFlight: Set<Promise>` 的 `Promise.race` 并发池（目录并发 `DIR_CONC = 64`，每目录内 `.md` 文件 `stat` 并发随池上限合计约 64–128，禁止无限 `Promise.all` 一次发出 20k `stat` 以免 libuv 队列与内存尖峰）迭代遍历；终止条件为 `cursor >= tasks.length && inFlight.size === 0`（无手工 `wake` 锁，避免多 worker 睡眠唤醒丢失死锁——原型已验证 P50 38–44 ms）。
- `fs.readdir(abs, { withFileTypes: true })` 直接给 `Dirent.isSymbolicLink()`/`isDirectory()`/`isFile()`，**不再对每个条目 `fs.lstat`**；符号链接一律跳过且不下钻；`.foam`（含 `.foam/cache`、`.foam/trash`）、`.obsidian`、`.git`、`node_modules` 与 `ignoreMatchers` 命中的相对路径直接跳过（`isIgnored(relPath)` 保持现有逻辑与配置忽略规则）。每个目录项名称来自文件系统 `readdir`，不含 `/`、`..`，拼出的 `relPath` 天然是相对库根的安全路径。
- 只对 `.md`（`name.toLowerCase().endsWith('.md')`）做有界并发 `fs.stat` 读取 `size/mtimeMs/ctimeMs/ino`：大小超限记 `abnormal`（原因文案同现状），其余记 `note`；非 `.md` 文件与现状一致不进 `scanned` 树节点。目录项推入 `folders`。目录内部 `readdir` 排序保留（复用单个 `Intl.Collator` 实例 `collator.compare` 替代每次新建 Collator 的 `localeCompare`）。
- `signal?.aborted` 在每个目录任务开始前与解析循环批次处检查，取消抛 `KbError('CANCELLED', ...)`，调用方取消行为与现状一致。

**批量读取 `readScannedNoteFast(relPath, signal)`（供阶段 2 批量索引用）**：
- 仅接受本次遍历收集的 `relPath`（或先过纯字符串 `validateVaultRelativePath(relPath)` + `isIgnored` 复核，零 syscall）。因为路径每一段都来自上述已跳过符号链接的 `readdir` 目录链，`absPath = path.join(canonicalRoot, ...relPath.split('/'))` 必然位于 `canonicalRoot` 下且父目录链不含符号链接。
- `fh = await fs.open(absPath, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))`；`O_NOFOLLOW` 保证最后一级若在扫描后被偷换成符号链接会直接 `ELOOP` 失败而不跟随。捕获 `ELOOP` 映射为与现状 `SYMLINK_FORBIDDEN` 一致的 `KbError('SYMLINK_FORBIDDEN', ...)`，上层批量任务按现状计入 `abnormal`（扫描阶段本来就跳过的符号链接不会进入批量列表，因此 `knowledge-notes.test.mjs` 中 `escape-link.md` 仍不出现在树与统计里）。
- 用同一文件描述符做 `st1 = await fh.stat()`（非文件拒绝、大小超限 `FILE_TOO_LARGE`）→ `bytes = await fh.readFile()` → `st2 = await fh.stat()`（比对 `size`/`mtimeMs`/`ino`，不一致按现状重试至多 3 次；fd 本身绑定 inode，目录项被改名替换也不会读到别的文件内容）→ `bytes.includes(0)` 抛 `UNSUPPORTED_ENCODING`（原因文案保持与 `readNote` 一致）→ `new TextDecoder('utf-8', { fatal: true }).decode(bytes)`（失败 `UNSUPPORTED_ENCODING`）。`version` 仍用 `computeContentVersion(st2, bytes)`（含 mtime/size/ino/SHA-256 前 16 hex），`fileStatMap` 记录本次签名。`fh.close()` 放 `finally`。
- 批量读取并发用 `Promise.race` 池 `READ_CONC = 32`（原来是 16 一批 `Promise.all` 栅栏式等待最慢一个，改为平滑工作窃取池消除批间尾延迟），解析同样在该池内紧跟读盘执行（读一篇解析一篇，避免先把 20k 正文全部堆进 `contentMap` 再统一解析造成双份驻留）。

**直接 `readNote(relPath, signal)`（用户点开/工具读取/外部冲突校验）**：
- 保留现有 `resolveContainedPath(relPath)` 全链路安全检查与 `lstat`/非文件/`maxNoteBytes`/NUL/UTF-8/CAS 校验语义（测试直接断言 `../outside.md`、绝对路径、`escape-link.md`、`.foam/...`、NUL 的错误码，一个都不动）。
- 小优化：`dshFs.resolve(canonicalRoot)` 的根结果在 `VaultFs` 实例内缓存一次，不再每次重算；`store` 的 `lastOpenedNoteByVault[vaultId] === cleanRel` 时不调 `saveState`（值没变跳过写盘，值变了立即 `saveState` 不做异步防抖，保证重启耐久性与并发偏好测试不受影响）。

### D3. 单遍元数据扫描与 O(1) 双链解析（含等价性证明）

**元数据提取**：
- 每篇内容只运行一次流式行扫描（不生成 `{ line, text }[]` 中间数组）：逐行维护代码围栏状态（规则与原 `stripCodeBlocksAndInlineCode` 完全一致：去前导空白后 ` ``` ` 或 `~~~` 开/闭、`line.slice` 比较 fence 前缀），非围栏行执行与原函数相同的 ``line.replace(/`[^`]*`/g, '').replace(/<!--.*?-->/g, '')`` 得到剥离文本 `stripped`：
  - 标题：对 `stripped` 匹配原正则 `/^(#{1,6})\s+(.+?)\s*#*$/`，按原规则收集 `{ level, text: match[2].trim(), line: lineNo }`；同时记录第一个 `level === 1` 的标题供 `title` 首选（与原 `extractTitle` 的 `headings.find(h => h.level === 1)` 完全一致；无 H1 时用 `resource.title.trim()` 或文件名 stem 兜底）。
  - Markdown 相对链接：对 `stripped` 用原正则 `/(?<!!)\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g`、原 scheme 过滤与 `rawTarget.split('#')`、`.md` 后缀与 `normalizeRelativeLink` 规则，生成与现状逐项相同的 `kind: 'markdown'` `NoteLinkRef`（`exists` 在 commit 阶段根据最新 `notes` 路径集合 `byPath.has(normalizedPath)` 判定，不在读取阶段判，避免读到未提交状态）。
- `parser.parse(uri, content)`（复用单个 `createMarkdownParser([])` 实例）仍用于取得与现状完全一致的 `resource.tags`（过滤纯数字标签规则不变）、`resource.title` 兜底与 `resource.links` 中 `type === 'wikilink'` 的项（`rawText`、`range`、行号、`alias`/`heading`/`target` 按现有第 442–459 行相同字符串拆分逻辑生成 `NoteLinkRef`，并额外在内部 `IndexedLink` 上记录 `startChar`/`endChar` 供精确替换，不暴露到对外契约字段）。单遍提取出的标题与相对链接替代原 `extractHeadings`/`extractRelativeMarkdownLinks` 的重复扫描，结果逐项 `deepEqual` 由差分测试保证。

**预建索引 Map（每次提交同步更新）**：
- `basenameExact: Map<stem, string[]>`（`stem = relPath.slice(0, -3)` 取末段，大小写敏感）；
- `basenameLower: Map<lowerStem, string[]>`；
- `lowerRelToPaths: Map<lowerRelWithMd, string[]>`（处理大小写折叠后同路径冲突的多候选情况）；
- 值数组只在同一 Map 桶内维护，输出 `ambiguousCandidates` 时用 `[...list].sort()`（默认 UTF-16 code-unit 排序，与原 `exactBase.sort()` 完全一致）。
- `lookupCache: Map<string, Resolution>` 按 `target` 字符串缓存解析结果；`resolveWikilinkTarget(target)` 严格按原优先级：
  1. `clean = target.replace(/\.md$/i, '')`（与原第 527 行完全相同的单次后缀剥离正则）；
  2. `clean.includes('/')`：`exactRel = clean + '.md'` 先查 `byPath.has(exactRel)` → 唯一即返回；再查 `lowerRelToPaths.get(exactRel.toLowerCase())` → 1 个返回 `resolvedPath`、>1 返回排序 `ambiguousCandidates`、0 返回 `{}`；
  3. 无 `/`：先 `basenameExact.get(clean)`（1 resolved / >1 ambiguous / 0 继续），再 `basenameLower.get(clean.toLowerCase())`（同规则），再空 `{}`。
- **等价性证明（替代原 `workspace.listByIdentifier` 兜底）**：已核实 `foam-core` `URI.getBasename()` = `posix.basename(path)`（含 `.md`），`listByIdentifier(clean)` 的键为 `getTrieIdentifier(clean)`（无 `.md` 时生成 `clean/` 前缀，匹配不到以 `md.` 开头的 trie 键）与 `mdNeedle`（`md.<clean小写>/` 前缀，只匹配文件名段为 `clean` 大小写折叠的 `.md` 文件）；当结果数 >1 时又过滤 `getBasename() === clean || getBasename() === clean + '.md'`，即最终 `matchedRels` 必满足 `path.posix.basename(rel, '.md') === clean`（大小写敏感相等）——这是 `exactBase` 的真子集。当 `exactBase` 为空时 `matchedRels` 必为空。因此省略 `listByIdentifier` 兜底在数学上与原函数结果完全一致。

### D4. 精确增量更新、反向索引与 MiniSearch 并发协议

**倒排与反向结构**：
- `outLinksBySource: Map<sourceRelPath, IndexedLink[]>`（即 `notes.get(source).links`）；
- `inLinkSources: Map<targetRelPath, Set<sourceRelPath>>`（权威入链来源集合：只收 `link.resolvedPath` 非空且非多候选歧义的链接，天然排除歧义边，对应 `getBacklinks` 与 `overview` 规则）；
- `backlinkItemCache: Map<targetRelPath, BacklinkItem[]>`（惰性计算并缓存单目标反向链接列表，含 `excerpt = lines[line-1].trim().slice(0,160)`，排序用共享 `collator.compare(a.sourcePath, b.sourcePath) || a.line - b.line`，与原 `getBacklinks` 输出完全一致）；
- `sourcesByLookupKey: Map<lookupKey, Set<sourceRelPath>>`：每个来源笔记对每个用到的链接键登记一次（Set 语义去重）。键规则：
  - wikilink `target` 清洗为 `clean = target.replace(/\.md$/i, '')` 后：含 `/` → 只加 `wrel:${clean.toLowerCase()}`；不含 `/` → 只加 `wstem:${clean.toLowerCase()}`；
  - markdown 链接 `normalizedPath`（非空时）→ 加 `md:${normalizedPath}`。

**增量提交 `commitIncremental(delta)`（全部在 `VaultIndex.queue` 串行链上执行，磁盘 I/O 与解析在提交前的异步阶段做完）**：
1. 输入 `delta`：明确变化的笔记路径及新正文解析产物（`changed: Map<relPath, ParsedNote>`）、删除路径 `deleted: Set<relPath>`、文件夹集合变化。先计算受影响目标键：
   - 对每个新增/删除/改名的路径 `p`：取其 stem `s`，加入 `wstem:${s.toLowerCase()}`；加入 `wrel:${relPath.toLowerCase()}`；对每个被删除或新增的 Markdown 链接目标路径加入 `md:${p}`（`resolvedPath` 由 `byPath.has(normalizedPath)` 决定，所以路径增删会影响所有 `normalizedPath === p` 的来源）。再对发生路径改名 `old → new` 的旧路径同样处理。
   - `affectedSources` = 所有 `changed` 键 ∪ 所有 `deleted` 键 ∪ 上述每个 `lookupKey` 在 `sourcesByLookupKey` 中命中的来源路径。
2. 同步提交段（无 `await`）：
   - 从 `notes` 移除 `deleted`；写入/替换 `changed` 的 `IndexedNoteMeta`；维护 `basenameExact`/`basenameLower`/`lowerRelToPaths`/`fileStatMap`（为保持数组有序或 Set 简化，`basenameExact` 等桶内值用 `string[]`，单文件改动只增删对应桶，桶大小通常 1–3，成本 O(1)；删除整路径时用桶内 `indexOf` 移除并清理空桶）。
   - 对所有 `affectedSources` 中仍存在于 `notes` 的笔记：先从旧的每个链接 `resolvedPath` 对应 `inLinkSources` 移除该来源，从 `sourcesByLookupKey` 移除其旧键（桶空则删）；然后对其每条链接重算解析（wikilink 走 D3 纯 Map 函数，markdown 查 `byPath.has(normalizedPath)`），写回链接的 `resolvedPath`/`broken`/`ambiguousCandidates` 与 `title`（`title` 只随该笔记自身内容变，`affectedSources` 中非 `changed` 笔记正文不变但为统一重算链接对象直接基于原 `content`/`lines`/解析缓存更新链接数组即可，无需重新跑正文扫描），再登记新 `inLinkSources`/`sourcesByLookupKey`；同时把该来源旧链接 `resolvedPath` 与新链接 `resolvedPath` 集合、以及所有 `changed` 笔记自身的全部链接目标加入 `affectedBacklinkTargets`（因为 `excerpt` 行文本可能因 body 改动而变）。
   - 更新文件夹集合与 `abnormalFiles`；精确维护 `noteCount`（`notes.size`）、`linkCount`（每次对受影响来源先减去其旧权威已解析链接数再累加新权威已解析链接数，自维护整数差量 O(受影响链接数)；歧义不计入与原 `overview` 第 696–699 行一致）、`tagCounts`（对 `changed`/`deleted` 笔记差量增减每标签计数，删到 0 删除键）。
   - 对 `affectedBacklinkTargets` 从 `backlinkItemCache` 删除缓存项；失效 `tagTreeCache`、`overviewCache`、`treeCache`（若树签名——folders/notes paths/abnormal 集合与各自 reason 拼接哈希——变化才标记 `treeDirty`）；若节点集合/标题/tags/group/边集合哈希与上次 `graphSignature` 不同才置 `graphDirty` 并使 `graphModelCache`/`graphNodeById` 失效（纯 body 保存不失效图模型，配合客户端 `graphModelsEqual` 双保险）。
   - MiniSearch 增量（若 `searchReady` 已为 true）：对每个 `deleted` 调 `miniSearch.discard(relPath)`（已核实 `discard` 只需 id，安全；不用需要未变原文档的 `remove()`），对每个 `changed` 调 `miniSearch.replace(doc)`（已核实其内部 `discard(id) + add(doc)`，不会损坏倒排）；`MiniSearch` 默认自动 vacuum 已开启，无需手动高频调用。
   - 若 `!searchReady` 且全量后台构建正在跑：把 `{ id: relPath, doc: docOrNull }` 追加进 `pendingSearchOps`（`doc === null` 表示删除）。
   - 若任何已发布状态（含 `noteCount` 等统计、链接或树）变化则 `revision += 1`；首次初始化按 D1 规则置位。

**初始全文索引 `buildSearchIndex`（后台异步、不阻塞前两阶段）**：
- 在进入 `search` 阶段时于同步瞬间抓取 `docsSnapshot = [...notes.values()].map(toSearchDoc)` 与 `snapshotRevision = revision`，新建局部 `const local = new MiniSearch(options)`（配置、`fields`/`storeFields`/`boost`/`combineWith: 'AND'`/`prefix: true` 与现状逐字相同，`tokenize` 换成等价快版 `tokenizeForSearch`）。
- 分块 `CHUNK = 200` 调 `local.addAll(docsSnapshot.slice(i, i + CHUNK))`，块间 `await new Promise<void>(r => setImmediate(r))`（Node `setImmediate` 让出事件循环且不产生 `setTimeout(0)` 的约 1 ms 钳制；每块约 8–15 ms，Host 事件循环间隙充足）。每个块开始前检查 `buildAbort.signal.aborted` 或 `disposed`，中止则直接丢弃局部 `local` 引用退出。
- 全部块完成后，回到 `VaultIndex.queue` 排队执行**同步提交**：再次确认未取消且当前仍处于 `search` 阶段（若期间多次触发只取最新有效构建，旧构建结果作废），对 `pendingSearchOps` 中所有在 `snapshotRevision` 之后累计的操作按顺序 `local.replace(op.doc)` / `local.discard(op.id)` 重放（重放前若同一 id 多次出现可先合并成 Map 只保留每 id 最终状态，减少重复 `discard/add`），清空 `pendingSearchOps`，最后原子 `this.miniSearch = local`、`this.searchReady = true`、更新 `stage` 并 resolve `searchReadyPromise`。**读者在 swap 前只读旧实例或等待 `searchReadyPromise`，永远不会看到半满索引；swap 与重放在同一无 `await` 同步段内完成，因此重放后的索引精确对应当前 `revision` 的元数据。**
- `searchFullText` 的非空查询先 `await this.ensureSearch(callerSignal)`（共享等待，单个请求取消不影响构建），然后走与原第 797–848 行完全相同的检索、tag 过滤、substring 兜底（可只对 MiniSearch 未命中的补充扫描 `notes`——保留原全量兜底以确保单 CJK 字与标点命中不丢；大库兜底耗时 ~20k 次 `includes` 实测约 10–25 ms 可接受，若优化可对预存 `titleLower/pathLower/contentLower` 直接 `includes` 省去每次拼接与 `toLowerCase` 分配——预存 `contentLower` 多占一份小写字符串内存约 30MB，折中只预存 `titleLower`/`pathLower` 并对 body 用原 `toLowerCase` 或直接 `note.content` 小写缓存；基准里记录该项耗时，不影响 10 倍目标）、行号/片段提取与排序（`collator.compare` 替代 `localeCompare` 保持同序）逻辑。`query` 为空（纯 tag 筛选）只 `await ensureMetadata` 走原过滤排序路径，不强制等全文索引。

**`tokenizeForSearch` 等价提速版**：
- 一次 `lower.match(/[a-z0-9_-]{2,}|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+/g)` 得到交替的词/CJK 段数组；对每段用首字符 code `< 0x80`（或正则 `/^[a-z0-9_-]/`）判别拉丁段直接 `push(r)`（正则已保证长度 ≥2），CJK 段按原 `length === 1` 单字、`length >= 2` 切相邻 bigram（`slice(i, i+2)`）逻辑输出。避免原实现逐字符 `for (const ch of lower)` + `CJK_CHAR.test` + 字符串 `+=` 拼接。单元测试对 ASCII/CJK 混合、单字、连续标点、emoji、数字下划线连字符等语料断言新旧两版输出数组 `deepEqual`。

### D5. 无全量 rebuild 的写接口、改名规划与外部对账

**写接口同步一致性（`service.ts`）**：
- `createNote`/`saveNote`/`createFolder`/`deleteNote`/`restoreTrash` 仍在 `enqueueWrite` 与 `VaultIndex.queue` 保护下执行：先执行磁盘操作（`createNote`/`replaceNoteIfVersion`/`createFolder`/`moveToTrash`/`restoreFromTrash` 的原子写与 CAS 全部原样保留），随后立即调用对应的 `idx.applyLocal*`（内部 `await ensureTree/Metadata` 若尚未就绪——写接口首次调用时与初始流水线在队列中串行衔接，不会重复全量读）把**本次已写盘并已知的精确路径集合**做 `commitIncremental`（直接用刚写入的正文，不再重读刚写的文件：`saveNote` 的 `bytes` 已在内存，`createNote` 的 `content` 已在内存，`fileStatMap` 用写入后 `lstat` 一次更新，避免 watcher 稍后报脏时再重读——watcher 事件若到达先比对 `fileStatMap` 签名一致即直接丢弃）。`createFolder` 只更新 `folders` 与 `treeCache`（无需重读任何笔记正文，若新增空文件夹不改变 `graph`/`overview` 计数则不触发图缓存失效）。
- `VaultIndex.rebuild(signal)` 公共方法保留名称以兼容 `workspace.test.mjs` 直接 `idx.rebuild()` 调用（第 576 行），语义实现为「执行一次增量磁盘对账 `reconcileFromDisk`，若磁盘有变化则增量提交并更新索引；若索引从未初始化则先跑阶段 1+2」，保证测试 `await fs.writeFile(external.md); await idx.rebuild(); idx.getGraph()` 立即包含 `external.md` 且返回后索引一致（`idx.rebuild` 等待元数据提交完成；MiniSearch 若已就绪同步更新，未就绪时加入流水——`idx.rebuild` 为保持原语义可额外 `await ensureSearch`? 测试第 558–589 行 `rebuild` 后只查 `getGraph`，但若别的测试在 `rebuild` 后查 `note.search`，让 `rebuild` 等待元数据且把搜索更新排入串行链并由 `note.search` 自己 `ensureSearch` 已足够保证 `note.search` 读到最新——无需让 `index.refresh` 等待全量搜索构建，这正是 `index.refresh` 保持 ≤90 ms 的关键）。`index.refresh` 与 `rebuild` 因此都快。
- `readNote` 不等待全库 `ensureMetadata`：
  - 先走 `idx.vaultFs.readNote(cleanRel, signal)` 从磁盘读到最新正文与 `version`（保留安全与 CAS 所需新鲜度）；
  - 若 `metadataReady` 且 `fileStatMap.get(cleanRel)` 的签名与刚读到的 `(size, mtimeMs, ino)` 一致，直接复用缓存 `title/tags/headings/links`（O(1)）；若尚未 `metadataReady` 或磁盘签名与缓存不同（外部刚改过但还没对账），仅对**这一篇**运行 D3 单篇解析（用临时路径集 `byPath` 解析其链接目标存在性；`metadataReady` 时用真实 `byPath` 判 `exists` 与 basename Map 解析 `resolvedPath`，未 `metadataReady` 时若 `treeReady` 用扫描得到的全部 `.md` 路径构建临时只读 basename Map 也可精确解析——约 5 ms，仍远快于等全库索引），返回的 `NoteDocument` 字段与现状完全一致。`readOnly: false` 等固定字段不变。
  - `reconcileNote`（客户端外部修改对账）：给 `note.read` payload 增加可选 `knownVersion?: string`；Host 在 `readNote` 读完文件算出 `read.version` 后若 `=== knownVersion`，只返回轻量 `result`（可选字段 `unchanged: true` + `path`/`version`/`sizeBytes`，不附 `content`/完整 `links` 或附精简字段——为契约清晰新增独立轻量 action `note.stat`：`result: { path, version, sizeBytes, exists: true }`，不存在时返回 `NOT_FOUND` 错误信封，`note.read` 不加分支保持简单！客户端 `reconcileNote` 用 `note.stat` 比对 `version`：相等只更新无内容（不 setNote 触发重渲染或仅当 meta 版本变才更新），不等才调 `note.read` 按原冲突/载入逻辑处理；`NOT_FOUND` 按原逻辑关闭未脏笔记）。这样每 1.5 s 聚焦对账当前笔记也只传几十字节 JSON、不触发 `saveState`。

**改名/移动（`renameOrMoveNote`）**：
- 去掉第 330 行与第 386 行两次 `await idx.rebuild()`。
- 规划前新鲜度保证：先 `await idx.ensureTree/Metadata`（确保索引可用；若未初始化只需一次阶段 1+2，后续不再全量），再对 `cleanOld` 与候选引用来源（来自 `inLinkSources.get(cleanOld)` ∪ `sourcesByLookupKey` 中 `cleanOld` 对应的 `wstem:`/`wrel:`/`md:` 键的来源并集）做有界并发 `fs.stat` 比对 `fileStatMap`，**只对磁盘签名变化的来源文件与 `cleanOld` 本身**重读并局部增量提交；随后基于已刷新索引运行 `planRenameEdits`。
- `planRenameEdits` 不再调用 `computeWikilinkRenameEdits`（避免 O(N) 复制 TrieMap 和 `FoamGraph` 口径差异），直接用本插件 `notes` 的权威解析结果：
  - 遍历候选来源（只需遍历 `inLinkSources.get(cleanOld)` 与按 `wstem/wrel` 键查到的可能改目标文本的来源，无需扫描全部 20k 篇 `note.links`；或安全起见遍历 `sourcesByLookupKey` 对 `cleanOld` 相关键的并集——规模就是引用方数量）：
  - wikilink 改写条件：`l.kind === 'wikilink' && l.resolvedPath === cleanOld`（歧义链接 `resolvedPath` 为 `undefined` 自动排除，`skippedAmbiguous` 统计仍遍历含 `ambiguousCandidates.includes(cleanOld)` 的候选来源计数，保持返回值口径与原第 867–875 行一致）。
  - 新 wikilink 目标文本 `identifier`：用**应用移动后的未来路径集合**计算——若新文件 stem 在未来 `basenameLower` 中唯一则用 `stem`；否则用未来路径后缀消歧（把 `newRelPath` 去 `.md` 后的路径段倒序，从最短后缀逐段加长，直到该小写后缀在所有同小写 basename 的未来路径中唯一；目录层级分隔保留 `/`）。若原 `link.target` 以 `.md` 结尾且该后缀形式在未来路径中不冲突，保持带 `.md` 后缀风格（与原 Foam `getIdentifier` 对标准 `.md` 返回无后缀名的常见行为一致——现有测试 `[[target]] → [[renamed-target]]` 与 `[[b]]` 均断言无 `.md` 后缀的干净结果）。链接文本保留原 `#heading` 与 `|alias`：从原 `l.raw` 解析出的内部结构重组为 `[[${identifier}${heading ? '#'+heading : ''}${aliasPart}]]`（其中 `aliasPart` 保留原 raw 中 `|` 后的原始别名字符串，避免 trim 差异）。若原 `l.raw` 是嵌入 `![[...]]`（在生成 `links` 时记录内部 `prefix`/`startChar`/`endChar` 精确区间），替换区间严格覆盖原链接字面量 `[startChar, endChar)`。
  - 同一行多处编辑按 `endChar` 降序做字符串 slice 拼接（消除偏移失效），不同行按行倒序应用到 `lines` 副本再按原换行符 join；Markdown 相对链接改写也用同样的行/列精确区间或逐链接定位替换（不再用会误伤首个同字符串的 `updated.replace(link.raw, ...)` 盲替换；若相邻两链接同行用区间倒序应用），生成的链接格式（`[${alias ?? basename(newRelPath,'.md')}](./${relative})`，`./` 前缀规则与原第 923–930 行一致）保持与原测试期望的字符串一致（实施时先跑 `workspace.test.mjs` 第 439–461 行与 `knowledge-notes.test.mjs` 第 250–258 行校准精确字符串输出，必要时为精确兼容单链接场景保留与原格式逐字一致的模板）。
  - 移动前并行（`READ_CONC` 池）读取所有待改写文件的当前 `version` 作为 `expectedVersions`（替代串行 `for await readNote`）；`movePath` 后按原顺序逐文件 `replaceNoteIfVersion`（保留二次版本校验与 `pendingFiles` 收集，失败不静默丢）与原 `rewriteOwnRelativeLinks` 处理自身相对链接。
  - 结束后一次性 `commitIncremental`（旧路径删除 + 新路径与所有 `updatedFiles` 新内容/元数据），`revision` 只递增一次；随后执行 `repointNote`（收藏/上次打开路径更新，`saveState` 只在确实变更时写）。磁盘上 `moveToTrash`/`restoreFromTrash` 同理走增量 `commitIncremental`（`moveToTrash` 若是文件夹按现状只接受笔记/路径——`deleteNote` 传 `relPath`，`moveToTrash` 支持目录但服务只在校验后调单路径；若为文件夹移动用增量 `applyPrefixMove(oldPrefix, newPrefix)` 处理前缀下所有已索引笔记而不读未变正文）。

**外部对账 `reconcileFromDisk(signal)`（`index.refresh` 与聚焦/手动同步/`fs.watch` 触发共用）**：
- `VaultFs` 新增 `scanFileSignatures`：与 D2 同一并发扫描器，收集全部文件夹、`note`/`abnormal(仅大小超限)` 列表与 `sigMap: Map<relPath, FileSig>`（`FileSig = [size, mtimeMs, ctimeMs, ino]`），**不读文件正文、不算哈希**。
- 与当前 `fileStatMap` 对比得到 `added`、`deleted`、`changed`（`size`/`mtimeMs`/`ctimeMs`/`ino` 任一不同，或该路径在 `watchDirtyPaths` 集合中），以及 `folder` 集合差集。`watchDirtyPaths` 来自 `fs.watch`（创建/修改/重命名回调把已知相对路径加入集合；事件 `filename` 为 `null` 或非字符串时置 `watchDirtyAll = true` 全量比对签名但仍只读签名有差异的文件——因为 `filename: null` 时签名 diff 仍会捕获内容变化，为兜底粗时间戳文件系统在 `watchDirtyAll` 时对非符号链接常规笔记按每轮上限分批强制复核内容或退化为仅当签名变化提交，避免性能崩塌；在 `notes-large-vault-performance` 差分测试中验证外部 `fs.writeFile` 立即 `index.refresh` 必被发现——测试环境签名 diff 已 100% 覆盖）。
- 若四者皆空且无 `tree`/`abnormal` 差集：直接返回，不改 `revision`，不重排任何队列。若存在差异：只用 D2 `readScannedNoteFast` 读取 `added ∪ changed` 的正文并做单篇解析（`READ_CONC` 池），跑 `commitIncremental` 一次原子提交并 `revision + 1`。因此插件自身刚保存的文件因 `fileStatMap` 已在写入提交时更新，下一轮 `fs.watch` 或 `index.refresh` 比对签名完全一致，不会二次重读也不会二次递增 `revision`（满足 spec `自身落盘不产生二次伪外部变更`）。

### D6. `.foam/cache/` 可丢弃派生快照与布局坐标缓存

所有持久缓存都是纯加速层（对应 `索引与外部变化` 既有「可在任意时刻丢弃重建」语义），开关由 `config.persistentIndexCache` 统一控制（默认 `true`）；关闭时**完全不创建、不读取、不写入** `.foam/cache/` 目录（已有缓存文件留在磁盘也不读，或被忽略——spec `关闭持久缓存后不读写缓存目录` 要求不创建或写入，已有旧文件不读取也不清理删除更安全，只保证不创建/不写）。

- **索引快照文件**：`.foam/cache/index-snapshot.json.gz`（NDJSON 行集合格式经 `node:zlib` 异步 `gzip` 压缩；读写均在异步 threadpool 执行）。
  - 第 1 行 header JSON：`{ magic: 'dsh-kb-index', version: 1, canonicalRoot, configHash, noteCount, bodyBytes }`，其中 `configHash` = SHA-1(`JSON.stringify([sortedIgnoreGlobs, maxNoteBytes])`)。
  - 后续每行一个笔记 JSON：`{ p: relPath, sig: [size, mtimeMs, ctimeMs, ino], t: title, tags, h: headings, l: links(不含内部偏移或含可选偏移), c: content }`；最后一行 trailer：`{ end: true, count, checksum }`（`checksum` 为对全部记录行字符串拼接的流式 SHA-1，写时边写边算、读时校验——任何截断、单行篡改、漏行都会校验失败，避免部分有效被误用）。所有字符串都经 `JSON.stringify`，换行/控制字符不会破坏 NDJSON 行边界。
  - **读取**：仅当 `persistentIndexCache` 为 true 且文件大小 ≤ 512 MB（防异常大文件撑爆内存）时读取；`gunzip` 后在主线程按行分片（每 400 行）`JSON.parse` 并校验 schema/类型，片间 `setImmediate` 让出事件循环；校验 header 的 `magic/version/canonicalRoot/configHash` 与 trailer 的 `count/checksum` 全通过才算候选快照；随后仍需跑真实磁盘 `scanFileSignatures` 得到当前磁盘 `sigMap`，逐文件比对快照 `sig` 与磁盘 `sig`：完全一致的直接采用缓存解析产物，不一致或磁盘新增的走 D2 快读重解析，磁盘已删除的丢弃。**因此外部修改绝不被旧快照掩盖，快照只省去未变文件的解析与单文件内容读取/SHA-256。** 任一步失败（ENOENT 除外静默视为首次无缓存）、JSON 错、checksum 错、schema 错一律捕获并回退普通全量扫描解析，不写错误到面板。
  - **写入**：不阻塞写接口返回。在每次元数据提交后把 `snapshotDirty = true`，由 5 s 防抖定时器触发后台生成并原子写入（先写 `.foam/cache/.index-snapshot-<pid>-<uuid>.tmp` 后 `fs.rename` 到目标名；目录 `mkdir({ recursive: true })` 只在确实要写缓存时创建）；`dispose()` 时清理防抖定时器，若有正在进行的写任务最多等待 1.5 s（超时即放弃结果并继续关闭流程，不阻塞插件热重载）。`.foam` 本身已在 `isIgnored` 与 `resolveContainedPath` 默认拒绝列表中，扫描、树、统计、回收站清单都不会把 `.foam/cache` 算进去；`moveToTrash` 只写 `.foam/trash` 不动 `.foam/cache`。
- **布局坐标缓存**：
  - `layoutKey`：对排序后的全部 `GraphModel` 节点 `id`（含占位节点 `missing:...`，因为占位节点也参与画布布局，而 `filterGraph` 默认隐藏占位但勾选开关后会显示）与排序后的去重边对 `source\0target`、布局算法版本常量 `LAYOUT_VERSION` 做流式 SHA-1（16 hex 足够，输出 hex 32 字符或 sha1 hex）。
  - 内存缓存：`KnowledgeService` 或 `LayoutManager` 持有全局 LRU `Map<layoutKey, positions>`（最多保留 12 份不同拓扑布局；`positions` 为 `Record<string, [number, number]>`，坐标保留 1 位小数减少 JSON 体积约 40%）。
  - 磁盘缓存（`persistentIndexCache` true 时）：`.foam/cache/layout-<layoutKey>.json`，存 `{ layoutKey, nodeCount, positions }`，读取校验 `layoutKey`/`nodeCount`/每个坐标有限数值且对应请求中的节点 id；原子写（tmp + rename），每次写完清理本库 `.foam/cache/` 下超出最新 4 个以外的旧 `layout-*.json`（清理失败忽略）。不持久化用户手动 pin 的坐标（pin 是会话内交互状态，`ForceGraphView` 内部 `pinned` Map 继续管理，符合现有卸载即重置 pin 的行为）。

### D7. Host 预布局 Worker（`node:worker_threads` + `d3-force`）与分片回退

- **新增 Host 模块与 Worker 入口**（只运行于 Node Host）：
  - `src/host/graph-layout-worker.ts`：Worker 入口，监听 `parentPort.on('message')` 接收单次任务 `{ jobId, layoutKey, count, edges: Array<[number, number]>, groups: Array<string>, params, initialPositions?: Array<number> }`（`initialPositions` 为扁平 `[x0,y0,...]`），运行完成后 `postMessage({ jobId, layoutKey, type: 'done', positions: Float64Array }, [positions.buffer])`（Transferable 零拷贝传回扁平坐标），异常时 `postMessage({ jobId, layoutKey, type: 'error', message })`。
  - `src/host/graph-layout-core.ts`：纯布局函数 `computeForceLayout(input): { positions }`（可被 Worker 调用，也可被单测直接同步调用和回退分片复用，不依赖 `parentPort`）。输入只含索引化整数节点 `0..N-1` 与整数对 `[sourceIdx, targetIdx]` 数组（Host 主线程用 `Map<id, idx>` 把 `GraphModel` 映射成紧凑整数数组后通过结构化克隆发给 Worker，避免序列化数万长字符串对象；返回 `Float64Array` 或 `number[]` 扁平 `[x0,y0,x1,y1,...]` 通过 `Transferable` 零拷贝传回主线程，再映射回 id→`[x,y]`）。
- **物理参数（基于本机实测调优）**：
  - 用 `d3-force` 的 `forceSimulation(nodes)`、`forceLink(links).id(d => d.i).distance(60)`、`forceManyBody().strength(-120)`、`forceCenter(0, 0)`（与 `ForceGraphView` 原 `link.distance(60)`/`charge.strength(-120)` 及 `force-graph` 默认 `forceCenter` 对齐）。
  - 大图参数桶（N = 节点数）：`N < 800` 用 `theta = 0.9`、`distanceMax = Infinity`、`maxTicks = 180`、`alphaDecay = 0.03`；`800 ≤ N < 4000` 用 `theta = 1.2`、`distanceMax = 700`、`maxTicks = 150`、`alphaDecay = 0.032`；`N ≥ 4000` 用 `theta = 1.4`、`distanceMax = 500`、`alphaDecay = 0.04`、`maxTicks = 130`（本机实测 `theta=1.5/dmax=400/ad=0.04` 在 10k/40k 只需 130 tick / 1.79 s，对比默认参数 230 tick / 6.09 s 纯物理快 3.4 倍，且在 Worker 线程执行不占主线程）。
  - 确定性初始位置：节点初始 `(x, y)` 若 `initialPositions`（上次布局缓存中仍存在的节点坐标）有则用（坐标重叠则加基于 id 哈希的小偏移），否则用黄金角叶序螺旋 `r = 12 * sqrt(i + 0.5)`、`angle = i * 2.3999632297`，叠加同 `group` 的小簇偏移（确定性、无 `Math.random`，保证可复现与「同一拓扑缓存命中直接呈现」）。d3-force 保留有限 `x/y`，`simulation.stop()` 手动循环 `for (t = 1..maxTicks) { sim.tick(); ... }` 或 `alpha` 到 0.005 提前停；Worker 内每 20 tick 检查一次 `job` 取消标志（Host 端用消息 `cancel` 或终止 Worker 实现，Worker 内长循环用分片 `await` 消息泵或 Host 直接 `worker.terminate()`——**简单可靠做法**：预布局 Worker 按 job 单次任务使用，取消/超时由 Host 直接 `await worker.terminate()`，进程内 Worker 线程无共享可变内存，终止绝对干净无泄漏；正常运行完一次 job 后复用该 Worker 处理下一个 job（线程池大小 1，避免多 Worker 并发抢 CPU）并保留 Worker 句柄到下次复用或 60 s 空闲关闭/`dispose` 关闭）。
  - 超时：Host 为每次布局 job 设 `setTimeout(config.graphPrelayoutTimeoutMs)`（默认 15 s，上限 60 s）。超时或 Worker `error`/`exit`（非主动退出码）或 `new Worker` 构造抛错时：清理定时器、terminate 该 Worker 并置空句柄，转入 **D7 回退路径**，本次 job 回退结果也写入内存缓存（避免反复失败反复尝试；磁盘缓存只在 Worker 成功结果时写或回退结果也写均可，写内存优先）。
- **回退路径（Worker 不可用）**：主线程分片运行同一 `computeForceLayout` 的 generator 步进器（`function*` 每次 yield 一批 e.g. 10 tick 位置进度），Host 用 `setImmediate` 每批让出一次事件循环，保证 HTTP `tree.list`/`note.read` 仍能在 tick 间隙执行（单批 10 tick 在 10k 节点约 60–80 ms——为守住 Host 并发 P95 ≤ 50 ms，回退分片按「时间片预算 12 ms」切片：每循环 `sim.tick()` 一次检查 `performance.now() - sliceStart >= 12` 就 `await setImmediate` 让出，保证任何单次阻塞 ≤ 12 ms + 单次 tick 25 ms ≈ 37 ms < 50 ms！）。同时总回退 tick 数封顶（如最多 120 tick），完成后写内存缓存。若连预布局都被配置关闭（`graphPrelayoutEnabled === false`），`graph.layout` 返回 `state: 'disabled'`，客户端用既有 `ForceGraphView` 引擎短预算模式（见 D10）。
- **不流式推大坐标的理由**：主方案在 Worker 中一次算到稳定后一次性传回扁平 `Float64Array`（1 万节点仅 80 KB 二进制 / 转普通数组 JSON 约 150–250 KB，序列化 + HTTP + `JSON.parse` 合计约 5–15 ms），无需为逐步推送做 SSE/WebSocket（避免依赖文档未记载的 DSH 推送能力，也避开 force-graph 多帧插值复杂度）。客户端在请求期间早已用本地确定性种子/上次坐标静态画出整图，因此「首屏 < 300 ms 可见」不依赖 Worker 完成，Worker 返回后一次性替换坐标并（在用户未拖动视角时）`fit` 适应窗口。若实测希望更平滑，可在 Worker 内部跑一半 tick 时发 1 次中间 `postMessage`（总次数 ≤ 2 次位置应用），属于实现内自由，不改变 RPC 契约。

### D8. RPC 契约（`contracts.ts` / `routes.ts`）与响应缓存

`CONTRACT_VERSION` 保持 `2`；HTTP 路径 `/api/knowledge-notes` 不变；`jsonResponse` 增加可选「预序列化字符串直返」分支（对 `tree.list` 按 `(vaultId, revision)` 缓存整个成功响应体的字符串，未变时直接 `new Response(cachedText, { headers })` 跳过重复 `JSON.stringify`；字符串内容与 `JSON.stringify({ ok: true, vaultId, revision, result })` 逐字节一致）。

| Action | 状态 | payload | result | 等待阶段 / 缓存与预算说明 |
| --- | --- | --- | --- | --- |
| `vault.list` | 扩展可选字段 | 无 | `{ vaults, preferences, pollIntervalMs }` | `pollIntervalMs` 来自 `config.pollIntervalMs`；只读状态访问不再每次 `structuredClone` 全量 state |
| `tree.list` | 行为提速 | 无（或可选 `{ knownRevision?: number }` 不必需） | `{ tree, revision }`（与现状一致） | `await ensureTree`（阶段 1 扫描）；`treeCache` 按树签名缓存节点数组，响应体字符串按 revision 缓存 |
| `index.status` | **新增** | `{}` | `{ revision, stage, treeReady, metadataReady, searchReady, noteCount, linkCount, tagCount }` | **纯内存 O(1)**，不扫描磁盘、不 `ensure*` 阻塞；首次调用时若非扫描中触发后台 `startPipeline()` 并立即返回当前 `stage: 'idle'/'scanning'`。序列化后约 150–200 字节，远小于 `tree.list` 的 1% |
| `graph.get` | 不变契约 | 无 | `GraphData`（`{ nodes, edges }`） | `await ensureMetadata`；`graphModelCache` 未失效时直接返回同一对象引用，响应体可按 `(vaultId, graphModelRef)` 缓存字符串 |
| `graph.local` | **新增** | `{ path: string, depth?: number }` | `GraphData`（局部子图 `{ nodes, edges }`） | `validateVaultRelativePath(path)` 校验（越界按既有 `PATH_OUTSIDE_VAULT` 403 信封）；`depth` 非 2 时取 1（或 clamp 1..2 整数，客户端只传 1/2）；`await ensureMetadata` 后用预建无向邻接表（`outAdj`/`inAdj` 即 `graphAdj: Map<string, Set<string>>`，提交时增量维护）BFS 到 `depth` 层，从 `graphNodeById` O(1) 取规范节点、`outEdgeSet` 过滤两端都在邻域内的边，按 `compareCodeUnit` 排序输出；中心不在图中返回 `{ nodes: [], edges: [] }`；可按 `(revision, path, depth)` 小 LRU 缓存（如 64 项） |
| `graph.layout` | **新增** | `{ force?: boolean }` | `{ layoutKey, state: 'ready' \| 'disabled', positions: Record<string, [number, number]>, graphRevision }` | `await ensureMetadata` 后取当前 `getGraph()` 计算 `layoutKey`；命中内存/磁盘缓存立即返回；未命中且 `graphPrelayoutEnabled` 则启动或加入共享预布局任务并等待（调用方 `request.signal` 取消只结束本次 HTTP 等待，不终止共享 Worker job，除非库被切换/删除/dispose 或新 `force` 请求取代）；结果坐标版本 `layoutKey`；预布局失败走 D7 分片回退仍返回坐标，若整体异常抛出错误信封由客户端降级（或返回 `state: 'disabled', positions: {}` 触发引擎有界预算回退——选择返回正常 `state: 'ready'` 携带回退坐标，双保险 catch 在客户端处理 `ok: false`） |
| `tags.list` | **新增** | `{}` | `TagNode[]`（`{ id, label, count, children? }`） | `await ensureMetadata`；`tagTreeCache` 按元数据 `revision` 缓存；算法与客户端 `model.ts` `buildTagTree` 完全一致（逐篇 `own` Set 展开父级前缀、`localeCompare` 用同一 `Intl.Collator`、父级计数为带该标签或任一子标签的笔记去重数），单测直接 `deepEqual(tagsList, buildTagTree(notes))` 验证一致 |
| `note.resolveLink` | **接通已有声明** | `{ targets: string[] }` | `Record<string, { resolvedPath?: string; ambiguousCandidates?: string[] }>` | 路由增加 `case 'note.resolveLink'`；校验 `targets` 为数组、只取 `typeof t === 'string' && t.trim()` 的项去重并**截断最多 200 个**（超出忽略或返回 `INVALID_INPUT`——截断前 200 并只在返回 map 中包含请求内目标最宽容，客户端分批 ≤200 发送）；`await ensureMetadata` 后对每个 `target` 直接调 D3 缓存 `resolveWikilinkTarget`（不展开 `.md` 前由客户端传 `link.target` 原文，Host 用与索引完全相同的 `resolveWikilinkTarget` 函数处理），返回以输入字符串原文为 key 的对象；无 `resolvedPath` 的目标不写入 `resolvedPath` 键（返回 `{}` 或 `{ ambiguousCandidates }`） |
| `note.quickOpen` | 性能优化 + 可选字段 | `{ query?, limit?, forCompletion? }` | `SearchHit[]`（`forCompletion` 为 true 时元素附加 `insertText`） | 只 `await ensureMetadata`（不必等全文索引！按标题/路径快速打开）；预存 `titleLower`/`pathLower` 避免每次 `toLowerCase`；空 query 返回按 `path` code-unit 排序的前 `limit` 篇真实笔记（与客户端原 `listQuickOpenNotes` 空查询时按 `id` 排序取前 30 行为对齐）；非空 query 合并前缀/子串匹配（title/path includes）按前缀优先再 path 排序切片，结果不含占位节点。`forCompletion: true` 时 `insertText` 用 `basenameLower` 桶大小计算（同名 stem 桶大小 1 → 去 `.md` 的 basename，否则去 `.md` 的相对路径），与 `linkNameFor` 规则一致；**默认 `forCompletion` 未传时不附加 `insertText` 字段**，保证任何对 `note.quickOpen` 结果形状的 `deepEqual` 不受影响（当前测试未调用该方法，加双保险） |
| `note.backlinks` | 内部提速 | `{ path }` | `BacklinkItem[]` | `await ensureMetadata` 后从 `backlinkItemCache` 命中返回（先 `slice()` 或返回缓存只读数组——`routes.ts` 只 `JSON.stringify` 不修改，可直接返回缓存数组，HTTP 不暴露引用）；未命中只遍历 `inLinkSources.get(cleanRel)` 的来源集合计算并缓存，O(indegree) |
| `overview.get` | 内部缓存 | 无 | `VaultOverview`（字段不变） | `await ensureMetadata` 后 `overviewCache` 命中直接返回；未命中用增量维护的 `tagCounts` 与 `inLinkSources`/`outLinks` 生成孤立笔记（`inLinkSources.get(path)` 为空且 `out` 权威已解析链接数 0 的笔记——维护每篇 `resolvedOutCount` 或直接用预维护 `hasLink` Set 增量更新，保证孤立口径与原 `hasLink` Set 完全一致）与失效链接（维护 `brokenLinks` 增量差量列表或按需扫描并缓存一次——只在 `overview` 页打开或首次请求时算一次缓存，缓存命中后 0 ms），排序用 `collator.compare` 与 `compareCodeUnit` 对齐原 `localeCompare` |
| `note.read` | 内部提速 | `{ path }`（不变） | `NoteDocument`（字段不变） | 不等全库索引，按 D2/D5 直读磁盘 + 单篇/缓存元数据；`lastOpenedNoteByVault` 仅值变化时 `saveState` |
| `note.save` / `note.create` | 附加可选 `meta` | 不变 | 原字段 + 可选 `meta: { title, tags, headings, links }` | 增量提交后从刚更新的 `notes.get(path)` 直接带出 `meta`，供客户端原地更新当前笔记元数据而无需再发 `note.read`；其他调用方忽略该字段无影响 |
| `index.refresh` | 内部增量 | 无 | `{ revision, noteCount }`（与现状一致） | 调 `reconcileFromDisk`（D5），`revision` 与 `noteCount` 取自索引 |
| 其余写工具/`kb_*` 7 个工具/`asset.read`/`trash.*`/`directory.pick`/`vault.*`/`preference.set`/`folder.create` | 契约与权限不变 | 不变 | 不变 | 写工具内部把全量 `rebuild` 替换为 D5 增量更新；`kb_list` 确保元数据后取树，扁平化上限 200、深度上限与返回字段原样保留；`kb_append`/`kb_update` CAS 逻辑原样保留 |

- 错误码与 HTTP 状态映射（`routes.ts` `catch`）完全保持现有映射（`CANCELLED` 现在落到默认 500 与现状一致——保持不改以免破坏现有错误码断言；`INVALID_INPUT` 400、`NOT_FOUND`/`VAULT_NOT_FOUND` 404、越界/符号链接 403 等不变）。
- `dispose()` 清理：`KnowledgeService.dispose` 先标记关闭、逐个 `idx.dispose()`（中止 `buildAbort`、`fs.watch` 关闭、Worker `terminate`、快照防抖定时器清理、拒绝新的 pipeline 任务），再关 `store.close()`；`fs.watch` 在每个 `VaultIndex` 创建并进入阶段 1 后启动一次（`fs.watch(canonicalRoot, { recursive: true }, cb)` 包 `try/catch`，不支持的平台/文件系统静默置 `watchEnabled = false`，完全依赖 `index.refresh`/`index.status` 变化时的元数据签名扫描兜底——注意 `index.status` 是纯内存不扫描磁盘，所以当 `watchEnabled === false` 时轻量轮询必须在客户端定时器里周期性调 `index.refresh` 而不是 `index.status`，否则非 watch 平台外部改动永远不会被发现！处理方案：`index.status` 返回 `watchEnabled: boolean`（仍为纯内存布尔值，几十字节内）；客户端定时器逻辑：`watchEnabled` 为 true 时定时器调 `index.status`（纯内存），发现 `watchDirty`/`revision` 变化时拉增量数据；为兼容磁盘改动即使漏 watch 也能在合理时间内同步，当 `watchEnabled` 为 false 或每隔 N 个轮询周期（例如每 4 个周期一次，或简单直接定时调轻量 `index.refresh`）时调用 `index.refresh`——`index.refresh` 实测 P50 ~45–60 ms、20k 全量 `tree.list` 传输变成 0 传输，已经达成 ≥10 倍且逻辑最简单可靠！）。
  - **定时轮询决策（避免 watch 漏报风险）**：客户端定时轮询**统一调用轻量增量 `index.refresh`**（内部 `reconcileFromDisk` 元数据签名比对，零变化原型实测 P50 约 38–60 ms、零文件内容重读，只返回 `{ revision, noteCount }` 约 80–100 字节响应，远小于 `tree.list` 的 1%）；`index.status` 作为纯内存 O(1) 状态查询供首屏阶段指示与按需状态读取使用（首屏 `loadData` 并行取一次 `tree.list` 与 `index.status` 以立即显示 `stage` 与精确计数）。`fs.watch` 仅作为「磁盘有事件时标记 `watchDirtyPaths` 并提前唤醒一次防抖对账」的加速器，不作为正确性依赖。这样：① 外部程序写入立即 `index.refresh` 必检测到（现有测试 100% 过）；② `fs.watch` 不支持/丢事件/网络盘都不会造成永远不同步；③ 每 `pollIntervalMs` 轮询负载从「全量重读文件+SHA-1+全树 MB 级传输」降到「几十 ms 元数据签名比对 + 百字节响应」，满足 ≥10 倍且响应字节 < `tree.list` 1% 的规格约束。

### D9. 客户端状态与消费点解耦（`use-notes.ts` 及组件）

**`useNotes` 状态与加载拆分**：
- `VaultData` 调整为 `{ tree: TreeNode[]; tagTree: TagNode[] | null; overview: VaultOverview | null; graph: GraphData; stats: { noteCount: number; linkCount: number; tagCount: number } | null }`（删除每次 `loadData` 强制塞入的 `trash`；`trash` 移到 `KnowledgeWorkbench` 的 trash tab 独立小 hook/状态下发，或保留 `trash` 字段但只在 trash tab 激活时拉取与更新——保留 `data.trash` 字段可减少 `Sidebar` Props 改动，只是 `loadData` 默认不拉它，trash tab 激活时 `loadTrash(vaultId)` 填充）。同时保留 `overview` 字段（Overview tab 与旧测试 mock 兼容），新增 `stats`（状态栏显示 `data.stats?.noteCount ?? data.overview?.noteCount ?? 0`）。
- `loadData(vid)`（外部仍可按现有签名调用）默认只做轻量刷新：`Promise.all([callKb('tree.list'), callKb('index.status')])`（若 `tree.list` 返回的 `revision` 与本地 `revisionRef` 相同且 `status.revision` 也相同，则跳过 `setData` 产生新对象——直接返回缓存引用，避免每次轮询新对象触发 `Sidebar`/`KnowledgeWorkbench` 重渲染）；然后按「当前已激活消费者」按需补齐切片：
  - 新增 `loadTags(vid)`：调 `tags.list` 填 `data.tagTree`（仅当标签页激活或数据失效时）；`revision` 变化且 `sidebarTab === 'tags'` 时重新拉取。
  - 新增 `loadOverview(vid)`：调 `overview.get` 填 `data.overview`（仅当概览页激活时；`tags` 标签树也不再依赖 `data.overview.tags` 的扁平计数——`Editor` 的 `#` 标签补全需要标签名数组，标签名来源改为 `tagTree` 拍平 id 或 `overview.tags` 懒取：当未加载 `tagTree`/`overview` 时 `Editor` 的 `#` 补全可在输入 `#` 时调 `note.quickOpen`? 不能混；更简洁：Host `tags.list` 本来很快且有缓存，在 `[[`/`#` 补全触发时若 `tagTree` 为空顺手 `loadTags` 拉一次，同时标签页打开即拉；`#` 候选也可复用 `tagTree` 拍平得到的标签 id 数组 `useMemo` 一次，不再用 `overview?.tags`）。
  - 新增 `ensureGraph(vid): Promise<GraphData | null>`：全库图拉取与引用复用唯一入口——若本地 `graphLoadedForVault === vid` 且本地 `graphRevision === graphMetaRevision` 直接返回现有 `data.graph`；否则请求 `graph.get`，沿用 `graphModelsEqual(prev.graph, next) ? prev.graph : next` 保持相同内容引用不变，并用 `loadSeqRef`/`vaultRef` 双重校验丢弃跨库或旧序号迟到响应（保留现有 `graph-data-client.test.mjs` 的迟到响应丢弃能力——测试文件将更新为针对 `ensureGraph` 与轻量 `loadData` 两种路径断言）。`graph.get` 返回 `result` 与 envelope `revision`：记录 `graphRevisionRef.current = envelope.revision`（注意 `index.status.revision` 可能因纯 body 改动递增而图未变，此时若重新 `graph.get` 会拿到全新引用但 `graphModelsEqual` 比较内容相同 → 复用旧 `prev.graph` 引用，满足「图内容不变复用引用不触发重排」！同时更新 `graphMetaRevisionRef` 为最新已知 metadata revision，避免每次 body 保存后都重拉全图——纯 body 保存响应的 `meta.links` 可在客户端快速判断链接是否变化，只有 `meta.links` 或标题/tags 变化才标记图可能脏并触发 `ensureGraph` 按需重拉；更简单稳妥：每次 `revision` 变化且全库图正打开时才调一次 `ensureGraph(forceRefresh)`，Host `getGraph` 有 `graphDirty` 缓存命中返回同一对象，客户端 `graphModelsEqual` 再兜底——一次本地 HTTP 小开销但图缓存命中时 `graphModelsEqual` 需遍历比较 O(N+E) ~3–8 ms，只在图打开且有真实 revision 变化时发生，轮询 `revision` 不变时为 0 次）。采用后者：清晰、正确、简单。
- **首次进入与恢复上次笔记**（替代原 `loadData` 返回 `graph` 后用 `graph.nodes.some(...)` 判断上次笔记存在）：
  - `useEffect([vaultId])` 调 `loadData(vaultId)` 拉目录树与状态即可立即渲染目录树；
  - 恢复上次笔记：`last = lastOpenedRef.current[vaultId]` 存在且 `noteRef.current` 为空时，调一个静默恢复函数 `openInitial(last)`（与 `open` 相同但 `catch` 到 `NOT_FOUND` 时静默返回 `false` 不弹 toast；成功才 `putNote`/`putDraft`/历史入栈）——无需加载全图、无需额外 `note.read` 预检。
- **自动保存与保存后刷新瘦身**：
  - `performSave` 成功拿到 `{ result }`（含 `version` 与可选 `meta`）后：立即 `putNote({ ...noteRef.current, ...(result.meta ?? {}), content, version: result.version })`（若当前笔记仍是这篇且版本对应），`revisionRef.current = result.revision`（`note.save` envelope 带 `revision`），然后只并发触发 `refreshBacklinks(vid, path)`（仅调 `note.backlinks`，不再调 `note.read`）和 `refreshAfterCommit(vid)`（调轻量 `tree.list` + `index.status`；若全库图当前打开则顺带刷新图状态；若 `revision` 未变则不 `setData`）。从原先每次自动保存 **6 个请求（其中含全图、全概览、全笔记正文）降到 3 个小请求（save 自身 + backlinks + tree/status），且默认 tree 未变时只读缓存**。
- **轮询、聚焦同步与 `reconcileNote`**：
  - 删除硬编码 `POLL_MS` 的使用，用 `vault.list` 返回的 `pollIntervalMs`（未返回时回退 `config` 默认 1500）作为 `setInterval` 间隔；`document.visibilityState === 'visible' && document.hasFocus()` 时执行 `sync(false)`：`sync(false)` 调轻量增量 `index.refresh`（百字节响应，Host 零变化 P50 45–60 ms）而非 `tree.list` 全树；若返回 `revision !== revisionRef.current` 才调 `loadData(vid)` 并 `reconcileNote()`（与 spec `轮询与后台状态通道有界` 场景「只有 `revision` 变化时才拉取受影响的数据切片」完全一致——我们要同步把该场景 WHEN/THEN 里「命中轻量状态接口」措辞调整为「命中轻量状态或轻量增量对账接口（均不传输目录树/全图）」，保持场景标题不变）。
  - `focus` 事件调 `sync(true)`（同样走 `index.refresh`，现在它就是增量快速对账，`scan` 参数保留兼容函数签名，内部都走 `index.refresh` 快路径；手动「刷新索引」按钮 `refresh()` 也调 `sync(true)` 并 toast「已与磁盘同步」）。
  - `reconcileNote()`：先调新 action `note.stat`（payload `{ path }` → `result: { path, version, sizeBytes }`，Host `vaultFs` 对文件做带 CAS 版本计算的轻量 stat+hash？注意 `version` 格式是 `computeContentVersion(st, bytes)` 含内容 SHA-256！如果 `note.stat` 不读文件内容就无法算出相同的 `version` 字符串！`version` 必须可比：要么 `note.stat` 也走 `readNote` 读单篇内容算 hash（单篇 1 KB 读取+hash 只要 ~0.05 ms，瓶颈不在读 1 篇而在全库！）——`note.stat` 直接复用 `vaultFs.readNote` 读该 1 篇算出版本但不解析元数据、不写偏好、不返回正文，返回 `{ path, version, sizeBytes }` 几十字节，Host 成本 < 0.5 ms，客户端省掉正文 JSON 传输与 `putNote` 重渲染；版本相等时 `reconcileNote` 完全不 setState（或仅 meta 时间戳无需更新）；版本不等才调 `note.read` 走原冲突/载入分支）。`note.stat` 复用 `vaultFs.readNote` 完整路径安全检查，文件不存在返回 `NOT_FOUND` 由 `reconcileNote` 按原逻辑关闭未脏笔记——安全与语义 100% 等价且极简。
- **`KnowledgeWorkbench.tsx` 消费点改造**：
  - 把 `sidebarTab`/`mainView` 状态下移或增加 effects：`useEffect` 监听 `[vaultId, sidebarTab, dataRevision]`——`sidebarTab === 'tags'` 调 `notes.loadTags(vaultId)`，`sidebarTab === 'overview'` 调 `notes.loadOverview(vaultId)`，`sidebarTab === 'trash'` 调 `notes.loadTrash(vaultId)`（tags 计数也可在 `Sidebar` 内部处理，但集中在 workbench 更易测试与跨组件共享）。
  - 进入全库图谱 `showGraph()` 或 `mainView === 'graph'` 时：调用 `notes.ensureGraph(vaultId)` 并请求 `graph.layout`（封装 `useGraphLayout(vaultId, graph, enabled)` hook 放在 `GraphPage` 外层或 `use-notes.ts` 暴露 `layout` 状态——放在 `GraphPage` 内聚最好：`GraphPage` 接收新可选 props `graphLoading?: boolean`、`vaultId?: string`、`reloadGraphKey?: number` 或由 `KnowledgeWorkbench` 把 `graph` + `layout` 一起传入。为保持 `graph-view.test.mjs` 对 `GraphPage` 的直接挂载测试改动最小，让 `GraphPage` 继续接收 `graph`/`activePath`/`onOpenNode` 渲染纯视图，并新增可选 `positions?: Record<string, [number, number]>`、`positionsKey?: string`、`layoutState?: 'idle'|'loading'|'ready'|'fallback'`、`onRelayout?: () => void`、`loading?: boolean` props；`KnowledgeWorkbench` 在 `mainView === 'graph'` 分支里渲染一个轻量容器 `FullGraphContainer`（新组件文件 `src/client/FullGraphContainer.tsx` 或直接写在 `KnowledgeWorkbench` 内）负责按需 `ensureGraph` + `graph.layout` 拉取与状态机，`GraphPage` 只负责过滤、图例、空态、工具面板与 `ForceGraphView` 呈现——`graph-view.test.mjs` 的 `GraphPage` 三个现有测试几乎不用改，只需给「重新布局」按钮存在与否的断言在 `onRelayout` 传入时检查）。
  - 快速打开（⌘K）：`palette.kind === 'quick'` 时不再调用 `listQuickOpenNotes(data.graph, query)`，改用一个 `useQuickOpen(vaultId, query, paletteOpen)` hook（输入防抖 50 ms，调 `note.quickOpen` `{ query, limit: 30 }`，忽略过期响应与已切换库；`query` 为空也请求一次拿按路径排序前 30 篇）。`items` 映射为 `{ id: hit.path, label: hit.title, hint: hit.path, icon }`；无结果且 `query` 非空时保留「新建「…」」项（与原行为一致）。`note.quickOpen` 返回真实笔记天然不含 `missing:` 占位。
  - 节点打开 `graphNodeAction(id, nodes, withMd)`：全库图点击仍传当前全库 `graph.nodes`（`FullGraphContainer` 内处理或把 `onOpenNode` 包成接收 `(id, sourceNodes)`——`ContextPanel` 传入自己的局部子图 `nodes` 调用共享的 `handleGraphNodeAction(id, sourceNodes)`，不再强制用 `data.graph.nodes` 查局部节点，保证局部占位节点未加载全图时也能按子图 `path` 确认新建！）。
  - 编辑器/预览/大纲保持同步渲染正文：`NotePane` 不再从 `data.graph` 计算 `entityNodes`；`notePaths` 与 `Editor` 补全解耦见下。

**`Editor` / `MarkdownPreview` / `ContextPanel` 解耦细节**：
- `Editor`：props 由 `notes: ReadonlyArray<{path,title}>`、`tags: readonly string[]` 调整为支持异步 Host 候选——最小改动方案：给 `Editor` 传可选 `onQueryNotes?: (query: string) => Promise<Array<{ path: string; title: string; insert: string }>>` 与 `tags`（标签数组来自已加载 `tagTree` 拍平，未加载则空并触发 `loadTags`），`Editor` 内部保留纯 `suggest` 兼容旧测试（`workspace.test.mjs` 只测纯 `completionAt` 等函数，不测 `Editor` 组件挂载——已确认测试列表无 Editor 组件挂载测试），新增内部 state `remoteItems`：当 `completion` 非空时，若 `onQueryNotes` 存在则防抖 40 ms 调 Host（wikilink 调 `note.quickOpen` `{ query: completion.query, limit: 8, forCompletion: true }`，映射 `{ insert: hit.insertText ?? baseName(path), label: title, hint: path }`；`completion.query` 为空时取最近/前 8 篇），否则回退原同步 `suggest`。`onKeyDown` 回车/Tab 仅在 `items.length > 0` 时接受候选；若候选尚未返回则按默认插入闭合括号（不阻塞用户继续输入）。保证 `补全双链` 场景「输入 `[[` 加部分标题后按回车插入完整双链、光标在 `]]` 后」在候选出现后行为完全一致（测试 `flush` 异步后按回车验证）。
- `MarkdownPreview`：props 保留 `notePaths?: readonly string[]` 作为可选兼容回退（外部测试若直接传 `notePaths` 仍用原 `resolveLocal`），同时新增可选 `resolveWikilinks?: (targets: string[]) => Promise<Record<string, { resolvedPath?: string; ambiguousCandidates?: string[] }>>`（或内部直接在 `MarkdownPreview` 中用 `vaultId` 调 `callKb('note.resolveLink')`——组件已经在用 `callKb` 读图片，直接用 `vaultId` 调 `note.resolveLink` 最自然且带缓存模块级 `Map` 按 `(vaultId, target)` 缓存，配 `revision` 参数或缓存 TTL/`revision` prop 失效：`MarkdownPreview` 接收可选 `linkRevision?: number`，effect 依赖 `[content, vaultId, linkRevision]` 用 `parseMarkdown(content)` 遍历提取所有 `wikilink` 的 `target`（递归访问 `Inline` 的 `children`、`Block` 的 `inline`/`items`/`children`/`rows`/`header`），过滤掉已有精确 `links` 匹配的项或全部去重目标，未命中缓存的 ≤200 个一批调 `note.resolveLink`，返回后 setCacheVersion 触发重绘，`renderWikilink` 里 `indexed ?? cachedResolution ?? resolveLocal(link.target, notePaths)`（`notePaths` 默认 `[]` 时未返回前临时按未解析显示，几十 ms 内缓存回来即更新为准确 `resolvedPath`/`ambiguousCandidates`/`broken`；点击时若缓存已就绪传 `resolution` 构造的 `target` 调 `onOpenLink`，歧义弹选择、resolved 跳转、broken 提示新建，与现状一致）。因为模块级缓存以 `(vaultId, linkRevision, target)` 为键，同库 `revision` 变化自动失效，跨库不串数据。
- `ContextPanel`：
  - 局部子图通过 props 传入或在 `ContextPanel` 内用 `useEffect([vaultId, note?.path, depth, graphRevision])` 调 `callKb('graph.local', { path, depth }, { vaultId, signal })` 获取（推荐封装在 `use-notes` 或 `ContextPanel` 内部 state `localModel`），不读 `data.graph`；`depth` 仍来自 `useStored('kb.localDepth', 1)`。
  - `<ForceGraphView>` **去掉 `key={`${vaultId}:${path}`}`**，改为固定 `key={`${vaultId ?? 'none'}`}`（切库重置实例，切笔记复用实例！`compact`、`directed`、`pinOnDrag={false}` 不变）；切换 `path` 或 `depth` 得到新的 `local.nodes`/`local.edges` 后，`ForceGraphView` 内部 `update` 按增量保留存活节点位置、对邻域实例默认不做全图重排，同时由 `ContextPanel`/`ForceGraphView` 新增的 `refitKey?: string` prop（或当 `compact` 且 `activeId` 变化时触发一次 `controller.fit(duration())`）在中心笔记 `activeId` 变化时自动适应窗口到新邻域——满足 `局部中心切换后重新居中`（复用引擎、清理不属于新邻域的 pin（`pinOnDrag={false}` 本就不产生 pin，`update` 也会把不在新 nodes 集合里的 `pinned` 自动清掉）、新中心在可视区域内）。
  - 局部图节点点击 `onSelect`：包装为 `(id) => handleLocalNodeSelect(id)`，在 `localModel.nodes` 里查 `graphNodeAction(id, localModel.nodes, withMd)`（而不是 `KnowledgeWorkbench` 的全图 `data.graph.nodes`），三类分支语义与原来完全一致。
  - 防止小局部图每次都让主线程跑 230 tick 力学动画：局部图规模小（几十到几百节点），非外部坐标模式下给 `ContextPanel` 的 `ForceGraphView` 传 `cooldownTicks={60}`（有界冷却），或对邻域图也提供初始位置直接用既有引擎 `compact` 逻辑——传 `cooldownTicks={60}` 或保持默认由 `ForceGraphView` 对非外部坐标保持现状兼容（`graph-view.test.mjs` 现有 ContextPanel 测试改用断言实例复用与 `activeId` 变化触发 fit 即可）。

### D10. `libs/graph` 与 `ForceGraphView` 优化（保持全部既有契约）

修改文件：`libs/graph/force-graph-types.ts`、`libs/graph/force-graph-data.ts`、`libs/graph/ForceGraphView.tsx`、`libs/graph/model.ts`、`libs/graph/README.md`（及根 `libs/README.md` 对应行同步）。不改 `GraphView.tsx`、`layout.ts`、CSS 导出文件。

- **最小结构化类型（`force-graph-types.ts`）**：无需新方法或只按实际用到的可选方法补充（如 `refresh?()` 若需要，优先通过已有 `linkColor(linkColorOf)` 或 `graphData` 重设触发重绘，沿用现有 `redraw()` 技巧：`engine.linkColor(linkColorOf)` 赋同名函数在 `kapsule` 中 setter 同值是否触发重绘不确定——现有代码 `redraw()` 第 245 行就这么写并已在生产工作，保留该路径，必要时补 `engine.refresh` 不在现有类型则避免依赖）。所有方法仍用方法签名可选声明，不 import `force-graph`。
- **外部坐标 props（`ForceGraphViewProps` 新增可选字段）**：
  - `positions?: ReadonlyMap<string, { x: number; y: number }>`（或 `Readonly<Record<string, { x: number; y: number }>>`——用 `ReadonlyMap` 查找快且避免把 10k 键对象反复遍历；组件内部做兼容读取封装，文档推荐 `ReadonlyMap`）；`positionsKey?: string`（坐标版本标识，对应 Host `layoutKey` 或检查点 id）；`staticLayout?: boolean`（外部坐标模式下静态呈现，默认当 `positions` 非空且 `positionsKey` 传入时为 true）。
  - `refitKey?: string`（显式请求适应窗口的版本标识：初始挂载、`refitKey` 变化、点击放大/适应窗口/键盘 `0` 时调用 `fit(duration())`；`ContextPanel` 传 `refitKey={path}` 实现切中心重适应且不重建引擎）。
- **Controller `update(nodes, edges)` 扩展**：
  - 签名 `signature` 仍只由节点 `id` 序列与边端点决定（保持「只改标题/颜色不重设 `graphData`」的既有测试行为！）；另外维护 `appliedPositionsKey: string | undefined`。
  - 当 `nextSignature === signature` 且 `positionsKey === appliedPositionsKey`：仅 `refreshForceGraphAppearance` + `redraw()`（同现状），**不重设 `graphData`**（满足 spec `外部坐标按版本应用且同版本不重复重设`）。
  - 当 `positionsKey` 变化或首次挂载且 `positions` 有内容：构建 `snapshot` 时给克隆节点写入外部坐标（`buildForceGraphData` 增加可选第 5 参 `externalPositions?: ReadonlyMap<string, {x,y}>` 或在 `ForceGraphView` 组装后赋给 `clone.x/clone.y`——放在 `buildForceGraphData` 可选参数里便于单测直接测纯函数：`positions` 优先于 `previous` 坐标（用于显式新布局版本），但 `pinned` Map 里用户手动固定坐标**最后应用**，优先级最高；无外部坐标的节点沿用 `previous` 有限坐标或调用方给的种子 `node.x/y`），然后设 `call('warmupTicks', 0)`、`call('cooldownTicks', 0)`，**在调用 `engine.graphData(...)` 之前**先设好 `cooldownTicks(0)`，再调用 `engine.graphData({ nodes, links })`，随后若 `!touched || refitRequested` 调 `fit(ms)`（`reducedMotion()` 或静态模式 `ms = 0`），`appliedPositionsKey = positionsKey`。因为 `cooldownTicks(0)` 已先设置，`graphData` 内部 `alpha(1)` + `resetCountdown()` 后第一帧 `layoutTick` 直接命中 `++cntTicks(1) > 0` 停止，**主线程 `forceLayout.tick()` 次数为 0**，`onEngineStop` 触发一次回调（我们的 `onEngineStop` 不再调每帧 `fit` 循环，只在 `!touched` 且未 fit 过时补一次或不动，避免二次 fit）。为稳妥抵消引擎 `onFinishUpdate` 的 `zoom.scaleTo` 自设缩放，`fit(0)` 在 `engine.graphData(...)` 之后同步调用并把 `fittedScale` 设为计算出的 `k`；`onZoom` 现有微任务纠偏逻辑识别 `next.k === fittedScale` 后不再重复 `fit`。
  - 未传 `positions` 的默认路径（含现有 `graph-view.test.mjs` 测试）：`signature` 逻辑保持原样（增量保留位置、`cooldownTicks` 由新有限默认值取代无限值——注意现有测试 mock 不跑真实物理只记录 `cooldownTicks` 调用，不断言 `Infinity`；搜索确认 `graph-view.test.mjs` 没有断言 `cooldownTicks(Infinity)`）。非外部坐标模式默认冷却预算从无限改为有界：普通图 `cooldownTicks` 未显式传 prop 时用 e.g. `120`（`N <= 300` 小图可保留默认 120 足够收敛，`cooldownTime` 不需要设或设有限），`graphPrelayoutEnabled=false` 回退时客户端显式传 `cooldownTicks` 或 `staticLayout=false` 的有界预算（`ForceGraphView` 已有 `cooldownTicks` prop，第 253 行默认 `Infinity` 改为有限默认 `120` 不影响 spec 文字，因为 `libs-force-graph-adapter` spec 没有规定无限 tick，只规定「增量保留位置、同签名不重设、减少动态效果直接完成布局」；减少动态效果分支 `warmupTicks` 在大图且未传外部坐标时改为有上限如 `Math.min(cooldown, N > 2000 ? 80 : 300)`，避免减少动态效果用户在 2 万节点上主线程同步跑 300 次 tick）。
- **`onEngineTick` / `onEngineStop` / `onZoom` 调整**：
  - 去掉 `onEngineTick: () => { if (!disposed && !touched) fit(0); }` 里的 `fit(0)`（改为空函数或不注册 `onEngineTick`——spec 与测试要求 tick 不重设视角；`MockForceGraph` 的通用方法注册循环会记录 `onEngineTick` handler，但 `graph-view.test.mjs` 现有断言不调用 `onEngineTick`，若个别测试模拟 tick 我们新增测试断言不调用 `getGraphBbox`）。
  - `onEngineStop` 保留「若用户从未手动调整视角且尚未执行过初始 fit（或本次是增量非外部坐标重排结束）做一次 `fit(0)`」，用 `didInitialFit` 标志防止反复 fit。
  - `resize` 保持现有「`!touched` 时 `fit(0)`」；`relayout()`（由 `insetLeft`/`cooldownTicks` prop effect 触发）保持既有手动/显式触发行为，注意 `ForceGraphView` 第 623–625 行 `useEffect(() => controller.current?.relayout(), [props.insetLeft, props.cooldownTicks])` 在每次 `cooldownTicks` prop 字面量稳定时只跑一次，保留。
- **视口裁剪与绘制热路径**：
  - 维护最新视口状态：用 `transform`（`onZoom` 与 `setView` 同步更新）与 `width`/`height` 计算世界坐标可视半宽 `halfW = width / 2 / k`、半高 `halfH = height / 2 / k`，中心 `transform.x/y`（`onZoom` 的 `next.x/next.y` 即世界中心坐标，`force-graph` `centerAt` 回调一致）；在每次 `redraw()`、外部 `graphData` 更新、`onEngineTick`（仅当引擎仍运行时读一次 `call('zoom')`/`call('centerAt')` 开销 O(1)，不做 `getGraphBbox`）或绘制帧前更新 `viewportBounds = { minX, maxX, minY, maxY }`（加余量 `margin = 24 / k` 保证半径与标签/固定虚线圈不被边缘裁切）。
  - `paintNode(node, ctx, k)` 开头：`const r = forceGraphRadius(node)`，先 `if (node.x < minX - r || node.x > maxX + r || node.y < minY - r || node.y > maxY + r) return;`（纯数值比较零分配；视口外直接 `return` 不触碰 `ctx` 任何属性或路径——测试断言视口外节点 `arc`/`fill` 调用次数为 0）。视口内继续原有高亮/颜色/固定虚线圆逻辑。
  - 文本样式批处理：把 `paintNode` 拆成两轮遍历 `snapshot.nodes`（第一轮画圆，第二轮画标签；两轮各自用对应包围范围裁剪，避免圆在视口外但标签文字伸入视口的情况被误跳过）：圆轮只处理圆心落在视口含 `r + 8/k` 余量内的节点并画圆与固定圈；标签轮对每个节点先判断 `show`（逻辑不变：`mode === 'always'` 或 `mode === 'auto' && on && (props.compact || active || hover !== null || k >= 0.75 || (degree >= 5 && k >= 0.35))`），且节点 `x` 落在 `[minX - labelHalfWidth, maxX + labelHalfWidth]`、`y` 落在视口垂直余量内（`labelHalfWidth = label.length * fontSize * 0.32` 的保守上界估算，宁多勿漏），才压入复用数组 `labelQueue`（每帧 `labelQueue.length = 0` 复用不重新分配）。标签轮开始前设置一次 `ctx.textAlign = 'center'`、`ctx.textBaseline = 'top'`、`ctx.font = `${fontSize}px ${colors.font}``（`fontSize` 按 `k` 全帧统一计算，不再逐节点设置 `ctx.font`），标签轮内只按 `on` 设置 `ctx.globalAlpha` 与统一的 `ctx.fillStyle = colors.text` 后 `fillText`（节点中心 `y + radius + 3`）。`compact` 模式 `props.compact` 为 true 时视口内标签全部显示，符合 `libs-force-graph-adapter` 既有 `局部图谱` 场景。
  - `nodePointerAreaPaint` 同样加视口范围快速剔除（仅影响视口外不可点击处的透明 hit 绘制，鼠标在视口内命中节点完全不受影响）。
  - `linkColorOf` / `arrowColorOf` 预计算颜色字符串：在 `redraw()` / 主题变化 `sync()` / `hover` 变化 / `update` 时计算并缓存四个常量字符串：`linkBaseColor`（`withAlpha(base, hover === null ? 0.28 : 0.07)`）、`linkHoverColor`（`withAlpha(colors.accent, 0.9)`）、`arrowBaseColor`（`withAlpha(base, 0.6)`）及自定义色缓存 Map（仅当用户传了 `linkColor` 函数时才调用并缓存——本插件不传 `linkColor`，直接用预计算字符串）。`linkColorOf(link)` 简化为：`return hover !== null && (linkSourceId(link) === hover || linkTargetId(link) === hover) ? linkHoverColor : linkBaseColor;`——零字符串模板分配、零 Map lookup、零 `withAlpha` 调用；`arrowColorOf` 同理直接返回 `hover !== null ? linkColorOf(link) : arrowBaseColor`。`linkColor` 自定义 prop 为函数时的行为保留兼容分支。
- **签名与邻接性能**：
  - `forceGraphSignature` 保留导出名称与「同结构返回相同字符串」语义（外部测试可能直接调用它？检查 `graph-view.test.mjs`/`workspace.test.mjs`——之前 grep 未看到直接 import `forceGraphSignature` 断言特定分隔符，但保守起见保留原返回格式或改为稳定 FNV-1a 哈希字符串：若有测试断言具体分隔符格式会挂，先 grep 确认；为稳妥保留原实现格式但用 `Array.join` 一次构造（现在已是 `.map().join()`）——10k 节点 `map`+`join` 约 3–8 ms 且仅在 `props.nodes`/`props.edges` 引用变化时执行，而 `GraphPage` `visible` 已 `useMemo` 只在图数据/过滤词/开关变化时变，不会每次按键重算。保持 `forceGraphSignature` 原格式不变最稳）。
  - `libs/graph/model.ts` 的 `localGraph`：用模块级 `const adjacencyCache = new WeakMap<GraphModel, Map<string, string[]>>()` 缓存邻接表（按 `model` 对象引用弱引用缓存，不泄漏内存；`GraphModel` 视为不可变——原模型函数从不 mutate 输入，本插件也始终用新 `GraphModel` 引用更新，`graphModelsEqual` 复用旧引用时内容也未变，WeakMap 语义安全）；`localGraph` 纯函数签名与输出字段、排序、`compareCodeUnit` 顺序完全不变（现有 `workspace.test.mjs` 第 235–254 行测试原样通过）。尽管客户端局部图已改用 Host `graph.local`，仍做这个记忆化让 `libs/graph` 纯模型在大模型上调用也降为 O(邻域) 摊销。

### D11. 大目录树虚拟化与 `Sidebar` 渲染瘦身（`libs/ui/tree.tsx` 等）

- `libs/ui/tree.tsx` 保持 `TreeProps` 全部现有字段不变，新增可选：
  - `virtualize?: boolean`（默认 `true`）；
  - `rowHeight?: number`（默认 `28`，对应 `.dshx-tree-row` `min-height: 28px`）；
  - `virtualThreshold?: number`（默认 `80`：可见展开行数 `rows.length` 超过阈值才启用窗口化，小目录/标签树保持普通 DOM 流，样式与测试行为完全不变）；
  - `viewportHeight?: number`（可选显式视口高度，供测试或固定高容器指定；不传时自动探测最近滚动父容器）。
- 滚动容器探测（组件 mount 后 `useLayoutEffect`）：从 `treeRoot.parentElement` 向上找第一个 `getComputedStyle(el).overflowY` 为 `'auto'` 或 `'scroll'` 的祖先（在 `KnowledgeWorkbench` 中即 `.kb-scroll`），找不到则用 `treeRoot`；用 `ResizeObserver`（若存在）与窗口 `resize` 监听更新 `viewportHeight` state；监听该滚动容器的 `scroll` 事件（`passive: true`）更新 `scrollTop`（用 `requestAnimationFrame` 合并一帧内多次 scroll 事件，避免滚动事件风暴触发过多 React render；或用原生 DOM transform 定位更新 + React state 节流——简单 state 更新在只渲染 ~30 行时每次 < 2 ms 足够流畅）。
- 窗口范围计算（仅当启用窗口化，即 `virtualize && viewportHeight > 0 && rows.length > virtualThreshold`）：
  - `pitch = rowHeight + 1`（`workspace.css` 中 `.dshx-tree` `gap: 1px`，行高 28 + 间距 1 = 29 px）；
  - 计算树在滚动内容中的偏移 `offsetInScroll = treeRect.top - scrollerRect.top + scroller.scrollTop`（若 `viewportHeight` 显式传入测试模式，视 `offsetInScroll` 为 0 或同样按 DOM 测得值）；
  - `start = Math.max(0, Math.floor((scroller.scrollTop - offsetInScroll) / pitch) - 12)`；
  - `end = Math.min(rows.length, Math.ceil((scroller.scrollTop + viewportHeight - offsetInScroll) / pitch) + 12)`；
  - 外层 `<div role="tree" className="dshx-tree">` 内渲染一个内联样式定位容器 `<div style={{ position: 'relative', height: rows.length * pitch - 1 }}>`（或直接在 `role="tree"` 元素上设 `style={{ position: 'relative', height: rows.length * pitch - 1, display: 'block' }}`，少一层 DOM；注意 `display: 'block'` 内联覆盖 `.dshx-tree` 的 `display: flex`，`gap` 在 block 下无效，因此行间距完全由 `top: index * pitch` 精确控制，子元素之间没有额外 flex gap），每行 `style={{ position: 'absolute', top: index * pitch, left: 0, right: 0, height: rowHeight, paddingLeft: 4 + row.depth * 14 }}`。这样 1 万行 DOM 中只存在约 30–50 个 `role="treeitem"` 节点，总高度撑满滚动条正确，滚动不跳动。
- 键盘导航与焦点修复：
  - `flatten` 结果 `rows` 用 `useMemo(() => flatten(items, expanded), [items, expanded])` 缓存（不再每次 render 重建）；同时 `useMemo` 建 `indexById: Map<string, number>`（O(N) 一次，键盘查找 O(1)）。
  - `refs` Map 仍存已挂载 DOM 行；`move(id)`：设置 `focused` 并先更新滚动位置——用 `rows` 中 `indexById.get(id)` 找到目标行索引 `idx`，若目标行超出当前可见窗口 `[start, end)` 或不在视口内，计算目标 `scrollTop` 使该行居中或贴边可见并赋给 `scroller.scrollTop`（这会同步触发 `scroll` 事件更新窗口 state），然后统一通过 `pendingFocusIdRef.current = id` + `useEffect(() => { if (pendingFocusIdRef.current) { refs.current.get(...)?.focus(); ... } })` 在目标行实际挂载后调用 `.focus()`（若该行已在 DOM 中立即 focus 并 `scrollIntoView({ block: 'nearest' })` 兜底微调）。
  - 每行增加 `aria-setsize={rows.length}` 与 `aria-posinset={index + 1}`（`role="treeitem"` 标准属性，屏幕阅读器在虚拟化下仍能播报「第几项/共几项」；`aria-level={depth + 1}` 已有保留）。
  - `onFocus={() => setFocused(item.id)}` 保持，但用函数式或比较 `prev === item.id ? prev : item.id` 避免同值 setState 引发重渲染。
- `Sidebar.tsx`：
  - `Files` 中 `items = useMemo(() => tree.map(toItem), [notes.data.tree])`、`folders = useMemo(() => flattenFolders(notes.data.tree), [notes.data.tree])`（`toItem` 用 `useCallback` 或直接模块级纯函数，确保引用稳定）；展开状态 `expanded` 已 `useMemo` Set。
  - 展开状态持久化不再在 `setState` updater 内同步 `localStorage.setItem`（`useStored` 的原写法在大展开集下每次点击都同步序列化）：`Files` 改为本地 `useState<Record<string, string[]>>`（初始从 `localStorage.getItem('kb.expanded')` 惰性读一次，读写都 `try/catch` 保持与 `useStored` 相同的失败回退内存语义），`expandedByVault` 变更用 `useEffect` 150 ms 防抖写回 `localStorage`（卸载时若有 pending 立即写一次或直接清理定时器写一次），切换知识库与记忆展开路径行为不变。
  - `Tags` 改为接收 `tagTree` 数据（通过 `SidebarProps` 新字段或在 `Files`/`Tags` 从 `notes.data.tagTree` 读取）：`items` 与 `expanded` 用 `useMemo` 构建（原 `Tags` 每次 render 都重建整个树并原地往 `expanded` Set 添加——改为一次 `useMemo` 算出 `items` 与 `allExpandedSet`，展开状态用受控 `expanded` Set 与 `collapsed` 差集或直接 `expanded = useMemo(() => collectExpanded(ids, collapsed), [...])` 纯函数计算不 mutate 共享 Set）；`buildTagTree` 不再在客户端对全部节点重复跑（Host `tags.list` 已算好并缓存，直接渲染返回的 `TagNode[]`——`TagNode` 结构与 `Sidebar` 的 `TagNode` 接口字段完全一致：`id/label/count/children?`）。
- 测试环境回退：jsdom 中滚动容器 `clientHeight` 为 0 且测试不传 `viewportHeight` 时 `viewportHeight` 为 0 → 不启用窗口化，所有 `rows` 照常挂载，`role="treeitem"` 数量与现有测试完全一致；新增虚拟化专项测试通过显式传 `viewportHeight={300}` 与模拟 scroll 断言 DOM 行数有界、键盘跨窗口移动滚入视口并 focus、Enter 触发回调。

### D12. 配置项、持久化与类型校验（`config.ts` / `storage.ts`）

`KnowledgeNotesConfig` 新增 3 个字段并纳入 `DEFAULT_CONFIG`、`Config` Schemastery Schema（`src/host/index.ts` 导出 `Config` 给 DSH 插件配置界面）与 `normalizeConfig`：

| 字段 | 默认值 | 合法范围 / 类型 | 非法处理（`normalizeConfig` 与 `Config` 一致） |
| --- | --- | --- | --- |
| `persistentIndexCache` | `true` | `boolean` | 非 boolean 抛 `Error`，消息含字段名 `config.persistentIndexCache` 与说明应为布尔值 |
| `graphPrelayoutEnabled` | `true` | `boolean` | 非 boolean 抛 `Error`，消息含 `config.graphPrelayoutEnabled` |
| `graphPrelayoutTimeoutMs` | `15000` | 整数/有限数，min `1000`、max `60000` | 非有限数或越界抛 `Error`，消息含 `config.graphPrelayoutTimeoutMs` 与 `[1000, 60000]` 允许范围（与现有 `maxNoteBytes`/`autoSaveDelayMs`/`pollIntervalMs` 报错风格一致） |

- 现有 5 个字段的默认值与上下限不变；`pollIntervalMs` 保持默认 1500、范围 500–60000，本次真正下发给客户端用于定时器（`vault.list` 返回 `pollIntervalMs`）。
- `normalizeConfig` 处理 `raw` 中字段为 `undefined`（未提供）时用默认；提供但类型错则报错（注意现有 `normalizeConfig` 对字符串等非数字 `autoSaveDelayMs` 的处理是 `typeof raw?.autoSaveDelayMs === 'number' && Number.isFinite(...) ? ... : DEFAULT`——即非数字静默回退默认，只有数字越界才 throw！现有测试 `非法配置` 只测「保存延迟不是允许范围内的数值」（如越界数字/NaN？越界数字才 throw；为保持现有测试 100% 不破坏，沿用 `normalizeConfig` 现有容错模式：**显式传入非 `undefined` 的 `persistentIndexCache`/`graphPrelayoutEnabled` 若非 boolean 则 throw**（Spec `非法配置` 场景明确写了「缓存/预布局开关不是布尔值 → 插件加载失败并指出字段」，所以这两个新字段非 boolean 必须 throw！），`graphPrelayoutTimeoutMs` 为 number 但非 finite 或越界 throw、非 number 且非 undefined 也 throw（新字段没有历史兼容包袱，从严符合 spec）；旧字段保持原 `normalizeConfig` 行为一字不改，确保现有测试不红）。
- `storage.ts` 增加只读辅助方法减少 `structuredClone` 开销：
  - `getState()` 保留原 `structuredClone` 行为（外部与测试调用安全不变）；
  - 新增 `peekState(): Readonly<PersistedState>`（返回内部 `this.state` 只读引用，仅内部 `service.ts` 读取使用，不暴露给 `routes` 直接修改；所有修改仍走「拷贝修改后 `saveState`」原模式，保证 `does not lose concurrent preference updates` 测试过）；
  - `service.getVaultIndex` 用 `peekState().vaults.find(...)` 零 clone 查找记录；`setPreferences`/`repointNote`/`readNote` 写偏好时仍基于 `getState()` 浅/深拷贝安全更新并通过 `saveState` 落盘（`saveState` 内部已有串行更新 `this.state` 再 `domain.global.set` 的逻辑；并发 `setPreferences` 与 `readNote` 同时调用时都在同步段先更新内存 `this.state` 后发起 `await domain.global.set`，与现有 `saveState` 语义一致——注意现有 `saveState` 是 async 但 `this.state = value` 在第一个 `await` 之前同步执行，所以并发调用不会丢更新，`boot.test.mjs` 并发偏好测试已验证该模式）。

### D13. 测试与验收基线脚本设计（不改仓库外、可重复执行）

- **基线留档与对比方法**：实施第 1 步先在未改业务源码前（当前 `0.4.0` 工作树）编写 `KnowledgeNotesPlugin/scripts/benchmark-perf.mjs`（新文件，不进入 `files` 发布物，仅开发验证用），把基线 `lib/index.js` 先构建/复制到临时缓存目录（或由脚本支持 `--out` 输出 JSON 报告），运行后保存基线 JSON 到 `/tmp` 或变更目录 `evidence/benchmark-baseline.json`（证据放本 change 的 `evidence/` 目录符合仓库其他 change 惯例，如 `migrate-notes-graph-to-libs-graph/evidence/`）。随后实现优化，脚本对同一临时生成的数据集（固定随机种子 `mulberry32(42)` 保证跨版本字节级相同）运行：
  - 直接对 Host bundle 导出的 `KnowledgeService`（或经 `apply` 的路由 `fetch` 调用完整 HTTP JSON 序列化路径——推荐两种都测：Host service 层精确归因 + HTTP route 层端到端含 JSON stringify/parse）：
    - `WL-DIR-20K`：20,000 篇 `.md`（100 目录 × 200 篇，每篇约 1 KB 中英文混合正文、少量标签、低链接密度），额外放若干 `.png`/`.txt` 附件与 `.git/`、`.obsidian/` 内 `.md` 文件验证忽略；测 5 次新实例 `tree.list` P50（基线 vs 优化）。
    - `WL-LINK-5K`：5,000 篇 `.md` 每篇 15 条 wikilinks（含部分同名重复与缺失目标）；测首次 `tree.list` P50 与 `metadataReady` 就绪 P50。
    - 单篇 `note.save` P50（5 次，每次基于上次 version 改一行）与零变化 `index.refresh` P50（5 次），以及保存后立即 `note.backlinks`/`note.search`/`graph.get`/`tree.list` 一致性断言与响应字节比较（`index.refresh`/`index.status` 响应体字节 vs `tree.list` 字节 < 1%）。
    - 大图模型 `graph.get` + `graph.local` + `graph.layout`：构造 10,000 真实节点 + 40,000 已解析边的图模型（独立图布局微基准直接测 `graph-layout-core` Worker 端到端耗时与缓存命中耗时；另测预布局进行中并发 20 个 `tree.list` + `note.read` 的延迟 P95 < 50 ms）。
  - **DSH 真实端到端图谱测量**：用 DSH 本机 CLI/桌面面板（`docs` 中的 profile 或现有 `evidence` 里用过的浏览器自动化方式，参照 `migrate-notes-graph-to-libs-graph/evidence` 与 `verification.md` 的做法）在 1440×900 视口 `WL-GRAPH-10K` 库中测量「点击知识图谱到稳定可交互」（`performance.now()` 打点 + `PerformanceObserver` `longtask` 总时长统计 + 请求计数与 payload 字节记录 + 平移缩放交互响应）。统一打点定义：`firstInteractiveMs` = 画布含真实节点数据、`graph.get` 已完成、近 80 ms 无 longtask 且近 150 ms rAF 最大帧间隔 ≤40 ms（不等后台 `graph.layout` 预布局收敛；基线 0.4.0 无 `graph.layout` 故基线上与 `settledMs` 相等）；`settledMs` = 额外要求 `graph.layout` 完成、图相关请求静默 ≥100 ms 且 ≥150 ms 无 longtask 的最终收敛时间。改动前先用同一脚本在 DSH 中记录基线（预计 8–15 s 级），优化后记录同一口径（目标 `firstInteractiveMs` ≤ 基线 1/10，缓存命中 `settledMs` ≤ 500 ms 且 ≤ 基线 1/10，并同时披露未命中最终收敛 `settledMs`）。若 DSH 桌面环境无法用脚本自动注入 1 万节点库，则在 DSH 自定义 profile（`dsh --profile ...` 或桌面 App 设置→插件安装本地目录）实测并保存截图与 performance JSON 到 `evidence/`。AGENTS.md 明确要求以实测为准，tasks 会把这一步列为独立验收勾选任务。
- **OpenSpec 归档前置顺序验证**：实施归档前检查 `openspec/specs/` 中 4 个目标 capability 是否已存在并含对应原需求；由于 `add-knowledge-base-notes-plugin`、`add-notes-knowledge-graph`、`migrate-notes-graph-to-libs-graph` 的 `tasks.md` 存在未完成项（`add-knowledge-base-notes-plugin` 当前 5/40，`fix-and-polish-notes-article-plugins` 24/26 等），**本变更实施者不得擅自归档其他未完成变更**。正确处理顺序写进 `tasks.md` 与 Migration Plan：代码实施与验证完成后本变更 `tasks.md` 全部勾选、`validate --strict` 通过（exit 0，带归档前置 INFO 属预期）；最终 `openspec archive` 步骤只有在用户/维护者完成并归档上述 4 个基线变更（或确认其对应 capability 基线已写入 `openspec/specs/`）之后才执行。若届时基线 spec 中某 MODIFIED 原 Scenario 标题因上游改动而不同，先按 `openspec instructions specs` 的 MODIFIED 规则对齐原 Scenario 标题再 archive。这样既不虚假宣称归档条件已满足，也不阻塞本变更的提案与实施。

## Risks / Trade-offs

- **[Risk] 增量索引与全量重建在边界条件（大小写冲突文件名、同名歧义、链接行号/区间、删除恢复后链式解析）出现细微不一致** → Mitigation：只改复杂度与批处理时机，不改正则与优先级口径；预建 Map 已证明覆盖 `listByIdentifier` 子集；用固定种子随机差分测试在 ≥200 步混合操作（含 `Foo.md`/`foo.md` 共存、`dup.md` 增删、`[x](a.md)` 与 `[[a]]` 混排）后每一步与全新实例冷重建 `deepEqual` 全部公开查询输出；发现差异立即修增量逻辑而非放宽测试。
- **[Risk] 自研 `planWikilinkEdits` 替代 `computeWikilinkRenameEdits` 后链接改写格式或目录 index 特殊情形与旧版有差异** → Mitigation：现有 `knowledge-notes.test.mjs`、`workspace.test.mjs` 覆盖的改写文本断言（`[[renamed-target]]`、相对链接 `../...`、自身相对链接重写、外部并发修改 `pendingFiles` 不覆盖）必须原样通过；为同名新目标、带别名 `|a`、带 `#heading`、嵌入 `![[...]]`、一行两个相同链接补专项测试；对「目标本身是其他链接的引用源」不在单次改名内级联（只改写指向 `oldRelPath` 的链接，与现状一致，避免级联爆炸）。
- **[Risk] `mtimeMs`/`size` 相同但内容被外部改写的粗时间戳文件系统漏检** → Mitigation：签名纳入 `ctimeMs`+`ino`；`fs.watch` 命中的路径即使签名未变也强制加入 `changed` 重读复核（并限制每轮强制复核上限，如单轮最多 2,000 个 watch 命中路径防大目录批量 touch 拖慢，超出留到下一轮队列）；`fs.watch` 失效或溢出（rename 事件 filename 为目录/null）时下一轮走全量签名 diff。测试模拟「保留 mtime 改写（`fs.utimes` 回写旧 mtime）+ 触发 watch 事件」验证仍被捕获。
- **[Risk] `fs.watch` 句柄泄漏或把 `.foam/cache` 自己写快照的事件当成外部变更引发循环** → Mitigation：watcher 回调首先过滤 `.foam/`、`.obsidian/`、`.git/`、`node_modules/`、`.kb-tmp-` 前缀临时文件；对自己刚提交已更新 `fileStatMap` 的路径签名复核后直接忽略；`idx.dispose()`/`service.removeVault`/`service.dispose` 必调 `watcher.close()` 并清防抖 timer。测试用 `process.listenerCount` 或句柄 spy 验证 dispose 后 watcher 已关闭。
- **[Risk] Host Worker 文件路径在 DSH 桌面安装形态下解析失败（asar/打包目录差异）或 Worker 线程在受限环境抛错** → Mitigation：构建产物 `lib/graph-layout-worker.js` 与 `lib/index.js` 同目录（`new URL('./graph-layout-worker.js', import.meta.url)` 经 `fileURLToPath` 转为绝对路径传入 `new Worker`）；Worker 创建失败、`error`、非零退出、超时全部自动回退到按 12 ms 时间片让出的主线程分片布局（并发 `tree.list`/`note.read` 仍 < 50 ms）；在 DSH 桌面实测任务里必须确认真实安装后 Worker 是否生效并在 `evidence` 记录。
- **[Risk] 持久快照 `JSON.parse`/gzip 占内存或含恶意超大内容** → Mitigation：异步 threadpool `gzip/gunzip` + NDJSON 每 400 行分片 `JSON.parse` 片间 `setImmediate` 让出；读前文件大小上限 512 MB、单条 content ≤ `maxNoteBytes`、noteCount 与扫描到的笔记数差值过大时全量校验（快照条目只在磁盘 `stat` 签名完全匹配时采用，不相信快照自报内容对应关系）；写快照放后台防抖 5 s 且 `dispose` 等待有 1.5 s 上限。
- **[Risk] `cooldownTicks(0)` 配合外部坐标时 `force-graph` 的 `onFinishUpdate` 自动 `zoom.scaleTo` 覆盖我们的 `fit` 或触发多余重绘** → Mitigation：严格先设 `cooldownTicks(0)` 再调 `graphData`，`fit(0)` 放在 `graphData` 之后执行以覆盖引擎默认缩放（本插件原代码第 435 行已有对付该自动缩放的 `fittedScale` 机制，继续保留并更新 `fittedScale`）；用 mock 与真实浏览器双测断言挂载后最终 `zoom` 等于按 bbox 与 `insetLeft` 计算的适应缩放，连续帧后不回跳。
- **[Risk] 视口裁剪在视口边缘把部分可见圆、标签文字或方向箭头裁掉** → Mitigation：圆与指针绘制使用圆半径加屏幕余量 `r + 8/k` 判断；标签使用独立的水平半宽上界 `labelHalfWidth` 与视口做相交判断，允许圆心略在视口外但文字伸入视口的标签正常绘制；连线由引擎默认路径绘制（保持悬停邻居连线完整与方向箭头正常），未做过度连线裁剪以免出现半条线断裂感。
- **[Risk] 局部图谱改为复用引擎实例后旧中心已拖动或平移残留的视角影响新中心可见性** → Mitigation：切中心 `refitKey = `${path}:${depth}`` 变化时在 `ForceGraphView` 内显式 `refit`（重置 `touched` 相关的强制遮挡——只对这次 `refitKey` 变化允许重置视角去适应新中心，与 spec `局部中心切换后重新居中` 完全一致；普通轮询不改 `refitKey` 因此不动用户视角）；清理已不在新 `nodes` 集合内的 `pinned`（现有 `update` 已做）并释放非固定节点残留 `fx`（`pinOnDrag=false` 已释放）。
- **[Risk] 与未归档在途变更 `migrate-notes-graph-to-libs-graph` 的两个 MODIFIED 需求存在基线顺序依赖** → Mitigation：本提案 `proposal.md` 已写明前置归档清单与全部 9 个原 Scenario 标题保留规则；`tasks.md` 把「归档前置基线检查」设为独立步骤，未满足时停在实施完成与验证通过状态并向用户说明，绝不强跑会失败的 `archive` 或偷偷改别的 change 文件。

## Migration Plan

1. **基线留存与测试保护（实施第 0–1 步，未批准不开始）**：用户明确批准本 OpenSpec change 后，先跑当前 `KnowledgeNotesPlugin` 的 `npm run verify` 确认基线绿；编写并运行 `scripts/benchmark-perf.mjs` 记录改动前基线（Host 指标 + 可自动化的 DSH 端到端指标），保存到本 change `evidence/` 作为 ≥10 倍对账依据。
2. **分阶段实施、可独立回滚**（详见 `tasks.md`）：
   - 阶段 A：快速扫描/FD 读取 + 三阶段 `VaultIndex`（自管元数据/O(1) 解析/反向索引）+ 增量写入与对账 + 差分等价测试；保持 `CONTRACT_VERSION=2` 与既有 `graph.get`/`tree.list` 形状，此时仅 `tree.list` 行为已提速而客户端改动小，可独立跑通全部旧 Host 测试。
   - 阶段 B：`.foam/cache` 快照与布局缓存、Worker 预布局与分片回退、新 RPC action（`index.status`/`graph.local`/`graph.layout`/`tags.list`/`note.stat` + 路由接通 `note.resolveLink`）。
   - 阶段 C：`libs/graph` 外部坐标/静态呈现/视口裁剪/热路径优化与 `localGraph` 记忆化；`libs/ui/tree.tsx` 虚拟化；客户端按需加载、快速打开/补全/预览解析/局部图/轮询切换与测试迁移。
   - 阶段 D：发版收尾与实测验收（升版本、lockfile、`lib/` 三个产物、README/`libs` 文档、4.1 全插件扫描、真实 DSH 实测记录）。
3. **部署/升级方式**：在 `KnowledgeNotesPlugin/` 内 `npm run build` 后用 `dsh plugin --profile <profile> add ./KnowledgeNotesPlugin`（或桌面「设置 → 插件」重装本地目录）安装。`contractVersion` 保持 `2`、HTTP 路径与存储 schema 未变，已登记知识库、收藏、偏好、`.foam/trash` 均直接兼容；升级后重载「笔记」面板或重启 DSH 宿主使新 Client 与新 Host 配对运行（README `0.5.0` 明确说明）。首次打开旧库时自动生成 `.foam/cache/`（若默认开启持久缓存），随后重启加载走快照加速。
4. **回滚策略**：
   - 配置级即时回退：把 `persistentIndexCache: false`、`graphPrelayoutEnabled: false` 写入插件配置即可关闭磁盘缓存和预布局 Worker（自动使用无快照索引与有界引擎布局），无需回退代码。
   - 版本级回滚：本变更不修改笔记文件格式、不修改 `knowledge_notes` 存储 domain 的 schema（仍为 version 1），`.foam/cache/` 与 `.foam/trash` 分离且完全可手工删除；回退安装到 `0.4.0` 插件目录即可恢复原行为，旧版会因 `ignoreGlobs`/硬编码 `.foam` 忽略规则自然忽略 `.foam/cache`，目录树和统计不受任何影响。
5. **OpenSpec 归档顺序**：
   - 本变更交付实施完成标准：`tasks.md` 实施任务全部勾选（归档动作本身按仓库惯例由用户确认后执行）、`openspec validate optimize-notes-directory-and-graph-loading --strict` exit 0、`npm run verify` 全绿。
   - 真正执行 `openspec archive optimize-notes-directory-and-graph-loading` 的前置条件：`openspec/specs/knowledge-base-management/spec.md`、`openspec/specs/knowledge-notes-dsh-plugin/spec.md`、`openspec/specs/notes-knowledge-graph/spec.md`（以及 `libs-force-graph-adapter` 若后续再有 MODIFIED）已包含被本变更 MODIFIED 的原需求且保留全部原 Scenario 标题。届时若前置基线 change 尚未归档，先向用户列出需先完成并归档的基线 change（`add-knowledge-base-notes-plugin`、`add-notes-knowledge-graph`、`migrate-notes-graph-to-libs-graph`），由用户决定先归档它们或仅保留本变更待归档，不擅自改动其他 change 的任务完成状态。
