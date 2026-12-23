# Proposal

## Why

「精选插件」目前只展示 GitHub Stars > 500 的 DeepSeek Harness 插件，用户无法在同一面板发现包含 Skill 的热门仓库。已有 2026-12-22 GitHub 快照，可用现有搜索、筛选、卡片／列表和详情交互提供一个离线可浏览的仓库目录。

## What Changes

- 在 Star500 的现有面板增加一级页签「精选插件｜Skill 市场」。默认打开「精选插件」，保留现有 Stars > 500 的 204 个 DSH 插件、用途／市场分类筛选、详情和安装能力；不把两个榜单合并，也不增加侧栏入口或 DSH 设置页入口。
- 「Skill 市场」收录 `docs/skill-market-2026-12-22.csv` 中仓库 Stars **严格大于 1,000** 的记录；一行对应一个仓库，当前快照为 1,581 个仓库。名称、简介、Stars、排名、Tags、Skill 数量和 GitHub 地址均取自该表；默认按原 Star 排名排列。
- 分类直接使用 CSV 原始 GitHub Tags，不另做用途分类。默认直接显示「全部」「无标签」和前 20 个真实标签，点击「更多」及其下拉图标可展开标签搜索与分组。保留全榜单标签计数、当前匹配数以及标签与仓库名称／简介的叠加搜索。两个页签保持各自的浏览状态。
- 复用现有卡片／紧凑列表、详情弹窗和 GitHub 外链模式；仓库结果每页 60 条，末页显示剩余条目。Skill 页签不提供安装按钮、命令或已安装状态，也不把仓库标成兼容 DSH 的插件。
- 不新增在线榜单、GitHub API 调用、远端市场、单个 Skill 索引、模型分类、后台任务或安装器。用户主动打开 GitHub 仓库时才离开面板访问外部站点。

## Capabilities

### New Capabilities

- `skill-repository-market`：在 Star500 面板浏览独立的 GitHub Skill 仓库快照，支持按原始 Tags 与关键词筛选、同一排序下的卡片／列表和详情，以及只读 GitHub 跳转。

### Modified Capabilities

无。现有 `curated-plugin-market` 的榜单和操作语义不改；原 `add-curated-plugin-market`、`improve-curated-plugin-market` 的规范仍在各自变更中，不依赖其先归档。

## Impact

- 实施范围为 `Star500Plugin` 的本地数据生成和校验、Web Client、测试、发布物及相应发布文档。同一个 `dsh-star500-plugin` Bundle 交付，继续使用由当前 DSH 运行时证实存在的 `sidebar.panellist` 与 `main`；页签是插件面板内部组件，不依赖新 DSH API、Host 配置或服务。
- 获批后仅对 Star500 做 MINOR 升版、同步锁文件和发布文档并重建产物。不升级 DSH 或 MyCreator，不在提案阶段安装、发布或更改现用 Profile。
