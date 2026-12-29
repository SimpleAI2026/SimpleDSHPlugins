# Proposal

## Why

MyCreator 小说在真实 DSH 桌面上「选目录 → 确认创建」几乎必然失败：Host 用 `wsRegistry.get(id).path` 校验空间目录，但本机 DSH `0.4.0-rc.1` 的 `WorkspaceEntity` 根本没有 `.path`（主目录在 `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`）。创建因此在空间已注册、`pending` 意图已落盘后抛 `novel_workspace_mismatch`，留下书架上不可见、也不可删除的 `stage: 'pending'` 记录与空壳 DSH 空间；用户换目录或重选原目录时随即撞上 `novel_directory_overlap`（「选择的文件夹与已登记或创建中的小说目录重叠，请另选专用空文件夹。」）或 `novel_workspace_occupied`。同时目录选择器还存在误选非空/重叠目录无即时反馈、浏览起点每次回到 home、隐藏目录无过滤、Host 丢弃取消信号、模板未完成确认因无法得知原书名/原目录而死锁等问题；作品卡删除按钮的图标与确认弹窗结构也和图片/视频不一致。

### 已核实事实与待核实项

- **已从本机运行时源码与真实落盘数据核实**（DSH 桌面 `0.4.0-rc.1`，`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar`）：
  - `workspaceRegistry.get(id)` 返回 `WorkspaceEntity`，仅有 `id`、`defaultEnvironmentId`、`title`、`createdAt`、`updatedAt`、`sessionIds` 等，无 `.path`；`this.environments = this.environmentRecords` 公开挂载，`environments.mainDirectory(defaultEnvironmentId)` 返回 `environment.resources[0].path`；`workspaceRegistry.create` 经 `fs.promises.realpath` 归一化目录；`workspaceRegistry.delete(id)` 只删除空间与环境登记、保留目录和会话日志。
  - `workspaceController.create({ path })` 返回 `{ workspace: workspaceView(...), created }`，其中 `workspaceView` 含 `workspaceId` 与 `path`（本机 `new1`、`new2` 两条 `pending` 记录 `hasWorkspaceId: true`、`receiptCount: 0`，对应空目录和 `sessionIds: []` 的孤儿空间，直接印证失败点在第 599 行 `verify`）。
  - `BrowseDirectoryPicker`（`kind: 'browse'`）：`list(path, signal)` 返回 `{ path, home, crumbs, entries, truncated }`，`entries` 为 `{ name, path, hidden: name.startsWith('.') }` 并注释「The client owns whether hidden rows show」；`createDirectory(path, name)` 抛带 `code` 的 `DirectoryPickerError`（`directory-unreadable` / `directory-exists` / `directory-create-failed`）；native `pick(signal)` 返回 `string | null`，支持 `AbortSignal` 取消。
  - 本机 `/Users/linkxzhou/.dsh/plugins/dsh-mycreator-plugin/media-profiles/.../novels/library-v2.json` 现存两条此类卡死 `pending` 记录（`new1`、`new2`）。
  - `/api/mycreator` 经 `connection.fetch.register` 注册，仅放行已认证 owner Peer（`register.ts` 注释及 `host-contract.test.mjs` 鉴权测试证实）。
- **单元/契约测试为何漏检**：`test/novel-library.test.mjs`、`test/novel-host-contract.test.mjs` 等 mock 的 `workspaceRegistry.get` 返回了真实实体没有的 `{ id, path, sessionIds }`，使测试全绿而真机必败。
- **待实施时核实**：旧版 DSH `0.2.x` 的 `workspaceRegistry.environments` 暴露形态未在本机留档中直接取证；实现以 `environments.mainDirectory` 为主，保留 `environments.get` 与实体 `path`/`cwd` 的防御性回退，不改动 `engines.dsh` 范围。修复后的桌面端真机联调（含原生选择器取消、Finder `.DS_Store` 场景）需按 AGENTS.md 以实测为准。

## What Changes

- **修正空间主目录解析与校验（根因）**：新增统一的空间主目录读取逻辑（优先 `workspaceRegistry.environments.mainDirectory(workspace.defaultEnvironmentId)`，回退 `environments.get` 目录资源及实体 `path`/`cwd`），两侧均经 `realpath` 归一化后比较；区分空间不存在/环境缺失与目录不一致。同步修正 `controller.create` 返回路径的归一化比较，并把单元/契约测试 mock 改为贴近真实 `WorkspaceEntity` + `environments` 结构。
- **消除卡死 `pending` 记录与目录重叠误报/误导**：
  - 重叠保护继续严格覆盖已发布作品（`ready`）和插件私有存储目录；对未完成 `pending` 记录给出可辨识的错误说明（区分「与已登记作品重叠」与「与未完成创建记录重叠」并指明相关目录/书名）。
  - 调整新建前置检查顺序为：目录存在/可写 → 重叠检查 → 非空检查（忽略 macOS Finder 的 `.DS_Store`，其余文件与隐藏文件如 `.active-book` 仍算非空）→ DSH 空间占用检查，全部在产生副作用前完成；`checkScaffold` 同样忽略 `.DS_Store`（不创建、不修改、不删除它），避免 Finder 写入元数据导致 `novel_creation_ownership_unknown`。
  - 新增 owner-only Host 接口：查询未完成 `pending` 摘要（`novel_library_pending`）、目录可用性预检（`novel_library_validate_directory`，与 `create` 共用同一检查逻辑，返回结构化 `valid`/`code`/`message`/`conflictKind`）、放弃指定 `pending` 记录（`novel_library_discard_pending`，必须 `confirm: true`；只移除插件 `pending` 登记与关联 `templateTargets`，并在确认其绑定空间主目录一致且 `sessionIds` 为空时注销该 DSH 空间登记；绝不删除磁盘目录/文件/会话，绝不触碰 `ready` 作品）。宿主路由仍执行 `create` 原子复核。
- **改进小说选目录交互与模板未完成恢复**：
  - `pick_output_directory`、`list_output_directory` 把 `request.signal` 传给 `capability.pick` / `capability.list`；`DirectoryPickerDialog`/`InlineDirectoryPicker` 支持可选 `initialPath`、`hideHidden` 与错误本地化（不改变媒体保存、设置页等现有默认行为），取消/中止不显示为错误。
  - 小说选择目录时：原生或应用内浏览选定后立即调用预检——浏览选择器在目录不可用时保持打开并就地显示原因（利用现有 `onSelect` reject 契约），原生选定后把候选路径、检查中/通过/失败状态显示在表单内，未通过预检或检查中时禁用「确认创建」；浏览起点默认取当前已选目录（未选时回退 home）；隐藏目录不进入可选子目录列表（面包屑保留完整路径层级）；「创建小说」面板提供未完成创建记录的查看与确认清理入口。
  - 模板 `pending` 不再让用户盲猜原书名/原目录：展示未完成的原书名与原目录并预填，提供「按原书名和原目录继续」与「放弃未完成创建并重新选择（确认清理后重新检查模板目标）」两条明确出路；保留模板目标幂等关联与 `resumePending` 服务端恢复语义。
- **小说作品卡删除按钮对齐图片/视频**：
  - 按钮改用与图片/视频一致的 `mc-tile-remove` 圆形半透明徽标和 `×` 字符（封面左上角、`title` 用 `delete` 文案，桌面悬停/聚焦显现、触屏常显），保留含书名上下文的无障碍名称（`novelLibraryDeleteFor`），替换原右上角 `TrashIcon` 方框按钮并清理对应死样式。
  - 点击后弹出与图片/视频 `RemoveWorksDialog` 同构的确认弹窗：直接使用共享 `Modal`（`mc-confirm-modal`）、头部仅标题（`removeRecordTitle`「删除记录」，无额外头部「关闭」按钮）、正文用 `mc-hint` 说明移除范围与保留本地文件/空间/会话（含书名）、底栏 `.mc-modal-foot` 直接放「取消」（`cancel`）与危险色「确认移除」（`removeRecordConfirm`）两按钮；支持取消/Escape/遮罩关闭且零请求，删除中禁止关闭与重复提交，失败在弹窗内 `role="alert"` 展示原因并可重试（重试按钮文案 `retry`），成功后仅移除该作品卡、播报并复位焦点到书架标题。后端仍调用 `novel_library_delete`（`confirm: true`），只删登记/封面/模板关联并保留目录、空间与会话、保留进行中运行拦截。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `mycreator-novel-library`（基线在进行中 change `add-mycreator-novel-library`，尚未归档到 `openspec/specs/`）：本 delta 只追加 `ADDED Requirements`，不改写任何进行中 change 的 Requirement 文本。若本 change 先于旧 change 归档，归档时以新 Requirement 标题独立合并，不覆盖旧条目。

## Non-Goals（明确不做）

- 不自动认领来源不明的既有 DSH 空间，不删除用户小说目录、正文、骨架文件、DSH 会话日志，不改动 `ready` 作品的重叠保护、活跃运行删除拦截或「移除不删目录」边界。
- 除 `.DS_Store` 外不把其它点文件（如 `.active-book`、`.git`）视为空目录，不在小说骨架中生成或管理 `.DS_Store`。
- 不改变图片/视频卡片与 `RemoveWorksDialog` 自身行为，不改变 `MediaStudio`/`SettingsDialog` 调用 `DirectoryPickerDialog` 的默认行为（新参数均为可选且默认保持现状）。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`，不改动 `thirdparty/` 既有留档，不新增外部依赖，不内嵌重型运行时；未批准前不写插件业务源码、不 `git commit`/`push`。

## Impact

- **Host**：`MyCreatorPlugin/src/host/novel/library.ts`（空间主目录读取、`verify`、目录预检、`.DS_Store` 忽略、`pending` 列表与安全放弃、`create` 检查顺序与错误区分、返回接口方法扩展）、`MyCreatorPlugin/src/host/routes/api.ts`（新 action 分发、`pick_output_directory`/`list_output_directory` 透传 `request.signal`）、`src/host/index.ts`（如有依赖注入微调；不改 `engines.dsh`）。
- **Client**：`src/client/api/host-client.ts`（`novel_library_pending`、`novel_library_validate_directory` 加入只读重试集合；错误透传可选 `details`）、`src/client/features/media/DirectoryPickerDialog.tsx`（可选 `initialPath`/`hideHidden`/signal 传递/错误映射与 `directoryExists` 等新 i18n 文案）、`src/client/features/narrative/` 下 `NovelCreateForm.tsx`、`NovelCreateDialog.tsx`、`NovelTemplateLaunch.tsx`、`NovelLibrary.tsx`、`NovelDeleteDialog.tsx`、`novel-library.css`、`novel-library-model.ts`、`src/client/i18n.ts`（中英双语新文案）。
- **测试与发布物**：更新 `test/novel-library.test.mjs`、`test/novel-host-contract.test.mjs`、`test/novel-script-pipeline.test.mjs`、`test/host-contract.test.mjs` 中 `workspaceRegistry` mock 为真实实体 + `environments` 形态；更新 `test/novel-library-client.test.mjs` 与新交互/删除弹窗断言，必要时补充 `test/client-contract.test.mjs`。按根目录 `AGENTS.md` 4.1：修改 `MyCreatorPlugin` 发布内容时 bump `package.json` PATCH 版本（修复为主）并同步 `package-lock.json` 两处版本与 `lib/` 构建产物、发布文档版本引用；不无故 bump 其它未改动插件。
- **本机存量数据**：用户当前两条卡死的 `new1`、`new2` `pending` 记录在升级后可通过新提供的「未完成创建」清理入口安全清除（保留磁盘空文件夹；注销其无会话孤儿空间登记），随后可正常选目录建书；不需要手工编辑 `library-v2.json`。
