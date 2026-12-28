# Spec Delta

## Purpose

让用户在 Star500Plugin 面板中离线查看多个来源的模型排行图表，了解各模型对应的领域或任务，并区分评测、投票、下载和用量等不同排名依据。

## ADDED Requirements

### Requirement: 模型排行页签入口

Star500Plugin SHALL 在现有「精选插件」面板增加第四个一级页签「模型排行」，排列在「精选插件」「Skill 市场」「MCP 市场」之后。默认页签 SHALL 仍为「精选插件」。新页签 SHALL 首次打开时才挂载，并 SHALL 支持现有的左右方向键、Home 和 End 切换。

#### Scenario: 打开模型排行

- **WHEN** 用户打开「精选插件」面板并点击「模型排行」
- **THEN** 显示模型排行页面，默认选中 LMArena 文本综合榜，其他三个市场的状态保持不变

#### Scenario: 键盘切换页签

- **WHEN** 焦点位于页签上且用户使用方向键、Home 或 End
- **THEN** 焦点和选中状态在四个页签之间按现有规则移动

### Requirement: 使用文档中的离线数据快照

模型排行 SHALL 使用从 `docs/` 中指定日期的 CSV 生成并打包的数据。初始数据 SHALL 为 `docs/model-leaderboards-2026-12-27.csv` 的 700 条、72 个榜单，以及 `docs/model-leaderboards-hf-benchmarks-2026-12-27.csv` 的 66 个基准索引。运行时 MUST NOT 请求外部排行站点或 CDN。

#### Scenario: 离线打开

- **WHEN** 用户在无网络环境下打开「模型排行」
- **THEN** 页面显示打包的快照数据，并标明这是离线快照

#### Scenario: 更新数据

- **WHEN** 维护者在 `docs/` 新增带日期的数据文件，将生成脚本切换到新文件并重新生成、构建
- **THEN** 插件显示新快照及其时间，现有三个市场的数据不变

#### Scenario: 数据校验失败

- **WHEN** 数据文件缺少必需列、包含非法数值、非 HTTPS 来源链接或同一榜单内不一致的指标
- **THEN** 数据生成失败并报告文件和行号，不覆盖任何已有生成数据

### Requirement: 来源与领域筛选

页面 SHALL 提供来源筛选、领域筛选、具体榜单选择，以及模型名和组织搜索。来源 SHALL 包括 Hugging Face 基准榜、Hugging Face 模型库、LMArena、Artificial Analysis、OpenRouter 和 GitHub 快照。领域 SHALL 使用数据中的 `domain` 字段。筛选条件 SHALL 组合生效；切换来源或领域后，当前榜单不匹配时 SHALL 自动选择第一个匹配榜单。

#### Scenario: 按编程领域筛选

- **WHEN** 用户选择来源 LMArena 和领域「编程」
- **THEN** 榜单选择器只列出 LMArena 的网页开发和文本编程榜，图表显示其中一个榜单

#### Scenario: 搜索模型

- **WHEN** 用户在当前榜单中输入模型名或组织名
- **THEN** 图表和明细表只显示匹配条目，并保留这些条目在原榜单中的排名

#### Scenario: 清除筛选

- **WHEN** 用户点击「清除筛选」
- **THEN** 页面恢复默认来源、全部领域、默认榜单和空搜索词

### Requirement: 使用 ECharts 展示排名

每个选中榜单 SHALL 使用 ECharts 横向条形图展示排名，默认前 10 条；Hugging Face 全站榜单可切换到已收录的前 20 条。条形 SHALL 按原榜单排名从上到下排列。坐标轴 SHALL 显示指标和单位。越低越好的指标 MUST 明确标注。

#### Scenario: 查看默认排名

- **WHEN** 用户查看 LMArena 文本综合榜
- **THEN** ECharts 横向条形图按原排名显示前 10 个模型，提示框显示分数、置信区间、投票数和组织

#### Scenario: 查看越低越好的指标

- **WHEN** 用户选择 Hugging Face 的 `open-asr-leaderboard`
- **THEN** 图表标注「越低越好」，并保持来源给出的排名顺序

### Requirement: 展示领域与辅助图表

页面 SHALL 使用 ECharts 展示当前来源的领域分布，统计口径为已收录的榜单数。仅当当前数据具备相应字段时，页面 SHALL 展示价格与分数散点图、同来源模型分项热力图或历史对比图。缺少相应数据时 SHALL 隐藏对应辅助图表或说明无数据，不得补造数值。

#### Scenario: 查看领域分布

- **WHEN** 用户选择一个来源
- **THEN** 领域分布图显示该来源在各领域收录的榜单数量，点击某个领域后切换到该领域

#### Scenario: 查看价格与能力

- **WHEN** 用户选择 Artificial Analysis 综合智能指数或 GitHub 快照榜单
- **THEN** 散点图以该榜单的价格为横轴、该榜单分数为纵轴，只绘制价格和分数均存在的模型

#### Scenario: 查看历史对比

- **WHEN** 用户选择 GitHub 快照的文本 Arena 榜
- **THEN** 页面以分组条形图对比 2026-12-20 与 2026-12-26 两个快照中当前榜单模型的 Arena 分数，缺失的历史值显示为「无数据」

### Requirement: 禁止跨榜混合比较

页面 MUST NOT 生成跨来源或跨榜单的综合分。每个数值图表 SHALL 只使用同一指标和单位。热力图中不同分项 SHALL 分别显示原始值，不得将不同分项合并为一个分数。

#### Scenario: 切换不同单位的榜单

- **WHEN** 用户从 OpenRouter 文本周榜切换到 OpenRouter 图像周榜
- **THEN** 图表单位从 tokens 切换为请求数，并清除上一个榜单的图形和提示框

### Requirement: 来源标注与模型详情

每个图表和明细表 SHALL 标注来源名称及链接、排名依据、指标单位、来源日期和北京时间抓取时间。来源日期缺失时 SHALL 显示「来源未提供」。Hugging Face 基准索引 SHALL 标注其领域分组来自第三方 QuantID。GitHub 快照 SHALL 标注为第三方汇总。OpenRouter 由页面缩写换算的数值 SHALL 标注为近似值。

#### Scenario: 查看用量榜来源

- **WHEN** 用户查看 OpenRouter 文本周榜
- **THEN** 图表下方显示 OpenRouter 链接、排名依据「用量」、来源日期 2026-12-26、北京时间抓取时间，以及「用量不代表模型能力」

#### Scenario: 查看模型详情

- **WHEN** 用户点击图表中的模型或明细表中的模型
- **THEN** 打开沿用现有样式的详情弹窗，显示模型、组织、领域、原始任务标签、许可证、开放权重状态、指标和来源；未知字段显示「—」

### Requirement: 空状态与错误状态

当筛选无结果、来源无数据、数据损坏或图表渲染失败时，页面 SHALL 显示对应状态。缺失值 MUST NOT 显示为 0。单个来源缺失 SHALL 不影响其他来源。

#### Scenario: 筛选无结果

- **WHEN** 当前来源和领域组合没有榜单，或搜索没有匹配模型
- **THEN** 页面显示「没有符合条件的模型或榜单」和「清除筛选」按钮

#### Scenario: 某个来源没有数据

- **WHEN** 打包快照中某个来源没有记录
- **THEN** 选择该来源时显示该来源暂无数据及原因（如有记录），用户仍可切换到其他来源

#### Scenario: 图表渲染失败

- **WHEN** ECharts 初始化或渲染失败
- **THEN** 图表区域显示「图表暂时无法显示」，明细表仍可查看

### Requirement: 沿用 Star500Plugin 视觉风格

模型排行 SHALL 复用 `Star500Plugin/src/client/styles.ts` 中的 `--s500-*` 颜色、字体、间距、圆角、边框和阴影，以及现有筛选标签、按钮、卡片、空状态和弹窗样式。ECharts SHALL 从面板计算样式读取主题颜色，并在深浅色切换时更新。页面在 375px 和 1280px 宽度下 MUST NOT 产生页面级横向滚动。

#### Scenario: 切换深色主题

- **WHEN** 用户在模型排行页面切换 DSH 深浅色主题
- **THEN** 卡片、坐标轴、文字、图例和提示框同步切换为对应主题颜色

#### Scenario: 窄面板

- **WHEN** 面板宽度为 375px
- **THEN** 筛选控件换行，图表改为单列，长模型名截断并可通过提示框或明细表查看全名

### Requirement: 图表生命周期与可访问性

图表 SHALL 随容器尺寸调整，并在卸载时释放实例和监听器。每个图表 SHALL 提供对应的文字说明或明细表。用户启用减少动态效果时 SHALL 关闭图表动画。

#### Scenario: 切回隐藏的页签

- **WHEN** 用户离开模型排行页签后再返回
- **THEN** 保留之前的筛选状态，图表按当前容器尺寸正确显示

#### Scenario: 使用键盘查看数据

- **WHEN** 用户只使用键盘浏览模型排行
- **THEN** 用户可以操作筛选控件，并通过明细表打开模型详情
