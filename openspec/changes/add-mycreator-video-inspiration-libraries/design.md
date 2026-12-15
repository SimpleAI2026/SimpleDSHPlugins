# Design

## Context

动机与范围见同目录的 [proposal.md](proposal.md)，行为契约见本 change 的两份 delta spec（`specs/`）。当前灵感实现使用 `formatVersion: 1` 的库索引、每库一个 zip、`caseSchemaVersion: 1` 的统一 case 对象和 `sourceId::nativeId` 案例 ID。`index.json` 列出 `gpt-images`、`nano-banana`、`styles`、`videos` 四个库；`videos` 由 6 个来源组成、共 9,586 条。Host 的 `inspiration-library` action、zip 读取和图片路由均按 `libraryId` 通用读取，没有写死库数量。客户端在本次变更前按库懒加载并缓存，首次只读取库索引。

调研文档在 2026-12-15 增补了 22 行视频来源。按许可、封面与本次精选范围，5 个来源进入案例库，17 个来源保持排除：GokuScraper 的 8,831 条虽许可与封面可用，但案例量过大且超出本次精选范围；其余 16 个的许可、封面或结构化程度不足。`sources.json` 目前一条来源只能声明一个 `library`，而 `ofoxai/awesome-ai-video-prompts` 同时包含 Seedance 2.5 与 Hailuo 3 / Wan 3.0，必须按案例拆分。现有 `videos.zip` 将 Seedance、广告和其他模型混在一个库，不能按模型系列浏览。

## Goals / Non-Goals

**Goals:**

- 用同一套 case schema、zip 读写器和 Host/客户端加载链路，把可准入的视频案例拆到 `seedance`、`ad-video`、`other-videos` 三个库。
- 支持一个来源向多个视频库贡献案例，但保证每条案例只进入一个库，案例 ID 与收藏不因拆分改变。
- 冻结来源准入、22 行登记与 17 个排除结论；构建输出、计数、来源元数据可复核。
- 不引入新的页面级导航、DSH 工具、运行时配置或网络请求。

**Non-Goals:**

- 不改变 case schema、zip 包格式、Host API 的响应 `schemaVersion` 或图片读取路由协议。
- 不把 17 个未准入来源转为可接入，不新增视频帧抽取、封面生成、视频下载或托管。
- 不提供视频播放器、内联预览、按模型标签筛选下拉、排序算法或独立的视频创作入口。
- 不重新设计灵感页的搜索、分类词汇、收藏或「做同款」交互。

## Decisions

### D1. 在原有页签行追加三个视频库，不保留「视频创作」总库

一级页签顺序固定为：

1. `gpt-images` — GPT Images
2. `nano-banana` — Nano Banana
3. `styles` — 风格图鉴
4. `seedance` — Seedance
5. `ad-video` — 广告视频
6. `other-videos` — 其他视频

这沿用「一个页签就是一个案例库」的模型：Seedance 是模型系列库，广告视频是按用途聚焦的库，其他视频承接不能归入前两者的模型库。保留 `videos` 总库会造成同一条 Seedance 案例在总库和 Seedance 库各出现一次，索引总量、去重、来源计数和收藏展示都会变复杂，因此移除 `videos` 及 `videos.zip`，不提供库别名。三个视频库都在索引中声明后，客户端按索引渲染，不在客户端写死「四库/六库」。旧 `videos` 不是案例 ID 的一部分，也不是客户端持久化状态，因此不会损坏收藏。

页面只新增库标签映射和本地化文案；窄屏沿用现有一级页签的换行/滚动能力，不增加新的下拉导航。旧 `inspirationLibraryVideos` 标签移除，新增 `seedance`、`ad-video`、`other-videos` 的标签键；库展示名始终优先从索引取得。

### D2. 按许可、封面与本次精选范围裁决 22 行来源

来源准入仍要求可再分发许可和可用图片封面，并叠加本次明确选定的来源范围，不因新增分类放宽。当前锁定快照的裁决如下：

| 归属/结论 | 登记 ID | 可用案例数 | 说明 |
| --- | --- | --- | --- |
| Seedance | `awesome-ai-video-prompts`（Seedance 2.5 子集） | 151 | CC0-1.0；按模型目录拆分，移除 Goku 后不再与其去重 |
| Seedance | `awesome-seedance-2-prompts` | 104 | YouMind，CC BY 4.0；移除 Goku 后不再与其去重 |
| Seedance | `awesome-seedance-2-5-prompts` | 24 | kinovi，MIT |
| 广告视频 | `awesome-ad-video-prompts` | 52 | LichAmnesia，CC BY 4.0 |
| 其他视频 | `awesome-grok-imagine-prompts` | 103 | YouMind，CC BY 4.0 |
| 其他视频 | `awesome-ai-video-prompts`（Hailuo 3 + Wan 3.0 子集） | 324 | 186 + 138，按模型目录拆分 |

排除的 17 行不进入任何视频包：

| 排除原因 | 来源 |
| --- | --- |
| 案例量超出本次精选范围 | `GokuScraper-seedance-2-prompts-datasets`（8,831 条；许可为 CC BY 4.0 且有封面，但案例量过大，本次不纳入） |
| 许可或第三方权利不清 | `LearnPrompt-awesome-seedance`、`awesome-minimax-h3-prompts`、`awesome-MiniMax-H3-cases`、`xianyu110-awesome-minimax-h3-prompts`、`awesome-seedance-2.5-prompts`、`awesome-image-video-prompts`（GPL / 转载内容） |
| 未发现 LICENSE | `awesome-video-prompts`、`awesome-veo3-videos` |
| 缺少图片封面 | `awesome-seedance`、`lanshu-awesome-ai-video-kit`、`awesome-seedance-2.5-prompts-skills`、`awesome_sora2_prompt`、`Awesome-Veo3-Prompts`、`awesome-seedance-prompts`、`awesome-tiktok-shop-video-prompts` |
| 不是结构化案例库 | `h3-prompt-journal` |

来源登记表继续以 `included`、`reason`、许可和署名字段保留全部 22 行的结论；被排除来源也必须可审计。未来若要纳入更多来源，需要重新确认许可、封面与案例规模并另立变更，不在本变更中加入宽松兜底图、空封面或 Goku 数据集。

数量口径说明：Goku 不参与构建后，原先与 Goku Prompt 相同的 3 条 Seedance 案例不再被跨来源去重，因此 Seedance 保留数为 279 条（Ofox 151 + YouMind 104 + kinovi 24），而不是 Goku 在场时的 276 条（149 + 103 + 24）。本设计以移除 Goku 后的去重结果为准。

### D3. Ofox 等混合来源按模型做案例级路由

采用「来源级默认归属 + 案例级显式路由」，不把 `library` 写进最终的 case schema：

- 单一目标来源继续在 `sources.json` 声明 `library`。
- 混合来源声明 `libraryRoutes`：每个路由由目标库和已登记模型集合组成。`awesome-ai-video-prompts` 的路由为 Seedance 2.5 → `seedance`，Hailuo 3 与 Wan 3.0 → `other-videos`。
- 适配器在抽取时从已读取的模型目录或模型字段得到目标库，只作为构建内部字段传给分组/去重阶段；最终写入案例 JSON 前不保留该内部字段，case schema 不变。
- 适配器遇到未登记模型目录时抛错，使构建失败并指出来源与模型；不按标题或 Prompt 关键词猜测，也不静默归入其他库。构建器校验每个案例的库属于该来源声明的路由，且一个案例 ID 不会出现在两个库。
- `library` 分组在去重之前发生：每个库内按规范化 Prompt + type 去重，同来源不同 native ID 仍保留。这样 Ofox 在 Seedance 的 151 条和其他视频的 324 条分别参与各自库的跨来源去重；Goku 不参与构建，最终 758 条视频案例与本次选定的来源集一致。
- 索引和 manifest 的来源元数据按「该库实际有案例的来源」过滤。Ofox 同时在 Seedance 和其他视频出现，两处复用同一份仓库、锁定提交、许可、`licenseNote` 与署名。

不选择为 Ofox 建两个伪来源：会改变 `sourceId` 和案例 ID，破坏已有收藏；也不选择按 `tags` 或 Prompt 搜索关键词归类，来源更新后结果不稳定，无法作为构建契约。

### D4. 包、索引与 Host API 保持同构

- 构建库清单变为六项，包名分别为 `gpt-images.zip`、`nano-banana.zip`、`styles.zip`、`seedance.zip`、`ad-video.zip`、`other-videos.zip`；总案例数 = 1,634 + 616 + 626 + 279 + 52 + 427 = 3,634。
- 三个视频库的 manifest 继续使用 `formatVersion: 1`、`caseSchemaVersion: 1`；每个库仍按 ≤400 条切分 `cases/NNN.json`。封面仍只接受 HTTP(S) URL 或包内 `.webp`，构建期不写 `.mp4`、`.webm` 等视频文件。
- Host `inspiration-library`、zip 读取器、`inspiration-image` 路由和 `schemaVersion: 2` 响应不需要新协议；只需更新测试中的库列表和计数。若读取到 `videos.zip` 或未知库，按既有错误处理。
- 构建门禁继续使用最低案例数和总资产 50MB 上限；三个视频库的当前快照最低门槛按本变更设置，并保留现有 URL 图片加载和无图剔除逻辑。构建报告按来源报告目标库与剔除统计，以支持上述计数。

### D5. 客户端复用现有交互，只调整库标签与测试

- 客户端已有按 `libraryId` 加载、会话缓存、失败隔离、搜索/收藏/分类、分页和 `onUsePrompt(prompt, mediaType)` 的实现。本变更只增加三个库标签键、移除旧的 `videos` 标签键，并依赖索引渲染全部六个页签。
- 切换库时继续清空检索状态；每个视频库仍只有搜索、仅看收藏、分类三个控件。来源显示与许可从索引/manifest 取，不新增来源筛选。
- 视频案例点击「做同款」沿用 `type` 分流：进入视频模式，只写该类型草稿的 Prompt；不发光生成请求、不改模型/比例/时长等参数。「复制 Prompt」继续调用剪贴板并显示状态。
- 客户端测试从断言四库顺序改为六库顺序，增加三个视频库的标签、按库请求、切换重置、失败隔离、做同款和旧的 `videos` 标签移除用例。

### D6. 与未归档图像库变更的协调

`expand-mycreator-inspiration-libraries` 尚未归档，其规格仍写着「三个一级页签、不新增视频库」。本变更不修改该 change 文件，但在实现和归档前必须完成一次规划协调：将其页签要求明确为图像案例库页签，或先归档该变更后同步主 specs，再合入本变更的三视频库要求。两套规格不能同时以「只能有三个一级页签」和「追加三个视频页签」进入 `openspec/specs/`。本变更的其他数据、构建、Host 与客户端行为不依赖该协调，可先实施，但归档顺序必须受控。

### D7. 插件边界与运行时约束

- **插件目录与 bundle 形态**：只在现有 `MyCreatorPlugin/` 内变更，仍由一份 `dsh-mycreator-plugin` bundle 交付；不新增插件目录、子包、运行时依赖或 `cordis.patch.yml` 入口。
- **外部/本地服务客户端边界**：不接入 ComfyUI、motion-anything 或其他生成服务，不启动本地服务，不代理/下载远程视频或封面。封面图片继续由浏览器按 URL 加载；只有包内图片走既有的同源路由。构建是离线脚本，不依赖运行时网络。
- **工具面**：不新增或修改 DSH 工具，`mycreator_open`、`mycreator_image`、`mycreator_video`、`mycreator_models`、`mycreator_task` 及其响应契约不变。
- **长任务/取消**：本变更不增加运行时长任务或后台任务，也不改变 `exec.signal`、任务轮询和取消行为；构建失败时按脚本错误退出。
- **配置项**：不新增设置项、环境变量或远程配置；六个库由 `assets/inspiration/index.json` 决定，展示名由现有 locale/i18n 提供。
- **分阶段验收**：见下文 Migration Plan 与 tasks.md。

## Risks / Trade-offs

- **[用户预期偏离]** 文档有 22 行视频来源，但本次只接入 5 行，三个新库中「广告视频」仅 52 条。→ 在 proposal、spec 和构建报告中逐条写明排除原因；不把未准入数据伪装成内容或生成空封面。若后续要求接入更多来源，需要重新确认许可、封面与规模，另立变更。
- **[Seedance 库规模缩小]** 按本次要求排除 Goku 的 8,831 条后，Seedance 仅保留 279 条，不再由单一数据集主导，但提供的 Seedance 2 案例数量也明显减少。→ 接受该精选范围；若后续需要扩充 Seedance 案例，独立评估数据规模与授权后另立变更，不静默重新纳入 Goku。
- **[混合来源路由错误]** Ofox 新增第四个模型系列时，可能被静默归入错误库。→ 路由由显式模型映射驱动，未登记模型直接构建失败；测试验证 Ofox 当前三个模型和未知模型的失败路径。
- **[库 ID 变化]** 任何外部脚本若直接请求 `libraryId: "videos"` 会失效。→ `videos` 只是本地资产/接口标识，不出现在案例 ID、收藏键或客户端持久化状态；通过 README、测试和打包清理明确新 ID，构建后不保留 `videos.zip`。
- **[归档规格冲突]** 未归档的 `expand-mycreator-inspiration-libraries` 仍限制页签数量。→ D6 的协调任务列为归档前门禁，不把两套约束同时合入主 specs。
- **[跨库重复]** 同一 Prompt 在不同视频库（如 Seedance 与 Hailuo）可能都保留。→ 这是按库去重的既有约定，收藏与案例 ID 不受影响；不新增全局跨库去重，以免把模型系列合并到无法解释的单一库里。
- **[许可/封面来源变化]** 上游未来可能撤回或改变图片地址。→ 构建报告保留来源、提交与许可快照；封面加载失败仍显示失败占位与重试，不阻断 Prompt、搜索或收藏。

## Migration Plan

1. 协调 `expand-mycreator-inspiration-libraries` 的页签规格（D6），确认归档顺序。
2. 更新来源登记与适配器路由，生成三个视频库包，删除 `videos.zip`，核对六个库的索引、manifest、来源元数据与 758 条视频案例计数。
3. 更新客户端库标签、i18n、文档与测试；验证旧 `videos` 库不再暴露、既有视频案例收藏仍可识别。
4. 执行构建、Host/客户端契约测试和人工 UI 验收；通过后归档本变更。

回滚策略：本变更不迁移持久化数据。回滚时恢复之前的来源登记/适配器/构建输出和客户端标签，重新生成包含 `videos.zip` 的旧索引即可；案例 schema 与收藏键未变，不需要数据修复。旧 `videos.zip` 必须在回滚时随资产一起恢复，避免索引指向不存在的包。
