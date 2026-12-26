# Proposal

## Why

`MyCreatorPlugin` 的媒体提示词润色、游戏 AI 创建/修复/升级与小说流水线都通过 `ctx.sessionController` 把提示词投递到 DeepSeek Agent 会话，模型与推理等级完全由目标会话自身决定，插件侧无法指定；用户在创作台无法固定使用某个模型或推理等级。入口文案又把动作写死为「DeepSeek 润色」「让 DeepSeek 修复」等品牌词，与「可设置模型」后的实际语义不符。设置弹窗把外观、渠道密钥、默认媒体模型和底部操作混在同一个滚动表单里：底栏随正文滚动且边框内缩，控件宽度 200/320 不一，默认模型区又套了一层内嵌卡片，区域边界与左右边缘都不齐。

## What Changes

- **设置面板新增「AI 协作模型」区域**
  - 列出当前 DSH 模型目录中的全部路由及其模型（包括 DeepSeek 路由，以及用户在 DSH「设置 → 模型」中配置的自定义服务商和模型），选择一个作为默认模型；模型声明了推理等级时可选等级（含「跟随模型默认」）。当前 DSH 不支持切换会话模型时，区域显示提醒并说明 AI 动作将使用会话自身的模型。
  - 默认值为「跟随 DSH 默认」：不改动会话模型，保持现有行为。
  - 偏好写入插件 Config（`agentProvider` / `agentModel` / `agentReasoningEffort`），沿用现有 `config` 动作保存；保存时由 Host 以当前目录校验，目录不可用或模型/等级不在目录中则拒绝保存。

- **所有会话派发入口在投递前套用设置**（媒体 AI 润色、游戏 AI 创建/修复/升级、小说流水线；新建与已有会话都套用）
  - Host 在 `ctx.sessionController.prompt` 之前对目标会话记录会话内模型选择：`ctx.sessionController.resolveAgent(sessionId)` → `ctx.llm.resolveCallConfig(selection)` 校验 → `agent.model.select(selection)`；已与目标一致时不重复记录。
  - MUST NOT 调用 `ctx.sessionController.selectModel` 或 `ctx.agentDefaultModel.saveSelection`：该选择只作用于目标会话，不改动 DSH 全局默认模型。
  - 应用失败（会话不可用、模型或等级不受支持）时 MUST 返回可读错误且不投递提示词；未设置模型时不触碰会话模型。DSH 缺少会话模型选择能力时 MUST 不改动会话模型并照常派发（使用会话自身的模型），同时在设置中提醒。

- **动作文案统一为「AI + 动作」**
  - 中英文界面中「DeepSeek 润色」「让 DeepSeek 修复」「让 DeepSeek 升级玩法与美术」「DeepSeek 创建游戏」「让 DeepSeek 续写/审校」及同义说明改为「AI 润色」「让 AI 修复」等；README 与测试同步。
  - 指代对话空间或产品名的文案（「发送到 DeepSeek 对话」「打开 DeepSeek 对话」「DeepSeek 会话」「DeepSeek Harness 空间」）保持不变；i18n 键名不变。

- **设置弹窗按区域分区并对齐边缘**
  - 区域划分为「外观与模式」「媒体服务商与密钥」「默认媒体模型」「AI 协作模型」与固定底栏；每个区域是独立区块，左右边缘与正文内容边缘一致，区域内不再有额外内嵌卡片或不同缩进。
  - 头部、正文、底栏使用同一水平内边距；底栏固定在弹窗底部、不随正文滚动，其上边框与头部下边框同宽；同一区域内标签、说明与控件左边缘对齐，下拉与输入控件使用统一宽度、右边缘对齐。
  - 既有交互语义不变：外观即时生效、测试连接、临时验证资格、默认模型 Tab 键盘导航、保存规则与错误提示。

## Capabilities

### New Capabilities

- `mycreator-ai-model-selection`：MyCreator AI 会话派发所用模型与推理等级的目录来源、偏好持久化与校验、派发前会话内应用，以及失败与能力缺失时的处理。

### Modified Capabilities

- `mycreator-settings-panel`（基线在进行中 change `polish-mycreator-settings-model-picker`，尚未归档到 `openspec/specs/`）：追加「AI 协作模型」区域与设置弹窗分区、边缘对齐要求。
- `mycreator-console-localization`（基线在同一进行中 change）：追加「DeepSeek + 动作」文案改为「AI + 动作」、对话空间指代保留的要求。
- 上述两个能力本次只追加 `ADDED Requirements`，不改写进行中 change 的 Requirement 文本；`mycreator-ai-session-dispatch` 的会话选择、投递、等待与回填契约不变。

## Non-Goals（明确不做）

- 不改动 DSH 全局默认模型：不调用 `ctx.sessionController.selectModel`、`ctx.agentDefaultModel.saveSelection`，也不改 `llm-deepseek` 等 DSH 插件配置。
- 不按 provider id 过滤模型目录；不提供目录外的手动模型 id 输入；不做按功能（润色 / 游戏 / 小说）分别设置模型；不做单次运行的临时覆盖。
- 不代替 DSH 管理 provider 凭据，也不预检所选模型是否可用：目录里有但未配置凭据的模型按会话请求失败处理。
- 不改变会话选择弹窗、提示词文本、等待、互斥禁用、结果回填与小说流水线阶段契约。
- 不改 i18n 键名、不改 Host 既有动作名；不重写进行中 change 的 Requirement 文本。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`；不引入新依赖或 UI 组件库。
- 不调整 `engines.dsh` 范围：DSH 缺少会话模型选择能力时降级为使用会话自身的模型并在设置中提醒，不阻止派发。

## Impact

- **Client**：`MyCreatorPlugin/src/client/features/channels/SettingsDialog.tsx`、`src/client/styles/style.css`、`src/client/i18n.ts`、`src/client/app/ConsoleShell.tsx`、`src/client/api/host-client.ts`（新增只读动作）、`src/client/ui/JimengSelect.tsx`（如需统一宽度）。
- **Host**：`src/host/routes/api.ts`（新增 `agent_models` 只读动作；派发前应用模型）、`src/host/llm/`（新增会话模型目录与选择模块）、`src/host/novel/service.ts`（小说阶段派发前应用）、`src/host/config/schema.ts`、`src/host/config/store.ts`、`src/host/channels/registry.ts`、`src/host/types.ts`（新增三个 Config 字段及状态下发）、`src/host/index.ts`（接线）。
- **测试**：`test/host-contract.test.mjs`、`test/client-contract.test.mjs`、`test/novel-library-client.test.mjs`。
- **构建与发布**：实施阶段重新生成 `MyCreatorPlugin/lib/` 产物并运行 `npm --prefix MyCreatorPlugin run verify`；按 AGENTS 4.1 同步 `MyCreatorPlugin/package.json`、`package-lock.json` 版本与 README；`Star500Plugin` 不受影响。
- **已证实的 DSH 能力**（官方文档 `docs/dsh-plugin-dev/official/` 与运行中 DSH 0.3.0-rc.5 服务目录）：`ctx.llm.listProviders` / `listModels` / `resolveModelInfo` / `resolveCallConfig`、`ctx.sessionController.resolveAgent`、`Agent.model.current` / `select`、`ctx.agentDefaultModel.currentSelection`；`ctx.sessionController.selectModel` 会在后台把选择保存为 DSH 全局默认模型。
- **待核实**：仓库内 0.2.2-rc.5 文档未记载 `resolveAgent` / `resolveModelInfo` / `resolveCallConfig`，旧版本可能缺少这些能力：目录能力缺失时设置区域显示原因且不能选择模型；会话模型选择能力缺失时降级为使用会话自身的模型并在设置中提醒。模型 id 与推理等级都不写死：DeepSeek 账号路由的目录来自远端列表，自定义路由的模型与等级来自其自身配置，未声明推理等级的模型只能跟随模型默认。
