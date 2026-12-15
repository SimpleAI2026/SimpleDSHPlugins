# Spec Delta

## Purpose

以构建期可重复流程维护灵感案例库：登记来源与许可、抽取并归一案例、剔除无图条目、去重、过滤不安全内容，把每个案例库的一个或多个 JSON 与必要的本地图片打包为 zip。案例 `image` 保持原始公开 URL 或必要的本地图；列表缩略图由 `mycreator-inspiration-thumbnail-pipeline` 单独定义。

## ADDED Requirements

### Requirement: 来源登记与准入

目录构建 MUST 从版本控制的来源登记表读取允许来源。每个来源 MUST 记录仓库、锁定提交或快照版本、许可、署名、抽取适配器、归属案例库与案例优先级。未登记来源、没有可再分发许可或无法确认许可的来源 MUST NOT 进入构建，且 MUST 在构建报告中记录排除原因。

#### Scenario: 未登记来源被拒绝

- **WHEN** 构建配置中新增一个仓库但没有来源登记条目
- **THEN** 该仓库的案例不会进入案例库，构建报告指出未登记原因

#### Scenario: 无许可来源不进入目录

- **WHEN** 构建尝试读取 `gpt4o-image-prompts` 且登记表中没有可再分发许可
- **THEN** 该来源被拒绝，其 1,050 条案例与 1,269 张图片不进入包或资产

#### Scenario: 来源只归属一个案例库

- **WHEN** 来源登记表为一个来源声明多个案例库
- **THEN** 构建失败并要求拆分来源或选择唯一归属，避免同一来源被重复计数

### Requirement: 来源许可与署名元数据准确

来源的版本、许可、署名和仓库 MUST 以锁定的上游快照为准，MUST NOT 沿用二级快照（如 `dsh-image-gen`）的许可标签。当仓库 `LICENSE` 与 README 徽标或附加声明不一致时，构建 MUST 记录实际文件许可、附加署名要求和差异说明，并在 NOTICE 中体现。

#### Scenario: 修正二级快照许可

- **WHEN** 构建当前 `awesome-gpt-image-2` 与 `handraw-style` 快照
- **THEN** 来源许可记录为上游的 MIT / MIT with attribution，而不是旧快照的 Apache-2.0

#### Scenario: 许可声明不一致仍有记录

- **WHEN** `Awesome-Nano-Banana-images` 的 LICENSE 文件为 Apache-2.0 而 README 徽标为 CC BY 4.0
- **THEN** 来源元数据和 NOTICE 同时记录该差异，并保留上游要求的署名信息

#### Scenario: 缺少许可元数据阻断发布

- **WHEN** 某个待发布来源缺少仓库地址、许可或署名
- **THEN** 目录构建失败，不产出含该来源的发布包

### Requirement: 构建期抽取与统一 case 归一

构建 MUST 使用每个来源的专用适配器从 Markdown 或 JSON 中抽取案例，并输出统一 case schema：`id`、`name`、`type`、`prompt`、`description`、`source`、`sourceId`、`image`、`category` 必须存在；缺少名称、完整 Prompt 或 `image` 的条目 MUST 被丢弃并计入报告。`description` 优先取上游描述，缺失时由 Prompt 生成确定性摘要；原始图片地址必须保留，缩略图处理不得改写该字段。

#### Scenario: Markdown 来源抽取

- **WHEN** 构建读取 EvoLink、GPT-Image2-Skill、ZeroLu、YouMind 或 PicoTrex 的 Markdown
- **THEN** 每条允许案例都得到统一字段、可解析的图片来源与上游分类信息，作者或来源链接被保留

#### Scenario: 无图或无 Prompt 条目被丢弃并报告

- **WHEN** 某条目缺少 Prompt，或既没有可用图片 URL 也没有本地兜底图
- **THEN** 该条目不出现在案例 JSON 中，构建报告记录来源、条目和丢弃原因

#### Scenario: 描述缺失仍有摘要

- **WHEN** 上游没有描述字段但提供完整 Prompt
- **THEN** 构建生成非空纯文本 `description`，不改变 Prompt，也不伪造来源信息

#### Scenario: 连续构建结果确定

- **WHEN** 使用相同上游快照与登记配置连续构建两次
- **THEN** case 的集合、标识、规范分类、字段内容、排序与图片地址一致

### Requirement: 跨来源去重

构建 MUST 在同一案例库内、不同来源之间按规范化完整 Prompt 与 `type` 执行确定性去重。同一来源的不同 native ID MUST 保留，避免破坏既有案例 ID 与收藏。被合并的重复案例 MUST 保留全部已知作者与来源链接，供详情展示；同一 Prompt 在 GPT Images 与 Nano Banana 中对应不同模型家族时 MAY 分别保留。

#### Scenario: 重复案例合并署名

- **WHEN** EvoLink 与另一个 GPT Images 来源提供规范化后相同的 Prompt
- **THEN** 案例库只保留一个案例，但详情中保留两个来源的作者/来源链接

#### Scenario: 跨模型案例库保留独立案例

- **WHEN** 同一 Prompt 在 GPT Images 和 Nano Banana 中分别有不同模型的案例
- **THEN** 两个案例库可各保留一条，不跨库删除

#### Scenario: 同来源保留不同 native ID

- **WHEN** 同一来源提供两个 native ID 不同的相同 Prompt
- **THEN** 构建保留两条，以维持既有案例 ID 与收藏稳定

#### Scenario: 去重优先级固定

- **WHEN** 两个来源同时提供同一案例且登记优先级相同
- **THEN** 按来源 ID 与案例 ID 的字典序确定保留项，重复构建结果不变

### Requirement: 内容安全过滤

构建 MUST 排除来源标记为 NSFW 的案例，以及显式色情、未成年人性化或违法内容。该过滤 MUST 在抽取阶段执行并记录数量；MUST NOT 通过改写、裁剪或替换 Prompt 让被排除内容进入案例库。无法确认安全性的条目 MUST 默认排除。

#### Scenario: 排除 glidea NSFW 分类

- **WHEN** 构建读取 `banana-prompt-quicker/prompts.json`
- **THEN** 33 条 NSFW 分类案例被排除，Nano Banana 只保留约 290 条该来源的 SFW 案例

#### Scenario: 屏蔽内容不进入包与收藏

- **WHEN** 构建完成并加载案例库
- **THEN** 被排除条目没有 Prompt、卡片、图片地址、包内图片或收藏标识

#### Scenario: 安全状态不确定

- **WHEN** 某来源条目没有分类字段且人工审核未确认
- **THEN** 该条目不进入案例库，并在报告中标记为待确认

### Requirement: image 字段的 URL 优先与本地兜底

能获得公开图片 URL 的案例 MUST 直接写入 `image`；只有没有公开 URL、但来源提供可用本地图时，才可把图压缩为包内 `image`。该本地图 MUST 为 WebP、长边不超过 1,024 像素、单张不超过 100KB。每条案例 MUST 恰有一个 `image`；无 URL 且无本地图的案例 MUST 剔除。缩略图下载与打包由 `mycreator-inspiration-thumbnail-pipeline` 定义，不改变本字段规则。`assets/inspiration/` 下索引、zip、缩略图与包内兜底图合计 MUST 不超过 50MB。

#### Scenario: 首选 URL

- **WHEN** 某来源条目带有可公开访问的图片 URL
- **THEN** 构建把它写入 `image`，不为该字段下载原图或产生原图条目；独立缩略图可以另行生成

#### Scenario: 无 URL 时使用本地图

- **WHEN** 某来源条目只有本地图片且没有可用公开 URL
- **THEN** 构建把该图压缩为限额内 WebP 放进对应案例库 zip，`image` 使用包内相对路径

#### Scenario: 图片预算门禁

- **WHEN** 构建完成并统计 `assets/inspiration/` 总大小
- **THEN** 合计不超过 50MB；若超出则构建失败，要求继续使用 URL 或减少本地图片来源

#### Scenario: 不收集多条输出图

- **WHEN** 上游一个案例提供多张生成输出
- **THEN** 只选一个代表图片地址，其余输出通过原始来源查看

### Requirement: 构建生成案例库 zip 与索引

构建 MUST 为每个案例库生成一个 zip，并在 `assets/inspiration/` 生成轻量索引。每个 zip MUST 包含 `manifest.json`、一个或多个统一 schema 的案例 JSON 和所有包内图片；MUST NOT 生成散落的案例 JSON 或按来源散落的图片文件。构建 MUST 清理旧松散资产，保证索引、manifest、案例文件和图片互相引用一致。

#### Scenario: 三个库各生成一个 zip

- **WHEN** 构建完成
- **THEN** `assets/inspiration/` 下存在三个库的 zip、一个库索引和来源许可说明，不存在旧的 `awesome-gpt-image-2/`、`handraw-style/` 图片目录

#### Scenario: 清理过期文件

- **WHEN** 某来源刷新后案例被删除或 ID 变化
- **THEN** 旧条目及其包内图片不再存在，索引和 manifest 的案例数与文件一致

### Requirement: 运行时与构建期解耦

生成后的库索引、案例库 zip、来源许可与署名文档 MUST 随插件发布。运行时源码 MUST NOT 引用 `thirdparty/` 路径、MUST NOT 从旧 data JSON 加载案例、Host MUST NOT 在浏览、搜索或图片读取时访问外网；案例目录、Prompt 与搜索在离线环境仍可用。客户端如需加载 HTTP(S) 图片 URL，由客户端直接请求，不经过 Host 代理。

#### Scenario: 无仓库留档仍可加载

- **WHEN** 插件安装在不含 `thirdparty/` 的 DSH 环境中
- **THEN** 三个案例库都能读取索引与 zip，搜索、筛选、收藏与「做同款」可用

#### Scenario: Host 不访问上游

- **WHEN** 用户浏览卡片、打开详情或请求包内图片
- **THEN** Host 只读取本地包，不抓取远程图片 URL

#### Scenario: 发布包包含所需文件

- **WHEN** 检查插件发布包文件清单
- **THEN** 包含库索引、三个案例库 zip、`NOTICE` 与来源许可/署名说明，不包含旧 data JSON 与旧松散图片

### Requirement: 构建报告与刷新流程

构建 MUST 产出机器可读的来源报告，至少包含每个来源的原始条目数、保留数、去重丢失数、无图/无 Prompt 丢弃数、安全排除数、许可状态与 URL/本地兜底图片数量。维护者 MUST 能在更新 `thirdparty/` 留档到登记提交后，通过构建命令重新抽取、归一、去重、打包并生成索引；该流程 MUST 保留既有案例的稳定 ID，并 MUST NOT 在插件运行时自动检查更新。

#### Scenario: 报告可审计

- **WHEN** 构建结束
- **THEN** 报告列出 13 个候选来源的准入结论，以及 10 个已纳入来源的保留、丢弃、去重、安全与图片来源计数

#### Scenario: 刷新保留稳定标识

- **WHEN** 维护者更新 `handraw-style` 快照并重新构建
- **THEN** 既有 `s-001` 等案例仍使用原标识，新案例获得确定性标识

#### Scenario: 无运行时更新器

- **WHEN** 用户正常打开灵感页
- **THEN** 不会出现检查更新、远程刷新或缓存清理操作，也不会请求上游仓库

### Requirement: 构建门禁阻断不合格目录

构建与测试 MUST 校验：三个案例库满足最低案例量；GPT Images 与 Nano Banana 只包含允许来源；被排除来源均不出现在索引、zip 与图片中；没有 NSFW 或待确认案例；每个案例都有非空的 URL 或包内图片地址；包内图片存在、合规且位于对应 zip；索引与 manifest 一致；运行时模块不含 `thirdparty/` 或旧 data 引用。任一校验失败 MUST 阻断构建或测试通过。

#### Scenario: 数量不足阻断

- **WHEN** 刷新后 GPT Images 少于 1,300 条或 Nano Banana 少于 600 条
- **THEN** 构建门禁失败，不生成可发布包

#### Scenario: 出现禁止来源阻断

- **WHEN** 索引或案例 JSON 中出现 `gpt4o-image-prompts`、`awesome-image-video-prompts` 或 `ai-image-prompts-skill` 的案例
- **THEN** 测试失败并指向来源登记表或适配器

#### Scenario: 图片缺失或不一致阻断

- **WHEN** 任一案例没有非空 `image`，或包内图片不存在、超出尺寸/体积限制或不被 manifest/索引引用
- **THEN** 构建或测试失败，并输出具体来源与案例标识
