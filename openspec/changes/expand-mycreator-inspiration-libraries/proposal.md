# Proposal

## Why

MyCreator 灵感页当前把来源、案例与图片拆成多份快照和大量零散文件：

- `awesome-gpt-image-2` 与 `handraw-style` 两个来源各占一个页签，合计 976 条案例；
- 目录通过 `src/host/inspiration/data/*.json` 内嵌，图片是 976 张位于 `assets/inspiration/<sourceId>/` 的松散 WebP；
- 客户端一次读取全部案例，Host 通过 `sourceId + caseId` 读取单张图片；
- 不同来源的字段命名不同，扩展更多 `thirdparty/` 案例时需要为每个来源维护一套字段。

用户希望把 13 个已留档的图片提示词仓库纳入灵感，但“一个仓库一个页签”会带来页签爆炸、内容口径不一、缺少逐案例署名和许可不清晰；同时，继续按来源堆 JSON 和图片文件也无法控制插件体积与加载成本。因此本次一并重构灵感的数据格式与加载链路：

1. 所有案例统一为一份 schema 的 JSON；
2. 每个案例库由一个或多个 JSON 组成，打包成一个 zip 包放入 `assets`；
3. 现有两个来源也迁移到同一格式与加载逻辑；
4. 没有图片的案例不进入案例库。

第一版规划已经完成来源分析、准入判断与页面信息架构；本次保留这些结论，替换“逐来源 JSON / 松散封面资产 / 全量目录一次下发”的技术方案。

## What Changes

- 将灵感页顶部页签收敛为三个案例库，顺序固定为 **GPT Images**、**Nano Banana**、**风格图鉴**；页签代表案例库，不再代表上游仓库。切换页签重置搜索、收藏筛选、分类、选中项和分页。
- **GPT Images** 合并 5 个 GPT Image 来源：`awesome-gpt-image-2`（刷新到 546 条）、`awesome-gpt-image-2-API-Prompts`（README 徽标写 462，当前英文分类文件可抽取约 775 条带 Prompt 案例）、`GPT-Image2-Skill`（191 条）、`awesome-gpt-image`（72 条）、`YouMind-OpenLab-awesome-gpt-image-2`（仓库内嵌 126 条）；门槛不少于 1,300 条去重案例。
- 新增 **Nano Banana** 案例库，合并 `Awesome-Nano-Banana-images`（138 个例子、137 条带 Prompt）、`awesome-nanobanana-pro`（70 条）、`awesome-nano-banana-pro-prompts`（仓库内嵌 129 条）与 `banana-prompt-quicker`（323 条中排除 33 条 NSFW 后约 290 条）；门槛不少于 600 条案例。
- **风格图鉴** 独立于模型案例库，刷新 `handraw-style` 到 396 种风格、194 种排版、36 种单色，共 626 条；同样迁入统一案例 schema 与 zip 包。
- 定义一份所有案例库共用、带版本的 case schema。每条案例必须包含 `id`、`name`、`type`（`image` 或 `video`）、`prompt`、`description`、`source`、`image`、`category` 等字段；可包含来源 ID、作者、原始链接、标签、精选标记与额外署名。`description` 优先使用上游描述，没有时由 Prompt 生成简短纯文本摘要；`image` 可以是公开 URL 或包内本地地址。
- 每个案例库在 `assets/inspiration/` 下有一个 zip 包。包内包含清单（manifest）和**一个或多个**案例 JSON；所有案例 JSON 使用统一的 `cases[]` 结构。需要随包保留的本地图片也进入对应 zip；没有图片（既无可用 URL，也没有可打包的本地图）的案例在构建时剔除。
- 图片采用 **URL 优先、本地兜底**：能从来源获得公开图片 URL 的案例直接记录 URL，构建期不批量下载；只有来源没有可用公开 URL 时才打包本地图。现有 976 条案例按同一规则重建，旧松散图片不再作为主图片来源；这样避免把新案例库的图片全部搬进插件。
- 新增轻量库索引，Host 先返回三个案例库的元数据，再按选中页签按需读取对应 zip 中的案例；客户端按库加载并缓存，避免首次进入灵感页就传输全部案例。
- 将现有灵感功能也迁到新链路：删除对 `src/host/inspiration/data/*.json` 的直接依赖和旧松散图片目录，Host 改为从 zip 读取，客户端改为按库加载；图片读取路由改为按案例库与案例定位。既有收藏键与案例标识保留，`awesome-gpt-image-2::544`、`handraw-style::s-001` 等旧收藏继续有效。
- 保持既有来源准入、许可与内容安全结论：不纳入 `gpt4o-image-prompts`（无许可证）、`awesome-image-video-prompts`（GPL/转载内容、混合图片与视频）、`ai-image-prompts-skill`（CMS 全量副本、缺逐案例来源、无本地图片）；不把 YouMind CMS 宣称数量（18,149 / 15,866）当成内置数量。
- 保留逐案例来源署名、规范分类、跨来源去重和「做同款」契约：点击只按 `type` 将 Prompt 带入图片或视频草稿，不自动生成、不重置其他参数、不因来源而切换生成模型。
- 增加构建期流水线：来源登记、Markdown/JSON 抽取、统一 case 归一化、无图剔除、去重、zip 打包、索引生成和构建报告。包格式只支持本插件生成的 ZIP 子集，使用 Node 内置能力处理，不增加运行时依赖。
- 明确图片加载的业务后果：案例目录、Prompt、搜索与收藏仍可离线使用；图片地址为 URL 的案例需要网络，加载失败时显示占位和重试。本次不承诺所有图片离线可用。

**来源裁决速览**

| 结论 | 仓库 |
| --- | --- |
| 合并进 GPT Images | `awesome-gpt-image-2`、`awesome-gpt-image-2-API-Prompts`、`GPT-Image2-Skill`、`awesome-gpt-image`、`YouMind-OpenLab-awesome-gpt-image-2` |
| 新增 Nano Banana 案例库 | `Awesome-Nano-Banana-images`、`awesome-nanobanana-pro`、`awesome-nano-banana-pro-prompts`、`banana-prompt-quicker` |
| 保留独立风格图鉴并刷新 | `handraw-style` |
| 暂不纳入 | `gpt4o-image-prompts`、`awesome-image-video-prompts`、`ai-image-prompts-skill` |

## Capabilities

### New Capabilities

- `mycreator-inspiration-libraries`：三个案例库页签、多来源合并、按库加载与缓存、规范分类、搜索/筛选、逐案例来源署名、收藏兼容与「做同款」契约。
- `mycreator-inspiration-case-package`：统一 case schema、每库一个 zip 包、包内一个或多个案例 JSON、图片 URL/本地地址、库索引、按库加载、本地图片路由与旧数据迁移。
- `mycreator-inspiration-catalog-pipeline`：构建期来源登记与许可准入、归一案例、无图剔除、去重、URL 优先与本地兜底、zip 生成、构建门禁与可重复刷新。

### Modified Capabilities

- （无。`openspec/specs/` 尚无已归档的行为基线。本变更会替换尚未归档的 `polish-mycreator-brand-and-work-tags` 中“按上游来源分页签”“本地图片资产与离线浏览”的灵感页行为；在该 change 与本 change 归档前，需要先协调其 `mycreator-inspiration-gallery` 表述，避免主 specs 同时保留旧契约。）

## Impact

- **数据格式**：统一 case schema，增加 case JSON 文件、库 manifest、zip 包装和库索引；`type`、`name`、`description`、`source`、`image`、`category` 等字段在所有来源一致；旧来源特有字段不再进入运行时 case。
- **打包与体积**：`assets/inspiration/` 由 976 张松散 WebP（约 60MB）改为轻量索引和压缩后的案例库 zip；URL 优先后，构建不再批量下载或打包全部图片，预计显著减少插件体积。无 URL 时才带入本地图，因此本地图规模也需设预算门禁。
- **代码面**：`MyCreatorPlugin/src/host/inspiration/`（包读取、schema 校验、库索引）、`src/host/routes/api.ts`、`src/host/routes/inspiration-image.ts`、`src/client/features/inspiration/InspirationView.tsx`、客户端存储与状态、`src/client/i18n.ts`、样式、`package.json`、`scripts/`（抽取、归一、去重、zip 构建）、`test/client-contract.test.mjs`、`test/host-contract.test.mjs`、`README.md`、`NOTICE`、`locale/*.json` 相关描述。
- **加载行为**：首次进入只读取库索引；选中某个案例库后才读取对应 zip 中的案例。客户端切换回已加载案例库时复用缓存；远程图片 URL 在渲染时加载，失败不阻断 Prompt 与检索。
- **兼容性**：案例标识继续使用稳定的 `sourceId::nativeId`，现有收藏不需要迁移；图片读取路由的参数从 `sourceId + caseId` 改为 `libraryId + caseId`。`mycreator_open`、生成路由、插件 bundle 形态保持不变。
- **许可与来源**：来源登记表继续锁定仓库、提交、许可、署名与排除原因；构建报告记录 URL 图片、本地兜底图片、无图剔除、无 Prompt 剔除、安全排除与去重数量。`thirdparty/` 仅作构建留档，不修改、不进入运行时。
- **外部依赖**：不新增运行时依赖；ZIP 读写仅针对本插件生成的格式，使用 Node 内置能力实现。不把上游仓库或 Skill 的代码打入插件。
- **不包含**：不新增视频案例库、不新增“综合/多模型”页签、不导入 YouMind CMS 全量（18k/15.8k）或 `ai-image-prompts-skill` 的 15,865 条；不提供运行时在线刷新、缓存清理、来源筛选下拉；不把「做同款」升级为自动选模型。
