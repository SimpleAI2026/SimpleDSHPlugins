# Design

## Context

动机见 `proposal.md` 的 Why。现状与约束：

- 媒体润色与游戏 AI 共用 `src/client/domain/ai-controller.ts`：确认会话后依次调用 Host 动作 `session_create` → `session_prompt` → `session_wait`；小说流水线由 `src/host/novel/service.ts` 的 `dispatchSessionPhase` 直接调用 `ctx.sessionController.state/prompt/wait`。三条路径都不设置模型，会话用自己的选择或 DSH 默认。
- 运行中 DSH 0.3.0-rc.5 的服务目录与 `docs/dsh-plugin-dev/official/` 已记载：`ctx.llm.listProviders/listModels/resolveModelInfo/resolveCallConfig`（`subsystems/llm-streaming.zh.md`）、`ctx.sessionController.resolveAgent`（`subsystems/session.zh.md`）、`Agent.model.current/select` 与 `ModelSelection`（`subsystems/core.zh.md`）、`ctx.agentDefaultModel.currentSelection`（同前）。`ctx.sessionController.selectModel` 会在后台把选择保存为 DSH 全局默认模型（`repo/packages/api/session-controller/README.zh.md`）。
- DSH 模型目录包含 DeepSeek 路由（`deepseek-account`、`deepseek-official`，目录来自适配器与远端列表，DeepSeek 模型提供 `low`、`high`、`max`，是否出现 `off` 取决于路由默认）以及用户在 DSH「设置 → 模型」中配置的自定义服务商与模型（`develop/docs/user/guide/providers.zh.md`：手动录入的模型在声明等级前不提供推理等级项）。模型 id 与推理等级都不能写死。
- 设置弹窗 `SettingsDialog.tsx` 目前把底栏放在滚动表单体内，用 `<fieldset><legend>` 分组，默认模型区再套一层内嵌卡片，下拉宽度 200/320 混用。
- 仓库内 0.2.2-rc.5 文档未记载 `resolveAgent` / `resolveModelInfo` / `resolveCallConfig`，而 `engines.dsh` 允许 `>=0.2.0-0`；因此必须做能力检测。

## Goals / Non-Goals

**Goals:**

- 用 DSH 已记载的 Host API 读取 DSH 模型目录中的全部路由、持久化用户偏好，并在每条会话派发路径投递前把目标会话切到该模型与推理等级。
- 只改会话内模型选择，不改动 DSH 全局默认模型。
- 设置弹窗分区清晰、边缘对齐，且不改变既有设置语义。

**Non-Goals:**

- 不新增外部服务、依赖或插件条目；不改 `cordis.patch.yml` 的默认 config 块。
- 不改 Host 工具面（`mycreator_*` 的名称、参数、描述）。
- 不改会话选择、提示词文本、等待预算、互斥与回填契约。
- 不按功能分别设置模型，不做单次运行覆盖；不按 provider id 过滤目录，也不提供目录外的手动模型 id 输入。

## Decisions

### D1 模型目录来源：`ctx.llm`，不用 `ctx.modelController.catalog()`

新增只读 Host 动作 `agent_models`（加入 `src/client/api/host-client.ts` 的 `READ_ONLY_ACTIONS`）：

1. `ctx.get('llm')` 缺少 `listProviders` / `listModels` / `resolveModelInfo` 任一方法时返回 `{ available: false, reason }`。
2. `listProviders()` 的全部路由按注册顺序保留，不按 provider id 过滤；每个路由单独 `try/catch`，失败进入 `failures`，不影响其它路由。
3. 对每个模型调用 `resolveModelInfo(provider, model)`，读取 `reasoning.efforts`（id / name / description）与 `reasoning.defaultEffort`；未声明推理等级的模型返回空等级列表。
4. `ctx.get('agentDefaultModel')?.currentSelection()` 只读，用于在设置里显示当前 DSH 默认；不可用时省略。
5. 检测会话模型选择能力（`ctx.get('sessionController')?.resolveAgent` 与 `ctx.get('llm')?.resolveCallConfig` 是否为函数），以 `applySupported` 返回，供设置面板显示降级提醒。

响应形状：`{ ok: true, available, applySupported, reason?, groups: [{ id, name, models: [{ id, name, description?, efforts, defaultEffort? }] }], failures: [{ id, name, message }], dshDefault }`。没有任何路由返回模型时 `available: false`。

- 理由：三个方法都在官方文档与运行中服务目录里，插件 `src/host/llm/direct-text.ts` 已有同服务的先例。
- 备选：`ctx.modelController.catalog()` 一次返回分组、默认与失败，但 0.2.2-rc.5 文档没有 `ctx.modelController`；为保持 `engines.dsh` 不变而不采用。写死模型清单不采用（账号路由目录来自远端）。
- 目录范围（用户 2026-12-24 确认）：列出 DSH 已注册的全部路由，包含自定义服务商与手动录入的模型；不提供目录外模型 id 的手动输入。

### D2 偏好存储：插件 Config 三个字符串字段

`agentProvider` / `agentModel` / `agentReasoningEffort`，默认 `''`（= 跟随 DSH 默认）。落点：`src/host/types.ts`（`MyCreatorPluginConfig`、`NormalizedConfig`）、`src/host/config/schema.ts`（`Schema.string().default('')`）、`src/host/config/store.ts`（`normalizeConfig` trim，且等级只在 provider 与 model 非空时保留；`saveConfig` 白名单）、`src/host/channels/registry.ts`（`status()` 下发）。

保存沿用现有 `config` 动作与 `configEditor` 镜像 / overlay 通道。`saveConfig` 在 `media.configure(next)` 之前校验（patch 携带这三个字段时才校验）：

- 目录可用：provider 必须出现在目录中，model 必须属于 `listModels(provider)`，等级为空或属于该模型的 `efforts`。
- 目录不可用且 provider 或 model 非空：返回 400，原配置不变。
- patch 未携带字段：不校验、不改动，保证目录不可用时仍能保存渠道设置。

客户端沿用现有 `chosen` ref 模式，只在用户改动过 AI 模型选择时提交这三个字段；选「跟随 DSH 默认」提交空值。

- 备选：写入 media-preferences（按 profile 的 state 目录）不采用——那是媒体生成偏好，且派发时需要 Host 读取；单独新文件不采用——多一份持久化路径。

### D3 派发前应用：会话内选择，不动全局默认

新增 `src/host/llm/agent-model.ts`，导出 `listAgentModels(ctx)` 与 `applyAgentModel(ctx, sessionId, preference)`。apply 流程：

1. 偏好为空（provider 或 model 为空）→ 返回 `{ applied: false, reason: 'unset' }`，不触碰会话。
2. 能力检测：`ctx.get('sessionController')?.resolveAgent`、`ctx.get('llm')?.resolveCallConfig` 必须是函数；缺失时不抛错，返回 `{ applied: false, reason: 'unsupported' }`，由调用方继续派发（使用会话自身的模型）。
3. 构造 `selection = { provider, model, ...(effort ? { reasoningEffort: effort } : {}) }`，`await llm.resolveCallConfig(selection)`；失败抛 `agent_model_unavailable`（带原始原因）。
4. `const found = await controller.resolveAgent(sessionId)`；`found.error` 或缺少 `agent.model.select` 时抛 `agent_model_session_unavailable`。
5. `agent.model.current()` 与 `selection` 的 provider / model / 等级完全一致时返回 `{ applied: true, changed: false }`；否则 `agent.model.select(selection)` 并返回 `{ applied: true, changed: true }`。

- MUST NOT 调用 `ctx.sessionController.selectModel` 或 `ctx.agentDefaultModel.saveSelection`。
- 等级为空时省略字段：`select` 记录不带强度的选择，等价于清除显式强度、让每次请求使用适配器默认值。
- 派发时不再读取目录：目录外模型已在保存时拦截；运行期模型从目录消失按会话请求失败处理（已知限制）。
- 能力缺失时降级而不是报错（用户确认）：旧版 DSH 上 AI 动作照常派发并使用会话自身的模型，设置面板显示提醒；不收紧 `engines.dsh`。
- 备选：`sessionController.selectModel`（官方 GUI 入口，含校验与图片准入锁，但会改全局默认）——用户已否决；`ctx.agents.get(sessionId)` 只能取在线 Agent，冷会话取不到，不采用。

### D4 接入点：两条派发路径

- 媒体 / 游戏：`src/host/routes/api.ts` 的 `session_prompt` 在读取 `state`（`beforeSeq`）之后、`controller.prompt` 之前调用 `applyAgentModel`；失败经 `ACTION_FAILURE` 返回，客户端按既有「受理前失败」处理（弹窗保持、可重试或改选）。
- 小说：`dispatchSessionPhase` 在 `beforePrompt` 之后、`controller.prompt` 之前调用；`createNovelService` 通过与 `assertSession` 相同的方式注入依赖，覆盖路由 `novel_run_start`、Host 工具 `mycreator_novel` 与失败阶段恢复。失败抛 `NovelError('novel_agent_model_unavailable')`，阶段按既有规则标记失败并可恢复。
- 两条路径在能力缺失时按 D3 降级继续投递；只有校验失败与 `resolveAgent` 失败才阻止派发。
- `session_create` / `novel_session_create` 只创建会话，不改模型。

### D5 设置弹窗分区与对齐

结构：

```
.mc-modal（flex column，max-height 90vh，overflow hidden）
├─ .mc-modal-head                         padding-inline: var(--mc-settings-inset-x)
└─ form.mc-settings-form（flex column，min-height: 0，flex: 1）
   ├─ .mc-modal-body.mc-settings-body     唯一滚动容器，同一 inset
   │  ├─ 全局提示条（加载失败 / 错误 / 成功）
   │  └─ section.mc-settings-section × 4  role="group" + aria-labelledby
   │     ├─ h3.mc-settings-section-title
   │     ├─ p.mc-hint（可选）
   │     └─ .mc-settings-grid
   └─ .mc-modal-foot.mc-settings-foot     flex-shrink: 0，同一 inset，border-top 贴齐弹窗边缘
```

- 区域顺序：外观与模式（已改为「模式显示」）→ 媒体服务商与密钥 → 默认媒体模型 → AI 协作模型；作品保存扩展落地时，「作品保存」插入在默认媒体模型与 AI 协作模型之间。
- 不再使用 `<fieldset><legend>`：legend 浮在边框上，标题左边缘与内容不一致；改为 `<section role="group">` + `<h3>`。
- 栅格：`.mc-settings-grid` 为两列（`var(--mc-settings-label-col)` + `minmax(0, 1fr)`），标签左对齐，控件占满第二列，右边缘贴齐区域内容右边缘；容器窄于约 560px 时退化为单列。
- 变量：`--mc-settings-inset-x`（head / body / foot 共用）、`--mc-settings-section-gap`、`--mc-settings-row-gap`、`--mc-settings-label-col`。
- 控件宽度由 CSS 统一决定：设置内不再传 `width={200}` / `width={320}`（`JimengSelect` 不传 `width` 或增加铺满模式）。
- 移除默认模型区的内嵌卡片（`.mc-default-models > div` 的背景与内边距）和 `.mc-channel-card` 的重复边框，统一为 `.mc-settings-section`。
- 语义保持：模式显示开关即时生效、测试连接与临时验证资格、默认模型 Tab 键盘导航、保存规则、错误提示、`useDialogFocus` 焦点管理。
- 备选：左侧锚点导航 / 多 Tab 不采用（会改变交互语义）；底栏 sticky 在滚动容器内不采用（边框仍内缩、滚动条穿过底栏）。

### D6 文案改名范围

只改 `src/client/i18n.ts` 的值，键名不变。改为「AI + 动作」的键（ZH / EN 各 10 处）：`polishButton`、`gameFixWithAi`、`gameAskUpgrade`、`gameCreateWithAgent`、`novelSendAi`、`gameRequirementsLabel`、`gameEmptyDesc`、`gameAssetPickerHint`、`novelGreetingSubtitle`、`novelWaitingAi`。

保持不变的指代：`aiDispatchTitle`、`aiDispatchHint`、`aiDispatchOpenUnavailable`、`aiOpenConversation`、`novelSessionHint`、`novelLibraryFolderUse`、`novelTemplateTargetUnavailable`，以及 Host 侧「DeepSeek 会话」相关错误文案。

README 与测试同步：`test/client-contract.test.mjs` 等文件中的 `DeepSeek` 引用逐条核对，只改把 DeepSeek 写成动作执行者的文案。

### D7 插件目录、bundle 形态、服务边界、工具面与长任务

- 目录与 bundle：`MyCreatorPlugin/` 形态不变（`dsh.bundle.patch` → `cordis.patch.yml`，ESM `lib/`）；不新增依赖、插件条目或构建步骤。
- 外部 / 本地服务边界：不新增外部服务；模型目录与模型选择都在 Host 进程内经 DSH 服务（`llm`、`sessionController`、`agentDefaultModel`）完成，Client 只通过既有 `/api/mycreator` 路由读取；不把 DSH 运行时或模型 SDK 内嵌进插件。
- 工具面：`mycreator_*` 工具的名称、参数与描述不变；`mycreator_novel` 的 `run_start` 走 `dispatchSessionPhase`，自动应用模型。
- 长任务 / 取消：`applyAgentModel` 在 `prompt` 之前同步完成，不引入新的等待；`resolveAgent` 可能触发冷会话恢复（`prompt` 本身也会恢复）；受理前失败的取消与重试语义沿用既有契约。`agent_models` 为只读动作，网络抖动时可安全重试。

### D8 用户确认的边界

- 旧版 DSH 缺少会话模型选择能力时降级为使用会话自身的模型并在设置中提醒，不阻止派发；不收紧 `engines.dsh`。
- 界面标签使用 DSH 自身的叫法「推理等级」。
- 模型目录放宽为 DSH 已注册的全部路由，不限定 DeepSeek；目录外模型 id 不提供手动输入。

## Risks / Trade-offs

- [旧版 DSH 缺少 `resolveAgent` / `resolveModelInfo` / `resolveCallConfig`] → 两类能力分别检测：目录能力缺失时设置区域显示原因且不能选择模型；会话模型选择能力缺失时降级为使用会话自身的模型并提醒，不阻止派发。
- [冷会话恢复失败（`session/writer-held`、`session/agent-busy`、`session/not-found`）] → 失败不投递并给出可读原因，用户可改选会话；额外开销仅一次 `resolveAgent`。
- [`agent.model.select` 不经过 `selectModel` 的图片准入锁] → 插件在同一动作内先选择再投递且不并发；选择只追加 `model/selection` 事件。
- [对已有会话改模型会改变该会话后续轮次，包括用户在原生对话继续时] → 规格已明确为期望行为；设置区域用一行说明告知。
- [对运行中会话应用模型：已准备步骤保留旧选择，下一步生效] → 派发前应用且不取消运行；提示词按既有 `mode: 'queue'` 入队。
- [目录读取可能触发多个路由的远端模型列表请求，耗时或失败] → 只在打开设置与保存时读取；派发时不读目录；单个路由失败隔离；读取期间显示加载状态。
- [目录包含未配置凭据或当前不可用的 provider] → 目录以 DSH 注册表为准，不预检凭据；所选模型不可用时按会话请求失败处理，设置区域不伪造可用性。
- [保存校验与目录可用性耦合] → 客户端只在改动时提交字段；未改动时保存其它设置不受影响。
- [几何对齐无法在 jsdom 中验证] → 测试断言 DOM 结构与 CSS 规则契约；边缘对齐由 DSH 界面人工验收。
- [改名波及测试与 README 的多处引用] → 逐条核对，只改动作执行者文案，保留对话空间与产品名指代。

## Migration Plan

- 无数据迁移：新字段默认空即现有行为；旧配置与 overlay 缺少字段时按空处理。
- 升级：重新构建 `lib/` 并重载插件即可。回滚：还原插件版本后新字段被忽略，已写入的配置字段不影响旧版本行为。
- 归档顺序：`mycreator-settings-panel` 与 `mycreator-console-localization` 的基线仍在进行中 change `polish-mycreator-settings-model-picker`；归档本 change 前先归档该 change，或归档时补写 Purpose。

## Acceptance

1. **阶段 1（Host）**：`agent_models` 目录（全部路由、等级、失败隔离、不可用、`applySupported`）、Config 字段与保存校验、两条派发路径投递前应用、失败不投递、能力缺失降级、不调用 `selectModel` / `saveSelection` → `test/host-contract.test.mjs` 用例通过。
2. **阶段 2（Client）**：AI 协作模型区域的加载 / 回显 / 保存、分区结构与 CSS 契约、文案改名 → `test/client-contract.test.mjs`、`test/novel-library-client.test.mjs` 用例通过。
3. **阶段 3（构建与人工）**：`npm --prefix MyCreatorPlugin run verify` 通过；DSH 界面人工验收：浅色 / 深色、中文 / 英文、目录可用与不可用、新建与已有会话、应用后 DSH 全局默认模型不变、区域边缘对齐。
