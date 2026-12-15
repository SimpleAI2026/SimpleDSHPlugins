# Design

## Context

当前 `MyCreatorPlugin` 的灵感实现是 schema v1：`sources[]` 同时承担“页签”和“上游仓库”两个概念，只有 `awesome-gpt-image-2`（541 条）与 `handraw-style`（435 条）两个来源，共 976 条案例。案例来自 `src/host/inspiration/data/*.json` 并在 Host bundle 内嵌；图片是 976 张位于 `assets/inspiration/<sourceId>/` 的松散 WebP（约 60MB）。客户端一次读取整份目录，按来源展示页签、搜索、分类与详情；图片由 `/api/mycreator/inspiration-image?sourceId=…&caseId=…` 只读本地资产。相关行为仍由尚未归档的 `polish-mycreator-brand-and-work-tags` 描述，`openspec/specs/` 目前为空。

本次同时处理两件事：

1. 13 个留档仓库的分析表明，不能简单扩展来源页签：同一模型家族的仓库应合并，3 个候选仓库因许可/体量/重复不进入首期，2 个 README 只内嵌少量案例而不能使用 CMS 宣称总数。
2. 用户要求把案例数据统一成一份 schema 的 JSON，每个案例库的一个或多个 JSON 打包为一个 zip 放入 `assets`，现有灵感的数据与加载逻辑也改为同一套格式；没有图片的案例不加入案例库。采用该结构后，Host 不再内嵌大 JSON、客户端不再首次加载全部案例，库可按页签按需读取。

## Goals / Non-Goals

**Goals:**

- 用 `GPT Images`、`Nano Banana`、`风格图鉴` 三个案例库承载合并后的内容，并保留逐案例的来源、作者、许可与仓库可追溯性。
- 所有案例库共用一份带版本的 case schema；每个案例库是一个 zip 包，包内有一个或多个案例 JSON；必要时把本地兜底图片一起打包。
- 图片采用“URL 优先、本地兜底”：能从来源获得公开 URL 的案例直接记录 URL，不再批量下载；无 URL 但有来源本地图时打包本地 WebP；无图案例剔除。
- Host 只返回轻量库索引，客户端按选中页签加载对应 zip 的案例并缓存；图片 URL 由客户端直接加载，包内图片经同源图片路由读取。
- 迁移现有两个来源到新数据格式与加载链路；保留案例 ID 和既有收藏；删除旧 data JSON 与松散图片目录。
- 不新增运行时依赖、不改变 `mycreator_open` / 生成路由 / DSH bundle 形态；构建期完成抽取、归一、去重、无图剔除与打包。

**Non-Goals:**

- 不增加综合/多模型案例库，不新增视频案例库；`awesome-image-video-prompts` 留作后续独立评估。
- 不导入 YouMind 的 18,149/15,866 条 CMS 全量，不导入 `ai-image-prompts-skill` 的 15,865 条批量数据。
- 不保证所有案例图片离线可用：目录、Prompt、搜索与收藏仍可离线加载，URL 图片由浏览器直接访问；需要网络，加载失败显示占位。
- 不提供运行时检查更新、远程缓存清理、图片代理或来源抓取；也不提供按来源筛选工具栏。
- 不展示每条案例的多张生成图；每案例只有一个 `image`，多个输出通过原始来源查看。
- 不修改 `thirdparty/` 既有留档、不把上游 Skill/插件/运行时打入 MyCreator 插件；不添加新的 DSH 工具或运行时配置项。

## Decisions

### D1. 案例库页签，而不是来源页签

一级页签固定为三个案例库，顺序为 GPT Images、Nano Banana、风格图鉴：

- `gpt-images`：模型案例库，归并所有 GPT Image 2/2.5/2.6 来源。
- `nano-banana`：模型案例库，归并 Nano Banana、Nano Banana Pro、Nano Banana 2 来源。
- `styles`：风格配方库，保留 handraw 的风格/排版/单色三类内容，不按模型归类。

不采用“一仓库一页签”：13 个仓库会带来大量重复主题，用户必须先知道作者/仓库才能找到内容；也不采用“全部案例”单一页签：混合模型、混合风格后分类无法稳定。来源不做二级页签，避免“合并”退化成“先选仓库再选案例”。切换页签会重置搜索、收藏筛选、分类、选中项、灯箱和分页。页签名称走 MyCreator i18n（三个库 ID 对应本地化展示名），不从上游仓库名生成。

### D2. 来源裁决与归属

统计基于 2026-12-15 的 `thirdparty/` 留档 HEAD。数字为首期可用的仓库内案例/条目数，不是作者站点或 CMS 的宣传总数。

| 仓库 | 可用内容 | 图片/结构 | 许可（锁定上游） | 归属/结论 |
| --- | --- | --- | --- | --- |
| `freestylefly/awesome-gpt-image-2` | 546 条案例，13 分类 | `data/cases.json`；609 张本地图片 | MIT（LICENSE） | 刷新后保留在 GPT Images；旧快照的 Apache-2.0 标注需修正 |
| `PicoTrex/Awesome-Nano-Banana-images` | 138 个例子；137 条带 Prompt | README；254 张本地输出图 | Apache-2.0（LICENSE）；README 徽标写 CC BY 4.0 | 新增到 Nano Banana；1 条无 Prompt 的纯图例排除并记录；记录许可差异 |
| `EvoLinkAI/awesome-gpt-image-2-API-Prompts` | README 徽标 462；英文分类文件 966 个 Case 块，其中约 775 条带完整 Prompt、769 条 Prompt 唯一 | 7 个分类 Markdown；1,195 张本地图 | CC0-1.0 | 合并进 GPT Images；不使用过时的 462 徽标数，按构建报告与去重结果计数 |
| `YouMind-OpenLab/awesome-nano-banana-pro-prompts` | README 内嵌 129 条；宣称总计 15,866 | Markdown；图片在 CMS | CC BY 4.0 | 仅 129 条进入 Nano Banana；不使用宣称总数 |
| `ZeroLu/awesome-nanobanana-pro` | 70 条案例，10 分类 | README；图片在 GitHub/Twitter/Replicate | LICENSE 为 MIT；README 徽标为 CC BY 4.0 | 进入 Nano Banana；记录差异并保留署名 |
| `YouMind-OpenLab/awesome-gpt-image-2` | README 内嵌 126 条；宣称总计 18,149 | Markdown；图片在 CMS | CC BY 4.0 | 仅 126 条进入 GPT Images；不使用宣称总数 |
| `yang0/handraw-style` | 396 风格 + 194 排版 + 36 单色 = 626 | 本地 WebP；结构化 Markdown/图片 | MIT with Attribution Requirement | 刷新为独立风格图鉴；不并入模型库 |
| `wuyoscar/GPT-Image2-Skill` | 191 条，31 分类 | 31 个 gallery Markdown；221 张本地图 | MIT，要求保留条目署名 | 合并进 GPT Images；适配 2/2.5/2.6 条目 |
| `songguoxs/gpt4o-image-prompts` | 1,050 条 | 本地 JSON；1,269 张图；模型混合（616 Nano Banana Pro、8 Grok、1 通义、425 未标注） | 未发现 LICENSE | **暂不纳入**；无再分发许可 |
| `ai-boost/awesome-image-video-prompts` | 2,813 条目，图片+视频模型混合 | 44 个英文页面；2,838 张预览 | 仓库代码/注释 GPL-3.0；Prompt/视频归原发布者 | **暂不纳入**；GPL 与混合媒体超出首期边界 |
| `glidea/banana-prompt-quicker` | 323 条，290 条非 NSFW | JSON；图片在 jsDelivr/CDN | MIT | 290 条进入 Nano Banana；排除 33 条 NSFW |
| `ZeroLu/awesome-gpt-image` | 72 条，10 分类 | README；远端/本地图混合 | LICENSE 为 MIT；README 声明 CC BY 4.0 | 合并进 GPT Images；对比图取 GPT Image 输出作为图片 |
| `YouMind-OpenLab/ai-image-prompts-skill` | 15,865 条，11 类 | JSON 约 46MB；无本地图；无逐案例作者/来源 | 仓库声明 MIT；数据来自社区 CMS | **暂不纳入**；与 YouMind Nano 全量同源、缺逐案例署名与图片 |

这样首期共 10 个允许来源、3 个候选来源暂不进入。来源准入以登记表为准，适配器不得从目录路径自动发现仓库。`gpt4o-image-prompts` 若后续取得明确许可，可作为新的 Nano Banana 候选重新评估；`awesome-image-video-prompts` 若纳入，应另立视频/综合案例库变更。

本次分析使用的留档 HEAD（2026-12-15）：

```text
freestylefly/awesome-gpt-image-2        cbe4381e9722d57879b7bb41ec223e30de334b1a
PicoTrex/Awesome-Nano-Banana-images     2558bf0bb825be150c5d1aeab918cd90004882d3
EvoLinkAI/awesome-gpt-image-2-API-Prompts e2a269ad1a055a0b4f6c1e170341c6c1aba30faa
YouMind/awesome-nano-banana-pro-prompts  72dfb0a0852519b40f4555d38dc021aafa6ce7e0
ZeroLu/awesome-nanobanana-pro           67425e73cfc1e0a59c295027607ebb0a36648560
YouMind/awesome-gpt-image-2             70ecdeec182ac1ac85e920d52bd387073114cdd2
yang0/handraw-style                     d7a094f09aa98a150d8fbe294d5dce3e041c14ca
wuyoscar/GPT-Image2-Skill                90eba1849118467f6d8159807bdfac1e76b18868
songguoxs/gpt4o-image-prompts            c282b673debc8ddb31258c0474228774a628069d
ai-boost/awesome-image-video-prompts     3ebc207921802bae4518d1eeb05d193beeff6405
glidea/banana-prompt-quicker             a8ea442947d095251143a2d7cddaa0a3a3eaf800
ZeroLu/awesome-gpt-image                565dd16421c23744c0b6f9e863b25d872afe14db
YouMind/ai-image-prompts-skill           db76a5f7776893c0d2b094d483ee02ae0ead5cd3
```

### D3. 统一 case schema

所有案例库共用一份 case 对象 schema（`caseSchemaVersion: 1`）。一条新格式案例示例：

```json
{
  "id": "awesome-gpt-image-2::544",
  "name": "幼儿词汇拆解学习卡",
  "type": "image",
  "prompt": "Create a clean, child-friendly educational vocabulary poster...",
  "description": "儿童词汇学习卡海报，左侧主图与右侧局部图用虚线箭头连接。",
  "source": "Awesome GPT Image 2",
  "sourceId": "awesome-gpt-image-2",
  "image": "https://example.invalid/awesome-gpt-image-2/case-544.jpg",
  "sourceUrl": "https://x.com/Naiknelofar788/status/...",
  "author": "@Naiknelofar788",
  "imageAlt": "幼儿词汇拆解学习卡",
  "category": "Posters & Typography",
  "tags": ["UI", "Poster", "Realistic"],
  "featured": false
}
```

- 必填：`id`、`name`、`type`、`prompt`、`description`、`source`、`sourceId`、`image`、`category`。
- `type` 只能是 `image` 或 `video`；`source` 是展示名，`sourceId` 与 manifest 的来源条目关联。
- `image` 是非空字符串：HTTP(S) URL，或当前案例库 zip 内的相对路径。内置包使用 URL 优先；只有无 URL 时才用包内路径。
- `description` 必须存在且非空；优先使用上游描述，缺失时取 Prompt 的第一段/前 240 字纯文本摘要，不伪造事实。
- `category` 是统一过滤分类；来源原分类可作为可选 `sourceCategory` 保留。
- 可选字段包括 `sourceUrl`、`author`、`imageAlt`、`tags`、`featured` 与去重合并后的 `additionalAttributions`。不存在来源特有的必填字段。
- 案例 `id` 全局唯一且永久稳定，当前来源采用 `<sourceId>::<nativeId>`（如 `awesome-gpt-image-2::544`、`handraw-style::s-001`）；它同时是收藏键。EvoLink 的分类内重复编号必须带分类命名空间。
- 运行时 loader 使用同一份字段校验。缺失必填字段、空 `image`、非法 `type`、越界本地路径或空 `description` 的案例必须拒绝；不得通过填充默认值混入目录。

### D4. 每个案例库一个 zip 包与索引

`assets/inspiration/` 采用如下结构：

```text
assets/inspiration/
  index.json                  # 轻量库索引，首次加载只读它
  gpt-images.zip
  nano-banana.zip
  styles.zip
```

`index.json` 只包含库级摘要：`id`、展示名、案例数、包名、来源元数据与许可说明，不包含案例数组。每个 zip 内：

```text
manifest.json                 # 库元数据、caseFiles、caseCount、sources
cases/000.json                # 一个或多个案例 JSON（统一 schema）
cases/001.json                # 可选分片
images/...                    # 仅当案例 image 为包内本地路径时存在
```

- 案例 JSON 文件统一使用 `{ "caseSchemaVersion": 1, "cases": [case, ...] }`；manifest 列出全部 `caseFiles`，加载器按顺序读取并合并。库可以只有一个案例 JSON；“一个或多个”是格式上限而不是当前固定数量。
- manifest 的 `sources` 记录稳定来源 ID、展示名、仓库、锁定版本、许可、署名与来源链接；索引中的来源元数据与之保持一致。合并后的案例使用统一的 `sourceId` / `source`，来源仓库和许可不写进每条 case 的重复大字段。
- 包内本地图片路径与案例 ID 一一对应；没有 URL 且无本地图的条目在构建时移除。不会出现旧式的 `assets/inspiration/<sourceId>/...` 松散目录。
- 不使用新依赖。ZIP 只承载本流水线生成的 UTF-8、无加密、STORE/DEFLATE 条目；Host 使用 Node 内置 `zlib` 与一个受约束的 ZIP 读取器，从中央目录读取清单、按需解压案例 JSON 和图片。不把 zip 解压到磁盘。读取前校验路径、大小、条目名、方法、重复条目与版本。
- 构建端按相同约束写 zip。JSON 使用 DEFLATE；本地图片使用 STORE（WebP 已压缩）；条目顺序、时间戳和内容对相同输入固定，确保重复构建语义一致。包格式和 case schema 都有独立版本字段，破坏性字段变更需要升版本。

manifest 与索引的最小结构如下（`sources` 在索引和 manifest 中记录相同的来源元数据）：

```json
{
  "formatVersion": 1,
  "caseSchemaVersion": 1,
  "id": "gpt-images",
  "name": "GPT Images",
  "description": "GPT Image 系列案例库",
  "caseFiles": ["cases/000.json"],
  "caseCount": 1600,
  "sources": [
    {
      "id": "awesome-gpt-image-2",
      "name": "Awesome GPT Image 2",
      "repository": "https://github.com/freestylefly/awesome-gpt-image-2",
      "license": "MIT",
      "attribution": "freestylefly/awesome-gpt-image-2"
    }
  ]
}
```

`assets/inspiration/index.json` 使用 `formatVersion`、`libraries`（每项为库摘要与上述 `sources`）和 `total`；每个库摘要的 `package` 指向对应 `<library-id>.zip`。索引不包含案例数组。

### D5. 图片策略：URL 优先，本地兜底，体积优先

- 能从来源获得公开图片 URL 的案例，`image` 直接写 URL，构建不做批量下载；URL 可以是来源原始链接，或锁定 GitHub 提交后的 raw 地址。构建报告记录 URL 来源。
- 没有任何公开 URL、但来源仓库或当前快照提供本地图片的案例，图片在构建期压缩为 WebP（长边 ≤1,024、单张 ≤100KB），放入该案例库 zip，`image` 记录包内相对路径。
- 两者都没有的案例不加入案例库；这同时是“无图案例不需要加”的落点。
- “无图”在构建期以是否存在合法的 `image` 地址（URL 或包内路径）判定，不把远程 URL 的可达性作为入库条件；远程图片的可访问性由运行时加载失败占位与人工抽查处理，避免为了校验 URL 再批量下载图片。
- 全部 `assets/inspiration/`（索引、三个 zip、兜底图片）总大小上限 50MB。URL 优先后，构建不再为所有案例下载图片；兜底图片数量也应远小于 URL 图片数量。
- 现有 976 条案例按同一规则重建：能映射到上游公开 URL 的改用 URL；无法映射但当前有本地资产的，才作为兜底保留在 zip 中。旧松散图片目录删除。**这意味着图片不再保证全部离线可用**；目录、Prompt 与搜索仍可离线使用，远程图片由客户端直接加载，失败显示占位与重试。
- Host 图片路由只服务包内图片：按 `libraryId + caseId` 定位当前库包内的条目，拒绝任意 URL、未知库/案例、跨源和路径穿越；Host 不代理远程 URL，也不在运行时下载图片。
- 不把“把全部图片压进 zip”当作体积优化：WebP 已经压缩，ZIP 对图片收益很小；真正减少来源图片体积的做法是首期只使用 URL，对无 URL 的少数本地图压缩兜底。

### D6. 分类、去重与稳定标识

模型案例库使用共享规范分类词汇表：沿用 `awesome-gpt-image-2` 现有 13 个分类，并增加 `Game & Entertainment`、`Editing & Reference`，共 15 个固定分类；无法映射的进入 `Other Use Cases`。来源适配器负责映射，无法确定时进入其他，不在客户端动态新增分类。风格图鉴保留 handraw 当前 9 个风格组、6 个排版组与 6 个单色组，共 21 个分组。风格库是唯一允许使用自己分组词表的案例库。

去重键为“规范化完整 Prompt + `type`”，只在**不同来源之间**、同一个案例库内执行；同一来源拥有不同 native ID 的案例即使 Prompt 相同也保留，保证旧案例 ID 和收藏不丢失。重复项按来源优先级保留，优先级相同按来源 ID 和案例 ID 字典序处理。被合并的重复项保留全部已知作者/来源链接到 `additionalAttributions`。跨 GPT Images/Nano Banana 的同一 Prompt 可作为不同模型家族案例分别保留。

现有案例 ID 原样保留；新增来源优先使用上游稳定编号，EvoLink 的 case 编号需要分类命名空间，无稳定编号时使用来源 ID、原始 URL 与 Prompt 的确定性哈希。IDs 发布后只追加不重编号。收藏数组直接使用 case `id`，因此旧收藏 `awesome-gpt-image-2::544`、`handraw-style::s-001` 无需迁移。

### D7. 运行时 API 与加载

Host 不再把 catalog JSON 打包进 `lib/index.js`。`lib` 只包含加载/校验代码，数据运行时从 `assets/inspiration/` 读取。

- `inspirations` action：读取 `index.json`，返回三个库的摘要、案例数量和来源元数据；不读取或解压案例 zip。API 响应使用独立的 `schemaVersion: 2`，不与包内 `formatVersion`/`caseSchemaVersion` 混用。
- `inspiration-library` action：接受 `libraryId`，读取对应 zip 的 manifest 和全部案例 JSON，返回该库的案例数组；响应同样为 `schemaVersion: 2`。校验字段与 manifest 计数，按库缓存解析结果。不存在或损坏的库只返回该库错误，不阻塞其他库。
- 图片路由：`/api/mycreator/inspiration-image?libraryId=<id>&caseId=<id>`。只允许当前库中 `image` 为包内相对路径的案例；Host 不把远程 URL 转成图片路由。沿用同源、方法、缓存、安全头、拒绝任意 URL/未知案例、路径穿越和卸载清理契约。
- 客户端首次只请求 `inspirations`；库页签切换时请求 `inspiration-library`。每个库单独维护 loaded/loading/error 状态，成功后缓存；切换过程中忽略过期响应。HTTP(S) 图片地址由 `<img>` 直接加载；包内地址由客户端构造同源路由。
- 不新增 Host 工具、不修改 `mycreator_open`/生成路由/图片生成 API、不新增运行时配置或长任务取消。Host 图片读取不访问网络；客户端只有在渲染 URL 图片时才访问第三方图片站点。

### D8. 客户端信息架构与交互

1. 页签行渲染三个库（`GPT Images`、`Nano Banana`、`风格图鉴`），使用本地化展示名和 `role="tab"`；不再按上游来源名硬编码页签。
2. 页签下方工具栏保持搜索框、仅看收藏、分类三个控件；不增加来源筛选、风格/场景筛选或原生 `<select>`。
3. 当前库的案例展平后参与搜索、分类、分页。搜索匹配 `name`、`prompt`、`description`、`category`、`tags`、`source` 与 `author`；分类与计数来自当前库案例。
4. 卡片显示名称、分类、来源显示名与图片；详情显示名称、`description`、来源显示名、作者、原始链接、仓库/许可、完整 Prompt、复制、收藏与「做同款」，并额外展示跨来源去重合并的 `additionalAttributions`。页脚来源信息来自库索引/来源清单。
5. 切换案例库清空搜索、筛选、选中项、灯箱、复制反馈与分页；加载新库后选中其首个案例。详情图片在 URL 或包内地址任一失败时显示占位和重试。
6. 做同款调用现有回调，只传入完整 Prompt 与 `type`，不自动生成、不改模型/比例/时长、不触发模型切换。

### D9. 构建期流水线与旧逻辑迁移

建议目录（具体文件名以实现为准）：

- `MyCreatorPlugin/scripts/inspiration/sources.*`：来源登记、锁定提交、许可/署名、优先级、归属库、排除项与适配器映射。
- `MyCreatorPlugin/scripts/inspiration/adapters/*`：按来源解析 JSON/Markdown，产出统一 case；负责稳定 ID、描述兜底、图片地址/兜底图选择、分类映射。
- `MyCreatorPlugin/scripts/build-inspiration-packages.mjs`（或等价入口）：抽取、归一、去重、无图剔除、打包 zip、生成 `index.json` 与报告。
- `MyCreatorPlugin/scripts/inspiration/case-schema.json`（或等价 schema 文件）：统一 case schema 的机器可读定义，供构建校验和测试复用。
- 生成产物：`assets/inspiration/index.json`、三个库 zip、必要的包内本地图；不生成旧的松散案例 JSON/图片目录。

现有迁移：

- 删除或停止使用 `src/host/inspiration/data/*.json`、`src/host/inspiration/catalog.ts` 中按 sourceId 解析旧数据的逻辑，以及旧 `assets/inspiration/awesome-gpt-image-2/`、`handraw-style/` 目录。
- 现有 976 条案例按新 schema 重新生成。旧 `sourceId` 与案例 ID 不改，收藏键不变；旧图片若上游 URL 可用则改用 URL，否则作为包内兜底。
- 插图下载/压缩脚本只保留“无 URL 案例的本地兜底图处理”职责；不再全量下载远程图。旧 `assets:inspiration` 脚本改为生成新包/索引。
- 客户端 `catalogCache` 从“全量目录 cache”改为“库索引 cache + 按库案例 cache”；旧来源切换逻辑移除。

流水线只在维护者机器运行。没有新的 Host 工具、没有新的 DSH API 语义、没有外部服务客户端、没有运行时配置；库加载不是长任务，不需要取消语义。`package.json` 的 bundle 形态、`engines.dsh` 和零运行时依赖约束不变。

### D10. 与既有 OpenSpec 的关系

`openspec/specs/` 为空，本变更没有可引用的已归档基线，因此新增三个 capability。`polish-mycreator-brand-and-work-tags` 的实现和 tasks 已完成但未归档，其 `mycreator-inspiration-gallery` 仍描述“两个来源页签”“全部图片本地压缩”。本变更实施后，这些描述会被三个案例库页签、统一 schema 与 zip 包替代。归档前必须二选一：

- 先归档旧 change，再将本 change 的对应表述同步为旧 capability 的 MODIFIED；或
- 先在旧 change 中把来源页签/图片本地化 requirement 改掉，再归档。

不要让两套页签与图片离线契约同时进入 `openspec/specs/`。这是流程协调项，不改变本次运行时的实现设计。

## Risks / Trade-offs

- **[远程图片可用性]** URL 图片依赖第三方站点，可能失效、防盗链、被 CSP 拦截或在离线环境不可见。→ URL 优先是体积与扩展性的代价；提供占位、重试与构建报告；需要彻底离线时应在后续变更中显式改为本地兜底策略，而不是静默下载。
- **[离线体验变化]** 旧版本 976 张图片全部本地，新版本改为 URL 优先；离线只能浏览目录、Prompt 与已有本地兜底图。→ 在 README、NOTICE 与发布说明写清；测试分别验证 URL 地址和包内兜底路径；保留图片失败降级。
- **[体积目标与本地图片残余]** 如果大量来源没有 URL，兜底图片会让包继续变大。→ 50MB 总量门禁；构建报告显示 URL/本地图比例；超过预算必须改来源或做决策，不静默下载全部图片。
- **[许可风险]** 社区案例图片和 Prompt 的权利人可能与仓库作者不同，部分仓库 LICENSE 与 README 徽标不一致，远程图片还可能受原站点条款约束。→ 来源允许清单、锁定版本、逐案例作者/来源链接、NOTICE 记录差异；无许可的 gpt4o、GPL/转载的 image-video、缺逐案例署名的 ai-image-prompts-skill 不纳入；保留上游 takedown 入口。
- **[分类失真]** 多套来源分类合并后会丢失语义。→ 保留 `sourceCategory` 可选字段；风格库使用自己的分组；未知分类进入其他；不把 13 个仓库的原始分类一次性堆进筛选器。
- **[ZIP 实现风险]** 自实现的受限 ZIP 读写器可能遇到损坏包、路径穿越、压缩炸弹、CRC/方法不兼容。→ 只接受流水线生成的 STORE/DEFLATE 包；对路径、大小、条目数、重复名和版本做硬校验；测试标准包、缺文件、越界路径、加密/不支持方法；不因为读取失败影响其他库。
- **[上游漂移与重复]** Markdown 结构、图片 URL、案例编号会变化，合并会产生重复。→ 锁定提交、专用适配器、确定性报告与测试；跨来源精确去重，同来源不同 native ID 保留；现有案例 ID 不重编号；没有运行时抓取。
- **[懒加载竞态]** 用户快速切换页签时旧响应可能覆盖新页。→ 客户端按库维护请求版本/取消标记与错误状态；以当前选中库为准；缓存仅在成功时写入。
- **[归档基线冲突]** 旧 change 的来源页签与图片本地化契约未归档。→ 实施后、归档前按 D10 同步先决条件；不先归档本 change 留下矛盾 spec。

## Migration Plan

1. **基线与来源复核**：确认当前 976 条案例、schema v1、契约测试和旧图片资产；记录 13 个仓库的锁定提交与排除理由。
2. **先做数据与包**：加入统一 case schema、来源登记、适配器、URL/本地图片选择和 zip/索引构建；生成 GPT Images/Nano Banana/风格图鉴三个库；保留旧案例 ID，运行数量、许可、无图剔除、去重、安全、包结构和 50MB 门禁。此阶段旧客户端仍可保持只读，直到包通过测试。
3. **切换 Host**：以 zip 读取器替换旧 data/catalog 导入；上线库索引/按库案例 action 和新图片路由；删除旧松散图片目录；更新来源许可与 NOTICE。
4. **切换客户端**：实现页签索引与按库懒加载、loading/error/retry、URL/包内图片渲染、description 与来源展示；删除旧来源切换和全量目录缓存；保留收藏与「做同款」。
5. **文档与发布**：更新 README、NOTICE、locale 描述与来源许可说明；确认 `lib` 重建产物、包结构、体积门禁；执行 `npm run verify` 与人工浏览（在线 + 离线，验证失败降级）。
6. **回滚**：回退插件版本即可恢复旧目录与本地图片；统一 case schema 不代表运行时覆盖用户数据，收藏键不变；旧版本可继续读取既有收藏。回滚不删除用户生成作品。
7. **归档协调**：先解决 D10 的旧 change 表述，再归档本 change。后续如果要把图片重新全部本地化或切换为离线模式，应作为单独变更明确处理，而不是在本次实现中暗改。

## Open Questions

- 无影响当前实现路径的待定项。后续是否接收 `gpt4o-image-prompts`（需许可）、为 `awesome-image-video-prompts` 建视频/综合案例库，以及是否为远程图片增加缓存/离线包，均属于独立变更。
