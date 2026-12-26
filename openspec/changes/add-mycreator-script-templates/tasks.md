# Tasks

> **状态：用户已于 2026-12-25 明确批准加入精简 12 个方案并授权直接实施（不执行 `git commit` / `git push`）。**
> 已确认参数：新增 12 个剧本模板（基础体裁 3、好莱坞 5、儿童 4），书架共 32 个；筛选标签 5 个（全部 32 / 小说提纲 20 / 基础体裁 3 / 好莱坞 5 / 儿童 4）；短剧每集 15–30 秒、默认 30 集季纲且单集独立；时长越界为 `duration` warning 不阻断提交。
> 实施约束：不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 既有留档；工作树存在其它前序未提交改动，编辑共享文件时先读当前内容做最小编辑，不覆盖无关改动。

## 1. 前置批准门与基线保护

- [x] 1.1 取得用户对加入范围的明确批准，确认精简清单（12 个）、短剧分集口径（15–30 秒/集、默认 30 集季纲、单集独立）与时长规则（字数下限阻断、`duration` warning 不阻断），并同步修订四份规划产物。验证：四份产物数量与 ID 一致，更新后 `openspec validate add-mycreator-script-templates --strict` 通过。
- [x] 1.2 记录实施前 `git status --short` 快照与 `MyCreatorPlugin/package.json` 当前版本号（`0.15.2`），并在 `MyCreatorPlugin/` 运行基线测试 `node --test test/novel-templates.test.mjs test/novel-pipeline.test.mjs test/novel-library.test.mjs test/novel-library-client.test.mjs`。验证：基线 61 个测试全部通过（已执行通过）。

## 2. 剧本配置类型、状态校验与元素/时长估算引擎

- [x] 2.1 新建 `MyCreatorPlugin/src/shared/novel-script.ts`（纯类型、运行时枚举常量与 `ScriptBookProfile` 接口，不 import Node/Host 模块）与 Host 纯函数模块 `MyCreatorPlugin/src/host/novel/script-format.ts`：按 `design.md` D5/D6 实现 `analyzeScriptText`（`scene-beat` 行优先级、`hollywood-spec` 状态机、`repetitionLines` 原文行号与偏移收集）与 `estimateScriptDuration`（未取整秒数求和后再 `round1`，`midpointSeconds` 计算）。新建 `MyCreatorPlugin/test/novel-script-format.test.mjs` 覆盖两格式元素归类、多行对白、括注剥离、`[VO]`/`[SFX]`/`[画面文字]`/`♪` 行、中英混读、长动作段拆拍及无舍入精确例（40 字+4 拍 → 16/22/19；120 字 → 32/42/37）。验证：`cd MyCreatorPlugin && node --test test/novel-script-format.test.mjs && npm run typecheck` 通过。
- [x] 2.2 在 `src/host/novel/schema.ts` 的 `NovelBookConfig` 声明 `script?: ScriptBookProfile` 并在 `validateNovelState` 中校验结构与正数递增区间；检查 `context-pack.ts` `renderStateFacts` 是否展开 `book` 并在展开时跳过 `script` 键。补充 `test/novel-pipeline.test.mjs`（或新测试文件）覆盖合法配置通过、非法枚举/颠倒区间/非递增元组报错、无 `script` 旧状态原样通过。验证：相关测试文件与 `npm run typecheck` 通过。
- [x] 2.3 在 `src/host/novel/checks.ts` 加入 `'duration'` rule 与 `CheckStats.scriptDuration`，导出 `resolveChapterMinWords(state)` 供检查器与提示词共用；按 `design.md` D6 实现剧本分支（`length` 用作品下限、剧本 `truncation` 查全文括号后剥白名单结束行并认 `.`、`repetition` 用 `repetitionLines` 且证据映射原文、`duration` 中点超窗只进 `warnings`），无 `script` 分支逐字保持旧行为。新建 `test/novel-script-checks.test.mjs` 覆盖 spec 全部检查 Scenario、6 组参数参考组合中点均在窗口内自检与旧小说规则不变断言。验证：`node --test test/novel-script-checks.test.mjs test/novel-pipeline.test.mjs` 通过。

## 3. 剧本模板构造函数与 12 个原创模板数据

- [x] 3.1 新建 `src/host/novel/templates/script-common.ts`，提供 `scene-beat` / `hollywood-spec` 格式契约最小范例块、按时长参数生成预算段与默认 `instruction` 组装函数，保证 `instruction` 含 `已保存的本章细纲`/`已提交正文`/`只写本章` 且全部资料不含 `${`、URL、`![`、`金庸`、`古龙`；同时让组装后的 `style.length <= 2400` 且核心内容在前 2200 字内。在 `test/novel-script-templates.test.mjs` 先写通用断言辅助函数与构造函数单测。验证：`node --test test/novel-script-templates.test.mjs` 通过。
- [x] 3.2 按 `design.md` D2 蓝本实现 3 个基础体裁模板文件：`script-short-drama.ts`（15–30s/默认 30 集/原创钟表修复铺故事/短剧轴）、`script-long-series.ts`（5m/默认 12 集/剧集引擎与 act-out/原创索道站故事）、`script-film-sequences.ts`（10m/默认 10 集/序列法 10 序列映射三幕/原创高原测绘站故事）。均用 `scene-beat`，总纲前 2400 字内列全 `- 第k集：` 条目，`world`/`characters` 去空白 ≤1400 且长度 ≤1480。在 `test/novel-script-templates.test.mjs` 逐个断言通过。验证：`node --test test/novel-script-templates.test.mjs` 通过。
- [x] 3.3 按 `design.md` D2 蓝本实现 5 个好莱坞模板文件（均 `hollywood-spec`、`10m`/默认 10 集/G3 参数）：`script-hollywood-spec.ts`、`script-hw-action.ts`、`script-hw-scifi.ts`、`script-hw-thriller.ts`、`script-hw-romcom.ts`。每份 `style` 用好莱坞格式契约（`INT./EXT.`、现在时动作、`**角色名**` cue、短括注、`(V.O.)/(O.S.)`、`FADE IN:/FADE OUT.` 等）与专属类型节拍/原创示例，总纲 10 集序列分配表在前 2400 字内。加入 `test/novel-script-templates.test.mjs` 断言好莱坞格式标记、时间轴预算与防换皮。验证：`node --test test/novel-script-templates.test.mjs` 通过。
- [x] 3.4 按 `design.md` D2 蓝本实现 4 个儿童模板文件（均 `scene-beat`）：`script-kids-adventure.ts`（动画冒险 5m/12 集）、`script-kids-science.ts`（科普益智 5m/12 集）、`script-kids-musical.ts`（音乐歌舞剧 5m/12 集，含 `♪` 语法与副歌变奏说明）、`script-kids-toddler.ts`（幼儿认知 15–30s/30 集，慢语速、单点认知、零惊吓）。加入 `test/novel-script-templates.test.mjs` 断言适龄文本规则、音乐剧 `♪`、专名黑名单与 12 个剧本模板两两总纲非公共行重合率 <30%。验证：`node --test test/novel-script-templates.test.mjs` 通过。

## 4. 模板注册、i18n 与骨架状态初始化

- [x] 4.1 原子完成注册（一起改齐以过类型与目录测试）：`src/shared/novel-template.ts` 扩展 `NOVEL_TEMPLATE_IDS`（前 20 不变，后 12 按 `design.md` D2 表顺序）与 `NOVEL_TEMPLATE_KEY_STEMS`，re-export `novel-script.ts` 类型并提供 `SCRIPT_TEMPLATE_META`、`isScriptNovelTemplate`、`scriptTemplateMeta`、`isScriptShelfFilter`（`NOVEL_TEMPLATE_VERSION` 保持 `1`）；`src/host/novel/templates.ts` import 12 个模板并填齐 `CONTENT`；`src/client/i18n.ts` 在 ZH 与 EN 同步补 12×3 条模板文案（中英文 label 各自两两不同且不与旧 20 个重复，结构标签含时长或类型）与筛选标签 5 个 key、筛选组 aria、「集」单位与剧本按钮文案 key。更新 `test/novel-templates.test.mjs` 的「恰为二十个」断言为「前 20 个小说 ID/顺序/版本不变、总数 32、后 12 个 ID 顺序精确匹配」，新增 meta 分布断言（`base/hollywood/kids` = `3/5/4`，`15-30s/5m/10m` = `2/4/6`，`scene-beat/hollywood-spec` = `7/5`）。验证：`npm run typecheck && node --test test/novel-templates.test.mjs` 全绿（原全模板循环断言在 32 项上全过）。
- [x] 4.2 修改 `src/host/novel/scaffold.ts` `initialNovelSkeleton`：在 `createInitialNovelState` 后、`buildProjectionFiles` 前按 `scriptTemplateMeta(templateId)` 深拷贝写入 `state.book.script` 并设置 `min_words_per_chapter`（120/1000/2200/80）与 `context_budget_chars: 24000`，非剧本完全不进入。补充测试验证四类代表模板 `state.json` 参数落盘、空白与旧模板 `book` 不变，并构造完整运行产物走 `commit` 流程验证提交重跑不被默认 2000 字/截断规则拦截、成功写入 `正文/第001章.md` 且 `state_revision` 加 1。验证：相关测试文件全部通过。

## 5. 流水线提示、补细纲协同与技能文档

- [x] 5.1 修改 `src/host/novel/service.ts`：`buildDraftPrompt` 与 `buildReviewPrompt` 传入 `state`（调用点同步），仅当 `state.book.script` 存在时让起草 prompt 显示 `resolveChapterMinWords(state)` 真实下限与 `targetSeconds` 窗口及剧本格式要求（不含「默认 2000 字」）、审稿 prompt 追加时长估算/格式/适龄关注；无 `script` 时 prompt 文本逐字不变。补测试断言两种作品 prompt 差异与小说 prompt 原样。验证：`node --test test/novel-pipeline.test.mjs test/novel-script-checks.test.mjs` 通过。
- [x] 5.2 修改 `src/host/novel/outline-preparation.ts` `outlinePreparationPrompt` 增加可选 `script` 参数并追加 `goal`/`events`/`hook` 时间轴与终集收束指引（不改 `parsePreparedOutline`），grep 所有调用点传入 `state.book.script`；补测试验证 prompt 文本与模拟 JSON 经 `parsePreparedOutline` 解析后过细纲检查。验证：`node --test test/novel-pipeline.test.mjs test/novel-host-contract.test.mjs` 通过。
- [x] 5.3 更新 `MyCreatorPlugin/skills/story/SKILL.md` 的 MyCreator 本地约定段（保留 oh-story MIT 归属头不变）：把「共 20 个，不分组」更新为 32 个（20 小说提纲 + 12 剧本模板）与 5 个筛选标签说明，补一句剧本时长档、格式契约与界面「集」单位说明。验证：grep 无「共 20 个」残留，`git diff -- thirdparty docs/how-to-build-a-dsh-plugin.md` 为空。

## 6. 客户端书架筛选、「集」单位文案与样式

- [x] 6.1 新建纯模块 `src/client/features/narrative/novel-template-filter.ts`（`NovelTemplateShelfTab = 'all' | 'outline' | ScriptShelfFilter`、5 个 tab 常量、`filterNovelTemplatesByTab`）；修改 `NovelLibrary.tsx` 模板区：保留唯一 `<h2>` 与唯一 `.mc-novel-template-grid`，上方渲染 5 个 `<button type="button" aria-pressed>` 筛选按钮（默认 `'all'`，只改本地 state 不调 Host），grid 渲染筛选后子集；在对应 CSS 文件加筛选行样式（用现有主题变量、窄屏不撑破宽度）。补纯函数与客户端测试验证 5 个 tab 过滤数量为 `32/20/3/5/4`、单 grid 与 `aria-pressed` 契约。验证：`npm run typecheck && node --test test/novel-library-client.test.mjs` 通过。
- [x] 6.2 修改 `NovelLibrary.tsx` 作品卡、`NovelWorkbench.tsx`、`NovelQuickGenerate.tsx`、`NovelLibraryReader.tsx`：用 `isScriptNovelTemplate(templateId)` 将剧本作品用户可见的单位文案换为「集」（内部 `chapter`、RPC 参数与文件名不变），补齐 i18n key；更新客户端测试断言剧本显示「集」、空白与小说模板仍显示「章」。验证：`npm run typecheck && node --test test/novel-library-client.test.mjs test/novel-wuxia-quick-client.test.mjs test/client-contract.test.mjs` 通过。

## 7. 发布文档、版本 bump 与构建产物同步

- [x] 7.1 在 `MyCreatorPlugin/README.md` 小说能力段落最小增补 12 个剧本模板（基础 3 / 好莱坞 5 / 儿童 4）、三档时长、5 个筛选标签与 `duration` 时长估算告警说明（保留工作树无关改动）。验证：diff 仅触及目标段落，数字与 `spec.md` 一致。
- [x] 7.2 按 AGENTS.md 4.1 升 `MyCreatorPlugin` MINOR（读取当时 `package.json` 版本 `X.Y.Z` → `X.(Y+1).0`），同步 `package-lock.json` 两处版本，核对并最小同步 `docs/dsh-market-submission.md` 中本插件版本引用；运行 `npm run build` 更新 `lib/`，并在仓库根执行 AGENTS.md 4.1 第 6 条扫描脚本确认各插件版本与 lockfile 一致（`Star500Plugin` 无改动不 bump）。验证：扫描输出版本一致、`npm run check:build` 通过。

## 8. 全量集成验证与真实 DSH 实测

- [x] 8.1 在 `MyCreatorPlugin/` 运行 `npm run verify` 并在仓库根运行 `openspec validate add-mycreator-script-templates --strict` 与 `openspec validate --all --strict`。验证：退出码全部为 0；若全量校验受他人未归档文件影响失败，记录对比而不改他人文件。
- [x] 8.2 用本机 DSH CLI 在独立测试 profile 验证插件加载与激活，并记录桌面验收边界。已实测通过（隔离临时 `DSH_HOME=/tmp/...`、不动 `desktop`/`web`/真实 `~/.dsh`，验证后已清理临时目录）：`dsh plugin add` 安装本地包成功（`dsh-mycreator-plugin 0.16.0`）；`--dump-config` 含 `dsh-mycreator-plugin` 层（`id: mycreator`）；真实启动 DSH Web（`0.3.0-rc.5`）日志零 error/warn/did not activate；用 token 换 Cookie 调真实 HTTP API 验证 `novel_library_templates` 返回 32 项（后 12 个剧本 ID 精确匹配）、`novel_template_preview` 含示例与第 30 集分集规划、`novel_library_create` 三类建书落盘 `state.json` 参数正确（短剧 minWords=120 scene-beat/15-30s、好莱坞悬疑 minWords=2200 hollywood-spec/10m、小说模板 minWords=2000 无 script）且未预写正文、`novel_library_list` 正常；另以模拟 AI 会话驱动打包 `lib/index.js` 完成七阶段流水线与第 2 集缺细纲自动补齐并提交（`test/novel-script-pipeline.test.mjs`）。**待人工桌面验收**：桌面 App 设置页安装/升级展示、浏览器里点击筛选标签与「生成首集」按钮的真实手感，以及使用用户真实模型会话实写剧本的产出质量与审稿交互（需消耗用户模型额度并操作桌面 App，本次未调用真实模型额度）。
- [x] 8.3 最终自查（不执行 git commit）：确认 `docs/how-to-build-a-dsh-plugin.md` 未改、`thirdparty/` 未改、无密钥混入、`tasks.md` 勾选状态与实际完成一致，整理本变更文件清单与测试/验证结果汇报给用户。验证：检查 `git status --short` 与 `git diff --stat`。

## Workflow follow-up

- 实施完成并经用户验收后，参考 `design.md` D11 与用户对早期小说未归档 change 的归档安排，由用户确认再执行 `openspec archive add-mycreator-script-templates` 并复核 `openspec/specs/` 合入结果。
