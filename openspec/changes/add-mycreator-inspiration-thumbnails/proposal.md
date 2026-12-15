# Proposal

## Why

当前 MyCreator 灵感页六个案例库的卡片、详情和灯箱都直接加载案例 `image` 的原始远程 URL。列表一次展示大量大图时会消耗用户带宽，受来源站点的限流、防盗链和响应速度影响；而灯箱查看原图前并不需要先加载原图。希望在构建期把所有可获取的案例图片压缩为本地 WebP 缩略图，列表只加载小图，点击后才加载原始图片 URL。

对当前工作树六个库的 3,634 条案例做了可行性探测（2026-12-15）：

- 共 3,624 个唯一图片 URL；2,814 个可从已锁定的本地来源快照取得，810 个只能从远程取得。
- 810 个远程 URL 中，799 个可直接或经可选构建期图片代理取得；重试 1 个临时失败的 YouMind CMS 资源后，仍有 10 个源 URL 失效（6 个 X/Twitter 媒体、2 个 linux.do、1 个 raw GitHub、1 个 jsDelivr）。
- 初版采用 WebP、长边 ≤160px、≤10KiB 后，实际界面在 Retina 宽屏卡片（约 204px）和右侧预览（280–330px）上仍显偏软；用户选择将门禁提高为 280px、20KiB。按 280px、质量 50 重新探测：3,614 个唯一可用图片中，3,613 个保持 280px，3,591 个保持质量 50，唯一缩略图合计 26,526,438 字节。1 个案例的 `image` 实际是扩展名为 `.jpg` 的 MP4 字节，由构建期 ffmpeg 抽取首帧作为缩略图（不打包视频）。
- 按每案例一张、按当前案例重复计入，并加上现有索引与案例 JSON，预计六个库与索引合计约 **29.6MB（约 28.2MiB）**；另有 10 条源 URL 不可获取的案例保持无缩略图。

## What Changes

- 统一 case schema 增加可选 `thumbnail` 字段：该字段是当前案例库 zip 内的 WebP 相对路径；`image` 继续保存原始图片 URL，案例 ID、计数、Prompt、来源和分类都不因缩略图而改变。缺少可用源的案例不删除，仍保留 `image` 并回退当前远程加载行为。
- 构建期为所有六库案例生成缩略图：优先读取已锁定来源快照中的同一图片，必要时从案例 `image` URL 下载；支持可配置的构建期图片代理作为远程回退，并记录实际来源。图片必须为 WebP，长边不得大于 280px，文件不得大于 20KiB（20,480 字节）；不放大原图。
- 每个案例库 zip 增加该库案例的缩略图条目，Host 仍从 zip 读取；新增缩略图读取路径和与原始图片一致的来源、路径穿越、未知案例、跨源与并发安全约束。
- 客户端卡片与详情优先使用本地缩略图；只有打开灯箱时才请求原始图片 URL。无缩略图时继续回退到原始 URL，缩略图加载失败仍显示占位和重试；按库懒加载、搜索、收藏、灯箱、「做同款」和六库页签不变。
- 更新构建报告：记录每个来源与库的缩略图成功数、失败数、代理/本地/远程来源、体积、最大尺寸、缺失 URL 与最终资产总量；再次执行 50MB 资产预算门禁。
- 补充构建工具与依赖说明：缩略图编码使用构建期 Python/Pillow；发现非图片视频字节时用 ffmpeg 抽首帧。运行时仍不新增依赖，客户端不请求构建机或第三方图片代理。
- 明确以下不在本次范围：不删除或改写案例 ID，不更新原始 `image` URL，不打包原始大图或视频文件，不增加视频播放器，不在访问时下载图片，不修改 `thirdparty/` 既有留档和 `docs/how-to-build-a-dsh-plugin.md`。

## Capabilities

### New Capabilities

- `mycreator-inspiration-thumbnail-pipeline`: 统一缩略图字段、图片取得与代理回退、280px/20KiB WebP 编码门禁、zip 内缩略图、Host 读取、构建报告与尺寸预算。
- `mycreator-inspiration-thumbnail-libraries`: 六库卡片/详情使用本地缩略图、灯箱点击后加载原始 URL、无缩略图与加载失败回退，以及懒加载、搜索、收藏和「做同款」兼容。

### Modified Capabilities

无已归档能力需要修改。`openspec/specs/` 当前为空；本变更所依赖的 [expand-mycreator-inspiration-libraries](../expand-mycreator-inspiration-libraries/proposal.md) 与 [add-mycreator-video-inspiration-libraries](../add-mycreator-video-inspiration-libraries/proposal.md) 仍在活动阶段，其中「URL 优先、不批量下载图片」与「卡片直接使用封面 URL」的要求将在本变更实施和归档时协调，写入新能力并更新旧变更的冲突条款，避免主 specs 同时保留两套规则。

## Impact

- **数据与资产**：`scripts/inspiration/case.schema.json`、`scripts/build-inspiration-packages.mjs`、`scripts/inspiration/` 的构建代码；`assets/inspiration/index.json`、各库 zip 会新增 `thumbnail` 路径和缩略图条目。按修订后的门禁，预计六个库与索引从当前约 2.2MB 增至约 **29.6MB**（约 28.2MiB），仍位于现有 50MB 门禁内。
- **Host**：`src/host/inspiration/schema.ts`、`store.ts`、`repository/zip` 相关校验及 `src/host/routes/inspiration-image.ts`；需要新增缩略图变体读取，但不得让 Host 代理远程 URL。
- **客户端**：`src/client/features/inspiration/InspirationView.tsx` 的卡片、详情图、灯箱和图片失败状态；图片路由构造、i18n 与样式；现有收藏与「做同款」测试必须继续成立。
- **构建工具**：新增构建期缩略图生成入口，依赖 Python 3 + Pillow；一个异常 MP4 案例需要 ffmpeg 抽帧的构建期能力。运行时包、DSH 工具面和插件 bundle 形态不变。
- **已知源缺口**：10 条案例的原始图片 URL 已失效，不能通过下载或代理取得；本变更保留这些案例及其 URL，不生成缩略图，卡片回退远程加载并由构建报告列出。YouMind CMS 的 260 个唯一图片在当前网络直连失败，可行性检查通过构建期代理取得，后续构建必须保留可配置回退路径。
- **验证与文档**：新增构建、ZIP、Host、客户端测试与构建报告断言；更新 `README.md`、`NOTICE`（缩略图为既有来源图片的衍生文件）、`package.json` 脚本说明与必要产物校验。当前 `add-mycreator-video-inspiration-libraries` 的未提交工作树是库数量与来源基线；实施前须在其完成后重新核对 3,634 条计数。
