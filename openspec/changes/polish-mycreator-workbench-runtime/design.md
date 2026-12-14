# Design

## Context

- 现有产物：`MyCreatorPlugin`（包名 `dsh-mycreator-plugin`），Host `src/host/*` + Client `src/client/*`，产物 `lib/index.js`、`lib/client.js`，门禁 `npm run verify`（`tsc` + `check:build` + `check:bundle` + `node --test test/*.test.mjs`）。
- 已完成的前置 change：`integrate-mycreator-plugin`（四模式、槽位、工具面、渠道）、`polish-mycreator-ui-theme-channels`（主题令牌链、`JimengSelect`、渠道预置、H3 接口）。本 change 不重开这些边界，只在其上收敛视觉、异步、项目模式与对话交接。
- 文档事实（`docs/dsh-plugin-dev/official/reference/docs/subsystems/`）：
  - `web-client.zh.md`：`client/ui-session` 提供 `useSessions`、`useSessionRetainInfo`、`useSessionAccess`、`useSession`、`sessionId`、`useProjection`；`SessionProvider` 可绑定显式 `SessionReference`；`ctx.sessions`（`ClientSessions`）拥有 `SessionBinding`、list baseline 与 prompt/control 命令；`ctx.workspaces` 拥有工作区行与导航。
  - `slots.zh.md`：`session` / `session-maybe` 作用域才有 `useSession`；`main` 属于 `root` 作用域，因此主区组件只能拿到 `useSessions`/`useWorkspaces`，不能直接在抽屉里 `useSession`。原生 Chat 内容由 `main[key=conversation]` 的 `conversation.content` → `conversation.session` → `conversation.view[id=chat]` 承载。
  - `conversation.zh.md`：每个 Session 有 `SessionEventLikeEntry` 序列，条目公开 `type` / `seq` / `time` / `data`；最终 Chat 快照由 target builder 生成，第三方插件不能挂载整个 `ChatView`。
- 因此「抽屉对话与 DSH 一致」只能通过「只读镜像 + DSH 排版规则」实现；不得声称等价于原生 `ChatView`，也不得虚构未记载的 `ctx.layout` / `ctx.conversation` 方法。

## Goals / Non-Goals

**Goals**

1. 视觉有可核对的四尺度（边框、抬升、间距、圆角），组件不再靠内联样式补洞，深浅两色与四档宽度下都不裁切、不失读。
2. 失败可归类：确定性失败可重试，未知受理才标「待核实」；任务不会停在「永远生成中」。
3. 轮询、持久化、提交、重试四段异步都有明确边界与清理，切面板不丢作品、不泄漏定时器。
4. 小说与游戏的扫描/打开/保存/构建不再互相触发，未保存内容有保护，新建项目不被旧闭包覆盖。
5. 返回对话带状态交接，侧栏入口默认开启并恢复上次模式与工作区；抽屉提供 DSH 观感的只读对话镜像与清晰降级。

**Non-Goals**

- 不改布局契约（`main` / `sidebar.panellist` / `ctx.layout.selectPanel` 调用位置）、Host 工具参数面与四模式功能边界。
- 不注册自定义 `ctx.theme` 主题、不引入 UI 组件库 / CSS-in-JS 运行时 / 新依赖、不重写 `lib/` 产物（仍走 `npm run build`）。
- 不实现「在抽屉内挂载原生 `ChatView`」，不做虚拟滚动库，不实现多标签会话并排。
- 不改 `docs/how-to-build-a-dsh-plugin.md`、不改 `thirdparty/` 既有样例与留档业务文件。
- 不新增富文本编辑器、不做协作（多人）与云端同步。

## 现状缺陷清单（修复依据）

| # | 位置 | 现象 | 影响 |
| --- | --- | --- | --- |
| V1 | `styles/console.ts:58-59` vs `89-116`、`882-892` | `--mc-control-border` / `--mc-control-focus` 只在浅色块定义，且只经 `:is(...)` 覆盖浅色规则 | 深色下「控件边框」没有独立语义；任何深色规则直接引用该变量都会拿到空值 |
| V2 | `console.ts:150`、`196`、`245`、`495`、`647` | 边框宽度混用 `1px` / `2px` / `inset 0 0 0 1px` | 同语义不同粗细，缩放时错觉厚度不一致 |
| V3 | `console.ts:285-295`、`737-751`、`805-815`、`856-869` | `z-index` 30 / 60 / 80 / 95 无语义；toast(80) < popover(95) | toast 被浮层压住；抽屉层级低于遮罩 |
| V4 | `console.ts:122-132` | `.mc-header` 无 `flex-wrap`，`.mc-root` `overflow:hidden` | `compact`/`narrow` 下模式与按钮被裁掉 |
| V5 | `console.ts:355-366` + `MediaStudio.tsx:502`、`NovelWorkbench.tsx:156`、`GameWorkbench.tsx:204`、`267` | `.mc-banner` 通栏带下边框，组件再传 `borderRadius: 10` | 单边线 + 圆角叠加，卡内出现「半截边框」 |
| V6 | `console.ts:545-548` | `.mc-waterfall` 用 `column-count` | 阅读顺序按列优先，最新作品沉到左下 |
| V7 | `console.ts:562-571` | 缩略图 `max-height:440px` + `object-fit: cover` | 竖图/宽图被裁，与灯箱不一致 |
| V8 | `ConsoleShell.tsx:263-294`、`MediaStudio.tsx:707-711`、`760-810`、`NovelWorkbench.tsx:138-233`、`GameWorkbench.tsx:217-338`、`AgentDrawer.tsx:86-158`、`ToolViews.tsx:34`、`61`、`74` | 30+ 处静态内联样式 | 主题/宽度适配只能逐处补丁，浅色下漏改 |
| V9 | `AgentDrawer.tsx:80-160` | 抽屉无 `Escape`、无遮罩、无焦点陷阱 | 键盘用户无法关闭，焦点跑到工作台后 |
| V10 | `AgentDrawer.tsx:97`、`109`、`114`、`NovelWorkbench.tsx:138`、`GameWorkbench.tsx:201`、`236`、`263`、`284` | 中文写死绕过 `ctx.locale` | `en` 环境混排中文，违背已声明的中英词典契约 |
| A1 | `host/routes/api.ts:110-116` | `generate` catch 硬编码 `submissionUnknown: true` | 确定性失败被标「待核实」，不可重试 |
| A2 | `host/media/tasks.ts:96-107` | `settle` 查询异常静默 `break` | 任务永远 `queued`，无错误可查 |
| A3 | `host/channels/minimax.ts:497-587` | 视频创建后未写 `localTasks` | 每次轮询先打 V2、再回落 V1，V1 任务每轮多一次 404 |
| A4 | `minimax.ts:421-437` | V2 查询不校验 `base_resp` | 上游业务错误被当成仍在生成 |
| A5 | `MediaStudio.tsx:161-198` | 固定 3s、逐 id 串行刷新、隐藏时照跑、无中止 | 一次轮询可超周期被整轮丢弃；后台空转 |
| A6 | `MediaStudio.tsx:140-144` | 防抖保存卸载时 `clearTimeout` 不 flush | 切面板丢最后一批作品 |
| A7 | `works.ts:30-43` + `MediaStudio.tsx:172-183` | 合并以 `task?.artifacts \|\| []` / `taskId \|\| null` 整表覆盖，状态可写入不在 `PENDING_STATES` 的 `accepted`；批量 `submissions` 轮询合并时不查 `hiddenChat` | 已有产物被清空、进行中作品停止轮询、已删除的对话作品被插回 |
| A8 | `works.ts:15-21` | `primaryMedia` 回退 `list[0]` | 过期产物被当封面 |
| A9 | `MediaStudio.tsx:204-262` | 多张提交中途 `prepare` 失败不回滚 | 留下孤儿 `prepared` 卡片，用户误点继续提交 |
| A10 | `MediaStudio.tsx:326-335` | 重试 = 新 id 直接再次提交，无提示 | 无提示二次付费 |
| A11 | `MediaStudio.tsx:146-157` | `chat_works` 用整串 JSON 做签名 | 任意时间戳变化触发整表合并 |
| A12 | `ConsoleShell.tsx:118-146` | `loadCatalog` 依赖 `workspace`，无代次守卫 | 切工作区会全量重载 state+两路目录；旧响应可覆盖新状态 |
| P1 | `NovelWorkbench.tsx:43-83` | `loadScan` 依赖 `selectedPath` 且被 effect 监听 | 每次打开章节重扫并重读，覆盖未保存内容 |
| P2 | `NovelWorkbench.tsx:75-83` | 切工作区直接清空内容 | 未保存正文静默丢失 |
| P3 | `NovelWorkbench.tsx:30-41`、`43-73` | 无请求代次/取消 | 快速点击章节时旧响应覆盖新选择 |
| P4 | `NovelWorkbench.tsx:103-117` | 保存不校验磁盘变化 | 覆盖外部修改 |
| P5 | `NovelWorkbench.tsx:127-130` + `projects.ts:107`、`127-131`、`250` | 章节顺序取 `walkFiles` 的名称字典序（第10章在第2章前）；全书字数只统计 `.md/.txt` 且 ≤512KB，与目录树按需显示 KB 的口径无说明 | 章节导航顺序反直觉，字数两处口径不一致 |
| P6 | `GameWorkbench.tsx:83-105` | `handleScaffold` 后 `loadScan()` 用旧闭包 `selectedProject` | 新建项目被 `games[0]` 覆盖 |
| P7 | `GameWorkbench.tsx:71-81` | `message` 监听不校验 `event.source` | 任意页面脚本可伪造遥测/错误 |
| P8 | `GameWorkbench.tsx:24-54`、`56-65` | 扫描依赖 `selectedProject`，无取消 | 切换项目重复扫描，旧响应可写回 |
| P9 | `GameWorkbench.tsx:125-159` | 导出/ZIP 错误只显示通用文案 | 无法定位权限或路径问题 |
| C1 | `client/index.tsx:94`、`ConsoleShell.tsx:171-178` | 返回对话只 `selectPanel(null)` | 不选中工作区会话，不保证恢复上次状态 |
| C2 | `client/index.tsx:75-86` | `binding.ctx.get('conversation')` 未在文档证实 | 发送路径不确定，失败后只能落到 Host `chat_send` |
| C3 | `AgentDrawer.tsx:129-141` | 只有 textarea，无对话内容 | 无法在抽屉里看上下文，必须来回跳转 |
| C4 | `host/tools/register.ts:106-144` | `mycreator_close` 不报告模式/工作区/会话 | Host 与 Client 对「返回后在哪」不一致 |

## Decisions

### D1. 四个内部尺度（边框 / 抬升 / 间距 / 圆角）

```text
边框：
  --mc-divider       1px  var(--dsw-alias-border-l1, …)        分隔线（顶栏、pane-head、卡内分隔）
  --mc-border        1px  var(--dsw-alias-border-l2, …)        卡片/面板外框
  --mc-control-border 1px  ─ 深色: rgba(148,163,184,.42) / 浅色: #707e91   控件
  --mc-control-focus 2px outline ─ 深色: rgba(94,242,192,.65) / 浅色: #006b54
  --mc-danger        1px  危险操作边界（删除、失败态）

抬升（z-index）：
  --mc-z-sticky:20  头部/粘性条
  --mc-z-drawer:40  协作抽屉与其遮罩
  --mc-z-modal:60   模态遮罩（61 为模态本体）
  --mc-z-popover:90 选择器浮层（JimengSelect portal）
  --mc-z-toast:100  全局反馈

间距：4 的倍数 → --mc-space-1..8 = 4/8/12/16/20/24/32/40
圆角：--mc-radius-sm 9 / md 12 / lg 16 / xl 20 / pill 999
```

- 深色块补齐控件色（修 V1）；所有 `border-width` 归一到 1px，头像/缩略图的装饰环除外（改为 `box-shadow`，避免参与布局）。
- 间距与圆角只以 CSS 变量写入 `CONSOLE_CSS`，组件侧不重复字面量。
- 单测扫描 `CONSOLE_CSS`：`z-index:` 只允许出现 `var(--mc-z-*)`；`border-width` 只允许 1px；深色/浅色两块都含 `--mc-control-border`.

### D2. 提示组件分层（修 V5）

| 组件 | 用途 | 结构 |
| --- | --- | --- |
| `.mc-banner` | 布局级、跨整行 | 贴边、`border-bottom: 1px var(--mc-divider)`、无圆角、可关闭 |
| `.mc-notice` | 卡内/面板内/弹窗内 | 圆角 `--mc-radius-md`、1px 边框、`--variant` 决定前景与浅底 |
| `.mc-toast` | 全局瞬态 | 胶囊、`--mc-z-toast`、自动消失 |

`.mc-notice` 变体：`error`（`--mc-danger` 前景 + 8% 底色）、`warning`（warning token）、`info`（`--mc-muted`）。组件统一改为 `<div className="mc-notice error">`，不再传 `borderRadius`。

### D3. 响应式头部（修 V4）

```text
[brand] [modes: 分段控件 / 可横向滚动] [spacer] [status] [actions]
                                    └ compact: 只留圆点 + 图标按钮，文字按钮进「更多」菜单

.mc-header { flex-wrap: wrap; row-gap: 8px; }
.mc-modes  { overflow-x: auto; scrollbar-width: none; max-width: 100%; }
.mc-root[data-layout="compact"] .mc-header { padding: 8px 12px; }
.mc-root[data-layout="compact"] .mc-status-pill span:last-child { display: none; }
```

- 「返回对话」在 `compact` 下保留为图标 + `aria-label`，不隐藏。
- `.mc-scroll` 内边距随档位：wide `22/26/52` → medium `18/20/40` → narrow `14/16/32` → compact `12/12/24`。
- `.mc-split` 最小高度按档位降级，`compact/narrow` 单列 + `max-height: none`。

### D4. 作品网格与媒体呈现（修 V6/V7）

```text
.mc-waterfall → .mc-grid
display: grid; grid-template-columns: repeat(var(--mc-cols), minmax(0, 1fr)); gap: 14px;
--mc-cols: 4 | 3 | 2 | 1（medium/narrow/compact）
```

- 排序在数据层完成（`createdAt` 倒序），网格流式放置保证「左→右、上→下」与时间一致。
- 缩略图容器 `aspect-ratio: var(--mc-tile-ratio, 1/1)` + `object-fit: contain` + 内底色 `--mc-media-bg`；视频用 `<video preload="metadata">` 首帧（不自动播放）。
- 灯箱保持原始比例（`max-width:100%; max-height:65vh; object-fit: contain`），与列表口径分开声明。

### D5. 内联样式收敛策略（修 V8）

1. 先抽「语义类」：`.mc-field`、`.mc-row`、`.mc-stack`、`.mc-meta`、`.mc-hint`、`.mc-notice`、`.mc-bar`（替代各组件里的 `display:flex;gap:8…`）。
2. 再抽「一次性结构类」：`.mc-workspace-bar`、`.mc-novel-head`、`.mc-game-slots`、`.mc-lightbox-meta`、`.mc-drawer-hint`。
3. 保留内联的只有：`width/height/maxHeight`、`transform`、`--mc-tile-ratio` 变量、`colorScheme`、用户内容的 `title`。
4. 单测：正则扫描 `src/client/**/*.tsx` 中 `style={{` 后出现的 `background|border|color|fontSize|padding|margin|zIndex` 键，命中即失败；白名单以行内注释 `// mc-inline-allow` 显式声明并需在评审说明理由。

### D6. 生成失败归类（修 A1）

```ts
case 'generate': {
  try {
    const submission = await submissions.generate(body.submissionId);
    return json({ ok: true, submission, task: submission.task });
  } catch (error: any) {
    return json({
      ok: false,
      error: {
        message: String(error?.message ?? error),
        code: error?.code,
        submissionUnknown: error?.submissionUnknown === true,  // 只透传，不再硬编码
      },
    });
  }
}
```

- `submissions.generate` 已经区分 `unknown` / `failed`（`submissions.ts:237-245`），路由只需透传。
- 客户端 `MediaStudio` 的 `submissionUnknown === false → status: 'failed'` 逻辑保持不变，因此确定性失败自动获得重试入口。

### D7. 视频任务版本登记（修 A3/A4）

```text
generateVideo 成功后：
  localTasks.set(taskId, { task: initialTask, channelId: channel.id, at: Date.now() })

queryVideoTask(taskId, channel):
  known = localTasks.get(taskId)?.task?.model
  known 命中 H3 → V2
  known 命中 Hailuo/V1 家族 → V1
  known 缺失 → 依次 V2 / V1，并缓存本次判定（versions: Map<taskId, 'v1'|'v2'>）
```

- V2 查询增加 `assertBaseResp(data, 'query/video_generation')`；`base_resp.status_code !== 0` 时抛业务错误，由 `settle` 映射为 `failed`。
- 判定缓存有上限（如 200 条，`at` 最旧淘汰），避免重启后仍每次探测。

### D8. 轮询调度器（修 A5/A11）

```ts
// 单实例 scheduler：一次批量提交所有 pending 的 submissionId
tick(): 
  if (document.hidden) return
  ids = pendingSubmissionIds()
  if (ids.length === 0) { interval = BASE; return }
  res = await call('submissions', { ids })
  merge rows（按 id + updatedAt 去重）
  interval = pendingCount > 0 ? min(BASE * 1.5^failures, MAX) : BASE   // BASE 3000, MAX 30000
生命期：useEffect 注册；visibilitychange / unmount → abort + clearTimeout
```

- `chat_works` 去重签名改为 `id + updatedAt + state` 组合（A11）。
- 后台恢复可见时立即 `tick()` 一次，然后按当前退避继续。

### D9. 持久化 flush（修 A6）

```ts
保存：debounce(300ms) → storage.saveItems(itemsRef.current)
卸载/隐藏：flush() → 同步写一次；失败 → setNotice('作品未能本地保存')
```

- 失败不阻断任务跟踪；`commitWorks(durable)` 的即时写路径保留（付费前写盘）。

### D10. 提交编排与重试（修 A9/A10）

```text
handleRun:
  if (submitting) return
  ids = resumeId ? [resumeId] : [newId() × count]
  已创建 = []
  try:
    for id of ids:
      await prepare(id, snapshot)
      已创建.push(id)
      commitWorks(insert prepared, durable=true)
  catch (e):
    for id of 已创建 where state 仍为 prepared: commitWorks(remove(id))
    setNotice(`第 N 张准备失败：${e.message}`)
    return
  依次 generate（同一批，失败逐条标记，不影响其他）
```

- 重试（`retryOne`）：读取快照 → 以新 `submissionId` + 新 `upstreamKey` 重新 prepare/generate；UI 首次点击变为「再次提交（可能计费）」二次确认态。
- `continueSubmission` 只对 `state === 'prepared'` 生效；`submission_unknown` 只提供「恢复查询」。

### D11. 小说工作台状态机（修 P1–P5）

```text
状态：idle → scanning → scanned
      openFile(rel) 独立执行，不改 scan
      buffer = { path, content, savedContent, mtime, dirty }

loadScan():          代次 gen++；只写 scan + 统计；不触碰 buffer
openFile(rel):       代次 gen++；若 buffer.dirty → 询问（保存/丢弃/取消）
                     读文件成功后按 mtime 记录基线
save():              先 stat/读内容比对基线；不一致 → 冲突对话框；一致 → 写入 + 更新基线
```

- 草稿键：`mycreator.novel.draft.v1:<workspace>:<relPath>`，值 `{ content, savedAt, baseMtime }`；打开文件时若草稿 `savedAt > 磁盘 mtime` 则提示恢复。
- 章节导航基于 `scan.files` 中 `view === 'body'` 的有序序列，排序用自然序（数字段按数值比较，例如 `第2章` < `第10章`），排序在 Host 扫描侧统一实现，Client 不另写一套比较器。
- 统计口径：`totalWords` 只累计 `.md/.txt` 且 ≤512KB 的文件；界面在「全书字数」旁提示该口径，并说明目录外文件是否计入。
- 工作区切换：`abort()` 在途请求 → 清 buffer/scan → 若 dirty 先询问。

### D12. 游戏工作台（修 P6–P9）

```text
handleScaffold(template):
  res = await call('workspace_scaffold', …)
  setSelectedProject(res.project)        // 直接用它，不依赖旧闭包
  setPreviewHtml(res.built?.html || '')
  await reload({ keepSelection: res.project })

loadScan(keepSelection?):
  res = await call('workspace_scan', …)
  target = keepSelection ?? 当前选中 ?? games[0]
  仅当 target 仍存在才切换；否则清空预览并提示
```

- `message` 监听：`if (event.source !== iframeRef.current?.contentWindow) return;`
- 运行错误：`Map<message, count>` 去重，最多 5 条；交给 DeepSeek 时附计数。
- 视口预设写入 `mycreator.game.viewport.v1`。
- 导出错误区分：无权限（`EACCES`）、路径不存在（`ENOENT`）、磁盘满，提示里带输出路径。

### D13. 返回对话交接（修 C1/C4）

```ts
// client/index.tsx
function handoffState() { return { mode, workspace, sessionId } }   // 均已持久化

const returnToChat = () => {
  storage.saveHandoff({ mode, workspace, sessionId });   // mycreator.handoff.v1
  const ok = switchMainPanel(null);
  if (!ok) return { ok: false, reason: 'layoutUnavailable' };
  const target = findSessionForWorkspace(workspace);      // useSessions 快照 → cwd 匹配
  const navigated = target ? selectSession(target.id) : false;   // 能力探测，未证实则跳过
  return { ok: true, sessionId: target?.id ?? sessionId, navigated };
};
```

- `findSessionForWorkspace` 只读 `useSessions` 快照的 `cwd`/`workingDirectory` 字段（当前 `ConsoleShell.tsx:72-79` 已在做），不新增 Host 接口。
- `selectSession` 属于「能力探测」：优先 `ctx.sessions.select`/`activate`/`open` 一类文档已公开的方法，运行时用 `typeof === 'function'` 判断；都不存在时**不假装成功**，返回 `navigated: false` 并在主区提示「已返回对话，请手动选择工作区会话」。实现前必须用 `openspec`/文档核对 `client/ui-session` 的实际导出，禁止自造方法名。
- Host `mycreator_close` 返回体追加 `mode` / `workspace` / `sessionId`（来自 `uiBridge` 最新心跳），并在无客户端时 `clientReady: false`。

### D14. 抽屉对话镜像的数据契约（修 C2/C3）

```text
数据源（按优先级探测，全部为文档已存在的能力）：
  1. ctx.sessions.binding(sessionId).session（或等价实例）的 SessionEventLikeEntry 窗口
  2. 该 binding 的 observable/快照（subscribe → { entries }）
  3. 无绑定 → 降级：只显示「在 DeepSeek 对话中查看」入口
渲染映射：
  entry.type === 'event' → 按 event.type 分派：
    user 消息      → .mc-msg.user（MarkdownReader，禁用标题层级提升）
    assistant 消息 → .mc-msg.assistant（流式时追加 live chunk 文本）
    tool/call      → .mc-tool-row（复用现有视觉，点击展开参数/结果摘要）
    turn 边界      → 轮次分隔（时间 + 状态点）
  未知 event.type   → 折叠为「N 条未渲染事件」占位，不猜测内容
```

- 只读：抽屉不写会话、不缓存消息到 `localStorage`、不做乐观插入（发送成功后等待事件窗口回显）。
- 长历史的窗口化：仅渲染最后 200 条，顶部提供「加载更早」入口（调用既有 `page()`/分页能力，若不可用则提示仅显示最近 N 条）。
- 排版对齐 DSH Chat 的规则：消息最大宽度、行高 1.65、代码块使用 `mc-editor` 的等宽字体与背景、工具行单行省略 + `title`。
- 抽屉宽度：`wide/medium` 360–380px 并排；`narrow/compact` 覆盖式 + 遮罩 + 焦点陷阱。

### D15. 验证矩阵

| 用例 | 层级 | 断言 |
| --- | --- | --- |
| T1 控件边框两色都定义 | 单测（读 `CONSOLE_CSS`） | 深色与浅色块都含 `--mc-control-border` / `--mc-control-focus` |
| T2 层级单一来源 | 单测 | `z-index:` 只出现 `var(--mc-z-*)`；`toast` > `popover` > `modal` |
| T3 提示分离 | 单测 + 渲染 | 组件中无 `borderRadius` 内联；`.mc-notice.error` 渲染在输入卡内 |
| T4 内联样式扫描 | 单测 | `style={{` 后无 `background/border/color/fontSize/padding/margin/zIndex` |
| T5 头部可换行 | 渲染（jsdom 宽 480） | 4 个模式按钮与「返回对话」均在视口内且可点击 |
| T6 网格顺序 | 渲染 | 5 个作品按 `createdAt` 倒序出现在 DOM 顺序的前 5 个位置 |
| T7 生成失败归类 | Host 单测 | 参数错误 → `submissionUnknown: false`；网络中断 → `true` |
| T8 V1/V2 版本判定 | Host 单测 | 创建 Hailuo 任务后查询只命中 V1；H3 只命中 V2 |
| T9 V2 base_resp | Host 单测 | 非零状态码 → 任务 `failed` 且带消息 |
| T10 查询异常可见 | Host 单测 | 上游 500 → 返回 `queryError`，任务不静默 pending |
| T11 轮询退避 | 客户端单测（假计时器） | 3s → 4.5s → … → 30s 上限；`hidden` 时不发请求 |
| T12 卸载 flush | 客户端单测 | 300ms 内卸载 → `saveItems` 被调用一次 |
| T13 合并保留来源 | 纯函数 | 二次合并不丢 `source: 'chat'`；隐藏项不再出现 |
| T14 封面只取可用 | 纯函数 | 首个过期 + 第二个可用 → 返回第二个 |
| T15 多张回滚 | 客户端单测 | 第 2 张 prepare 抛错 → 只剩第 1 张记录 |
| T16 重试二次确认 | 渲染 | 首次点击重试显示确认态，第二次才发请求 |
| T17 小说打开不重扫 | 渲染（mock call） | `openFile` 一次不触发 `workspace_scan` |
| T18 未保存保护 | 渲染 | dirty 时切章节弹确认；取消后 buffer 不变 |
| T19 代次守卫 | 渲染 | 连续两次 `openFile`，先返回的响应不覆盖后一次内容 |
| T20 保存冲突 | 渲染（mock mtime） | 磁盘 mtime 变化 → 冲突对话框，未写入 |
| T21 脚手架选中 | 渲染 | 新建后选中新项目，扫描失败也不回退 |
| T22 iframe 来源校验 | 渲染 | 非预览窗口的 `message` 不改变遥测 |
| T23 返回对话交接 | 客户端单测 | `selectPanel(null)` + 持久化 handoff；无 layout 时返回失败原因 |
| T24 抽屉降级 | 渲染 | 无 binding → 显示「在 DeepSeek 对话中查看」，不渲染假消息 |
| T25 抽屉键盘 | 渲染 | `Enter` 发送、`Shift+Enter` 换行、发送中禁用 |
| T26 关闭工具字段 | Host 单测 | `mycreator_close` 返回 `mode/workspace/sessionId`（有心跳时） |

### D16. 分阶段验收

1. 阶段 A（视觉）：T1–T6 通过；深浅两色 × 四档宽度人工走查图片/视频/游戏/小说 + 设置弹窗 + 灯箱 + 抽屉。
2. 阶段 B（异步）：T7–T16 通过；用真实密钥跑一次图片（含 4 张）与一次视频（Hailuo + H3 各一），验证失败可重试、无孤儿卡片、无二次扣费。
3. 阶段 C（项目模式）：T17–T22 通过；在临时工作区跑小说新建→编辑→切章→保存冲突，游戏新建两个模板→构建→导出 HTML/ZIP。
4. 阶段 D（对话交接）：T23–T26 通过；人工验证返回对话后的会话、侧栏重新进入的状态恢复、抽屉镜像与降级。
5. 阶段 E（收尾）：`npm --prefix MyCreatorPlugin run verify` 全绿；`openspec validate polish-mycreator-workbench-runtime --strict` 与 `--all --strict` 通过；更新 `MyCreatorPlugin/README.md` 的行为说明（返回对话、抽屉边界、重试语义）。
