# Design

## Context

动机与范围见 [proposal.md](proposal.md)，采集结果见 [research.md](research.md)。

- `Star500Plugin/src/client/index.tsx` 的 `MARKETS` 当前包含 `curated`、`skill`、`mcp`。非精选页签统一渲染 `RepositoryMarket`，新增页签需要单独分支。
- `Star500Plugin/scripts/generate-data.mjs` 已能严格解析 CSV，并在全部快照校验通过后写入。
- `Star500Plugin/src/client/styles.ts` 定义了 `--s500-*` 主题变量，深色主题由 `body[data-ds-dark-theme]` 控制。
- 当前 Client 产物 `Star500Plugin/lib/client.js` 为 1,705,912 字节。构建脚本将非平台模块打包进 Client；`check-bundle.mjs` 要求运行时依赖为空。
- 数据文件：`docs/model-leaderboards-2026-12-27.md`、同名 CSV，以及 `docs/model-leaderboards-hf-benchmarks-2026-12-27.csv`。

## Goals / Non-Goals

**Goals:** 在 Star500Plugin 内用 ECharts 离线展示多来源模型排行，保持现有视觉风格，并能从 `docs/` 重复生成数据。

**Non-Goals:** 不改 DSH Bundle 形态，不新增侧栏入口，不做在线刷新，不做跨榜综合排名。

## Decisions

### 1. 入口与页面结构

新增页签 ID `models`，名称「模型排行」。在 `index.tsx` 中为该页签单独渲染新组件 `ModelLeaderboards.tsx`，避免把图表塞进仓库市场组件。沿用首次访问才挂载、之后隐藏保留的方式。

页面从上到下为：

1. 标题「模型排行」和副标题，说明离线快照及不同榜单不可直接比较。
2. 来源分段切换：Hugging Face 基准榜、Hugging Face 模型库、LMArena、Artificial Analysis、OpenRouter、GitHub 快照。
3. 领域筛选标签、榜单下拉框、搜索框和「清除筛选」。
4. 三张概览卡片：当前榜单第一名、当前榜单收录条数、当前来源的榜单数。第一名取原榜单第一名；搜索过滤后不改称其他模型为第一名。
5. 主排名图和领域分布图；宽面板两列，窄面板单列。
6. 有数据时显示辅助图表。
7. 明细表，每页 20 条。
8. 选择 Hugging Face 基准榜时，增加可折叠的 66 个基准索引表，跟随领域筛选；未采集详细分数的基准只显示索引中的第一名和条目数。

默认来源为 LMArena，默认榜单为 `arena-text`。

### 2. 图表类型

| 图表 | ECharts 类型 | 数据与展示规则 |
| --- | --- | --- |
| 主排名图 | 横向 `bar` | 当前榜单默认前 10 条；有 20 条的榜单可切换前 20。第一名在最上方。数值轴从 0 开始，避免夸大 Arena 分数差异 |
| 领域分布 | 横向 `bar` | 按当前来源统计每个 `domain` 的榜单数，点击后筛选领域。统计的是本次收录范围，不代表来源全站 |
| 价格与能力 | `scatter` | Artificial Analysis 综合榜使用每任务成本；GitHub 快照使用输出价格 `price_out`。两者分开绘制。价格全为正时可用对数轴；存在 0 时使用线性轴 |
| 分项热力图 | `heatmap` | Artificial Analysis 或 LMArena 中，取当前榜单前 5 个模型，列出这些模型在同一来源其他已收录榜单中的分数。按来源内完全相同的模型名匹配；未收录显示「—」。每个分项单独按该列着色，提示框显示原始值和单位，并注明只基于本次收录的前排数据 |
| 历史对比 | 分组 `bar` | GitHub 快照 `gh-arena` 与 `gh-arena-2026-12-20`，按 `extra.id` 匹配当前前 10 个模型。只有两个时间点，因此不用连续趋势线 |

LMArena 智能体榜是实际会话评测，热力图中单独标注其单位。OpenRouter 趋势榜按增长排名，主图仍按原排名排列；若直接画用量，条形长度不会与排名一致，因此该榜的主图仍展示用量，并在标题下注明「按用量增长排名，条形长度表示用量」，明细表同时显示变化值。

不使用雷达图，因为不同榜单量纲不同，且很多模型缺少分项数据。

### 3. 数据生成

- 在生成脚本中显式指定主 CSV 和基准索引 CSV 的路径，生成 `Star500Plugin/src/data/model-leaderboards.json`，接入 `npm run data` 和 `npm run data:check`。
- Markdown 供人阅读，CSV 作为机器读取的唯一输入，避免解析 Markdown 中的大量分表。两者由同一次采集生成。
- 生成时将重复的来源、榜单和时间字段提取为榜单级元数据，减少体积。空字符串转为 `null`。
- 校验：必需列、数值有限性、排名为正整数、同一 `board_id` 的来源和指标一致、URL 为 HTTPS、`extra` 为合法 JSON。允许并列排名，也允许 Hugging Face 同一模型的多条评测记录，因此不以模型名作为唯一键。
- 所有快照先校验再统一写入。现有三个市场的生成结果必须保持不变。
- 来源状态写入生成数据，记录部分数据和失败说明，供界面展示。

### 4. ECharts 打包

- 用户批准后，将 `echarts` 固定版本加入 `devDependencies`。ECharts 使用 Apache-2.0 许可证，发布时在 `lib/` 中保留其许可证和 NOTICE；需同步调整构建脚本，因为当前构建会清空 `lib/`。
- 从 `echarts/core` 按需注册 `BarChart`、`ScatterChart`、`HeatmapChart`、`GridComponent`、`TooltipComponent`、`LegendComponent`、`VisualMapComponent`、`AriaComponent` 和 `SVGRenderer`。
- 当前 Client 是单个 CJS bundle，不能假定动态 `import()` 会自动拆包。首期打进同一 bundle，但只在首次打开模型排行页签时初始化图表；记录构建前后体积。
- 不使用 CDN，不改变 Host 入口、`cordis.patch.yml` 或 `dsh.bundle`。
- 备选方案是手写 SVG 图表，体积更小，但不符合用户指定使用 ECharts 的要求。

### 5. 视觉与生命周期

- 复用 `s500-root`、`s500-subtitle`、筛选标签、按钮、卡片、空状态和详情弹窗。间距使用 4px 基数的 `--s500-space-*`，圆角使用 8px、12px、16px。
- 图表主色读取 `--s500-accent`，文字读取 `--s500-text` 和 `--s500-text-2`，网格读取 `--s500-border`。多系列图补充一组适配深浅色的分类色，并同时使用图例或标记区分。
- 用 `getComputedStyle` 读取颜色；用 `MutationObserver` 监听 `body` 的 `data-ds-dark-theme` 及主题相关属性变化。宿主主题变量若通过其他方式变化，实施时在真实窗口核实。
- 用 `ResizeObserver` 调整图表尺寸；页签重新显示时调用 `resize()`。卸载时 `dispose()` 并断开观察器。
- 提示框使用纯文本渲染或转义模型名称，防止外部数据注入 HTML。
- 遵循现有 `prefers-reduced-motion`、`forced-colors`、焦点和触屏 44px 规则。

### 6. 数据更新

采用维护者手动更新：

1. 重新采集各来源，在 `docs/` 新增 `model-leaderboards-YYYY-MM-DD.md`、同名 CSV 和基准索引 CSV，保留旧快照。
2. 修改生成脚本中显式指定的文件路径。
3. 运行 `npm run data` 和 `npm run verify`，检查差异后随插件版本发布。

某个来源采集失败时，不编造数据。维护者可以保留该来源上一份数据，但必须保留其原始抓取时间并标记为旧数据；或者将该来源留空并记录原因。插件界面不提供刷新按钮。

### 7. 插件目录、服务边界与工具面

- 插件目录仍为 `Star500Plugin/`，包名 `dsh-star500-plugin`，沿用现有 Host + Web Client Bundle。
- 不连接外部服务或本地服务；只有用户主动点击来源链接时才打开外部网页，打开方式沿用现有外链处理。
- 不新增 Host 工具、Agent 工具、Remote 方法或配置项。
- 没有运行时长任务，因此不需要取消流程。构建期数据生成失败即整体退出。
- 新增功能按现有规则将版本从 0.4.0 升为 0.5.0；若实施时版本已变化，以当时版本为基础升 MINOR，并同步 lockfile。

### 8. Artificial Analysis 分发限制

Artificial Analysis 使用条款和免费 API 说明限制复制和再分发。当前 docs 数据来自免费档 API。用户已授权使用其密钥拉取接口数据，这不等于 Artificial Analysis 授予公开再分发许可。docs 中保留本次采集数据供本地参考。实施打包前确认分发授权：获得该来源的分发授权则保留并署名；未获得则生成发布数据时排除该来源，并在界面显示「Artificial Analysis 数据未随此版本分发」和原站链接。排除开关作为构建期常量，不增加用户配置项。密钥不写入插件、docs 或 OpenSpec。

## Risks / Trade-offs

- [ECharts 增大 Client 体积] → 按需注册模块，记录体积；若增量超过 600 KB（未压缩），在实施记录中说明并评估是否进一步裁剪。该阈值为本方案设定的检查点。
- [快照过期] → 始终显示来源日期和抓取时间，不标称实时。
- [热力图稀疏] → 只比较本次已收录数据，缺失单元格明确显示无数据。
- [隐藏页签中图表宽度为 0] → 首次可见时初始化，重新显示时调整尺寸。
- [四个页签在窄面板放不下] → 沿用可换行页签，在 375px 下验收。
- [jsdom 不支持完整图表布局] → 单元测试检查筛选、状态和 ECharts 配置；实际渲染在浏览器或用户授权的 DSH 窗口中检查。

## Migration Plan

1. 用户批准本变更后开始实施。
2. 先完成数据生成和校验，再接入页签与图表。
3. 自动验收：`npm run build`、`npm run verify`、`npm pack --dry-run`。
4. 视觉验收：浅色和深色、375px 和 1280px。真实 DSH 窗口验收需用户授权。
5. 回退时移除新页签、模型数据生成和 ECharts 开发依赖即可，不影响现有三个市场。没有用户数据需要迁移。
6. 整体验收前不归档。
