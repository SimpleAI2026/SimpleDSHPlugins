# thirdparty

本目录存放第三方**源码留档/对照副本**，用于版本留档、审计与离线复现。
可由原作者发布的 DSH 插件包，或用户明确要求 clone 的上游仓库构成。
许可证见对应目录内的 `LICENSE` / `NOTICE` 文件。

**规则：** 可按用户要求新增留档；**禁止**修改已有对照样例与留档工作树内的业务代码（不要在副本上打业务 patch）。

| 目录 | 说明 | 版本 / 修订 | 来源 | 备注 |
| --- | --- | --- | --- | --- |
| [`dsh-our-free-model/`](./dsh-our-free-model) | DSH 插件包 `@ebony-vinyl/dsh-our-free-model` | `2.8.0` | npm registry tarball | 已安装到 DSH `web` profile |
| [`motion-anything/`](./motion-anything) | nexu-io motion Studio / agentic motion layer | commit `2b780435564058d5bddf2f06e69122a3ac9c0a4c`（`main`） | `git@github.com:nexu-io/motion-anything.git` | Apache-2.0；只读参考，供 `MotionAnythingPlugin` 规划 |
| [`simplephoto/`](./simplephoto) | SimpleAI2026/SimplePhoto（**git submodule**） | pin `4743873fbd055c8f4aaa75011e46422f5e7486f5`（`main`） | `https://github.com/SimpleAI2026/SimplePhoto.git` | 允许经 `SimplePhotoPlugin/patches` **L2 可重放 patch**；勿手改工作树 |
| [`dsh-mote-media/`](./dsh-mote-media) | MuRanSea mote Media Studio（即梦式图/视频创作台） | commit `a41aa9d0da603f609a71b3fefcd81130db180f19`（`main` depth-1） | `https://github.com/MuRanSea/dsh-mote-media.git` | MIT；只读参考，供 `MyCreatorPlugin` 规划 |
| [`dsh-game-studio/`](./dsh-game-studio) | ZSeven-W DSH Game Studio（游戏生成/试玩/导出） | commit `cf71facb6fa48f3c0494aae5c1814a2853781945`（depth-1） | `https://github.com/ZSeven-W/dsh-game-studio.git` | MIT；只读参考，供 `MyCreatorPlugin` 规划 |
| [`oh-story-dsh/`](./oh-story-dsh) | zenstory-ai Oh Story DSH（小说/短剧/互动游戏/视频解说） | commit `b920a75afe434ac2e104d4da3fdfd315650e333b`（depth-1） | `https://github.com/zenstory-ai/oh-story-dsh.git` | MIT；只读参考，供 `MyCreatorPlugin` 规划 |

---

## dsh-our-free-model

- 上游仓库：<https://github.com/Ebony-Vinyl/dsh-our-free-model>（MIT）
- 获取方式：`npm pack @ebony-vinyl/dsh-our-free-model@2.8.0` 后解包
- 完整性：tarball SHA-256
  `fb48130e39d45edd562ab191272909ea42213c85317ce38fb1db045e4b505997`
  （78 个文件，约 31 MB；与本机 `web` profile 中实际加载的包逐字节一致）
- ⚠️ 作者声明：npm 上**裸名** `dsh-our-free-model` 是第三方重新打包的版本，与本仓库发布内容不一致，
  请只使用带 scope 的 `@ebony-vinyl/dsh-our-free-model`。

### 安装记录（2026-11-06，DSH 0.2.2-rc.1 / macOS 桌面版）

安装目标：纯 web profile `~/.dsh/profiles/web`（与桌面 App 使用的 `desktop` profile 相互独立）。

```sh
dsh plugin --profile web add 'dsh-our-free-model@npm:@ebony-vinyl/dsh-our-free-model@2.8.0'
```

> **为什么用 npm 别名：** 该包自带的 bundle patch 行名是裸包名 `dsh-our-free-model`，
> 而 npm 上的包名带 `@ebony-vinyl/` scope。若直接执行
> `dsh plugin --profile web add @ebony-vinyl/dsh-our-free-model@2.8.0`，启动时会报
> `ERR_MODULE_NOT_FOUND: Cannot find package 'dsh-our-free-model'`，插件无法挂载
> （`warning: 1 entry did not activate`）。
> 用 pnpm 的 `npm:` 别名把依赖装成裸名 `dsh-our-free-model`，行名即可正常解析；
> `dsh.profile.bundles` 中记录为 `dsh-our-free-model`，无需改动 profile 的 `cordis.patch.yml`。

验证方式：

```sh
dsh --profile web --no-open --port 0   # 启动后无 did not activate 警告即已加载
```

> 说明：本目录中的副本是留档用的同版本源码；profile 运行时实际加载的是 pnpm store 中
> 的同一份字节。升级时用新版 tarball 重新解包覆盖本目录，并在 profile 中重新安装。

---

## motion-anything

- 上游仓库：<https://github.com/nexu-io/motion-anything>（Apache-2.0）
- 获取方式：`git clone git@github.com:nexu-io/motion-anything.git`（用户明确要求写入本目录）
- 远端：`git@github.com:nexu-io/motion-anything.git`
- 默认分支：`main`
- 留档 HEAD：`2b780435564058d5bddf2f06e69122a3ac9c0a4c`（2026-11-17，`docs: point readers with reference clips to OpenMotion (#9)`）
- 许可证文件：[`motion-anything/LICENSE`](./motion-anything/LICENSE)
- 本地启动（只读参考，不在本目录改代码）：

```sh
cd /Volumes/my/github/SimpleDSHPlugins/thirdparty/motion-anything
node cli/bin/motion.js serve 4321
# 浏览器打开 http://127.0.0.1:4321 （README Quickstart 也曾示例 4399）
```

- 相关规划：`../docs/motion-anything-plugin-feasibility.md`、`../MotionAnythingPlugin/`、`../openspec/changes/integrate-motion-anything-plugin/`

> 本副本仅供对照与复现路径说明；**不要**在该工作树内修改业务文件或提交业务 patch。升级留档时另 clone/fetch 到新 commit 并更新本 README 的 SHA。


## simplephoto

- 上游仓库：<https://github.com/SimpleAI2026/SimplePhoto>
- 形态：**git submodule**（与 `motion-anything` 只读 clone 留档不同）
- 钉死 commit：`4743873fbd055c8f4aaa75011e46422f5e7486f5`
- L2 patch：`../SimplePhotoPlugin/patches` + `../SimplePhotoPlugin/scripts/apply-patches.sh`
- 规则：定制只经 patch 重放；不要在 submodule 工作树直接改业务文件当默认流程
- 相关：`../docs/simplephoto-plugin-feasibility.md`、`../SimplePhotoPlugin/`、`../openspec/changes/integrate-simplephoto-webmcp-plugin/`


## dsh-mote-media

- 上游仓库：<https://github.com/MuRanSea/dsh-mote-media>（MIT）
- 包名：`@local/dsh-mote-media`
- 获取方式：`git clone --depth 1 https://github.com/MuRanSea/dsh-mote-media.git`（用户明确要求写入本目录）
- 留档 HEAD：`a41aa9d0da603f609a71b3fefcd81130db180f19`（2026-10-29，`feat: 模块化创作台并支持聊天生图与独立批量生成`）
- 能力：即梦式图片/视频生成面板 + Host 工具（`mote_image` / `mote_video` / `mote_models` / `mote_media_task`）
- UI：`slots.inject('main')` 整页创作台 + `sidebar.panellist` 入口；聊天工具卡 `tool.call.toolview`
- 相关规划：`../openspec/changes/integrate-mycreator-plugin/`

> 本副本仅供对照；**不要**在该工作树内修改业务文件。

## dsh-game-studio

- 上游仓库：<https://github.com/ZSeven-W/dsh-game-studio>（MIT）
- 包名：`@zseven-w/dsh-game-studio`（`0.1.0-rc.10`）
- 获取方式：`git clone --depth 1 https://github.com/ZSeven-W/dsh-game-studio.git`
- 留档 HEAD：`cf71facb6fa48f3c0494aae5c1814a2853781945`（2026-12-11，`feat(romdeck): add game_studio_submit_romdeck...`）
- 能力：一句话生成 2D/3D 小游戏、侧栏试玩、AI 美术换装、导出 HTML / 微信小游戏 / GitHub Pages
- UI：右侧栏 `sidebarRight` / `sidebar.right.pane.tab`（对话旁预览，不替代聊天主区）
- 相关规划：`../openspec/changes/integrate-mycreator-plugin/`

> 本副本仅供对照；**不要**在该工作树内修改业务文件。

## oh-story-dsh

- 上游仓库：<https://github.com/zenstory-ai/oh-story-dsh>（MIT）
- 插件包：`@oh-story/dsh`（`0.1.32`，位于 `packages/dsh-plugin`）
- 获取方式：`git clone --depth 1 https://github.com/zenstory-ai/oh-story-dsh.git`
- 留档 HEAD：`b920a75afe434ac2e104d4da3fdfd315650e333b`（2026-12-08，`release: prepare v0.1.32...`）
- 能力：小说、短剧、互动游戏、视频解说四类创作工作台 + Skills/知识包
- UI：`shell.overlay` + `conversation.session` / `conversation.hero.frame`；工作台与原生 Chat 可并排或收起
- 相关规划：`../openspec/changes/integrate-mycreator-plugin/`

> 本副本仅供对照；**不要**在该工作树内修改业务文件。

---

## 视频创作案例库留档（2026-12-15 新增）

用户要求在 MyCreatorPlugin「灵感」中增加视频创作案例库，并从 GitHub、Hugging Face 等平台收集视频提示词 / 案例库。以下留档均为只读对照副本，不要修改其中内容。GitHub 仓库使用 `git clone --depth 1`；Hugging Face 数据集只下载元数据文件。是否接入灵感见 `../docs/inspiration-case-libraries.md`。

| 目录 | 来源 | 留档版本 | Stars（2026-12-15） | 许可证 | 灵感接入 |
| --- | --- | --- | --- | --- | --- |
| [`GokuScraper-seedance-2-prompts-datasets/`](./GokuScraper-seedance-2-prompts-datasets) | https://huggingface.co/datasets/GokuScraper/seedance-2-prompts-datasets | revision `66dacc5fd21062f9e078a6099b2ac817616a0717`（下载 README.md、metadata.jsonl、.gitattributes，未下载视频） | HF likes 51 | CC BY 4.0 | 已接入 videos |
| [`awesome-ai-video-prompts/`](./awesome-ai-video-prompts) | `git@github.com:ofoxai/awesome-ai-video-prompts.git` | `2dde84092283734d21bed71d1c6468c4cc944a2a` | 7 | CC0-1.0 | 已接入 videos |
| [`awesome-seedance-2-prompts/`](./awesome-seedance-2-prompts) | `git@github.com:YouMind-OpenLab/awesome-seedance-2-prompts.git` | `8aa48d2fa229d2e660848a078ac91a95b14a1548` | 2,293 | CC BY 4.0 | 已接入 videos |
| [`awesome-grok-imagine-prompts/`](./awesome-grok-imagine-prompts) | `git@github.com:YouMind-OpenLab/awesome-grok-imagine-prompts.git` | `7fa1dac9438cd511af0b61d9ca3bf4bbc5df4823` | 63 | CC BY 4.0 | 已接入 videos |
| [`awesome-ad-video-prompts/`](./awesome-ad-video-prompts) | `git@github.com:LichAmnesia/awesome-ad-video-prompts.git` | `ac5b61177a81343e958f63212c4df7f25dc4c265` | 86 | CC BY 4.0 | 已接入 videos |
| [`awesome-seedance-2-5-prompts/`](./awesome-seedance-2-5-prompts) | `git@github.com:kinovi-ai/awesome-seedance-2-5-prompts.git` | `f5c2a69c23034cb3bdfd948f4c70648bab434637` | 50 | MIT | 已接入 videos |
| [`awesome-seedance/`](./awesome-seedance) | `git@github.com:ZeroLu/awesome-seedance.git` | `e6b3bb795224e991a28490c9e590b4e331b82128` | 2,922 | MIT | 未接入：缺少图片封面 |
| [`LearnPrompt-awesome-seedance/`](./LearnPrompt-awesome-seedance) | `git@github.com:LearnPrompt/awesome-seedance.git` | `0b6058ded794b5309b922ec2d8200a93971d2023` | 2,851 | 代码 MIT；提示词归原作者 | 未接入：再分发许可不清 |
| [`awesome-video-prompts/`](./awesome-video-prompts) | `git@github.com:songguoxs/awesome-video-prompts.git` | `f519d7c69990ee11ec20a069ae453633252a6a49` | 604 | 未发现 LICENSE | 未接入：无许可证且缺少图片封面 |
| [`h3-prompt-journal/`](./h3-prompt-journal) | `git@github.com:LoveRain1997/h3-prompt-journal.git` | `c65175ac4cf4d55947e002839ac4cfa088bb705a` | 608 | MIT | 未接入：案例日记形式 |
| [`lanshu-awesome-ai-video-kit/`](./lanshu-awesome-ai-video-kit) | `git@github.com:cclank/lanshu-awesome-ai-video-kit.git` | `f4c1bbd09800a0002a169465d14060e3b6a88f1e` | 480 | MIT | 未接入：没有示例图或封面 |
| [`awesome-seedance-2.5-prompts-skills/`](./awesome-seedance-2.5-prompts-skills) | `git@github.com:AtlasCloudAI/awesome-seedance-2.5-prompts-skills.git` | `7c04ae344c15198ff2fbdb7aa867de410c8204b6` | 290 | CC BY 4.0 | 未接入：多数案例只有视频预览 |
| [`awesome-minimax-h3-prompts/`](./awesome-minimax-h3-prompts) | `git@github.com:BeatAPI/awesome-minimax-h3-prompts.git` | `9ab2729f8ed63a5e346187a7d18dca4759ae66ad` | 231 | 文档 CC BY 4.0；第三方提示词不重新授权 | 未接入：再分发许可不清 |
| [`awesome-MiniMax-H3-cases/`](./awesome-MiniMax-H3-cases) | `git@github.com:SkyNotSilent/awesome-MiniMax-H3-cases.git` | `b67711725fd1d77772ab6954c32eb539b3b31e5f` | 224 | MIT 仅覆盖代码与文档 | 未接入：第三方权利保留，多数无完整提示词 |
| [`awesome_sora2_prompt/`](./awesome_sora2_prompt) | `git@github.com:zhangchenchen/awesome_sora2_prompt.git` | `9e797e75506d384f96c75e94527b06a001bcf1e4` | 222 | MIT | 未接入：缺少示例图或封面 |
| [`awesome-seedance-2.5-prompts/`](./awesome-seedance-2.5-prompts) | `git@github.com:Evolink-AI/awesome-seedance-2.5-prompts.git` | `899155e114711e541b3ff69c54ab318d05300606` | 194 | 许可证不清（LICENSE 与 README 矛盾） | 未接入：许可证不清 |
| [`awesome-veo3-videos/`](./awesome-veo3-videos) | `git@github.com:jax-explorer/awesome-veo3-videos.git` | `20b84c07fa46ecb15c158e1174fba820281815a0` | 120 | 未发现 LICENSE | 未接入：无许可证且缺少图片封面 |
| [`xianyu110-awesome-minimax-h3-prompts/`](./xianyu110-awesome-minimax-h3-prompts) | `git@github.com:xianyu110/awesome-minimax-h3-prompts.git` | `cd5168c0a4ddf3536e7b74c15d3641e7724beed0` | 77 | MIT 不覆盖作者原创提示词 | 未接入：混合授权 |
| [`Awesome-Veo3-Prompts/`](./Awesome-Veo3-Prompts) | `git@github.com:liu-kaining/Awesome-Veo3-Prompts.git` | `366773db63827e07a09386a86fd0bbc9fd08eb39` | 77 | MIT | 未接入：缺少示例图或封面 |
| [`awesome-seedance-prompts/`](./awesome-seedance-prompts) | `git@github.com:HuyLe82US/awesome-seedance-prompts.git` | `80692bb19aaf1c8a1eef9c22e882a959b953d461` | 75 | MIT（README 徽章写 CC BY 4.0） | 未接入：缺少图片封面 |
| [`awesome-tiktok-shop-video-prompts/`](./awesome-tiktok-shop-video-prompts) | `git@github.com:Clipcat-ai/awesome-tiktok-shop-video-prompts.git` | `6afd5abb040768c7cb41a70b835bb0711971941e` | 15 | CC BY 4.0 | 未接入：缺少预览图 |

另：[`awesome-image-video-prompts/`](./awesome-image-video-prompts)（ai-boost，GPL-3.0）在上次图像案例库调研时已留档，本次未改动，视频部分同样不接入。

---

## AI 写作项目留档（2026-12-16 新增）

用户要求把 AI 批量写作小说 / 剧本项目列表中 GitHub Stars 严格大于 1000 的项目放到 `thirdparty`。以下留档均为只读对照副本，不要修改其中内容。获取方式为 `git clone --depth 1`，并设置 `GIT_LFS_SKIP_SMUDGE=1`。项目介绍与完整表格见 `../docs/ai-novel-writing-projects.md` 与 `../docs/ai-novel-writing-projects.csv`。

| 目录 | 来源 | 留档版本 | Stars（2026-12-16） | 许可证 | 备注 |
| --- | --- | --- | --- | --- | --- |
| [`Toonflow-app/`](./Toonflow-app) | `git@github.com:HBAI-Ltd/Toonflow-app.git` | `4c38a988cf15864603b322baa1cf23be2e4f1bad` | 24,618 | MIT |  |
| [`huobao-drama/`](./huobao-drama) | `git@github.com:chatfire-AI/huobao-drama.git` | `07e748a7b2b27365491d572472704c491585524c` | 18,476 | CC BY-NC-SA 4.0（非商业） |  |
| [`inkos/`](./inkos) | `git@github.com:Narcooo/inkos.git` | `9a46f831a14d9b1e18dfa88ad578b26a6f395241` | 11,774 | AGPL-3.0 |  |
| [`oh-story-claudecode/`](./oh-story-claudecode) | `git@github.com:zenstory-ai/oh-story-claudecode.git` | `0a4ad741645db4bbb3de5ca6a0c5696894d97501` | 9,472 | MIT | 其 0.13.2 技能此前已打包在 `oh-story-dsh/packages/knowledge/oh-story` |
| [`webnovel-writer/`](./webnovel-writer) | `git@github.com:lingfengQAQ/webnovel-writer.git` | `d7ec8037e2d7d048f4c2dcba0ad13cc10590371d` | 8,216 | GPL-3.0 |  |
| [`shuohao-skills/`](./shuohao-skills) | `git@github.com:eternityspring/shuohao-skills.git` | `d40251d278d60b0e88c812685fb005e835334125` | 7,747 | Apache-2.0 |  |
| [`chinese-novelist-skill/`](./chinese-novelist-skill) | `git@github.com:PenglongHuang/chinese-novelist-skill.git` | `15b6100ceb38b0cda3c0b8fc8934fa68da520cc7` | 6,430 | MIT |  |
| [`drama-skills/`](./drama-skills) | `git@github.com:zenstory-ai/drama-skills.git` | `ee32e7be411934297ccdae0c3f28d590b8f7881a` | 5,863 | MIT | 其技能此前已打包在 `oh-story-dsh/packages/knowledge/drama` |
| [`AI-Novel-Writing-Assistant/`](./AI-Novel-Writing-Assistant) | `git@github.com:ExplosiveCoderflome/AI-Novel-Writing-Assistant.git` | `9b0f796116d3b55440ac4d4403a5f47066e81b78` | 3,722 | AGPL-3.0 |  |
| [`Pagekin/`](./Pagekin) | `git@github.com:EthanYoQ/Pagekin.git` | `6fe498679ad335864eb312e4b40fadf8bd306b79` | 3,353 | GPL-3.0 |  |
| [`Seedance2-Storyboard-Generator/`](./Seedance2-Storyboard-Generator) | `git@github.com:liangdabiao/Seedance2-Storyboard-Generator.git` | `ab54d2ef4294bdb75cb353abbb56f7b22e31a376` | 3,084 | 未发现 LICENSE |  |
| [`LocalMiniDrama/`](./LocalMiniDrama) | `git@github.com:xuanyustudio/LocalMiniDrama.git` | `41f1b6efc8d99d44a487ee02852cebf8c41a4428` | 2,691 | MIT | 4 个 LFS 文件仅保留指针 |
| [`BigBanana-AI-Director/`](./BigBanana-AI-Director) | `git@github.com:shuyu-labs/BigBanana-AI-Director.git` | `6770a5f204be250b3ceff7028755f1dc576ed181` | 2,521 | BigBanana Community License 1.0（源码可见；README 徽章写 CC BY-NC-SA 4.0） |  |
| [`screenwriting-skills/`](./screenwriting-skills) | `git@github.com:jtydhr88/screenwriting-skills.git` | `81110874ee98d4415f86efb8310e06b0e778e2d9` | 2,353 | MIT |  |
| [`autonovel/`](./autonovel) | `git@github.com:NousResearch/autonovel.git` | `d165f267a0ffd34f3b0a70a8a72ac38cb8e4a542` | 1,736 | 未发现 LICENSE |  |
| [`OpenFic/`](./OpenFic) | `git@github.com:syrizelink/OpenFic.git` | `f86e677c3c459999689da39535ecea8c925b14c9` | 1,343 | Apache-2.0 |  |
| [`NovelForge/`](./NovelForge) | `git@github.com:RhythmicWave/NovelForge.git` | `a485814411546b3980df0a1696a0fb6a043d56ce` | 1,308 | AGPL-3.0 |  |
| [`reveric/`](./reveric) | `git@github.com:looplj/reveric.git` | `d7d37832a7cc76c7c9d3add38bae62f333014ba5` | 1,191 | Reveric Source Available License 1.0（源码可用，非 OSI 开源） | 默认分支 `unstable` |
| [`dramatron/`](./dramatron) | `git@github.com:google-deepmind/dramatron.git` | `2e7c36afadacf8321b77a468940024371b7a8c7a` | 1,158 | Apache-2.0 |  |
| [`terminal-velocity/`](./terminal-velocity) | `git@github.com:mind-protocol/terminal-velocity.git` | `d62248be80fd64ad2f5c40c0602cc6c9fcd30a7b` | 1,112 | 未发现 LICENSE 文件（README 声明 MIT） |  |
| [`denova/`](./denova) | `git@github.com:alfredxw/denova.git` | `ef43570ddfaa0d91d24fe9d0c48cf57cfee14e6b` | 1,094 | Apache-2.0 |  |
| [`storyforge/`](./storyforge) | `git@github.com:yuanbw2025/storyforge.git` | `9f29cf2256809c31bcc2c4f18c1712f83bf4666b` | 1,094 | MIT | 浅克隆后约 2.8 GB（含测试数据与展示媒体） |

另：`oh-story-dsh/`（zenstory-ai/oh-story-dsh，MIT）此前已留档，Stars 907，本次未改动。
