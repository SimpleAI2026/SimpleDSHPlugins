# Proposal

## Why

`integrate-mycreator-plugin` 把四模式工作台跑通，`polish-mycreator-ui-theme-channels` 收敛了主题令牌、选择器与渠道预置，但代码层面仍有三类问题会在真实使用中暴露：

1. **样式靠内联值堆出来，边框/层高/间距没有统一契约。** 边框宽度与颜色混用（`1px solid var(--mc-border)`、`1px dashed var(--mc-muted)`、`2px solid var(--mc-muted)`、`inset 0 0 0 1px`），同一语义（分隔、卡片、控件、焦点）在不同组件取不同值；`--mc-control-border` / `--mc-control-focus` 只在浅色块定义、且只经 `:is(...)` 覆盖浅色，深色下「控件边框」没有独立语义，任何直接引用该变量的深色规则都会拿到空值；`z-index` 散落在 30 / 60 / 80 / 95 四档且语义未声明，弹层（95）高于 toast（80）、抽屉（30）低于弹窗遮罩（60）；`.mc-header` 无换行策略，`compact`/`narrow` 下模式胶囊与操作按钮被 `.mc-root{overflow:hidden}` 裁掉；`.mc-banner` 既是通栏提示（带 `border-bottom`）又被当圆角错误框用，组件里再补 `style={{ borderRadius: 10 }}`；`ConsoleShell` / `MediaStudio` / `NovelWorkbench` / `GameWorkbench` / `ToolViews` 共 30 余处内联 `style`（含字号、间距、颜色、定位），主题切换与紧凑布局只能靠逐处补丁。
2. **异步链路有真实缺陷，最严重的一处会把「确定性失败」变成「不可重试」。** `src/host/routes/api.ts:110-116` 在 `generate` 的 catch 里硬编码 `submissionUnknown: true`，客户端 `MediaStudio.tsx:249-253` 据此把参数错误、渠道不可用、审核拒绝统统标成 `submission_unknown + recoveryRequired`，作品既不能重试也不能继续提交；`submissions.settle` 查询异常时静默 `break`（`tasks.ts:96-107`），任务永远停在 queued；`queryVideoTask` 因为创建时从未写入 `localTasks`（`minimax.ts:497-587` 无 `localTasks.set`），每次轮询都先打 V2 再回落 V1，旧 Hailuo 任务每 3 秒多一次 404；`queryVideoV2Task` 不校验 `base_resp`（`minimax.ts:421-437`），上游业务错误被当成仍在生成；客户端轮询固定 3 秒、逐 id 串行刷新、页面隐藏时照跑（`MediaStudio.tsx:161-198`），一次轮询可能超过周期而被整轮丢弃；作品持久化是 300ms 防抖，卸载时直接 `clearTimeout` 不 flush（`MediaStudio.tsx:140-144`），切走面板就丢最后一批作品；合并逻辑以 `task?.artifacts || []` 整表覆盖，且状态可能写进不在 `PENDING_STATES` 的 `accepted`（`works.ts:30-43`），前者会清空已有产物、后者会让进行中的作品停止轮询；删除对话来源作品只记进 `hiddenChat`，但批量 `submissions` 轮询分支直接 `mergeSubmissionWorks`（`MediaStudio.tsx:172-183`）不查该集合，删掉的作品会被重新插回；`primaryMedia` 在无可用产物时回退 `list[0]`（`works.ts:15-21`），把过期 URL 当封面；`retryOne`（`MediaStudio.tsx:326-335`）以新 id 直接重新提交，等于无提示二次付费。
3. **项目模式与对话交接不完整。** `NovelWorkbench.loadScan` 依赖 `selectedPath` 且被 `useEffect([workspace, loadScan])` 监听（`NovelWorkbench.tsx:43-83`），每次打开章节都会重新扫描并 `openFile`，把正在编辑的未保存正文覆盖掉；目录顺序来自 `walkFiles` 的纯名称字典序（`projects.ts:107`），`第10章` 会排在 `第2章` 之前，而「全书字数」只统计 `.md/.txt` 且 ≤512KB 的文件（`projects.ts:127-131`、`250`），与目录树按需显示 KB 的口径不同却没有说明；`GameWorkbench.handleScaffold` 之后调用 `loadScan()` 用的是旧闭包里的 `selectedProject`（`GameWorkbench.tsx:83-105`），新建的项目被 `games[0]` 覆盖；两个工作台的请求都没有取消与代次保护，快速切换工作区时旧响应会写回新状态；`AgentDrawer`（`AgentDrawer.tsx:79-161`）只有文本框和一行提示，没有对话内容、没有流式/等待态、没有与 DSH 一致的排版，且大量中文写死在组件里绕过 `ctx.locale`；「返回对话」只调用 `selectPanel(null)`（`client/index.tsx:94`），既不选中与工作区绑定的会话，也不保证再次进入时恢复上次模式与工作区。

## What Changes

- **视觉体系收敛（新能力 `mycreator-visual-system`）**
  - 定义并要求实现遵循四个内部尺度：语义边框（分隔 / 卡片 / 控件 / 焦点 / 危险）、抬升（surface / raised / popover / modal / toast 五档 `z-index`）、间距（4 的倍数）、圆角（sm/md/lg/xl + pill）。主题相关属性继续只取 `--mc-*` / `--dsw-alias-*`，禁止新增硬编码色值。
  - 深色块补齐 `--mc-control-border` / `--mc-control-focus`，使「控件边框」不再靠空值回退；`--mc-*` 变量名按语义分组，`border-width` 统一 1px（头像/缩略图装饰除外）。
  - `.mc-header` 改为可换行 + 可横向滚动的分区布局；`compact` 下模式切换收进分段控件、状态胶囊只保留圆点；`.mc-scroll` 内边距、`.mc-wrap` 最大宽度、`.mc-split` 最小高度按 `data-layout` 分级。
  - `.mc-banner` 拆成 `mc-banner`（通栏）与 `mc-notice`（卡内圆角提示，含 error/warning/info），组件里不再传 `borderRadius`。
  - `.mc-waterfall` 改为按时间顺序的列式网格（保留 1–4 列响应式），修正 CSS multi-column「新作品沉到左下」的阅读顺序问题；`.mc-tile-media` 统一 `aspect-ratio` + `object-fit: contain` 的策略并保留灯箱原图。
  - 移除 `ConsoleShell` / `MediaStudio` / `NovelWorkbench` / `GameWorkbench` / `AgentDrawer` / `ToolViews` 中可归类的内联样式，改为 `.mc-*` 类；保留的属性仅限真正动态值（宽高、进度、用户内容的 `title`）。
  - 抽屉与灯箱补 `Escape` 关闭、点击遮罩关闭、`aria-modal`/焦点陷阱与关闭回焦；toast 层级高于弹层。
  - 组件内所有可见文案（小说/游戏工作台、抽屉、灯箱、工具卡片）走 `bridge.t`，中英词典同步补齐。
- **异步与生成可靠性（新能力 `mycreator-async-task-reliability`）**
  - Host `generate` 只在 `error.submissionUnknown === true` 时回传 `submissionUnknown`；其余失败归类为 `failed` 且可重试。
  - 上传任务登记：视频创建成功后写入 `localTasks`（含模型与渠道），轮询据此直接选 V2/V1；`queryVideoV2Task` 校验 `base_resp`，业务错误映射为 `failed`；`settle` 遇到查询异常不再静默吞掉，改为返回带 `queryError` 的任务并在合约里声明。
  - 客户端轮询改为：批量刷新、按 pending 数量指数退避（3s→30s 上限）、`document.hidden` 时暂停、每次请求带 `AbortController`、卸载即中止；`chat_works` 以 `id + updatedAt` 去重而非整串 JSON 比较。
  - 作品持久化改为「防抖 + 卸载/`visibilitychange` flush」并在 flush 失败时可见提示；`mergeSubmissionWorks` 保留 `source` 与 `snapshotAvailable`；`primaryMedia` 只取 `state === 'available'` 的产物。
  - 提交编排：`count > 1` 逐条 `prepare → generate`，任一 `prepare` 失败即回滚本次已写入的占位作品并给出可读原因；重试走「同一 input 新 submissionId」并在 UI 明确标注二次付费；`busy`/`submitting` 统一为单一状态源，按钮在提交期间不可重复触发。
  - 视频参数在提交前做能力校验（首尾帧与参考图互斥、参考图上限、时长/分辨率枚举归一），错误在输入区就地提示而不是提交后才失败。
- **小说与游戏生成优化（新能力 `mycreator-project-workbench`）**
  - 小说：`loadScan` 与 `openFile` 解耦，打开章节不再触发重扫；未保存内容切换章节/工作区前显式确认；工作区 + 路径维度的本地草稿自动保存与恢复；请求代次守卫（旧响应丢弃）；保存时比对 `mtime`/内容指纹，外部修改给出冲突提示；章节导航跨分组、字数与全书统计来自同一次扫描。
  - 游戏：脚手架结果以 Host 返回的 `project` 为准（不再被旧闭包覆盖）；构建结果与版本列表一次性刷新；`iframe` 消息校验 `event.source`，运行错误聚合去重并可一键交给 DeepSeek；视口预设持久化；构建/导出共用同一 busy 状态，ZIP 导出失败给出文件级原因。
  - 两个工作台在工作区切换时中止在途请求并清空预览、遥测、编辑器状态；空目录、无权限、路径不存在分别给出可操作提示。
- **返回 DeepSeek 对话与默认工作区（新能力 `mycreator-chat-handoff`）**
  - 「返回对话」MUST 依次完成：持久化 `mode` + `workspace` + 目标会话 → `selectPanel(null)` 回到原生 `main[key=conversation]` → 尝试把主区会话切到与当前工作区绑定的会话（`useSessions` 快照 + `ctx.sessions` 导航接口），失败时降级为可读提示而不静默。
  - 侧栏 `sidebar.panellist` 的 MyCreator 入口在返回对话后保持注册可见并携带上次模式/工作区（「默认开启」），再次进入时恢复上次状态；`mycreator_open` 不带参数时同样复用该快照。
  - 协作抽屉改为「只读对话镜像 + 发送框」：基于会话事件窗口（`SessionEventLikeEntry`，见 `docs/dsh-plugin-dev/official/reference/docs/subsystems/conversation.zh.md`）渲染用户/助手/工具节点，复用 `MarkdownReader` 与 `.mc-tool-row`，呈现等待中、流式追加、失败态、滚动锚定与「跟随最新」开关；排序、间距、字号、代码块与工具行样式对齐 DSH Chat 观感。
  - 诚实边界：抽屉不是原生 `conversation` 槽位，MUST NOT 声称等价于原生 `ChatView`；会话绑定或事件窗口不可用时，抽屉显示「在 DeepSeek 对话中查看/继续」入口并附带原因，而不是伪造对话记录。
  - `mycreator_close` 工具返回体新增 `sessionId` / `workspace` 交接信息，使 Host 侧与 Client 侧对「返回对话后处于哪个工作区」有同一份事实。

## Capabilities

### New Capabilities

- `mycreator-visual-system`：语义边框/抬升/间距/圆角四尺度、深色控件边框补齐、头部与分栏响应式、通栏与卡内提示分离、瀑布流阅读顺序与媒体占位、内联样式收敛、抽屉与灯箱关闭契约、层级与 toast 顺序、可见文案本地化。
- `mycreator-async-task-reliability`：`generate` 失败归类与可重试性、视频任务版本登记与 `base_resp` 校验、`settle` 查询异常可见、客户端轮询退避与暂停/中止、作品持久化 flush、合并与封面选取、多张提交的事务式编排、重试二次付费提示、提交前能力校验。
- `mycreator-project-workbench`：小说扫描/打开/保存解耦与草稿恢复、冲突检测与代次守卫、章节导航与统计一致；游戏脚手架结果判定、构建与导出状态、iframe 消息校验与运行错误聚合、视口预设持久化；工作区切换的中止与清理。
- `mycreator-chat-handoff`：返回对话的状态持久化与会话绑定、侧栏入口默认开启与状态恢复、抽屉只读对话镜像与 DSH 一致排版、不可用时的降级入口、`mycreator_close` 交接信息。

### Modified Capabilities

- （无；`openspec/specs/` 基线仍为空，本 change 以新增能力承载增量，不改动 `integrate-mycreator-plugin` 与 `polish-mycreator-ui-theme-channels` 已声明的 Requirement 文本。归档时若两者已合入，需人工复核 `mycreator-workbench-ui` 的交互条款与新能力的表述是否冲突。）

## Impact

- **代码面**：`src/client/styles/console.ts`、`src/client/app/ConsoleShell.tsx`、`src/client/app/useConsoleTheme.ts`、`src/client/features/media/MediaStudio.tsx`、`src/client/features/narrative/NovelWorkbench.tsx`、`src/client/features/game/GameWorkbench.tsx`、`src/client/features/agent/AgentDrawer.tsx`、`src/client/features/chat/ToolViews.tsx`、`src/client/domain/works.ts`、`src/client/domain/drafts.ts`、`src/client/storage/works-storage.ts`、`src/client/i18n.ts`、`src/client/index.tsx`、`src/host/routes/api.ts`、`src/host/media/tasks.ts`、`src/host/media/submissions.ts`、`src/host/channels/minimax.ts`、`src/host/ui/bridge.ts`、`src/host/tools/register.ts`、`README.md`。
- **构建与产物**：`lib/index.js`、`lib/client.js` 由 `npm run build` 重新生成；`npm run verify`（`tsc` + `check:build` + `check:bundle` + 契约单测）作为门禁。
- **契约测试**：`test/client-contract.test.mjs` 与 `test/host-contract.test.mjs` 增补失败归类、轮询退避、草稿恢复、脚手架选中、返回对话交接、抽屉降级等用例；现有「4 模式 / 无原生 `<select>` / 返回对话调用 `selectPanel(null)`」断言保持不变。
- **兼容性**：`localStorage` 既有键（作品、隐藏对话、模式、工作区、外观）格式不变，新增键一律带 `v1` 后缀；Host 路由新增字段为可选字段，旧客户端不受影响。
- **依赖**：不新增运行时依赖；`react` / `react-dom` 仍走平台 externals。
- **上游留档**：不改 `thirdparty/`；仅引用其作为交互与视觉对照。
