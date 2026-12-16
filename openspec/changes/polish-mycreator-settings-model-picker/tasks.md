# Tasks

> 用户已于 2026-12-15 批准实施；按本清单执行，完成一项勾选一项。

## 1. 外观复选框主题化（D1）

- [x] 1.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加复选框样式契约用例：解析客户端内嵌 CSS，断言 `.mc-toggle-row` 复选框使用 `appearance: none` 与 `--mc-*` 主题令牌、未选中/选中/焦点态均有规则且不写死黑色；运行该测试确认当前实现至少有一项失败
- [x] 1.2 在 `src/client/styles/style.css` 按 D1 用现有令牌实现自绘复选框并保留原生 `input`、`aria-label`、标签关联与 Space 切换；重新运行 1.1 用例通过，并确认既有“所有 `--mc-*` 令牌双主题声明”测试仍通过
- [x] 1.3 更新 `MyCreatorPlugin/README.md` 的视觉体系说明，加入复选框主题化描述；对照 CSS 规则检查文档描述准确，实际浅色/深色视觉验收留到 6.4

## 2. 连接验证状态与默认模型 Tab（D2/D3）

- [x] 2.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加连接验证契约用例：Host 状态渠道缺省 `verified: false`、空 API Key 不显示已验证、使用已保存密钥探测成功后持久化验证、后续探测失败不撤销、删除渠道或保存时无 API Key 清除验证、保存渠道时保留验证状态、渠道配置 schema 不变；运行确认当前实现失败
- [x] 2.2 按 D2 新增独立连接验证存储并接入 Host：提供查询/标记/清理接口，`channels()` 状态暴露 `verified`，`action: 'probe'` 在请求未带新密钥或新值等于已保存密钥且成功时写入验证记录并返回刷新后的渠道状态，保存配置时接收 `verifiedChannels` 提示并清理无效/删除渠道记录；探测仍不写配置文件、不保存新密钥/默认模型/生成缓存；更新旧 T37 断言为只允许验证状态变化；运行 2.1 与相关旧用例通过
- [x] 2.3 在 Client 测试中扩展多预置/多已验证渠道夹具，增加断言：只有已验证服务商出现 Tab、已配置但未测试不出现、无验证时空态、已保存密钥探测成功后刷新 Tab、未保存新密钥测试成功出现临时 Tab、修改密钥/切换服务商撤销临时资格、Tab 顺序与方向键/Home/End 语义、保存载荷包含 `verifiedChannels`；运行确认当前实现失败
- [x] 2.4 按 D3 在 `SettingsDialog` 使用 `state.channels[].verified` 与会话临时验证状态派生 `verifiedPresets`，实现默认 Tab 初始化优先级/失效回落、Tab 可访问渲染、空态引导、探测成功后的状态刷新与临时资格生命周期，以及保存时携带 `verifiedChannels`；新增 Tab 名称、空态与无障碍所需的 `ZH`/`EN` 词条；运行 2.3 用例通过
- [x] 2.5 调整默认模型保存路径：有已验证 Tab 时用当前 Tab 服务商写入 `imageChannelId` / `videoChannelId`，无已验证 Tab 的首次保存用配置区当前服务商；无视频能力时清空视频绑定，切换 Tab 时重置为服务商预设默认值；增加保存载荷、首次保存与 Host 拒绝错配模型的测试，运行后通过
- [x] 2.6 在 `MyCreatorPlugin/README.md` 的渠道与设置说明中补充连接测试成功准入、验证状态持久化、未保存新密钥临时 Tab、首次保存与保存规则；核对文档与 2.2–2.5 实现一致

## 3. 多服务商配置的持久可用性（D2）

- [x] 3.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加用例：两个已配置预置服务商同时可用；历史配置中已保存密钥但 `enabled: false` 的预置服务商在归一化后恢复；自定义/遗留 `mote` 渠道保持自身 `enabled` 语义；运行确认当前实现失败
- [x] 3.2 在 `src/host/config/store.ts` 的 `normalizeConfig` 实现预置渠道可用性修复，并按 D2 调整 `SettingsDialog` 保存时各渠道的 `enabled` 语义（其他已配置预置保持启用、未配置预置不启用、其他渠道保留原值）；运行 3.1 用例与既有密钥沿用、渠道校验测试全部通过
- [x] 3.3 扩展 Host 测试确认多个已配置预置服务商的模型都进入 `models` 动作/模型目录，并确认媒体模型选择器与 `mycreator_models` 工具读取同一可用渠道集合；默认模型 Tab 仍只由验证状态决定，由 2.3–2.4 覆盖；运行该组 Host 测试通过
- [x] 3.4 更新 `MyCreatorPlugin/README.md` 中“设置页只需选择服务商并填写 API Key”的可用性说明，明确已配置预置服务商全部保持可用且历史错误启用状态会自动修复；核对文档与 3.2–3.3 行为一致

## 4. 图片/视频模型选择器分组折叠（D4）

- [x] 4.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加模型选择器用例：多服务商模型分组展示、无当前类型模型的组不出现、组默认展开、点击或键盘折叠后标题保留且模型隐藏、折叠不改变选中值/不关闭弹层/不触发 `onChange`、重新打开恢复展开、搜索按服务商名/模型匹配并自动展开、清空搜索恢复展开、跨渠道同名模型复合值仍可区分；运行确认当前实现失败
- [x] 4.2 按 D4 扩展 `SelectOption`/`JimengSelect`（可选分组折叠、唯一 header 值、chevron 与 `aria-expanded`、搜索/折叠状态、标题与可选项的键盘导航区分）并调整 `MediaStudio` 按 `channelId` 分组、组标题使用本地化服务商名；保持 `Tab` 关闭弹层契约与既有定位/裁剪测试通过；运行 4.1 用例通过
- [x] 4.3 在 `MyCreatorPlugin/README.md` 的视觉/创作台说明中补充模型按已配置服务商分组、默认展开与折叠/搜索行为；核对文档与实现一致

## 5. 中英文文案审查与修复（D5）

- [x] 5.1 在 Client 测试中增加词典自动检查：`ZH`/`EN` 键集合与占位符集合一致、英文词典中中文仅出现在数据值白名单、英文缺失键不回退中文、两种语言渲染设置/图片/视频并检查比例与数量文案；运行确认现状中的失败项能复现
- [x] 5.2 按 D5 修改 `src/client/i18n.ts`：新增比例 `Adaptive`、时长单位、未命名服务商、默认模型空态/Tab 无障碍等词条；调整 `t()` 缺失键回退；修正图片张数、模型发现数、灵感结果/来源数等英文数量表达；运行 5.1 用例通过
- [x] 5.3 在 `MediaStudio` 将比例枚举映射为本地化标签（提交值保持原始 `adaptive`）、时长与张数使用本地化单位、模型描述类型使用本地化标签，并处理审计发现的其他硬编码界面词；运行相关 Client 测试通过并检查 `aspect_ratio` 请求值为 `adaptive`
- [x] 5.4 逐项完成控制台设置、图片/视频 tab 的中英文走查清单（按钮、标签、提示、无障碍名称、空态、动态枚举与数量），记录保留为数据值的中文目录名与理由；更新 `MyCreatorPlugin/README.md` 的 i18n 说明并核对清单

## 6. 构建、版本与联调验收

- [x] 6.1 运行 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/client.js`、`lib/index.js` 等产物，确认样式与 Client/Host 改动进入产物；运行 `npm --prefix MyCreatorPlugin run check:build` 与 `check:bundle` 均通过
- [x] 6.2 运行 `npm --prefix MyCreatorPlugin run verify`，确认类型检查、全部 Client/Host 契约测试通过，且密钥沿用、探测不保存新密钥/默认模型/生成缓存、默认模型校验等既有用例没有被删除或弱化
- [x] 6.3 按 AGENTS 4.1 将 `MyCreatorPlugin` 的 MINOR 版本同步到 `package.json`、`package-lock.json` 顶层及 `packages[""].version`；确认 Star500Plugin 本次无发布物变化且不 bump，并核对 README/发布说明中的版本引用
- [ ] 6.4 在 DSH 实际界面完成人工验收：浅色与深色主题、中文与英文界面、首次配置空态、测试两个服务商成功后的 Tab 与保存、图片/视频模型分组折叠/搜索/键盘、`Adaptive` 显示与请求原值；记录实际观察结果，发现问题回到对应任务修正后重新验收
- [x] 6.5 运行 `openspec validate polish-mycreator-settings-model-picker --strict` 与 `openspec validate --all --strict`，确认全部通过并记录结果

## Workflow follow-up

- 用户明确批准本 change 后再开始实施；实施前保持 `MyCreatorPlugin/` 业务源码不变。
- 6.4 的人工 DSH 界面验收尚未完成：当前执行环境没有可交互的浏览器/DSH 界面控制能力；请用户在 DSH 中刷新插件后按 6.4 逐项验收并记录结果。
- 全部任务与人工验收完成后，按用户确认归档本 change，并将 delta 合入 `openspec/specs/`。
- 如需把图片与视频默认模型拆成独立服务商 Tab，应先由用户决定是否另建 change，不在本 change 中暗含实现。
