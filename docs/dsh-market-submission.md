# DSH 市场投稿文档

对象：公开仓库 [SimpleAI2026/SimpleDSHPlugins](https://github.com/SimpleAI2026/SimpleDSHPlugins) 里的两个插件。

- `MyCreatorPlugin/`，包名 `dsh-mycreator-plugin`，版本 0.17.2（弹窗焦点行为改用仓库公共代码；适配 DSH 0.4.0-rc.1；新增生成结果自动保存：默认开启，可在「作品保存」设置开关与目录，Host 后台保存、重启恢复；已保存作品隐藏「保存到本地」；界面一致性与移除外观控件；灵感搜索区去除外框、灵感提示词改为换行展示；小说新增 12 个剧本模板：短剧 15–30 秒、长剧 5 分钟、电影与好莱坞约 10 分钟分集，含好莱坞与儿童细分类型及剧本时长估算；修复小说空间主目录绑定误判导致的创建失败与目录重叠残留，新增选目录即时预检、未完成创建安全清理、模板未完成原值续作/放弃重建；小说作品卡删除改为与图片/视频一致的 × 徽标与确认弹窗）
- `Star500Plugin/`，包名 `dsh-star500-plugin`，当前待发布版本 0.6.0（精选插件卡片底部新增 tag 尺寸「使用提示词／安装」操作行并保留原底栏；Skill 市场新增本地提示词复制与 Agent 安装提示词「安装」入口，不直接安装或显示已安装；弹窗与分段控件等改用仓库公共界面代码，外观不变，模型详情弹窗补齐焦点限制；Skill 与 MCP 市场各有 100 个主题标签；统一三市场视觉层级、焦点与触屏可达性，区分安装取消/未执行状态并补齐复制失败反馈；新增离线四源加权综合模型排行与 ECharts 图表，修复模型排行居中布局与纵向滚动，美化筛选下拉框外观与窄屏对齐）

整理日期：2026-12-15（北京时间）。调研时的提交是 `de62018c516b09180e20b71652259ef61baa7394`。

本文记录各市场怎么投稿、现在能不能投，以及每个市场要先补什么。

## 本次投稿结果

2026-12-15（北京时间）按「将能投的都投了」处理。没有改本仓库的 LICENSE、`repository` 字段、`"private": true` 或 README 授权声明，也没有提交本文。

已提交、仍在等待审核：

| 市场 | 提交 | 状态 |
|---|---|---|
| awesome-dsh-plugin | [PR #23183](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23183) | 已打开。检查 `check` 仍在进行 |
| 1024 Store，MyCreatorPlugin | [PR #1227](https://github.com/imsai-sh/awesome-deepseek-harness-plugins/pull/1227) | 已打开。Codex 审查完成，没有发现问题 |
| 1024 Store，Star500Plugin | [PR #1228](https://github.com/imsai-sh/awesome-deepseek-harness-plugins/pull/1228) | 已打开。Codex 审查完成，没有发现问题 |
| dshworks/awesome-dsh-plugins | [PR #289](https://github.com/dshworks/awesome-dsh-plugins/pull/289) | 已打开。检查 `check` 已通过 |
| 2BingLing/dsh-market | [Issue #521](https://github.com/2BingLing/dsh-market/issues/521) | 已打开。机器人回复说会进入每日收录管道 |
| like-study1/Oh-My-DSH | [Issue #58](https://github.com/like-study1/Oh-My-DSH/issues/58) | 已打开 |
| beancookie/awesome-dsh-plugin | [PR #352](https://github.com/beancookie/awesome-dsh-plugin/pull/352) | 已打开。两个子目录各一行 |
| Dominic789654/awesome-deepseek-harness | [PR #929](https://github.com/Dominic789654/awesome-deepseek-harness/pull/929) | 已打开。`check` 和 `validate` 已通过。条目里写明 MIT |
| 0xsline/awesome-deepseek-harness | [PR #939](https://github.com/0xsline/awesome-deepseek-harness/pull/939) | 已打开。两个子目录各一行 |
| Alex-Yanggg/awesome-DSH-plugin | [PR #218](https://github.com/Alex-Yanggg/awesome-DSH-plugin/pull/218) | 已打开。两个子目录各一条 |
| kejixiaoliang/awesome-dsh-plugins | [PR #288](https://github.com/kejixiaoliang/awesome-dsh-plugins/pull/288) | 已打开。按 monorepo 只加一条，PR 说明写明 MIT |
| fendouai/awesome-deepseek-harness | [PR #152](https://github.com/fendouai/awesome-deepseek-harness/pull/152) | 已打开。按仓库根地址只加一条，描述两个子目录 |

这次没有提交：

| 市场 | 原因 |
|---|---|
| polang233/dsh-plugin-index | 根目录和 `Star500Plugin` 没有 LICENSE 文件，两个 `package.json` 也没有 `repository` 字段 |
| losebird/dsh-plugin-market | 按仓库去重，两个插件只能上一个。还没有选定上哪一个 |
| dsh-plugin-hub（dsh-plugin.org） | 根目录 README 没有收录授权声明，根目录也没有 `package.json` |
| dsh.pub、dsh-hub.cc、LivXue/dsh-plugin-shop | 要求插件在仓库根目录 |
| dsh.so | GitHub 显示本仓库没有许可证 |
| cordis.run | 两个包都没有发布到 npm |
| walkinglabs/awesome-deepseek-harness-plugins | 不收许可不清的仓库。GitHub 目前识别不到许可证 |
| awesome-deepseekharness/awesome-deepseek-harness | 要求公开仓库带 LICENSE 文件 |
| DSH Marketplace 精选列表 | 本地 `npm test` 失败：`Plugin not found in marketplace: SimpleAI2026/SimpleDSHPlugins#MyCreatorPlugin`。没有开 PR |
| DSH Marketplace 提交表单 | 检查接口能读到仓库，且尚未收录。提交接口两次超时，第三次返回 HTTP 500，没有成功回执 |
| dshpacks | 补充方式是发邮件，没有发送 |
| bruc3van/awesome-dsh-plugin-pro | 作者自荐要求 Star 超过 10。当前是 1 |


## 仓库现状

| 项目 | 现状 |
|---|---|
| 可见性 | 公开 |
| topic | 已有 `dsh-plugin`，以及 `dsh`、`dsh-plugins`、`deepseek-harness` 等 |
| 创建时间 | 2026-11-07，已超过 1 天 |
| 根目录 `package.json` | 没有 |
| 许可证 | 根目录没有 LICENSE，GitHub 显示无许可证。`MyCreatorPlugin/LICENSE` 是 MIT。`Star500Plugin` 没有 LICENSE 文件，但它的 `package.json` 写了 `"license": "MIT"` |
| 两个插件的 `package.json` | 都声明了 `dsh.bundle.patch`。都写了 `"private": true`。都没有 `repository` 字段 |
| npm | 两个包都没有发布。`"private": true` 会阻止发布 |
| 安装方式 | `dsh plugin --profile web add github:SimpleAI2026/SimpleDSHPlugins#path:/MyCreatorPlugin`，Star500 同理换成 `Star500Plugin` |

## 建议顺序

1. 先投支持子目录、现在就能投的目录：awesome-dsh-plugin、1024 Store、dshworks/awesome-dsh-plugins。
2. 再补许可证和 `repository` 字段，然后投 polang233/dsh-plugin-index，以及要求许可证的人工精选列表。
3. 只认仓库根目录、或按仓库去重的市场，要先决定是拆成独立仓库，还是接受只上架一个插件。
4. 要求 npm 的市场，要先去掉 `"private": true` 并发布两个包。

补文件会改本仓库，需要单独确认后再做。对外提 PR、开 Issue、填表或发邮件，也要单独确认。

## 可以直接投稿，并且支持子目录

### 1. awesome-dsh-plugin

- 地址：[awesome-dsh-plugin/awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin)
- 贡献指南：[contributing.md](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/contributing.md)
- 怎么投：提 PR。每个插件在 `data/plugins/` 下新增一个 YAML。子目录文件名是 `owner__repo--子目录.yml`。一个 PR 最多 3 条，所以两个插件放在同一个 PR。不要手改生成的 README，不要在 YAML 里写注释。
- 覆盖范围：dsh-market（https://dshmarket.com）的列表来自这里，投这里就覆盖了 dsh-market，不要再向 dsh-market 仓库提交条目。
- 要求：插件的 `package.json` 声明 `dsh.bundle`；仓库创建满 1 天；建议有 `dsh-plugin` topic；`description.en` 必填、单行、以句号结尾。图标只接受 GitHub 上的位图，SVG 不行。
- 现在能不能投：能。仓库公开，已有 `dsh-plugin` topic，两个子目录都声明了 `dsh.bundle`。
- 需要留意：CI 说明写的是从根目录，或 `packages/`、`plugins/`、`apps/` 子包读取 `dsh.bundle`。这两个插件在仓库根下的 `MyCreatorPlugin/` 和 `Star500Plugin/`，不一定会被拒，但要以 CI 结果为准。
- 发布状态：已开出 [PR #23183](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23183)，仍在等待审核。检查 `check` 仍在进行。

`data/plugins/SimpleAI2026__SimpleDSHPlugins--MyCreatorPlugin.yml`

```yaml
url: https://github.com/SimpleAI2026/SimpleDSHPlugins/tree/main/MyCreatorPlugin
name: SimpleAI2026/SimpleDSHPlugins#MyCreatorPlugin
category: vision
description:
  en: Creator workbench for DeepSeek Harness covering image, video, inspiration, game, and novel modes.
  zh: DeepSeek Harness 创作工作台，覆盖图片、视频、灵感、游戏和小说模式。
```

`data/plugins/SimpleAI2026__SimpleDSHPlugins--Star500Plugin.yml`

```yaml
url: https://github.com/SimpleAI2026/SimpleDSHPlugins/tree/main/Star500Plugin
name: SimpleAI2026/SimpleDSHPlugins#Star500Plugin
category: market
description:
  en: Curated plugin market that lists DeepSeek Harness plugins with more than 500 GitHub stars.
  zh: 精选插件市场，列出 GitHub Stars 大于 500 的 DeepSeek Harness 插件。
```

怎么发布：等这个 PR 的检查和维护者评审。如果 CI 因为子目录不在 `packages/`、`plugins/`、`apps/` 下而找不到 `dsh.bundle`，再决定是否调整目录。检查失败时在同一分支推修复，不必重开 PR。

### 2. imsai-sh/awesome-deepseek-harness-plugins（1024 Store）

- 地址：[imsai-sh/awesome-deepseek-harness-plugins](https://github.com/imsai-sh/awesome-deepseek-harness-plugins)，站点 https://deepseek1024.com
- 怎么投：提 PR，新增一个 `catalog/plugins/<id 各段小写、以 -- 连接>.json`。一个 PR 只能加一个插件，所以要两个 PR。只新增一条的非草稿 PR，通过静态检查后可以自动合并。
- 子目录：支持。`id` 写成 `owner/repo/子目录`，清单必须正好在 `<子目录>/package.json`。
- 要求：声明 `dsh.bundle.patch`，并且 patch 文件已提交。建议打 `dsh-plugin` topic。商店的一键安装走 npm；没发 npm 的插件仍可收录，只是只能浏览。
- 现在能不能投：能。分类里没有 `vision` 和 `market`，草稿把两个都暂填为 `tools`。
- 发布状态：已提交。MyCreatorPlugin 是 [PR #1227](https://github.com/imsai-sh/awesome-deepseek-harness-plugins/pull/1227)，Star500Plugin 是 [PR #1228](https://github.com/imsai-sh/awesome-deepseek-harness-plugins/pull/1228)。两个 PR 都还开着，Codex 审查完成且没有发现问题。

`catalog/plugins/simpleai2026--simpledshplugins--mycreatorplugin.json`

```json
{
  "$schema": "../schema/plugin.schema.json",
  "id": "SimpleAI2026/SimpleDSHPlugins/MyCreatorPlugin",
  "name": "MyCreatorPlugin",
  "repository": "https://github.com/SimpleAI2026/SimpleDSHPlugins",
  "category": "tools",
  "description": {
    "en": "Creator workbench that replaces the chat area with image, video, inspiration, game, and novel modes, with configurable provider channels and built-in prompt libraries.",
    "zh": "创作工作台，用图片、视频、灵感、游戏和小说五种模式替代聊天主区，可配置服务商渠道，内置 Prompt 案例库。"
  },
  "added": "2026-12-15"
}
```

`catalog/plugins/simpleai2026--simpledshplugins--star500plugin.json`

```json
{
  "$schema": "../schema/plugin.schema.json",
  "id": "SimpleAI2026/SimpleDSHPlugins/Star500Plugin",
  "name": "Star500Plugin",
  "repository": "https://github.com/SimpleAI2026/SimpleDSHPlugins",
  "category": "tools",
  "description": {
    "en": "Curated plugin market panel that lists DeepSeek Harness plugins with more than 500 GitHub Stars, with category filters, search, a detail dialog, and install.",
    "zh": "「精选插件」面板，列出 GitHub Stars 大于 500 的 DeepSeek Harness 插件，支持分类筛选、搜索、详情弹窗和安装。"
  },
  "added": "2026-12-15"
}
```

怎么发布：从 fork 各开一个 PR，每个 PR 只加上面一个 JSON。如果希望商店能一键安装，还要发布 npm，做法见下面 cordis.run 一节。只求被收录的话，现在就可以投。

### 3. dshworks/awesome-dsh-plugins

- 地址：[dshworks/awesome-dsh-plugins](https://github.com/dshworks/awesome-dsh-plugins)
- 怎么投：提 PR，往 `data/plugins.json` 的 plugins 数组加条目，然后运行 `node scripts/validate.mjs` 和 `node scripts/render.mjs`。
- 子目录：支持，条目用 `path` 写子目录。
- 要求：有真实安装路径，例如 `dsh.bundle`；描述要符合实际功能。
- 现在能不能投：能。草稿加入本地副本后 `validate.mjs` 通过。`verifiedAgainst` 暂填 `0.3.0-rc.2`，`status` 填 `unverified`。提交前应确认实际测过的 DSH 版本。
- 发布状态：已开出 [PR #289](https://github.com/dshworks/awesome-dsh-plugins/pull/289)，仍在等待审核。检查 `check` 已通过。

```json
[
  {
    "name": "dsh-mycreator-plugin",
    "repo": "SimpleAI2026/SimpleDSHPlugins",
    "path": "MyCreatorPlugin",
    "description": "Creator workbench for DeepSeek Harness with image, video, inspiration, game, and novel modes.",
    "category": "bundle",
    "tags": ["vision", "capabilities"],
    "added": "2026-12-15",
    "lastVerified": "2026-12-15",
    "verifiedAgainst": "0.3.0-rc.2",
    "status": "unverified"
  },
  {
    "name": "dsh-star500-plugin",
    "repo": "SimpleAI2026/SimpleDSHPlugins",
    "path": "Star500Plugin",
    "description": "Curated plugin market listing DeepSeek Harness plugins with more than 500 GitHub Stars.",
    "category": "bundle",
    "tags": ["marketplace", "ui"],
    "added": "2026-12-15",
    "lastVerified": "2026-12-15",
    "verifiedAgainst": "0.3.0-rc.2",
    "status": "unverified"
  }
]
```

怎么发布：一个 PR 加入这两条，带上校验和重新生成后的列表文件。提交前把 `added`、`lastVerified` 改成实际提交日期，并核对 `verifiedAgainst`。

### 4. polang233/dsh-plugin-index

- 地址：[polang233/dsh-plugin-index](https://github.com/polang233/dsh-plugin-index)，站点 https://dshopen.org
- 怎么投：用 [Issue 模板](https://github.com/polang233/dsh-plugin-index/issues/new?template=plugin-add.yml)，每个插件一个 Issue。
- 子目录：支持，模板要求注明子目录和相对路径。
- 要求：公开的 npm 版本，或固定的 GitHub 提交（仓库、版本号、40 位 SHA）。要有 `dsh.bundle.patch` 和公开源码。还要求明确的许可证，包括 license 字段和仓库里的 LICENSE 文件。缺少许可证或 `repository` 字段是常见退回原因。
- 现在能不能投：还不宜投。仓库根目录和 `Star500Plugin` 都没有 LICENSE 文件。两个 `package.json` 都没有 `repository` 字段。
- 发布状态：未提交。上述许可证文件和 `repository` 字段仍然缺失。

怎么发布：

1. 在仓库根目录加 MIT LICENSE，让 GitHub 能识别许可证。
2. 在 `Star500Plugin/` 加 MIT LICENSE。
3. 给两个 `package.json` 加上 `repository`，并写明子目录。
4. 推送后再开两个 Issue，固定提交填当时的 40 位 SHA。

MyCreator 的 Issue 草稿：

标题：`[plugin-add] dsh-mycreator-plugin`

- 插件地址：https://github.com/SimpleAI2026/SimpleDSHPlugins/tree/main/MyCreatorPlugin
- 子目录：`MyCreatorPlugin`
- 固定提交：调研时为 `de62018c516b09180e20b71652259ef61baa7394`，提交时改成当时的 HEAD
- 版本：0.17.2，未发布 npm
- 简短说明：DeepSeek Harness 创作工作台，提供灵感、图片、视频、小说和游戏五种模式，可配置服务商渠道，内置 Prompt 案例库。
- 补充：engines.dsh `>=0.2.0-0 <0.5.0-0`；许可证 MIT（`MyCreatorPlugin/LICENSE`）

Star500 的 Issue 草稿：

标题：`[plugin-add] dsh-star500-plugin`

- 插件地址：https://github.com/SimpleAI2026/SimpleDSHPlugins/tree/main/Star500Plugin
- 子目录：`Star500Plugin`
- 固定提交：提交前填入实际包含 Star500 0.3.0（含 Skill 市场和 MCP 市场）的 40 位 SHA；此前调研提交不对应此版本
- 版本：0.3.0，未发布 npm
- 简短说明：「精选插件」面板列出 GitHub Stars 大于 500 的 DeepSeek Harness 插件，支持筛选、搜索、详情和安装；只读的「Skill 市场」和「MCP 市场」分别展示 Stars 大于 1,000 的热门 Skill 与 MCP 仓库，各自支持 100 个主题标签筛选，并保留原始 GitHub Tags。
- 补充：engines.dsh `>=0.2.0-0 <0.5.0-0`；`package.json` 声明 MIT，但目录里目前没有 LICENSE 文件

## 有阻碍的市场

### 5. losebird/dsh-plugin-market

- 地址：[losebird/dsh-plugin-market](https://github.com/losebird/dsh-plugin-market)，站点 https://www.dsh-plugin.shop
- 怎么投：提 PR，新增 `registry/curated/<id>.json`。它也会按 topic 自动采集。
- 阻碍：按仓库去重。两个子目录不能同时上架。本地把两个草稿一起放进去时，校验报错说它们指向同一个仓库。单独放任意一个都通过。
- 安装：`github:` 形式的 spec 可以通过校验用于展示，但一键安装要用 npm 包名或 Release 附件。本仓库没有 Release，也没有发 npm。
- 发布状态：未提交。两个插件只能上一个，还没有选定上哪一个。

怎么发布：先二选一。如果两个都要上架，需要把其中一个插件放到独立仓库，或者等对方改为按子目录区分。若还要一键安装，再发布 npm，或给对应版本做 Release tgz。

MyCreator 草稿：

```json
{
  "id": "dsh-mycreator-plugin",
  "name": "MyCreator 创作工作台",
  "type": "bundle",
  "repo": "SimpleAI2026/SimpleDSHPlugins",
  "spec": "github:SimpleAI2026/SimpleDSHPlugins#path:/MyCreatorPlugin",
  "description": "创作工作台，提供灵感、图片、视频、小说和游戏五种模式，可配置服务商渠道，内置 Prompt 案例库。",
  "category": "tools",
  "tags": ["creator", "image", "video", "novel", "game"],
  "license": "MIT",
  "author": { "name": "SimpleAI2026", "url": "https://github.com/SimpleAI2026" }
}
```

Star500 草稿：

```json
{
  "id": "dsh-star500-plugin",
  "name": "精选插件 Star500",
  "type": "bundle",
  "repo": "SimpleAI2026/SimpleDSHPlugins",
  "spec": "github:SimpleAI2026/SimpleDSHPlugins#path:/Star500Plugin",
  "description": "「精选插件」面板列出 GitHub Stars 大于 500 的 DSH 插件；只读的「Skill 市场」和「MCP 市场」分别列出 Stars 大于 1,000 的 Skill 与 MCP 仓库，各有 100 个主题标签。",
  "category": "market",
  "tags": ["plugin-market", "curated"],
  "license": "MIT",
  "author": { "name": "SimpleAI2026", "url": "https://github.com/SimpleAI2026" }
}
```

### 6. dsh-plugin-hub（dsh-plugin.org）

- 地址：https://dsh-plugin.org/zh/submit
- 怎么投：公开仓库打上 `dsh-plugin` topic 后可被自动发现；也可以按模板到该仓库开 Issue。
- 阻碍：README 必须包含这句声明：`本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。` 另外要求仓库根目录有 `package.json`，缺少时无法通过自动扫描。
- 现状：根目录 README 已有安装命令，但没有这句声明。根目录没有 `package.json`。
- 发布状态：未提交。缺少授权声明和根目录 `package.json`，这次没有改仓库。

怎么发布：

1. 在根目录 README 加入上述授权声明。
2. 决定根目录 `package.json` 怎么放。这个仓库是集合，根目录本身不是插件。不要为了过扫描而把根目录伪装成其中一个插件。如果加一个只描述集合、不声明 `dsh.bundle` 的根 `package.json`，仍可能过不了它的 bundle 检查。更稳的办法是把两个插件分别放到各自仓库的根目录，再分别投稿。
3. 条件满足后，再开提交 Issue。

Issue 草稿：

标题：`[插件提交] SimpleAI2026/SimpleDSHPlugins — DSH 插件集合：MyCreator 创作工作台与 Star500 精选插件`

```
### 仓库地址
https://github.com/SimpleAI2026/SimpleDSHPlugins

### 收录声明（必须）
本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

### 一句话价值
一个仓库提供两个 DSH 插件：MyCreator 创作工作台（图片、视频、灵感、游戏、小说）和 Star500「精选插件」面板（列出 GitHub Stars 大于 500 的 DSH 插件，并提供 GitHub Stars 大于 1,000 的只读 Skill 仓库榜单）。

### 安装命令
dsh plugin --profile web add github:SimpleAI2026/SimpleDSHPlugins#path:/MyCreatorPlugin
dsh plugin --profile web add github:SimpleAI2026/SimpleDSHPlugins#path:/Star500Plugin

### 兼容与运行要求
Node.js >= 22；MyCreatorPlugin engines.dsh >=0.2.0-0 <0.5.0-0，Star500Plugin engines.dsh >=0.2.0-0 <0.5.0-0

### 许可证
MIT（MyCreatorPlugin/LICENSE；Star500Plugin 在 package.json 中声明 MIT）

### 补充说明
插件位于子目录，仓库根目录没有 package.json。MyCreatorPlugin 从 GitHub 安装时需要在 profile 的 pnpm-workspace.yaml 中允许 allowBuilds。
```

### 7. dsh.pub、dsh-hub.cc、LivXue/dsh-plugin-shop

这三个都要求可安装的插件位于仓库根目录，或读取根目录的 `package.json`。

- 发布状态：未提交。插件在子目录，根目录没有 `package.json`。

- [dsh.pub](https://dsh.pub/en/submit/)：粘贴仓库 URL，站点在后台创建 PR。页面写明可安装的 DSH bundle 必须在仓库根目录。
- [dsh-hub.cc](https://dsh-hub.cc/publish?lang=en)：打 `dsh-plugin` topic 后可定时同步，也可以登录后直接提交。直接提交检查根目录 `package.json` 里的 `dsh.bundle.patch`。自动同步如何处理子目录，页面没有写明。
- [LivXue/dsh-plugin-shop](https://github.com/LivXue/dsh-plugin-shop)：不接受向该仓库投稿。已发布的 npm 包如果 keywords 含 `dsh-plugin` 或 `deepseek-harness`，会被每日抓取。没发 npm 时按 GitHub 仓库收录，条件是 topic 匹配，并且根目录 `package.json` 带 `name` 和 `dsh.bundle`。

怎么发布：保持现在的集合仓库，这三个市场都过不了根目录检查。可行的做法有两种。

1. 把 `MyCreatorPlugin` 和 `Star500Plugin` 各自发布成独立仓库，插件文件放在该仓库根目录，再分别提交。
2. 对 LivXue/dsh-plugin-shop，也可以发布两个 npm 包，让它按 npm keywords 抓取，而不依赖仓库根目录。这要求先去掉 `"private": true`。

不要为了这三个市场在根目录放一个聚合用的 `package.json`，除非确认它们接受集合仓库。目前的说明是读取根目录插件清单。

### 8. dsh.so

- 地址：https://www.dsh.so/submit/
- 怎么投：`dsh-plugin` topic 会被自动索引；也可以粘贴仓库 URL，检查后进入人工审核。
- 要求：有 DSH 兼容信号；README 有安装说明；有可识别 SPDX 标识的开源许可证；仓库有可扫描源码；安全扫描通过。
- 阻碍：GitHub 目前显示这个仓库没有许可证，因为根目录没有 LICENSE。页面按仓库 URL 提交，没有说明子目录插件怎么处理。
- 发布状态：未提交。许可证仍未被 GitHub 识别。

怎么发布：先在根目录加入 MIT LICENSE，并确认 GitHub 页面识别为 MIT。然后再提交仓库 URL，或等待 topic 自动索引。如果审核只看根目录清单，子目录插件仍可能不被识别，那时再考虑独立仓库。

### 9. cordis.run

- 地址：https://cordis.run/submit
- 怎么投：需要登录，填写 npm 包名和仓库链接。会校验 npm 包存在，以及包内的 `dsh.bundle`。
- 阻碍：两个包都没有发布到 npm，而且 `package.json` 写了 `"private": true`。
- 发布状态：未提交。两个包仍未发布到 npm。

怎么发布：

1. 从两个插件的 `package.json` 去掉 `"private": true`。
2. 发布 `dsh-mycreator-plugin` 和 `dsh-star500-plugin` 到 npm。
3. 登录 cordis.run，分别提交这两个 npm 包名和仓库链接。

## 可以顺带覆盖的自动发现

仓库已经有 `dsh-plugin` topic。下面这些市场主要靠这个 topic 自动发现，调研时都还没有收录本仓库。它们不一定按子目录拆成两条。

- 2BingLing/dsh-market（https://dsh.market）：每日扫描 `dsh-plugin` topic，也可用 Issue 提交。说明里写了子目录里的 bundle 也可以识别。发布状态：已开 [Issue #521](https://github.com/2BingLing/dsh-market/issues/521)。机器人回复说每日 06:00 的自动收录管道会检测该仓库。
- DSH Marketplace（https://dshmarketplace.dev）：同步 `dsh-plugin` topic，也可提交仓库。精选列表另走 PR，要求同时有 `dsh-plugin` 和 `deepseek-harness` topic，本仓库两个都有。发布状态：提交表单没有成功，提交接口返回过超时和 HTTP 500。检查接口显示仓库尚未收录，GitHub 许可证为 null。精选列表 [DshMarketPlace/awesome-dsh-plugin](https://github.com/DshMarketPlace/awesome-dsh-plugin) 的本地校验失败，提示市场里找不到 `SimpleAI2026/SimpleDSHPlugins#MyCreatorPlugin`，所以没有开 PR。
- bradeGithub/DSH-Plugins-Marketplace：扫描 `dsh-plugin` topic。说明写了根目录没有 `package.json`、子目录有插件清单时，会逐个处理子包。
- like-study1/Oh-My-DSH：打 `dsh-plugin` topic 后自动同步。发布状态：已开 [Issue #58](https://github.com/like-study1/Oh-My-DSH/issues/58)，登记这个仓库。
- AdamPlatin123/dsh-plugin-radar：每日扫描 `dsh-plugin` topic。
- dshbazaar（https://dshbazaar.io）：从 `dsh-plugin` topic 自动发现。
- plugin.dshdesk.com：自动发现要求根目录或子包声明 `dsh.bundle`，并要求 `dsh-plugin` topic。
- bruc3van/awesome-dsh-plugin-pro：作者自荐要求仓库 Star 超过 10。调研时本仓库是 1，不满足。
- dshpacks（https://dshpacks.com）：自动发现。缺失时的补充方式是发邮件，这是对外动作，没有发送。

这些不用先投稿。过一段时间再查是否已被自动收录。没有被收录时，再决定要不要开 Issue。

## 人工精选列表

这些列表可以提 PR 加一行。支持子目录链接的，两个插件分开写；按仓库根地址去重、或规定一个 monorepo 只算一条的，合成一条并写明两个子目录。

- beancookie/awesome-dsh-plugin：已开 [PR #352](https://github.com/beancookie/awesome-dsh-plugin/pull/352)。两个子目录各一行，放在「工具与能力」。
- 0xsline/awesome-deepseek-harness：已开 [PR #939](https://github.com/0xsline/awesome-deepseek-harness/pull/939)。MyCreatorPlugin 放在 Tools & Utilities，Star500Plugin 放在 Plugin Ecosystem & Development。
- Dominic789654/awesome-deepseek-harness：已开 [PR #929](https://github.com/Dominic789654/awesome-deepseek-harness/pull/929)。条目写明 MIT。`check` 和 `validate` 已通过。
- Alex-Yanggg/awesome-DSH-plugin：已开 [PR #218](https://github.com/Alex-Yanggg/awesome-DSH-plugin/pull/218)。两个子目录各一条。
- kejixiaoliang/awesome-dsh-plugins：已开 [PR #288](https://github.com/kejixiaoliang/awesome-dsh-plugins/pull/288)。贡献说明允许用包清单里的许可证声明，并规定一个 monorepo 只算一条，所以只加了仓库根地址这一条。
- fendouai/awesome-deepseek-harness：已开 [PR #152](https://github.com/fendouai/awesome-deepseek-harness/pull/152)。`repository` 只能是仓库根地址，且不能重复，所以只加一条，描述两个子目录。本地 `validate.py` 通过。
- walkinglabs/awesome-deepseek-harness-plugins：未提交。贡献说明不收许可不清的仓库，GitHub 目前识别不到本仓库的许可证。
- awesome-deepseekharness/awesome-deepseek-harness：未提交。收录条件要求公开仓库带 LICENSE 文件，根目录目前没有。

## 提交前可以补的仓库改动

这些都还没有改。

1. 仓库根目录加 MIT LICENSE。dsh.so、polang233/dsh-plugin-index，以及部分人工精选列表会看这个。
2. `Star500Plugin/` 加 MIT LICENSE。
3. 两个 `package.json` 加 `repository` 字段，并指向对应子目录。
4. 如果要投 dsh-plugin.org，在根目录 README 加授权收录声明。它还要求根目录有 `package.json`。
5. 如果要上只认 npm 的市场，去掉 `"private": true` 并发布两个包。
6. 可选：在两个子目录加 `screenshots.json`，供 awesome-dsh-plugin 和 dsh-market 展示截图。
