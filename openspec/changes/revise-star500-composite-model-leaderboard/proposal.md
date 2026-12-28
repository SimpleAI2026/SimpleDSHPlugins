# Change: 将 Star500 模型排行重构为四源加权综合榜（仿 Artificial Analysis 分栏与配色）

## Why

当前 `Star500Plugin` 的「模型排行」页签（由既有变更 `add-star500-model-leaderboard-charts` 实现）将 Hugging Face 基准榜（17 个）、Hugging Face 模型库（12 个）、LMArena（14 个）、OpenRouter（18 个）、GitHub 快照（4 个）和 Artificial Analysis（占位）共 6 个来源、数十个子榜分块并列展示，导致：

1. **信息碎片化**：用户需要在多个开源榜单之间手动切换、自行对比，无法一眼获得类似 Artificial Analysis 的统一权威排名。
2. **来源范围偏离需求**：Hugging Face 模型库下载/点赞与零散基准榜稀释了核心大模型的综合排名信号。
3. **数据与视觉待升级**：需要持续采集最新一代模型（2026-12-27 基准线已出现 Claude Opus 5.6、Claude Fable 5.2、GPT-6.3 Astra、Gemini 4 系列、DeepSeek V4.1 Flash 1214、Qwen4 Max 等），并将 ECharts 图表视觉升级为参考 Artificial Analysis 的专业配色体系，同时保持与 Star500 现有 `--s500-*` 面板风格融合。

### 原始需求原文

> 1、dsh-star500-plugin 这里的模型榜单的数据不应该将各个开源榜单都列出来，而是截图抓取Artificial Analysis，获取OpenRouter，LMArena，GitHub 快照 这四家的数据，综合加权计算出一个 类似 Artificial Analysis 的各个榜单数据，而不是将各个数据分块列出来
> 2、将数据采集为最新的模型，并且图表需要优化，参考Artificial Analysis的颜色

## What Changes

1. **移除按开源来源分块展示的旧形态**：
   - 不再将 Hugging Face 基准榜与 Hugging Face 模型库作为并列来源展示，移除页面上的「来源分块筛选器」和 72 个独立子榜下拉选择。
   - 不再沿用旧版「禁止跨榜合并、仅分块罗列」的展示逻辑，改为透明、可追溯的**四源标准化与加权综合榜**。
2. **建立四源综合加权体系**：
   - 仅采用 **Artificial Analysis、OpenRouter、LMArena、GitHub 快照** 四家最新数据。
   - 通过统一模型实体对齐（`canonical_id` + 推理档位区分 + 显式别名表）、分位截断归一化（0–100 标尺，长尾流量与成本指标采用对数压缩）以及分栏加权公式计算综合分；缺测来源按有效权重重归一并标注覆盖度（`x/4 源`）。
3. **对标 Artificial Analysis 的综合分栏结构**：
   - 基于 2026-12-27 实测 Artificial Analysis 公开页面（`/leaderboards/models`、`/models`、`/evaluations`），提供 **6 个核心分栏**：
     1. 综合智能榜（Intelligence）
     2. 编码与工程榜（Coding & Engineering）
     3. 智能体榜（Agentic）
     4. 成本与性价比榜（Cost & Value）
     5. 速度与延迟榜（Speed & Latency）
     6. 上下文与特性榜（Context Window & Openness）
   - 诚实边界：AA 官网另列有金融/法律/医疗等细分行业 Capability Indexes 与多模态（文生图/视频/语音）独立频道，因其余三源在细分行业缺乏对等覆盖，首期不编造行业综合分；多模态分栏列为待用户决定的可选扩展。
4. **明确 Artificial Analysis 采集方式与再分发许可边界**：
   - 规划「页面结构化抓取 + 截图视觉留证与图表项辅助提取」的采集管线（不将任何 API key 写入仓库、文档或日志）。
   - 明确披露 Artificial Analysis 使用条款（2026-09-15 修订）与免费 Data API 均禁止未经授权的公开再分发；给出 3 种发布/分发合规模式供用户决策，不假装已获准公开再分发。
5. **采集最新模型与新旧治理**：
   - 以实施当日为最新快照日期（本提案调研基线 2026-12-27），结合各源发布时间/时间戳与版本后缀识别最新模型，主榜默认聚焦现役前沿模型并提供「包含历史模型」开关。
6. **图表优化与 Artificial Analysis 配色融合**：
   - 引入 2026-12-27 实测提取的 Artificial Analysis 官网 CSS 配色（主紫 `#8842fd`、深蓝紫 `#6c1bfd`、浅紫 `#c394ff`、橙 `#ff7734`、深青绿 `#004c43`、厂商语义色等），作为 ECharts 与数据标签层的 `--s500-aa-*` 主题变量，同时保留 Star500 既有 `--s500-*` 面板壳层、深浅色自动适配与窄屏响应式能力。
   - 优化核心图表组合：综合排行水平柱状图（含开/闭源色区分）、智能 vs 成本帕累托散点图、四源归一化贡献拆解图，以及仿 AA 总表风格的综合明细表。

### 明确不做的范围

- 本提案阶段**不修改** `Star500Plugin` 任何业务源码、数据文件或构建产物，不提交、不推送、不归档。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 既有留档。
- 不在插件运行时发起外网爬虫或内置浏览器引擎（数据采集与加权计算均在离线脚本阶段完成，插件客户端保持纯离线零运行时依赖）。
- 不将任何个人 API key 写入源码、OpenSpec、`docs/`、构建产物或日志。
- 不改动「精选插件 / MCP 市场 / Skill 市场」三个既有页签的数据与交互。

## Impact

- Affected specs: `star500-model-leaderboards`（修订既有 `add-star500-model-leaderboard-charts` 定义的行为）
- Affected code（仅在用户批准本提案后实施）:
  - `Star500Plugin/scripts/generate-data.mjs`（及新增四源采集/对齐/加权脚本）
  - `Star500Plugin/src/data/model-leaderboards.json`（数据结构升级为综合榜模型）
  - `Star500Plugin/src/client/modelLeaderboardsData.ts`
  - `Star500Plugin/src/client/modelCharts.ts`
  - `Star500Plugin/src/client/ModelLeaderboards.tsx`
  - `Star500Plugin/src/client/styles.ts`
  - `Star500Plugin/test/ui.test.mjs` 及相关单元测试
  - `docs/model-leaderboards-<date>.md` / `.csv`（更新离线快照文档与许可说明）
- Pending user decisions（实施前需用户确认）:
  1. **Artificial Analysis 再分发合规模式**（仅本地个人构建使用 / 公开包三源默认+本地导入 AA 融合 / 另行取得 AA 授权）
  2. **四源加权默认权重与最低覆盖阈值**（是否接受提案假设权重与「至少 2 源或命中 AA」入主榜阈值）
  3. **是否追加多模态综合分栏**（文生图 / 文生视频 / 语音，或首期专注 6 个 LLM 核心分栏）
  4. **AA 采集方式偏好**（无头浏览器页面抓取 + 截图留证与图表兜底识别，或纯截图 OCR）
