# Tasks

> 用户已批准实施；自动化代码、资产和契约测试已完成。余下 4.3 为有网/断网环境的人工 UI 验收，待在真实客户端执行。

## 1. 来源准入、视频路由与构建数据

- [x] 1.1 扩展 `MyCreatorPlugin/scripts/inspiration/sources.json` 的视频来源登记：覆盖本变更的 22 个视频候选，记录 5 个纳入来源的目标视频库、17 个排除来源的原因（其中 Goku 因案例量过大、超出精选范围排除），并为跨库来源 `awesome-ai-video-prompts` 增加显式 `libraryRoutes`。验证来源登记测试断言 22 个视频候选、5 个纳入/17 个排除、纳入来源许可与署名非空、Goku 与其余未准入来源不进入构建。
- [x] 1.2 让视频适配器与构建分组支持案例级目标库：Ofox 按 Seedance 2.5 → `seedance`、Hailuo 3 / Wan 3.0 → `other-videos` 的显式映射路由，未登记模型使构建失败。验证拆分得到 151/186/138 条，案例只进入一个库，最终 case JSON 不包含内部路由字段，案例 ID 仍为 `<sourceId>::<nativeId>`。
- [x] 1.3 将构建库清单改为六个库并移除 `videos`：设置 `seedance`、`ad-video`、`other-videos` 的展示名、说明、最低案例数和包名，按目标库去重及聚合来源元数据，重新生成 `assets/inspiration/index.json` 与 zip。验证索引顺序为六库、总案例数 3,634、三个视频库为 279/52/427，Goku 不出现在任何库，各 manifest 与索引一致，且 `assets/inspiration/` 不再有 `videos.zip`。
- [x] 1.4 更新构建报告：逐条覆盖 22 个视频来源的纳入/排除结论和原因，纳入来源记录目标库与原始、保留、去重、无名、无 Prompt、无图、安全剔除计数。验证报告与索引、manifest、实际包案例数一致，且被排除来源（含 Goku）不会进入任何计数。
- [x] 1.5 更新 `NOTICE`、来源登记说明、`docs/inspiration-case-libraries.md` 与 `.csv` 的视频接入状态和许可说明：5 个纳入来源标到三个新库，17 个来源保留排除原因；验证文档、索引、manifest、来源元数据一致，且未修改 `docs/how-to-build-a-dsh-plugin.md`。

## 2. Host 与包读取契约

- [x] 2.1 更新 `MyCreatorPlugin/test/host-contract.test.mjs` 覆盖六库索引与三个视频库：验证索引顺序、包名、案例数、案例类型、来源列表与许可元数据，三个视频库可按 `libraryId` 读取，且不存在 `videos` 库、`videos.zip` 或 `videos` 的来源元数据。
- [x] 2.2 验证 Host 通用读取逻辑不依赖库数量或旧 `videos`：未知 `libraryId`、损坏 zip、缺 manifest 或案例数不匹配时按既有错误返回；`inspiration-library` 响应仍为 `schemaVersion: 2`，首屏只读索引。验证相关 Host 契约测试通过。

## 3. 客户端与界面行为

- [x] 3.1 更新灵感页库标签映射与本地化：加入 `seedance`、`ad-video`、`other-videos` 的中英文标签并移除旧 `videos` 标签；验证 `client-contract.test.mjs` 断言六页签顺序、中英文文案、默认选中 GPT Images，且不存在旧「视频创作」/「Video Creation」页签。
- [x] 3.2 补充三个视频库的浏览测试：按库懒加载与会话缓存、单库失败隔离、切换重置、仅当前库搜索/收藏/分类、卡片与详情的来源署名和库页脚许可、封面加载失败占位。验证测试覆盖工具栏仍只有搜索、仅看收藏和分类三项。
- [x] 3.3 补充视频案例的「做同款」「复制 Prompt」与收藏测试：点击后切到视频模式并带入完整 Prompt，不自动生成、不改模型/比例/时长等其他草稿参数，不强制切换模型；复制提供成功/失败反馈；既有案例 ID 收藏在库拆分后仍生效，存储失败时降级为会话收藏。
- [x] 3.4 更新 `README.md`、灵感页文案源（i18n 与 `locale/*.json`）的说明，写明六库顺序、三个视频库的来源和案例数、`videos` 不再是案例库；验证文档不再声称四库或单一视频库，并与索引及客户端文案一致。

## 4. 集成验收

- [x] 4.1 运行 `npm --prefix MyCreatorPlugin run assets:inspiration` 和 `npm --prefix MyCreatorPlugin run verify`；验证类型检查、构建检查、bundle 检查与全部测试通过，构建生成六库 zip 与索引。
- [x] 4.2 运行 `npm --prefix MyCreatorPlugin run assets:inspiration:check` 并审计 `assets/inspiration/`：只包含索引、六个 zip 与必要包内图片，无 `videos.zip` 或旧视频包，总大小不超过 50MB，来源裁决与构建报告一致。记录命令输出与目录清单。
- [ ] 4.3 在有网与断网环境人工验收灵感页：六页签、三个视频库的懒加载/缓存/失败重试、来源与许可展示、封面占位、搜索/分类/收藏、「做同款」到视频模式、复制 Prompt、旧收藏兼容。记录验收结果与截图。
- [x] 4.4 运行 `openspec validate add-mycreator-video-inspiration-libraries --strict` 与 `openspec validate --all --strict`，确认 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有留档、运行时依赖和密钥范围无越界改动；记录命令结果与 `git diff --stat`。

## Workflow follow-up

- 在归档本变更前完成规划协调：将 `expand-mycreator-inspiration-libraries` 的页签要求限定为图像案例库页签，或先归档该变更并同步主 specs，确保 `openspec/specs/` 不会同时存在「只能有三个一级页签」和「追加三个视频页签」两套约束。
- 用户批准并完成上述任务后运行 `openspec archive add-mycreator-video-inspiration-libraries`，再核对归档后的 `mycreator-inspiration-video-libraries` 与 `mycreator-inspiration-video-catalog` 主 specs 及 `expand-mycreator-inspiration-libraries` 的协调结果。
