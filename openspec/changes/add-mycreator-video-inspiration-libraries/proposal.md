# Proposal

## Why

MyCreator 灵感页已有统一的 case JSON schema、每库一个 zip 包和按库懒加载。调研文档在 2026-12-15 新增了 22 行视频案例来源，覆盖 Seedance 2 / 2.5、其他 Seedance 系列、广告视频、Grok Imagine、Hailuo、Wan、Veo、Sora 等。当前视频内容只放在一个「视频创作」库里，模型系列与广告用途混在一起，用户无法像浏览 GPT Images、Nano Banana、风格图鉴那样按系列和用途找 Prompt；同时 22 个来源并非都适合进入内置库：GokuScraper 的 8,831 条案例量过大，其余来源又存在许可、图片封面或结构化程度差异，必须在规划里明确。

本变更把可准入的视频来源拆成 Seedance、广告视频、其他视频三个案例库，并继续复用现有统一 case schema 与 zip 包链路。视频案例不改数据格式，「做同款」仍进入视频创作模式并带入完整 Prompt。

## What Changes

- 在灵感页既有三个图像案例库之后追加三个一级视频案例库，顺序固定为 **Seedance**、**广告视频**、**其他视频**，替换当前笼统的「视频创作」页签。三个库分别使用稳定 ID `seedance`、`ad-video`、`other-videos`。
- 按现有许可、图片封面准入及本次精选范围裁决文档中的 22 个视频来源；5 个来源进入案例库，17 个来源继续只留档在 `thirdparty/`：
  - **Seedance**（279 条）：`ofoxai/awesome-ai-video-prompts` 的 Seedance 2.5 子集、`YouMind-OpenLab/awesome-seedance-2-prompts`、`kinovi-ai/awesome-seedance-2-5-prompts`。
  - **广告视频**（52 条）：`LichAmnesia/awesome-ad-video-prompts`。
  - **其他视频**（427 条）：`YouMind-OpenLab/awesome-grok-imagine-prompts`，以及 `ofoxai/awesome-ai-video-prompts` 的 Hailuo 3、Wan 3.0 子集。
  - 同一来源按模型拆分时，每条案例 MUST 只进入一个视频库；当前纳入的 5 个来源共 758 条视频案例全部保留。
- 不为视频另设 schema：继续使用统一 case schema v1 的必填字段与版本，只用既有的 `type: "video"`；封面仍必须是 HTTP(S) 图片 URL 或包内 WebP，不打包视频文件。每个视频库仍是一个 zip（替换 `videos.zip`），索引从四个库变为六个库、总案例数 3,634。
- 视频库沿用按库懒加载、会话内缓存、切换重置、搜索/收藏/分类按当前库过滤、逐案例署名、库页脚来源与许可，以及来源无封面时的失败占位。界面仍只保留搜索、仅看收藏和分类三个筛选控件。
- 三个视频库的任意案例 MUST 支持「做同款」：切换到视频模式并把完整 Prompt 填入视频提示词草稿；不自动生成、不修改模型/比例/时长等其他参数、不因来源强制切换模型。「复制 Prompt」保存到剪贴板并给出成功/失败反馈。
- 收藏继续使用案例 `id`（`<sourceId>::<nativeId>`）；把案例从一个视频库拆分到另一个库 MUST NOT 改写既有案例 ID 或破坏收藏。
- 构建期来源登记、显式模型路由、按库去重、打包、索引、构建报告和测试同步覆盖 22 个视频来源的裁决与上述三个库。

**明确不做**

- 不纳入其余 17 个视频来源：`GokuScraper/seedance-2-prompts-datasets` 因 8,831 条案例量过大、超出本次精选范围而排除；其余 16 个因未发现 LICENSE、许可证声明矛盾、第三方提示词权利保留、无图片封面、缺结构化案例或 GPL/转载内容而保持留档。本变更不绕过许可或封面门槛。
- 不新增视频文件打包、内联播放器、云端拉取、推荐排序、来源下拉筛选、运行时刷新/缓存管理，也不把「做同款」升级为自动生成或自动选模型。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、不修改 `thirdparty/` 既有留档或上游工作树、不新增运行时依赖。

## Capabilities

### New Capabilities

- `mycreator-inspiration-video-libraries`：灵感页三个视频案例库页签、来源分组边界、按库加载与检索、视频案例卡片/详情/署名、收藏兼容与视频「做同款」行为。
- `mycreator-inspiration-video-catalog`：22 个视频来源的登记与准入、混合来源按模型路由、统一 case schema 与 zip 包复用、快照计数、去重/安全规则和构建报告。

### Modified Capabilities

- 无已归档能力需要修改。`openspec/specs/` 当前为空；图像库的统一 schema、zip 与页签行为仍在未归档的 `expand-mycreator-inspiration-libraries` 中定义。本变更在其上新增视频库能力，并记录归档前对旧变更页签约束的协调要求（见 Impact）。

## Impact

- **数据与构建**：`MyCreatorPlugin/scripts/inspiration/sources.json` 和视频适配器需要支持来源到多个目标库的案例级路由；`build-inspiration-packages.mjs` 的库清单、最低案例数、按库去重、索引与构建报告需要从「一个 `videos` 库」改为三个库。`assets/inspiration/` 删除 `videos.zip`，新增 `seedance.zip`、`ad-video.zip`、`other-videos.zip`，`index.json` 列出六个库。总资产仍受既有 50MB 预算约束。
- **Host / 客户端**：Host 的包读取、schema 校验、按库 action 和图片路由按既有通用逻辑支持任意库 ID；`InspirationView` 的库标签映射、i18n、样式与客户端契约测试需要识别新库、移出 `videos`。`mycreator_open`、生成路由、插件 bundle 形态和 DSH 工具面不变。
- **兼容性**：案例 ID、收藏键和案例 schema 不变；图片路由的 `libraryId` 对于视频库从 `videos` 变为三个新 ID，但当前视频封面均为远程 URL，不依赖旧包内图片路径。`videos` 库 ID 不进入案例 ID、收藏或持久化选择。
- **许可与来源**：索引/manifest 只列出各库实际贡献案例的来源；同一来源跨两个库时两处都保留相同仓库、提交、许可与署名元数据。未准入的 17 个来源不得以案例、计数或来源入口出现在索引、案例 JSON、搜索和界面中。
- **测试与文档**：更新 `test/inspiration-package.test.mjs`、`test/host-contract.test.mjs`、`test/client-contract.test.mjs`，以及 `README.md`、`NOTICE`、`locale/*.json`、`docs/inspiration-case-libraries.md/.csv` 的接入状态描述。验收以构建产物、Host 契约测试、客户端交互测试和人工 UI 验收为准。
- **OpenSpec 协调**：`expand-mycreator-inspiration-libraries` 尚未归档且规格仍声明「三个页签、不新增视频库」。在归档本变更之前，必须先将该变更归档或把其页签要求协调为图像案例库页签，避免主 specs 同时保留「只能有三个一级页签」和「追加三个视频页签」两套约束。
