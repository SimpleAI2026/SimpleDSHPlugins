# Spec Delta

## Purpose

规定 MyCreator 控制台设置面板中外观复选框的主题化呈现、默认模型卡片的已配置服务商 Tab、默认模型绑定保存，以及多服务商配置在保存与历史加载后的可用性。

## ADDED Requirements

### Requirement: 外观复选框遵循主题且不显示黑色

控制台设置「模式显示」中的「显示游戏」「显示小说」复选框 MUST 使用 `--mc-*` 语义令牌自绘，MUST NOT 呈现浏览器默认的纯黑复选框。未选中、选中、悬停、键盘焦点与禁用态在浅色和深色主题下 MUST 清晰可辨；选中态 MUST 使用主题强调色以及与之对比的勾选标记，MUST NOT 在主题样式中写死黑色。标签关联、Space 键切换和本地持久化 MUST 保持不变。

#### Scenario: 浅色与深色主题下复选框均不是黑色

- **WHEN** 用户在浅色主题和深色主题下分别打开「渠道与控制台设置」的模式显示区
- **THEN** 两个复选框的未选中与选中状态都由主题令牌绘制，不出现纯黑方块，选中标记与背景可区分

#### Scenario: 复选框保持键盘与标签语义

- **WHEN** 用户用 Tab 聚焦复选框并按 Space，或点击标签文字
- **THEN** 对应开关切换并持久化，标签文字、焦点轮廓与 `aria-label` 仍然有效

### Requirement: 默认模型卡片只展示连接测试成功的服务商 Tab

「默认模型」卡片 MUST 以 `tablist` 展示至少一次连接测试成功的预置服务商 Tab。仅已保存 API Key 但从未测试成功的服务商 MUST NOT 获得 Tab 资格。Tab MUST 按 `providerPresets` 顺序稳定排列；无已验证服务商时 MUST 显示引导配置并测试连接的空态，MUST NOT 渲染空下拉。

#### Scenario: 多个已验证服务商按预设顺序成为 Tab

- **WHEN** 用户已保存 MiniMax 与火山方舟的 API Key，并分别连接测试成功
- **THEN** 卡片出现按预设顺序排列的 MiniMax 与火山方舟 Tab，未进入测试成功状态的服务商不出现，默认图片/视频模型下拉随当前 Tab 渲染

#### Scenario: 仅配置但未测试服务商时不显示 Tab

- **WHEN** 用户为某个服务商保存了 API Key 但从未执行连接测试，或测试尚未成功
- **THEN** 默认模型卡片保持引导空态，不出现该服务商 Tab，也不渲染不可用的模型下拉

#### Scenario: 新密钥探测成功立即获得临时 Tab

- **WHEN** 用户为尚未保存密钥的服务商输入新密钥并点击「测试连接」成功，但尚未保存设置
- **THEN** 当前设置会话的默认模型 Tab 立即出现该服务商，保存该密钥后验证状态持久化

### Requirement: 切换默认模型 Tab 重置模型目录

切换默认模型 Tab MUST 将图片/视频默认模型选项切换为目标服务商对应类型的模型目录，并把选择重置为该服务商可用默认模型；MUST NOT 保留其他服务商无法解析的模型 ID。目标服务商无视频能力时 MUST 禁用视频默认模型并清空视频选择。

#### Scenario: 切到图片专用服务商时清空视频默认

- **WHEN** 用户从 MiniMax 默认模型 Tab 切换到仅支持图片的 OpenAI Images Tab
- **THEN** 图片模型下拉更新为 OpenAI Images 的图片模型并选中该服务商默认图片模型，视频模型下拉被禁用且值为空

#### Scenario: 切换 Tab 不残留上一服务商模型

- **WHEN** 用户已在 MiniMax Tab 选中 `MiniMax-Hailuo-2.3`，再切换到火山方舟 Tab
- **THEN** 视频默认值变为火山方舟可用的视频模型，不保留 `MiniMax-Hailuo-2.3`，后续保存不会提交无效模型

### Requirement: 默认模型 Tab 初始选择与失效回落

默认模型卡片打开时 MUST 先选中 `imageChannelId` 指向的已验证服务商，其次选中 `videoChannelId` 指向的已验证服务商，再次选中「服务商」配置区当前已验证的预设，最后选中第一个已验证服务商。配置变化或保存后若当前 Tab 不再已验证，MUST 回落到第一个已验证服务商或空态。

#### Scenario: 优先恢复已保存的默认模型绑定

- **WHEN** 配置中 `imageChannelId` 指向已验证的火山方舟，而服务商配置区当前展示 MiniMax
- **THEN** 默认模型卡片初始选中火山方舟 Tab，而不是 MiniMax

#### Scenario: 当前 Tab 的服务商不再已验证

- **WHEN** 当前选中的默认模型服务商在配置更新后不再存在或不再处于已验证状态
- **THEN** Tab 回落到下一个已验证服务商；没有已验证服务商时显示空态，不保留悬空的模型绑定

### Requirement: 默认模型 Tab 具备可访问语义与键盘导航

默认模型 Tab MUST 暴露 `tablist` / `tab` 角色、`aria-selected` 与关联面板，并支持左右方向键、Home、End 切换及 Enter/Space 激活；焦点 MUST 在可用 Tab 间循环。Tab 标签 MUST 使用服务商显示名并随语言切换。

#### Scenario: 方向键切换默认模型服务商

- **WHEN** 焦点位于默认模型 Tab 栏并按 ArrowRight
- **THEN** 焦点与 `aria-selected` 移动到下一个已配置服务商，关联面板里的图片/视频下拉同步切换，其他 Tab 的 `aria-selected` 为 `false`

#### Scenario: Home 与 End 定位首尾 Tab

- **WHEN** 用户在 Tab 栏按 Home 或 End
- **THEN** 焦点与选中态分别移动到第一个或最后一个已配置服务商 Tab

### Requirement: 默认模型绑定保存到当前 Tab 服务商

保存设置时，`imageChannelId` / `videoChannelId` MUST 绑定当前默认模型 Tab 的服务商，图片/视频模型 MUST 属于该渠道与类型；「服务商」配置区当前编辑的预设 MUST NOT 覆盖该绑定。尚无已验证 Tab 时，首次保存 MUST 绑定本次配置区正在保存密钥的服务商，但该服务商通过连接测试前 Tab 不出现。无视频能力时 MUST 保存空视频模型与空视频渠道。

#### Scenario: 配置区预设与默认模型 Tab 不同

- **WHEN** 用户在「服务商」配置区查看 MiniMax 密钥，同时在默认模型卡片选中火山方舟 Tab 并保存
- **THEN** 保存载荷的 `imageChannelId` / `videoChannelId` 为火山方舟，默认模型为火山方舟目录内的模型，不被 MiniMax 预设覆盖

#### Scenario: 模型与渠道不匹配时保存被拒绝

- **WHEN** 保存请求把某渠道的模型 ID 与另一渠道的默认绑定一起提交
- **THEN** Host 返回可读错误，设置不落盘，默认模型绑定保持不变

#### Scenario: 首次配置服务商并测试成功后出现 Tab

- **WHEN** 用户尚无任何已验证服务商，在配置区为 MiniMax 输入密钥并测试连接成功，随后保存
- **THEN** 保存以 MiniMax 作为默认图片/视频渠道并写入其预设默认模型；保存后 MiniMax 验证状态持久化，默认模型卡片出现 MiniMax Tab

### Requirement: 保存设置不禁用其他已配置渠道

保存任一服务商配置 MUST NOT 把其他已配置渠道改为禁用或从媒体模型目录移除，也 MUST NOT 使未配置服务商变为可用。新增保存成功的服务商 MUST 在保存后进入默认模型 Tab 与媒体模型目录；既有自定义与遗留渠道的 `enabled` 语义 MUST 保留。

#### Scenario: 配置第二个服务商后两个都保持可用

- **WHEN** 用户已配置 MiniMax，再配置并保存火山方舟的 API Key
- **THEN** MiniMax 与火山方舟都保持可用，两个服务商的模型都出现在媒体模型目录中，MiniMax 不被写成 `enabled: false`

#### Scenario: 保存不改变遗留自定义渠道语义

- **WHEN** 配置中存在一个已启用的自定义或遗留 `mote` 渠道，用户保存新的预置服务商
- **THEN** 该自定义渠道保持原有启用状态与密钥，不因保存预置服务商而被动禁用或启用

### Requirement: 历史已配置预置服务商自动恢复可用

预置服务商的可用性 MUST 以已保存密钥和有效端点判定。历史配置中已保存密钥但因旧保存逻辑为 `enabled: false` 的预置服务商 MUST 在加载或保存后恢复可用，无需重填密钥；自定义与遗留 `mote` 渠道 MUST 继续遵循其 `enabled` 字段。

#### Scenario: 旧配置中已保存密钥但被禁用的预置服务商恢复

- **WHEN** 配置里已有 MiniMax 和 Google Gemini 的密钥，但 Google 因旧保存逻辑为 `enabled: false`，用户启动插件或重新加载配置
- **THEN** Google 与 MiniMax 都出现在媒体模型目录中，Google 无需重新输入密钥；未通过连接测试的服务商仍不进入默认模型 Tab

#### Scenario: 显式禁用的自定义渠道仍不可用

- **WHEN** 配置中的自定义或 `mote` 渠道带密钥但 `enabled: false`
- **THEN** 该渠道保持不可用，不因预置服务商恢复逻辑被强制启用

### Requirement: 已保存密钥探测成功持久化验证状态

使用 Host 已保存密钥连接测试成功 MUST 立即把该渠道标记为已验证并持久化，后续打开设置无需重新测试。后续探测失败 MUST NOT 撤销既有已验证状态；渠道从配置中删除或保存时不再有可用 API Key 时 MUST 清除该标记。连接验证状态 MUST 独立于渠道配置持久化，不修改渠道配置 schema；Host 状态的渠道对象 MUST 下发 `verified` 布尔标记（缺省 `false`）且不含密钥。

#### Scenario: 保存密钥探测成功后重新打开仍是已验证

- **WHEN** 用户对已保存密钥的 MiniMax 点击「测试连接」成功，关闭并重新打开渠道设置
- **THEN** MiniMax 仍处于已验证状态，默认模型卡片保留 MiniMax Tab，无需重新测试

#### Scenario: 后续探测失败不撤销已验证状态

- **WHEN** 某渠道已连接测试成功，之后的一次测试因网络或鉴权返回失败
- **THEN** 该渠道的已验证状态与默认模型 Tab 保持，失败只显示当前探测错误

#### Scenario: 没有验证记录时按未验证处理

- **WHEN** 配置中的渠道没有任何连接验证记录
- **THEN** Host 以 `verified: false` 读取该渠道，渠道仍可用于媒体模型目录，但 MUST NOT 出现在默认模型 Tab，直到连接测试成功

### Requirement: 未保存新密钥测试成功先会话生效并在保存时持久化

使用本次新输入密钥连接测试成功 MUST 在当前设置会话内立即获得默认模型 Tab；修改该密钥或切换服务商 MUST 撤销尚未保存的临时资格。保存该密钥时 MUST 一并持久化已验证状态，保存设置 MUST 保留其他渠道已有的已验证状态。

#### Scenario: 新密钥测试成功不保存即出现临时 Tab

- **WHEN** 用户为未配置的 OpenAI Images 输入新密钥并测试连接成功，尚未点击保存
- **THEN** 当前设置会话的默认模型卡片立即出现 OpenAI Images Tab，但密钥仍未保存

#### Scenario: 修改未保存密钥撤销临时验证

- **WHEN** 用户输入新密钥测试成功后，在保存前修改该密钥内容
- **THEN** 尚未持久化的临时 Tab 资格撤销，直到再次测试成功或保存已验证过的密钥

#### Scenario: 保存新密钥同时持久化验证状态

- **WHEN** 用户输入新密钥并测试连接成功后点击保存，随后重新打开渠道设置
- **THEN** 密钥与已验证状态一并保存，默认模型卡片仍保留该服务商 Tab
