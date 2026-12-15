# Spec Delta

## Purpose

定义 22 个视频案例来源的许可、封面与案例量准入，混合来源按模型拆分到 Seedance、广告视频、其他视频三个案例库，并复用统一 case schema 与 zip 包生成可验证的视频目录。

## ADDED Requirements

### Requirement: 22 个视频来源完整登记与准入

视频来源登记 MUST 覆盖文档中的 22 个视频来源，逐条记录仓库、锁定提交、许可、署名、目标视频库或排除结论。只有满足可再分发许可、可用图片封面且属于本次精选范围的 5 个来源 MAY 进入构建；其余 17 个来源 MUST 保持排除，不得进入索引、案例 JSON、搜索、收藏或计数。

#### Scenario: 来源登记覆盖 22 个视频候选

- **WHEN** 构建读取视频来源登记
- **THEN** 登记中存在且仅存在文档列出的 22 个视频来源，其中 5 个标记为纳入、17 个标记为排除并带有原因

#### Scenario: 仅五个来源进入视频库

- **WHEN** 构建产物加载完成
- **THEN** 三个视频库的来源只来自 `awesome-ai-video-prompts`、`awesome-seedance-2-prompts`、`awesome-grok-imagine-prompts`、`awesome-ad-video-prompts` 与 `awesome-seedance-2-5-prompts`

#### Scenario: 未准入来源不进入产物

- **WHEN** 检查索引、三个视频 zip、搜索结果与构建计数
- **THEN** 不出现 `GokuScraper-seedance-2-prompts-datasets`、`LearnPrompt-awesome-seedance`、`awesome-seedance`、`awesome-video-prompts`、`h3-prompt-journal`、`lanshu-awesome-ai-video-kit`、`awesome-seedance-2.5-prompts-skills`、`awesome-minimax-h3-prompts`、`awesome-MiniMax-H3-cases`、`awesome_sora2_prompt`、`awesome-seedance-2.5-prompts`、`awesome-veo3-videos`、`xianyu110-awesome-minimax-h3-prompts`、`Awesome-Veo3-Prompts`、`awesome-seedance-prompts`、`awesome-tiktok-shop-video-prompts` 与 `awesome-image-video-prompts` 的案例、数量或来源入口

### Requirement: 视频案例复用统一 case schema

所有视频案例 MUST 继续使用统一 case schema v1，不新增、重命名或升级必填字段。每条 MUST 包含 `id`、`name`、`type`、`prompt`、`description`、`source`、`sourceId`、`image` 与 `category`，其中 `type` MUST 为 `video`。`image` MUST 是有效 HTTP(S) URL 或该库 zip 内的 WebP 路径；无可用封面的案例 MUST 在构建时剔除；视频库 zip MUST NOT 包含视频文件。

#### Scenario: 视频包案例通过统一 schema 校验

- **WHEN** Host 读取任一视频库 zip 的 manifest 与案例 JSON
- **THEN** 所有案例的必填字段、`type: "video"`、`image` 地址和 `libraryId` 均通过现有统一 schema 校验

#### Scenario: 无封面或无 Prompt 的视频案例不进入目录

- **WHEN** 构建遇到只有视频链接、没有可用图片封面或缺少完整 Prompt 的视频案例
- **THEN** 该案例不出现在任何视频库，构建报告记录相应剔除项

#### Scenario: 视频库包不包含视频文件

- **WHEN** 检查三个视频库 zip 的条目
- **THEN** 只包含 manifest、案例 JSON 与需要随包的必要图片，不包含 `.mp4`、`.webm` 或其他视频文件

### Requirement: 混合来源按模型显式拆分

同一来源 MAY 向多个视频库贡献案例，但每条案例 MUST 只进入一个库。`awesome-ai-video-prompts` 的 Seedance 2.5 案例 MUST 进入 Seedance，Hailuo 3 与 Wan 3.0 案例 MUST 进入其他视频。路由 MUST 由适配器对已登记模型目录的显式映射决定，MUST NOT 根据标题或 Prompt 关键词猜测；遇到未登记模型 MUST 使构建失败并报告来源。

#### Scenario: Ofox 按模型拆分到两个库

- **WHEN** 构建拆分 `awesome-ai-video-prompts` 的案例
- **THEN** 151 条 Seedance 2.5 案例进入 Seedance，186 条 Hailuo 3 和 138 条 Wan 3.0 案例进入其他视频，没有案例同时进入两个库

#### Scenario: 未登记模型不静默归类

- **WHEN** 来源适配器遇到未在显式映射中登记的模型目录
- **THEN** 构建失败并指出该来源与模型，而不是把案例归入其他视频或丢弃后继续构建

#### Scenario: 来源元数据在两个库中一致

- **WHEN** 检查 Seedance 与其他视频的索引和 manifest 中的 `awesome-ai-video-prompts`
- **THEN** 两处都保留相同的仓库、锁定提交、许可与署名文本

### Requirement: 三个视频库独立打包并接入六库索引

构建 MUST 以 `seedance.zip`、`ad-video.zip`、`other-videos.zip` 取代 `videos.zip`。每个视频 zip MUST 包含 `manifest.json` 与一个或多个统一 case JSON；索引 MUST 按 GPT Images、Nano Banana、风格图鉴、Seedance、广告视频、其他视频顺序列出六个库及其包名、案例数和来源元数据；MUST NOT 再出现 `videos` 库或 `videos.zip`。

#### Scenario: 索引包含六个库且顺序固定

- **WHEN** 构建完成后读取 `assets/inspiration/index.json`
- **THEN** `libraries` 依次为 `gpt-images`、`nano-banana`、`styles`、`seedance`、`ad-video`、`other-videos`，总案例数为 3,634

#### Scenario: 视频库各自拥有独立包与 manifest

- **WHEN** 检查 `assets/inspiration/` 下的视频资产
- **THEN** 存在 `seedance.zip`、`ad-video.zip`、`other-videos.zip`，各自 manifest 的 `id`、`caseCount`、`caseFiles` 与 `sources` 和索引一致，且不存在 `videos.zip`

### Requirement: 拆分保留锁定快照全部已准入视频案例

当前锁定快照下，三个视频库合计 MUST 保留 758 条已准入视频案例：Seedance 279 条、广告视频 52 条、其他视频 427 条。每库内 MUST 按规范化 Prompt 与 `type` 跨来源去重，同来源不同 native ID MUST 保留；本次纳入的 5 个来源全部保留，拆分 MUST NOT 丢弃其案例或改写既有案例 ID。使用相同输入重复构建 MUST 产生相同案例数量、案例 ID 与顺序。

#### Scenario: 锁定快照拆分计数正确

- **WHEN** 使用当前锁定来源构建三个视频库
- **THEN** Seedance 为 279 条、广告视频为 52 条、其他视频为 427 条，合计 758 条，Goku 来源不进入任何视频库

#### Scenario: 拆分不丢失已纳入案例也不改写 ID

- **WHEN** 比较本次纳入的 5 个来源在拆分前的案例 ID 与拆分后三个视频库中的案例 ID
- **THEN** 两个集合一致，案例 ID 仍采用 `<sourceId>::<nativeId>` 形式

#### Scenario: 重复构建保持结果一致

- **WHEN** 使用相同来源快照与登记配置连续构建两次
- **THEN** 三个视频库的案例数量、案例 ID、库内顺序与包内条目一致

### Requirement: 视频内容安全过滤不因拆分失效

构建 MUST 对所有视频来源应用既有露骨内容安全过滤与上游安全标记；被安全过滤剔除的案例 MUST NOT 出现在任何视频库、封面、搜索、收藏或计数中。

#### Scenario: 安全过滤案例不回流到新库

- **WHEN** 使用包含安全过滤案例的来源快照重建三个视频库
- **THEN** 被剔除案例不出现在 Seedance、广告视频或其他视频的案例与封面中，构建报告保留其安全剔除计数

### Requirement: 构建报告逐来源记录裁决与归类

构建报告 MUST 逐条覆盖 22 个视频来源的纳入或排除结论，并对纳入来源记录原始数、保留数、去重数、无名数、无 Prompt 数、无图数、安全剔除数以及目标库。报告中的库计数与来源 MUST 与索引、manifest 和实际 zip 内容一致。

#### Scenario: 报告覆盖全部视频来源

- **WHEN** 构建完成后读取构建报告
- **THEN** 报告列出 22 个视频来源及各自的结论，纳入来源带有目标库与剔除统计，排除来源带有原因

#### Scenario: 报告与产物计数一致

- **WHEN** 比较构建报告的库计数、索引案例数与三个 zip 中的实际案例数
- **THEN** 三者完全一致，且 Ofox 在两个目标库中的保留数之和等于其未被去重的入库案例数

### Requirement: 视频来源许可与署名可追溯

每个视频库的索引摘要和 manifest MUST 列出该库实际贡献案例的来源及仓库、锁定提交、许可与署名；同一来源跨库出现时 MUST 使用相同元数据。未贡献案例的来源 MUST NOT 出现在该库来源列表中；许可缺失、权利不清或不在本次精选来源清单中的来源 MUST NOT 进入构建；每条案例存在上游作者或原始链接时 MUST 保留。

#### Scenario: 每个视频库只列实际来源

- **WHEN** 检查广告视频库的来源列表
- **THEN** 该库只列出 `awesome-ad-video-prompts`，其余来源元数据不出现在该库

#### Scenario: 来源作者与链接保留

- **WHEN** 用户查看来自 YouMind、Ofox 或 LichAmnesia 的案例详情
- **THEN** 存在上游作者与原始链接的案例显示对应署名，详情可追溯到其来源仓库与许可
