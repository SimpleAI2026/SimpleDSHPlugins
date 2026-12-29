# 实施与验证记录

## 批准与范围

- 变更：`migrate-notes-graph-to-libs-graph`（schema: `spec-driven`）。
- 批准记录（引自实施前临时存档）：
```text
change: migrate-notes-graph-to-libs-graph
approvedAt: 2026-12-29T07:10:03.779Z (2026年12月29日 星期二 15时10分03秒 CST)
userOriginalApproval: 按照 openspec/changes/migrate-notes-graph-to-libs-graph 实现
priorClarificationChoices: 目标 KnowledgeNotesPlugin；展示 ForceGraphView；纯图构建/筛选下沉 libs/graph、IO 与 Foam 解析留 Host
```
- 本实施只改动 OpenSpec 规划范围内的文件（`libs/graph/model.ts`、`libs/graph/index.ts` 一行导出、两份 `libs` README、`KnowledgeNotesPlugin` 内源码/测试/依赖/lockfile/NOTICE/README/`lib/` 产物），未触碰 `WechatArticlePlugin` 与其他插件。

## 实施前基线（任务 1.1–1.3）

- 仓库外逐文件备份与哈希清单目录：`/tmp/notes-graph-mig.aCeSd4`（含用户原话批准存档、`git status`、HEAD、受保护文件哈希、`thirdparty/` 132637 个文件的清单 SHA-256 `9b0da34a94a7606dac74afa2b1d39067eb4fce5bc8fc4cdbcfca9f2660ada079`）。
- `KnowledgeNotesPlugin` 基线（0.3.0）：`npm run typecheck`、`npm run check:build`、`npm run check:bundle` 全部退出码 0，`npm test` 基线 28/28 通过。
- 其余四个插件基线只读 `npm run check:build` 全部退出码 0：`WechatArticlePlugin` 0.4.0、`MyCreatorPlugin` 0.17.2、`Star500Plugin` 0.6.0、`MulticaPlugin` 0.13.0。
- `libs/graph` 使用方核查：全仓各插件 `src` 中仅 `KnowledgeNotesPlugin` 的 3 个文件（`ContextPanel.tsx`、`GraphPage.tsx`、`index.tsx`）引用 `libs/graph`。

## 自动化测试与构建验证

### 任务 6.1：`KnowledgeNotesPlugin` 完整 `npm run verify`

- 在 `KnowledgeNotesPlugin` 内执行 `npm run verify`：退出码 **0**。
  - `tsc --noEmit`：通过。
  - `node scripts/build.mjs --check`（`check:build`）：通过，磁盘 `lib/index.js`、`lib/client.js` 与源码内存重打包逐字节一致。
  - `node scripts/check-bundle.mjs`（`check:bundle`）：通过（ModuleLoader 包装、单一 React、无 Node/Host 内核依赖泄漏、Host 无 React import）。
  - `node --test test/*.test.mjs`：**14 个 suite，51 个测试，51 pass / 0 fail**（含新增/扩展的纯模型 9 个用例、Host 规范契约与缓存、Client 引用复用与跨库迟到丢弃、非画布选择器与标签树、`GraphPage`/`ContextPanel` 挂载 `ForceGraphView` 模拟引擎生命周期测试）。
- 运行前后 `git status --short` 文本完全一致（`cmp` 通过），无测试遗留临时 bundle 文件。

## 任务 6.2：真实 `force-graph@1.52.1` 无头浏览器矩阵

- 环境：本机已安装的 Playwright（`MulticaPlugin/node_modules/playwright`）驱动无头 Chromium（与仓库外临时 HTML 目录打包内联真实 `force-graph@1.52.1`，插件同款 `createForceGraph` 由 `src/client/graph-engine.ts` 导入）；验证脚本与原始 JSON 结果保存在仓库外临时目录（`/tmp/notes-graph-mig.aCeSd4/browser-matrix.mjs`、`browser-matrix-results.json`），临时页面目录已删除。
- 方法说明：
  - 为稳定采样，真实指针交互在 force-graph 离屏命中画布 800ms 节流窗口之后（≥1000ms）执行；坐标使用引擎公开方法 `graph2ScreenCoords(x, y)` 加可见 canvas 的 `getBoundingClientRect()`；`alpha` 采样只被动读取主画布 `arc` 调用参数，不修改任何引擎或 Canvas 行为。
  - 分别测试 `prefers-reduced-motion: reduce`（布局同步完成、过渡 0ms）与 `no-preference`（布局逐步推进、缩放 280ms 过渡）两组上下文。
- 结果：**23/23 通过，0 失败**，页面 `console.error` 与 `pageerror` 均为 **0**。

| 结果 | 检查项 |
| --- | --- |
| 通过 | 初始适应窗口（全部节点在画布内） |
| 通过 | insetLeft=232 让位（最左节点避开左侧浮层） |
| 通过 | 冻结的调用方数据不被改写且视图不报错 |
| 通过 | prefers-reduced-motion 下 warmup 同步完成且 cooldownTicks=0 |
| 通过 | directed 目标端箭头绘制：arrowLength 6↔0，开关像素均有变化且位置不变 |
| 通过 | 悬停自身与直接邻居高亮（alpha=1），无关节点变淡（0.18），触发 onNodeHover |
| 通过 | 移开节点触发 onNodeHover(null) 恢复高亮 |
| 通过 | 真实点击节点触发 onSelect 传入准确 id，点击空白触发 onBackgroundClick |
| 通过 | 缩放/缩小/适应窗口按钮、滚轮缩放与键盘 ArrowRight/+-/0 有效 |
| 通过 | 手动平移后同签名更新保持视角与位置且仅刷新标签 |
| 通过 | 拖动节点后固定（fx/fy 生效、显示取消固定），点取消固定全部释放且不重建引擎 |
| 通过 | 局部 compact：显示标签与方向箭头，不显示缩放或取消固定按钮 |
| 通过 | 同中心切换局部深度 1→2 不重建引擎 |
| 通过 | 局部手动平移后切换中心：旧实例清理，新实例围绕新中心显示 |
| 通过 | 深浅主题切换只更新颜色：文字色变化、位置不变、引擎不重建 |
| 通过 | 空数据只显示一条自定义 emptyText |
| 通过 | 引擎抛异常时局部显示纯文本错误且相邻区域正常 |
| 通过 | 引擎返回无效实例时局部显示纯文本错误且相邻区域正常 |
| 通过 | document.head 由 force-graph 注入的全局样式只匹配 .force-graph-container 与 .float-tooltip-kap |
| 通过 | 模拟其他插件 computedStyle 在图谱加载与卸载前后完全不变 |
| 通过 | 卸载后无残留 .force-graph-container / mount / canvas 且动画帧停止 |
| 通过 | 非减少动态模式下布局迭代推进且缩放按钮有平滑过渡（与减少动态 0ms 形成对照） |
| 通过 | 全部页面 console.error 与 pageerror 为 0 |

### `document.head` 全局样式审计明细

- `force-graph` 在加载时注入的非基线 `<style>` 标签数量：2；解析出的全部 CSS 规则 selector 列表为：
```json
[
  ".float-tooltip-kap",
  ".force-graph-container canvas",
  ".force-graph-container .clickable",
  ".force-graph-container .grabbable",
  ".force-graph-container .grabbable:active"
]
```
- 全部 selector 均只匹配 `.force-graph-container` 或 `.float-tooltip-kap`；模拟的其他插件 DOM 在加载/挂载/卸载前后的 `computedStyle`（display/width/height/color/backgroundColor/cursor/padding）逐项相同。

### Bundle 体积实测对比（0.3.0 基线 vs 0.4.0）

| 产物 | 指标 | 实施前 (0.3.0) | 实施后 (0.4.0) | 增量 |
| --- | --- | --- | --- | --- |
| `lib/client.js` | 原始字节 | 3429275 | 3563112 | +133837 B（约 +130.7 KB） |
| `lib/client.js` | gzip 字节 | 947413 | 993717 | +46304 B（约 +45.2 KB） |
| `lib/index.js` | 原始字节 | 88212 | 90318 | +2106 B |
| `lib/index.js` | gzip 字节 | 20297 | 20858 | +561 B |

## 过程备注（测试工具链发现，非业务缺陷）

- 在探索指针坐标时曾用多处 Canvas 原型补丁辅助诊断；对照实验（零原型补丁，纯 `force-graph` 与 `ForceGraphView` 并排）证明原生点击、悬停、拖拽固定均完全正常，最终矩阵采用只读主画布采样与官方 `graph2ScreenCoords` 坐标并通过全部 23 项。
- 任务 4.3 要求执行 `npm run typecheck` 而 4.4 要求不改动画布组件实现，实施中对 `GraphPage.tsx`/`ContextPanel.tsx` 仅将纯数据函数 import 行从插件 `model.ts` 切到 `libs/graph/model.ts`（各 1 行 diff，JSX 与组件逻辑保持 `GraphView` 不动，已用备份逐行比对验证），画布 JSX 到任务 5.3 才替换为 `ForceGraphView`。

## 任务 6.3：未接入插件与受保护资产零影响

| 插件 | 本次只读 `check:build` 退出码 | 基线退出码 | `lib/` 文件哈希与 1.3 快照逐一相同 | `git status` 状态行与 1.2 相同 |
| --- | --- | --- | --- | --- |
| WechatArticlePlugin | 0 | 0 | 是（2 个文件） | 是 |
| MyCreatorPlugin | 0 | 0 | 是（24 个文件） | 是 |
| Star500Plugin | 0 | 0 | 是（4 个文件） | 是 |
| MulticaPlugin | 0 | 0 | 是（6 个文件） | 是 |

- `docs/how-to-build-a-dsh-plugin.md` SHA-256 实测为 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded`，与实施前完全一致。
- `thirdparty/`（排除 `.git`/`node_modules`）132637 个文件全量清单 SHA-256 仍为 `9b0da34a94a7606dac74afa2b1d39067eb4fce5bc8fc4cdbcfca9f2660ada079`，与 1.2 基线完全一致。
- `KnowledgeNotesPlugin` 的 `cordis.patch.yml`、`src/host/config.ts`、`src/host/tools.ts`、`src/client/diagram.ts` 与本插件 `LICENSE` 原文哈希均未变。

## 任务 6.4：全插件版本扫描与变更范围核对

### AGENTS.md 4.1.6 版本扫描原输出

```text
KnowledgeNotesPlugin	dsh-knowledge-notes-plugin	package=0.4.0	lock=0.4.0	lockRoot=0.4.0	engines.dsh=>=0.3.0-rc.5 <0.5.0-0
MulticaPlugin	dsh-multica-plugin	package=0.13.0	lock=0.13.0	lockRoot=0.13.0	engines.dsh=>=0.3.0-rc.5 <0.5.0-0
MyCreatorPlugin	dsh-mycreator-plugin	package=0.17.2	lock=0.17.2	lockRoot=0.17.2	engines.dsh=>=0.2.0-0 <0.5.0-0
Star500Plugin	dsh-star500-plugin	package=0.6.0	lock=0.6.0	lockRoot=0.6.0	engines.dsh=>=0.2.0-0 <0.5.0-0
WechatArticlePlugin	dsh-wechat-article-plugin	package=0.4.0	lock=0.4.0	lockRoot=0.4.0	engines.dsh=>=0.3.0-rc.5 <0.5.0-0
```

- 所有声明 `dsh.bundle` 的插件 `package` / `lock` / `lockRoot` 三处版本全部相等；`KnowledgeNotesPlugin` 为 `0.4.0`，其余插件版本号与实施前逐一相同，`engines.dsh` 均未变。
- 相对 1.2 基线新增出现在 `git status --short` 中的路径（其余修改路径在实施前工作区已是 M/?? 状态）为：
```json
[
  "KnowledgeNotesPlugin/NOTICE",
  "KnowledgeNotesPlugin/src/client/graph-engine.ts",
  "KnowledgeNotesPlugin/test/graph-data-client.test.mjs",
  "KnowledgeNotesPlugin/test/graph-view.test.mjs"
]
```
- 新增状态路径全部在白名单内（本 change 的 OpenSpec 目录、新增的 `graph-engine.ts`、两个新增测试文件、`NOTICE`）；`libs/graph/model.ts` 位于原本即为未跟踪状态的 `libs/` 内，属于本变更计划文件。
- 未新增 `plan/` 目录，无 `.env` 或密钥文件变动；`docs/how-to-build-a-dsh-plugin.md` 的 `git diff` 为空（SHA-256 亦与基线一致）；`docs/dsh-market-submission.md` 未写入 `KnowledgeNotes` 且 mtime 早于实施开始时间。
- `KnowledgeNotesPlugin` 在 `package.json` 中只改动了 `version`（0.3.0→0.4.0）与新增 `dependencies["force-graph"] = "1.52.1"`；lockfile 仅同步版本号与 `force-graph` 新增依赖树。

### 当前全仓 `git diff --stat`（含工作区既有未提交改动，供审阅对照）

> 注意：仓库在 1.2 快照时就有大量前序/用户未提交改动（见上方新增状态路径对比），以下 `git diff --stat` 为全仓原样输出，不代表全部行均由本变更产生；本变更相对基线的增量路径以上一节为准。

```text
 AGENTS.md                                          |     3 +-
 KnowledgeNotesPlugin/NOTICE                        |   316 +
 KnowledgeNotesPlugin/README.md                     |    26 +-
 KnowledgeNotesPlugin/lib/client.js                 |  5131 ++++++--
 KnowledgeNotesPlugin/lib/index.js                  |   429 +-
 KnowledgeNotesPlugin/locale/en.json                |     6 +-
 KnowledgeNotesPlugin/locale/zh-CN.json             |    34 -
 KnowledgeNotesPlugin/package-lock.json             |  2531 +++-
 KnowledgeNotesPlugin/package.json                  |    14 +-
 KnowledgeNotesPlugin/scripts/build.mjs             |     4 +-
 .../src/client/KnowledgeWorkbench.tsx              |  1127 +-
 KnowledgeNotesPlugin/src/client/api.ts             |    41 +-
 KnowledgeNotesPlugin/src/client/index.tsx          |    73 +-
 .../src/client/markdown-preview.tsx                |   241 +-
 KnowledgeNotesPlugin/src/client/styles.css         |  1136 +-
 KnowledgeNotesPlugin/src/host/foam-kernel.ts       |   131 +-
 KnowledgeNotesPlugin/src/host/index.ts             |    28 +-
 KnowledgeNotesPlugin/src/host/routes.ts            |    17 +-
 KnowledgeNotesPlugin/src/host/service.ts           |    96 +-
 KnowledgeNotesPlugin/src/host/storage.ts           |   153 +-
 KnowledgeNotesPlugin/src/host/tools.ts             |     9 +-
 KnowledgeNotesPlugin/src/host/vault-fs.ts          |    18 +-
 KnowledgeNotesPlugin/src/shared/contracts.ts       |    10 +-
 KnowledgeNotesPlugin/test/knowledge-notes.test.mjs |    20 +-
 KnowledgeNotesPlugin/tsconfig.json                 |    13 +-
 MulticaPlugin/README.md                            |    51 +-
 MulticaPlugin/lib/client.js                        | 12497 ++++++++++++++++---
 MulticaPlugin/lib/index.js                         |  1492 ++-
 MulticaPlugin/locale/en.json                       |    75 +-
 MulticaPlugin/locale/zh-CN.json                    |    75 +-
 .../task-transcript/agent-transcript-dialog.tsx    |    26 +-
 .../issues/components/execution-log-section.tsx    |    21 +-
 .../views/issues/components/issue-detail.tsx       |    19 +-
 .../views/issues/components/issue-run-timeline.ts  |    21 +-
 MulticaPlugin/package-lock.json                    |     4 +-
 MulticaPlugin/package.json                         |     9 +-
 MulticaPlugin/scripts/alignment-check.mjs          |    20 +-
 MulticaPlugin/scripts/build.mjs                    |    18 +-
 MulticaPlugin/scripts/visual-interactions.mjs      |    56 +-
 MulticaPlugin/src/client/api/run-data.ts           |     5 +-
 MulticaPlugin/src/client/api/team-data.ts          |     3 +-
 MulticaPlugin/src/client/app/AgentChatPanel.tsx    |   105 +-
 MulticaPlugin/src/client/index.tsx                 |    28 +-
 MulticaPlugin/src/client/styles.css                |   951 --
 MulticaPlugin/src/client/types.ts                  |    13 +-
 MulticaPlugin/src/client/ui/Button.tsx             |    23 +-
 MulticaPlugin/src/client/ui/ChatView.tsx           |   128 -
 MulticaPlugin/src/client/ui/EmptyState.tsx         |    12 +-
 MulticaPlugin/src/client/ui/Modal.tsx              |    90 +-
 MulticaPlugin/src/client/ui/Notice.tsx             |    28 +-
 MulticaPlugin/src/client/ui/SegmentedControl.tsx   |     7 +-
 MulticaPlugin/src/client/ui/Select.tsx             |    59 +-
 MulticaPlugin/src/host/agent/process-inspector.ts  |     5 +-
 MulticaPlugin/src/host/agent/supervisor.ts         |    16 +-
 MulticaPlugin/src/host/agent/workdir.ts            |    71 +-
 MulticaPlugin/src/host/index.ts                    |    27 +-
 MulticaPlugin/src/host/modules/run/actions.ts      |    55 +-
 MulticaPlugin/src/host/modules/run/recovery.ts     |    29 +-
 MulticaPlugin/src/host/modules/run/repository.ts   |     9 +
 MulticaPlugin/src/host/modules/run/scheduler.ts    |    29 +-
 MulticaPlugin/src/host/modules/run/service.ts      |   320 +-
 MulticaPlugin/src/host/routes/api.ts               |    12 +-
 MulticaPlugin/test/agent-chat-panel.test.ts        |   118 +-
 MulticaPlugin/test/agent-detail-chat.test.ts       |    28 +-
 MulticaPlugin/test/chat-ui.test.ts                 |   285 +-
 MulticaPlugin/test/form-layout-ui.test.ts          |     4 +-
 MulticaPlugin/test/issue-execution-ui.test.ts      |   232 +-
 MulticaPlugin/test/runtime-chat.test.ts            |    45 +-
 MulticaPlugin/test/team-ui.test.ts                 |    12 +-
 MulticaPlugin/test/visual-contract.test.ts         |     7 +-
 MulticaPlugin/tsconfig.json                        |     3 +
 MulticaPlugin/upstream/manifest.json               |    18 +-
 MyCreatorPlugin/README.md                          |     2 +-
 MyCreatorPlugin/lib/client.js                      |  1926 +--
 MyCreatorPlugin/lib/index.js                       |   231 +-
 MyCreatorPlugin/package-lock.json                  |     4 +-
 MyCreatorPlugin/package.json                       |     2 +-
 MyCreatorPlugin/src/client/api/host-client.ts      |     3 +-
 .../features/media/DirectoryPickerDialog.tsx       |    70 +-
 .../client/features/narrative/NovelCreateForm.tsx  |   203 +-
 .../features/narrative/NovelDeleteDialog.tsx       |    26 +-
 .../src/client/features/narrative/NovelLibrary.tsx |     7 +-
 .../features/narrative/NovelTemplateLaunch.tsx     |    42 +-
 .../features/narrative/novel-library-model.ts      |    18 +-
 .../client/features/narrative/novel-library.css    |    61 +-
 MyCreatorPlugin/src/client/i18n.ts                 |    22 +
 MyCreatorPlugin/src/client/ui/useDialogFocus.ts    |    66 +-
 MyCreatorPlugin/src/host/novel/library.ts          |   238 +-
 MyCreatorPlugin/src/host/routes/api.ts             |    10 +-
 MyCreatorPlugin/test/client-contract.test.mjs      |    48 +
 MyCreatorPlugin/test/host-contract.test.mjs        |   136 +-
 MyCreatorPlugin/test/novel-host-contract.test.mjs  |    33 +-
 MyCreatorPlugin/test/novel-library-client.test.mjs |   514 +-
 MyCreatorPlugin/test/novel-library.test.mjs        |   326 +-
 .../test/novel-script-pipeline.test.mjs            |    33 +-
 MyCreatorPlugin/tsconfig.json                      |     7 +-
 Star500Plugin/README.md                            |    35 +-
 Star500Plugin/lib/client.js                        |  1623 ++-
 Star500Plugin/package-lock.json                    |     4 +-
 Star500Plugin/package.json                         |     4 +-
 Star500Plugin/src/client/CuratedMarket.tsx         |    68 +-
 Star500Plugin/src/client/MarketViews.tsx           |   150 +-
 Star500Plugin/src/client/ModelLeaderboards.tsx     |    52 +-
 Star500Plugin/src/client/RepositoryMarket.tsx      |    80 +-
 Star500Plugin/src/client/index.tsx                 |    20 +-
 Star500Plugin/src/client/styles.ts                 |    77 +-
 Star500Plugin/test/ui.test.mjs                     |   613 +-
 Star500Plugin/tsconfig.json                        |    13 +-
 WechatArticlePlugin/README.md                      |    17 +-
 WechatArticlePlugin/lib/client.js                  |  3427 ++++-
 WechatArticlePlugin/lib/index.js                   |   734 +-
 WechatArticlePlugin/locale/en.json                 |     6 +-
 WechatArticlePlugin/locale/zh-CN.json              |    21 -
 WechatArticlePlugin/package-lock.json              |    51 +-
 WechatArticlePlugin/package.json                   |     9 +-
 WechatArticlePlugin/scripts/build.mjs              |     2 +-
 WechatArticlePlugin/src/client/WechatWorkbench.tsx |   894 +-
 WechatArticlePlugin/src/client/api.ts              |    39 +-
 WechatArticlePlugin/src/client/index.tsx           |    71 +-
 WechatArticlePlugin/src/client/renderer-client.ts  |    10 +-
 WechatArticlePlugin/src/client/styles.css          |   849 +-
 WechatArticlePlugin/src/host/index.ts              |    25 +-
 WechatArticlePlugin/src/host/renderer.ts           |     4 +-
 WechatArticlePlugin/src/host/routes.ts             |   204 +-
 WechatArticlePlugin/src/host/storage.ts            |   507 +-
 WechatArticlePlugin/src/host/tools.ts              |    12 +-
 WechatArticlePlugin/src/shared/contracts.ts        |   100 +-
 WechatArticlePlugin/src/shared/sanitizer.ts        |     4 +-
 WechatArticlePlugin/src/shared/themes.ts           |     2 +-
 WechatArticlePlugin/test/wechat-article.test.mjs   |    38 +-
 WechatArticlePlugin/tsconfig.json                  |    13 +-
 docs/AGENTS.md                                     |    42 +
 docs/dsh-market-submission.md                      |     6 +-
 133 files changed, 32114 insertions(+), 10508 deletions(-)
```

## 任务 6.5：OpenSpec 严格校验

- `openspec validate migrate-notes-graph-to-libs-graph --strict`：通过，原输出 `Change 'migrate-notes-graph-to-libs-graph' is valid`，退出码 0。
- `openspec validate --all --strict`：通过，汇总输出 `Totals: 59 passed, 0 failed (59 items)`，退出码 0（部分其他未归档 change 存在既有的 archive INFO 提示，与实施前一致，本变更无 INFO/WARNING 提示；未修改任何其他 change 的规划文件）。

## 任务 6.6：真实 DSH 环境验收

### 环境、隔离与执行方式（如实记录）

- **真实宿主版本**：DSH CLI **`0.4.0-rc.1`**（`/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh -V` 实测）；Web 服务以 `--profile notes-graph-e2e-test --no-open --host 127.0.0.1 --port <空闲端口>` 启动，浏览器使用带 token 的真实 URL 打开并由 `fetch('/api/knowledge-notes')` 走真实 Host 路由。
- **安装方式与 profile**：自定义 profile 名称 `notes-graph-e2e-test`，通过官方命令 `dsh plugin --profile notes-graph-e2e-test add ./KnowledgeNotesPlugin` 安装（`--dump-config` 已确认出现 `# == dsh-knowledge-notes-plugin` 层）。桌面 App 独占的 `desktop` profile **全程未使用**。
- **关于存储隔离的核查与处理（重要如实说明）**：
  - 第一次在默认 `$HOME/.dsh` 下建自定义 profile 时发现 **DSH 的 storage domain 跨 profile 共享**：面板直接加载了用户已登记的现有知识库 `/Volumes/my/mpserver`。我们立即停止该服务；核查发现脚本在「新建文件夹」UI 步骤中因当前库指向它而创建过一个空目录 `/Volumes/my/mpserver/empty-folder-e2e`，已确认其 `entries: []` 且 mtime 位于测试时间窗内后用 `rmdirSync` 精确移除；已核实该用户库中没有 `tmp-comp.md`/`missing-page.md` 残留，共享 `preferences` 未被写入，脚本所有直接文件操作（`fs.*`）均只指向 `/tmp/notes-graph-e2e-vault`。随后移除了该早期未使用的 `~/.dsh/profiles/notes-graph-e2e-test` 目录。
  - 最终验收完全在**物理隔离的 `DSH_HOME`**（`/tmp/dsh-e2e-home.fGzZBw`，位于 `/tmp` 下的临时目录）中进行，安装、`--dump-config`、web 服务均以环境变量 `DSH_HOME=/tmp/dsh-e2e-home.fGzZBw` 运行，启动后首次 `vault.list` 实测返回 `vaults: []`。因此最终验收只读取了 `/tmp/notes-graph-e2e-vault` 的 7 个自建夹具 Markdown 文件，对用户真实数据零接触。验收结束后测试服务已发送 SIGTERM 并确认进程退出（`serverStillAlive = false`），临时隔离 `DSH_HOME` 与临时测试库已删除，回滚备份目录 `/tmp/notes-graph-mig.aCeSd4` 仍保留备查。
- **执行方式说明**：以下四项大组由 Playwright 驱动系统 Chrome 在**真实运行的 DSH Web UI 和真实插件 `lib/client.js` / `lib/index.js`** 上以真实 DOM 点击、键盘输入、鼠标悬停/拖拽与 `fetch` 请求逐项自动化执行并断言数值结果（非人工手点，也不是模拟组件或临时浏览器页面）。主浏览器上下文使用 `prefers-reduced-motion: reduce` 让力导位置在指针点击时保持静止以避免追逐动画中节点（普通非减少动态下的布局动画与 280ms 缩放过渡已在任务 6.2 的 `no-preference` 上下文单独实测通过）。若你希望归档前再由本人手动走一遍，可在隔离 profile 或桌面测试配置中随时复核（见下方复跑方式）。原始逐项 JSON 结果保存在仓库外 `/tmp/notes-graph-mig.aCeSd4/dsh-e2e-results.json`，截图保存在本 change 的 `evidence/`。

### 真实 DSH 总体指标

- **16/16 个验收步骤全部通过，0 失败**（`totalSteps=16`, `passedSteps=16`, `failedSteps=0`）。
- 全程观测到 **`169` 个** `/api/knowledge-notes` 请求，**全部 `contractVersion: 2`**（非 2 请求 `0`）；`INVALID_INPUT` 错误响应 **`0`**。
- 浏览器 `console.error` 数量 **`0`**、`pageerror` 数量 **`0`**；DSH Host 服务日志（见 `evidence/dsh-server.log`）仅含正常启动地址行，无异常栈或 Host 报错。
- 测试服务进程在脚本结束后已停止（`serverStillAlive = false`）。

### 按 design 四大组逐项实测结果

| 序号 | 实测项（全部在真实 DSH 界面执行） | 结果 | 关键实测数值/证据 |
| --- | --- | --- | --- |
| 1 | 打开真实 DSH「笔记」面板并加载插件 Client/Host | 通过 | `{"panelVisible":true,"scope":"knowledge-notes"}` |
| 2 | 知识库就绪并同步干净夹具索引（8 节点 6 有向边） | 通过 | `{"vaultId":"vault-d3398e6f","rootPath":"/private/tmp/notes-graph-e2e-vault","nodes":8,"edges":6}` |
| 3 | 全库：ForceGraphView 初始渲染、规范 RPC 与歧义/去重边界 | 通过 | `{"status":"7 个节点 · 5 条连接","aria":"知识图谱（7 个节点，方向键平移，加减号缩放，0 适应窗口）","rpcNodes":8,"rpcEdges":6,"revision":21}` |
| 4 | 全库：过滤无匹配单一空态与三类开关计数 | 通过 | `{"s1":"8 个节点 · 6 条连接","s2":"5 个节点 · 6 条连接","s3":"4 个节点 · 5 条连接","s4":"7 个节点 · 5 条连接"}` |
| 5 | 全库：点击未创建占位（取消不建、确认新建并打开） | 通过 | `{"point":{"x":1210,"y":506.5,"minY":458,"cx":621},"cancelCreated":false,"confirmCreatedAndOpened":true,"cleanedStatus":"7 个节点 · 5 条连接"}` |
| 6 | 全库：拖动节点固定并点击「取消固定」释放 | 通过 | `{"draggedNode":"dir/dup.md (group color #5b7fe0)","pinnedShown":true,"unpinnedReleased":true}` |
| 7 | 全库：点击普通节点打开、点击标签节点进入标签搜索 | 通过 | `{"clickedNoteCrumb":"dup","tagStatus":"10 个节点 · 9 条连接","tagSearchFilter":"#work"}` |
| 8 | 局部：1↔2 层、平移后切换中心与出链/反链/大纲 | 通过 | `{"aria1":"当前笔记的局部图谱（4 个节点，方向键平移，加减号缩放，0 适应窗口）","aria2":"当前笔记的局部图谱（5 个节点，方向键平移，加减号缩放，0 适应窗口）","afterAria":"当前笔记的局部图谱（5 个节点，方向键平移，加减号缩放，0 适应窗口）","outgoing":"出链 2","backlinks":"反向链接 1"}` |
| 9 | 读取收口：侧栏标签树计数与层级 | 通过 | `{"workText":"work3"}` |
| 10 | 读取收口：快速打开候选不含未创建占位 | 通过 | `{"itemsA":[{"text":"新建「missing-page」","hint":""}],"hintsB":["delta.md","dir/dup.md","other/dup.md","alpha.md","beta.md","gamma.md","isolated.md"]}` |
| 11 | 读取收口：`[[` 补全与预览破链匹配不含占位、未保存切换不丢草稿 | 通过 | `{"completionForMissingCount":0,"completionForDoubleBracketCount":8,"draftPersisted":true,"brokenLinkCount":1}` |
| 12 | 读取收口：只新建空文件夹且图不变时不重查 note.search | 通过 | `{"noteSearchBefore":3,"noteSearchAfter":3,"folderCreated":true}` |
| 13 | 外部修改磁盘链接后点击「与磁盘同步」使图谱更新并可还原 | 通过 | `{"externalLinkAppeared":true,"restoredClean":true}` |
| 14 | 主题与稳定性：深浅主题不重建 canvas，后台轮询不重置手动视角 | 通过 | `{"darkSameCanvas":true,"lightSameCanvas":true,"pollUnchanged7s":true}` |
| 15 | 主题与稳定性：prefers-reduced-motion 上下文立即可用 | 通过 | `{"nonBlankPixels":4454}` |
| 16 | 共存与清理：反复在笔记面板与对话主区切换无残留画布 | 通过 | `{"cycles":[{"duringChat":{"fgCanvases":0,"containers":0},"activeCanvases":1},{"duringChat":{"fgCanvases":0,"containers":0},"activeCanvases":1},{"duringChat":{"fgCanvases":0,"containers":0},"activeCanvases":1}]}` |

### 分组核对摘要

1. **全库图谱**：方向箭头与分组色图例正常；默认显示 `7 个节点 · 5 条连接`（占位默认隐藏）；开启「未创建」为 `8 个节点 · 6 条连接`；再关孤立为 `5 个节点 · 6 条连接`；再关未创建为 `4 个节点 · 5 条连接`；恢复默认回到 `7 个节点 · 5 条连接`。过滤无匹配只出现 1 条「没有匹配的节点」且 `.kb-graph-empty` 为 0。点击占位先弹应用内确认，点「取消」磁盘不建文件，再点并确认后真实写入 `missing-page.md` 并打开。拖动节点出现虚线固定环与「取消固定」按钮，点击后释放。点击普通节点打开对应笔记，点击 `#work` 标签节点切到搜索并列出 3 条结果。
2. **右栏局部图谱**：`alpha.md` 深度 1 为 `4 个节点`、深度 2 为 `5 个节点`；局部手动平移后切换到 `gamma.md` 正常显示新中心局部图，`出链 2`、`反向链接 1` 与大纲区均正常。
3. **读取收口**：标签树 `#work` 计数为 `3`、`reading` 正常显示；快速打开与 `[[` 补全均只含非占位真实笔记（`missing-page` 补全候选 0 个，`[[` 列出 8 篇真实笔记）；未保存输入切换到其他笔记后标记已写入磁盘；预览中 `[[missing-page]]` 保持 `is-broken` 失效样式。搜索页保持挂载时通过命令面板新建空文件夹，前后 `note.search` 请求数严格不变（`3 → 3`）。外部给 `delta.md` 追加 `[[external-new]]` 后点「刷新索引」图谱立即出现该目标与边，还原文件并刷新后立即消失。
4. **主题、稳定性与共存**：切换深/浅主题后同一个 canvas DOM 元素（`__dshKeep` 标记仍在）且未重排；手动平移后跨 7 秒（多个 1500ms 轮询周期）画布图像完全不变；独立减少动态上下文打开即得非空稳定画布（`4454` 个非透明像素）；在「笔记」面板与对话主区之间反复切换 3 轮，离开时每轮 `.force-graph-container` 与 `.dshx-force-graph canvas` 残留均为 0，返回后画布恰为 1 个。

### 截图证据清单（均在 `evidence/`，来自本轮 16/16 全绿运行）

| 文件 | 内容 |
| --- | --- |
| `evidence/01-notes-panel.png` | DSH 侧栏「笔记」面板与空知识库入口（隔离环境） |
| `evidence/02-full-graph-initial.png` | 全库 ForceGraphView 初始画布（7 节点 5 连接、方向箭头、分组色与图例） |
| `evidence/03-filter-single-empty.png` | 过滤无匹配时单一「没有匹配的节点」空态（无重复覆盖层） |
| `evidence/04-missing-confirm-dialog.png` | 点击空心未创建占位弹出应用内确认「新建这篇笔记？」 |
| `evidence/05-missing-created-opened.png` | 确认新建后真实落盘并打开该笔记 |
| `evidence/06-graph-node-pinned.png` | 拖动节点后虚线固定环与右下「取消固定」按钮 |
| `evidence/07-click-note-opened.png` | 点击橙色 Dup 2 节点直接打开对应笔记 |
| `evidence/08-click-tag-opens-search.png` | 点击绿色 #work 标签节点高亮邻域并打开标签搜索（3 条结果） |
| `evidence/09-local-depth2.png` | 右栏局部图谱 2 层（5 节点，方向箭头，紧凑无缩放栏） |
| `evidence/10-local-after-pan-switch-center.png` | 局部平移后切换中心到 gamma（出链 2、反向链接 1、大纲正常） |
| `evidence/11-tag-tree-counts.png` | 侧栏标签树层级与计数（work=3、含 reading） |
| `evidence/12-quick-open-candidates.png` | 快速打开候选只含真实笔记，不含 missing 占位 |
| `evidence/13-completion-excludes-missing.png` | 编辑器 [[ 补全候选不含未创建占位 |
| `evidence/14-preview-broken-link.png` | 阅读预览中未创建链接保持 is-broken 失效样式 |
| `evidence/15-empty-folder-no-search-refire.png` | 搜索页保持挂载时新建空文件夹，note.search 请求数不变（3→3） |
| `evidence/16-graph-dark-theme.png` | 深色模式下全库画布（同一 canvas 元素未重建、布局未重排） |
| `evidence/17-reduced-motion-context.png` | 独立 prefers-reduced-motion 上下文打开即得稳定画布 |
| `evidence/18-cycles-final-graph.png` | 反复在笔记面板与对话主区切换 3 轮后最终全库画布无残留 |

### 若需本人手动复核（可选）

```sh
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
TMP_HOME="$(mktemp -d /tmp/dsh-manual-check.XXXXXX)"
DSH_HOME="$TMP_HOME" "$DSH" --profile notes-check --from-default-profile web --dump-config >/dev/null
DSH_HOME="$TMP_HOME" "$DSH" plugin --profile notes-check add ./KnowledgeNotesPlugin
DSH_HOME="$TMP_HOME" "$DSH" --profile notes-check --host 127.0.0.1 --port 0
```

打开终端打印的带 token URL，在「笔记」面板里添加任意测试 Markdown 目录即可手动复核；测完按 Ctrl+C 停止服务即可，不影响本机默认 `~/.dsh`。

## 依赖安全审计附注（只读核对）

- 安装 `force-graph@1.52.1` 时 npm 汇总提示 5 个漏洞（1 low / 1 moderate / 3 high）。经只读执行 `npm audit --omit=dev --json` 核实：生产依赖共 3 个 high，全部位于**实施前既有**的 `foam-core@0.55.0 → remark-parse → trim`（`trim` 正则拒绝服务）链；本次新增的 `force-graph` 及其 13 个新增传递依赖**未出现在生产漏洞列表中**，另有 1 low / 1 moderate 来自既有 devDependencies。未运行 `npm audit fix --force` 或擅自升级无关依赖。
