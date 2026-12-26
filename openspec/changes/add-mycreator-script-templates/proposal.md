# Proposal

## Why

MyCreatorPlugin 小说模式当前只有 20 个小说/叙事提纲模板，产物定位是「每章默认不少于 2000 字的 prose 小说正文」。用户需要在「小说 → 模板」中直接开写多种可拍、可演的剧本（短剧、长剧、电影、好莱坞剧本与儿童剧本），并指定了明确的时长与分集口径：

- 短剧：15–30 秒一集/篇；
- 长剧：5 分钟一集，分为多集；
- 电影：10 分钟左右一集，分为多集；
- 细分覆盖：儿童细分类型、好莱坞细分类型，以及典型风格。

代码核实表明，直接把剧本当小说模板加进去会失败：骨架把 `min_words_per_chapter` 写死为 `2000`，15–30 秒短剧（全文去空白字符常约 150–500 字）必触发 `length` error；`checkTruncation` 不认英文句点 `.` 与剧本结束行（`FADE OUT.` / `（本集完）`）；`checkRepetition` 会把重复场景头或儿童剧副歌唱段判为退化；`buildDraftPrompt` 还写死提示「默认 2000 字」。此外 `commit.ts` 在提交前会重跑确定性检查且 `checks.errors` 不可豁免。因此本变更在增加原创模板数据的同时，让模板元数据、作品初始化参数与确定性检查理解「剧本」体裁。

**用户确认记录（2026-12-25）**：用户已完成「先搜索、写 OpenSpec、再确认是否加入」的审阅，明确批准加入并选定**精简 12 个**方案（而非最初草拟的 24 个全集），同时确认：① 短剧每集 15–30 秒、默认规划 30 集季纲但每集自身完整独立；② 时长约束采用默认严格度（字数下限阻断、`duration` 估算偏离 warning 不阻断）；③ OpenSpec 更新并通过严格校验后直接实施（不执行 `git commit`）。

## What Changes

- **新增 12 个原创剧本模板**（与既有 20 个小说提纲模板并存，书架共 32 个；旧 20 个模板 ID、顺序、内容与版本 `1` 全部不变）：

| 书架筛选类（`shelfFilter`） | 数量 | 模板 ID / 名称 / 时长与默认分集 |
| --- | --- | --- |
| 基础体裁（`base`） | 3 | `script-short-drama` 短剧 · 15–30秒钩子（15–30 秒/集，默认 30 集季纲、单集独立完整）；`script-long-series` 长剧本 · 5分钟剧集（5 分钟/集，默认 12 集季弧多集）；`script-film-sequences` 电影 · 10分钟分集（约 10 分钟/集，默认 10 集≈100 分钟长片序列，多集） |
| 好莱坞（`hollywood`） | 5 | `script-hollywood-spec` 好莱坞 · 标准剧本（通用标杆）；4 个细分类型：`script-hw-action` 动作冒险、`script-hw-scifi` 科幻、`script-hw-thriller` 悬疑惊悚、`script-hw-romcom` 浪漫喜剧。好莱坞 5 个全部统一采用 `hollywood-spec` 格式契约与约 10 分钟/集、默认 10 集多集时长档 |
| 儿童（`kids`） | 4 | 5 分钟/集多集（默认 12 集）3 个：`script-kids-adventure` 动画冒险、`script-kids-science` 科普益智、`script-kids-musical` 音乐歌舞剧；15–30 秒/集多集（默认 30 集）1 个：`script-kids-toddler` 幼儿认知超短剧（1–4 岁单点认知、慢语速、零惊吓） |

  时长档汇总：`15-30s` 档 2 个、`5m` 档 4 个、`10m` 档 6 个（共 12 个）；格式汇总：`scene-beat` 7 个、`hollywood-spec` 5 个。

- **书架筛选与预览**：保留「模板」单一标题与单一卡片列表（不渲染分组小标题），在列表上方提供 5 个筛选标签：`全部(32)`、`小说提纲(20)`、`基础体裁(3)`、`好莱坞(5)`、`儿童(4)`，默认「全部」。对应客户端过滤 key：`'all' | 'outline' | 'base' | 'hollywood' | 'kids'`（其中剧本模板的 `shelfFilter` 取 `'base' | 'hollywood' | 'kids'`）。剧本模板卡的结构标签显示时长或类型信息（如「15–30秒/集 · 多集」「5分钟/集 · 多集」「10分钟/集 · 多集」「好莱坞 · 动作冒险」「儿童 · 科普」）。建书前只读预览总纲、版本锁定、同模板作品关联、「创建小说」弹窗只建空白作品的行为均沿用现状。
- **作品级剧本配置与脚手架**：剧本模板建书仍预填既有 5 个路径的规划文件（`大纲/总纲.md`、`大纲/细纲_第001章.md`、`设定/世界观.md`、`设定/人物卡.md`、`设定/文风基准.md`），并在 `追踪/state.json` 的 `book` 下写入可选 `script` 配置块（`format`、`durationTier`、`targetSeconds`、语速与动作拍时区间等）及对应档位的 `min_words_per_chapter`（普通短剧 120、幼儿认知 80、5m 档 1000、10m 档 2200）与 `context_budget_chars: 24000`。底层正文仍存 `正文/第NNN章.md`（内部 `chapter` 序号即「第 N 集」），UI 对剧本作品把章单位文案显示为「集」。
- **两套可解析的剧本正文格式契约**：
  - `scene-beat`（中文场号制扩展，7 个模板使用）：`# 第N集 标题`、`## 集-场 内/外 · 地点 · 时间` 场景头、`△` 动作拍行、`角色（提示）：台词` 或 `角色：台词`、`[VO]`/`[OS]`/`[SFX]`/`[画面文字]` 行首标记、`♪` 唱段行（供音乐剧使用）、句末标点或白名单结束行收束。
  - `hollywood-spec`（好莱坞 Spec Script 元素映射，5 个好莱坞模板使用）：`INT.`/`EXT.` 场景头、现在时主动语态可拍动作段、独立成行加粗人物 cue（`**角色名**`，可附 `(V.O.)`/`(O.S.)`）、短括注与连续对白块、`FADE IN:`/`FADE OUT.` 首尾与克制转场，不用 Markdown `>` 转场前缀，不堆砌镜头术语。
- **时长与确定性检查适配**：保留占位残留、括号引号闭合、防篡改与细纲/章号契约；`length` 使用作品配置的 `min_words_per_chapter`；`truncation` 对剧本接受英文句点 `.` 并允许末尾白名单结束行；`repetition` 统计前剔除场景头、标题、`人物：` 行、`♪` 唱段与制作标记行（证据映射回原文行号/偏移）；新增 `duration` 规则按时长参数本地估算成片秒数区间并写入 `stats.scriptDuration`，估算区间中点落在目标 `targetSeconds` 窗口外时给出 **warning** 而不阻断作者确认提交。无 `book.script` 的小说与空白作品全部检查行为保持不变。
- **提示词与细纲协同**：格式与时长预算写进 `文风基准.md`（核心内容位于前 2200 字内，防止 `context-pack` 的 2500 字上限截断）与 `instruction`（保持兼容现有测试正则），完整默认分集大纲放在 `大纲/总纲.md` 前 2400 字内（供自动补细纲读取前 3000 字时完整命中）；`service.ts` 起草提示对剧本作品改为显示真实字数下限与目标时长/格式契约（不再显示「默认 2000 字」）；补细纲 prompt 对剧本作品追加 `goal`（集序/位置/时长窗口）与 `events`（时间锚点单行序列）指引，仍输出 `goal/conflict/events/hook` 四字段 JSON，不改解析协议。
- **原创与许可边界**：所有模板示例人物、地名、道具、台词与剧情 100% 原创；只借鉴公开剧作方法、类型节拍名称与行业格式惯例，不收录或要求复现既有电影、剧集、绘本、教材课文的原文台词、特定角色、专有地名或标志性情节，不使用外部链接、图片语法或模板插值表达式；儿童内容适龄（无血腥恐怖、无恐吓羞辱教育、不展示可模仿危险动作全过程）。

**明确不做**（非目标）：
- 不新建独立「剧本模式」或改动「短剧」视频生成工作台；只在「小说」模式内增加剧本写作模板。
- 不改 DSH Bundle 形态（`dsh.bundle` / `cordis.patch.yml` 不变）、不新增外部 HTTP/LLM 服务客户端、不引入 Python/FFmpeg 或任何重型依赖、不新增 npm 依赖。
- 不在本变更中实现自动分镜、视频提示词生成、`.fdx`/PDF 导出器或自动批量连写多集（仍一次只生成一集/章、作者确认后提交）。
- 不加入本轮未选中的 12 个草拟模板（如逆袭/甜宠/悬疑短剧风格单卡、恐怖/犯罪黑色/喜剧片/奇幻/西部、童话寓言/情绪品格/课本剧/合家欢电影单卡）；若未来需要可另立 change 增补。
- 不改空白小说、既有 20 个小说模板与已创建旧作品的检查行为与文件内容。

## Capabilities

### New Capabilities
- `mycreator-novel-script-templates`: 小说模式下 12 个剧本模板目录与五标签书架筛选、剧本模板五类规划文件与时长/分集结构、作品级 `book.script` 初始化与版本锁定、两套剧本正文格式契约、剧本感知的确定性检查与时长估算、剧本续写提示与细纲协同、剧本作品「集」单位展示，以及与既有小说规则和旧作品的兼容边界。

### Modified Capabilities

无（本 change 仅提交 `## ADDED Requirements` 的新能力 delta，避免对尚未归档进 `openspec/specs/` 的旧 spec 做 `MODIFIED` 导致归档被拒。对既有未归档条款——`unify-mycreator-novel-templates-and-fix-ui-bugs` 的「恰好 20 个模板 / 单一模板清单 / 20 个模板场景」、`polish-mycreator-novel-templates-and-mode-order` 的「仅这些 ID」、`upgrade-mycreator-novel-pipeline` 的「确定性检查规则默认 2000 字与小说式结尾/重复口径」——本 delta 在对应 Requirement 中显式声明扩展与替代范围；归档顺序与合并注意事项见 `design.md` 与 `tasks.md`。）

## Impact

- **受影响插件**：仅 `MyCreatorPlugin`（包名 `dsh-mycreator-plugin`）；`Star500Plugin` 等其它插件不受影响、不 bump。
- **代码触点（用户已批准实施）**：
  - 共享与 Host 模板：`src/shared/novel-script.ts`（新增共享类型与 `ScriptBookProfile`）、`src/shared/novel-template.ts`、`src/host/novel/script-format.ts`（新增元素解析与时长估算纯函数）、`src/host/novel/templates.ts`、`src/host/novel/templates/script-common.ts`（共享格式/预算片段构造函数）及 12 个新模板数据文件。
  - 状态与检查：`src/host/novel/schema.ts`（`NovelBookConfig.script` 可选字段校验）、`src/host/novel/scaffold.ts`（初始化写入 `book.script` 与字数/预算参数）、`src/host/novel/checks.ts`（`duration` 规则与剧本格式适配）、`src/host/novel/service.ts`（剧本起草/审稿 prompt）、`src/host/novel/outline-preparation.ts`（剧本补细纲指引）。
  - 客户端：`src/client/i18n.ts`（中英文名称/简介/标签 + 筛选与「集」单位文案）、`src/client/features/narrative/NovelLibrary.tsx`（5 个筛选标签与作品卡单位）、`NovelWorkbench.tsx`、`NovelQuickGenerate.tsx`、`NovelLibraryReader.tsx`（剧本作品「集」文案），以及模板筛选样式（`novel-library.css` / `style.css`）和纯过滤函数（`novel-library-model.ts` 或独立纯模块）。
  - 测试与文档：`MyCreatorPlugin/test/` 新增 `novel-script-format.test.mjs`、`novel-script-templates.test.mjs`、`novel-script-checks.test.mjs` 并更新 `novel-templates.test.mjs` 等；`MyCreatorPlugin/skills/story/SKILL.md`、`MyCreatorPlugin/README.md` 同步说明。
- **版本与发布（按 AGENTS.md 4.1）**：属于用户可见新能力，升 MINOR（当前读取 `package.json` 为 `0.15.2`，实施 bump 前重新读取并按当时版本递增为 `X.(Y+1).0`）；同步 `package-lock.json` 顶层与 `packages[""].version`、核对 `docs/dsh-market-submission.md` 对应版本引用；运行 `npm run build` 更新 `lib/` 并执行 `npm run verify`。不执行 `git commit`。
- **已证实的 DSH / 仓库能力**：Host 工具 `mycreator_novel` 动作与参数不变；AI 阶段仍通过既有 DSH 会话派发（`sessionId` 同书会话校验、单阶段最长 30 分钟等待、可取消/恢复），不引入文档外 DSH API。作品统计与阅读器字数口径仍按 `正文/` 去空白字符数计算。
- **估算模型说明**：台词与唱段语速（中文普通 3.2–4.5 字/秒、幼儿慢读 2.5–3.2 字/秒、唱段 2.6–3.3 字/秒、英文按词数/秒）与动作拍时（1.5–4.0 秒/拍）来自行业参考区间，只是估算参数而非成片实测时长，故以 `duration` warning 与参数披露方式呈现，并支持作者修改作品 `state.json` 中的合法参数。
