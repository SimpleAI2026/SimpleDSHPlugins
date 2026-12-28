# Design: Star500 四源加权综合模型榜（仿 Artificial Analysis）

## 1. 插件目录与 Bundle 形态

- 插件目录保持仓库根 `Star500Plugin/`（包名 `dsh-star500-plugin`），不改变 `package.json` 的 `dsh.bundle.patch -> cordis.patch.yml` 形态、Host 入口与客户端 `window.__ModuleLoader__.load` 打包结构。
- **客户端零运行时外网依赖**：所有四源数据采集、AA 截图/页面抓取、实体对齐、归一化与加权计算全部在离线脚本（`Star500Plugin/scripts/`）阶段完成，生成静态离线 JSON 快照供客户端构建打入。不将 Playwright/OCR 或任何外部爬虫运行时打进 DSH Electron 插件包。
- 不改动 `Star500Plugin` 既有三个市场页签（精选插件 / MCP 市场 / Skill 市场）的路由、数据与组件。

## 2. 外部数据采集边界与「截图抓取 Artificial Analysis」方案

### 2.1 四家来源清单与最新数据口径（2026-12-27 调研基线）

| 来源 | 采集内容 | 原始指标 | 许可现状（实测核对） |
| --- | --- | --- | --- |
| **Artificial Analysis** | `/leaderboards/models`、`/models`、`/evaluations` 最新模型数据（2026-12-27 实测已含 Claude Opus 5.6、Claude Fable 5.2、GPT-6.3 Astra、Gemini 4 系列、DeepSeek V4.1 Flash 1214、Qwen4 Max 等 250+ 模型） | Intelligence Index v5.1.1、Capability/Coding/Agentic 评测、Cost per Task (USD)、Time per Task (min)、Output Speed (tok/s)、TTFT (s)、Context Window、Proprietary/Open Weights | **受限**：Terms of Use（2026-09-15 修订）限个人非商业使用、禁止未经授权复制分发；免费 Data API 仅供内部使用不可再分发，且免费档部分 coding/agentic index 曾为 `null` |
| **LMArena** | `lmarena-ai/leaderboard-dataset` 最新快照 | Text、Coding、WebDev、Agent、Math、Expert 等 Arena Elo / 胜率 | **CC BY 4.0**（可署名再分发） |
| **OpenRouter** | OpenRouter 排行页与公开 `/api/v1/models` | 周/月 Token 处理量、趋势、Software Implementation 等任务排行、公开输入/输出定价、Context Window、模型 `created` 时间戳 | **CC BY 4.0**（排行页声明，需署名） |
| **GitHub 快照** | `AmigaMeow/llm-leaderboard-data` 最新快照 | Arena 汇总、Open Weights 汇总、Agent 汇总（注：与 LMArena 有部分重叠） | **MIT**（仓库许可；上游数据仍受原条款约束） |

> **移除来源**：Hugging Face 基准榜（17 榜）与 Hugging Face 模型库（12 榜）不再纳入本综合榜的数据采集与前端展示。

### 2.2 「截图抓取 Artificial Analysis」的技术路径

为满足用户「截图抓取 Artificial Analysis」的要求并避免纯 OCR 的数值误识风险，设计双轨采集脚本（仅在本机离线执行）：

1. **主轨（推荐默认）：Playwright 无头浏览器渲染 + 截图留证 + 页面结构化解析**
   - 启动本机无头浏览器访问 `artificialanalysis.ai/leaderboards/models` 与 `/models`（及 Coding / Agentic 评测视图），等待完整渲染后：
     - 保存各关键榜单区域的高清截图至本地临时/留证目录（如 `docs/snapshots/aa-<date>/`，不打入插件包）用于人工核验与视觉配色对照；
     - 同步提取页面 DOM 表格与嵌入的公开结构化指标，消除纯 OCR 常见的小数点误读（如 `$0.0932` 误读为 `$0.932`）和长表截断问题；
     - 对仅以 Canvas/SVG 图表呈现而无 DOM 表格的特定子指标，再对局部截图执行多模态/OCR 数值提取，并与同页摘要文字交叉校验。
2. **备轨（纯截图识别）**：若目标页面结构变更或用户希望离线上传手动截图，脚本支持读取本地 PNG 截图目录，经视觉/OCR 解析为标准中间 JSON，但强制输出置信度审核表供人工确认后再入库。
3. **密钥安全**：若用户在本机另行选择结合 AA API 辅助拉取，脚本仅从本机环境变量读取密钥，**严禁**将任何密钥写入源码、OpenSpec、`docs/`、JSON 快照或控制台日志。

### 2.3 AA 再分发许可与发布模式（核心待用户决策）

无论是「截图抓取」还是通过 API 获取，只要将 Artificial Analysis 的原始分或以其为核心权重的衍生综合分直接随公开插件包分发，都可能触碰 AA 的非商业/禁止再分发条款。此前用户授权个人密钥拉取不等于 AA 官方授予公开再分发许可。因此系统在构建层支持 3 种显式模式：

- **模式 1（本地个人使用模式）**：四源完整数据（含 AA 截图/页面采集）直接写入本地构建产物与 `docs/` 本地快照，但构建元数据标记 `distributionMode: "local-personal-only"`，在 README 与提交前检查中阻止公开推送或上架插件市场。
- **模式 2（公开分发合规模式）**：默认提交与打包的 `model-leaderboards.json` 仅融合 OpenRouter + LMArena + GitHub 三家可再分发数据（`artificialAnalysisIncluded: false`），同时支持本机执行 `npm run refresh:local-aa` 将本地采集的 AA 数据融合成四源本地覆盖版（位于 `.gitignore` 忽略路径或本地覆盖文件）。
- **模式 3（官方授权公开模式）**：取得 Artificial Analysis 书面再分发授权后，启用 `distributionMode: "licensed-public"` 公开分发四源综合快照。

## 3. 仿 Artificial Analysis 综合分栏设计

对照 2026-12-27 实测的 AA 官网栏目（`Intelligence`、`Capability Indexes`、`Evaluations`、`Cost`、`Performance`、`Context Window`），定义 6 个综合分栏：

| 分栏 ID | 中文名（英文副标） | 对标 AA 官网栏目 | 主指标与排序方向 | 参与来源 |
| --- | --- | --- | --- | --- |
| `intelligence` | 综合智能（Intelligence） | Artificial Analysis Intelligence Index | 综合智能分（0–100，越高越好） | AA + LMArena + GitHub + OpenRouter |
| `coding` | 编码与工程（Coding & Engineering） | Engineering Index / FrontierCode-AA / Terminal-Bench | 综合编码分（0–100，越高越好） | AA + LMArena(Coding/WebDev) + OpenRouter(Software Impl) + GitHub |
| `agentic` | 智能体（Agentic） | Agentic Evaluations (AA-Briefcase / AutomationBench / APEX) | 综合智能体分（0–100，越高越好） | AA + LMArena(Agent) + GitHub(Agent) + OpenRouter |
| `cost` | 成本与性价比（Cost & Value） | Cost per Task / Intelligence vs. Cost | 综合成本效率分（0–100，越高越好）+ 实测成本 USD（越低越好） | AA(Cost per Task) + OpenRouter(定价) |
| `speed` | 速度与延迟（Speed & Latency） | Time per Task / Output Speed / TTFT | 综合速度分（0–100，越高越好）+ 耗时/吞吐/TTFT 原始值 | AA + OpenRouter |
| `context` | 上下文与特性（Context & Openness） | Context Window / Open Weights vs. Proprietary | 上下文窗口 tokens（降序）+ 开闭源标签 | AA + OpenRouter（客观规格交叉核验，不做主观加权） |

## 4. 实体对齐、归一化与加权公式（含提案假设）

### 4.1 模型实体对齐（Entity Resolution）

跨源命名差异较大（例如 `Claude Opus 5.6 Max, Default Fallback` vs `Claude Opus 5.6 (Max)` vs `anthropic/claude-opus-5.6`），采用三步确定性对齐：

1. **规范化清洗**：统一小写、去除厂商前缀（`openai/`、`anthropic/` 等）、剥离路由后缀（`Default Fallback`、`:free`、日期微版本如 `1214`），提取结构化字段：`vendor`、`family`、`version`、`effortTier`（`max` / `xhigh` / `high` / `medium` / `low` / `minimal` / `non-reasoning` / `default`）。
2. **推理档位隔离**：同家族不同推理档位（如 `GPT-6.3 Astra (Max)` 与 `GPT-6.3 Astra (Low)`）**独立成行**，避免高思考档的智能分与低思考档的速度/成本错误拼接。若某来源仅公布无档位基础名，则仅与对应默认档位对齐。
3. **显式别名表与审计**：维护版本化的 `Star500Plugin/scripts/model-aliases.json` 处理非规则别名；未自动对齐的 Top 50 候选模型输出到对齐审计报告，人工核对后补充别名表，禁止低阈值模糊自动合并。

### 4.2 归一化方法（统一映射至 0–100）

为消除不同来源量纲差异（Elo ~1200–1650、AA Index 0–100、OpenRouter 数十亿 tokens、成本 $0.05–$35）并抵抗极端离群值，采用分位截断 Min-Max（$P_5$、$P_{95}$ 在各来源当前有效集合上计算）：

1. **线性越高越好指标**（AA Intelligence / Coding / Agentic、LMArena Elo、GitHub 快照分）：
   $$S_{m,s} = \operatorname{clip}\!\left(\frac{x_{m,s} - P_{5,s}}{P_{95,s} - P_{5,s}} \times 100,\; 0,\; 100\right)$$
2. **长尾流量/采用度指标**（OpenRouter Token 处理量 / 任务热度）：
   $$\tilde{x}_{m,s} = \log_{10}(x_{m,s} + 1), \quad S_{m,s} = \operatorname{clip}\!\left(\frac{\tilde{x}_{m,s} - P_{5,s}}{P_{95,s} - P_{5,s}} \times 100,\; 0,\; 100\right)$$
3. **越低越好指标**（Cost per Task USD、Time per Task min、TTFT s）：
   $$\tilde{x}_{m,s} = \log_{10}(x_{m,s} + \varepsilon), \quad S_{m,s} = \operatorname{clip}\!\left(\frac{P_{95,s} - \tilde{x}_{m,s}}{P_{95,s} - P_{5,s}} \times 100,\; 0,\; 100\right)$$
   其中成本取 $\varepsilon = 0.01$，耗时/延迟取 $\varepsilon = 0.05$；若某模型免费（$x=0$），则该项归一化记为 100。

### 4.3 默认权重配置（【提案假设，供用户批准】）

| 分栏 | Artificial Analysis | LMArena | GitHub 快照 | OpenRouter | 权重设计理由 |
| --- | :---: | :---: | :---: | :---: | --- |
| 综合智能（Intelligence） | **45%** | **30%** | **15%** | **10%** | AA 多维客观评测 + LMArena 盲测偏好占 75%；GitHub 快照与 LMArena 有重叠故控在 15%；OpenRouter 反映真实调用采用度占 10% |
| 编码与工程（Coding） | **45%** | **30%** | **10%** | **15%** | AA 工程基准 + LMArena Coding/WebDev 占 75%；OpenRouter 编程任务真实调用占比提升至 15% |
| 智能体（Agentic） | **45%** | **30%** | **15%** | **10%** | AA Agentic 评测 + LMArena Agent + GitHub Agent 快照三方互证 |
| 成本与性价比（Cost） | **50%** | — | — | **50%** | AA 任务总成本与 OpenRouter 公开单价各占 50% |
| 速度与延迟（Speed） | **60%** | — | — | **40%** | AA 标准化吞吐/任务耗时/TTFT 为主，OpenRouter 实测数据辅助 |
| 上下文与特性（Context） | 客观规格 | — | — | 客观规格 | 不做加权打分，取两源校验一致的最大上下文窗口与开闭源标签 |

### 4.4 缺测处理与入榜阈值（【提案假设，供用户批准】）

- **有效权重重归一**：设模型 $m$ 在当前分栏命中的有效来源集合为 $V_m$，则
  $$\text{Composite}_m = \frac{\sum_{s \in V_m} w_s \cdot S_{m,s}}{\sum_{s \in V_m} w_s}, \quad w'_{m,s} = \frac{w_s}{\sum_{k \in V_m} w_k}$$
- **最低覆盖阈值**：在能力综合榜（综合智能 / 编码与工程 / 智能体）中，满足以下任一条件方可进入主榜 Top 排名：
  1. 至少命中 **2 家来源**（$|V_m| \ge 2$）；或
  2. 命中核心权威源 **Artificial Analysis**（原始权重 $\ge 45\%$）。
  仅命中 1 家非核心来源的模型标记 `lowCoverage: true`，默认不进入主图 Top 排名，可在明细表开启「显示低覆盖模型」查看。
- **可追溯性**：JSON 快照为每个模型保存 `sourcesDetail`（每家来源的原始值、归一化分、原始权重、重归一后生效权重、来源排名与更新时间），前端详情弹窗完整呈现。

## 5. 最新模型采集与新旧判断规则

- **采集基准**：每次执行离线采集脚本记录 UTC 与 `Asia/Shanghai`（UTC+8）采集时间 `capturedAt` 及四家各自 `sourceUpdatedAt`。
- **新旧判断优先级**：
  1. 优先读取 OpenRouter `/api/v1/models` 的 `created` 时间戳与 AA 页面标注的模型发布日期；
  2. 其次解析模型标识中的版本与日期后缀（如 `1214`、`v4.1`、`5.6`）并与上一次快照比对首次出现日期；
  3. 满足「发布于近 90 天内」的模型标记 `isNew: true`，在列表中展示「新」徽章；
  4. 主榜默认过滤已下线（deprecated）或超过 12 个月未更新且综合排名在 Top 50 之外的旧模型，提供「包含历史模型」开关按需查看。

## 6. Artificial Analysis 配色体系与 Star500 样式融合

### 6.1 实测提取的 Artificial Analysis 官网色板（2026-12-27）

直接采集自 `https://artificialanalysis.ai` 线上 CSS 自定义属性与页面 SVG/样式：

| 用途 | AA CSS 变量 / 来源 | 实测 HSL / 原始值 | 换算 Hex |
| --- | --- | --- | --- |
| 品牌主紫（核心主系列） | `--brand-purple` | `hsl(262.46 97.91% 62.55%)` | `#8842fd` |
| 品牌深蓝紫（强调/渐变端点） | `--brand-blue` | `hsl(261.54 98.2% 54.9%)` | `#6c1bfd` |
| 浅紫高亮（深色模式主色/次高亮） | `--brand-purple-light` | `hsl(266.36 100% 79.02%)` | `#c394ff` |
| 品牌品红（辅助系列） | `--brand-magenta` | `hsl(289.78 97.12% 72.75%)` | `#e676fd` |
| 品牌橙（成本/警示/热点系列） | `--brand-orange` | `hsl(19.8 100% 60.2%)` | `#ff7734` |
| 品牌深青绿（开放权重/次系列） | `--brand-green-dark` | `hsl(172.89 100% 14.9%)` | `#004c43` |
| 品牌薄荷青（深色模式辅助） | `--brand-mint` | `hsl(165.79 95% 84.31%)` | `#b1fdeb` |
| 中性浅底 / 网格 / 次级文字 | `--neutral-50/100/200/600/900` | `0% 98% / 90.59% / 85% / 47% / 12%` | `#fafafa` / `#e7e7e7` / `#d9d9d9` / `#787878` / `#1f1f1f` |
| 页面厂商/系列点缀色参考 | AA HTML 实测色值 | — | Anthropic `#cc785c`、Google `#34a853`、OpenAI/蓝 `#0089f4` / `#1c7ff8`、青 `#00b8ea` / `#0fd9d2`、紫 `#7c59f5` |

### 6.2 与 Star500 现有 `--s500-*` 样式体系的融合策略

- **外壳层严格保持 Star500 一致性**：容器底色、卡片表面、边框、圆角、阴影、字号、间距与按钮继续使用 `--s500-bg`、`--s500-surface`、`--s500-surface-2`、`--s500-border`、`--s500-radius-*`、`--s500-shadow-*`。
- **图表与数据层独立命名空间 `--s500-aa-*`**：
  - **浅色模式**：
    - `--s500-aa-primary: #8842fd`（主紫，用于综合分柱体与当前激活分栏指标点缀）
    - `--s500-aa-primary-deep: #6c1bfd`（深蓝紫，柱体渐变/帕累托前沿线）
    - `--s500-aa-open-weights: #0089f4`（开放权重区分色，与闭源主紫 `#8842fd` 形成高辨识对比）
    - `--s500-aa-series-3: #004c43`（深青绿，GitHub 快照/第三系列）
    - `--s500-aa-series-4: #ff7734`（品牌橙，OpenRouter/成本热点）
    - `--s500-aa-series-5: #cc785c`（暖陶土，辅助系列）
    - `--s500-aa-grid: #e7e7e7`（细网格线）
  - **深色模式**（匹配 DSH 深色主题，避免暗底低对比度）：
    - `--s500-aa-primary: #a774ff` / `#c394ff`（基于 `--brand-purple-light` 提亮）
    - `--s500-aa-primary-deep: #8842fd`
    - `--s500-aa-open-weights: #4fb5ff`（AA 页面实测浅蓝）
    - `--s500-aa-series-3: #0fd9d2`（AA 页面实测亮青，替代暗底看不清的 `#004c43`）
    - `--s500-aa-series-4: #ff8f57`（提亮橙）
    - `--s500-aa-grid: rgba(255, 255, 255, 0.1)`
- **图表视觉优化细节**：
  - 柱状图采用 4px 右端圆角、低饱和网格线、柱端直显数值标签、左轴模型名支持厂商小色点与开闭源徽标；
  - 帕累托散点图加入半透明帕累托前沿虚线（`#6c1bfd` / `#c394ff`）与高价值象限淡底提示；
  - Tooltip 统一复用卡片背景与边框，展示「综合分 + 四源分项条 + 覆盖度 + 采集时间」；
  - 支持 `prefers-reduced-motion` 关闭动画，375px 窄屏自动切换单列与紧凑图例。

## 7. 配置项与数据结构概览

离线快照 `Star500Plugin/src/data/model-leaderboards.json` 升级为 `schemaVersion: 2`：
- `meta`：`capturedAt`、`distributionMode`、`artificialAnalysisIncluded`、`artificialAnalysisNotice`、`sources`（四家各自 `id` / `name` / `updatedAt` / `license` / `status`）、`weights`（各分栏权重配置与版本）。
- `boards`：固定 6 个分栏对象（`intelligence` / `coding` / `agentic` / `cost` / `speed` / `context`），每个分栏包含 `direction`、`metricLabel`、`entries[]`（含 `rank`、`canonicalId`、`model`、`vendor`、`effortTier`、`openWeights`、`isNew`、`releaseDate`、`compositeScore`、`coverageCount`、`lowCoverage`、`costPerTaskUsd`、`speedTokensPerSec`、`timePerTaskMin`、`ttftSec`、`contextWindow`、`sourcesDetail`）。

## 8. 分阶段验收计划

1. **阶段 1（数据与加权校验）**：运行离线采集与加权脚本，验证模型对齐覆盖率、归一化边界（0–100）、缺测重归一单测、低覆盖拦截规则，以及无 API key 泄露扫描。
2. **阶段 2（UI 与 ECharts 验证）**：`npm run build`、`npm run verify` 与 `npm pack --dry-run` 全部通过；交互单测确认页面不再渲染按来源分块列表或 Hugging Face 来源，6 个综合分栏、筛选、排序与详情拆解均正确。
3. **阶段 3（视觉与响应式验收）**：在浅色/深色主题与 375px / 1280px 宽度下核查 AA 配色对比度、图例与长名称截断，确认无页面级横向滚动；真实 DSH 窗口验收在用户授权后执行。

## 9. 壳层滚动与居中修复（用户反馈缺陷修复）

现象：「模型排行」内容缩窄贴左（1440px 面板下根宽仅约 1178px、右余约 262px 空白且无左右 gutter），下方图表与明细表被面板裁切且滚轮无法滚动。

根因：`.s500-market-page` 是横向 `display: flex` 容器（`flex: 1 1 auto; min-height: 0`），其余三个市场页根节点均带 `.s500-root`（提供 `flex: 1 1 auto; min-height: 0; overflow: auto` 与 `--s500-gutter` 内边距），而 `ModelLeaderboards` 根节点只写了 `s500-models-root s500-ml-root`：缺少 `flex-grow` 导致 shrink-to-fit 宽度贴左，缺少 `min-height: 0` + `overflow: auto` 导致根容器随内容撑高、在固定高度壳层内无法形成滚动视口。另外详情弹窗未使用 `.s500-modal-body` 包裹正文，在 `.s500-modal { overflow: hidden; max-height: ... }` 下超高内容会被裁切。

修复：
- `ModelLeaderboards.tsx` 根节点类名改为 `s500-root s500-models-root s500-ml-root`；详情弹窗正文用 `<div className="s500-modal-body">` 包裹，并将 `.s500-ml-kpi-grid` / `.s500-ml-detail-sub` 外边距归零以适配 flex `gap`。
- 通过 Playwright + Chrome 实测 1440/1280/375 宽度与矮视口弹窗的滚动和居中几何指标。
