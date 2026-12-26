# Tasks

> 用户已于 2026-12-24 批准实施；按本清单执行，完成一项勾选一项。第 7 组是用户 2026-12-24 确认的目录放宽，已实施。

## 1. Host：AI 模型目录与偏好存储（D1 / D2）

- [x] 1.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加 `agent_models` 目录契约用例：只列 provider id 以 `deepseek` 开头的路由、返回每个模型的推理等级与默认等级、单个路由失败隔离、目录能力缺失或没有 DeepSeek 路由时 `available: false` 且不返回其它路由、`applySupported` 反映会话模型选择能力；运行该组用例确认当前实现失败
- [x] 1.2 新增 `src/host/llm/agent-model.ts` 的 `listAgentModels(ctx)`，在 `src/host/routes/api.ts` 注册只读动作 `agent_models`，并把该动作加入 `src/client/api/host-client.ts` 的 `READ_ONLY_ACTIONS`；运行 1.1 用例通过
- [x] 1.3 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加 Config 契约用例：三个字段默认空并随 `state` 下发、目录内模型与等级保存成功并回显、目录外模型或等级被拒绝且原配置不变、目录不可用时拒绝非空保存、patch 不带字段时不校验不改动；运行该组用例确认当前实现失败
- [x] 1.4 在 `src/host/types.ts`、`src/host/config/schema.ts`、`src/host/config/store.ts`、`src/host/channels/registry.ts` 实现 `agentProvider` / `agentModel` / `agentReasoningEffort`（schema 默认 `''`、`normalizeConfig` trim 且等级仅在 provider 与 model 非空时保留、`saveConfig` 白名单与 `media.configure` 之前的目录校验、`status()` 下发）；运行 1.3 用例与既有配置/渠道用例通过
- [x] 1.5 更新 `MyCreatorPlugin/README.md` 的设置说明，写明 AI 模型目录来源、三个配置字段的含义与保存校验；对照 1.2 与 1.4 的实现核对文档描述

## 2. Host：派发前应用模型偏好（D3 / D4）

- [x] 2.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加 `session_prompt` 派发契约用例：投递前应用偏好（新建与已有会话同样应用）、已一致时不重复 `select`、偏好为空时不调用任何模型选择能力、不调用 `selectModel` 与 `saveSelection`、等级为空时省略 `reasoningEffort`、校验失败 / `resolveAgent` 失败时不调用 `prompt` 且返回可读错误、能力缺失时不调用模型选择能力且照常投递；运行该组用例确认当前实现失败
- [x] 2.2 在 `src/host/llm/agent-model.ts` 实现 `applyAgentModel(ctx, sessionId, preference)`（能力检测 → `resolveCallConfig` → `resolveAgent` → 比较 `current()` → `select`；能力缺失返回降级结果），并在 `src/host/routes/api.ts` 的 `session_prompt` 读取 `state` 之后、`controller.prompt` 之前调用；运行 2.1 用例通过
- [x] 2.3 在 `MyCreatorPlugin/test/novel-host-contract.test.mjs` 增加小说阶段用例：每个阶段投递前应用偏好、失败阶段恢复时应用当前偏好、运行中更换偏好只影响下一次阶段派发、应用失败时阶段标记失败且不投递、能力缺失时阶段照常派发；运行该组用例确认当前实现失败
- [x] 2.4 在 `src/host/novel/service.ts` 的 `dispatchSessionPhase`（`beforePrompt` 之后、`controller.prompt` 之前）调用 `applyAgentModel`，由 `src/host/index.ts` 注入依赖；运行 2.3 用例与既有小说流水线用例通过
- [x] 2.5 更新 `MyCreatorPlugin/README.md` 的 AI 协作说明，写明派发前应用、只改会话内选择不改 DSH 全局默认、应用失败不投递、能力缺失时降级使用会话自身模型；对照 2.2 与 2.4 的实现核对文档描述

## 3. Client：AI 协作模型区域（D1 / D2）

- [x] 3.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加 AI 协作模型区域用例：目录可用时按路由分组列出模型并默认选中「跟随 DSH 默认」、选中模型后列出该模型的等级与「跟随模型默认」、未声明等级的模型禁用等级下拉、目录不可用或读取失败时显示原因且不渲染下拉、Host 标明不支持切换会话模型时显示提醒、回显已保存偏好、选「跟随 DSH 默认」保存空值、未改动时不提交字段、Host 拒绝时在区域内显示原因；运行该组用例确认当前实现失败
- [x] 3.2 在 `src/client/features/channels/SettingsDialog.tsx` 实现「AI 协作模型」区域（挂载时调用 `agent_models`、加载与失败状态、降级提醒、`chosen` 模式提交三个字段），并在 `src/client/i18n.ts` 补充 ZH / EN 词条（等级标签用「推理等级」）；运行 3.1 用例通过

## 4. Client：设置弹窗分区与边缘对齐（D5）

- [x] 4.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加分区与 CSS 契约用例：四个带标题区域按顺序渲染、底栏是表单直接子元素且不在滚动正文内、头部 / 正文 / 底栏共用同一内边距变量、设置内控件不再传不同 `width`、默认模型区没有内嵌卡片样式；运行该组用例确认当前实现失败
- [x] 4.2 按 D5 重构 `src/client/features/channels/SettingsDialog.tsx` 的结构与 `src/client/styles/style.css`（`mc-settings-*` 类与 `--mc-settings-*` 变量、两列栅格与窄宽单列、底栏移出滚动容器、移除 `.mc-channel-card` 与内嵌卡片），必要时让 `src/client/ui/JimengSelect.tsx` 支持铺满宽度；运行 4.1 用例与既有设置用例（模式开关即时生效、测试连接、临时验证资格、Tab 键盘导航、保存规则、焦点管理）通过
- [x] 4.3 更新 `MyCreatorPlugin/README.md` 的设置面板说明，写明四个区域、底栏与对齐规则；对照 4.2 与 3.2 的实现核对文档描述

## 5. 文案改名（D6）

- [x] 5.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加文案用例：中英文界面不出现把 DeepSeek 写成动作执行者的文案（10 个键）、对话空间与产品名指代保留、i18n 键集合与投递提示词文本不变；运行该组用例确认当前实现失败
- [x] 5.2 修改 `src/client/i18n.ts` 中 10 个键的 ZH / EN 值，并同步 README 与测试中的旧文案引用（逐条核对 `DeepSeek` 出现位置，只改动作执行者文案）；运行 5.1 用例与全部既有 Client / Host 用例通过

## 6. 构建、版本与联调验收

- [x] 6.1 运行 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/` 产物，确认 `check:build` 与 `check:bundle` 通过
- [x] 6.2 运行 `npm --prefix MyCreatorPlugin run verify`，确认类型检查与全部契约测试通过，既有密钥沿用、探测、默认模型校验、互斥与回填用例没有被删除或弱化
- [x] 6.3 按 AGENTS 4.1 同步 `MyCreatorPlugin/package.json` 与 `package-lock.json`（顶层 `version` 与 `packages[""].version`）的 MINOR 版本，核对 README 与发布说明中的版本引用；确认 `Star500Plugin` 本次无发布物变化且不 bump
- [ ] 6.4 在 DSH 0.3.0-rc.5 实际界面完成人工验收并记录结果：浅色 / 深色、中文 / 英文、目录可用与不可用、选择自定义路由的模型、新建与已有会话、应用后 DSH 全局默认模型配置未变、设置区域边缘对齐；发现问题回到对应任务修正后重新验收
- [x] 6.5 运行 `openspec validate add-mycreator-ai-model-settings --strict` 与 `openspec validate --all --strict`，确认全部通过

## 7. 模型目录放宽到 DSH 全部路由（用户 2026-12-24 确认）

- [x] 7.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 调整目录与保存契约用例：`agent_models` 返回全部已注册路由（含自定义路由）的模型与推理等级、不再按 provider id 过滤、没有任何路由返回模型时 `available: false`；保存接受目录内任一路由的模型，provider 不在目录中或模型不属于该路由时拒绝；运行该组用例确认当前实现失败
- [x] 7.2 在 `MyCreatorPlugin/test/client-contract.test.mjs` 调整 AI 协作模型区域用例：模型下拉按全部路由分组、加载与不可用文案不限定 DeepSeek 路由、回显与保存自定义路由的模型；运行该组用例确认当前实现失败
- [x] 7.3 在 `src/host/llm/agent-model.ts` 去掉 DeepSeek 路由过滤与保存校验中的路由前缀限制，目录与错误文案改为不限定 DeepSeek；运行 7.1 用例通过
- [x] 7.4 在 `src/client/i18n.ts` 把 AI 协作模型区域的加载、不可用文案改为不限定 DeepSeek 路由；运行 7.2 用例与既有 Client / Host 用例通过
- [x] 7.5 更新 `MyCreatorPlugin/README.md` 的 AI 协作模型说明（列出 DSH 全部路由、不提供目录外手动输入、不预检凭据）；对照 7.3 与 7.4 的实现核对文档描述
- [x] 7.6 运行 `npm --prefix MyCreatorPlugin run build` 与 `npm --prefix MyCreatorPlugin run verify`，确认类型检查、产物检查与全部契约测试通过；确认版本仍为同一未发布版本 `0.13.0`（`package.json` 与 lockfile 两处一致）且 `Star500Plugin` 不变；运行 `openspec validate add-mycreator-ai-model-settings --strict` 通过

## Workflow follow-up

- 实施期间不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`；不提交、不推送，由用户决定提交时机。
- 6.4 尚未完成：重载插件会中断当前 DSH 会话，需由用户在 DSH 0.3.0-rc.5 中按 `verification-notes.md` 的「待人工验收」清单逐项确认。
- 第 7 组已完成：1.1 / 1.3 / 3.1 中按 DeepSeek 路由限定的用例已按 7.1 / 7.2 调整；6.4 的人工验收在第 7 组之后进行。
- 归档前先归档 `polish-mycreator-settings-model-picker`（`mycreator-settings-panel` 与 `mycreator-console-localization` 的基线），或归档时补写 Purpose；随后执行 `openspec archive add-mycreator-ai-model-settings`。
- 人工验收（6.4）未完成前不归档；归档后不再补改实现。
