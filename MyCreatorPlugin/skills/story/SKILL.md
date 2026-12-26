<!--
MyCreator excerpt of oh-story-dsh skill: story
Copyright (c) 2026 worldwonderer — MIT License
Source: thirdparty/oh-story-dsh (packages/knowledge)
This is an on-demand excerpt for MyCreatorPlugin; not the full knowledge tree.
-->

---
name: story
description: "网络小说工具箱主入口。根据用户需求自动路由到对应 skill，并可启动本地 Dashboard。触发方式：/story、$story、/story dashboard、/网文、「我想写小说」「记住我的写作习惯」「打开工作台」「检查更新」。"
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story-claudecode"}}
---
# story：网文工具箱路由

识别用户的写作需求，并路由到对应 skill。

## 路由表

各宿主的调用写法：Claude Code、OpenCode 用 `/story-*`（Claude 插件安装时为 `/oh-story:story-*`），也可 `Skill("story-*")`；Codex、ZCode 用 `$story-*`（Codex 也可 `/skills`）；OpenClaw 用 `/skill story-*`；Antigravity、Reasonix 在 skill 入口选择或用自然语言点名。下表按 `/story-*` 写，其他宿主照此替换，本文件其余地方同理。

| 用户意图 | 关键词示例 | 路由到 |
|---|---|---|
| 长篇规划/写作 | 讨论长篇结构、规划剧情、开书、写大纲、补细纲、长篇、连载 | `/story-long-write` |
| 发布准备 | 发布资料、建书表单、平台书名简介标签、建书资料、上架准备 | `/story-publish` |
| 写短篇 | 短篇、盐言、七猫短篇、点众、一万字 | `/story-short-write` |
| 长篇拆文 | 拆文、分析这本书、黄金三章 | `/story-long-analyze` |
| 短篇拆文 | 拆短篇、分析这个故事 | `/story-short-analyze` |
| 长篇扫榜 | 长篇排行、什么火、新书在冒什么、起点/番茄/晋江/七猫长篇 | `/story-long-scan` |
| 短篇扫榜 | 短篇排行、知乎盐言排行 | `/story-short-scan` |
| 选题决策 | 写什么能爆、帮我选题、选题方向 | 长篇 `/story-long-scan`，短篇 `/story-short-scan`；没说篇幅先问一句 |
| 去 AI 味 | 去 AI 味、太 AI、去味 | `/story-deslop` |
| 审查稿件 | 审查、审稿、帮我审一下、一致性检查、看看有没有问题 | `/story-review` |
| 封面 | 封面、封面图、封面提示词 | `/story-cover` |
| 环境部署 | 准备写书、搭环境、初始化 | `/story-setup` |
| 浏览器操控 | 浏览器、抓取、登录态 | `/browser-cdp` |
| 导入小说 | 导入、反向解析、导入小说、把我的书导进来 | `/story-import` |
| 工作台 | dashboard、工作台、看拆文库、浏览项目文件、打开项目面板 | 见下方「工作台与版本更新」 |
| 检查/更新版本 | 检查更新、有新版本吗、升级、更新工具箱 | 见下方「工作台与版本更新」 |
| 切换/列出书目 | 切书、换书、列出我的书、我在写哪几本、切换项目 | 见下方「多书切换」 |
| 管理作者习惯 | 记住我的写作习惯、作者画像、整理作者记忆、忘掉这个偏好 | 见下方「作者习惯管理」 |
| 查故事资料 | 查角色、查伏笔、查进度、查设定、什么状态、写到哪了 | 见下方「查询」 |
| 查资料 | 查资料、帮我查资料、调研、搜索一下、搜一下 | 见下方「查询」 |

能明确匹配就直接调用对应 skill；匹配不上时只问缺的那一项。用户说"我想写小说"但没说长篇还是短篇，先问篇幅再路由。

### 裸调用与新手

只说 `/story`、看不出意图时，不贴路由表，给四个白话选项：「开一本长篇或接着写」→ `/story-long-write`；「写一篇短篇」→ `/story-short-write`；「把一章改得不那么 AI」→ `/story-deslop`；「更多（拆书、扫榜、导入旧稿、审稿、封面）」→ 再列进阶项。还没部署过（项目根没有 `.story-deployed`）时先建议 `/story-setup`，并说明部署完要新开一个会话再开始，写作助手才会生效。

作者明确要填平台建书资料（书名、简介、标签）时走 `/story-publish`，只说“开书”照常进长篇写作。ClawHub 单独安装的 `story` 不带 story-publish，找不到它时直接告诉作者，请其安装完整技能包，不凭记忆给平台标签。

### 导入续写顺序

用户问"导入续写先 setup 还是 import"时，直接回答：**推荐先 `/story-setup`，新开会话后 `/story-import`；导完长篇说 `/story-long-write 写第N章`（N 是导入后的下一章），短篇用 `/story-short-write` 先补完构思**。如果用户已经直接触发 `/story-import`，按 story-import 自带环境检测继续：未 setup 时让用户选择先去 setup 或继续串行导入。

## 书目录判定

本文件的"书目录""当前书"按此查找：

1. 项目根 `.active-book` 指向项目内现有目录即当前书。
2. 否则从项目根往下最多 4 层找（跳过 `.` 开头目录、`node_modules`、`拆文库/`、`对标/`），含 `追踪/`、`正文/` 子目录、`正文.md` 文件、`设定/题材定位.md`，或同时含 `设定.md` 与 `小节大纲.md` 的是书目录；找到多本又无 `.active-book` 时问作者选（同「多书切换」）。
3. 篇幅：有 `正文/` 或 `设定/` 子目录为长篇，有 `正文.md` 或 `设定.md` 为短篇。

没找到书目录时：创建写作项目先跑 `/story-setup`；只讨论结构、选题、扫榜或拆文时直接路由。找到书目录后按目标 skill 的环境检查继续，需初始化或补部署时跑 `/story-setup`。

## 作者习惯管理

按用户明确指定的长篇/短篇选写作 skill；没指定时按当前书的篇幅。没有当前书的通用习惯交 `/story-long-write` 管理；只针对某本书却定位不到时问是哪本，不要求先建书。路由层只转交，不读写作者记忆文件。

## 查询

### 交给哪个助手、传什么

「查故事资料」交 `story-explorer`，prompt 三行：

```text
项目目录：{书目录的绝对路径}
查询类型：{按下表选}
查询参数：{用户问到的角色名、伏笔、设定关键词或章节范围}
```

| 用户在问 | 查询类型 |
|---|---|
| 某角色现在什么状态 | `character_status` |
| 某角色在哪几章出场 | `character_appearances` |
| 某条伏笔的情况 | `foreshadow_status` |
| 还有哪些伏笔、哪些没收 | `foreshadow_list` |
| 某个设定怎么定的 | `setting_detail` |
| 某个设定在哪些章出现过 | `setting_appearances` |
| 第 X 到 Y 章发生了什么 | `timeline`（查询参数默认带 `perspective: reader`；作者明确问幕后真相时用 `author`） |
| 写到哪了 | `progress` |
| 两个角色现在什么关系 | `relationship` |

一句话含多类查询时，分次调用或只选最主要的一类；问的是创作建议而不是查已有内容时，不交给它，主会话直接答。

「查资料」交 `story-researcher`，prompt 按下面写，没有的可选项整行省略：

```text
query：{要查的主题}
type：{可选：历史考证、地理/环境、职业知识、文化习俗、器物/服饰、诗词典故、视觉参考、真实案例}
context：{可选：为什么要查，如正在写哪一段}
project_dir：{书目录的绝对路径；没有书目录时用项目根}
cdp_port：{可选：Chrome 调试端口不是 9222 时写}
```

### 能不能用助手

> 版本：先读取项目根 `.story-deployed` 的 `agents_version`。与本版 `agents_version: 47` 不一致时（标记缺失、字段缺失/非整数、小于或大于 47）**照常按当前宿主角色来源检查并 spawn**，只用一句白话提示作者「查资料助手是旧版，运行 /story-setup（ZCode 先更新插件）后新开会话」；大于 47 时额外提示先更新 oh-story-claudecode，不要用本地旧版 setup 降级覆盖。只有当前宿主角色缺失或不暴露调用能力时才降级 solo/direct，按下方一句白话告知作者，不另加技术备注行。

走助手前只做本端可用性检查：当前不在子代理内、有本端调用工具，且对应角色可用（Claude `.claude/agents/*.md`、OpenCode `.opencode/agents/*.md`、Codex `.codex/agents/*.toml`、Antigravity `.agents/agents/agent-name/agent.md`；ZCode 查插件注册的同名角色，不要求 `.zcode/agents`）→ 可尝试 spawn。Antigravity 用 `invoke_subagent` + 同名 `TypeName`，ZCode 用 `Agent` 按实际 schema 派发，不跨端误判。任一不满足或返回 unknown agent，则降级处理：

- `story-explorer` 不可用 → 主会话直接用文件读取与检索工具从书目录检索（角色状态、伏笔、进度、设定），回答前说一句「查资料助手没启用，这次我直接翻项目文件」；项目尚未部署时提示先 `/story-setup`。
- `story-researcher` 不可用 → 主会话用当前可用的搜索能力回答，回答前说一句「查资料助手没启用，这次我直接搜」；搜不到就如实说明。

### 怎么回答作者

讲故事里的事（谁、在哪章、发生了什么）；文件字段名、伏笔/事件编号不单独出现，编号必须跟着故事描述。助手返回的英文字段和缺口说明由主会话翻成白话再说。

## 多书切换

用户想切换或查看在写的书时（一个项目可同时有多本）：

1. 按「书目录判定」第 2 条列出所有书目录，标出当前 `.active-book` 指向的那本。
2. 让用户选择，把所选书的相对路径写入项目根 `.active-book`（覆盖原内容）。
3. 只发现一本时直接确认为活跃书，无需询问。

## 工作台与版本更新

- 启动或停止本地 Dashboard 工作台，以及检查/升级工具箱版本时，按需读取 [references/dashboard-and-update.md](references/dashboard-and-update.md) 执行。
- Dashboard 默认只监听 `127.0.0.1`（不开启局域网监听）；版本更新须先报告版本，经用户同意后再安装。

## MyCreator 小说流水线约定（DSH 工作台）

> 以下为 MyCreatorPlugin 的本地补充约定，不改变上方 oh-story 摘录的 MIT 归属。

用户在「小说 → 我的作品 → 创建小说」填写书名、选择专用空文件夹并确认，MyCreator 才注册 DSH 空间和初始化该书。旧目录、`.active-book` 和普通 DSH 空间不会被书架自动识别或导入；不要用 `/story-setup`、`/story-import` 或 `mycreator_project` 为 MyCreator 书架注册、迁移或重新绑定。用户需切书时，引导返回「我的作品」并点击指定作品。登记后的小说使用细化的目录契约与单章七阶段流水线：

- `大纲/细纲_第NNN章.md` 是目标章写作合同（前导零可不同，但同章多份即歧义）；去 Markdown 标题与占位标记后不足 40 字的细纲视为空壳，禁止新建该章 `正文/`。
- 从「我的作品 → 模板」任选一个模板（共 32 个：20 个小说提纲模板 + 12 个剧本模板，不分组小标题；可用「全部 / 小说提纲 / 基础体裁 / 好莱坞 / 儿童」5 个筛选标签浏览）进入启动页，可先预览总纲；首次在页内确认专用空目录并预填原创首章细纲。「创建小说」弹窗只创建空白作品。用户确认同书会话后可点击「生成首章／生成下一章」（剧本模板作品界面单位显示为「集」：生成首集／生成下一集，底层仍是第 NNN 章文件与内部章号），附加要求可留空。剧本模板按每集目标时长档（短剧与幼儿认知 15–30 秒、长剧与儿童剧 5 分钟、电影与好莱坞约 10 分钟）和对应剧本格式契约（`scene-beat` 中文场号格式或 `hollywood-spec` 好莱坞格式）写作，检查含字数下限阻断与 `duration` 时长估算 warning（不阻断提交）。模板快捷续写只补全完全缺失的细纲，不可覆盖已有文件、代为提交或批量启动后续章节。
- `追踪/state.json`（schema v1）是唯一权威状态：`schema_version`、`state_revision`、`last_chapter`、`book`、`character_snapshots`、`foreshadows`、`timeline_events`、`constraints`、`next_chapter_commitments`、`chapter_summaries`。`追踪/上下文.md`、`追踪/伏笔.md`、`追踪/时间线.md` 与 `.novel/index.json` 是派生投影，可被覆盖重建，**不得**从派生 Markdown 回写 state。
- 每次「写下一章 / 重写指定章 / 审校当前章」生成 `.novel/runs/<runId>/run.json`，按 `brief → context_pack → draft → checks → review → commit → projection` 推进。AI 阶段必须通过工作台选定的 DSH 会话执行，阶段 prompt 会给出运行目录的绝对路径与产物契约。
- 小说每个 AI 阶段从会话受理后最多等待 30 分钟；超时只结束插件等待，要求审批/输入时及时提示。恢复前若原会话仍在运行或待输入，先请作者查看并处理原对话，勿重复投递。
- 起草阶段只允许在运行目录写 `draft.md`；审稿阶段只允许写 `review.json`、`delta.json`（写下一章/重写需要）以及可选的 `revision.md` 与 `revision-notes.json`。**不得**修改 `draft.md`、`正文/`、`追踪/state.json`、`大纲/`、`设定/`；Host 会比对受保护文件 hash 并恢复/拒绝越界修改。
- `review.json` 的每条 Finding 必须带可在 `draft.md` 逐字命中的 `evidence.quote`；未命中会被标记 `source_mismatch` 且不作为阻断。没有「总分」；`blocker` 与确定性检查 error 由作者在审稿面板处理/豁免后，才能 `novel_commit`。
- 提交必须携带 `expectedStateRevision`（乐观并发）与运行目录已有的类型化 `delta.json`；提交成功才原子写入正文、递增 `state_revision` 并生成投影。失败或取消保留运行产物，可用 `novel_run_resume` 从失败阶段续跑，不得绕过提交流程手改状态。
- 面向模型的工具为 `mycreator_novel`（`action`: `list` / `read` / `status` / `run_start` / `run_status` / `run_resume` / `run_cancel` / `rebuild_projection` / `commit`）。查询 `list` 可取得作品 `novelId`，`read` 只读已提交的章节；其他动作使用登记 ID 或受核对的当前作品会话，不接受裸路径。`run_start` 的 `sessionId` 必须来自用户选择的同书会话或在该书 DSH 空间中新建；不要替用户确认目录或会话，也不要自行绕过流水线。
