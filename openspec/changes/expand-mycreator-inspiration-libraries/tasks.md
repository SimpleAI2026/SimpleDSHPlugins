# Tasks

> 以下任务待用户批准后实施；当前仅完成 OpenSpec 规划。实施期间不修改 `thirdparty/` 既有留档，不新增运行时依赖，且在用户批准前不写插件业务实现。

## 1. 基线、来源登记与统一 case schema

- [x] 1.1 记录重构基线：`npm --prefix MyCreatorPlugin test` 中灵感测试覆盖的 2 个来源、976 条案例、约 60MB 松散图片，以及全量目录一次加载的现状；把命令输出保存在实现记录中，作为迁移前后对照。
- [x] 1.2 新增来源登记表，列出 13 个候选仓库的完整提交 SHA、仓库地址、许可、署名要求、归属案例库、案例优先级、适配器与准入/排除原因；验证来源登记测试逐一断言 13 个候选，且 10 个纳入来源的许可、仓库与署名非空。
- [x] 1.3 在登记表和来源元数据中修正许可来源：`awesome-gpt-image-2` 与 `handraw-style` 使用上游 MIT，不沿用旧快照的 Apache-2.0；为 `Awesome-Nano-Banana-images`、`awesome-gpt-image`、`awesome-nanobanana-pro` 记录 LICENSE 与 README 徽标差异及额外署名要求；验证元数据测试覆盖这些差异并确认无许可的 `gpt4o-image-prompts` 被拒绝。
- [x] 1.4 定义统一 case schema v1 和机器可读 schema 文件：必填 `id`、`name`、`type`、`prompt`、`description`、`source`、`sourceId`、`image`、`category`，`type` 仅 image/video，`image` 为 HTTP(S) URL 或包内相对路径；验证 schema 测试拒绝缺字段、空 `image`、空 `description`、非法 `type` 与来源特有必填字段。
- [x] 1.5 在维护文档中记录 case schema、`description` 的确定性生成规则和 `image` 地址规则，并给出 GPT Images、Nano Banana、风格图鉴三条合法示例；验证文档示例全部通过 schema 校验。

## 2. 构建期来源适配与归一

- [x] 2.1 实现 5 个 GPT Images 适配器并刷新/抽取：`awesome-gpt-image-2`（546 条）、`awesome-gpt-image-2-API-Prompts`（966 个 Case 块，至少 775 条带 Prompt）、`GPT-Image2-Skill`（191 条）、`awesome-gpt-image`（72 条）、`YouMind-OpenLab-awesome-gpt-image-2`（126 条）；验证每条产出统一字段与可解析图片来源，来源原始条目数写入构建报告。
- [x] 2.2 实现 4 个 Nano Banana 适配器：`Awesome-Nano-Banana-images`（138 个例子，137 条带 Prompt）、`awesome-nanobanana-pro`（70 条）、`awesome-nano-banana-pro-prompts`（129 条）、`banana-prompt-quicker`（323 条）；排除其 33 条 NSFW 分类后验证源级保留数约为 290 条，且案例 JSON 中不存在 NSFW 条目或图片来源。
- [x] 2.3 实现风格适配器并刷新 `handraw-style`：验证可抽取 396 种风格、194 种排版、36 种单色共 626 条，保留风格/排版/单色分组，不把风格案例写入模型案例库。
- [x] 2.4 实现统一字段归一和规范分类映射：模型库使用 15 个固定分类，未知分类归入 `Other Use Cases`；`description` 优先取上游描述、缺失时由 Prompt 生成确定性摘要；验证所有案例字段一致、描述非空、来源不被伪造，且风格库继续使用其上游分组。
- [x] 2.5 实现稳定 case ID、跨来源去重与署名合并：已有来源使用 `sourceId::nativeId` 且保持不变；同来源不同 native ID 即使 Prompt 相同也保留，跨来源重复 Prompt 只保留一条并按优先级合并署名；新增来源优先使用稳定上游编号，EvoLink 的分类内重复编号必须带分类命名空间，缺失时生成确定性哈希；验证去重结果、详情来源链接与相同输入重复构建结果。
- [x] 2.6 实现无图/无 Prompt 剔除：没有 HTTP(S) 图片 URL 也没有可用本地图片的条目、缺少完整 Prompt 或名称的条目不得进入任何案例 JSON、索引、案例计数和收藏；验证构建报告分别列出剔除原因与数量。
- [x] 2.7 实现来源构建报告并验证准入：报告包含 13 个候选来源的结论和 10 个纳入来源的原始/保留/去重/无图剔除/无 Prompt 剔除/安全排除计数；验证包和索引中没有 `gpt4o-image-prompts`、`awesome-image-video-prompts`、`ai-image-prompts-skill` 的案例、数量或来源入口。

## 3. 图片来源策略与案例库 zip 构建

- [x] 3.1 实现 URL 优先的图片来源解析：能获得公开 URL 的案例直接写 URL；GitHub 仓库内的本地图按锁定提交转换为 raw URL；远程图不下载、不复制进包；验证构建测试用 URL 计数断言没有为入库批量下载图片。
- [x] 3.2 实现本地兜底图：只有无公开 URL 且来源提供本地图时，压缩为 WebP（长边 ≤1,024、单张 ≤100KB）放入对应库 zip，`image` 写包内相对路径；验证 URL/本地来源混合 fixture 的字段与包内文件一一对应。
- [x] 3.3 实现案例库 zip 写入器：每个库一个 zip，包含 `manifest.json`、一个或多个统一 schema 的案例 JSON 和包内图片；写入器使用 UTF-8 条目、STORE/DEFLATE、固定条目顺序/时间戳，并对相同输入生成一致内容；验证缺 JSON 文件、重复条目、绝对路径与 `..` 路径在构建或读取测试中被拒。
- [x] 3.4 生成 `assets/inspiration/index.json`：包含三个库的稳定 ID、展示名、案例数、包名与来源元数据；验证索引只含摘要、不含案例数组，且与各 zip manifest 的库名、来源、案例数一致。
- [x] 3.5 实现包资产清理与预算门禁：构建后 `assets/inspiration/` 下只有索引、三个库 zip 与包内兜底图，旧 `awesome-gpt-image-2/`、`handraw-style/` 松散图片目录不存在；索引、zip 和兜底图合计不超过 50MB；验证超过预算时构建失败。
- [x] 3.6 更新构建脚本入口（如 `inspiration:build`）并在维护文档说明如何从 `thirdparty/` 留档重建索引、zip 和报告；验证从仓库根执行文档命令可生成可通过测试的产物，且不依赖运行时网络。
- [x] 3.7 为包结构和图片来源新增构建测试：逐一校验三个 zip 的 manifest、案例文件、字段、案例数、无图条目不存在、URL/本地路径、包内图片存在与体积上限；验证相同输入连续构建两次结果语义一致。

## 4. Host 包读取、API 与旧逻辑迁移

- [x] 4.1 实现受限 ZIP 读取器与包校验：使用 Node 内置能力读取中央目录、manifest、案例 JSON 和包内图片，只支持本流水线生成的规则，校验版本、路径、大小、条目方法、重复条目与 CRC；验证不需要新增运行时依赖，也不把 zip 解压到磁盘。
- [x] 4.2 将 `inspirations` action 改为只返回库索引摘要，并新增按库读取案例的 action：读取指定库 zip、按 manifest 顺序合并一个或多个案例 JSON、校验案例 schema 与数量、按库缓存；验证响应使用 schemaVersion 2、首屏不会解压全部库，损坏或缺文件的库只影响自身。
- [x] 4.3 更新图片路由为按 `libraryId + caseId` 定位包内图片：保留同源、方法、缓存、安全头、拒绝任意 URL/路径穿越/未知库与未知案例、卸载清理等契约；验证 URL 图片绕过 Host 路由，Host 不发起任何外部网络请求。
- [x] 4.4 删除旧的运行时目录/图片逻辑：不再从 `src/host/inspiration/data/*.json` 导入案例，不再读取旧松散图片目录；验证 Host 测试、构建产物和运行时代码中均无旧 data 路径或旧 asset 目录引用。
- [x] 4.5 更新 Host 契约测试：覆盖三库最低数量（GPT Images ≥1,300、Nano Banana ≥600、风格图鉴 ≥620）、统一 schema、允许/禁止来源、无 NSFW、无图案例不出现在目录、索引/manifest/案例数一致、校验来源许可与 50MB 门禁。
- [x] 4.6 在 README/维护文档记录库索引、zip 读取、按库加载 action、图片路由参数与失败降级；验证文档示例、Host 测试和 `npm run build` 产物一致。

## 5. 客户端按库加载与灵感 UI 重构

- [x] 5.1 将客户端目录加载改为“索引 + 按库案例”：首次进入只请求库索引；选中/切换到未加载库时请求对应案例，成功后缓存；处理并发切换、过期响应、加载中、错误、重试；验证客户端契约测试覆盖首屏请求数量和切换缓存。
- [x] 5.2 渲染三个案例库页签并删除旧来源页签/来源名称硬编码；验证页签顺序、本地化文案、加载状态、选中状态和无旧 source tabs 的行为。
- [x] 5.3 按新 schema 渲染卡片与详情：显示 `name`、`description`、`source`、`category`/`tags`、作者、原始来源、仓库/许可；图片按 HTTP(S) URL 直接渲染、包内路径走同源路由；验证 URL 与本地两种 fixture 都能区分，且卡片不再只显示标题和分类。
- [x] 5.4 调整搜索与筛选：搜索匹配 `name`、`prompt`、`description`、`category`、`tags`、`source`、`author`；搜索、仅看收藏、分类和加载更多只作用于当前库；保留三控件工具栏与无原生 `<select>` 契约；验证无图案例不会出现且搜索结果数量正确。
- [x] 5.5 保留切换重置、收藏兼容与「做同款」：切换库清空搜索/筛选/选中/灯箱/复制反馈/分页；收藏使用 case `id`，旧 `awesome-gpt-image-2::544`、`handraw-style::s-001` 收藏有效；`type` 图片/视频分流，不自动生成、不改其他草稿或强制切换模型；验证对应 client 测试。
- [x] 5.6 更新客户端测试 fixture 为“库索引 + 按库案例”和新 case schema，删除依赖旧 catalog v1 的断言；验证列表、搜索、收藏、灯箱、错误占位、主题、窄布局与键盘可达测试全部通过。
- [x] 5.7 更新 `MyCreatorPlugin/README.md` 的灵感功能说明，写清按库加载、案例 schema、URL/本地图片和图片失败降级；验证文档描述与当前 UI 行为一致。

## 6. 迁移、许可与集成验收

- [x] 6.1 用新格式重建现有 976 条案例：能够映射上游 URL 的改写 `image` 为 URL，无法映射但当前有本地图片的作为包内兜底；验证旧案例数量、稳定 ID、旧收藏和「做同款」不回归。
- [x] 6.2 删除或停用旧 `assets/inspiration/awesome-gpt-image-2/`、`handraw-style/` 目录及旧的逐来源 data JSON，并移除只为旧全量图片下载服务的脚本路径；验证发布包中不存在旧资产，需要的兜底图已进入对应 zip。
- [x] 6.3 更新 `NOTICE`、来源许可/署名和 README，记录 10 个来源的锁定版本、许可、许可差异、URL/本地兜底策略与 no-image 剔除规则；验证 NOTICE、登记表、索引来源元数据一致，且 `thirdparty/` 与 `docs/how-to-build-a-dsh-plugin.md` 未被修改。
- [x] 6.4 更新 `package.json` 描述、`locale/*.json` 相关文案及构建脚本说明，不新增运行时依赖；验证 `npm --prefix MyCreatorPlugin run verify` 中的 typecheck、check:build、check:bundle 与全部测试通过。
- [x] 6.5 运行包审计：确认 `assets/inspiration/` 只有索引、三个库 zip 与必要包内图片，所有案例字段与图片来源均可解析，包总大小 ≤50MB，旧松散图与旧 data JSON 不存在；验证 `check:bundle` 仍可加载单一 `dsh-mycreator-plugin`。
- [ ] 6.6 执行人工验收：分别在有网与无网环境打开灵感页，验证页签索引、按库懒加载、缓存、加载失败重试、远程图失败占位、包内兜底图、搜索、分类、收藏、灯箱、来源跳转和「做同款」；记录截图/验收记录。
- [x] 6.7 运行 `openspec validate expand-mycreator-inspiration-libraries --strict` 与 `openspec validate --all --strict`，并确认本 change 的 proposal、case-package/libraries/catalog-pipeline 三份 spec、design 与 tasks 互相一致。

## Workflow follow-up

- 在归档本 change 前，先按 `design.md` 的 D10 协调 `polish-mycreator-brand-and-work-tags` 中未归档的来源页签与图片本地化契约，避免 `openspec/specs/` 出现两套互相矛盾的灵感页/图片行为。
- 用户批准并完成实施后，按 OpenSpec 流程归档本 change，再检查归档后的 `mycreator-inspiration-libraries`、`mycreator-inspiration-case-package` 与 `mycreator-inspiration-catalog-pipeline` 主 spec。
