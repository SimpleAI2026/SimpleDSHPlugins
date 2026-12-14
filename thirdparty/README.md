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
