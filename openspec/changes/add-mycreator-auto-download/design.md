# Design

## Context

动机见 `proposal.md` 的 Why。现状与约束：

- 控制台生成走 `prepare` → `generate`（`src/host/routes/api.ts`），提交记录在 `src/host/media/submissions.ts` 的账本里（`stateDir/submissions`）。控制台提交没有 `context`，Agent 工具发起的提交带 `context: { source: 'chat' }`。
- 任务状态由客户端轮询 `submissions` / `submission` / `tasks` 动作刷新；`submissions.get` 会回源查询进行中的任务。Host 没有针对控制台提交的后台等待。
- 落盘走 `submissions.save(id, { outputDir })` → `media.saveArtifacts` → `downloadTaskArtifacts(task, requestedDir || resolveOutputDir())`，逐个产物写文件并返回每项结果；同一提交与目录的并发保存已合并。`saved` 目前只对对话来源的提交记账。
- 客户端「保存到本地」按钮先 `pick_output_directory`（桌面为系统选择框，其它环境为应用内浏览框），再 `download` 并尝试打开目录。
- 插件已有后台任务先例：小说流水线优先 `ctx.get('jobs')?.start(...)`，不可用时在插件内执行（`src/host/novel/service.ts`）。
- `outputDir` 已是插件配置字段（产物输出目录），但设置弹窗没有入口；`status()` 下发的是解析后的路径。

## Goals / Non-Goals

**Goals:**

- 让控制台生成的图片/视频默认自动落盘，目录可见、可配置。
- 后台保存不依赖控制台是否打开，失败可读、可手动兜底。
- 「保存到本地」按钮只对已保存的作品隐藏，未保存的作品始终有入口。

**Non-Goals:**

- 不改 Agent 工具发起的生成与保存；不改手动保存流程、按钮文案与产物展示方式。
- 不补存历史作品；不引入新依赖、插件条目或外部服务。

## Decisions

### D1 配置：`autoSaveEnabled` + 复用 `outputDir`

- `MyCreatorPluginConfig` / `NormalizedConfig` 新增 `autoSaveEnabled: boolean`；schema `Schema.boolean().default(true)`；`normalizeConfig` 取 `src.autoSaveEnabled !== false`（历史配置缺字段即开启）；`saveConfig` 白名单接受布尔值；`registry.status()` 下发 `autoSaveEnabled`。
- 保存目录复用 `outputDir`：未配置（空）时使用 `resolveOutputDir()` 的现有解析（当前工作区下的 `mycreator-output`，无工作区时为插件状态目录下的 `output`）。`status()` 额外下发 `outputDirConfigured`（原始配置值，空表示默认），供设置区分"已配置"与"默认"。
- `saveConfig` 对 `outputDir` 增加校验：非空时必须是绝对路径，否则返回 400 并保持原配置。
- 备选：新增独立的 `autoSaveDir` 字段——不采用，`outputDir` 已是"产物输出目录"，再添一个目录会让用户困惑；写文件、资产路由与内联产物缓存继续共用同一目录。

### D2 后台等待与自动保存

新增 `src/host/media/auto-save.ts`，导出 `createAutoSave({ ctx, media, submissions, isEnabled })`，提供 `start(submissionId)`、`resumePending()`、`dispose()`：

1. `start(id)`：已有等待则返回；否则读取提交记录，没有进行中的任务则返回。
2. 优先 `ctx.get('jobs')?.start({ kind: 'mycreator-media-auto-save', label, run })`，不可用时在插件内执行；每个等待持有 `AbortController`，`dispose()`（插件卸载）时全部中止。
3. 循环：按 `pollIntervalMs` 间隔调用 `media.getTask(taskId, channelId, signal, { model, type })` 并把最新任务写回账本（与客户端轮询同源，不新增查询接口）；任务进入终态即停止。
4. 任务成功时读取当前开关：开启则先把提交标记为"正在保存"，再调用 `submissions.save(id, { signal })`（不传 `outputDir`，使用生效目录），按结果写入"已保存（目录与文件）"或"保存失败（原因）"；关闭则不做任何事。
5. 任务失败或取消：不保存。连续查询失败达到上限（10 次）时停止等待，不记录保存失败（作品仍未保存，按钮可用）。
6. 触发点：`generate` 动作在 `submissions.generate` 返回已受理的提交后调用 `start`；插件 `apply` 时调用 `resumePending()`，为账本中仍在进行中、且没有 `context.source === 'chat'` 的提交恢复等待（需要 `submissions` 提供进行中列表）。
7. 不自动重试保存；不补存历史作品。

### D3 保存状态记账与回传

- 账本条目新增 `autoSave?: { status: 'saving' | 'saved' | 'failed'; dir?; files?; error?; at }`；`submissions.save` 成功后对所有来源的提交写 `saved`（不再只限对话来源）。
- `view()` 统一返回 `save: { status: 'none' | 'saving' | 'saved' | 'failed', dir?, files?, error? }`，控制台提交与对话来源提交一致；`saving` 状态来自 `autoSave`，`saved` 可来自 `autoSave` 或手动 `saved`。
- 客户端 `mergeSubmissionWorks` 合并 `save`；轮询范围加入 `save.status === 'saving'` 的作品，保证自动保存完成后卡片能刷新。

### D4 按钮与状态展示

- `MediaStudio` 的作品卡片与详情弹窗：`save.status === 'saved'` 时不渲染「保存到本地」；`saving` 时渲染但禁用并显示保存中；其余情况照常渲染。
- 卡片与详情弹窗显示一行保存状态：正在自动保存、已保存（目录）、自动保存失败（原因）。
- 按钮文案与手动流程不变。

### D5 设置「作品保存」区域

- 在「默认媒体模型」与「AI 协作模型」之间新增 `section.mc-settings-section.mc-settings-save`，沿用现有两列栅格与对齐规则。
- 行 1：标签「自动保存生成结果」+ 现有 `.mc-toggle-row` 复选框；行 2：标签「保存目录」+ 目录文本（已配置路径，或"默认：<解析路径>"）+「选择目录」「恢复默认」按钮。
- 选择目录复用现有能力：`pick_output_directory` 返回 `native` 时直接取路径；返回 `browse` 时在设置内打开 `DirectoryPickerDialog`。
- 沿用 `chosen` ref 模式：只有改动过开关或目录时才在 `config` patch 中提交 `autoSaveEnabled` / `outputDir`（恢复默认提交空串）。保存被拒绝时在区域内显示原因。

### D6 插件目录、bundle 形态、服务边界、工具面与长任务

- 目录与 bundle 形态不变；不新增依赖、插件条目或 `cordis.patch.yml` 默认块。
- 外部 / 本地服务边界：不新增外部服务；后台等待沿用现有媒体渠道查询（`media.getTask`），落盘沿用 `downloadTaskArtifacts`（远程产物地址或内联缓存）。
- 工具面：`mycreator_*` 工具不变；Agent 工具发起的生成保持现有 `save` 行为，不受 `autoSaveEnabled` 影响。
- 长任务 / 取消：后台等待是长任务，优先注册 `ctx.jobs`，插件卸载时中止；等待不占用请求生命周期，不阻塞 `generate` 返回；保存请求带等待自身的取消信号。

## Risks / Trade-offs

- [默认开启改变现有用户行为：升级后新生成的作品会自动写盘] → 设置中可见开关与目录；不补存历史作品；回滚到旧版本即恢复手动保存。
- [后台轮询增加上游查询压力] → 每个进行中的控制台提交一个轮询，间隔沿用 `pollIntervalMs`；连续失败上限后停止；插件卸载即中止。
- [目录不可写、磁盘满、产物地址过期] → 记为保存失败并回传原因，按钮仍可用，不影响作品状态。
- [后台保存与手动保存并发] → `submissions.save` 按提交与目录合并；文件名由任务 id 与序号决定，重复写入幂等。
- [DSH 退出时等待被中止] → 已完成的保存结果已落账；未完成的提交在下次启动时由 `resumePending()` 恢复。
- [作品完成后客户端不再轮询，保存状态可能不刷新] → 轮询范围加入"正在保存"的作品。

## Migration Plan

- 无数据迁移：`autoSaveEnabled` 缺省为开启；历史作品不补存，按钮照常显示。
- 升级：重新构建 `lib/` 并重载插件。回滚：旧版本忽略 `autoSaveEnabled` 与 `autoSave` 字段，行为回到手动保存。
- 归档顺序：`mycreator-settings-panel` 的基线仍在进行中 change，归档本 change 前先归档它们，或归档时补写 Purpose。

## Acceptance

1. **阶段 1（Host）**：`autoSaveEnabled` 默认与保存、目录校验、后台等待与自动保存、重启恢复、保存状态回传、失败不改变作品状态 → `test/host-contract.test.mjs` 用例通过。
2. **阶段 2（Client）**：「作品保存」区域、按钮显示规则、保存状态展示、轮询扩展 → `test/client-contract.test.mjs` 用例通过。
3. **阶段 3（构建与人工）**：`npm --prefix MyCreatorPlugin run verify` 通过；DSH 界面人工验收：真实生成一张图片与一段视频确认落盘、关闭控制台后完成的作品仍落盘、目录不可写时卡片显示原因且按钮可用、开关关闭时按钮全部显示、默认目录与自选目录的展示。

## Open Questions

- 无。
