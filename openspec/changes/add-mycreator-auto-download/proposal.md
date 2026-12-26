# Proposal

## Why

控制台生成的图片和视频现在只在「我的作品」里以链接形式展示（远程地址或 Host 内部缓存），要落盘必须逐个点「保存到本地」并选择目录。创作台没有"生成后自动保存"的开关，也没有地方配置保存目录；作品一多容易漏存，关闭控制台后才完成的作品更不会落盘。

## What Changes

- **设置弹窗新增「作品保存」区域**
  - 「自动保存生成结果」开关，默认开启；关闭后生成结果只留在作品列表，由用户手动保存。
  - 「保存目录」：可选择目录，也可恢复默认；未配置时展示插件现有默认产物目录的解析路径（当前工作区下的 `mycreator-output`，无工作区时为插件状态目录下的 `output`）。
  - 开关与目录写入插件配置（新增 `autoSaveEnabled`，默认 `true`；目录复用现有 `outputDir`），沿用现有 `config` 动作保存。

- **控制台生成的图片/视频由 Host 后台自动保存**
  - 提交被受理后，Host 为该提交启动后台等待；任务成功且开关开启时，把全部产物保存到生效目录，并把结果（已保存 / 失败及原因）记入提交记录。
  - 后台等待不依赖控制台是否打开；插件启动时为仍在进行中的控制台提交恢复等待；同一提交的并发保存合并为一次。
  - 自动保存失败不改变生成结果，也不自动重试；失败原因回传给作品卡片。

- **「我的作品」的「保存到本地」按钮按保存状态显示**
  - 已保存到本地的作品（自动保存或手动保存）不再显示「保存到本地」按钮；未保存的作品（历史作品、自动保存进行中或失败、开关关闭时的全部作品）仍显示按钮。
  - 作品卡片与详情弹窗显示保存状态：正在自动保存、已保存（含目录）、自动保存失败（含原因）。
  - 按钮文案保持「保存到本地」，手动保存流程（选择目录 → 保存 → 打开目录）不变。

## Capabilities

### New Capabilities

- `mycreator-media-auto-download`：控制台生成结果的自动保存开关与目录、Host 后台等待与保存、保存状态回传，以及「保存到本地」按钮的显示规则。

### Modified Capabilities

- `mycreator-settings-panel`（基线在进行中 change `polish-mycreator-settings-model-picker` 与 `add-mycreator-ai-model-settings`，尚未归档到 `openspec/specs/`）：追加「作品保存」区域的要求。
- 本 change 只追加 `ADDED Requirements`，不改写进行中 change 的 Requirement 文本。

## Non-Goals（明确不做）

- 不改变 Agent 工具（`mycreator_image` / `mycreator_task`）发起的生成及其现有保存行为。
- 不自动补存开关开启之前已完成的历史作品；不改变手动保存流程与按钮文案。
- 不把作品卡片的产物展示改为本地文件，不改变生成、轮询、互斥与回填契约。
- 不代替用户管理目录权限：目录不可写时按保存失败处理。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`；不引入新依赖或 UI 组件库。

## Impact

- **Client**：`src/client/features/channels/SettingsDialog.tsx`、`src/client/styles/style.css`、`src/client/i18n.ts`、`src/client/features/media/MediaStudio.tsx`、`src/client/domain/works.ts`、`src/client/features/media/DirectoryPickerDialog.tsx`（设置内复用）。
- **Host**：`src/host/config/schema.ts`、`src/host/config/store.ts`、`src/host/channels/registry.ts`、`src/host/types.ts`（新增 `autoSaveEnabled` 与生效目录下发）、`src/host/media/submissions.ts`（保存状态记账与进行中列表）、`src/host/media/auto-save.ts`（新增后台等待）、`src/host/routes/api.ts`、`src/host/index.ts`。
- **测试**：`test/host-contract.test.mjs`、`test/client-contract.test.mjs`。
- **构建与发布**：实施阶段重新生成 `MyCreatorPlugin/lib/` 产物并运行 `npm --prefix MyCreatorPlugin run verify`；按 AGENTS 4.1 递增 `MyCreatorPlugin` 版本并同步 lockfile、README 与 `docs/dsh-market-submission.md`；`Star500Plugin` 不受影响。
- **已证实的 DSH 能力**：`ctx.get('jobs')?.start(...)` 后台任务模式（插件小说流水线已用，缺失时插件内降级）；`ctx.get('directoryPicker').capability()` 的 `native` / `browse` 两种目录选择能力（插件已有 `pick_output_directory` / `list_output_directory` / `create_output_directory` 动作）。
- **待核实**：`ctx.jobs` 在各目标 DSH 版本上的可用性（按小说流水线的降级方式处理）；任务成功后客户端如何得知保存结果（需要扩展轮询范围）。
