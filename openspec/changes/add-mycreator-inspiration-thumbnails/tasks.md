# Tasks

> 以下任务待用户批准后实施。当前 3,634 条/六库计数是 2026-12-15 工作树探测基线。

## 1. 基线与规格协调

- [x] 1.1 实施前重新核对六个库的案例数、3,624 个唯一 image URL、来源清单，以及 `add-mycreator-video-inspiration-libraries`、`expand-mycreator-inspiration-libraries` 的最新状态；若基线变化，先更新本 change 的 proposal/design/specs/tasks 并重新获得批准。验证：保存当前 `index.json`、构建报告和视频变更状态摘要，数字与本 change 一致。
- [x] 1.2 在本变更实施与归档前，协调旧变更中“URL 优先、不批量下载图片”与“卡片直接使用封面 URL”的要求，将其改为“原始 `image` URL 保留、列表使用本地 `thumbnail`、点击后加载原图”，避免归档后的主 specs 并存冲突规则。验证：对旧变更与主 specs 执行 `rg` 检查冲突条款并运行 `openspec validate --all --strict`。

## 2. Schema、包与 Host

- [x] 2.1 在 `case.schema.json` 与 Host `InspirationCase`/`validateCase` 中加入可选 `thumbnail`，保持 `image`、ID、数量、Prompt、来源和分类语义不变，并校验安全相对路径、`.webp` 扩展名；同时更新 `test/inspiration-package.test.mjs` 的拒绝用例。验证：缺字段/空值/越界/非 `.webp` 的缩略图被拒，旧案例仍通过。
- [x] 2.2 在 Host store 校验 `thumbnail` 引用的 zip 条目必须存在，并新增按库/案例读取缩略图的方法；图片路由增加缩略图变体且保留默认原图行为，保持同源/方法/任意 URL/未知库案例/路径穿越/卸载清理与不访问外网约束。验证：Host 契约测试覆盖成功、缺失、未知和拒绝场景，且远程原图仍不经 Host。
- [x] 2.3 将缩略图读取接入 `inspiration-library`/图片 API 的兼容测试与 fixture：旧包（无 `thumbnail`）继续工作，新包可返回缩略图路径并由路由读取。验证：`test/host-contract.test.mjs` 与包 fixture 测试通过。
- [x] 2.4 在 README 案例 JSON 示例与维护文档中记录 `thumbnail` 字段、原图/缩略图语义及兼容性，并让文档示例通过现有 schema 测试。验证：README 示例测试通过，示例同时展示 `image` 与可选 `thumbnail`。

## 3. 构建期缩略图

- [x] 3.1 实现图片源解析与缓存：按案例图片 URL 对应到锁定 `thirdparty` 来源文件，否则从 URL 下载；记录来源类型、URL、源文件哈希并复用已提交的匹配缩略图。验证：fixture 与完整构建报告展示本地/远程/复用分类，重复构建不重复下载未变化图片。
- [x] 3.2 实现构建期 WebP 缩略图生成（Python 3 + Pillow）：长边 ≤280px、不放大、质量 50、method 6、文件 ≤20KiB，超限时降低质量/尺寸或明确失败；对非图片视频字节用 ffmpeg 抽首帧且不打包视频。验证：生成测试图像/视频 fixture，全部输出为 WebP 且满足尺寸与体积门禁。
- [x] 3.3 实现可选构建期图片代理回退（环境变量配置；不在运行时启用），记录直接/代理获取结果；针对当前 YouMind CMS 资源验证可通过代理取得。验证：无代理时明确记录失败，有代理时可覆盖 260 个唯一 CMS 资源且不改变案例原始 URL。
- [x] 3.4 将缩略图接入 `build-inspiration-packages.mjs`：案例 JSON 写入 `thumbnail`，各库 zip 增加 `thumbnails/<稳定案例路径>.webp`（不包含原图或视频），扩展构建报告为逐库成功/缺失/字节/最大尺寸/失败 URL，并保留 50MB 资产门禁。验证：构建、ZIP 结构、schema 与预算测试通过；缩略图条目与案例引用一一对应。
- [x] 3.5 使用修订后的 280px/20KiB 门禁重新生成完整六库缩略图并核对基线：3,624 条案例有缩略图、10 条源失效案例保持无缩略图，缩略图合计 26,606,344 字节（约 25.37MiB）、六库与索引合计 29,632,180 字节（约 28.26MiB）；逐文件检查 ≤20KiB、长边 ≤280px。验证：执行完整构建与 `assets:inspiration:check`，保存最终计数/字节报告并检查提交差异。
- [x] 3.6 更新 README、`NOTICE` 和构建依赖说明：记录缩略图为既有来源图片的衍生文件、Python/Pillow 与 ffmpeg 的构建期要求、代理配置、10 个缺失来源、1 个 MP4 案例及修订后的 280px/20KiB 门禁，保证不新增运行时依赖。验证：`npm run verify` 的 bundle/依赖检查和文档测试通过。

## 4. 客户端预览与灯箱

- [x] 4.1 更新客户端案例类型与 `isCase` 校验以接受可选 `thumbnail`，把图片 URL 选择拆为“缩略图 URL（存在时）/原始 `image`”两个路径，保持原始 URL 不被重写。验证：客户端契约测试覆盖有无 `thumbnail`、URL 与包内路径。
- [x] 4.2 卡片与详情预览改用缩略图，灯箱打开时才渲染原始 `image`；无缩略图时回退旧行为，缩略图失败显示占位与重试，灯箱原图失败可退出。验证：jsdom 测试断言列表/详情 `img.src` 指向缩略图且不指向原图，点击后原图 URL 才出现。
- [x] 4.3 覆盖六库一致性：GPT Images、Nano Banana、风格图鉴、Seedance、广告视频、其他视频都使用缩略图；验证按库懒加载、切换缓存、搜索、分类、仅看收藏、收藏键、分页、视频「做同款」与原图/署名链接不回归。验证：`test/client-contract.test.mjs` 与 Host 测试全部通过。
- [x] 4.4 更新客户端文案、加载/失败状态样式与无障碍：保留 `imageAlt`/名称替代文本、键盘 Enter/Space 打开、Escape/焦点陷阱/关闭回焦；在 README 更新列表与详情为缩略图、点击灯箱查看原图的说明。验证：键盘可达与焦点回归测试通过，人工核对文本/样式。

## 5. 集成验证

- [x] 5.1 执行完整包构建、资产检查与测试：`npm --prefix MyCreatorPlugin run assets:inspiration`、`assets:inspiration:check`、`npm --prefix MyCreatorPlugin run verify`、`openspec validate --all --strict`；验证 3,624/3,634 覆盖、10 个缺失记录、所有缩略图门禁、50MB 预算与单一 bundle 契约。
- [x] 5.2 核对运行时边界与仓库体积：确认 `MyCreatorPlugin` 的运行时依赖仍为空、没有新 DSH 工具/服务客户端、未修改 `thirdparty/` 与 `docs/how-to-build-a-dsh-plugin.md`；记录修订后的资产与仓库增量并确认仍满足预算。验证：`git diff --stat`、bundle 检查和依赖检查通过。
- [ ] 5.3 执行人工 UI 验收：在有网与无网环境打开六个库，确认列表先显示本地缩略图、远程原图只在点击后请求、10 个缺失案例显示回退占位、搜索/收藏/灯箱/「做同款」与键盘操作正常，并记录截图或验收备注。验证：人工验收记录完成；若有失败，不归档本 change。

## Workflow follow-up

- 在用户验收本 change 并完成上述协调后归档，归档时同步更新主 specs。
- 10 个失效源 URL 的替代内容与 1 个误标 MP4 的原始 URL 质量修复留作独立内容变更，不改变本变更的案例 ID 与缩略图方案。
