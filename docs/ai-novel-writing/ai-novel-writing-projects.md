# AI 批量写作小说 / 剧本项目简介

整理日期：2026-12-16（北京时间）。Stars 为当天通过 GitHub API 重新核对的数值。

## 概览

- 上次调研共整理 40 个 GitHub 项目（小说/网文与剧本/短剧方向）。
- 其中 Stars 严格大于 1000 的有 22 个，已按用户要求放入 thirdparty：本次新增浅克隆 22 个。
- thirdparty/oh-story-dsh/ 此前已经留档，Stars 为 907（不超过 1000），本次没有改动。
- 因此 thirdparty 中与本列表相关的留档共 23 个目录。Stars 不超过 1000 的其余 17 个项目只记录在本文档和表格中，没有克隆。
- 边界情况：alfredxw/denova 与 yuanbw2025/storyforge 均为 1,094，刚过 1000；wfcz10086/AI-automatically-generates-novels 为 982，刚不到 1000，未克隆。
- 留档方式：git clone --depth 1，并设置 GIT_LFS_SKIP_SMUDGE=1 跳过 LFS 大文件。目录名使用仓库名，没有出现重名。
- thirdparty/storyforge/ 浅克隆后约占 2.8 GB（其中 .git 约 1.0 GB，tests/ 验收数据约 1.1 GB，另有 showcase 等媒体），体积来自当前版本文件本身，不是历史记录；未使用 LFS。
- thirdparty/LocalMiniDrama/ 有 4 个 LFS 文件（example_drama/衣服设计天才302.zip 与 项目截图/1.mp4–3.mp4）只保留了指针文件，没有下载实际内容。
- 表格文件：[ai-novel-writing-projects.csv](./ai-novel-writing-projects.csv)，覆盖全部 40 个项目并附文章附录，含「thirdparty 留档」列。
- 留档登记见 [../thirdparty/README.md](../../thirdparty/README.md) 末尾「AI 写作项目留档」一节。

## 项目表格

| # | 项目 | 写作对象 | 批量/长篇流水线 | Stars | 许可证 | thirdparty 留档 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | [Toonflow (HBAI-Ltd/Toonflow-app)](https://github.com/HBAI-Ltd/Toonflow-app) | 短剧、漫剧 | 是（小说→剧本→分镜→成片） | 24,618 | MIT | thirdparty/Toonflow-app/ |
| 2 | [火宝短剧 Huobao Drama (chatfire-AI/huobao-drama)](https://github.com/chatfire-AI/huobao-drama) | 短剧 | 是（一句话生成完整短剧） | 18,476 | CC BY-NC-SA 4.0（非商业） | thirdparty/huobao-drama/ |
| 3 | [InkOS (Narcooo/inkos)](https://github.com/Narcooo/inkos) | 长篇连载、短篇、剧本、互动影游 | 是 | 11,774 | AGPL-3.0 | thirdparty/inkos/ |
| 4 | [Oh Story (zenstory-ai/oh-story-claudecode)](https://github.com/zenstory-ai/oh-story-claudecode) | 网文（长短篇） | 是（长篇连载逐章推进） | 9,472 | MIT | thirdparty/oh-story-claudecode/ |
| 5 | [Webnovel Writer (lingfengQAQ/webnovel-writer)](https://github.com/lingfengQAQ/webnovel-writer) | 长篇网文 | 是（号称支持 200 万字量级连载） | 8,216 | GPL-3.0 | thirdparty/webnovel-writer/ |
| 6 | [shuohao-skills (eternityspring/shuohao-skills)](https://github.com/eternityspring/shuohao-skills) | 短剧（小说改编） | 是（小说→分集大纲→剧本→分镜流水线） | 7,747 | Apache-2.0 | thirdparty/shuohao-skills/ |
| 7 | [chinese-novelist-skill (PenglongHuang)](https://github.com/PenglongHuang/chinese-novelist-skill) | 中文小说/网文 | 是（从零生成 10–50 章完整小说） | 6,430 | MIT | thirdparty/chinese-novelist-skill/ |
| 8 | [Drama Skills (zenstory-ai/drama-skills)](https://github.com/zenstory-ai/drama-skills) | 短剧、漫剧（含小说改剧本） | 是（分集剧本流水线） | 5,863 | MIT | thirdparty/drama-skills/ |
| 9 | [AI-Novel-Writing-Assistant / Biz Novel Studio](https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant) | 长篇小说 | 是（整本生产工作流） | 3,722 | AGPL-3.0 | thirdparty/AI-Novel-Writing-Assistant/ |
| 10 | [书童 Pagekin (EthanYoQ/Pagekin)](https://github.com/EthanYoQ/Pagekin) | 长篇小说、网文 | 部分（作者主导的辅助写作，非一键生成） | 3,353 | GPL-3.0 | thirdparty/Pagekin/ |
| 11 | [Seedance2-Storyboard-Generator (liangdabiao)](https://github.com/liangdabiao/Seedance2-Storyboard-Generator) | 剧情剧本、多集视频/漫剧 | 是（小说/故事→多集） | 3,084 | 未发现 LICENSE | thirdparty/Seedance2-Storyboard-Generator/ |
| 12 | [LocalMiniDrama (xuanyustudio/LocalMiniDrama)](https://github.com/xuanyustudio/LocalMiniDrama) | 短剧、漫剧 | 是（从故事到成片） | 2,691 | MIT | thirdparty/LocalMiniDrama/ |
| 13 | [BigBanana AI Director (shuyu-labs/BigBanana-AI-Director)](https://github.com/shuyu-labs/BigBanana-AI-Director) | 短剧、漫剧 | 是（灵感到成片） | 2,521 | BigBanana Community License 1.0（源码可见；README 徽章写 CC BY-NC-SA 4.0） | thirdparty/BigBanana-AI-Director/ |
| 14 | [screenwriting-skills (jtydhr88/screenwriting-skills)](https://github.com/jtydhr88/screenwriting-skills) | 电影、电视剧剧本 | 部分（编剧方法论技能集） | 2,353 | MIT | thirdparty/screenwriting-skills/ |
| 15 | [autonovel (NousResearch/autonovel)](https://github.com/NousResearch/autonovel) | 英文长篇小说 | 是（全自动：构思→初稿→修订→排版/有声书） | 1,736 | 未发现 LICENSE | thirdparty/autonovel/ |
| 16 | [OpenFic (syrizelink/OpenFic)](https://github.com/syrizelink/OpenFic) | 中长篇小说 | 部分（Agent 协作写作工具） | 1,343 | Apache-2.0 | thirdparty/OpenFic/ |
| 17 | [NovelForge (RhythmicWave/NovelForge)](https://github.com/RhythmicWave/NovelForge) | 长篇小说 | 部分（结构化卡片生成 + 章节续写） | 1,308 | AGPL-3.0 | thirdparty/NovelForge/ |
| 18 | [Reveric 幻界 (looplj/reveric)](https://github.com/looplj/reveric) | 长篇小说、剧本改编、短剧/漫剧 | 部分（智能体工作台） | 1,191 | Reveric Source Available License 1.0（源码可用，非 OSI 开源） | thirdparty/reveric/ |
| 19 | [Dramatron (google-deepmind/dramatron)](https://github.com/google-deepmind/dramatron) | 舞台剧本、影视剧本 | 部分（层级生成完整剧本，定位为协同写作） | 1,158 | Apache-2.0 | thirdparty/dramatron/ |
| 20 | [Terminal Velocity (mind-protocol/terminal-velocity)](https://github.com/mind-protocol/terminal-velocity) | 英文长篇小说 | 是（10 个专职 AI 智能体自主完成约 10 万词小说） | 1,112 | 未发现 LICENSE 文件（README 声明 MIT） | thirdparty/terminal-velocity/ |
| 21 | [Denova (alfredxw/denova)](https://github.com/alfredxw/denova) | 小说写作、互动故事 | 部分（内置自动化任务） | 1,094 | Apache-2.0 | thirdparty/denova/ |
| 22 | [故事熔炉 StoryForge (yuanbw2025/storyforge)](https://github.com/yuanbw2025/storyforge) | 长短篇小说、剧本/漫画/漫剧改编 | 部分 | 1,094 | MIT | thirdparty/storyforge/ |
| 23 | [AI 长文本创作流水线 (wfcz10086/AI-automatically-generates-novels)](https://github.com/wfcz10086/AI-automatically-generates-novels) | 长篇小说、短剧剧本、影视/动漫分镜 | 是（一句话设定→成品长文本） | 982 | Apache-2.0 | 未留档 |
| 24 | [马良写作 AINoval (Deng-m1/MaliangAINovalWriter)](https://github.com/Deng-m1/MaliangAINovalWriter) | 中文网文 | 部分（多智能体编排，按章续写） | 930 | 未发现 LICENSE | 未留档 |
| 25 | [awesome-novel-agent (modoojunko)](https://github.com/modoojunko/awesome-novel-agent) | 小说 | 是（9 个写作智能体从世界观到正文推进整部小说） | 915 | AGPL-3.0 | 未留档 |
| 26 | [Oh Story DSH (zenstory-ai/oh-story-dsh)](https://github.com/zenstory-ai/oh-story-dsh) | 小说/网文、短剧、互动游戏、视频解说 | 是（长篇逐章连载 + 短剧分集） | 907 | MIT | thirdparty/oh-story-dsh/ |
| 27 | [Wind Comic (ChrisChen667788/wind-comic)](https://github.com/ChrisChen667788/wind-comic) | 短剧、漫剧 | 是（一句话→成片；长篇小说自动分集） | 796 | MIT | 未留档 |
| 28 | [Kimi Writing Agent (Doriandarko/kimi-writer)](https://github.com/Doriandarko/kimi-writer) | 小说、书、短篇集 | 是（自主规划并执行写作） | 598 | MIT License with Attribution Requirement | 未留档 |
| 29 | [Story Skills (danjdewhurst/story-skills)](https://github.com/danjdewhurst/story-skills) | 英文小说/故事 | 部分（规划场景、起草章节、修订 + 连续性检查） | 535 | MIT | 未留档 |
| 30 | [天命 (zy-zmc/tianming-novel-ai-writer)](https://github.com/zy-zmc/tianming-novel-ai-writer) | 长篇小说 | 是（主打长篇连载连贯） | 466 | 未发现 LICENSE | 未留档 |
| 31 | [Gemini Writing Agent (Doriandarko/gemini-writer)](https://github.com/Doriandarko/gemini-writer) | 小说、故事 | 是（自主创作） | 344 | MIT License with Attribution Requirement | 未留档 |
| 32 | [灵枢 lingshu (XiaoJiuAI/lingshu)](https://github.com/XiaoJiuAI/lingshu) | 长篇小说 | 是（逐章生成流水线） | 296 | MIT | 未留档 |
| 33 | [harnessNovel (XTmingyue/harnessNovel)](https://github.com/XTmingyue/harnessNovel) | 长篇网络小说 | 是（自动化写作） | 224 | GPL-3.0 | 未留档 |
| 34 | [剧本创作 Agent 平台 juben (VanGong1999/juben)](https://github.com/VanGong1999/juben) | 短剧剧本、影视剧本 | 是（40+ 专职 Agent：策划→写作→评估） | 203 | MIT | 未留档 |
| 35 | [Dramatica-Flow (ydsgangge-ux/dramatica-flow)](https://github.com/ydsgangge-ux/dramatica-flow) | 长篇小说、网文 | 是（5 层 Agent 写作管线） | 193 | MIT | 未留档 |
| 36 | [novel-studio (Xiaoyangy/novel-studio)](https://github.com/Xiaoyangy/novel-studio) | 长篇小说、网文连载 | 是（按弧规划、逐章审核、断点恢复） | 177 | Apache-2.0 | 未留档 |
| 37 | [Claude Book (ThomasHoussin/Claude-Book)](https://github.com/ThomasHoussin/Claude-Book) | 英文小说 | 是（planner/writer/reviewers 多智能体） | 139 | MIT | 未留档 |
| 38 | [GPTAuthor (dylanhogg/gptauthor)](https://github.com/dylanhogg/gptauthor) | 多章节长篇故事 | 是（按指定章节数自动生成） | 118 | MIT | 未留档 |
| 39 | [Novelix (zxerai/novelix)](https://github.com/zxerai/novelix) | 网文、小说 | 是（write next --count 10 批量写多章） | 82 | AGPL-3.0 | 未留档 |
| 40 | [Script Factory AI (oidahdsah0/llm-script-factory)](https://github.com/oidahdsah0/llm-script-factory) | 竖屏短剧剧本 | 是（一键生成 80–100 集短剧剧本） | 51 | MIT | 未留档 |

## 一、小说 / 网文项目简介

### InkOS (Narcooo/inkos)

- 链接：https://github.com/Narcooo/inkos
- 语言：中（支持英文写作）；类型：开源项目；写作对象：长篇连载、短篇、剧本、互动影游
- 批量/长篇流水线：是
- Stars：11,774；许可证：AGPL-3.0
- thirdparty：已放入 thirdparty/inkos/（本次新增浅克隆；commit 9a46f831a14d9b1e18dfa88ad578b26a6f395241）
- 简介：故事创作 Agent 系统：建书→世界观/角色/卷纲→逐章写作、审稿、修订、状态结算，多章写作作为可恢复的长任务顺序执行；20 个内置 Skills 覆盖长篇、剧本、分镜等
- 备注：知乎文章《一群AI合写一本小说：43万字 · 215章 · 7天完稿》提到 INKOS 多助手协作

### Oh Story (zenstory-ai/oh-story-claudecode)

- 链接：https://github.com/zenstory-ai/oh-story-claudecode
- 语言：中；类型：开源项目（Agent Skill 包）；写作对象：网文（长短篇）
- 批量/长篇流水线：是（长篇连载逐章推进）
- Stars：9,472；许可证：MIT
- thirdparty：已放入 thirdparty/oh-story-claudecode/（本次新增浅克隆；其 0.13.2 版本的技能此前已打包在 thirdparty/oh-story-dsh/packages/knowledge/oh-story；commit 0a4ad741645db4bbb3de5ca6a0c5696894d97501）
- 简介：14 个 skill：扫榜→拆文→大纲细纲→正文→去AI味→封面；用文件系统当记忆，维护状态卡、伏笔清单和双时间线，缺细纲时拦截，支持连载数百章
- 备注：上游仓库本身未单独留档

### Webnovel Writer (lingfengQAQ/webnovel-writer)

- 链接：https://github.com/lingfengQAQ/webnovel-writer
- 语言：中；类型：开源项目（Claude Code 插件；v8 为 DSH 写作工作台）；写作对象：长篇网文
- 批量/长篇流水线：是（号称支持 200 万字量级连载）
- Stars：8,216；许可证：GPL-3.0
- thirdparty：已放入 thirdparty/webnovel-writer/（本次新增浅克隆；commit d7ec8037e2d7d048f4c2dcba0ad13cc10590371d）
- 简介：初始化设定→卷纲→写章→审查→沉淀记忆→状态查询，面向长篇连载的一致性系统
- 备注：v8 分支基于 DeepSeek Harness

### chinese-novelist-skill (PenglongHuang)

- 链接：https://github.com/PenglongHuang/chinese-novelist-skill
- 语言：中；类型：开源项目（Agent Skill）；写作对象：中文小说/网文
- 批量/长篇流水线：是（从零生成 10–50 章完整小说）
- Stars：6,430；许可证：MIT
- thirdparty：已放入 thirdparty/chinese-novelist-skill/（本次新增浅克隆；commit 15b6100ceb38b0cda3c0b8fc8934fa68da520cc7）
- 简介：三层问答定人物与大纲后逐章写到完稿；支持串行、子 Agent 并行、Agent Teams 三种写作模式，中断自动续写，逐章校验
- 备注：X 上有多条推荐帖

### AI-Novel-Writing-Assistant / Biz Novel Studio

- 链接：https://github.com/ExplosiveCoderflome/AI-Novel-Writing-Assistant
- 语言：中；类型：开源项目（桌面/源码）；写作对象：长篇小说
- 批量/长篇流水线：是（整本生产工作流）
- Stars：3,722；许可证：AGPL-3.0
- thirdparty：已放入 thirdparty/AI-Novel-Writing-Assistant/（本次新增浅克隆；commit 9b0f796116d3b55440ac4d4403a5f47066e81b78）
- 简介：「自动导演 V2」在作者授权范围内持续规划、逐章写作、检查和保存，从一句灵感到完整长篇

### 书童 Pagekin (EthanYoQ/Pagekin)

- 链接：https://github.com/EthanYoQ/Pagekin
- 语言：中（有英文/日文说明）；类型：开源项目（桌面软件）；写作对象：长篇小说、网文
- 批量/长篇流水线：部分（作者主导的辅助写作，非一键生成）
- Stars：3,353；许可证：GPL-3.0
- thirdparty：已放入 thirdparty/Pagekin/（本次新增浅克隆；commit 6fe498679ad335864eb312e4b40fadf8bd306b79）
- 简介：章节蓝图、人物时间线、伏笔追踪；AI 起草后由作者逐段决定保留
- 备注：原名「AI 小说作家」

### autonovel (NousResearch/autonovel)

- 链接：https://github.com/NousResearch/autonovel
- 语言：英；类型：开源项目（自主流水线）；写作对象：英文长篇小说
- 批量/长篇流水线：是（全自动：构思→初稿→修订→排版/有声书）
- Stars：1,736；许可证：未发现 LICENSE
- thirdparty：已放入 thirdparty/autonovel/（本次新增浅克隆；commit d165f267a0ffd34f3b0a70a8a72ac38cb8e4a542）
- 简介：四阶段流水线：构建世界观/角色/大纲/canon→逐章写作并评分保留或重试→对抗式修订与读者评审→Opus 双角色审稿循环→导出 PDF/ePub/有声书；首部作品 19 章、79,456 词
- 备注：受 karpathy/autoresearch 启发

### OpenFic (syrizelink/OpenFic)

- 链接：https://github.com/syrizelink/OpenFic
- 语言：中；类型：开源项目；写作对象：中长篇小说
- 批量/长篇流水线：部分（Agent 协作写作工具）
- Stars：1,343；许可证：Apache-2.0
- thirdparty：已放入 thirdparty/OpenFic/（本次新增浅克隆；commit f86e677c3c459999689da39535ecea8c925b14c9）
- 简介：一站式 Vibe Writing：构建设定、设计角色、定制工作流，让 Agent 深度参与而非一键生成

### NovelForge (RhythmicWave/NovelForge)

- 链接：https://github.com/RhythmicWave/NovelForge
- 语言：中；类型：开源项目；写作对象：长篇小说
- 批量/长篇流水线：部分（结构化卡片生成 + 章节续写）
- Stars：1,308；许可证：AGPL-3.0
- thirdparty：已放入 thirdparty/NovelForge/（本次新增浅克隆；commit a485814411546b3980df0a1696a0fb6a043d56ce）
- 简介：卡片式结构化生成（JSON Schema 校验），章节续写支持按目标字数切分多轮的控制模式

### Reveric 幻界 (looplj/reveric)

- 链接：https://github.com/looplj/reveric
- 语言：中；类型：源码可见项目（非 OSI 开源）；写作对象：长篇小说、剧本改编、短剧/漫剧
- 批量/长篇流水线：部分（智能体工作台）
- Stars：1,191；许可证：Reveric Source Available License 1.0（源码可用，非 OSI 开源）
- thirdparty：已放入 thirdparty/reveric/（本次新增浅克隆；commit d7d37832a7cc76c7c9d3add38bae62f333014ba5）
- 简介：本地优先桌面工作台，智能体按需读取整部作品，覆盖小说写作到剧本改编和短剧制片

### Terminal Velocity (mind-protocol/terminal-velocity)

- 链接：https://github.com/mind-protocol/terminal-velocity
- 语言：英；类型：开源项目（多智能体实验及成品小说）；写作对象：英文长篇小说
- 批量/长篇流水线：是（10 个专职 AI 智能体自主完成约 10 万词小说）
- Stars：1,112；许可证：未发现 LICENSE 文件（README 声明 MIT）
- thirdparty：已放入 thirdparty/terminal-velocity/（本次新增浅克隆；commit d62248be80fd64ad2f5c40c0602cc6c9fcd30a7b）
- 简介：10 个专职智能体自主协作写出约 10 万词小说，公开手稿与创作过程

### Denova (alfredxw/denova)

- 链接：https://github.com/alfredxw/denova
- 语言：中；类型：开源项目；写作对象：小说写作、互动故事
- 批量/长篇流水线：部分（内置自动化任务）
- Stars：1,094；许可证：Apache-2.0
- thirdparty：已放入 thirdparty/denova/（本次新增浅克隆；commit ef43570ddfaa0d91d24fe9d0c48cf57cfee14e6b）
- 简介：AI Agents、Skills、SubAgent 协作与自动化，大纲/细纲、资料库、版本管理；可按计划运行审阅、续写任务

### 故事熔炉 StoryForge (yuanbw2025/storyforge)

- 链接：https://github.com/yuanbw2025/storyforge
- 语言：中；类型：开源项目；写作对象：长短篇小说、剧本/漫画/漫剧改编
- 批量/长篇流水线：部分
- Stars：1,094；许可证：MIT
- thirdparty：已放入 thirdparty/storyforge/（本次新增浅克隆；commit 9f29cf2256809c31bcc2c4f18c1712f83bf4666b）
- 简介：本地优先叙事创作工具，创作长短篇并改编为剧本、漫画与漫剧素材，插件可扩展

### AI 长文本创作流水线 (wfcz10086/AI-automatically-generates-novels)

- 链接：https://github.com/wfcz10086/AI-automatically-generates-novels
- 语言：中；类型：开源项目（自动流水线）；写作对象：长篇小说、短剧剧本、影视/动漫分镜
- 批量/长篇流水线：是（一句话设定→成品长文本）
- Stars：982；许可证：Apache-2.0
- thirdparty：未放入（Stars 982，不超过 1000）
- 简介：总纲→分卷→逐章细纲→正文；每章多候选、程序评审打分、自动返修；短剧类型走系列企划→分集→分镜台本
- 备注：知乎《一群AI合写一本小说》搜索结果关联到本仓库 README

### 马良写作 AINoval (Deng-m1/MaliangAINovalWriter)

- 链接：https://github.com/Deng-m1/MaliangAINovalWriter
- 语言：中；类型：开源项目；写作对象：中文网文
- 批量/长篇流水线：部分（多智能体编排，按章续写）
- Stars：930；许可证：未发现 LICENSE
- thirdparty：未放入（Stars 930，不超过 1000）
- 简介：多智能体编排 + 三级大纲 + 知识图谱一致性，作品→卷→章节→场景四级管理

### awesome-novel-agent (modoojunko)

- 链接：https://github.com/modoojunko/awesome-novel-agent
- 语言：中；类型：开源项目（Agent Skill）；写作对象：小说
- 批量/长篇流水线：是（9 个写作智能体从世界观到正文推进整部小说）
- Stars：915；许可证：AGPL-3.0
- thirdparty：未放入（Stars 915，不超过 1000）
- 简介：让 AI agent 从世界观、角色、章节规划到正文一步步完成整部小说，支持 DSH 等宿主

### Oh Story DSH (zenstory-ai/oh-story-dsh)

- 链接：https://github.com/zenstory-ai/oh-story-dsh
- 语言：中；类型：开源项目（DSH 插件）；写作对象：小说/网文、短剧、互动游戏、视频解说
- 批量/长篇流水线：是（长篇逐章连载 + 短剧分集）
- Stars：907；许可证：MIT
- thirdparty：已放入 thirdparty/oh-story-dsh/（原已留档，未改动；commit b920a75afe434ac2e104d4da3fdfd315650e333b）
- 简介：DSH 上的四个创作工作台，打包 Oh Story 小说技能（含 /story-long-write）与 Drama Skills 短剧技能；小说剧情追踪、缺细纲拦截
- 备注：MyCreatorPlugin 的 story skill 是其中 oh-story 的摘录

### Kimi Writing Agent (Doriandarko/kimi-writer)

- 链接：https://github.com/Doriandarko/kimi-writer
- 语言：英；类型：开源项目（自主写作 Agent）；写作对象：小说、书、短篇集
- 批量/长篇流水线：是（自主规划并执行写作）
- Stars：598；许可证：MIT License with Attribution Requirement
- thirdparty：未放入（Stars 598，不超过 1000）
- 简介：基于 kimi-k2-thinking 的自主写作 Agent，自动压缩上下文、可从中断处恢复

### Story Skills (danjdewhurst/story-skills)

- 链接：https://github.com/danjdewhurst/story-skills
- 语言：英；类型：开源项目（Agent Skills）；写作对象：英文小说/故事
- 批量/长篇流水线：部分（规划场景、起草章节、修订 + 连续性检查）
- Stars：535；许可证：MIT
- thirdparty：未放入（Stars 535，不超过 1000）
- 简介：用 Markdown 写小说，CLI 检查跨章节连续性错误（如已死亡角色再次出场、伏笔回收顺序）

### 天命 (zy-zmc/tianming-novel-ai-writer)

- 链接：https://github.com/zy-zmc/tianming-novel-ai-writer
- 语言：中；类型：开源项目；写作对象：长篇小说
- 批量/长篇流水线：是（主打长篇连载连贯）
- Stars：466；许可证：未发现 LICENSE
- thirdparty：未放入（Stars 466，不超过 1000）
- 简介：15 维事实快照、12 类变更声明、6 道生成门禁，每章状态回写以保持长篇连贯；README 提到作者已转向新项目「天衍」

### Gemini Writing Agent (Doriandarko/gemini-writer)

- 链接：https://github.com/Doriandarko/gemini-writer
- 语言：英；类型：开源项目（自主写作 Agent）；写作对象：小说、故事
- 批量/长篇流水线：是（自主创作）
- Stars：344；许可证：MIT License with Attribution Requirement
- thirdparty：未放入（Stars 344，不超过 1000）
- 简介：基于 Gemini 的自主写作 Agent，自动创作小说和故事

### 灵枢 lingshu (XiaoJiuAI/lingshu)

- 链接：https://github.com/XiaoJiuAI/lingshu
- 语言：中；类型：开源项目（本地工作室）；写作对象：长篇小说
- 批量/长篇流水线：是（逐章生成流水线）
- Stars：296；许可证：MIT
- thirdparty：未放入（Stars 296，不超过 1000）
- 简介：设定→分卷大纲→季章规划→逐章生成与优化；写章由多 Agent 流水线生成本章初稿

### harnessNovel (XTmingyue/harnessNovel)

- 链接：https://github.com/XTmingyue/harnessNovel
- 语言：中；类型：开源项目（AI Agent）；写作对象：长篇网络小说
- 批量/长篇流水线：是（自动化写作）
- Stars：224；许可证：GPL-3.0
- thirdparty：未放入（Stars 224，不超过 1000）
- 简介：拆书 + 仿写两阶段：从新世界观、大纲、卷纲到章纲与章节

### Dramatica-Flow (ydsgangge-ux/dramatica-flow)

- 链接：https://github.com/ydsgangge-ux/dramatica-flow
- 语言：中；类型：开源项目；写作对象：长篇小说、网文
- 批量/长篇流水线：是（5 层 Agent 写作管线）
- Stars：193；许可证：MIT
- thirdparty：未放入（Stars 193，不超过 1000）
- 简介：基于 Dramatica 叙事理论的自动写小说引擎：因果链、情感弧线、伏笔生命周期管理

### novel-studio (Xiaoyangy/novel-studio)

- 链接：https://github.com/Xiaoyangy/novel-studio
- 语言：中；类型：开源项目（创作引擎）；写作对象：长篇小说、网文连载
- 批量/长篇流水线：是（按弧规划、逐章审核、断点恢复）
- Stars：177；许可证：Apache-2.0
- thirdparty：未放入（Stars 177，不超过 1000）
- 简介：多智能体世界推演、按弧规划、RAG 长程记忆、逐章审核与断点恢复

### Claude Book (ThomasHoussin/Claude-Book)

- 链接：https://github.com/ThomasHoussin/Claude-Book
- 语言：英；类型：开源项目（Claude Code 多智能体框架）；写作对象：英文小说
- 批量/长篇流水线：是（planner/writer/reviewers 多智能体）
- Stars：139；许可证：MIT
- thirdparty：未放入（Stars 139，不超过 1000）
- 简介：Claude Code 多智能体写小说：拆书提取 bible、构思故事线、规划、写作、审稿，降低 AI 痕迹

### GPTAuthor (dylanhogg/gptauthor)

- 链接：https://github.com/dylanhogg/gptauthor
- 语言：英；类型：开源项目（命令行工具）；写作对象：多章节长篇故事
- 批量/长篇流水线：是（按指定章节数自动生成）
- Stars：118；许可证：MIT
- thirdparty：未放入（Stars 118，不超过 1000）
- 简介：输入故事提示，自动生成含各章摘要的梗概，再逐章写出多章故事

### Novelix (zxerai/novelix)

- 链接：https://github.com/zxerai/novelix
- 语言：中；类型：开源项目（自主写作 Agent）；写作对象：网文、小说
- 批量/长篇流水线：是（write next --count 10 批量写多章）
- Stars：82；许可证：AGPL-3.0
- thirdparty：未放入（Stars 82，不超过 1000）
- 简介：每章由 10 个 Agent 接力：规划→编排→写作→审计→修订，全程自动

## 二、剧本 / 短剧项目简介

### Toonflow (HBAI-Ltd/Toonflow-app)

- 链接：https://github.com/HBAI-Ltd/Toonflow-app
- 语言：中；类型：开源项目；写作对象：短剧、漫剧
- 批量/长篇流水线：是（小说→剧本→分镜→成片）
- Stars：24,618；许可证：MIT
- thirdparty：已放入 thirdparty/Toonflow-app/（本次新增浅克隆；commit 4c38a988cf15864603b322baa1cf23be2e4f1bad）
- 简介：开源 AI 短剧/漫剧平台，集成剧本创作、智能分镜、角色场景资产、图像与视频生成；GitHub 描述提到可把小说转为剧本
- 备注：README 以图片为主，说明取自 GitHub 描述

### 火宝短剧 Huobao Drama (chatfire-AI/huobao-drama)

- 链接：https://github.com/chatfire-AI/huobao-drama
- 语言：中；类型：开源项目（CC 非商业许可）；写作对象：短剧
- 批量/长篇流水线：是（一句话生成完整短剧）
- Stars：18,476；许可证：CC BY-NC-SA 4.0（非商业）
- thirdparty：已放入 thirdparty/huobao-drama/（本次新增浅克隆；commit 07e748a7b2b27365491d572472704c491585524c）
- 简介：剧本生成→角色设计→分镜制作→视频合成全流程自动化

### shuohao-skills (eternityspring/shuohao-skills)

- 链接：https://github.com/eternityspring/shuohao-skills
- 语言：中/英（双语 README）；类型：开源项目（Agent Skills）；写作对象：短剧（小说改编）
- 批量/长篇流水线：是（小说→分集大纲→剧本→分镜流水线）
- Stars：7,747；许可证：Apache-2.0
- thirdparty：已放入 thirdparty/shuohao-skills/（本次新增浅克隆；commit d40251d278d60b0e88c812685fb005e835334125）
- 简介：拆角色、把小说改编为分集短剧大纲（含逐集梗概）、场景道具设定、写剧本、切分镜

### Drama Skills (zenstory-ai/drama-skills)

- 链接：https://github.com/zenstory-ai/drama-skills
- 语言：中；类型：开源项目（Agent Skills）；写作对象：短剧、漫剧（含小说改剧本）
- 批量/长篇流水线：是（分集剧本流水线）
- Stars：5,863；许可证：MIT
- thirdparty：已放入 thirdparty/drama-skills/（本次新增浅克隆；其技能此前已打包在 thirdparty/oh-story-dsh/packages/knowledge/drama；commit ee32e7be411934297ccdae0c3f28d590b8f7881a）
- 简介：原著分析→分集剧本→视觉设定→分镜→提示词→确认后生产→剪辑；每集维护剧本.md 等五份文档

### Seedance2-Storyboard-Generator (liangdabiao)

- 链接：https://github.com/liangdabiao/Seedance2-Storyboard-Generator
- 语言：中；类型：开源项目（Agent Skill）；写作对象：剧情剧本、多集视频/漫剧
- 批量/长篇流水线：是（小说/故事→多集）
- Stars：3,084；许可证：未发现 LICENSE
- thirdparty：已放入 thirdparty/Seedance2-Storyboard-Generator/（本次新增浅克隆；commit ab54d2ef4294bdb75cb353abbb56f7b22e31a376）
- 简介：把小说、故事转成多集视频系列的剧情剧本与分镜 Skill

### LocalMiniDrama (xuanyustudio/LocalMiniDrama)

- 链接：https://github.com/xuanyustudio/LocalMiniDrama
- 语言：中；类型：开源项目；写作对象：短剧、漫剧
- 批量/长篇流水线：是（从故事到成片）
- Stars：2,691；许可证：MIT
- thirdparty：已放入 thirdparty/LocalMiniDrama/（本次新增浅克隆；commit 41f1b6efc8d99d44a487ee02852cebf8c41a4428）
- 简介：本地 AI 短剧与漫剧生成工具，接入 Seedance 2
- 备注：说明依据 GitHub 仓库描述

### BigBanana AI Director (shuyu-labs/BigBanana-AI-Director)

- 链接：https://github.com/shuyu-labs/BigBanana-AI-Director
- 语言：中；类型：源码可见项目（社区许可）；写作对象：短剧、漫剧
- 批量/长篇流水线：是（灵感到成片）
- Stars：2,521；许可证：BigBanana Community License 1.0（源码可见；README 徽章写 CC BY-NC-SA 4.0）
- thirdparty：已放入 thirdparty/BigBanana-AI-Director/（本次新增浅克隆；commit 6770a5f204be250b3ceff7028755f1dc576ed181）
- 简介：一站式 AI 短剧/漫剧导演平台
- 备注：说明依据 GitHub 仓库描述

### screenwriting-skills (jtydhr88/screenwriting-skills)

- 链接：https://github.com/jtydhr88/screenwriting-skills
- 语言：中（技能正文为中文，可用多语言提问）；类型：开源项目（Agent Skills）；写作对象：电影、电视剧剧本
- 批量/长篇流水线：部分（编剧方法论技能集）
- Stars：2,353；许可证：MIT
- thirdparty：已放入 thirdparty/screenwriting-skills/（本次新增浅克隆；commit 81110874ee98d4415f86efb8310e06b0e778e2d9）
- 简介：27 个编剧、电视剧写作与戏剧构作技能，供 Claude Code / Codex 使用

### Dramatron (google-deepmind/dramatron)

- 链接：https://github.com/google-deepmind/dramatron
- 语言：英；类型：开源项目（研究代码，Colab）；写作对象：舞台剧本、影视剧本
- 批量/长篇流水线：部分（层级生成完整剧本，定位为协同写作）
- Stars：1,158；许可证：Apache-2.0
- thirdparty：已放入 thirdparty/dramatron/（本次新增浅克隆；commit 2e7c36afadacf8321b77a468940024371b7a8c7a）
- 简介：从一句 logline 出发，层级生成标题、角色、情节梗概、场景描述与对白；作者强调是与人类共同写作的工具

### Wind Comic (ChrisChen667788/wind-comic)

- 链接：https://github.com/ChrisChen667788/wind-comic
- 语言：中/英；类型：开源项目（多 Agent 流水线）；写作对象：短剧、漫剧
- 批量/长篇流水线：是（一句话→成片；长篇小说自动分集）
- Stars：796；许可证：MIT
- thirdparty：未放入（Stars 796，不超过 1000）
- 简介：多 Agent 生成剧本、角色、分镜、配音、时间线与 mp4，支持长篇小说自动拆分为多集

### 剧本创作 Agent 平台 juben (VanGong1999/juben)

- 链接：https://github.com/VanGong1999/juben
- 语言：中；类型：开源项目（多智能体平台）；写作对象：短剧剧本、影视剧本
- 批量/长篇流水线：是（40+ 专职 Agent：策划→写作→评估）
- Stars：203；许可证：MIT
- thirdparty：未放入（Stars 203，不超过 1000）
- 简介：多智能体短剧策划、写作与评估平台

### Script Factory AI (oidahdsah0/llm-script-factory)

- 链接：https://github.com/oidahdsah0/llm-script-factory
- 语言：中；类型：开源项目；写作对象：竖屏短剧剧本
- 批量/长篇流水线：是（一键生成 80–100 集短剧剧本）
- Stars：51；许可证：MIT
- thirdparty：未放入（Stars 51，不超过 1000）
- 简介：从创意点子经 6 个阶段产出完整分集剧本，基于 DTG 短剧创作理论

## 附录：技术博客 / 方法文章

| 文章 | 语言 | 类型 | 写作对象 | 要点 | 备注 |
| --- | --- | --- | --- | --- | --- |
| [AI Just Wrote a 2.24-Million-Character Novel in Under 10 Days（X 长文）](https://x.com/zhitong45/status/2128760379236872205) | 英 | X 长文/方法文章 | 长篇网文 | 拆解一条 AI 写作流水线：世界书 novel_bible.md、每卷更新的连续性台账 continuity_ledger.md、分卷大纲、机器闸门 gate.json 与 26 份自动审稿报告，10 天内完成 601 章、约 224.7 万字符 | 已读取 X 长文正文 |
| [最强榨干！Google AI Ultra 订阅，跑通「小说 → 漫剧 → …」一条龙（X 长文）](https://x.com/agentbuff_dev/status/2131539860641243413) | 中 | X 长文/方法文章 | 小说→漫剧 | 用 3 条串联提示词写原创小说：世界观与视觉锚点设定卡→卷纲/章纲拆分→滚动上下文正文生成，叠加去 AI 味门禁，再进入漫剧制作 | 已读取 X 长文正文 |
| [我用一个本地工作台，把竖屏短剧从剧本做到了成片（X 长文）](https://x.com/John3hdx/status/2130622601928347805) | 中 | X 长文/方法文章 | 短剧、漫剧剧本与制作 | 介绍开源本地工作台 SoloDrama 的设计：一句话/小说/剧本输入后分段解析，剧本→资产→分镜→生成→配音→成片，强调版本与 ID 不丢失 | 已读取 X 长文正文 |
| [I Recreated the Script Doctor Workflow as an Open-Source Agent Skill（X 长文）](https://x.com/weijinqi222/status/2125482191404839201) | 英 | X 长文/方法文章 | 短剧剧本审稿 | 把即梦 Script Doctor 的诊断流程做成开源技能，按集、场和原句标出短剧剧本的连续性与逻辑问题；所属仓库 Novel2Drama | 已读取 X 长文正文 |
| [一个人 = 一家短剧公司：AI 正在重写短剧的赚钱逻辑（X 长文）](https://x.com/Hualizi_/status/2127222372818198925) | 中 | X 长文/方法文章 | 短剧 | AI 短剧 6 步流程，第一步用 ChatGPT/Claude 生成分集大纲式剧本初稿并人工打磨钩子与反转 | 已读取 X 长文正文；偏行业与变现 |
| [Writing a novel with Claude Code - a CI pipeline for prose（Medium）](https://medium.com/@JonMcNestrie/writing-a-novel-with-claude-code-a-ci-pipeline-for-prose-6f8f30c71bb1) | 英 | 技术博客 | 英文长篇小说 | 把小说当代码仓库：bible/ 作为事实来源；drafter、prose critic、continuity、theme guardian、tell-hunter 五个子代理分工写作与审稿 | 2026-07-07 发布，已读取正文 |
| [Claude Code for Writing a Book: The Full Workflow (2026)（Chapter 博客）](https://blog.chapter.pub/claude-code-for-writing-a-book/) | 英 | 方法文章 | 书/小说 | 把书设为 Claude Code 项目：每章一个 Markdown、CLAUDE.md 风格指南、子代理做连续性检查与编辑 | 2026-11-09，厂商博客，已读取正文 |
| [Generating a full-length work of fiction with GPT-4（Medium）](https://medium.com/@chiaracoetzee/generating-a-full-length-work-of-fiction-with-gpt-4-4052cfeddef3) | 英 | 技术博客/实验记录 | 英文长篇小说 | GPT-4 零人工输入写出 12 章、115 页小说；方法包括由粗到细的迭代扩写、先写首尾再填中间、连续性笔记 | 2023-03-24，已读取正文 |
| [From Idea to Published Novel: The Complete Sudowrite Workflow（Sudowrite 博客）](https://sudowrite.com/blog/sudowrite-complete-workflow/) | 英 | 方法文章 | 英文长篇小说 | 以一部 9 万词小说为例：Braindump→梗概→角色卡→大纲→逐场起草→修订出版 | 2026-06-19，厂商博客，已读取正文 |
| [A novelist with 13 endings and 22 AI readers（OpenAI Academy）](https://academy.openai.com/public/blogs/a-novelist-with-13-endings-and-22-ai-readers-2026-11-23) | 英 | 官方博客/案例 | 长篇小说 | 小说家为 13 个候选结局创建 22 个分工不同的 AI 读者/评论者来检验稿件 | 2026-11-23，已读取正文 |
| [AI写小说实操教程：用大模型搭建可控的长篇网文创作流水线（百度智能云）](https://cloud.baidu.com/article/10148716) | 中 | 技术博客 | 长篇网文 | 四层瀑布（设定→章纲任务卡→正文→审校回写）+ 世界书、RAG 历史、RAG 技法三元数据，附完整 Prompt | 2026-11-18，厂商文章，已用 curl 读取正文 |
| [AI写网文：从开书、细纲到日更正文（马良写作）](https://maliangwriter.com/web-novel-ai-writing/) | 中 | 方法文章 | 网文 | 五步流程：开书→三层大纲→按细纲写正文→改稿去 AI 味→发布更新故事档案；并提到各平台对 AI 写作的规定差异 | 厂商页面，已读取正文 |
| [一群AI合写一本小说：43万字 · 215章 · 7天完稿（知乎）](https://zhuanlan.zhihu.com/p/2103626409239376592) | 中 | 技术博客 | 长篇小说 | INKOS 多助手生产流水线拆解：调研、写作、质检、审校、结算分工，215 章、43.4 万字、7 天完稿 | 正文未能打开（知乎返回 403），内容依据搜索摘要 |
| [我用12个AI Agent搭了一条小说流水线，20章写完一本140万字的玄幻大纲（知乎）](https://zhuanlan.zhihu.com/p/2029960817785995562) | 中 | 方法文章 | 玄幻网文 | 12 个 AI 角色像编辑部一样协作：架构师定大纲→作家写初稿→场景/对话优化→审计/节奏检查等 | 正文未能打开（知乎返回 403），内容依据搜索摘要；架构细节另见简书同系列文章（未能打开） |
| [用AI写网文，不只是"帮我写一章"：这个开源项目把网文创作变成了一条完整流水线（知乎）](https://zhuanlan.zhihu.com/p/2055240629538517388) | 中 | 方法文章 | 网文 | 介绍在 Claude Code 中完成扫榜、拆文、写正文、去AI味、封面的完整流水线（Oh Story 类项目） | 正文未能打开（知乎返回 403），搜索结果标注「内容疑似 AI 生成」 |
| [短剧全流程workflow工具：10集系列从剧本到成片的链路拆解（掘金）](https://juejin.cn/post/7685682160297197620) | 中 | 技术博客 | 短剧 | 拆解 10 集短剧链路：剧本结构化→角色/场景资产→分镜预演→视频生成→配音→返工 | 2026-09-16，已读取正文 |
| [Building an AI-Assisted Screenwriting Workflow: The Professional's Guide（Greenlight Coverage）](https://glcoverage.com/blog/ai-assisted-screenwriting-workflow/) | 英 | 方法文章 | 影视剧本 | 专业编剧的六阶段 AI 辅助流程：大纲→AI 生成节拍→人工打磨对白→AI 一致性检查，并介绍 WGA 规则 | 2026-09-19，已读取正文 |
| [How to Write Long-Form Fiction with AI（Underfiction）](https://underfiction.com/blog/how-to-write-long-form-fiction-with-ai) | 英 | 方法文章 | 长篇故事 | 让 AI 故事持续五十多个场景的方法：设定有冲突诉求的人物、按场景推进、用摘要承接前文 | 已读取正文 |
