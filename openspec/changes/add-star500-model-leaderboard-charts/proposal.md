# Proposal

## 原始需求（用户原文）

> 获取这几个站点主要的一下数据，做类似的图表展示出来，用 echart，放到 star500Plugin 中，采用 star500Plugin 美化的样式风格，先写 openspec

> 数据可以放到 docs 中

> 通过 api 可以拉取Artificial Analysis，我已经授权了

上一轮用户询问了模型排行和模型适用领域，回复中列出了 Hugging Face 官方基准榜、Hugging Face 模型库、LMArena、Artificial Analysis、OpenRouter 和 GitHub 上的排行快照。「这几个站点」指这些来源。

## Why

Star500Plugin 目前只有精选插件、Skill 市场和 MCP 市场，用户无法在同一面板查看模型排行及模型适用领域。本次已从上述来源采集数据并整理到 `docs/`，可以用 ECharts 离线展示。

## What Changes

- 在现有「精选插件」面板增加第四个一级页签「模型排行」，顺序为「精选插件｜Skill 市场｜MCP 市场｜模型排行」。默认仍打开「精选插件」。
- 使用 Apache ECharts 展示横向排名条形图、领域分布图、价格与能力散点图、同榜模型分项热力图和历史对比图。视觉沿用 Star500Plugin 现有的 `--s500-*` 样式和深浅色主题。
- 支持按来源、领域、榜单筛选，并按模型名或组织搜索；点击图表查看模型详情。
- 数据来自 `docs/model-leaderboards-2026-12-27.csv` 和 `docs/model-leaderboards-hf-benchmarks-2026-12-27.csv`，说明文档为 `docs/model-leaderboards-2026-12-27.md`。主 CSV 共 700 条、72 个榜单；基准索引另有 66 个基准。
- 每个图表标注来源、排名依据、单位、来源日期和北京时间抓取时间。不同榜单不合并成综合排名。
- 用户批准后，将 ECharts 作为开发依赖加入，按需打包进现有 Client bundle，运行时不访问 CDN。

本阶段只交付调研和 OpenSpec，等待用户批准；不实现插件代码，不安装依赖。

## Non-Goals（明确不做）

- 不做跨来源综合评分，不把下载量或用量当作模型能力。
- 不做运行时在线刷新、定时抓取、账号登录或 API 密钥配置。
- 不提供模型下载、模型调用、安装或切换模型的操作。
- 不改变现有三个市场的数据、筛选、安装和样式行为。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 或其他插件。

## Capabilities

### New Capabilities

- `star500-model-leaderboards`：在 Star500Plugin 中离线浏览多来源模型排行图表，按领域筛选并查看来源。

### Modified Capabilities

无。现有 Star500 规格仍在未归档的 change 中。本变更新增一个页签，原有三个页签的顺序和默认项保持不变；归档时需核对 `add-star500-mcp-market` 中关于页签列表的描述。

## Impact

- 已证实的现状：`Star500Plugin/src/client/index.tsx` 通过现有 `main` 和 `sidebar.panellist` 注册面板，页签由 `MARKETS` 列表驱动；`scripts/generate-data.mjs` 从 `docs/` 生成打包数据；`scripts/build.mjs` 使用 esbuild 打包；`scripts/check-bundle.mjs` 要求运行时 `dependencies` 为空。
- 待核实：ECharts 按需打包后的实际体积，以及 DSH 真实桌面窗口中的图表渲染、主题切换和窄面板表现。
- 影响范围：`Star500Plugin/` 的数据生成、Web Client、开发依赖、构建检查、测试和 README。不新增 DSH API、Host 工具、Remote 方法或配置项。
- Artificial Analysis 已改用免费档 API 重新拉取。用户授权使用其密钥拉取数据。免费 API 说明仍写明仅供内部使用、不能再分发。公开分发包含该来源数据的插件前，需要取得 Artificial Analysis 的分发授权或排除该来源。密钥不写入仓库。
