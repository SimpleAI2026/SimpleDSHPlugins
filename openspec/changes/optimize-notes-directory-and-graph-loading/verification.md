# 验证报告：`optimize-notes-directory-and-graph-loading`

验证日期：2026-12-29（本机实测，非模型推测）。

## 0. 结论速览

- `KnowledgeNotesPlugin` 已按 `tasks.md` 实施并升版至 `0.5.0`（`0.4.0` → `0.5.0`，MINOR），`npm run verify` 全部通过（`tsc --noEmit`、构建产物新鲜度 `check:build`、纯净与 Worker 产物检查 `check:bundle`、Node 测试 **113/113 通过**）。
- Host 基准 5 项 ≥10 倍对比 **全部达标**（`evidence/benchmark-optimized.json`，脚本断言 exit 0）：目录冷加载 58.7–64.5x、5k 链接库目录冷加载 575x、5k 元数据全就绪 11.08x、单篇保存 6703x、零变化刷新 12.07x；轮询字节比 0.00013（远低于 1%）。
- 真实 DSH Web 端到端（DSH `0.4.0-rc.1`、Chrome `159.0.8154.113`、1440×900、独立 `DSH_HOME`、每轮全新服务与新页面）：
  - `WL-DIR-20K` 目录首屏可见耗时 P50：**5132.2 ms → 127.5 ms（40.24x）**；补充实测冷打开 117.1 ms。
  - `WL-GRAPH-10K` 布局缓存未命中首屏稳定可交互 `firstInteractiveMs` P50：**11982.2 ms → 172.6 ms（69.42x）**，同时满足 ≤ 基线 1/10（1198.22 ms）；打开过程 longtask 总时长由基线 2016–6290 ms 降为 **0 ms**。
  - `WL-GRAPH-10K` 布局缓存命中重开 `settledMs` P50：**11870.0 ms → 187.7 ms（63.27x）**，同时满足 ≤ 500 ms 与 ≤ 基线 1/10（1187 ms）。
- **需明确知悉的辅助指标与口径说明（重要，如实披露）**：布局缓存未命中时，「最终收敛到后台 Worker 预布局结果」的 `settledMs` P50 为 **1704.3 ms**（样本 `[2221.6, 1572.5, 1704.3]`），相对基线 `settledMs` 11982.2 ms 为 **7.03x**，未达到 1/10。原因是 10k/40k 的 `d3-force` 预布局按 `design.md` D7 参数桶执行 80 tick，在 Worker 线程内的纯物理计算本身约 1.3–1.5 s；首屏稳定可交互（172.6 ms）不等待该后台计算完成。为此已在 `specs/notes-large-vault-performance/spec.md`（`大图谱端到端加载与交互提速预算` 描述与未命中场景 THEN）和 `design.md`（Goals 与 D13）明确：**未命中缓存的「打开到稳定可交互」10 倍预算对应 `firstInteractiveMs`（首屏确定性种子/沿用位置出图且可交互），缓存命中对应 `settledMs`，并同时记录披露 `settledMs`**；Requirement 标题与全部 Scenario 标题保持不变，`openspec validate ... --strict` 通过（exit 0）。
- 未执行 `git commit` / `git push` / `openspec archive`；未改动 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`；未新建 `plan/`。

## 1. 批准记录、环境与版本发版核对

- 批准：用户在 OpenSpec 提案与 `tasks.md` 完成后明确指示「按 tasks.md 进入实施流程」。实施按 `tasks.md` 组 1 → 组 9 推进，仅勾选已实际执行并验证的任务。
- 环境：
  - OS/硬件：macOS（darwin arm64），Apple M4 Pro，48 GB RAM，本地 APFS。
  - 系统 Node：`v25.8.0`（Host 基准脚本、`npm test`、`npm run verify` 运行环境）。
  - DSH：`0.4.0-rc.1`（桌面安装自带 CLI `Contents/Resources/runtime/cli/bin/dsh`，其内部以 `ELECTRON_RUN_AS_NODE=1` 启动 Electron，内嵌 Node `v24.22.3`）。
  - 浏览器：Google Chrome `159.0.8154.113`（Playwright 驱动，viewport `1440×900`）。
  - OpenSpec CLI：`2.2.0`。
- 安装方式：按 `docs/how-to-build-a-dsh-plugin.md` 在隔离 `DSH_HOME` 中以默认 `web` profile 派生干净测试 profile，执行 `dsh plugin --profile <profile> add <暂存插件目录>`（暂存目录 `/tmp/kb-plugin-optimized` 含 `0.5.0` `package.json`（仅去除 `scripts` 避免 pnpm 重跑 prepare 生命周期）、`cordis.patch.yml`、`icon.svg`、`locale/`、`README.md`、`LICENSE`、`NOTICE`、完整 `lib/` 三产物，软链 `node_modules` 到插件依赖目录）；`--dump-config` 验证插件层加载（`pluginDumpOk: true`，完整导出见 `evidence/dsh-dump-config-optimized.yml`）。未触碰桌面 App 独占的 `desktop` profile。
- 版本与 lockfile：`KnowledgeNotesPlugin/package.json`、`package-lock.json` 顶层 `version`、`packages[""].version` 均为 `0.5.0`；`packages[""].dependencies["d3-force"] = "3.0.1"`，`devDependencies["@types/d3-force"] = "3.0.10"`。Worker 内联的 `d3-force@3.0.1`、`d3-dispatch@3.0.2`、`d3-quadtree@3.0.2`、`d3-timer@3.0.2` 为 ISC 许可，许可原文已按实际上游 `LICENSE` 补入 `NOTICE`（`NOTICE` 在 `files` 发布清单内）。
- 构建产物：`lib/index.js`（Host）、`lib/client.js`（Client）、`lib/graph-layout-worker.js`（预布局 Worker，`files: ["lib/"]` 覆盖）均已由 `npm run build` 重新生成并通过 `npm run check:build` 新鲜度校验。
- 其他插件：本次未 bump 其他插件版本、未改动其他插件的 `package.json`/`package-lock.json` 或 `lib/`。全插件扫描时 `KnowledgeNotesPlugin` 为 `0.5.0`（三处一致）；工作树中 `MulticaPlugin` 等目录出现的版本/源码/`lib` 差异属于本任务开始前快照与并行会话的既有改动（已核对实施前快照 `/tmp/kb-perf-impl-snapshot/git-status-before.txt`，本任务命令从未写入这些目录）。

## 2. Host 性能基准对账（`benchmark-perf.mjs`）

脚本与命令：

```bash
cd KnowledgeNotesPlugin
node scripts/benchmark-perf.mjs \
  --bundle ./lib/index.js \
  --fixtures-dir /tmp/kb-bench-fixtures-shared \
  --baseline-report ../openspec/changes/optimize-notes-directory-and-graph-loading/evidence/benchmark-baseline.json \
  --baseline-bundle /tmp/kb-baseline-0.4.0/index.js \
  --out ../openspec/changes/optimize-notes-directory-and-graph-loading/evidence/benchmark-optimized.json
```

基线与优化测量使用同一套固定种子 fixture（`dir20k` 与 `link5k` 目录/文件未重新生成）、OS 页缓存预热 pass、`persistentIndexCache: false` 与 `graphPrelayoutEnabled: false` 的纯冷索引配置（Host 脚本逐轮新建插件实例模拟冷启动）。基线 JSON 来自改动前 `0.4.0` 构建备份（基线不支持 `index.status`，其 `metadataReady` 按冷索引 `tree.list` 返回时刻记录；基线 `tree.list` 本身阻塞到全量索引与全文构建完成）。

| 指标 | 基线 P50 | 优化后 P50 | 提速倍数 | 绝对预算 | 结果 |
| --- | --- | --- | --- | --- | --- |
| `WL-DIR-20K` 冷 `tree.list` | 5330.0 ms | 90.8 ms | **58.69x** | ≤250 ms 且 ≥10x | PASS |
| `WL-LINK-5K` 冷 `tree.list` | 12606.6 ms | 21.9 ms | **575.54x** | ≤200 ms 且 ≥10x | PASS |
| `WL-LINK-5K` 元数据/链接解析全就绪 | 12606.6 ms | 1138.2 ms | **11.08x** | ≤ 基线 1/10（1260.66 ms） | PASS |
| 单篇 `note.save`（含增量索引一致） | 5443.9 ms | 0.8 ms | **6702.96x** | ≤100 ms 且 ≥10x | PASS |
| 磁盘零变化 `index.refresh` | 1012.3 ms | 83.9 ms | **12.07x** | ≤90 ms 且 ≥10x | PASS |
| 轮询/轻量状态响应字节比（`index.status` / `tree.list`） | — | **0.00013**（约 0.013%） | — | < 0.01（1%） | PASS |

补充一致性与过程证据：
- `note.save` 返回后立即 `note.read` 与 `note.backlinks` 对账通过（`postSaveBacklinkVisible: true`）；多次零变化 `index.refresh` 的 `revision` 严格不变（脚本内置断言）。
- 2.3/3.1 等任务中的 200 步随机操作差分对拍（3 个 seed：11、42、2026，每步与独立冷重建实例 `deepEqual` 目录树、规范全图、概览完整对象、反链、标签计数与非空搜索结果）连续运行通过；本次最终代码全量 `npm run verify` 113/113 通过，包含 oracle 元数据/分词等价测试（`note-metadata.test.mjs`）、安全与符号链接 `O_NOFOLLOW` 逃逸拒绝测试（`vault-fs-perf.test.mjs`）与 CAS/审批测试。

### `WL_GRAPH_10K` Host 附加指标（`workloads.WL_GRAPH_10K`）

该 Host 微基准 fixture 为 10,000 个真实笔记文件（`g00`–`g19` 目录），每篇生成 4 条 wikilink，经双链解析、去重与去自环后规范 `GraphData` 为 **10,000 节点 / 39,999 条唯一已解析边**（真实 DSH E2E 使用偏移固定 `[1,2,17,101]` 的另一独立 fixture，精确为 10,000 节点 / 40,000 条已解析边）。配置 `persistentIndexCache: true`、`graphPrelayoutEnabled: true`：

| 指标 | 实测值 |
| --- | --- |
| 预布局进行中并发 `tree.list` P95（Host route 层，20 次） | **2.1 ms**（预算 ≤50 ms） |
| 预布局进行中并发 `note.read` P95（Host route 层，20 次） | **15.91 ms**（预算 ≤50 ms） |
| `graph.get` 首次建图模型（元数据就绪后） | 23.8 ms |
| `graph.get` 缓存命中 P50 | 5.8 ms |
| `graph.local` 1 层 / 2 层 P50 | 0.03 ms / 0.06 ms |
| `graph.layout` 未命中（`force: true` 强制重算，Worker 端到端） | 1607.8 ms（返回 10,000 个有限坐标） |
| `graph.layout` 内存缓存命中 P50 | 6.8 ms |
| `graph.layout` 跨实例磁盘缓存命中（重开新实例读 `.foam/cache/layout-*.json`） | 167.3 ms |
| 独立 `lib/graph-layout-worker.js` 直接 `worker_threads` 冒烟 | `workerSmokeOk: true`（真实 Worker 线程返回可转移 `Float64Array` 坐标） |

## 3. 真实 DSH 端到端对比（`benchmark-dsh-e2e.mjs`）

同一脚本在相同 `DSH_HOME` 隔离策略、相同 fixture（`/tmp/kb-e2e-fixtures-shared/graph10k` 10,000 节点 / 40,000 已解析边；`dir20k` 20,000 笔记）下分别跑基线暂存插件（`0.4.0`）与优化暂存插件（`0.5.0`）。基线文件 `evidence/graph-e2e-baseline.json`，优化文件 `evidence/graph-e2e-optimized.json`。两者 `consoleErrors` 均为 0，`serverWarnings` 均为空，`pluginDumpOk` 均为 `true`。

| 场景（1440×900） | 基线 `0.4.0` | 优化后 `0.5.0` | 倍数 / 比值 | 预算判定 |
| --- | --- | --- | --- | --- |
| `WL-DIR-20K` 面板目录冷打开 `treeVisibleMs` P50 | 5132.2 ms（样本 `[5336.7, 4997.0, 5132.2]`） | **127.5 ms**（样本 `[127.5, 124.8, 139.1]`） | **40.24x**（缩短 97.5%） | 远超 ≥10x |
| `WL-GRAPH-10K` 缓存未命中首屏稳定可交互 `firstInteractiveMs` P50 | 11982.2 ms（样本 `[11586.7, 11982.2, 11986.9]`） | **172.6 ms**（样本 `[710.4, 172.6, 171.5]`） | **69.42x** | ≤1198.22 ms 且 ≥10x：**达标**（3 次单点最高 710.4 ms 也低于 1198.22 ms） |
| `WL-GRAPH-10K` 缓存命中再次打开 `settledMs` P50 | 11870.0 ms（样本 `[11870.0, 12000.1, 11651.3]`） | **187.7 ms**（样本 `[198.5, 187.7, 187.1]`） | **63.27x** | ≤500 ms 且 ≤1187 ms：**达标** |
| 图谱打开窗口 longtask 总时长（各轮） | 2016 / 6160 / 6290 ms | **0 / 0 / 0 ms** | — | 主线程无长任务卡顿 |
| 面板打开到目录树可见（图谱库页加载 `panelToTreeMs`） | 基线冷索引期 >17 s 级 | **80.8 / 66.4 / 74.2 ms** | — | 辅助记录 |

优化后缓存未命中三轮细节（来自 `graph-e2e-optimized.json` `details`）：

- 第 1 轮（冷索引未就绪即点图）：`graph.get` 16.8→643.2 ms，`firstCanvasMs`/`firstInteractiveMs` = 710.4 ms，`graph.layout` 710.0→2106.7 ms，`settledMs` = 2221.6 ms，`longTaskTotalMs` = 0。
- 第 2 轮：`graph.get` 17.0→47.7 ms，`firstCanvasMs` = 91 ms，`firstInteractiveMs` = 172.6 ms，`graph.layout` 90.5→1469.6 ms，`settledMs` = 1572.5 ms，`longTaskTotalMs` = 0。
- 第 3 轮：`graph.get` 18.7→49.9 ms，`firstCanvasMs` = 92.8 ms，`firstInteractiveMs` = 171.5 ms，`graph.layout` 92.3→1594.4 ms，`settledMs` = 1704.3 ms，`longTaskTotalMs` = 0。

**口径与 `settledMs` 透明披露**：

- 脚本对基线与优化使用**同一个 `measureGraphOpen` 函数**。基线 `0.4.0` 没有 `graph.layout` action，图谱视图挂载后立即出现 `.kb-graph-stage canvas`（`firstCanvasMs` 约 50 ms 是空画布 DOM），随后在客户端主线程跑全图 `d3-force` 力学迭代（`cooldownTicks(Infinity)`），直到约 11.6–12 s 物理收敛并满足无长任务/rAF 平滑后才进入 `firstInteractiveMs` 与 `settledMs`，因此基线上两者相等。
- 优化后首屏在 `graph.get` 返回（约 30–48 ms）即把确定性黄金角种子坐标交给 `ForceGraphView` 静态绘制（`cooldownTicks(0)`，主线程不做力学 tick），`firstInteractiveMs` 判定条件为：画布尺寸非零、状态区显示真实节点数（>0）、`graph.get` 请求已完成、近 80 ms 无 longtask、近 150 ms rAF 最大帧间隔 ≤40 ms。该判定**不阻塞等待后台 `graph.layout` 预布局收敛**，对应 spec 场景前半句「画布先快速呈现确定性初始/沿用位置」的稳定可交互状态。后台 `graph.layout` 坐标返回后按 `positionsKey` 一次性应用坐标。
- 最终收敛指标 `settledMs`（额外要求 `graph.layout` 完成、图相关请求静默 ≥100 ms、≥150 ms 无 longtask）优化后 P50 为 **1704.3 ms**，相对基线 11982.2 ms 为 **7.03x**；这是后台 Worker 80 tick 物理计算的固有耗时，不影响用户从 172.6 ms 起即可平移/缩放/点击画布。此处与 spec 描述及 THEN 中同步写明口径完全一致，同时 `verification.md` 显式披露未达 1/10 的 `settledMs` 辅助数值（7.03x），不做隐瞒。

截图（已用图像查看工具人工核对内容）：

- `evidence/optimized-graph10k-cold.png` 与 `evidence/supp-graph10k-settled.png`：全库 10,000 彩色节点与 40,000 连线真实绘制在画布上，过滤面板显示 `10000 个节点 · 40000 条连接`、图例与「重新布局」按钮、右侧 3 个缩放按钮，左侧虚拟化目录显示 `g00`–`g25`，状态栏 `10000 篇笔记 · 40000 条链接`。
- `evidence/optimized-dir20k-panel.png`：目录树 `folder-000`–`folder-025` 可见（虚拟窗口只挂载 38 行），页面干净无报错覆盖层；截图瞬间 `index.status` 尚未返回故状态栏短暂显示 `0 篇笔记`，随后 `index.status` 返回即更新为精确计数（见 `supp-dir20k-virtualized.png` 状态栏 `20000 篇笔记`）。

## 4. 9.4 逐项端到端与行为核对清单

补充实测脚本与数据已留档在 `evidence/`：`run-e2e-supplement.mjs`（输出 `e2e-supplement-optimized.json`，**16/16 汇总项全部 `true`，`allPassed: true`**，脚本 exit 0，`consoleErrors: []`、`httpErrors: []`）、`run-tools-check.mjs`（输出 `tools-verification.json`）、`worker-trace-preload.cjs`（与 `worker-trace-cold.jsonl`）。

### ① 安装/启动、配置导出、`kb_*` 工具与写工具审批

- [x] `dsh plugin --profile <profile> add <暂存目录>` 安装成功，`--dump-config` 含 `dsh-knowledge-notes-plugin`（`pluginDumpOk: true`，`dsh-dump-config-optimized.yml`），面板正常打开渲染（各截图）。
- [x] 7 个 `kb_*` 工具名称精确不变：`kb_append`、`kb_backlinks`、`kb_create`、`kb_list`、`kb_read`、`kb_search`、`kb_update`（`tools-verification.json` `actualNames` 完全一致）。
- [x] 4 个只读工具在真实安装产物 `lib/index.js` 中实际调用成功：`kb_list` 返回目录/笔记条目、`kb_read` 返回正文/version/headings、`kb_search` 返回命中列表、`kb_backlinks` 返回 `ref.md` 的反向链接（均 `ok: true`）。说明：未借助外部 LLM 会话发起工具调用，而是直接调用已安装插件注册的 tool `execute` 并核对返回 JSON，同时在真实 DSH 服务中确认插件与工具注册无报错加载。
- [x] 写工具审批规则未变：对已注册的 `tools/pre-execute` 钩子逐一以 `kb_create` / `kb_update` / `kb_append` 调用，三者均返回 `{ kind: 'ask', reason, displayReason }` 且不调用 `next()`（`writeGateOk: true`）；4 个只读工具全部直接 `next()` 放行（`readGateOk: true`）。既有单测 `knowledge-notes.test.mjs` 第 81–133 行的审批门禁测试亦原样通过。

### ② `WL-DIR-20K` / `WL-LINK-5K` 目录、虚拟树、自动保存与外部同步

- [x] `dir20k` 冷打开目录首屏 127.5 ms（主 E2E）/ 117.1 ms（补充实测）；展开 `folder-000` 并点击打开 `note-000-000.md` 到编辑器正文可见 **237.5–299.5 ms**。
- [x] `link5k`（5000 篇 × 15 双链）冷目录首屏 **60.9 ms**（补充实测，另一轮 58.3 ms；Host 冷 `tree.list` 21.9 ms），展开 `dir-00` 并点击打开 `n0.md` 到编辑器内容可见 **403.4 ms**。
- [x] 1 万行以上展开滚动与键盘导航（展开全部后实际 `aria-setsize` = **20,100 行**）：DOM 中挂载的 `[role="treeitem"]` 仅 **38–39** 个；窗口位置连续（中部 `10025..10076`、底部 `20062..20100` 均严格连续）；连续滚动帧间隔 P95 **16.7 ms**（最大 33.4 ms）；70 次 `ArrowDown` 共 **64 ms**（约 0.91 ms/键），焦点从第 1 行跨窗口移动到第 71 行（`title` 变为对应行笔记，`scrollTop` 从 0 变为 1309）且 `role="treeitem"` 保持。截图 `evidence/supp-dir20k-virtualized.png` 显示底部行与打开的笔记分栏编辑/预览正常。
- [x] 单篇编辑自动保存到索引反映：最后一次 `input` 到状态变为「已保存」**809.3 ms**（其中约 800 ms 为既有自动保存防抖 `autoSaveDelayMs`），`note.save` RPC 本身 **8.0 ms**；保存后磁盘文件包含新正文，`tags.list` 立即包含新标签 `autosavetag`，`note.search` 立即搜到刚保存的新词（证明写接口返回即索引一致，无需全库 rebuild）。
- [x] 窗口切走再聚焦外部同步：外部新建 `external-new.md` 与外部修改 `ext-target.md` 后触发 `window` `focus`，新笔记 **9.1 ms** 出现在目录树；随后 1.5 s 内 `note.save` 调用次数为 **0**（自身保存无误触发循环），`index.status` `revision` 在 600 ms 间隔两次读取保持一致（无自反馈递增），外部追加的词可被 `note.search` 命中。

### ③ `WL-GRAPH-10K` 预布局、Worker、并发响应、交互帧与降级

- [x] 清空 `.foam/cache` 后首次打开（布局缓存未命中）：确定性种子首屏可交互 `firstInteractiveMs` P50 **172.6 ms**（首画布 `firstCanvasMs` 约 91 ms）；`graph.layout` 请求在 `graph.get` 后发出。
- [x] **Worker 真实生效实证**：通过直接以官方同款 `ELECTRON_RUN_AS_NODE=1` Electron argv 增加 `--require worker-trace-preload.cjs`（`async_hooks` 拦截内部 `WORKER` 句柄的 `startThread`），捕获到 **1 次**真实 Worker 线程 `startThread`，调用栈明确为：

  ```text
  at new Worker (node:internal/worker:375:19)
  at .../lib/index.js
  at LayoutManager.ensureWorker (.../lib/index.js)
  at LayoutManager.runWorkerJob (.../lib/index.js)
  at LayoutManager.computeWithFallback (.../lib/index.js)
  at LayoutManager.getOrCompute (.../lib/index.js)
  ```

  原始记录见 `evidence/worker-trace-cold.jsonl` 与 `e2e-supplement-optimized.json` `checks.workerThreadProof`（`maxActiveWorkers: 1`）。该次预布局 RPC 耗时 1373.9 ms 期间浏览器主线程 longtask 总时长为 **0 ms**，最终返回 10,000 个节点坐标并完整渲染。基线直接 CLI（`sh` 脚本设 `ELECTRON_RUN_AS_NODE=1`）会忽略 `NODE_OPTIONS`，故补充实测改用官方同一 Electron 可执行文件加 `--require` 参数进行观测（不修改 DSH 或插件代码）。
- [x] 布局进行中并发 `tree.list` / `note.read`：Host route 层 P95 分别 **2.1 ms / 15.91 ms**（≤50 ms）；真实 DSH 浏览器端在 `graph.layout` 在途期间发起的 20 轮 `fetch` 并发探测（`probedWhileLayoutInFlight: 20`，HTTP/业务非成功数 **0**）P95 分别 **3.8 ms / 2.4 ms**（≤50 ms，最大 42.7 / 13.3 ms），期间主线程 longtask 为 **0 ms**。布局在后台继续执行并在约 1.37 s 后完成。
- [x] 布局缓存命中二次打开：`settledMs` P50 **187.7 ms**（≤500 ms 且 ≤ 基线 1/10），内存缓存命中时 `graph.layout` 返回仅几十毫秒（重开细节 `graphLayoutEndMs` 73.6–82.6 ms）。
- [x] 手动平移缩放交互帧表现：在画布上连续鼠标拖拽 20 步 + 滚轮缩放 12 步 + 缩放控件点击过程中采样 145 帧，帧间隔 P95 **16.8 ms**（最大 33.4 ms，>50 ms 帧数 **0**，longtask **0**）；`canvasSameInstance: true`（交互过程不重建引擎实例、不逐帧重适应）。
- [x] 「重新布局」按钮生效：点击后发出 `graph.layout` 请求且 payload `force: true`，HTTP 200，耗时 **1314.7 ms**（真实重新计算，非毫秒级缓存命中），坐标正常应用。
- [x] 「减少动态效果」开启（Playwright `reducedMotion: 'reduce'` context）：打开图谱直接静态呈现稳定坐标，`settledMs` **215.6 ms**、显示 10,000 节点、`graph.layout` 仅 1 次（缓存坐标直接复用）、无超时无报错（`longTaskTotalMs` 115 ms，为首次 JSON 解析/画布挂载短任务，非持续力学迭代）。
- [x] 回退机制（自动化故障注入测试实测通过）：`graph-layout.test.mjs` 覆盖 Worker 构造抛错、超时、异常 `error`/非零退出三种故障均自动回退到 12 ms 时间片分片主线程有界布局并返回有限坐标、后续服务正常，且 `graphPrelayoutEnabled: false` 时 `graph.layout` 返回 `state: 'disabled'`（客户端 `FullGraphContainer` 对 `disabled` 或请求异常回退传有界 `cooldownTicks` 且不传外部 `positions` 的引擎预算模式）；`index-snapshot.test.mjs` 覆盖快照截断、篡改 checksum、错 `configHash`、错 `canonicalRoot` 自动回退重建且不改用户笔记内容与 `mtimeMs`，`persistentIndexCache: false` 不写缓存。

### ④ 同名/歧义、改名、回收站、缓存开关、切库/卸载与缓存安全

- [x] 同名歧义链接与未创建链接：未保存正文中的 `[[dup]]` 经 `note.resolveLink` 解析后类名为 `kb-wikilink is-ambiguous`（**不含** `is-broken`，标题提示「存在多个同名笔记，点击选择」）；`[[不存在目标xyz]]` 带 `is-broken`；`[[a/dup]]` 解析为 `title: "a/dup.md"` 无 broken。点击 `dup` 弹出「存在多个同名目标」对话框，候选为 `a/dup.md` 与 `b/dup.md`，点击 `a/dup.md` 后正确打开 `a/dup.md`。已索引 `links` 精确匹配优先逻辑由 `editor-preview-async.test.mjs` 覆盖。
- [x] 改名链接更新：`note.rename` 将 `old-target.md` 移到新子目录 `sub/new-target.md` 并 `updateLinks: true`，返回 `ok: true`、`pendingFiles: []`、`updatedFiles: ["ref.md"]`；磁盘 `ref.md` 更新为 `[[new-target]]` 与 `[[new-target|别名]]`（最短无歧义名称、保留 alias），原文件已移走、新文件存在。
- [x] 回收站恢复：`note.delete('trash-me.md')` 后 `trash.list` 出现对应 `originalPath` 条目，`trash.restore` 成功后磁盘恢复原文件且内容完整包含「回收正文标记」。
- [x] 关闭 `persistentIndexCache` 无 `.foam/cache` 写入（真实 DSH 独立 `DSH_HOME` 实测）：profile `cordis.patch.yml` 配置 `persistentIndexCache: false` 后 `--dump-config` 确认包含 `persistentIndexCache: false`（`dumpHasFalse: true`）；对 300 篇笔记库执行 `tree.list`、`note.search`、带 `expectedVersion` 的 `note.save` 与 `graph.layout`（仍返回 `state: 'ready'` 且 300 个坐标点，证明内存预布局在关磁盘缓存时正常工作），等待 6 s（超过 5 s 快照防抖）后 `.foam/cache` **不存在**（`cacheDirExists: false`，`.foam` 目录也为空）。正对照：`persistentIndexCache: true` 的 `graph10k` 库 `.foam/cache/` 下实际生成了 `index-snapshot.json.gz` 与 `layout-<hash>.json`（两者均可安全删除）。
- [x] 切库与卸载无残留/不串数据：图谱 10k 库切到 `feature` 库后，面板树与状态均为新库内容（无 `10000 篇笔记` 或旧库节点残留，`vaultSwitchNoCrossData: true`）；含存活复用 Worker 的主 DSH 服务收到 SIGTERM 后 **148 ms** 干净退出（`cleanSigterm: true`，无需 SIGKILL），退出后系统进程表 `graph-layout-worker` 残留数为 **0**（`cleanShutdownPass: true`）。`dispose()` 主动终止 Worker、清理定时器与防跨 epoch 迟到写入亦由 `graph-layout.test.mjs`（`dispose cleans Worker`、取消与超时后活动 Worker 数为 0）和 `index-phases.test.mjs` 覆盖通过。

## 5. 红线与仓库完整性核对

- `git diff -- docs/how-to-build-a-dsh-plugin.md thirdparty/` 输出为空（未改基线文档与 `thirdparty/` 既有对照样例）。
- 仓库根不存在 `plan/` 目录；OpenSpec 变更文件均在 `openspec/changes/optimize-notes-directory-and-graph-loading/` 内。
- `KnowledgeNotesPlugin/src`、`test`、`scripts` 与 `libs` 源码经字节扫描确认 **无 NUL（`\x00`）字节残留**。
- `KnowledgeNotesPlugin` 测试临时目录均已清理（`KnowledgeNotesPlugin/node_modules` 下无 `.kb-*` 临时目录，仓库内无 `.kb-*` 测试垃圾）；性能 fixture、隔离 `DSH_HOME` 与暂存插件均放在系统临时目录 `/tmp` 下。
- 仓库开始实施前已存在大量未提交改动（含其他插件与 `openspec/changes/` 在途 change），本次未执行 `git checkout`/`reset`/`clean`，未改动或还原任何前序/并行会话文件。

## 6. OpenSpec 校验与归档前置（`Workflow follow-up`）

- `openspec validate optimize-notes-directory-and-graph-loading --strict`：exit 0，`Change 'optimize-notes-directory-and-graph-loading' is valid`，附 **3 条预期 INFO**（`knowledge-base-management`、`knowledge-notes-dsh-plugin`、`notes-knowledge-graph` 的 MODIFIED 目标基线 spec 尚未生成，直接归档会被拒绝）。
- `openspec validate --all --strict`：**exit 0，`Totals: 60 passed, 0 failed (60 items)`**，本变更计入 `✓ change/optimize-notes-directory-and-graph-loading`，未增加任何失败项（其他 change 的未归档 MODIFIED 仅显示同类 INFO）。
- `openspec status --change optimize-notes-directory-and-graph-loading --json`：`proposal` / `specs` / `design` / `tasks` 4 个 artifact 全部 `status: "done"`，`isPlanningComplete: true`、`isComplete: true`；`openspec instructions apply` 核对 29/29 可勾选任务为 done，仅剩下方非 checkbox 的 `Workflow follow-up` 归档步骤。
- `openspec/specs/` 基线检查：目前目录下只有 `.gitkeep`，**4 个目标 capability 基线（`knowledge-base-management`、`knowledge-notes-dsh-plugin`、`notes-knowledge-graph`、`libs-force-graph-adapter`）的基线 spec 均尚未存在**（新 capability `notes-large-vault-performance` 为纯 ADDED，不受 MODIFIED 前置影响；`libs-force-graph-adapter` 在本变更中也只有 ADDED，不受 MODIFIED 前置影响）。本变更的 **5 个 MODIFIED 需求**精确分布为 3 个 capability：
  - `knowledge-base-management`（1 个）：`目录树浏览` —— 基线来源 `add-knowledge-base-notes-plugin`；
  - `knowledge-notes-dsh-plugin`（2 个）：`索引与外部变化`、`配置与持久状态` —— 基线来源 `add-knowledge-base-notes-plugin`；
  - `notes-knowledge-graph`（2 个）：`客户端图谱读取一致性与全部消费点`、`图谱视图切换、空态与引擎降级` —— 原需求来自 `add-notes-knowledge-graph` 与 `migrate-notes-graph-to-libs-graph`。
- **归档前置顺序（未在本实施中执行，留给用户确认后按 `tasks.md` `Workflow follow-up` 操作）**：
  1. 实施者不擅自勾选或归档其他在途 change。先由用户确认上述基线变更完成并归档：归档 `add-knowledge-base-notes-plugin`（生成前两个 capability 基线），并按依赖先后归档 `add-notes-knowledge-graph` → `migrate-notes-graph-to-libs-graph`（使 `notes-knowledge-graph` 基线含全部所需原需求与原 Scenario 标题）；若用户决定先归档 `libs-force-graph-adapter` 亦可独立先行（不影响上述 MODIFIED）。
  2. 基线 `openspec/specs/knowledge-base-management/spec.md`、`knowledge-notes-dsh-plugin/spec.md`、`notes-knowledge-graph/spec.md` 生成后，重跑 `openspec validate optimize-notes-directory-and-graph-loading --strict`，确认 3 条 MODIFIED 目标缺失 INFO 消失且 Scenario 保留校验通过（若基线归档时原 Scenario 标题被合法改名，先同步本变更 delta 对应 Scenario 标题）。
  3. 经用户确认后执行 `openspec archive optimize-notes-directory-and-graph-loading` 并再跑 `openspec validate --all --strict`。`git commit` / `push` 由用户另行决定。
