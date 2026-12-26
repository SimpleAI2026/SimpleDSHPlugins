# Design

## Context

本变更在 `MyCreatorPlugin`（包名 `dsh-mycreator-plugin`）现有「小说」模式内扩展剧本模板。用户已完成提案审阅并明确批准实施，确认范围与参数如下：

1. **加入精简 12 个剧本模板**（不是早期草拟的 24 个）：基础体裁 3（短剧、长剧、电影）+ 好莱坞 5（标准剧本 + 动作冒险/科幻/悬疑惊悚/浪漫喜剧）+ 儿童 4（动画冒险/科普益智/音乐歌舞剧 5 分钟 + 幼儿认知超短剧 15–30 秒）；与现有 20 个小说提纲模板合计 **32 个**。
2. **书架筛选标签为 5 个**：`全部(32)`、`小说提纲(20)`、`基础体裁(3)`、`好莱坞(5)`、`儿童(4)`；剧本模板的 `shelfFilter` 取 `'base' | 'hollywood' | 'kids'`。
3. **短剧分集口径**：每集 15–30 秒，默认规划 30 集季纲，但每集自身完整独立（只生成第 1 集也是一条完整短剧）。
4. **时长严格度**：字数下限 `length` error 阻断提交；`duration` 估算偏离目标窗口只给 `warning`，不阻断作者确认提交。
5. **流程授权**：OpenSpec 更新并通过 `validate --strict` 后直接实施代码、测试、i18n、构建与验证；**不执行 `git commit` / `git push`**。当前 `package.json` 版本为 `0.15.2`（基线 61 个相关测试已通过，Node v25.8.0），工作树存在其它前序未提交改动，实施时先读当前文件做最小编辑。

从当前工作树源码直接核实的代码事实：

- **模板与预填契约**：
  - `src/shared/novel-template.ts` 的 `NOVEL_TEMPLATE_IDS` 共 20 项，`NOVEL_TEMPLATE_VERSION = 1`；`NovelTemplateOption` 为 `{ id, version, labelKey, descriptionKey, structureKey }`。
  - `src/host/novel/templates.ts` 用 `CONTENT: Record<NovelTemplateId, NovelTemplateContent>` 映射；`library.ts` 用 `isNovelTemplateId` 校验白名单并维护 `templateTargets`。
  - `templates/render.ts` 的 `NovelTemplateContent` 为纯数据 `{ outline, chapter: { name, goal, conflict, events, hook }, world, characters, style, instruction }`，固定渲染 5 个文件：`大纲/总纲.md`（`# ${title} 总纲` 开头）、`大纲/细纲_第001章.md`（`# 第1章 细纲 · ${name}` + 四个 `- 字段：值` 行）、`设定/世界观.md`、`设定/人物卡.md`、`设定/文风基准.md`。
- **流水线与上下文预算**：
  - `store.ts` `createInitialNovelState` 写入 `min_words_per_chapter: 2000`、`target_words_per_chapter: 3000`、`context_budget_chars: 12000`。`target_words_per_chapter` 除类型与初值外无消费者。
  - `schema.ts` `validateNovelState` 只检查 `book` 已知数值字段，需为 `book.script` 显式加结构校验；`NovelBookConfig` 有 `[key: string]: unknown` 索引签名，旧版插件读取带 `script` 的 `book` 不会报错。
  - `context-pack.ts` 上限：细纲 mandatory `cap 8000`；`文风基准.md` mandatory P2 `cap 2500`；`state` `cap 4500`；`世界观.md` / `人物卡.md` 非 mandatory 各 `cap 1500`；上一章正文结尾取末 `800` 字；`总纲.md` 为 P4 软上下文（仅剩余预算纳入）。
  - `outline-preparation.ts` `prepareOutlineContext` 只取总纲前 `slice(0, 3000)`（world 1800、characters 2000、style 900）与最近 4 集摘要等；模型返回 JSON `{ runId, chapter, goal, conflict, events, hook }`。`parsePreparedOutline` 要求每项字符串 ≤1200 字、去控制符并把空白归一成**单行**、非占位词、`outlineBodyChars >= 8`、四段合计 `>= 40`，输出固定四行 `- 本章目标/主要冲突/关键事件/结尾钩子：`。
  - 快捷生成无附加要求时 `service.ts` 将模板 `instruction` 放入 `run.instruction`；手动/非快捷运行若用户没填要求，`instruction` 不一定进入 `run.instruction`，但 `文风基准.md` 始终在 context-pack P2 mandatory 中（cap 2500）。
- **检查与提交事实**：
  - `checks.ts` `runDeterministicChecks` 用 `input.state`（缺省从 `rootDir` 读 `state.json`），`minWords` 取 `state.book.min_words_per_chapter`（默认 2000）。
  - `SENTENCE_END` 不含 `.`；`checkTruncation` 查中英文括号与 ASCII `"` 配对；`PLACEHOLDER_RE` 查 `TODO|TBD|待补充|在此撰写|...|第\s*[XxNn]\s*章|...`。
  - `checkRepetition` 对去空白长度 ≥20 的重复段落报错，12-gram 去空白重复率 >0.15 报错；`summarizeChecks` 按 `issue.rule` 动态聚合。
  - `commit.ts` 第 288 行与第 373 行重跑 `runDeterministicChecks({ rootDir, text, chapter, runId, state, target })`（传了同一个 `state`），第 381 行 `checks.errors.length > 0` 直接抛 `novel_commit_blocked`（不可豁免）；只有审稿 blocker 支持 waiver。
- **客户端与构建事实**：
  - `NovelLibrary.tsx` 模板区是一个 `<h2>{t('novelLibraryTemplate')}</h2>` + 单个 `.mc-novel-template-grid`，卡片展示 `labelKey`、`structureKey`、`descriptionKey` 与「使用模板/继续创作」；`templates.length === 0` 时整块返回 `null`。
  - `MarkdownReader.tsx` 每个非空行渲染一个 `<p>`；`> ` 变 blockquote、`数字. ` 变 `<ol><li>`。`NovelWorkbench` 已从 `novel_status` 拿到 `status?.templateId`，作品卡 `NovelWorkCard` 也有 `templateId`。
  - `scripts/build.mjs` 用 esbuild 打包 `lib/index.js` 与 `lib/client.js`（有 client purity 门禁：client 运行时不能 import Node/Host 代码，纯 `src/shared/` 模块可两端共享）。`npm run verify` = `typecheck && check:build && check:bundle && test`。

## Goals / Non-Goals

**Goals:**
- 以「12 份纯数据 `NovelTemplateContent` + 共享剧本元数据表」接入，不改 `NovelTemplateOption` DTO、不改细纲四字段 JSON 协议、不改 5 个预填路径、不改 `正文/第NNN章.md` 提交路径。
- 用持久化到 `state.book.script` 的参数统一驱动元素解析、`length`/`truncation`/`repetition` 适配与 `duration` 估算，保证 `stageChecks`、修订稿检查与 `commit.ts` 重跑结果一致。
- 保证上下文在真实截断上限下仍完整携带格式契约、时长预算、核心人物/世界规则与多集分集定位。
- 旧 20 个小说模板、空白小说与已存在作品行为零变化；12 个新模板之间类型蓝本清晰、非换皮。

**Non-Goals:**
- 不做本轮未选中的 12 个草拟模板，不预留空模板占位文件或空 ID。
- 不引入第三方 Fountain npm 依赖、Python 脚本或 FFmpeg；不做分镜表/视频提示词/.fdx/PDF 导出/批量连写。
- 不修改其它未归档 OpenSpec change 的文件，不做 `git commit`。

## Decisions

### D1. 调研结论（开源项目与剧本风格证据）

完整来源与许可分析沿用提案前调研（全部只读参考，模板文案原创重写）：

| 来源 | 许可 / 性质 | 关键结论与本方案吸收点 |
| --- | --- | --- |
| `thirdparty/screenwriting-skills`（[jtydhr88/screenwriting-skills](https://github.com/jtydhr88/screenwriting-skills)）的 `sw-format-adaptation`、`sw-genre-anatomy`、`sw-story-structure`、`sw-series-structure`、`sw-series-engine-bible`、`sw-sitcom-comedy`、`sw-american-case-studies` | MIT（47 本编剧书 + 23 卷剧本提炼） | ① Spec Script：主场景、现在时主动语态、只写可拍可听的（不写镜头术语与心理独白）、首次出场人物年龄与特征动作、短括注、`V.O./O.S.` 区分；西文 Courier 12「1 页≈1 分钟」不直接适用中文，中文按总字数/分钟（对白多 370–400、动作多 270–330）或纯台词语速另算；② 场号制 `集-场 时 内/外 地点`、`△` 动作、`人名（提示）：台词`；③ Truby 类型解剖：Action（物理目标/竞技场/动作升级/宿敌）、SF（支点科技与代价/系统对手/自由道德抉择）、Thriller/Detective（信息工具/线索两次出现/误导有日常解释）、Love 与 Screwball（奇巧相遇/价值对攻防/伪装与信息差）、Crime（道德代价）；④ 剧集引擎 = concept + conflict + theme + story pattern、冷开场/act-out、四幕功能链；⑤ 电影三幕与 15 节拍、序列段落结构 |
| `thirdparty/drama-skills` `short-drama-write`（MIT）与 `thirdparty/shuohao-skills` `novel-script`（Apache-2.0） | 本地只读留档 | 短剧标记（`[VO]`/`[OS]`/`[SFX]`/`[画面文字]`、`角色（提示）：台词`）、开场第一拍强钩子、对抗写清筹码与上风、靠物证动作而非心理独白转折、中文快语速约 4 字/秒与按动作段落估时；「剧本管戏不写镜号/提示词」、每场动作拍、钩子前 3 拍兑现 |
| `thirdparty/dramatron`（Apache-2.0/CC-BY） | 本地只读留档 | log line → 人物 → 情节点 → 场景 → 对白自顶向下分层；纯 AI 直写易公式化，故预填多集规划与类型规则供人机逐集共创 |
| `thirdparty/Toonflow-app` `scriptCraft.md`/`narrativeGenres.md` 与 `thirdparty/huobao-drama` `script_rewriter.md` | 本地只读留档 | 单集因果闭环、信息差表、三种全局反转（预期误导/人设重释/动机置换）禁幻觉造假与临时添事实、终集闭合、悬疑线索「自然出现+意义揭示」两次落点、甜宠动作推拉、喜剧三遍变奏与 setup-punchline-reaction、动作攻防代价可视化 |
| 网络开源与行业资料：[awesome-short-drama-skills](https://github.com/LiuHong6/awesome-short-drama-skills)、[ArcLoop 竖屏指南](https://arcloop.ai/handbook/zh-CN/vertical-micro-drama-guide)、[澎湃新闻短剧结构](https://www.thepaper.cn/newsDetail_forward_30719435)、[Fountain 语法](https://storyboon.com/guides/fountain-format)、皮克斯 Story Spine 公开叙事法、儿童戏剧公开类型（动画冒险/科普/音乐剧/幼儿认知启蒙） | 公开资料 | 短剧黄金 3 秒钩子、15 秒首次理解/反转、短句台词与动作穿插、集尾卡点；序列法（10 个 ~10 分钟序列组成 ~100 分钟长片）契合「电影 10 分钟一集分多集」；儿童按年龄段区分具象认知（1–4 岁慢速重复零惊吓）、小任务冒险（3–8 岁两次尝试协作解决）、实证科普（猜想—实验—验证—应用）与歌舞唱段（重复副歌是正常修辞） |

### D2. 共享元数据与 12 个模板蓝本

在 `src/shared/novel-script.ts` 定义纯类型与常量（不依赖 `NovelTemplateId`，避免循环引用），在 `src/shared/novel-template.ts` import 并 re-export 类型、定义 `SCRIPT_TEMPLATE_META` 与查表函数：

```ts
export type ScriptShelfFilter = 'base' | 'hollywood' | 'kids';
export type ScriptDurationTier = '15-30s' | '5m' | '10m';
export type ScriptFormatKind = 'scene-beat' | 'hollywood-spec';

export interface ScriptBookProfile {
  format: ScriptFormatKind;
  durationTier: ScriptDurationTier;
  targetSeconds: { min: number; max: number };
  speechCharsPerSecond: [number, number];
  speechEnWordsPerSecond?: [number, number];
  actionBeatSeconds: [number, number];
  songCharsPerSecond?: [number, number];
  onScreenCharsPerSecond?: [number, number];
}

export interface ScriptTemplateMeta {
  shelfFilter: ScriptShelfFilter;
  format: ScriptFormatKind;      // 与 bookProfile.format 一致
  durationTier: ScriptDurationTier; // 与 bookProfile.durationTier 一致
  defaultEpisodes: number;
  minWordsPerChapter: number;
  contextBudgetChars: number;    // 全部 24000
  bookProfile: ScriptBookProfile;
}
```

- `NOVEL_TEMPLATE_IDS`：前 20 项原顺序不动，后 12 项严格按下表 `id` 列顺序追加；`NOVEL_TEMPLATE_VERSION` 保持 `1`；`NovelTemplateOption` DTO 与 `isTemplateOption` 校验不改。`src/shared/novel-template.ts` 提供 `SCRIPT_TEMPLATE_META`、`isScriptNovelTemplate(id)`、`scriptTemplateMeta(id)`、`isScriptShelfFilter(v)`。
- 6 组共享参数（在 `src/shared/novel-script.ts` 导出常量或工厂，每个模板 `SCRIPT_TEMPLATE_META` 深拷贝/独立对象存入，避免不同模板共享可变引用）：

| 参数组 ID | 适用模板 | `format` / `durationTier` | `targetSeconds` | `minWordsPerChapter` | `speechCharsPerSecond` / `speechEnWordsPerSecond` | `actionBeatSeconds` | 额外与参考校准组合（中点须在窗口内） |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `shortStandard`（G1） | #1 `script-short-drama` | `scene-beat` / `15-30s` | `{min:15,max:30}` | 120 | `[3.8,4.5]` / `[2.4,3.0]` | `[1.5,2.8]` | 参考：净台词 60 汉字 + 5 拍 → est 20.8–29.8，中点 25.3 |
| `series5m`（G2） | #2 `script-long-series` | `scene-beat` / `5m` | `{min:240,max:360}` | 1000 | `[3.8,4.5]` / `[2.4,3.0]` | `[2.0,3.5]` | 参考：800 字 + 45 拍 → est 267.8–368.0，中点 317.9 |
| `film10m`（G3） | #3–#8（`script-film-sequences` 与全部 5 个好莱坞模板） | `10m` / 各自 format（#3 为 `scene-beat`，#4–#8 为 `hollywood-spec`） | `{min:510,max:690}` | 2200 | `[3.6,4.3]` / `[2.3,2.9]` | `[2.2,4.0]` | 参考：1400 字 + 75 拍 → est 490.6–688.9，中点 589.8 |
| `kids5m`（G4） | #9 `script-kids-adventure`、#10 `script-kids-science` | `scene-beat` / `5m` | `{min:240,max:360}` | 1000 | `[3.2,4.0]` / `[2.0,2.7]` | `[2.2,3.6]` | 参考：680 字 + 45 拍 → est 269.0–374.5，中点 321.8 |
| `kidsMusical5m`（G5） | #11 `script-kids-musical` | `scene-beat` / `5m` | `{min:240,max:360}` | 1000 | `[3.2,4.0]` / `[2.0,2.7]` | `[2.2,3.6]` | `songCharsPerSecond [2.6,3.3]`；参考：对白 360 字 + 唱段 280 字 + 42 拍 → est 267.2–371.4，中点 319.3 |
| `toddler15`（G6） | #12 `script-kids-toddler` | `scene-beat` / `15-30s` | `{min:15,max:30}` | 80 | `[2.5,3.2]` / `[1.8,2.4]` | `[2.0,3.5]` | 参考：净台词 36 字 + 4 拍 → 中点约 23.8–23.9（测试用公式重算并断言中点 ∈ [15,30]） |

  其余默认值：`songCharsPerSecond` 默认 `[2.6, 3.3]`，`onScreenCharsPerSecond` 默认 `[4.0, 5.0]`，`speechEnWordsPerSecond` 未写时默认 `[2.3, 3.0]`。表内参考值仅作预算说明，代码与测试按精确公式（先累加未取整秒数再 `round1`）计算。

**12 个模板精确注册顺序与蓝本**（文件均位于 `src/host/novel/templates/`）：

| # | 模板 ID（文件名 `<id>.ts`，导出 camelCase 常量） | stem（`NOVEL_TEMPLATE_KEY_STEMS`） | `shelfFilter` / `durationTier` / `defaultEpisodes` / 参数组 / format | 专属风格、结构、人物与原创示例蓝本（100% 原创，禁真实影视片名角色） |
| --- | --- | --- | --- | --- |
| 1 | `script-short-drama`（导出 `scriptShortDrama`） | `ShortDrama` | `base` / `15-30s` / 30 / G1 / `scene-beat` | 竖屏微短剧通用钩子引擎：单集 `0–3s` 反常画面/冲突动作钩 → `3–10s` 对手或规则施压亮筹码 → `10–22s` 底牌物证/信息差翻转 → `22–30s` 情绪定格尾钩（终集闭合）；1–2 场、核心角色 ≤3、净台词约 45–80 字 + 4–7 动作拍、单句尽量 ≤15 字。总纲列 30 集短季弧（1–5 集困境与初反击、6–15 集筹码升级、16–25 集中点真相与反转代价、26–30 集终局清算闭合）。原创示例：旧钟表修复铺女匠人**程知夏**在典当行被质疑修坏古董怀表，用表盖内侧原始刻痕与封存编号自证并揪出调包环节（人物与情节全新） |
| 2 | `script-long-series`（导出 `scriptLongSeries`） | `LongSeries` | `base` / `5m` / 12 / G2 / `scene-beat` | 剧集引擎（concept+conflict+theme+story pattern）+ 人物网 + 12 集季弧（1–2 集典型集契约、3–6 集单元冲突升级、7–8 集中点真相、9–10 集低谷重组、11–12 集高潮与闭合）。单集 5 分钟轴：`0:00–0:20` 冷开场 → `0:20–1:15` 承接与微使命 → `1:15–2:45` 对抗升级与信息权限变化 → `2:45–3:15` 中点转折 → `3:15–4:30` 高潮兑现 → `4:30–5:00` 余波与 act-out 卡点。3–5 场、主场景复用。原创示例：山区峡谷索道货运站因极端天气面临关停，新任女站长**许照**与货运代理及老检修工围绕一张存在争议的夜间通行令展开的 12 天博弈 |
| 3 | `script-film-sequences`（导出 `scriptFilmSequences`） | `FilmSequences` | `base` / `10m` / 10 / G3 / `scene-beat` | 电影序列法（10 序列 ≈100 分钟）映射三幕 15 节拍：第 1 集开场画面/铺垫/触发事件；第 2 集争论与进入第二幕；第 3–4 集副线与游戏时间、第 4 集中点假胜/假败；第 5–6 集后果扩散与反派逼近、盟友裂痕；第 7 集一无所有与灵魂黑夜；第 8 集顿悟与第三幕方案；第 9 集高潮上段与变招；第 10 集决胜与终场画面呼应闭合。单集轴：`0:00–1:00` 段落目标 → `1:00–3:00` 阻力触发 → `3:00–6:00` 升级 → `6:00–7:00` 段落转折 → `7:00–9:00` 段落小高潮 → `9:00–10:00` 余波引线。原创示例：高原峡谷索道观景站关闭季前，测绘员**闻远**与多年未见的女儿在 10 次测绘往返中校对一份关系两村水源的旧图纸（全新原创人物与设定） |
| 4 | `script-hollywood-spec`（导出 `scriptHollywoodSpec`） | `HollywoodSpec` | `hollywood` / `10m` / 10 / G3 / `hollywood-spec` | 通用好莱坞 Spec Script 标杆：完整格式契约（`INT./EXT.`、主场景、现在时动作、`**角色名**` cue、短括注、`(V.O.)/(O.S.)`、`FADE IN:`/`FADE OUT.`、西文 1 页≈1 分钟版面说明与中文估时链）+ 三幕/15 节拍映射 10 集（同 #3 幕点分布，以视觉动作与潜台词呈现，不用 `△`）。原创示例：海港修船厂质检员**陆沉舟**受托保管一枚船级社铅封钥匙，先后迎来自称失主的两名陌生访客，他必须靠细节判断谁在说谎 |
| 5 | `script-hw-action`（导出 `scriptHwAction`） | `HwAction` | `hollywood` / `10m` / 10 / G3 / `hollywood-spec` | 动作冒险：明确物理目标（夺取/护送/抵达的具体目标）与封闭竞技场限制 → 能力差距与准备 → 首轮交手失败付出代价 → 利用前文已出现环境物件变招 → 决战与代价呈现；动作段写清站位方向、攻防来回与结果改变处境，搭档/宿敌关系在并肩与分歧中推进。10 集序列按目标分解的 10 个连续关卡式段落（每段 10 分钟含一场完整核心攻防与段落转折）。原创示例：矿区索道应急队长**韩烈**与年轻机械师为在洪水封山前抢回被困作业面的一箱救命药品，穿越废弃栈桥与崩塌泵站（全原创，不借用任何动作片片名或角色） |
| 6 | `script-hw-scifi`（导出 `scriptHwScifi`） | `HwScifi` | `hollywood` / `10m` / 10 / G3 / `hollywood-spec` | 科幻：三层世界规则（科技物理规则及严重代价 → 社会制度 → 支点技术）→ 主角认知缺口 → 系统/体制级对手 → 规则试探与代价 → 世界观真相揭示 → 自由/存续道德抉择 → 新平衡。用故障现象、界面物理反馈、环境残物展示设定（单段解说 ≤2 句台词并配动作），主题写成一对可争辩命题。10 集序列按「规则建立 → 规则裂缝 → 潜入系统 → 真相翻转 → 抉择与新秩序」分布。原创示例：地下穹顶城的空气配给由一套按「信用积分」供氧的系统分配，滤芯技师**莫白**发现机房深处一直有一组被隐藏的手工供氧管 |
| 7 | `script-hw-thriller`（导出 `scriptHwThriller`） | `HwThriller` | `hollywood` / `10m` / 10 / G3 / `hollywood-spec` | 悬疑惊悚：日常裂缝 → 明示信息差（每场观众/主角/对手谁知道什么：观众先知危险制造焦虑，或共同追查解谜）→ 调查与表层解释 → 线索第二次出现并改变意义 → 蓄压揭示/对峙 → 余波与代价。误导线索须有日常解释；声音与负空间蓄压（骤停环境声、先闻声后见人），动作段保持视觉克制。10 集序列按「异常—误判—接近真相—中点伪解—线索反噬—真相重构—终局对峙」推进。原创示例：法庭同声传译员**温以宁**在一场闭门听证中听见耳机里多出一条只对译员开放的低语指令，而指令里出现了她自己的姓氏 |
| 8 | `script-hw-romcom`（导出 `scriptHwRomcom`） | `HwRomcom` | `hollywood` / `10m` / 10 / G3 / `hollywood-spec` | 浪漫喜剧：奇巧相遇 meet-cute（立场冲突初遇）→ 身份/生活方式价值对交锋 → 被迫合作共同任务 → 善意伪装与「2+2=4」信息差喜感 → 真心靠近时刻 → 谎言暴露冲突 → 放下自尊的具体行动与和解承诺。女主与男主都有主动目标、快速机锋对白藏潜台词。10 集序列按「初遇对立 → 被迫绑定 → 合作升温 → 假象甜蜜中点 → 伪装裂缝 → 真心显露 → 误会引爆 → 低谷各自面对 → 主动挽回 → 公开行动与吻/牵手收束」推进。原创示例：老城独立面包房主理人**唐梨**与连锁超市选址经理**周叙白**为同一条老街铺面续约竞争，却被社区要求共同筹备中秋长街宴 |
| 9 | `script-kids-adventure`（导出 `scriptKidsAdventure`） | `KidsAdventure` | `kids` / `5m` / 12 / G4 / `scene-beat` | 3–8 岁动画冒险单集：今日小愿望/小任务 → 第一次尝试小挫折 → 换办法再试差一点 → 伙伴各出一点长处协作 → 完成与庆祝/回家温暖收尾。时间轴 `0:00–0:25` 可爱行动与愿望 → `0:25–1:30` 计划出发 → `1:30–3:00` 两次小尝试与意外 → `3:00–4:10` 合作突破（孩子自己的力量）→ `4:10–5:00` 庆祝与一句温柔收束。场景 ≤3、角色 2–4，重复鼓励短句。12 集为森林四季小事（送信、搭桥、找种子等）。原创示例：苔原小溪边的松鼠邮差**栗栗**、河狸工匠**墩墩**与雨燕向导**飞飞**组成的森林帮帮小队 |
| 10 | `script-kids-science`（导出 `scriptKidsScience`） | `KidsScience` | `kids` / `5m` / 12 / G4 / `scene-beat` | 5–10 岁科普益智：生活疑问 → 两个不同猜想（不嘲笑错猜想）→ 材料具体且安全的小观察/小实验 → 第一次结果不符 → 检查遗漏变量 → 对照验证 → 一句话原理与生活应用。12 集覆盖浮力、影子长短、磁铁、蒸发、摩擦、重心、声音振动等生活科学主题；安全步骤自然写进 `△` 动作。原创示例：社区儿童科学角里爱提问的女孩**苗青禾**、爱动手却常弄错步骤的男孩**小满**与修理铺老匠人**苏伯**每周破解一个生活为什么 |
| 11 | `script-kids-musical`（导出 `scriptKidsMusical`） | `KidsMusical` | `kids` / `5m` / 12 / G5 / `scene-beat` | 3–8 岁音乐歌舞剧：剧情推进 → 主歌唱段叙事 → 舞蹈律动动作 → 对白小转折 → 副歌重复升级（第二/三遍加入新伙伴或新动作）→ 合唱收尾。`style` 明确 `♪ 角色名：歌词` 语法、歌词每句 ≤10 字押韵、重复副歌豁免说明与演唱语速估时说明。12 集每集围绕一种节奏/乐器/自然声音（雨点节拍、小手鼓、风声合唱等）。原创示例：月光溪谷的小乐队成员（爱打小手鼓的河马**咚咚**、吹草叶笛的小鹿**呦呦**）帮害羞的小田鼠**米粒**找到属于自己的声音 |
| 12 | `script-kids-toddler`（导出 `scriptKidsToddler`） | `KidsToddler` | `kids` / `15-30s` / 30 / G6 / `scene-beat` | 1–4 岁单点认知超短剧：每集只教一个具象点（颜色、形状、1–3 数量、动物叫声、「你好/谢谢/再见」礼貌词等），30 集分集表按认知主题清晰排布。零对抗零惊吓：`0–3s` 角色与物件可爱动作/声音 → `3–18s` 用两种不同物件重复示范两遍并邀请屏幕前孩子一起说 → `18–30s` 找到答案的惊喜表情、鼓掌与重复关键词收尾。固定 1 个明亮小屋场景、角色固定 2 个；单句 ≤6–8 字、拟声词与停顿多、参考净台词 30–45 字 + 4–5 拍。原创示例：圆滚滚的小熊布偶**团团**和小鸟玩偶**啾啾**在洒满阳光的软垫小屋里认知世界 |

### D3. 持久化 `state.book.script` 与状态校验

- `schema.ts`：从 `../../shared/novel-script.ts`（按实际相对路径 `../../shared/novel-script.ts`）import 类型与枚举常量（把 `SCRIPT_FORMAT_KINDS`、`SCRIPT_DURATION_TIERS` 等运行时数组定义在 `src/shared/novel-script.ts` 导出，`type X = typeof X[number]` 派生，供 `schema.ts` 与客户端筛选共用，避免手抄字符串不一致）。`NovelBookConfig` 增加 `script?: ScriptBookProfile`；`validateNovelState` 校验：
  - `script` 为普通对象（非数组非 null）；
  - `format` ∈ `SCRIPT_FORMAT_KINDS`（`scene-beat`、`hollywood-spec`）、`durationTier` ∈ `SCRIPT_DURATION_TIERS`（`15-30s`、`5m`、`10m`）；
  - `targetSeconds` 为对象且 `min`、`max` 有限正数且 `min <= max`；
  - `speechCharsPerSecond`、`actionBeatSeconds` 为长度 2 元组且 `0 < a[0] <= a[1]`；可选 `speechEnWordsPerSecond`、`songCharsPerSecond`、`onScreenCharsPerSecond` 若存在同规则；
  - 不强制 `targetSeconds` 等于档位默认值（允许作者后续合法微调，满足「重启后保留修改配置」Scenario）。
- `scaffold.ts` `initialNovelSkeleton`：在 `const state = createInitialNovelState(title)` 后、`buildProjectionFiles(null, state, createdAt)` 前，若 `templateId !== undefined` 且 `scriptTemplateMeta(templateId)` 存在（函数签名当前参数为 `NovelTemplateMetadata`，内含 `templateId`），深拷贝写入 `state.book.script = structuredClone(meta.bookProfile)`（Node 25 支持 `structuredClone`，或用对象展开深拷避免依赖），设 `state.book.min_words_per_chapter = meta.minWordsPerChapter`、`state.book.context_budget_chars = meta.contextBudgetChars`（24000），`state.book.target_words_per_chapter` 设为档位参考正整数（短剧 380、幼儿 220、5m 1700、10m 3400）。非剧本模板完全不进入，旧 `book` 逐字节不变。
- 检查 `context-pack.ts` `renderStateFacts`：若它遍历 `state.book` 键值，跳过 `script` 键以免把配置对象 JSON 塞进上下文噪音；实施时先读该函数确认。

### D4. 五类预填文件布局与防截断预算

全部通过现有 `render.ts` 渲染，不改 `render.ts` 与文件路径：

| 文件（字段） | 结构与顺序 | 硬约束 |
| --- | --- | --- |
| `大纲/总纲.md`（`outline`） | `## 时长与多集契约`（时长档、单集目标秒窗口、默认总集数、格式契约名、作者可改集数但时长档不变）→ `## 分集大纲（默认 N 集）`（按顺序写全 N 条，每条格式固定 `- 第k集：本集核心目标与冲突；关键转折或尾钩`；终集写明「终集，闭合收束」）→ `## 结构方法与跨集弧线`（类型节拍/序列映射、主题命题、人物弧与意象母题）→ `## 示例填写（示例，请替换）`（原创示例的 logline、人物网冲突、关键序列展开） | ①+② 合计 **≤ 2400 字**；测试断言 `- 第1集：` 至 `- 第N集：`（或对应补零格式——统一不补零 `- 第1集：` … `- 第30集：`，测试按同一规则）均在 `master.slice(0, 2800)` 内；总长度建议 ≤6500 字。 |
| `大纲/细纲_第001章.md`（`chapter`） | `render.ts` 输出 `# 第1章 细纲 · ${name}` 与四行：`- 本章目标：` 含「默认 N 集的第 1 集、所处幕/序列位置、目标成片时长窗口 X–Y 秒、本集戏剧目标」；`- 主要冲突：` 双方欲望/阻碍/筹码（幼儿剧为探索小难点）；`- 关键事件：` 单行 `0–3秒：…；3–10秒：…`（短剧）或 `0:00–0:20：…；0:20–1:15：…`（5m/10m，时间区间覆盖到档位窗口内）用 `；` 分隔；`- 结尾钩子：` 具体可见卡点（非终集）或明确收束动作。 | 每行值含 ≥30 个 `\p{L}` 字母/汉字、四字段各恰好 1 行、值内不得再含字段名加冒号、整份细纲 `outlineBodyChars >= 40`。 |
| `设定/世界观.md`（`world`） | 剧本向一级标题 → 核心世界规则与代价 → 主场景清单（3–6 个复用场景及光线/道具特征）→ 连戏道具/服装/光线规则 → 题材禁忌。 | 全文 **≤ 1450 字**（测试断言 `countReadableChars(world) <= 1450` 或直接字符串长度 ≤1500，确保在 context-pack `cap 1500` 前完整保留）。为稳妥：测试断言去空白字符数 `<= 1400`，字符串总长度 `<= 1480`。 |
| `设定/人物卡.md`（`characters`） | `# 人物设定 · 人物网与关系张力` → 3–5 个角色：姓名年龄/身份、外在欲望、内在弱点、能力/资源边界与代价、说话方式、信息差位置与关系张力、视觉记忆点。 | 同 world：去空白字符数 ≤1400、总长度 ≤1480（远低于 1500 cap）。 |
| `设定/文风基准.md`（`style`） | 一级标题 → ① 格式契约速查 + 8–14 行最小完整剧本范例 → ② 目标时长窗口与字数/动作拍预算（含 `minWords` 去空白总字符下限、净台词建议字数、动作拍建议数、语速参数说明与 `duration` 告警说明）→ ③ 类型专属写作规则与禁用项（5–8 条）。 | ①②③ 全部位于**前 2200 字内**（总 `style` 长度 ≤2400 字，小于 cap 2500，从根上杜绝截断！测试断言 `style.length <= 2400` 并直接断言关键标记存在）。 |
| `instruction` | 共享构造函数按 `format` + `durationTier` + 模板专属一句风格重点生成，包含固定子串 `已保存的本章细纲`、`已提交正文`、`只写本章`（例如「按作者已保存的本章细纲、总纲与设定推进，承接已提交正文（上一集已确认剧本）确立的事实，只写本章（本集剧本），不越过细纲提前揭晓后集反转……」）+ 目标时长窗口、格式契约名、终集收束规则。 | ≤500 字；不含 `${`、URL、`![`、`金庸`、`古龙` 与黑名单词。 |

### D5. 两套正文格式契约与元素解析器（`src/host/novel/script-format.ts`）

导出纯函数 `analyzeScriptText(text: string, format: ScriptFormatKind): ScriptAnalysis` 与 `estimateScriptDuration(analysis: ScriptAnalysis, profile: ScriptBookProfile): ScriptDurationEstimate`。

**通用规则**：先 `text.replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, ' '))`（去 HTML 注释但保留换行与偏移对齐）；逐行记录 `{ text, lineNumber, startOffset }`。
辅助函数：
- `stripInlineParens(s)`：去掉 `（[^（）]*）` 与 `\([^()]*\)`。
- `zhUnits(s)`：统计 `\p{Script=Han}` 汉字与 `\p{Number}` 数字字符数（中文朗读按音节字计，如「3」计 1）。
- `enWords(s)`：匹配 `[A-Za-z]+(?:'[A-Za-z]+)?` 的个数。
- 白名单结束行 `END_MARKER_RE`：`/^(?:[（(](?:本集完|本集结束|本集完待续)[)）]|（剧终）|\(剧终\)|（全剧终）|\(全剧终\)|END OF EPISODE\.?|FADE OUT\.?|THE END|淡出[。.]?|> 剧终 <)$/i`。

`ScriptAnalysis` 数据结构（同时给解析诊断与检查复用）：
```ts
export interface ScriptAnalysis {
  format: ScriptFormatKind;
  sceneCount: number;
  actionBeats: number;
  speechZhUnits: number;
  speechEnWords: number;
  songZhUnits: number;
  songEnWords: number;
  screenChars: number;
  sfxCount: number;
  hasEndMarker: boolean;
  /** 参与重复退化检查的行：保留原文偏移/行号映射 */
  repetitionLines: Array<{ lineNumber: number; startOffset: number; text: string }>;
}
```
其中 `repetitionLines` 收集非空且不属于「标题行、场景头、`人物：` 行、`♪` 唱段行、`[SFX]`/`[音效]`/`[连续性]`/`[转场]` 行、结束标记行」的原始行（含对白行、动作行、普通说明行、`[画面文字]` 行）。重复检查直接用这个数组（不做拼接后 offset 重算，段落 offset 直接取该行 `startOffset`，12-gram 用「拼接文本 + 每个拼接字符对应原偏移数组」映射回原文 offset——既准又简单！）。

**A. `scene-beat` 行分类优先级**：
1. 空行 → 跳过。
2. Markdown 标题：以 `## ` 开头 → 场景头（`sceneCount++`，不进重复）；以 `# ` 或 `###+ ` 开头 → 标题（不进重复、不计场景）。
3. 兜底场景头（非 `#` 开头但以 `INT.`/`EXT.`/`内景 ·`/`外景 ·` 开头）→ 场景头。
4. 方括号标记 `/^\[([^\]\n]{1,8})\]\s*(.*)$/u`：标签大写 ∈ `{VO, OS}` → 余部若匹配对白冒号则取冒号后文本（去内联括号）计入 `speechZhUnits`/`speechEnWords`，否则整段余部（去内联括号）计入；标签为 `SFX` 或 `音效` → `sfxCount++`，不进重复；标签为 `画面文字` 或 `字幕` → 余部去空白与标点后的长度计入 `screenChars`（字数用于阅读速度折算），该行保留进 `repetitionLines`；其它标签（`连续性`/`转场` 等）→ 不进重复不计时。
5. 唱段 `/^♪\s*(.*)$/` → 余部若为 `角色：歌词` 取冒号后，否则取整段；去内联括号后累计 `songZhUnits`/`songEnWords`；不进重复。
6. 动作行 `/^△\s*(.*)$/` → 该行汉字/字母长度折算拍数 `beats = max(1, Math.ceil(zhCount / 60))`（正常短动作行即 1 拍，超 60 字长行按 60 字/拍防塞段）累加 `actionBeats`；该行进 `repetitionLines`（若模型忘了 `△` 重复也不会逃过重复检查）。
7. 信息/人物列表 `/^(?:人物|目标时长|预计时长|本集时长|类型|题材|画幅|剧情梗概|本集梗概|场景)\s*[：:]/` → 不进重复不计时。
8. 舞台说明行：整行被 `（...）` 或 `(...)` 包裹且匹配 `END_MARKER_RE` 为 false → `actionBeats += 1`；进 `repetitionLines`（防整段舞台说明反复复制）。
9. 对白行 `/^([^\s#△♪（）()：:\[\]【】]{1,16})(?:[（(][^（）()\n]*[)）])?\s*[：:]\s*(.+)$/u` → 取最后捕获的台词 `body`（去内联括号）累计 `speechZhUnits`/`speechEnWords`；进 `repetitionLines`。
10. 结束行 `END_MARKER_RE` → `hasEndMarker = true`；不计时不进重复。
11. 其它普通非空行 → 按动作说明兜底计拍（同第 6 条 `max(1, ceil(zhCount/60))`）并计入 `repetitionLines`。

**B. `hollywood-spec` 状态机**（维护 `inCharacter: boolean` 与动作段缓冲行数组 `actionBuf`）：
- `flushAction()`：若 `actionBuf` 非空，拼接文本统计 `zh` 数，拍数 `max(1, Math.ceil(zh / 45))` 加入 `actionBeats`（整段行保留进 `repetitionLines`——在读取动作行加入缓冲的同时就把行放进 `repetitionLines` 即可，flush 只管拍数计算），清空 `actionBuf`。
- 空行：若 `inCharacter` 则 `inCharacter = false`；`flushAction()`；跳过。
- 非空行处理顺序（遇到场景头/转场/结束/cue 时先 `inCharacter = false; flushAction()`）：
  1. 场景头 `/^(?:INT\.|EXT\.|INT\.\/EXT\.|I\/E)\s+.*$/i` 或 `/^(?:内景|外景)\s*[·｜]/` → `sceneCount++`，不进重复。
  2. Markdown `# ` 标题或转场行（`FADE IN:`、`淡入：`、`CUT TO:`、全大写英文 `/^[A-Z ]+TO:$/`、`切至：`）→ 不计时不进重复。
  3. 结束行 `END_MARKER_RE` → `hasEndMarker = true`，不计时不进重复。
  4. 人物 cue `/^\*\*([^*\n]{1,40})\*\*\s*(\^)?$/` → 置 `inCharacter = true`；人物名不进台词也不进重复（避免多句短对白因角色名行紧邻产生巧合重复）。
  5. 若 `inCharacter === true`：若该行整行是括号包裹的短括注（`/^(?:\([^()\n]*\)|（[^（）\n]*）)$/` 且长度 ≤40）→ 跳过（不进台词也不进重复）；否则视为对白行 → 去内联括号后累计 `speechZhUnits`/`speechEnWords`，该行原样进 `repetitionLines`。
  6. 否则（`inCharacter === false`）：普通动作段行，推入 `actionBuf`，行原样进 `repetitionLines`。
- 文本结束后调用 `flushAction()` 收尾最后一个动作段。

### D6. 时长估算公式与 `checks.ts` 改造

`estimateScriptDuration(analysis, profile)`：
- `cps = profile.speechCharsPerSecond`，`wps = profile.speechEnWordsPerSecond ?? [2.3, 3.0]`，`songCps = profile.songCharsPerSecond ?? [2.6, 3.3]`，`screenCps = profile.onScreenCharsPerSecond ?? [4.0, 5.0]`，`beat = profile.actionBeatSeconds`。
- 未取整求和：
  - `rawMin = analysis.speechZhUnits / cps[1] + analysis.speechEnWords / wps[1] + analysis.songZhUnits / songCps[1] + analysis.songEnWords / wps[1] + analysis.actionBeats * beat[0] + analysis.screenChars / screenCps[1]`
  - `rawMax = analysis.speechZhUnits / cps[0] + analysis.speechEnWords / wps[0] + analysis.songZhUnits / songCps[0] + analysis.songEnWords / wps[0] + analysis.actionBeats * beat[1] + analysis.screenChars / screenCps[0]`
- `estMinSeconds = Math.round(rawMin * 10) / 10`；`estMaxSeconds = Math.round(rawMax * 10) / 10`；`midpointSeconds = Math.round(((estMinSeconds + estMaxSeconds) / 2) * 10) / 10`。
- 自检无舍入精确例：40 中文朗读字（`cps=[4,5]`）+ 4 拍（`beat=[2,3]`）→ `rawMin = 8+8 = 16`、`rawMax = 10+12 = 22`、`mid = 19`，精确无误差；把字数改为 80（`80/5=16`、`80/4=20`，加拍时 `8–12` → est `24–32`，mid `28` 在 [15,30] 内！spec 里写的「同参数把字数改为 80 则中点超出 30」数字不对！改为**120 字**：`120/5=24`、`120/4=30`，加拍时 `8–12` → est `32–42`、mid `37 > 30` 产生 warning！我们稍后在 spec 里把 80 修正为 120，保证 spec 算例 100% 精确！）
  - 重新核对：40 字（语速 4–5）→ 朗读 8–10s；4 拍（拍时 2–3）→ 8–12s；总 est 16–22s，mid 19 ✔。字数改为 120 → 朗读 24–30s + 8–12s = est 32–42s，mid 37s > 30 ✔。好，立即修正 spec 那一处 80 → 120。
- `checks.ts` 集成：
  - `CheckRule` 加 `'duration'`；`CheckStats` 加可选 `scriptDuration?: { estMinSeconds; estMaxSeconds; midpointSeconds; targetMinSeconds; targetMaxSeconds; speechZhUnits; speechEnWords; songZhUnits; songEnWords; actionBeats; screenChars; sceneCount }`（所有数值字段 number）。
  - `runDeterministicChecks` 中 `const scriptProfile = state?.book?.script`：
    - `minWords`：若 `state.book.min_words_per_chapter` 合法正数用之；若剧本作品用户删了该字段，按 `durationTier` 兜底（`15-30s` → 80、`5m` → 1000、`10m` → 2200）；非剧本兜底 2000。
    - 有 `scriptProfile` 时：先对全文跑原有括号配对检查（复用现有 `checkTruncation` 的配对逻辑或抽 helper `checkBracketPairs(normalized, path)` 共用，不重复代码）：将 `checkTruncation` 拆成 `checkBracketPairs` + 末尾检查，或让 `checkScriptTruncation` 调用配对小函数，保证小说 `checkTruncation` 对外行为不变。剧本末尾检查：剥尾部空白行与最多 2 行 `END_MARKER_RE`，对剩余文本先剥尾部空白与成对尾部 `**`，检查末字符 `/[。！？!?…」』”’.]/u`；空文本或非句末标点报 `truncation` error。
    - `repetition`：剧本分支用 `analysis.repetitionLines`：
      - 段落重复：对 `repetitionLines` 每项 `compact = item.text.replace(/\s+/g,'')`，`compact.length >= 20` 时统计出现次数，第 2 次起报 `repetition` error，`evidence` 用 `{ path, line: item.lineNumber, offset: item.startOffset, excerpt: item.text.trim().slice(0,60) }`。
      - 12-gram：把 `repetitionLines` 的 `text` 去空白拼接（沿用与小说相同的 `source = filteredText.replace(/\s+/g,'')` 算法），构建「拼接后每个字符 → 原文 offset」索引数组；若 12-gram 重复率 >0.15，用 `firstOffset` 在索引数组中找到原文 offset，`lineAt(normalized, originalOffset)` 算行号、原文切片 60 字作 `excerpt`。阈值与小说一致 0.15。
    - `duration`：`estimateScriptDuration(analysis, scriptProfile)` 结果写入 `stats.scriptDuration`；当 `midpointSeconds < targetSeconds.min || midpointSeconds > targetSeconds.max` 时 push 到 `warnings`（`rule: 'duration'`），message 含估算区间、中点、目标窗口与「估算基于语速与动作拍模型，非实测成片时长」声明，`evidence` 放 `{ path, line: 1, offset: 0, excerpt: ... }`。
    - 无 `scriptProfile`：完全走原代码路径（`minWords`、`checkTruncation`、`checkRepetition` 原函数原参数），小说行为 100% 不变。
    - `checkPlaceholders`、brief/tamper/state_drift 保持照旧执行。`summarizeChecks` 不动（按 `issue.rule` 动态聚合自动包含 `duration`）。

### D7. 流水线提示与缺细纲协同

- `service.ts`：
  - `buildDraftPrompt` 增加 `state`（从调用处传入 `state`，若 `stageDraft` 处没现成 `state` 变量则 `readNovelState(root)`——检查 `stageDraft` 当前是否已读 state，尽量复用现有读取避免重复 IO）。当 `state.book.script` 存在时：硬约束字数行替换为真实 `minWords`（取与 `checks.ts` 相同的有效下限，直接抽导出 helper `resolveMinWords(state)` 在 `checks.ts` 或共用模块给 `service.ts` 与 `checks.ts` 一起用，避免两处计算不一致！好设计：导出 `resolveChapterMinWords(state: NovelState | null | undefined): number`，`checks.ts` 和 `service.ts` 都用它）与 `targetSeconds.min`–`targetSeconds.max` 秒窗口，并追加一条剧本格式要求（`scene-beat` 或 `hollywood-spec` 关键行格式 + 不写小说心理旁白段落/分镜表/视频提示词）。无 `script` 时返回字符串数组与原来**逐字相同**。
  - `buildReviewPrompt` 同样在调用点传 `state`（或 `scriptProfile`），有 `script` 时在硬约束前追加 3 条剧本审稿要点（结合 `checks.json` `stats.scriptDuration` 判断偏短/偏长并给可执行压稿或补动作拍建议；格式契约与可演动作检查；儿童模板适龄与无恐吓检查）。无 `script` 时完全不变。
- `outline-preparation.ts`：`outlinePreparationPrompt(runId, context, script?: ScriptBookProfile)` 增加可选第三参；有 `script` 时在末尾追加：本作品为剧本单集（`chapter` 即集号），要求 `goal` 写明「本集在总纲默认总集数中的位置（如第 X / 共 N 集）+ 所处结构段落 + 目标成片时长窗口（A–B 秒）+ 本集具体目标」，`events` 用中文分号 `；` 分隔单行时间锚点节拍序列（短剧用 `0–3秒：…；3–10秒：…` 且末拍落在目标窗口内，5m/10m 用 `0:00–…` 覆盖至约 300/600 秒区间），`hook` 非终集写可见卡点、总纲标终集时写闭合收束余韵，四字段仍为字符串不加新 JSON 键。`parsePreparedOutline` 完全不改。`service.ts` 中所有 `outlinePreparationPrompt(...)` 调用点（grep 确认数量）均传入 `state.book.script`（对应处已有 `state`/`now` 变量，用对应最新 state）。

### D8. 客户端筛选、「集」单位文案与样式

- 纯过滤函数放 `src/client/features/narrative/novel-library-model.ts`（该文件已是纯模型模块，现有测试直接 import）：
  - `export type NovelTemplateShelfTab = 'all' | 'outline' | ScriptShelfFilter;`
  - `export const NOVEL_TEMPLATE_TABS: readonly NovelTemplateShelfTab[] = ['all', 'outline', 'base', 'hollywood', 'kids'];`
  - `filterNovelTemplatesByTab(templates, tab)`：`'all'` 原样返回；`'outline'` 过滤 `!isScriptNovelTemplate(t.id)`；其余按 `scriptTemplateMeta(t.id)?.shelfFilter === tab`。
  - 该文件若已 import 其它 client 类型须确认纯 TS 无 React/CSS 运行时 import（测试已在 Node 中 import `novel-library-model.ts`——`novel-library-client.test.mjs` 存在且通过，实施时先看它 import 什么，若 `novel-library-model.ts` 有重依赖则新建纯文件 `novel-template-filter.ts` 更稳）。直接新建 `src/client/features/narrative/novel-template-filter.ts`（纯模块，仅 import `shared/novel-template` 类型与函数）零风险。
- `NovelLibrary.tsx` 模板区（读取当前工作树版本再改）：
  - 加 `const [templateTab, setTemplateTab] = useState<NovelTemplateShelfTab>('all')`（放模板区所在组件内，每次进入书架默认 `'all'`）。
  - 唯一 `<h2>` 保留；在 `catalog.state === 'ready'` 分支内、`.mc-novel-template-grid` 之前渲染 `<div className="mc-novel-template-tabs" role="group" aria-label={t('novelTemplateFilterGroup')}>`，内放 5 个 `<button type="button" key={tab} aria-pressed={templateTab === tab} className={...} onClick={() => setTemplateTab(tab)}>`，按钮文字 `t(filterLabelKey(tab))`（`novelTemplateFilterAll` / `Novel` / `Base` / `Hollywood` / `Kids`）+ 可选数量 `<span className="mc-novel-template-tab-count">{count}</span>`（数量由各 tab 对 `catalog.templates` 过滤后 length 实时算，默认即 `32/20/3/5/4`）。
  - `.mc-novel-template-grid` 只渲染一个，内部 `filterNovelTemplatesByTab(catalog.templates, templateTab).map(...)`；卡片原有 `structureKey` 标签、预览跳转、`used` 状态不变。
  - 保留 `catalog.templates.length === 0` 时返回 null 的现有逻辑（Host 永远返回 32 项，不会触发）；筛选结果恒非空（5 个类都非空）。
- 样式：在 `novel-library.css`（或 `style.css`，按 `.mc-novel-template-grid` 当前所在文件决定）加 `.mc-novel-template-tabs`（flex、`gap: 8px`、`flex-wrap: wrap`、`margin-bottom`）与按钮激活态样式（用现有 CSS 变量如 `--mc-*` / `var(...)`，先看文件里已有变量名再写，不硬编码颜色）。
- 「集」单位文案：
  - 书架作品卡：找 `NovelLibrary.tsx` 中作品卡显示章数的位置（用 `work.templateId` 与 `isScriptNovelTemplate(work.templateId)` 切换「章/集」单位文案 key）。
  - `NovelWorkbench.tsx`：已有 `status?.templateId`，计算 `const isScript = isScriptNovelTemplate(status?.templateId)`，把作品进度/章号选择/显示「第 N 章」「N 章」的可见文案中单位用「集」；传 `scriptMode={isScript}`（或 `unitLabel`）给 `NovelQuickGenerate`。
  - `NovelQuickGenerate.tsx`：接收可选 `scriptMode?: boolean`（默认 false），生成首章/下一章按钮 label 及描述在 `scriptMode` 时用「生成首集 / 生成下一集」（i18n 新增 key，ZH/EN 都有；同时保留具体集号提示如「第 N 集」若原文案带 `{n}`/`{chapter}` 占位——先看现有 key 结构再精准加 key）。
  - `NovelLibraryReader.tsx`：从已有作品信息/props 取 `templateId`（若无则从父组件传入的 `work.templateId` 读取），把阅读器章节列表/分页文案中的「章」单位按条件换为「集」；不改正文渲染（正文 `# 第N集` 已是 h1）。
  - 所有内部字段（`chapter`、`lastChapter`、`chapterCount`）、RPC 参数、文件名保持原样。

### D9. i18n、文档、版本与发版核对

- `i18n.ts`：ZH 与 EN 同步新增 12 个 stem × 3（label/Description/Structure）= 36 个 stem key × 2 语言 = 72 条；外加筛选标签 5 个 key + 筛选组 aria label + 「集」单位及按钮/进度相关 key。`Structure` 标签建议（ZH / EN）：
  - `ShortDramaStructure`: `15–30秒/集 · 多集` / `15–30s/ep · Multi-ep`
  - `LongSeriesStructure`: `5分钟/集 · 12集季弧` / `5 min/ep · 12-ep arc`
  - `FilmSequencesStructure`: `10分钟/集 · 10集电影` / `10 min/ep · 10-part film`
  - `HollywoodSpecStructure`: `好莱坞 · 10分钟/集` / `Hollywood · 10 min/ep`
  - 4 个好莱坞细分 `Structure`：如 `动作冒险 · 10分钟/集`、`科幻 · 10分钟/集`、`悬疑惊悚 · 10分钟/集`、`浪漫喜剧 · 10分钟/集`（EN 对应 `Action · 10 min/ep` 等，全部两两不同或至少 label 两两不同——label 本来就不同）。
  - 儿童 4 个 `Structure`：`儿童动画 · 5分钟/集`、`儿童科普 · 5分钟/集`、`儿童歌舞 · 5分钟/集`、`幼儿认知 · 15–30秒/集`。
  - 12 个中文 label 两两不同、12 个英文 label 两两不同，并与现有 20 个 label 不重复。
- `skills/story/SKILL.md`：保留 oh-story MIT 头与路由正文，仅把「MyCreator 小说流水线约定」段里「共 20 个，不分组」改为「共 32 个内置模板（20 个小说提纲模板 + 12 个剧本模板），可用「全部 / 小说提纲 / 基础体裁 / 好莱坞 / 儿童」筛选标签浏览（不分组小标题）；剧本模板按每集目标时长（短剧 15–30 秒、长剧 5 分钟、电影与好莱坞约 10 分钟等）与对应格式契约逐集创作，界面单位显示为「集」」。
- `README.md`：最小段落更新小说模板说明。
- 版本 bump：升 MINOR（读取 bump 时 `package.json` 实际版本 `X.Y.Z` → `X.(Y+1).0`，当前为 `0.15.2` 则改为 `0.16.0`），同步 `package-lock.json` 顶层与 `packages[""].version`，核对 `docs/dsh-market-submission.md` 中 MyCreator 版本引用；`npm run build` 更新 `lib/`，`npm run verify` 全绿。`Star500Plugin` 不改不 bump。

### D10. Bundle、工具面、边界、长任务与配置项核对（仓库规则点名项）

- **Bundle 形态**：`cordis.patch.yml`、`dsh.bundle.patch`、`main`、`exports`、`files` 全部不变；新 TS 模块由 esbuild 静态打进 `lib/index.js` / `lib/client.js`；共享模块不放 Node API。
- **工具面**：`mycreator_novel` 工具 action 与参数不变；`novel_library_templates` 返回 32 项（每项字段结构不变）；`novel_status` 已有 `templateId`；不新增 RPC。
- **外部/本地服务边界**：无新增外部服务、无新媒体渠道、无网络调用；时长估算与元素分析为本地同步纯函数（毫秒级）。
- **长任务与取消**：沿用七阶段流水线、`.novel/runs/<runId>/run.json` 账本、单阶段最多 30 分钟等待、取消与恢复、`awaiting_commit` 作者裁决与一次一集。
- **配置项**：全局 `MyCreatorPluginConfig` 不变；作品级配置只在 `追踪/state.json` 的 `book.min_words_per_chapter`、`book.context_budget_chars` 与 `book.script`（由 `validateNovelState` 校验）。

### D11. 与未归档 change 的关系与测试策略

**未归档关系**：同 proposal 说明，本 change 纯 `ADDED` 新 capability，文中显式扩展「恰好 20 个 → 32 个」「ID 白名单」「单一模板清单允许筛选控件」与「剧本 profile 存在时的检查规则」。无 `book.script` 的作品完全满足旧 `mycreator-novel-pipeline` 检查条款（并存不冲突）。归档建议：先归档早期小说 change 再归档本 change，或在归档时明确旧数量条款已被本 capability 取代；不擅改其它 change 文件。

**测试策略（全部落地在对应实现组内）**：
1. 原 `novel-templates.test.mjs` 的全模板循环会自动跑在全部 32 个模板上（5 路径、`# `/`\n`、细纲四行各 ≥30 `\p{L}`、≥40 字、`示例，请替换`、`instruction` 两个正则、禁词与 `BORROWED` 正则、总纲 body 互不相同、ZH/EN key 齐全与 label 唯一）——新模板内容从写出起就必须满足原测试。把「恰为 20 个」改为「前 20 个小说 ID 与顺序 deepEqual 不变 + 总数 32 + 后 12 个 ID 精确列表」。
2. 新增 `test/novel-script-format.test.mjs`：两种格式元素归类（含 `hollywood-spec` 多行对白块、空行结束、短括注剥离、`(V.O.)`、长动作段拆拍；`scene-beat` 优先级与 `[VO]` 同行冒号解析）、中英混读、唱段、`screenChars`、无舍入精确例（40 字 + 4 拍 → 16/22/19；120 字 → 32/42/37 超窗 warning 条件）、6 组参数参考组合中点均在窗口内。
3. 新增 `test/novel-script-templates.test.mjs`：直接检查 12 个模板模块与 `script-common` 输出（在注册前也可跑）：每模板 5 文件渲染文本合规、`world`/`characters` 去空白 ≤1400 且长度 ≤1480、`style.length <= 2400` 且前 2200 字含必需标记与目标窗口数字、总纲前 2800 字含 `- 第1集：` 到 `- 第N集：`、细纲时间锚点正则、黑名单（现有 `BORROWED` + 现代知名影视片名/角色黑名单，公版神话名不禁）、任意两模板总纲非公共行（去标题、长度 ≥12 字、不含固定前缀结构词的行集合）重合率 <30%、音乐剧含 `♪`、儿童示例适龄禁则（幼儿模板无恐怖/血腥/惊吓词汇清单命中）。
4. 新增 `test/novel-script-checks.test.mjs` 与更新 `schema`/`novel-library` 测试：schema 对 `book.script` 合法/非法用例；`initialNovelSkeleton` 4 类代表模板参数落盘与旧模板/空白 `book` 不变；`runDeterministicChecks` 剧本达标样本（errors 空、无 duration warning）、`FADE OUT.`/中文结束行/唱段重复不误报、非唱段重复与 12-gram 仍拦截且 `evidence` 在原文可定位、`duration` 越界只 warning、`length` 不足仍 error、无 `script` 小说旧规则不变；走 `commit` 全链路证明提交重跑通过并写入 `正文/第001章.md`。
5. 流水线 prompt 与补细纲测试：剧本 `buildDraftPrompt` 含真实 minWords 与窗口、不含 `默认 2000 字`，小说 prompt 原文不变；`outlinePreparationPrompt` 带 script 时输出含时间锚点指令，`parsePreparedOutline` 解析合规模拟输出通过细纲检查。
6. 客户端测试：更新 `novel-library-client.test.mjs`（先看其断言风格——源码契约断言还是纯函数断言，按原风格更新/补充 5 个筛选标签、单 grid、筛选数量 `32/20/3/5/4`、剧本「集」单位分支，同时保证现有小说「章」断言通过）。

## Risks / Trade-offs

- **[Risk] 语速/动作拍估算存在偏差** → **Mitigation**：`duration` 只 warning 不阻断提交；`checks.json` 披露分项计数、参数与区间；`book.script` 支持作者合法微调。
- **[Risk] 模型不严格按 `△` 或 `**cue**` 输出导致归类偏差** → **Mitigation**：文风基准前 2200 字内置最小完整范例；`scene-beat` 兜底普通段按动作拍计不会算成 0 秒；`hollywood-spec` 遇空行/新元素强制结束台词块；审稿 prompt 把格式偏离列为 finding。
- **[Risk] 精简后 12 个模板仍有局部相似（如动作短剧与好莱坞动作、动画冒险与童话感）** → **Mitigation**：12 个模板场景世界、人物缺口、时间轴比例与媒介容器均不同；单测强制总纲互不相同与非公共行重合率 <30%。
- **[Risk] 工作树前序改动冲突（`package.json`、`lib/`、`i18n.ts`、`NovelLibrary` 相关文件已被前序修改）** → **Mitigation**：所有编辑前先 Read 当前内容，用精确上下文 `Edit`；`lib/` 只通过 `npm run build` 生成；版本以当时读到的版本为基准 bump；不重置或还原他人改动。

## Migration Plan

1. 随插件常规构建与安装升级发布；无数据迁移、无目录结构变更、无旧书架导入。
2. 旧作品 `state.json` 不含 `book.script`，升级后检查与续写行为完全不变；`NOVEL_TEMPLATE_VERSION` 保持 1。
3. 回滚旧版插件时，`book.script` 作为 `book` 额外键被旧 schema 忽略，用户文件与正文均不丢失，只是旧版不再提供时长估算与剧本检查规则。无需降级脚本。

## Open Questions

无（用户已于 2026-12-25 明确拍板全部三项取舍并授权直接实施：精简 12 个方案、短剧 15–30 秒默认 30 集季纲且单集独立、时长越界 warning 不阻断；实施授权在 `openspec validate --strict` 通过后立即生效）。
