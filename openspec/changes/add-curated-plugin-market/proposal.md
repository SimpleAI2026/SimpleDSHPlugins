# Proposal

## Why

当前 DSH 插件市场收录的插件数量很多（仅 Star 前 500 的榜单就有 500 条、二十多个分类），用户很难快速找到口碑较好的插件。用户已把 Star 前 500 榜单放到 `docs/dsh-star-top500-2026-12-14.csv`，希望从中挑出 **GitHub Stars > 500** 的插件，做成一个类似现有「插件市场」卡片式展示的 **DeepSeek 精选插件市场**，界面名称为「精选插件」。

## What Changes

- 新增插件目录 `Star500Plugin/`（包名 `dsh-star500-plugin`），按 `dsh.bundle` + `cordis.patch.yml` 形态交付，带 Host 半与 Web Client 半。
- 新增能力 `curated-plugin-market`：
  - 数据只取 `docs/dsh-star-top500-2026-12-14.csv` 中 `GitHub Stars` **大于 500** 的行（当前为 141 条，最低 502），保留原 `Stars排名`。
  - Client 在侧栏 `sidebar.panellist` 注册名为「精选插件」的入口，并在 `main` 注册同名面板，面板以卡片网格展示精选插件。
  - 每张卡片展示：star 排名、插件名称、市场分类、描述；卡片底部左侧展示 GitHub Stars，右侧展示「GitHub 仓库」跳转链接。不展示「市场页面」链接，卡片头部不展示 GitHub Stars。描述直接显示「简介」原文，不带「描述」标签，不展示「功能」。
  - 每张卡片头部右侧、与插件名称同一行提供「安装」按钮：能取到 DSH 的 `remote.pluginManager` 时，确认后通过 `installBundle` 安装，失败时显示原因；取不到时不执行安装，改为显示该插件市场页面记录的安装命令。
  - 面板副标题在数据来源后显示「更新时间」，取 CSV 文件修改时间 2026-12-14 10:19（Asia/Shanghai）。
- 2026-12-14 用户追加需求：卡片去掉「功能」与「描述」标签、增加并排的「安装」按钮、副标题增加更新时间（原文写作「更新实践」，按「更新时间」理解）。随后用户又要求：去掉「市场页面」链接，卡片底部左边显示 star、右边显示 GitHub 仓库跳转，去掉卡片顶部右上角的 star。
  - 提供分类筛选（含各分类数量）与按名称/描述搜索。
- 新增数据生成脚本：从 CSV 生成插件内置数据 `src/data/curated.json`，并提供一致性校验。

## Non-Goals（明确不做）

- 不做插件图片/截图、评论、最近收录、收藏、赞助展示、AI 搜索等现有插件市场里的能力。
- 不伪造安装结果：安装接口不可用或安装失败时，不显示为已安装。
- 不联网刷新 Star 数，不修改 `docs/dsh-star-top500-2026-12-14.csv` 原始数据。
- 不改动现有插件市场（dshmarket）、「发现」标签页或已安装插件，不改动 `MyCreatorPlugin/`。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`，不修改 `thirdparty/` 既有内容，不另建 `plan/`。

## Capabilities

### New Capabilities

- `curated-plugin-market`：精选插件数据筛选规则、卡片展示字段、安装按钮、更新时间、分类筛选与搜索、入口与面板、「精选插件」命名、明确排除的能力。

### Modified Capabilities

- 无。
