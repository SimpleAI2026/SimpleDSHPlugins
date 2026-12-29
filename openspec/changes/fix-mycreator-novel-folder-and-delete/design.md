# Design

## Context

动机与根因证据见 `proposal.md`（「已核实事实与待核实项」），行为契约见 `specs/mycreator-novel-library/spec.md`。本设计只解决 HOW，约束如下：

- **运行环境**：DSH 桌面 `0.4.0-rc.1`（`engines.dsh` 为 `>=0.2.0-0 <0.5.0-0`）。DSH 的 `workspaceRegistry.get(id)` / `resolveByPath()` / `list()` 返回 `WorkspaceEntity`（字段为 `id`、`defaultEnvironmentId`、`title`、`sessionIds` 等，**无 `.path` / `.cwd`**）；主目录存于 `workspaceRegistry.environments`（`mainDirectory(defaultEnvironmentId)` → `environment.resources[0].path`，创建环境时经 `fs.promises.realpath` 归一化）。`workspaceController.create({ path })` 走 Remote `WorkspaceController`（`enqueue` 串行），返回 `workspaceView`（含 `workspaceId`、`path`）。`workspaceRegistry.delete(id)` 删除空间与环境登记、保留磁盘目录与会话日志。
- **现有书架存储**：`mediaStateDir/novels/library-v2.json`（`version: 2`，`entries` 含 `ready` 与 `pending`）。`mutation` 以 `directory` 为键串行化写操作；`Intent` 落盘于空间注册前（`workspaceId` 先空、注册成功后回填），骨架逐项用 `receipts` 记录 `dev:ino` 归属，`checkScaffold` 严格拒绝任何未登记文件。书架 `remove` 只接受 `stage === 'ready'`。本机已存在两条 `new1`、`new2` 卡死 `pending`（有 `workspaceId`、`receipts` 为 `{}`、目录为空、对应空间 `sessionIds` 为空）。
- **现有 UI 与测试约束**：
  - `Modal`（`src/client/ui/Modal.tsx`）包装 `libs/ui/focus.ts` 的 `useDialogFocus`（弹窗栈只有栈顶响应 Escape/Tab，关闭后归还焦点给打开前的元素或其仍连接的兜底）；`useDialogFocus` 包装层第三参映射到共享 hook 的 `restoreFallback`。
  - 全局样式 `style.css` 由 `ConsoleShell.tsx` 引入（含 `.mc-tile-remove` 基础样式：`top/left: 9px`、24×24 圆形、深色半透明底白字、`opacity: 0`，`.mc-tile:hover` / `:focus-visible` / `@media (hover: none)` 显现）；小说样式 `novel-library.css` 由 `NovelLibrary` 与 `NovelTemplateLaunch` 内联注入。
  - 图片/视频 `RemoveWorksDialog` 直接用 `Modal className="mc-confirm-modal"`，头部单个 `<span>`（`removeRecordTitle`），正文 `.mc-hint`（未完成项另有 `mc-notice warning`），底栏 `.mc-modal-foot` 直接两个按钮（`mc-btn` 取消 / `mc-btn danger` `removeRecordConfirm`）。
  - `DirectoryPickerDialog` 同时被 `MediaStudio`（保存产物）、`SettingsDialog`（设置保存目录）与小说使用；`DirectoryPicker.choose` 已内建 `await onSelect(listing.path)` 时 `setSelecting(true)`、reject 时 `setError` 且保持选择器打开的逻辑。
  - 客户端测试 `novel-library-client.test.mjs` 的 `mount` 对未在 `routes` 或默认 handler 表中声明的 action 直接 `assert.fail('Unexpected action')` 并在 teardown 比对 `unexpected`。

## Goals / Non-Goals

**Goals:**

- 在真实 DSH `WorkspaceEntity` + `environments` 结构下，创建、重试、`list`/`resolve` 核验、`findByPath` 均不再误判 `novel_workspace_mismatch`；任何失败残留都不再形成「界面不可见、接口不可删、路径永久重叠」的死结。
- 目录预检与正式创建共用同一套目录/空间判定函数，选定即检、错误可解释，且不产生预检副作用。
- `pending` 记录对用户可见、可安全放弃；清理时不删任何磁盘文件/目录/会话，对无会话孤儿空间可一并注销 DSH 空间登记以便原地复用目录。
- 浏览选择器支持小说所需的起点记忆、隐藏项过滤、信号取消与本地化错误，且媒体保存/设置页默认行为零变化。
- 作品卡删除入口在图标、样式、显现规则、确认弹窗 DOM/按钮文案与关闭逻辑上与图片/视频一致，同时保留小说「只注销登记、活跃运行拦截、异步失败可重试」的正确边界。

**Non-Goals:**

- 不改 `library-v2.json` schema 版本（仍为 `version: 2`），不改骨架目录契约、章节流水线、会话绑定规则或 `novel_library_delete` 对 `ready` 作品的语义。
- 不修改 `src/host/tools/novel.ts` 的 Agent 工具面，不向模型暴露建书/选目录/放弃记录工具。
- 不改动 `package.json` 的 `engines.dsh`、peer/dev 依赖声明（除非实施验证发现必须调整，且须按 AGENTS.md 4.1 同步 lockfile 与全部受影响插件）；不新增 npm 依赖；不改 `cordis.patch.yml` bundle 挂载方式。

## Decisions

### D0. 形态、边界、工具面、配置与任务约束（仓库规则必覆盖项）

- **插件目录与 bundle 形态**：所有改动位于 `MyCreatorPlugin/`（包名 `dsh-mycreator-plugin`）。`package.json` 的 `main: ./lib/index.js`、`exports["./client"]: ./lib/client.js`、`dsh.bundle.patch: ./cordis.patch.yml` 不变。修改 `src/` 与 CSS 后必须运行 `npm run build` 重建并提交 `lib/index.js`、`lib/client.js`（`novel-library.css` 内联进 client bundle），并通过 `npm run verify`（`typecheck`、`check:build`、`check:bundle`、`node --test test/*.test.mjs`）。UI 文案集中维护在 `src/client/i18n.ts` 的 `zh`/`en` 两个对象（`locale/en.json`、`locale/zh.json` 不含这些作品卡/目录选择键；若构建/校验脚本报出额外 locale 同步要求再按其规则处理）。
- **外部/本地服务客户端边界**：本 change 不涉及 ComfyUI 或 motion-anything，也不内嵌任何上游运行时。只通过 DSH Host 进程内已有服务句柄 `ctx.get?.('workspaceRegistry')`、`ctx.get?.('workspaceController')`、`ctx.get?.('directoryPicker')` 访问本机空间/目录能力，文件操作沿用 `library-fs.ts` 的原子写、`O_NOFOLLOW` 读取与 inode 归属校验；浏览器与 Host 之间继续走 `connection.fetch.register` 注册的 `/api/mycreator`（仅认证 owner Peer 可达，非公开 webServer 路由）。所有 DSH 服务访问均做方法存在性防御检查，不自造文档/运行时未证实的 API。
- **工具面**：Agent Host 工具（`defineTool`）零新增、零签名变更。新增的 `novel_library_pending`、`novel_library_validate_directory`、`novel_library_discard_pending` 仅是插件自有 HTTP action，只能由 owner 会话内网页调用，且写动作要求 `confirm: true`。
- **长任务与取消**：
  - `pick_output_directory` 的 `capability.pick(request.signal)` 与 `list_output_directory` 的 `capability.list(path, request.signal)` 直接传 `request.signal`，替代原来的 `new AbortController().signal`（原写法让 DSH 的 `raceAbort` 永远收不到取消）。`create_output_directory` 底层 `createDirectory(path, name)` 不接受 signal（已核实签名），保持无 signal 调用。
  - `novel_library_create` 继续传 `request.signal` 并在关键步骤 `signal?.throwIfAborted()`；落盘 `pending` 意图前的检查全部只读，落盘确认后的断连不回滚空间/文件（沿用既有契约）。
  - `novel_library_pending`、`novel_library_validate_directory` 为纯只读，加入 `host-client.ts` 的 `READ_ONLY_ACTIONS` 允许安全重试，并在 Host 内响应 `request.signal`；`novel_library_discard_pending` 有副作用，**不**加入 `READ_ONLY_ACTIONS`（避免传输不确定时跨端点重试），Host 内以 `mutation` 串行执行并先完成 DSH 空间注销再 `publish` 移除插件记录。
- **配置项**：不新增插件配置键、不改 `configStore` 或 `mediaProfileStateDir` 计算；`library-v2.json` 路径与 `version: 2` 结构不变。
- **分阶段验收**：见文末「Migration Plan」与「Verification Plan（分阶段验收）」。

### D1. 空间主目录解析器与 `verify` 修复

- **统一类型与解析函数**（`src/host/novel/library.ts`）：
  - 更新 `WorkspaceRegistry` / 空间实体接口为真实形态：`get(id)` 返回 `{ id, defaultEnvironmentId?, path?, cwd?, sessionIds }`，`resolveByPath` 返回同类实体；补充可选 `environments?: { mainDirectory?(id): string | undefined; get?(id): { resources?: Array<{ kind?: string; path?: string }> } | undefined }` 与 `delete?(id): Promise<boolean | void>`。
  - 新增内部 `workspaceMainPath(registry, workspace): string | undefined`（同步，与 `registry.get` 同步契约一致），候选来源按序：
    1. `workspace.defaultEnvironmentId` 非空且 `registry.environments?.mainDirectory` 是函数 → 调 `mainDirectory(workspace.defaultEnvironmentId)`；
    2. 上一步无有效字符串时，若 `registry.environments?.get` 存在 → `get(defaultEnvironmentId)?.resources` 中取第一个 `typeof r?.path === 'string' && r.path` 的资源路径；
    3. 仍无有效字符串时回退 `workspace.path`、`workspace.cwd`（兼容旧版 DSH 或外部调用方自带字段的实体；`0.2.x` 的精确结构属待核实项，由回退覆盖）。
  - 读取时错误分类：调用 `registry.get` 抛错 → `novel_workspace_unavailable`（保持现状）；`mainDirectory` 抛错时，若 `code === 'ENVIRONMENT_UNKNOWN'` 视为候选缺失继续回退，其它异常在无任何候选可用时映射为 `novel_workspace_unavailable`；最终无候选字符串或候选非绝对路径 → `novel_workspace_missing`（默认环境记录缺失导致无法定位主目录）。
- **`verify(work, write)` 改写**：
  - 先 `verifyDirectory(work, write)`（校验 `work.path` 的 realpath 与 `rootId` 未变）。
  - 查 `wsRegistry.get(work.workspaceId)`：不存在或 `id` 不符 → `novel_workspace_missing`（保持现有测试 line 108 契约）。
  - 取 `candidate = workspaceMainPath(registry, work 对应 workspace)`；为空 → `novel_workspace_missing`（环境主目录缺失，区别于目录被改指）。
  - 比对：`realpathSync.native(candidate) === realpathSync.native(work.path)`（各自包在 try 中；`candidate` realpath 抛 ENOENT 说明空间主目录已不存在/不可达 → `novel_workspace_mismatch` 或 `novel_workspace_missing`：目录存在性由 `verifyDirectory(work.path)` 已验证，故空间主目录路径无法解析视为 `novel_workspace_mismatch`），相等才通过；不等抛 `novel_workspace_mismatch`。
  - 同步检查 `sessions.ts` 不受影响（它只用 `registry.get(id)` 的 `sessionIds`，该 getter 在 `WorkspaceEntity` 上真实存在）。
- **`controller.create` 返回比较归一化**：`create` 内 line 590 的判断保留 `created?.created === true` 与 `validWorkspaceId(created.workspace?.workspaceId)`，路径相等改为在 try 中比较 `realpathSync.native(created.workspace.path) === canonical`（`canonical` 已是 `checkedDirectory` 的 realpath）；`created.workspace.path` 非法或 realpath 失败即视为不匹配，走原有 `novel_creation_ownership_unknown`（`templateLaunch`）或 `novel_creation_ownership_unknown`（非 launch，见原 line 592）分支。
- **测试 mock 对齐（根因防回归的关键）**：所有小说相关 Host/库测试的 `workspaceRegistry` mock 统一改成与真机同构：
  - `spaces`（`Map<string, { id, defaultEnvironmentId, title, sessionIds }>`）+ `environments`（`Map<string, { resources: [{ kind: 'dir', path }] }>`）；
  - `registry.get` 返回实体对象（**不含 `.path`**）；`registry.environments = { mainDirectory: (envId) => envs.get(envId)?.resources[0]?.path ?? (() => { throw Object.assign(new Error('unknown environment'), { code: 'ENVIRONMENT_UNKNOWN' }); })(), get: (envId) => envs.get(envId) }`；
  - `registry.resolveByPath` 经 `realpath` 后比对 `environments.mainDirectory(e.defaultEnvironmentId)`；`registry.delete` 删除 `spaces` 与对应 `environments` 条目并返回 `boolean`；
  - `workspaceController.create` 返回 `{ created, workspace: { workspaceId, defaultEnvironmentId, path } }`（`path` 取 environment 主目录）。
  - 需要覆盖的测试文件：`test/novel-library.test.mjs`、`test/novel-host-contract.test.mjs`（`workspaces` Map 结构同步改，保留 `addSession` 往 `workspace.sessionIds` push 的行为）、`test/novel-script-pipeline.test.mjs`、`test/host-contract.test.mjs`（仅 line ~742 书架段落的 `spaces` mock；line ~1466 `session_create` 用的 `resolveByPath` mock 不依赖 `.path` 于本模块，可不动）。另加一条「实体含 `.path` 但故意指向错误值、而 `environments.mainDirectory` 正确」的测试，确保实现优先信 `environments` 而不是又退回 `.path`。
- **备选方案权衡**：
  - *用 `resolveByPath(work.path)` 代替 `get + environments`*：当空间主目录被改到别处时，`resolveByPath(work.path)` 返回 `undefined`，会把 `mismatch` 误报成 `novel_workspace_missing`（违反现有测试 line 104 与 spec 场景 2），故不采用。
  - *把 `verify` 放宽为「只要 `get(id)` 存在就通过」*：失去「空间目录与作品目录一致」的安全不变量，会把章节/运行写到错误空间，绝不采用。

### D2. 共享目录判定函数、检查顺序与 `.DS_Store` 处理

- **单一纯检查核心，正式创建与预检共用**：
  - 在 `createNovelLibrary` 闭包内新增 `async function checkCreateTarget(data: Library, input: { path: unknown; novelId?: unknown; title?: unknown }, options: { signal?: AbortSignal; preflight?: boolean }): Promise<{ directoryInfo: { path: string; rootId: string }; existing?: Intent | Work; workspaceId?: string }>`（只读：不调 `publish`、不建目录、不写文件、不注册空间）。
  - 步骤顺序：
    1. `validPath(input.path)` 否则抛 `novel_create_invalid`；`directoryInfo = checkedDirectory(input.path, true)`（保持 `novel_directory_missing` / `novel_directory_invalid` / `novel_directory_inaccessible`）。
    2. 解析 `existing`（当 `validId(input.novelId)` 时：`data.entries.find(e => e.novelId.toLowerCase() === input.novelId.toLowerCase())`）。若 `existing` 存在且为 `stage === 'pending'` 且 `input.title` 已提供且 `existing.title !== input.title.trim()`，正式 `create` 仍走原 `novel_create_id_conflict`（该检查保留在 `create` 自己的参数一致性段，预检只把 `novelId` 用于排除自身目录占用）；若 `existing` 为 `ready`，目录可用性预检视为「不可作为新目录」（`existing` 的 `path` 与 `canonical` 相同时按自身幂等不算重叠，由 `create` 走 `existing.stage === 'ready'` 幂等返回分支——预检场景主要面向新小说选目录，`excludeId = existing?.novelId` 与原 `item !== existing` 对齐）。
    3. **重叠检查**（排除 `item.novelId === excludeId` 的条目）：保留 `overlaps` + `ancestorIds` + `rootId` 三重判定（现有符号链接、inode、父子目录测试全依赖它）与私有目录 `canonicalCandidate(directory)` 检查，拆成三个来源以便给出精确文案和 `conflictKind`：
       - 私有存储重叠 → `NovelError('novel_directory_overlap', '所选文件夹与插件小说登记存储目录重叠，请另选专用空文件夹。', { conflictKind: 'private' })`；
       - 命中的 `stage === 'ready'` 条目 → `NovelError('novel_directory_overlap', \`所选文件夹与已登记小说「\${item.title}」的目录重叠，请另选专用空文件夹。\`, { conflictKind: 'work', novelId: item.novelId })`；
       - 命中的其它 `stage === 'pending'` 条目 → `NovelError('novel_directory_overlap', \`所选文件夹与未完成的创建「\${item.title}」（\${item.path}）重叠；可在创建面板清理该未完成记录后重试，或另选专用空文件夹。\`, { conflictKind: 'pending', pendingNovelId: item.novelId })`。
       - 优先级：先报 `ready` 作品冲突（用户最该避让的真实作品），再报私有目录，再报 `pending`（若同一路径同时命中多种，按私有 → ready → pending 固定顺序判定即可，实现时保持确定性顺序并在测试中固定）。错误码统一仍是 `novel_directory_overlap`，因此原有 `code` 断言（`novel-library.test.mjs:487/498/499`）不破。
    4. **空目录与占用检查**（区分「全新/无 workspaceId 意图」与「已有 workspaceId 的续作意图」）：
       - `existing` 为 `stage === 'pending'` 且 `existing.workspaceId` 已存在（续作已注册空间的意图）：不做 `isEmpty` 拒绝，改为只读预演 `verify({ ...existing, workspaceId: existing.workspaceId }, true)` 与 `checkScaffold(existing, skeleton(existing))`（`checkScaffold` 本身只读：只 `opendir`/`lstat`/`matchesOwnedText`，不写盘；骨架 body 用 `existing.templateVersion`  pinned 计算，与 `create` line 557 一致）。若目录被外部塞进未知文件，`checkScaffold` 抛 `novel_creation_ownership_unknown`，预检如实返回该 code/message。这保证像 `partial-scaffold`（已有部分骨架 + 回执）这类意图预检不会误报 `novel_directory_not_empty`，且 `new1` 在清理前若被重复请求也能准确报归属状态。
       - 其它情况（无 `existing` 或 `!existing.workspaceId`）：先查 `isEffectivelyEmpty(directoryInfo.path)` → 非空抛 `novel_directory_not_empty`（把 `isEmpty` 提前到 `resolveByPath` 之前，解决「非空目录落在既有空间里却报空间占用」）；再 `wsRegistry.resolveByPath(canonical)`（服务/方法缺失 → `novel_workspace_unavailable`，抛错 → `novel_workspace_unavailable`，与现有 line 559-567 一致）：若返回 `occupied`，则仅当是 `existing` 自身已记录的同一 `workspaceId` 时允许继续（`existing` 无 `workspaceId` 时不会相等），否则抛原有 `novel_workspace_occupied`（`existing?.templateLaunch` / `existing` 分支的 `novel_creation_ownership_unknown` 保留在 `create` 原分支中或一并带原 code/message，预检原样透出 `NovelError.code`）。此步全部只读，`registry()` 仅在需要查空间时调用。
  - `create` 重构为：在 `mutation` 内 `load(signal)` 得到 `data` → 做原有 `confirm`、参数、`novel_create_id_conflict`、模板冲突检查（保持原顺序与原 code）→ 调 `checkCreateTarget(data, { path, novelId: requestNovelId, title }, { signal })` → 构造/更新 `intent`（`existing ?? {...}`）→ 若 `!intent.workspaceId` 则执行原有 `wsRegistry`/`controller` 存在性确认、`isEffectivelyEmpty` 快速复查与 `controller.create`（`checkCreateTarget` 已做过只读占用预检，此处保留写前复查即可，避免重复代码可将 `controller.create` 前的必要检查留在 `create` 副作用段）→ 持久化、骨架写入、`verify`（修复后）与发布逻辑保持原样。
  - **公开预检方法** `validateDirectory(input: { path?: unknown; novelId?: unknown }, signal?)`：
    - 在 `boundedRead` 外直接 `load(signal)` 快照后调用 `checkCreateTarget(data, input, { signal, preflight: true })`（纯读不占写锁，响应 `request.signal`）。
    - 返回约定：`valid: true` 时 `{ valid: true, canonicalPath: directoryInfo.path }`；捕获到 `NovelError` 时返回 `{ valid: false, code: cause.code, message: cause.message, ...(cause.details?.conflictKind ? { conflictKind: cause.details.conflictKind } : {}) }`（包括 `novel_library_unreadable` / `novel_workspace_unavailable` 等也以 `valid: false` 带真实 `code` 返回，避免 `ok: false` 被当成普通传输故障；调用方 abort 产生的 `AbortError` 原样上抛，由路由外层 `ACTION_FAILURE` 返回或连接已断开，客户端静默忽略）。
- **`.DS_Store` 忽略规则**：
  - `isEmpty(path)` 改名为内部语义明确的 `isEmptyDir(path)`（或直接改 `isEmpty` 实现）：遍历时跳过 `entryName === '.DS_Store'`，其余任何条目（包括 `.active-book`、`.git`、其它隐藏文件）都判非空。
  - `checkScaffold` 的 `visit` 内：`for (const name of directoryNames(...)) { if (name === '.DS_Store') continue; ... }` —— `.DS_Store` 不进 `seen`、不查 `receipts`、不读内容、不被创建/删除；末尾 `receipts` 反查 `seen` 不受影响（`receipts` 从不包含 `.DS_Store`）。即使 `.DS_Store` 出现在子目录（如 `大纲/.DS_Store`）也同样跳过。
- **备选方案权衡**：
  - *把 `isEmpty` 放宽成「允许任意点文件」*：会让 `.active-book`（story skill 绑定标记）或非空隐藏项目目录被误判为空并触发骨架归属冲突，风险大，故只精确豁免 macOS Finder 元数据 `.DS_Store`。
  - *把重叠改成仅字符串 `overlaps`*：会丢失目录移动/别名后的 inode 保护（现有测试 498-499 与 `containsPath` 测试覆盖），故保留 inode 三重判断。

### D3. `pending` 查询与安全放弃（`novel_library_pending` / `novel_library_discard_pending`）

- **方法签名（挂在 `createNovelLibrary` 返回对象上）**：
  - `pendingList(signal?: AbortSignal): Promise<NovelPendingSummary[]>`：`boundedRead` + `load(signal)`，过滤 `stage === 'pending'`，按 `createdAt` 倒序映射为 `{ novelId, title, path, createdAt, ...(item.templateId !== undefined ? { templateId: item.templateId } : {}), ...(item.templateLaunch ? { templateLaunch: true } : {}) }`（不含 `receipts`、`rootId`、`workspaceId`）。
  - `discardPending(input: { novelId?: unknown; confirm?: unknown }, signal?: AbortSignal): Promise<{ novelId: string; workspaceRemoved: boolean; workspaceKeptReason?: 'has_sessions' | 'path_mismatch' | 'unsupported' | 'not_found' }>`：
    1. `input?.confirm !== true` → `novel_delete_confirmation_required`（message 明确「仅放弃未完成的创建登记，不删除磁盘目录或文件」）；`!validId(input?.novelId)` → `novel_id_invalid`。
    2. 进入 `mutation` 队列，`load(signal)`，找 `entry = data.entries.find(e => e.stage === 'pending' && e.novelId === input.novelId)`；无 → `novel_not_found`（「该未完成的创建记录不存在或已处理，请刷新。」）。
    3. 空间处理（默认 `workspaceRemoved = false`）：仅当 `entry.workspaceId` 非空时：
       - `registry()` 获取 `wsRegistry`（不可用 → `novel_workspace_unavailable`，直接抛错且不移除插件记录，避免产生永久失去追踪的孤儿空间；用户稍后重试）。
       - `workspace = wsRegistry.get(entry.workspaceId)`（`get` 抛错 → `novel_workspace_unavailable`）。若 `workspace` 为 undefined → `workspaceKeptReason = 'not_found'`（空间已不在 DSH 登记，无需注销）。
       - 若 `workspace` 存在：取 `mainPath = workspaceMainPath(wsRegistry, workspace)`，判定主目录匹配：`typeof mainPath === 'string' && (absolute(mainPath) === entry.path || (() => { try { return realpathSync.native(mainPath) === entry.path; } catch { return false; } })())`。
         - `sessionIds` 非数组或长度 `> 0` → `workspaceKeptReason = 'has_sessions'`（不注销）。
         - 主目录不匹配 → `workspaceKeptReason = 'path_mismatch'`（不注销）。
         - 两者都满足（`sessionIds` 为空数组且主目录匹配）：若 `typeof wsRegistry.delete !== 'function'` → `workspaceKeptReason = 'unsupported'`；否则 `try { const res = await wsRegistry.delete(workspace.id); workspaceRemoved = res !== false; if (!workspaceRemoved) workspaceKeptReason = 'not_found'; } catch { return error('novel_pending_discard_failed', '无法注销未完成创建对应的空 DSH 空间登记；记录已保留，请重试。'); }`（此时 `publish` 尚未执行，插件 `pending` 原样保留）。
    4. `data.entries = data.entries.filter(item => item !== entry)`；清理 `data.templateTargets` 中所有值等于 `entry.novelId` 的键（删空则 `delete data.templateTargets`）；`publish(data)`。
    5. `publish` 成功后做与 `remove` 相同的 best-effort 私有封面清理（pending 通常无 `cover`，防御性复用即可）；**绝不**对 `entry.path` 调用 `rm`/`rmdir`/`unlink`。
    6. 返回 `{ novelId: entry.novelId, workspaceRemoved, ...(workspaceKeptReason ? { workspaceKeptReason } : {}) }`。
- **路由映射（`src/host/routes/api.ts`）**：
  - `case 'novel_library_pending': return json({ ok: true, pending: await novelLibrary.pendingList(request.signal) });`
  - `case 'novel_library_validate_directory': return json({ ok: true, ...(await novelLibrary.validateDirectory({ path: body.path, novelId: body.novelId }, request.signal)) });`
  - `case 'novel_library_discard_pending': return json({ ok: true, ...(await novelLibrary.discardPending({ novelId: body.novelId, confirm: body.confirm }, request.signal)) });`
  - 三者都经外层 `try/catch` 的 `ACTION_FAILURE` 自动携带 `code` 与 `details`（`api.ts:31-38,597-599` 已证实）。`novel_library_discard_pending` 的路由与 `novel_library_delete` 一样显式要求 `confirm: true`（方法内已查，路由层可不再重复或保留统一风格——放方法内单点校验即可）。
- **`host-client.ts`**：`READ_ONLY_ACTIONS` 加入 `'novel_library_pending'`、`'novel_library_validate_directory'`；`data.ok !== true` 抛出的 `Error` 附加 `...(data.error?.details === undefined ? {} : { details: data.error.details })`（无 `details` 的旧错误形状不变）。
- **备选方案权衡**：
  - *扩展 `remove`/`novel_library_delete` 同时删 `pending`*：会模糊 `novel_library_delete`「只删已发布作品登记、有活跃运行检查」的语义与测试契约，独立 `discard_pending` 动作职责更清晰。
  - *放弃时连磁盘空目录一起 `rmdir`*：违反项目一贯的「不删用户目录」底线（且目录可能被用户放了 `.DS_Store` 或别的文件），故只保留磁盘目录原样。

### D4. `DirectoryPickerDialog` 可选能力扩展（默认行为不变）

- **Props 扩展**（`src/client/features/media/DirectoryPickerDialog.tsx`）：
  - `call: (action: string, payload?: Record<string, unknown>, signal?: AbortSignal) => Promise<any>`（增加可选第三参，现有传入 2 参或 3 参 `call` 的代码均类型兼容）。
  - 新增可选 `initialPath?: string`、`hideHidden?: boolean`（默认 `undefined`/`false`）。`MediaStudio.tsx`、`SettingsDialog.tsx` 不传新 prop，渲染与行为保持原样。
- **加载与取消**：
  - `initialPathRef = useRef(initialPath)`（只在首次挂载读一次，防止后续 `path` 状态回填导致浏览位置重置）；挂载 effect `void loadInitial()`：首次若 `initialPathRef.current` 存在则先 `load(initialPathRef.current)`，该次非中止失败时再回退 `load(undefined)`（home）并清除首屏错误态，使已移动/删除的旧选目录不会让用户卡在报错页；卸载清理时 `requestId.current++` 并同时 abort `listController.current` 与 `createController.current`。
  - `load(path)`：每次先 `listController.current?.abort()`，新建 `controller` 存入 `listController.current`，调 `call('list_output_directory', path ? { path } : {}, controller.signal)`；`catch` 中若 `controller.signal.aborted || cause?.name === 'AbortError'` 直接 return（不 `setError`、不 `setFailedListing`）；非中止错误用 `pickerErrorText(cause, 'directoryLoadFailed')` 设置 `error` 与 `failedListing`；`finally` 仅在 `id === requestId.current` 时 `setBusy(false)`。
  - `createFolder`：同样使用 `createController` 或共享一个操作 `AbortController` 并把 signal 传给 `call('create_output_directory', { path: listing.path, name }, controller.signal)`（`callBrowse` 会把 signal 透传/合并到 Host 请求，中止时 HTTP fetch 断开；底层 DSH `createDirectory` 本身很快）；catch 忽略 abort 错误；`result.path` 返回后用 `load(result.path)` 进入新文件夹（注意 `load` 会 abort 列表 controller，不要把 `create` 和 `list` 共用一个 controller 导致刚建完就被自己 abort —— **分开两个 ref：`listController` 与 `createController`**）。
  - `choose`：`onSelect` reject 时若 `cause?.name === 'AbortError'` 仅 `setSelecting(false)`（不弹错误），否则 `setError(cause?.message || t('saveFailed'))`。
- **隐藏项过滤与空态**：
  - `visibleEntries = (listing ? (hideHidden ? listing.entries.filter(e => !e.hidden) : listing.entries) : [])`。
  - 列表渲染 `visibleEntries.map(...)`；`!busy && listing && !failedListing && visibleEntries.length === 0` 显示 `t('directoryEmpty')`（避免全是隐藏项时显示「有 0 项但不提示」）；`failedListing` 分支的 `directoryLoadFailed` 提示保留现状条件（`!busy && failedListing`）。
  - 面包屑 `listing.crumbs` 原样渲染不滤 `hidden`（保持祖先可点回去）。
- **错误文案本地化** `pickerErrorText(cause, fallbackKey)`：
  - `code === 'directory-unreadable'` → `t('directoryLoadFailed')`；
  - `code === 'directory-exists'` → `t('directoryExists')`（新增 i18n：zh `'同名文件夹已存在'`，en `'A folder with this name already exists'`）；
  - `code === 'directory-create-failed'` → `t('directoryCreateFailed')`（已有 zh `'文件夹创建失败'` / en `'Failed to create folder'`）；
  - 其余 → `cause?.message || t(fallbackKey)`。
- **`NovelCreateForm` 的 `callBrowse` 调整**：
  - 现 `callBrowse` 只给 `list_output_directory` 用 `browseRequest` controller，其它 action 裸调 `call(action, payload)`。改为签名 `(action, payload, externalSignal?: AbortSignal)`：
    - `if (!browseOpen.current)` 返回 rejected `AbortError`；
    - 对 `list_output_directory` 维持「新请求 abort 上一次 `browseRequest`」单飞语义，并把 `externalSignal` 的 abort 转发到该 controller（若 `externalSignal` 提供）；
    - 对其它 action（`create_output_directory`）新建局部 controller 并转发 `externalSignal`，直接 `call(action, payload, controller.signal)`；
    - `closeBrowse` 维持 `browseRequest.current?.abort()` 与状态清理。这样 `DirectoryPicker` 传来的 `controller.signal` 和 `closeBrowse` 关闭动作双通道都能取消 Host 请求，且 Host 端现在真的把 signal 交给 `capability.list`。

### D5. 小说选目录预检流程与表单门禁（`NovelCreateForm`）

- **状态**：新增 `pathCheck: { status: 'idle' | 'checking' | 'valid' | 'invalid'; message?: string }` 与 `validateSeq = useRef(0)`、`validateAbort = useRef<AbortController | null>(null)`；卸载 effect 里同时 abort `validateAbort.current` 并递增 `validateSeq.current`。
- **预检函数** `runPreflight(targetPath: string, extraNovelId?: string): Promise<{ valid: boolean; message?: string; canonicalPath?: string }>`：
  - 生成序号 `id = ++validateSeq.current`，中止上一个 `validateAbort`，新建 `controller`；本地 `setPathCheck({ status: 'checking' })`（若用户已关闭表单则 `mounted.current` 守卫不 set）。
  - 计算传给 Host 的 `novelId`：模板 `pending` 续作优先用原 `pending` 记录 `novelId`（见 D6，预填时直接随 prop/初始值固定）；普通情况用 `await getNovelCreateReceipt(attempts, targetPath, (title || '').trim(), newNovelId, template?.id).novelId`——复用正式 submit 将用的同一回执 `novelId`，保证「排除自身 `existing`」判断与 submit 完全一致（注意：`getNovelCreateReceipt` 对同一 `(path, title, templateId)` 幂等返回同 `novelId`，不会每次生成新 ID）。
    - 若 `title` 为空时生成的回执与 submit 时填了 title 的回执不同：普通模式下提交时 `novelId` 不同只会影响「是否命中同名 `existing`」，而普通新建本就排除命中别人 `pending` 的目录（重叠检查不依赖 title），因此目录维度结论不变；为避免无意义提前写 `sessionStorage`，实现上也可只在已有本地回执/显式 `novelId` 时传 `novelId`，不传时 Host 按纯目录判定（推荐：**目录预检统一传 `novelId` 仅在有明确续作对象时传**；普通新建不传 `novelId`，Host 对不存在的 `existing` 走全新目录规则，提交时同目录若有残留 `pending` 两边都会判 `conflictKind: 'pending'` 重叠，结论天然一致）。采用此简化规则，最直观且无 sessionStorage 副作用。
  - 调 `call('novel_library_validate_directory', { path: targetPath, ...(extraNovelId ? { novelId: extraNovelId } : {}) }, controller.signal)`；响应回来后仅当 `id === validateSeq.current && !controller.signal.aborted && mounted.current` 时更新：
    - `valid: true` → `setPathCheck({ status: 'valid' })`，返回结果（必要时把 `path` 规范为 `canonicalPath`）；
    - `valid: false` → `setPathCheck({ status: 'invalid', message: result.message || t('novelLibraryCreateFailed') })`；
    - catch 到 abort → 返回 `{ valid: false }` 且不更新状态；非 abort 传输错误 → 若序号仍当前则 `setPathCheck({ status: 'invalid', message: errorMessage(cause, t('novelLibraryCreateFailed')) })`（保守禁用提交，让用户重试选目录或提交由服务端复核——选「提交」时仍由服务端最终判定？为遵守 spec「未通过禁用提交」，传输失败也禁用提交并提供重试按钮/重选目录入口）。
- **原生 `pick()` 接入**：`result.kind === 'native' && result.path` 时 `setPath(result.path)` 后立即 `void runPreflight(result.path)`；`result.cancelled` 或 `kind === 'browse'` 行为不变（进入 browse 时不跑预检）。`pick()` 外层 catch 仍处理 `pick_output_directory` 自身失败。
- **浏览 `onSelect` 接入**（`DirectoryPickerDialog` 与 `InlineDirectoryPicker` 共用）：
  ```ts
  onSelect={async (selected) => {
    if (pendingResumeItem) { setPath(selected); closeBrowse(); return; } // pending 续作目录锁定时不进此分支
    const res = await runPreflight(selected);
    if (!res.valid) throw new Error(res.message || t('novelLibraryCreateFailed')); // DirectoryPicker 就地显示且不关闭
    setPath(res.canonicalPath || selected);
    closeBrowse();
  }}
  ```
  - 同时给 `DirectoryPickerDialog` / `InlineDirectoryPicker` 传 `initialPath={path || undefined}` 与 `hideHidden={true}`，以及 `browseT` 映射保持现有文案（`chooseSaveDirectory` → `novelLibraryChooseFolder` 等）。
  - 若目录在选完后被外部改动导致 submit 时 `create` 失败（TOCTOU）：submit catch 照旧把 `errorMessage` 放进表单 `error` `role="alert"`，并把 `pathCheck` 置为 `invalid`（或重新跑一次 `runPreflight(path)`），保证界面状态一致。
- **表单渲染与门禁**：
  - `pathCheck.status === 'checking'` 显示 `<span className="mc-meta" role="status">正在检查目录…</span>`（新 i18n `novelLibraryFolderChecking`）。
  - `pathCheck.status === 'invalid' && pathCheck.message` 在目录字段下方显示 `<p className="mc-notice error" role="alert">{pathCheck.message}</p>`（若同时有 `error` 字符串则避免重复同文提示）；若 `conflictKind === 'pending'`（在 `pathCheck` 中保存 `code`/`conflictKind`），提示用户可在下方「未完成的创建记录」区直接清理。为支持 `conflictKind` 透传到表单 UI，`pathCheck` 存 `{ status, code?, conflictKind?, message? }`。
  - 提交按钮 `disabled` 条件在原 `!title.trim() || !path || browse || submitting || picking` 基础上加上 `pathCheck.status !== 'valid'`（模板 `pending` 预填路径会在挂载/拿到原 `pending` 项后自动触发一次 `runPreflight(item.path, item.novelId)` 把状态推进到 `valid`；若原目录当前是合法半成品续作，D2 的 `checkScaffold` 干跑会让预检返回 `valid: true`，所以续作不会被误锁）。
  - `submit()` 开头的 guard 同步加上 `pathCheck.status !== 'valid'` 或提交时不再二次阻塞（按钮 disabled 已挡 UI，`submit` 内保留 `path` 非空等校验，并让 `novel_library_create` 的 `confirm: true` 逻辑原样执行）。

### D6. 未完成创建记录 UI 与模板 `pending` 恢复

- **共享内部组件 `PendingCreationsList`**（可放 `src/client/features/narrative/NovelPendingList.tsx`，导出供 `NovelCreateForm` 与 `NovelTemplateLaunch` 复用）：
  - Props：`{ t, call, items: NovelPendingItem[]; onDiscarded: (novelId: string, result: any) => void }`（`NovelPendingItem` 类型放 `novel-library-model.ts`：`{ novelId, title, path, createdAt, templateId?, templateLaunch? }`）。
  - 渲染：`<section className="mc-novel-pending-list">`，标题（新 i18n `novelPendingTitle`：zh「未完成的创建记录」/ en「Unfinished creations」）、说明（`novelPendingHint`：只清除插件未完成登记，绝不删除磁盘文件夹或文件；仅当绑定空间无会话且目录一致时才一并注销该空间登记）、每项一行显示 `title`、`path`（`mc-meta`、可换行）和「放弃未完成记录」按钮（`novelPendingDiscard`）。点击后进入该项内联确认态（`confirmingId` state）：显示「确认放弃？」与「确认放弃」（`mc-btn danger`，调 `discard`）和「取消」按钮，不叠加第三个 Modal。
  - `discard(novelId)`：`busyId` 防重入，调 `call('novel_library_discard_pending', { novelId, confirm: true })`；成功后调 `onDiscarded(novelId, result)` 由父组件刷新列表/状态；失败在区块内显示 `role="alert"` 错误（`errorMessage(cause, t('novelPendingDiscardFailed'))`）并可重试。若返回 `workspaceRemoved: false` 且带 `workspaceKeptReason` 非 `'not_found'`，`onDiscarded` 后可显示一条 `mc-meta` 提示（如「已清除未完成登记；对应 DSH 空间因含会话或目录不符已保留」）——简洁告知即可。
- **「创建小说」对话框（blank 模式）集成**：
  - 在 `NovelCreateForm` `mode === 'blank'`（或 `NovelCreateDialog`）挂载时拉取一次 `call('novel_library_pending', undefined, signal)`（`catch` 静默置空数组，绝不影响创建表单可用性；`mounted` 守卫）。
  - 当 `pendingItems.length > 0` 时在表单 `.mc-modal-body` 字段下方渲染 `PendingCreationsList`；`onDiscarded` 从 `pendingItems` 移除对应项，且若当前 `path` 非空则重新 `runPreflight(path)`（例如用户清理了刚才撞重叠的目录，预检立即转绿）。
  - **不在 `NovelLibrary` 主书架挂载时自动拉取**，因此主书架作品网格 `.mc-novel-library-grid` 和「无作品只有创建卡」的外观完全不变；只有打开「创建小说」对话框才发 `novel_library_pending`。
- **模板 `NovelTemplateLaunch` 与 `NovelCreateForm`（template 模式）集成**：
  - `NovelTemplateLaunch` 的 `State`：
    - `empty` 分支已有 `pending: boolean`；当 `pending === true` 时，增加一个 effect（或在进入 `empty` 且 `pending` 分支的查询流程里）拉取 `novel_library_pending` 并过滤 `item.templateId === templateId` 存为 `pendingItems: NovelPendingItem[] | null`（`null` 表示加载中，失败给空数组并允许 `recheck`）。
    - 渲染 `state.kind === 'empty' && state.pending` 分支时：
      - `pendingItems === null` → 显示加载中提示；
      - `pendingItems` 已就绪 → 传给 `NovelCreateForm`（新可选 prop `pendingItems`）渲染。`NovelCreateForm` 在 `inline && pending` 下若 `pendingItems.length >= 1`，取第一条 `target = pendingItems[0]`，用 `useState(() => target?.title ?? '')`、`useState(() => target?.path ?? '')` 初始化 `title` 和 `path`（`NovelTemplateLaunch` 保证 `pendingItems` 就绪后才挂载 `NovelCreateForm`，或用 `key` 绑定 `target.novelId` 确保换目标时重置 state）。
      - 此时 `title` input 设 `readOnly={pending}`（样式保持可读）、不渲染「选择文件夹」按钮（或替换为只读 `<output className="mc-novel-library-path">{path}</output>` 和说明 `novelTemplateRetryOriginal`），挂载后 effect 自动执行 `runPreflight(path, target.novelId)`（D5 中 `resumePending` 对应的预检规则走 D2 的 `existing.workspaceId`/`checkScaffold` 或 `!workspaceId` 分支，能通过校验置 `pathCheck.status = 'valid'`）。用户在表单外/上方看到明确的原书名和原目录（不再盲猜）。
      - 在「继续」主提交按钮旁渲染「放弃并重新创建」按钮（`novelTemplateDiscardAndRestart`，`type="button"`）：点击展开内联确认（提示保留磁盘文件）→ 确认后调 `novel_library_discard_pending { novelId: target.novelId, confirm: true }` → 成功后调用 `props.onRecheck()`（`NovelTemplateLaunch.recheck` 重新查 `novel_template_target`：若已无该模板其它 pending，`state` 变为 `{ kind: 'empty', pending: false }`，`NovelTemplateLaunch` 正常渲染全新空白 `NovelCreateForm`（不传 `pendingItems` 或传空数组），书名和目录自由填写）。若放弃后仍有剩余 pending 导致再次返回 `pending: true`，页面自动展示下一条未完成记录供继续处理，用户始终可控。
    - `NovelTemplateLaunch` 的 `state.kind === 'error'` 分支：
      - `State` 的 `error` 变体扩展 `{ kind: 'error'; message: string; code?: string }`（catch 时读取 `(cause as { code?: string })?.code`）。
      - 当 `code === 'novel_template_initialization_pending'` 时，额外拉取 `novel_library_pending` 过滤 `templateId === template.id` 并用 `PendingCreationsList` 展示可清理列表，每项/清理完成后触发 `recheck()`；不再只显示一个会无限重复同一错误的「重试」按钮（`recheck` 按钮本身仍可保留用于外部状态变化后的手动刷新，旁边明确列出清理入口）。
  - `NovelCreateForm` submit catch 中：保留现有 4 个 template code 设置 `canRecheck(true)` 的逻辑，并把 `novel_template_resume_mismatch` 与 `novel_template_initialization_pending` 也纳入恢复处理（`novel_template_initialization_pending` 已在列表中；`novel_template_resume_mismatch` 时若是 `pending` 模式提示可「填入原值重试」（把 `title`/`path` 重置回 `target.title`/`target.path`）或「放弃并重新创建」，若是非 `pending` 提交遇到模板初始化冲突则给出返回/重查入口）。
  - 兼容性：`templateTarget` 的 HTTP 响应形状完全不改（仍 `{ state: 'empty', pending: true }`），因此 `novel-library.test.mjs:315/348/376` 的 `deepEqual` 不受影响；`resumePending` 匹配逻辑（按 `templateLaunch`、`templateId`、`title`、realpath `path`、`rootId`）完全不改，安全不变量保留。注意 `NovelCreateForm` 原 `submit` 中 `getNovelCreateReceipt` 在本地回执丢失时生成新 UUID，`resumePending` 分支 Host 用 `matched[0].novelId` 覆盖并恢复原 ID（既有逻辑，测试 line 507-538 已验证），保持不变。
- **备选方案权衡**：
  - *把 `title`/`path` 直接加进 `templateTarget` 返回体*：改动现有返回契约，破坏多个 `deepEqual` 测试，且扩大了模板目标接口职责；用独立只读 `novel_library_pending` 附加查询更干净、向后兼容。
  - *用三层 Modal 弹确认放弃*：在创建 Modal → 浏览/模板面板之上再叠 Modal 容易造成焦点归还目标不可见；内联二次确认按钮组零嵌套弹窗、键盘可达且在 jsdom 测试中稳定可测。

### D7. 作品卡删除按钮与确认弹窗对齐实现

- **`NovelLibrary.tsx` 按钮**：
  - 删除 `import { TrashIcon } from '../../ui/Icons.tsx';`（全仓 grep 已确认 `TrashIcon` 仅此处使用；`Icons.tsx` 中的导出保留不动，避免无关破坏）。
  - 替换按钮为：
    ```tsx
    <button type="button" className="mc-tile-remove" onClick={(event) => { event.currentTarget.focus(); onDelete(); }}
      aria-label={formatNovelText(t('novelLibraryDeleteFor'), { title: work.title })} title={t('delete')}>
      ×
    </button>
    ```
    - `disabled` **不加**（`available: false` 的作品卡也必须能移除登记，保持现有行为与测试 line 875）。
    - 与 `.mc-novel-library-open` 是同级兄弟节点，点击不会触发 `onOpen`。
- **`novel-library.css` 清理与显现规则**：
  - 删除 `.mc-novel-library-delete`、`.mc-novel-library-delete:hover`、`.mc-novel-library-delete:focus-visible`、`@media (hover: hover)...` 中针对它的规则，以及 reduced-motion 块里 `.mc-novel-library-delete` 引用（`.mc-novel-library-card` 的 transition/reduced-motion 保留）。
  - 新增（确保小说卡片 hover/focus-within 命中 `mc-tile-remove` 显现）：
    ```css
    .mc-novel-library-card:hover .mc-tile-remove,
    .mc-novel-library-card:focus-within .mc-tile-remove { opacity: 1; }
    @media (hover: none) {
      .mc-novel-library-card .mc-tile-remove { opacity: 1; }
    }
    ```
  - 基础外观（24×24、圆形、`top: 9px; left: 9px`、半透明背景、`×` 字号与行高、`opacity: 0` 默认）直接继承 `style.css` 的 `.mc-tile-remove`（`style.css` 经 `ConsoleShell` 全局加载，且测试 bundle 加载入口也会执行该 import）。如检查发现独立挂载场景未加载 `style.css`，再在 `novel-library.css` 内补齐选择器样式——实施时用 `client-contract`/`novel-library-client` DOM 断言 class 与文本，真机目视核对位置。
- **`NovelDeleteDialog.tsx` 重写结构（逻辑保留）**：
  - 改用 `import { Modal } from '../../ui/Modal.tsx'`（替代 `NovelLibraryDialog`）；保留 `busy`、`error`、`writing` ref、`mounted` ref、`confirm` 函数（`novel_library_delete` `{ novelId: work.novelId, confirm: true }`、校验 `result?.novelId === work.novelId`、失败 `errorMessage`）。
  - JSX 结构（对齐 `MediaStudio.tsx:84-94` 的 `RemoveWorksDialog`）：
    - `<Modal className="mc-confirm-modal" label={title} dismissOnBackdrop={!busy} onClose={() => { if (!busy) onClose(); }}>`，其中 `title = t('removeRecordTitle')`（zh「删除记录」/ en「Delete Record」）。
    - `<div className="mc-modal-head"><span>{title}</span></div>`（**无**头部「关闭」按钮）。
    - `<div className="mc-modal-body">`：内含书名 `<strong className="mc-novel-delete-title">{work.title}</strong>` 与三条 `mc-hint` 范围说明——沿用 `novelLibraryDeleteScope`（仅移除书架登记，目录/文件/DSH 空间/会话不删）、`novelLibraryDeleteCleans`（清理登记、封面、模板关联）、`novelLibraryDeleteKeepFolder`（目录不再为空不能直接复用）文案（样式类从 `mc-meta` 改为与图片/视频正文一致的 `mc-hint`，或首条用 `mc-hint` 其余保持可读——统一用 `mc-hint` 最贴合图片/视频风格）；`error` 仍用 `<div role="alert" className="mc-notice error">{error}</div>`（`mc-modal-body` 自带 `gap: 12px` 间距，测试 query `[role="alert"]` 兼容）。
    - `<div className="mc-modal-foot">` 直接两个按钮（不包 `.mc-row`）：
      - `<button type="button" className="mc-btn" disabled={busy} onClick={onClose}>{t('cancel')}</button>`
      - `<button type="button" className="mc-btn danger" disabled={busy} aria-busy={busy} onClick={() => void confirm()}>{t(busy ? 'novelLibraryDeleting' : error ? 'retry' : 'removeRecordConfirm')}</button>`
  - 交互结果核对：
    - 取消 / Escape / 遮罩点击：非 busy 时走 `onClose`（`setModal(null)`），`novel_library_delete` 零请求；`dismissOnBackdrop={!busy}` 且 `onClose` 内 `if (!busy)` 双保险。Escape 时 `useDialogFocus` 调 `Modal` 传入的 `onClose` 包装函数，busy 时 no-op。
    - 成功后 `onDeleted`：`NovelLibrary.tsx` 现有回调（`setWorks` 过滤该 `novelId`、`setSavedCovers` 清理、`setAnnouncement` 播报、`close()`、`headingRef.current?.focus()`、`refresh()`）原样保留。关闭后 `Modal` 的 focus 清理因 `previous`（`×` 按钮）已随卡片卸载而 `isConnected === false` 不会抢回焦点，焦点保持在 `h1`。
    - 失败与 `novel_delete_run_active` 拒绝：弹窗保留、`role="alert"` 显示 Host 返回的 `message`、确认按钮变 `retry`（英文 `'Retry'` 与现有测试一致）、取消按钮可点关闭。
- **i18n 新增键汇总**（均加到 `src/client/i18n.ts` 的 zh 与 en 两块）：
  - `directoryExists`（目录同名已存在提示）
  - `novelLibraryFolderChecking`（正在检查目录…）
  - `novelPendingTitle`、`novelPendingHint`、`novelPendingDiscard`、`novelPendingConfirmDiscard`、`novelPendingDiscardFailed`、`novelPendingWorkspaceKept`（有会话/目录不符未注销空间的提示）
  - `novelTemplateDiscardAndRestart`（放弃并重新创建）、`novelTemplateUseOriginal`（填入原书名和原目录）等少量辅助文案；复用已有 `novelLibraryDeleteFor`、`novelLibraryDeleteScope`、`novelLibraryDeleteCleans`、`novelLibraryDeleteKeepFolder`、`novelLibraryDeleting`、`removeRecordTitle`、`removeRecordConfirm`、`delete`、`cancel`、`retry`。

## Risks / Trade-offs

- **[DSH 0.2.x 的 `environments` API 形态与 0.4.0 不完全一致]** → 以 `environments.mainDirectory` 为第一来源，`environments.get` 资源数组及实体 `path`/`cwd` 依次回退，并保留全部错误码分支测试；本机以 `0.4.0-rc.1` 实测为验收准绳，`engines.dsh` 范围不擅自收窄。
- **[`WorkspaceEntity.sessionIds` 只统计已建 header 索引的会话，极端时序下新会话正在落盘未入索引]** → `discardPending` 只针对 `stage: 'pending'` 条目（此类作品从未上架、客户端从未拿到可开会的 `novelId` 成功响应；唯一可能开会话的是上一次部分成功后用户手动在 DSH 空间建的会话）。为更保守，`sessionIds` 为空才注销 DSH 空间；其余一律 `workspaceRemoved: false` 保留空间，不删会话日志、不删目录。
- **[预检通过到正式提交之间目录被外部改动（TOCTOU）]** → 预检只是 UI 提示层；`novel_library_create` 在 `mutation` 串行队列内用同一 `checkCreateTarget` 与骨架回执机制原子复核，任何外部插入文件仍会被 `isEmpty`/`checkScaffold` 拒绝且不覆盖。
- **[忽略 `.DS_Store` 后目录看似「非空有 `.DS_Store`」引发用户疑惑]** → 预检和创建文案仍表述「专用空文件夹」；`.DS_Store` 是 macOS Finder 自动生成且对用户不可见的元数据，忽略它正是消除「明明是空文件夹却说非空/骨架归属异常」的误报。
- **[新预检/查询 action 触发旧客户端测试 `Unexpected action` 失败]** → 在 `novel-library-client.test.mjs` 的 `mount` 默认 handler 表显式加入 `novel_library_pending`（默认 `{ ok: true, pending: [] }`）与 `novel_library_validate_directory`（默认按 mock 路径返回 `valid: true`），并在专门测试新预检/清理行为的用例里用 `routes` 覆盖默认值；媒体保存/设置调用 `DirectoryPickerDialog` 不传新 prop 且有 `client-contract.test.mjs` 回归验证。
- **[`mc-tile-remove` 桌面默认 `opacity: 0` 导致部分用户不知道有删除入口]** → 这正是图片/视频现有卡片的交互契约（用户明确要求与其一致）；同时保证 `:focus-within`/`:focus-visible` 键盘可达显现与触屏常显，`title` 与 `aria-label` 完整，满足可发现性与可达性平衡。
- **[`discardPending` 先注销 DSH 空间再 `publish` 插件登记，若 `publish` 磁盘写失败]** → 结果是「无会话空壳空间已注销 + 插件 `pending` 仍在且指向已不存在的 `workspaceId`」；再次调用 `discardPending` 时 `wsRegistry.get` 返回 `undefined`（`workspaceKeptReason: 'not_found'`），会直接移除插件 `pending` 成功收敛，无需手工修复。反向顺序（先 `publish` 后注销空间）若注销失败则会留下「插件记录已删但 DSH 空间残留占用目录」的更大问题，故明确选前者。

## Migration Plan

1. **实施顺序**（须用户明确批准本 OpenSpec change 后才开始）：
   - 阶段 A（Host 核心 + 测试 mock 对齐）：改 `library.ts`（`workspaceMainPath`、`verify`、`checkCreateTarget`/`validateDirectory`、`.DS_Store` 忽略、`pendingList`/`discardPending`）与 `api.ts`（新 action + signal 透传）+ `host-client.ts`（只读集合与 `details` 透传）；同步改 `novel-library.test.mjs`、`novel-host-contract.test.mjs`、`novel-script-pipeline.test.mjs`、`host-contract.test.mjs` 的空间 mock 为新契约（`get` 返回无 `.path` 的真实实体形态），先跑 Host 测试确认全绿且包含 `new1`/`new2` 场景回归用例。
   - 阶段 B（目录选择器与小说创建/模板恢复 UI）：改 `DirectoryPickerDialog.tsx`、`NovelCreateForm.tsx`、`NovelCreateDialog.tsx`（如需透传 props）、新增 `NovelPendingList.tsx`、`NovelTemplateLaunch.tsx`、`novel-library-model.ts`、`i18n.ts`、`novel-library.css` 中相关样式；更新 `novel-library-client.test.mjs` 的 `mount` 默认 handler 与新增预检/清理/模板恢复用例。
   - 阶段 C（作品卡删除按钮与弹窗）：改 `NovelLibrary.tsx`、`NovelDeleteDialog.tsx`、`novel-library.css` 清理死样式；更新删除相关客户端测试（按钮 `×`/`mc-tile-remove` 断言 + 原取消/失败重试/焦点/最后一卡测试）。
   - 阶段 D（发版与构建产物，按根 `AGENTS.md` 4.1）：
     - `MyCreatorPlugin/package.json` 的 `version` 从 `0.17.1` 按修复升 PATCH 到 `0.17.2`（实施时若工作区已有其它已批准未提交的 bump，以届时最新版本顺延 PATCH）；同步 `package-lock.json` 顶层 `version` 与 `packages[""].version`。
     - 检查 `docs/dsh-market-submission.md` 及插件 README/发布说明是否写有当前版本引用，如有则同步。
     - 逐一核对 `Star500Plugin` 等其它插件：本次不改共享 DSH 基线、`engines.dsh` 或共享 `libs/`（`libs/ui/focus.ts` 只读不改），其它插件未受影响，**不 bump** 其它插件。
     - 在 `MyCreatorPlugin/` 目录内执行 `npm run build` 生成 `lib/`（以及 `package-lock.json` 一致性确认），再运行 `npm run verify` 与仓库根 4.1 版本扫描脚本。
     - 不执行 `git commit` / `git push`（除非用户另行明确要求）。
2. **本机存量数据迁移（自动 + 用户一键操作，无手工改文件）**：
   - `library-v2.json` 格式不变，升级包无需写迁移脚本。
   - 用户升级到修复版后：对 `new1`、`new2` 这类「有 `workspaceId`、目录仍空、`receipts` 为空」的记录：
     - 若用户仍想要原目录：打开「创建小说」对话框，在「未完成的创建记录」区点「放弃」并确认 → 插件清除两条 `pending`，同时注销 `03142c53...`、`6ec8206f...` 两个 `sessionIds` 为空的孤儿 DSH 空间（DSH 保留 `/Volumes/my/视频制作/new1`、`new2` 空目录不动）→ 重新选该空目录建书即可一次成功。
     - 若某条 `pending` 的目录已被用户删空后重建（inode 变了）：放弃逻辑中主目录匹配按路径字符串相等或 realpath 相等即可判定（路径字符串相同即匹配，`entry.path` 与空间 mainDirectory 字符串相同），只要空间 `sessionIds` 为空仍安全注销；若不匹配也只清插件记录保留空间。
3. **回滚策略**：
   - 回滚插件版本只需恢复旧 `package.json` 版本号与旧 `lib/` 构建产物，无需回写 `library-v2.json`（新逻辑没有写入任何旧版不认识的字段，`version: 2` 不变）。
   - 已由 `discardPending` 注销的空壳 DSH 空间是无会话孤儿空间，回滚不需要也不应恢复它们；磁盘上的小说目录和文件自始至终未被删除，天然可回滚。

## Verification Plan（分阶段验收）

- **阶段 1：自动化与静态检查（必须全绿，不跳过 `check:build`）**
  - 在 `MyCreatorPlugin/` 执行 `npm run typecheck`、`npm run build`、`npm run check:build`、`npm run check:bundle`、`npm test`（或整体 `npm run verify`）。
  - 关键新增/更新测试点：
    - `verify` 对无 `.path`、带 `defaultEnvironmentId` 的真实实体结构通过；`.path` 干扰字段被忽略；空间改指报 `novel_workspace_mismatch`、空间/环境缺失报 `novel_workspace_missing`；`controller.create` 别名路径 realpath 相等通过。
    - `novel-library.test.mjs` 中所有原先因 mock 宽松而隐藏的创建路径在严格实体 mock 下真正落盘骨架成功。
    - `create` 检查顺序：非空 + 已占用报 `novel_directory_not_empty`；与 `ready` / `pending` 重叠分别带 `conflictKind: 'work' | 'pending'` 与可辨识 message；仅含 `.DS_Store`（含骨架中途新增）可成功且 `.DS_Store` 保留；`.active-book` 仍报非空。
    - `validateDirectory` 零副作用、合法/各类非法 code 与 `conflictKind` 返回、半成品回执续作不误报非空。
    - `discardPending` 三类路径（空会话匹配空间→注销并 `workspaceRemoved: true` 且目录保留；有会话/路径不符/不支持 delete→`workspaceRemoved: false` 不注销；未 confirm / `ready` 目标→拒绝零改动；`wsRegistry.delete` 抛错→`novel_pending_discard_failed` 且插件记录保留可重试）。
    - 路由层 `pick_output_directory`/`list_output_directory` 收到与 `request.signal` 一致的 signal（mock 中捕获 signal 引用断言 `signal === request.signal` 或触发 `AbortController` 验证底层 signal.aborted）。
    - 客户端：原生/浏览无效目录预检门禁（浏览不关闭就地报错、原生禁用提交、改选合法目录后放行）、重开浏览从 `path` 开始且过滤隐藏项、AbortError 不显示错误、创建对话框 `pending` 清理后预检刷新、模板 `pending` 展示原书名原目录一键续作（原 ID 恢复）、模板多 pending 错误页逐项放弃、作品卡 `×`/`mc-tile-remove` 渲染与确认弹窗无头部关闭按钮、取消/Escape/遮罩零请求、busy 防重、失败 `retry`、成功后仅移除该卡且焦点到 `h1`。
    - 媒体保存目录选择（`client-contract.test.mjs` 相关用例）与设置保存目录流程无回归。
- **阶段 2：构建产物与发版一致性**
  - 运行根 `AGENTS.md` 4.1 第 6 条版本扫描脚本：确认只有 `MyCreatorPlugin` 版本递增且 `package.json`/`package-lock.json` 两处一致，`engines.dsh` 未漂移；`git diff` 确认 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 零改动。
  - 运行 `openspec validate fix-mycreator-novel-folder-and-delete --strict` 与 `openspec validate --all --strict`（或确认全量失败项均为本次之前就存在的在途 change，本 change 自身 `--strict` 必过）。
- **阶段 3：DSH 桌面真机联调（以实测为准，不用「模型说通过」代替）**
  - 重新安装/链接插件到 DSH 桌面 profile 并重启 Host 后：
    1. 打开「小说 → 我的作品 → 创建小说」，确认能看到 `new1`/`new2` 未完成记录并清理；清理后在 DSH 空间列表确认对应空壳空间已移除而文件夹仍在。
    2. 在 `/Volumes/my/视频制作/` 下新建专用空目录建一本空白小说：应一次创建成功、骨架生成、书架出现可用卡（`0 章 · 0 字`），能正常进入工作台和阅读；刷新/重进书架仍 `available`。
    3. 原生目录选择器取消、浏览选择器选到非空目录（如 `/Volumes/my/视频制作` 根目录）验证错误提示与禁用提交；含 `.DS_Store` 空目录实测可建书；重开浏览验证停留在上次目录且不显示 `.git`。
    4. 对一个已有书的作品卡核对 `×` 按钮位置/悬停显现/触屏表现与确认弹窗与图片/视频卡片一致；取消零变化，确认移除后书架少一张卡而磁盘目录、DSH 空间和会话仍在；在作品有未完成运行时尝试移除确认被拦截且原因可读。
