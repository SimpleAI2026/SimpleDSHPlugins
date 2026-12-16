# Spec Delta

## Purpose

规定 MyCreator 多服务商预置、官方文档入口、MiniMax 端点切换、渠道配置写入与密钥沿用、固定密钥掩码、密钥行连接探测、默认图片/视频模型下拉及绑定校验，以及旧 `mote` 配置的兼容边界，使用户只需选择服务商并填写 API Key 即可安全完成配置和连接验证。

## ADDED Requirements

### Requirement: 多服务商官方渠道预置与默认 MiniMax

控制台设置 MUST 提供 MiniMax、秘塔 AI（Metaso）、火山方舟、阿里云百炼、可灵、智谱、Vidu、腾讯 TokenHub、百度千帆、OpenAI、Google Gemini 及既有 SiliconFlow 预设。默认渠道 MUST 为 MiniMax Global；无已保存渠道时 MUST 以其回填。预置端点、模型、能力与文档地址 MUST 来自同一目录并与 README 一致。

#### Scenario: 首次打开设置可选择的官方服务商完整

- **WHEN** 用户首次进入「渠道与控制台设置」并展开服务商选择器
- **THEN** 可选择十一家文档覆盖的官方服务商及 SiliconFlow，MiniMax Global 已作为默认条目启用，且不要求填写驱动或模型清单

#### Scenario: 空配置回填默认渠道而不是空列表

- **WHEN** 保存请求携带空的 `channels` 数组
- **THEN** Host 以默认 MiniMax 渠道回填并返回成功与当前状态，不出现「无任何渠道」的静默空态

### Requirement: MiniMax 端点切换

MiniMax 渠道 MUST 支持 `https://api.minimax.io`（Global，默认）与 `https://api.minimax.cn`（国内）预设，切换 MUST 保留已有密钥与模型选择；旧 `https://api.minimaxi.com` 配置 MUST 继续可用。预设文案 MUST 明确区分 Global 与国内端点。

#### Scenario: 切到国内端点不丢密钥

- **WHEN** 用户已在 MiniMax 渠道保存密钥，随后把端点切到国内并保存
- **THEN** 渠道 `baseUrl` 变为 `https://api.minimax.cn`，密钥沿用，`mycreator_models` 返回该端点下的模型目录

### Requirement: 服务商官方文档链接

服务商选择控件旁 MUST 展示当前预设的官方文档链接，链接地址 MUST 与 SDK 预设中的文档入口一致，并具备中英文无障碍名称。站外链接 MUST 使用新窗口安全打开且包含 `rel="noopener noreferrer"`；切换服务商时 MUST 同步更新，不得跳到上一服务商文档。

#### Scenario: MiniMax 文档入口与当前预设一致

- **WHEN** 用户选择 MiniMax Global 并点击服务商旁边的「查看官方文档」
- **THEN** 新窗口打开 MiniMax 国际站官方文档，链接带有安全 `rel` 属性且可被键盘聚焦

#### Scenario: 切换服务商同步更新链接

- **WHEN** 用户从 MiniMax 切换为 Vidu、Google Gemini 或 Metaso
- **THEN** 文档链接分别更新为对应官方文档入口，Metaso 指向 `https://metaso.cn/minimax-h3/api-docs`，不保留 MiniMax 地址

### Requirement: 渠道配置写入的确定性

渠道写入 MUST 满足：`id` 由预设或自动生成且 MUST 唯一（重复 id 去重保留首个）；提交空 `id` MUST 被拒绝并返回可读错误；留空 `apiKey` MUST 按 `id` 沿用该渠道既有密钥（不存在则保持未配置）；`name` 留空 MUST 回落为 `id`；保存结果 MUST 回显规范化后的渠道列表。前端渠道卡片的 `id` MUST 为只读展示，新增自定义渠道 MUST 自动分配不冲突的 `custom-N`。

#### Scenario: 重复 id 不会互相覆盖密钥

- **WHEN** 提交的渠道列表里出现两个相同 `id` 的条目
- **THEN** Host 只保留首个，第二个被丢弃且返回的渠道列表无重复 `id`，密钥不会串到另一条

#### Scenario: 留空密钥沿用旧值

- **WHEN** 用户只修改渠道名称或模型清单并把 API Key 留空提交
- **THEN** 该渠道既有密钥保持不变，`configured` 仍为 `true`

#### Scenario: 空 id 明确报错

- **WHEN** 提交的渠道条目缺少 `id`
- **THEN** 接口返回 400 与可读错误信息，前端显示该错误且不修改当前配置

### Requirement: 默认模型与渠道引用有效性

默认图片/视频模型 MUST 使用 `JimengSelect`，选项 MUST 来自当前选中服务商的对应类型模型目录，MUST NOT 使用自由文本或只读固定值。切换服务商 MUST 回落到其默认模型；无视频能力时 MUST 显示不支持并清空视频绑定。保存时 MUST 校验模型、渠道及类型匹配，失效引用 MUST 清理并可见提示。

#### Scenario: 默认模型下拉只列当前服务商可用模型

- **WHEN** 用户打开设置修改默认图片模型或默认视频模型
- **THEN** 两个选择器分别只列当前服务商的图片与视频模型，选中值写回配置并被后续生成使用

#### Scenario: 切换服务商回落其默认模型

- **WHEN** 用户从 MiniMax 切换到火山方舟或 Google Gemini
- **THEN** 图片和视频默认值更新为目标服务商预设模型，不保留上一服务商无法解析的模型 ID

#### Scenario: 图片专用服务商不提供视频默认值

- **WHEN** 用户切换到 OpenAI 或 SiliconFlow
- **THEN** 图片模型仍可下拉选择，视频模型显示当前服务商不支持且不可提交，保存后视频渠道与模型绑定为空

#### Scenario: 渠道被删除后引用被清理

- **WHEN** 用户删除了某个渠道但其 id 仍被 `imageChannelId` 引用
- **THEN** 保存后该引用被清空，状态里 `imageChannelId` 为空字符串，生成回退到默认可用渠道

### Requirement: 旧配置兼容与入口收敛

智谱 MUST 作为官方 SDK 服务商预置出现并支持 `ZHIPU_API_KEY` 注入；既有 `zhipu` 渠道 MUST 保留原 id、密钥与可调用性。设置弹窗 MUST 以服务商预设隐藏驱动细节，不得提供新增 `mote` 的入口；历史 `driver: 'mote'` 配置 MUST 继续由 Host 归一化执行并标为遗留渠道。

#### Scenario: 旧智谱渠道升级后仍可调用

- **WHEN** 用户升级前已保存过 `id: 'zhipu'` 的渠道配置
- **THEN** 升级后保留原 id 与密钥并改由 SDK 智谱适配器执行，也可在服务商预设中选择智谱

#### Scenario: 旧 mote 配置仍可执行

- **WHEN** 配置文件里存在 `driver: 'mote'` 的渠道
- **THEN** Host 按 `mote` 协议发起请求，设置弹窗把该驱动显示为只读的遗留标记而不提供新建入口

### Requirement: 文档与实现同步

`MyCreatorPlugin/README.md` MUST 与 SDK 和设置界面一致：列出多服务商端点、默认模型、图片/视频能力、官方文档地址和环境变量，提供独立 SDK 的 API Key 初始化与连接探测示例，并说明固定密钥掩码、留空沿用、探测不自动保存、OpenAI 无视频、阿里云专属域名与百度复杂视频输入等限制。

#### Scenario: 渠道表与设置界面一致

- **WHEN** 用户对照 README 渠道表在设置里添加渠道
- **THEN** 名称、`baseUrl`、模型清单、能力限制与文档链接逐项对得上，无多余或缺失的预置项


### Requirement: 已配置密钥固定掩码与安全沿用

渠道已配置密钥且用户未编辑时，API Key 输入框 MUST 显示固定 `********` 掩码；掩码 MUST 仅用于展示且长度不反映真实密钥。输入框实际编辑值 MUST 保持为空，Host MUST NOT 为展示掩码向 Client 下发真实密钥，留空保存 MUST 继续按渠道 `id` 沿用旧密钥。

#### Scenario: 已配置渠道显示固定掩码

- **WHEN** 用户打开一个 `configured: true` 的渠道设置且尚未输入新密钥
- **THEN** API Key 输入框内显示固定 `********`，界面不展示真实密钥、真实长度或部分明文

#### Scenario: 掩码不会被当成真实密钥提交

- **WHEN** 用户看到固定掩码后直接保存，或输入新密钥后再清空并保存
- **THEN** 提交中的 `apiKey` 为空字符串而非 `********`，Host 沿用该渠道原密钥并保持 `configured: true`

#### Scenario: 状态与错误不泄露真实密钥

- **WHEN** Client 获取渠道状态、保存配置或接收包含请求信息的错误
- **THEN** 返回数据与错误文本不包含真实 API Key，掩码只存在于 Client 展示层

### Requirement: 密钥行连接探测入口与状态

「渠道与控制台设置」的 API Key 配置行 MUST 提供非提交类型的「测试连接」按钮，并展示探测中、成功、失败或不支持状态。未配置且未输入新密钥时 MUST 禁用，探测中 MUST 防止重复发起；成功结果可包含真实返回的模型数量，失败信息 MUST 可读且脱敏。

#### Scenario: 探测按钮位于密钥行并防止重复点击

- **WHEN** 用户查看可用渠道的 API Key 配置行并开始一次探测
- **THEN** 同行显示「测试连接」按钮，点击不会提交表单，进行中按钮显示探测状态且不能再次发起

#### Scenario: 成功、失败与不支持均明确可见

- **WHEN** Host 返回连接成功、鉴权/网络失败或 `probe_unsupported`
- **THEN** 界面分别显示连接成功及可选模型数量、脱敏失败原因、当前服务商暂不支持自动探测，不将失败或不支持显示为成功

### Requirement: 探测密钥来源与请求生命周期

探测 MUST 支持未保存的新密钥和 Host 已保存密钥：输入非空时使用新值且不自动保存，留空时仅依赖渠道 `id` 使用已存值。切换服务商、修改密钥或关闭弹窗 MUST 使旧探测失效并取消请求，迟到结果 MUST NOT 覆盖当前状态。探测 MUST NOT 保存本次新密钥输入、修改渠道配置或默认模型，MUST NOT 写入生成 Client 缓存；使用已保存密钥探测成功时，连接验证状态按 `polish-mycreator-settings-model-picker` 独立记录。

#### Scenario: 留空探测使用已保存密钥

- **WHEN** 已配置渠道的密钥输入框仅显示固定掩码，用户点击「测试连接」
- **THEN** 请求不携带掩码或新密钥，Host 按当前渠道 `id` 使用已保存密钥完成一次真实探测

#### Scenario: 新密钥探测成功不等于已保存

- **WHEN** 用户在未配置渠道输入新密钥并探测成功，但尚未点击保存
- **THEN** 界面只显示本次连接可用，渠道仍保持未保存状态，配置、默认绑定与后续生成使用的密钥均未改变

#### Scenario: 已保存密钥探测成功记录连接验证

- **WHEN** 已配置渠道使用 Host 已保存密钥探测成功
- **THEN** Host 在独立验证记录中标记该渠道的 `verified` 连接验证状态；该变化不保存新密钥输入、不修改渠道配置、默认绑定或生成缓存

#### Scenario: 切换服务商后旧结果被忽略

- **WHEN** 一次探测尚未结束时用户切换服务商或关闭弹窗
- **THEN** 原请求被取消，其迟到成功或失败结果不写入新服务商界面，也不会在卸载后更新组件
