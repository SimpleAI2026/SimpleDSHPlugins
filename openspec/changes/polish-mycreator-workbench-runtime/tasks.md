# Tasks

> 全部任务「待用户批准后实施」；未批准前不改动 `MyCreatorPlugin/src`、`lib`、`README.md` 与任何运行时产物。

## 1. 基线与缺陷复现

- [x] 1.1 记录基线：`npm --prefix MyCreatorPlugin run verify` 与 `openspec validate --all --strict` 现状，输出写入 `validate-*.txt` 与 `baseline-verify.txt`（verify 退出码 0，27 项契约测试全通过；`--all --strict` 6 项通过）
- [x] 1.2 复现 V4（窄宽度顶栏裁切）、V5（卡内提示半截边框）、V6（最新作品沉底）、A1（参数错误被标「待核实」）、P1（打开章节覆盖未保存内容）、P6（新建项目被覆盖）六个原始缺陷，各自补一条失败用例
- [ ] 1.3 采集深浅两色 × `wide`/`compact` 的现状截图，作为阶段 A 的验收对照

## 2. 视觉体系（`mycreator-visual-system`）

- [x] 2.1 `styles/console.ts`：新增 `--mc-divider`、`--mc-space-*`、`--mc-radius-*`、`--mc-z-*`；深色块补齐 `--mc-control-border` / `--mc-control-focus`（V1）
- [x] 2.2 全量替换 `z-index` 为 `var(--mc-z-*)`，按 20/40/60/61/90/100 落位；`toast` 置顶（V3）
- [x] 2.3 `.mc-banner` 收窄为通栏语义，新增 `.mc-notice`（error/warning/info）；替换 `MediaStudio` / `NovelWorkbench` / `GameWorkbench` / `AgentDrawer` 中带 `borderRadius` 的内联提示（V5）
- [x] 2.4 `.mc-header` 换行 + 模式区横向滚动 + `compact` 收缩规则；`.mc-scroll` / `.mc-split` / `.mc-waterfall` 按 `data-layout` 分档（V4）
- [x] 2.5 `.mc-waterfall` 改 `.mc-grid`（`--mc-cols` 4/3/2/1），缩略图 `aspect-ratio` + `object-fit: contain`，灯箱保持原比例（V6/V7）
- [x] 2.6 抽取 `.mc-row` / `.mc-stack` / `.mc-meta` / `.mc-hint` / `.mc-bar` / `.mc-workspace-bar` / `.mc-lightbox-meta` 等语义类，移除 30+ 处静态内联样式（V8）
- [x] 2.7 `AgentDrawer` 补 `Escape`、遮罩点击关闭、`role="dialog"` + `aria-modal`、焦点陷阱与关闭回焦（V9）
- [x] 2.8 组件可见文案改走 `bridge.t`；`i18n.ts` 的 `zh` / `en` 词典补齐小说、游戏、抽屉、灯箱、工具卡片键（V10）
- [x] 2.9 补测试 T1–T6

## 3. 异步与生成可靠性（`mycreator-async-task-reliability`）

- [x] 3.1 `host/routes/api.ts` 的 `generate` catch 只透传 `error.submissionUnknown === true`（A1）
- [x] 3.2 `minimax.ts`：视频创建后写入 `localTasks`；`queryVideoTask` 按登记模型直选 V1/V2 并缓存判定；V2 查询校验 `base_resp`（A3/A4）
- [x] 3.3 `host/media/tasks.ts`：`settle` 查询异常改为返回带 `queryError` 的任务，不再静默 `break`（A2）
- [x] 3.4 `MediaStudio` 轮询重写为单实例调度器：批量刷新、3s→30s 退避、`document.hidden` 暂停、`AbortController`、卸载清理（A5）
- [x] 3.5 `chat_works` 去重签名改为 `id + updatedAt + state`（A11）
- [x] 3.6 作品持久化：防抖 + 卸载/`visibilitychange` flush + 失败可见提示（A6）
- [x] 3.7 `domain/works.ts`：合并保留 `source` / `snapshotAvailable`；`primaryMedia` 只取 `available` 产物（A7/A8）
- [x] 3.8 `submitSnapshot` 事务化：`prepare` 失败回滚已创建占位；重试改为「新 id + 二次确认」；`continueSubmission` 仅对 `prepared` 生效（A9/A10）
- [x] 3.9 `ConsoleShell.loadCatalog` 拆分 state/目录加载并加代次守卫，切工作区不再全量重载（A12）
- [x] 3.10 提交前能力校验：首尾帧与参考图互斥、参考图上限、时长/分辨率枚举归一（`domain/drafts.ts` + `model-capabilities.ts`）
- [x] 3.11 补测试 T7–T16

## 4. 小说与游戏生成（`mycreator-project-workbench`）

- [x] 4.1 `NovelWorkbench`：`loadScan` 与 `openFile` 解耦，打开章节不触发重扫（P1）
- [x] 4.2 未保存保护：切章节/切工作区/切模式前询问保存/丢弃/取消；草稿键 `mycreator.novel.draft.v1:<workspace>:<rel>` 自动保存与恢复（P2）
- [x] 4.3 请求代次 + `AbortController`：仅最新响应写状态，切工作区中止在途请求（P3）
- [x] 4.4 保存冲突检测（mtime/内容基线）与「覆盖/放弃/另存」三选（P4）
- [x] 4.5 章节导航限正文序列、按自然序排序（`第2章` 在 `第10章` 前）、首末章禁用；目录字数与全书统计同源并提示口径（P5）
- [x] 4.6 `GameWorkbench.handleScaffold` 以 Host 返回的 `project` 为准，`loadScan` 支持 `keepSelection`（P6）
- [x] 4.7 `iframe` 消息校验 `event.source`；运行错误去重（最多 5 条）并可交给 DeepSeek（P7）
- [x] 4.8 构建/导出共用忙碌状态，完成后显示构建标识与体积；导出错误区分无权限/不存在并带路径（P8/P9）
- [x] 4.9 视口预设持久化到 `mycreator.game.viewport.v1`
- [x] 4.10 工作区切换清理目录树、选中文件、预览、遥测、错误；空目录/无权限/路径不存在分别提示
- [x] 4.11 补测试 T17–T22

## 5. 返回 DeepSeek 对话（`mycreator-chat-handoff`）

> 抽屉相关任务与验收（5.6–5.8，以及 6.4 中的「协作抽屉/抽屉降级」部分）已由 `replace-mycreator-drawer-with-session-dispatch` 取代；本 change 只保留返回对话、侧栏入口恢复与交接信息。

- [x] 5.1 新增 `mycreator.handoff.v1` 持久化（mode/workspace/sessionId）与读取；工作台挂载优先用它恢复
- [x] 5.2 `returnToChat` 按 D13 执行：持久化 → `selectPanel(null)` → 按工作区 `cwd` 匹配会话 → 能力探测式选中；失败返回可读原因
- [x] 5.3 核对 `@deepseek-ai/dsh-client-ui-session` 实际导出与 `ctx.sessions` 可用方法，确认「选中会话」路径；不可用时改为明确提示，禁止自造 API
- [x] 5.4 侧栏入口默认开启并携带上次模式/工作区；`mycreator_open` 无参时复用 handoff 快照
- [x] 5.5 `mycreator_close` 返回体追加 `mode` / `workspace` / `sessionId`，无客户端时 `clientReady: false`（C4）
- [x] 5.6 `AgentDrawer` 重写为「只读对话镜像 + 发送框」：事件窗口读取、用户/助手/工具节点渲染、`MarkdownReader`、轮次分隔、等待与流式态、滚动锚定 + 「回到最新」、仅显示最近 200 条（C2/C3）
- [x] 5.7 抽屉发送：`Enter` / `Shift+Enter`、发送中禁用、失败保留草稿并提供重试，不伪造成功（C2）
- [x] 5.8 降级路径：无绑定/窗口为空时显示原因与「在 DeepSeek 对话中查看」入口，标注非原生 Chat 等价
- [x] 5.9 补测试 T23–T26

## 6. 全量校验与验收

- [x] 6.1 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/index.js`、`lib/client.js`；`check:bundle` 纯度门禁通过
- [x] 6.2 `npm --prefix MyCreatorPlugin run verify` 全绿（`tsc` + `check:build` + `check:bundle` + 契约单测）
- [x] 6.3 `openspec validate polish-mycreator-workbench-runtime --strict` 与 `openspec validate --all --strict` 通过，输出写入 `validate-strict.txt` / `validate-all-strict.txt`
- [ ] 6.4 阶段 A–D 人工验收逐项确认（深浅两色 × 四档宽度、真实图片/视频生成、小说与游戏端到端、返回对话与抽屉降级），记录遗留问题
- [x] 6.5 同步 `MyCreatorPlugin/README.md`：返回对话与工作区交接、抽屉边界与降级、重试与二次计费语义、四条新能力的行为说明
- [ ] 6.6 用户确认后归档：`openspec archive polish-mycreator-workbench-runtime`，并复核与 `integrate-mycreator-plugin`、`polish-mycreator-ui-theme-channels` 的归档顺序与条款冲突
