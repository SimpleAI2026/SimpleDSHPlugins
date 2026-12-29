# Star500Plugin — 精选插件

「精选插件」是一个 DeepSeek Harness（DSH）插件，提供四个一级页签：默认的「精选插件」收录 **GitHub Stars > 500** 的 DSH 插件（当前 204 个）；「Skill 市场」（离线仓库快照浏览与提示词复制）和只读的「MCP 市场」分别收录 **GitHub Stars > 1,000** 的 1,581 个 Skill 仓库和 634 个 MCP 仓库（各 100 个主题标签）；「模型排行」使用 Apache ECharts 离线展示多来源模型排行与领域分布。

- 包名：`dsh-star500-plugin`
- 界面名称：精选插件
- OpenSpec change：`openspec/changes/add-curated-plugin-market/`、`openspec/changes/improve-curated-plugin-market/`、[`add-star500-skill-market`](../openspec/changes/add-star500-skill-market/proposal.md)、[`add-star500-mcp-market`](../openspec/changes/add-star500-mcp-market/proposal.md)、[`polish-star500-market-visuals`](../openspec/changes/polish-star500-market-visuals/proposal.md)、[`add-star500-model-leaderboard-charts`](../openspec/changes/add-star500-model-leaderboard-charts/proposal.md)、[`refine-star500-market-card-actions`](../openspec/changes/refine-star500-market-card-actions/proposal.md)

## 展示内容

每张卡片展示：

| 展示项 | 来源 |
| --- | --- |
| star 排名 | CSV「Stars排名」 |
| 插件名称 | CSV「插件」 |
| GitHub Stars | CSV「GitHub Stars」（≥1000 显示为 `x.xk`，悬停显示精确值） |
| 分类 | CSV「市场分类」 |
| 用途 | 策划标签，例如「写作与知识整理」或「自动化与集成」；一个插件可有多个用途 |
| 描述 | CSV「简介」原文；卡片内完整换行，无需打开详情 |
| 使用提示词按钮 | 位于卡片底部独立操作行左侧，尺寸与卡片标签徽标（tag）一致。点击只把提示词复制到剪贴板供 Agent 使用，不自动发送对话 |
| 安装按钮 | 位于卡片底部独立操作行右侧，左侧为「使用提示词」；桌面尺寸与 tag 一致（12px 字号、1.4 行高、2px 8px 内边距、8px 圆角、1px 边框，约 22.8px 高），触屏／粗指针下保持至少 44×44px 点击区域。卡片头部不再显示安装按钮 |
| 底部信息栏 | 位于底部操作行上方：左侧显示 GitHub Stars，右侧显示 CSV「GitHub 仓库」跳转链接，在新窗口打开。不展示「市场页面」链接；卡片头部也不再显示 GitHub Stars |

默认卡片按内容高度排成瀑布流，窄面板自动使用单列。卡片模式中的插件名称与仓库名称可换行完整显示；搜索框旁的网格／列表图标切换视图后，列表名称和摘要仍单行缩略，打开详情可读全文。切换保留筛选条件和当前阅读条目。

视觉与可访问性约定：三个市场共用 DSH 浅／深色主题变量与高对比文字／焦点 token；搜索框保持单圈焦点，按钮、链接和卡片有统一键盘焦点。桌面鼠标环境保持紧凑尺寸，触屏／粗指针设备的按钮与搜索输入点击区域不小于 44×44px；减少动效偏好下不使用过渡动画。外链、返回和关闭使用统一线性 SVG 图标，不改变链接属性与可访问名称。

面板还提供：

- 「用途｜市场分类」标签页：默认展示用途，选一个想完成的任务或选「全部用途」；市场分类页签中括号为各分类的榜单总数。切换标签页只改变可见选项，不改变筛选结果；可用左右方向键切换。
- 搜索：按插件名称或简介匹配，不区分大小写，可与用途和市场分类叠加；
- 匹配数旁可分别移除已选用途和分类；没有匹配时可清除搜索与筛选，不重置当前标签页或视图。
- 「返回对话」按钮；
- 副标题末尾的「更新时间：2026-12-21 17:03」。CSV 与内置数据都没有记录快照时间，这里取 `docs/dsh-star-plugins/dsh-star-top500-2026-12-21.csv` 的文件修改时间 2026-12-21 17:03:06（北京时间），精确到分钟，写入 `src/data/curated.json` 的 `updatedAt`。

按需求不做：插件图片/截图、评论、最近收录（也不显示收录日期）。

## 安装按钮

安装来源取自各插件「市场页面」（awesome-dsh-plugin.com）「安装」区块列出的命令，于 2026-12-14 抓取并存为 `src/data/install-commands.json`。2026-12-21 榜单新增的 63 个条目多数没有 awesome-dsh-plugin 市场页面：GitHub 源码命令按 CSV「GitHub 仓库」链接（含子目录）生成；插件目录 `package.json` 中的包名若已发布到 npm，且 npm 上该包的仓库指向同一 GitHub 仓库（含已改名并重定向的仓库），则优先用 npm 包。目前共 204 条，与精选数据一一对应。实际安装优先用 npm 预构建包（147 个），其次 Release 预构建包（6 个），否则用 GitHub 源码地址（51 个，含子目录 `#path:/…`）。CSV 本身没有 npm 包名或子目录路径，单靠仓库地址无法区分同一仓库里的多个插件。

「安装」按钮位于每张卡片和列表项底部的独立操作行右侧（左侧是「使用提示词」），桌面尺寸与卡片 tag 徽标一致，触屏／粗指针环境不小于 44×44px。点击「安装」后，确认或结果面板在底部按钮区正下方的卡片内展开，不会打开详情弹窗：

**「使用提示词」（底部左侧）**：只把固定格式的提示词写入系统剪贴板，供用户粘贴给 Agent 使用，不会自动切回对话、填入会话输入框、发送消息或触发插件安装：

```text
当前插件：<repoUrl>，安装方式：<githubCommand>，介绍其功能以及如何使用
```

其中 `<repoUrl>` 为该条目的 `repoUrl`（含子目录时为 `…/tree/<branch>/<subdir>` 地址），`<githubCommand>` 为安装映射中的 `githubCommand`（保留 `#path:` 子目录，不替换成 npm 包名）。例如第 1 名生成的提示词为：

```text
当前插件：https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime，安装方式：dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime，介绍其功能以及如何使用
```

提示词复制成功后，被点击的提示词按钮短暂显示「已复制」，2 秒后恢复（重复点击重新计时，卸载时清理计时器）；剪贴板接口不可用或被拒绝时，卡片内展示完整可选择的提示词全文并提示「复制失败，请手动选择提示词」，后续复制成功会清除失败提示。提示词复制不会改变右侧「安装」按钮的状态。

点击卡片底部的「安装」：

- 能取到 DSH Web Client 的 `remote.pluginManager`（DSH 插件管理的 Remote 服务，提供 `installBundle`）时：卡片内展开确认区，显示将要安装的 spec；点击「确认安装」后调用 `installBundle(spec, { enabled: true })`，安装到当前 profile。成功时显示「已安装 …」，需要重启时提示重启；失败时以错误样式显示原因和诊断信息（包括需要放行的构建脚本），并列出市场页面的安装命令供手动安装。
- 取不到该服务时：不执行任何安装，卡片内提示「当前环境没有可用的插件安装接口，未执行安装」，并列出市场页面的安装命令，可复制后手动执行。

只有 `installBundle` 返回成功结果时，按钮才会变成「已安装」。安装取消或执行时接口已不可用，以普通状态提示展示原因、保留手动安装命令（接口仍可用时可重试），不显示为错误告警；真实失败才使用错误样式和 alert。卡片安装区与详情弹窗中的「复制」在写入成功后显示「已复制」；剪贴板被拒绝或不可用时提示「复制失败，请手动选择命令」，原命令保持完整可选，重新复制成功会清除失败提示。同一插件的安装尚未结束时，重复点击确认或切换、筛选视图不会再次安装。自定义 Web profile 实测中 `pluginManager` Remote 可用，并会执行 DSH 自身的版本兼容门禁（不兼容时以 `role="alert"` 展示拒绝原因、不写入安装、按钮不显示「已安装」）；该 Remote 调用在桌面 App 中是否对第三方插件开放，尚未实测。

## 安装

在本目录先安装开发依赖并构建（`lib/` 已随目录提供时可跳过）：

```sh
cd /Volumes/my/github/SimpleDSHPlugins/Star500Plugin
npm install
npm run build
```

安装到自定义 profile（CLI 实验用）：

```sh
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" plugin --profile <profile> add /Volumes/my/github/SimpleDSHPlugins/Star500Plugin
"$DSH" --profile <profile> --dump-config   # 应出现 "# == dsh-star500-plugin" 配置层
```

桌面 App 的 `desktop` profile 由 Electron 管理；装进桌面 App 可在 设置 → 插件 页添加本地插件目录 `/Volumes/my/github/SimpleDSHPlugins/Star500Plugin`（与本仓库其他插件相同）。安装后需重启桌面 App 使 Client bundle 生效。

## 打开「精选插件」

安装并重启后，左侧边栏会出现「精选插件」入口（星形图标）。点击后主区域切换为精选插件面板；点击面板右上角「返回对话」回到对话。

## 浏览「Skill 市场」

- 在该面板切换到「Skill 市场」。每项代表一个 GitHub 仓库，而不是一个 Skill；保留 CSV 的仓库全名、原排名、简介、Stars、Skill 数量和 GitHub 地址。卡片／列表共用排名，每页 60 个仓库，末页显示剩余项。详情显示完整简介、精确 Stars 和全部原始 Tags。
- 筛选区默认显示「全部」「无标签」和前 20 个主题标签；「更多」可分页浏览全部 100 个主题，支持搜索显示名称或原始别名，如输入 `mcp-server` 可找到「MCP」。同一仓库在每个主题中只计一次，括号内为全榜单的仓库数。主题单选可与仓库名称／简介搜索叠加；标签搜索只改变标签选项，不改变仓库结果。
- 卡片和详情保留 GitHub 原始标签，不用主题词替换。「无标签」只包含原始标签为空的仓库；有原始标签但未归入主题的仓库，仍可在「全部」中浏览或按仓库关键词找到。
- 在三个市场间切换会保留各自的搜索、筛选、视图和阅读位置，两份仓库榜单还会分别保留页码。精选插件的安装进度不受切换影响。
- Skill 仓库浏览仍完全使用本地快照：浏览、搜索、筛选、翻页、切换视图、查看详情以及复制提示词都不发起网络或 Host 业务请求，也不代表 DSH 兼容。每张仓库卡片／列表项底部的独立操作行（在 Stars 与 GitHub 链接行下方，尺寸与 tag 徽标一致）提供左侧「使用提示词」和右侧「安装」两个纯文字按钮；头部和详情弹窗不放这两个按钮：
  - 「使用提示词」只复制：`当前 Skill 仓库：<repoUrl>，介绍其中的 Skill 功能以及如何在 DSH 中使用`（`<repoUrl>` 为校验通过的 `https://github.com/<owner>/<name>` 地址）。
  - 「安装」按钮**不直接安装 Skill**（DSH 当前没有安装 Skill 的 CLI 子命令或 Remote 接口，仓库也不是 DSH Bundle，不能调用 `installBundle`），而是复制一段供 Agent 使用的安装提示词：让 Agent 阅读仓库 README 和其中的 `SKILL.md`，将适合的 Skill 安装到 `~/.dsh/skills/<skill-name>/`（用户级）或当前项目 `.dsh/skills/<skill-name>/`（项目级），保留 `SKILL.md` 及所需附属文件，并在安装后介绍功能用法。字面量 `<skill-name>` 由 Agent 按仓库内实际 Skill 目录确定。
  - 点击任一提示词按钮只写入剪贴板，不自动切回对话或发送消息；成功显示「已复制」并在 2 秒后恢复，剪贴板被拒绝或不可用时在卡片内显示完整可选中的提示词全文并提示「复制失败，请手动选择提示词」。Skill 的「安装」按钮绝不显示「已安装」，也不调用 `installBundle` 或 `remote.skills`；复制后是否真正安装成功取决于用户粘贴到的 Agent 会话模型与宿主文件／终端权限。MCP 市场仍不提供安装或复制按钮。

## 浏览「MCP 市场」

- 在同一面板切到「MCP 市场」。每项对应一个提供 MCP server 的 GitHub 仓库，而非一个可连接端点。用仓库全名或简介搜索，可与主题标签筛选叠加。卡片／列表每页 60 条，详情提供完整简介、精确 Stars、原始 GitHub 标签及仓库链接。
- MCP 市场使用独立的 100 个主题，例如「网页搜索」「OCR 与 PDF」和「游戏开发」。点「更多」可按主题名称或别名查找；「无标签」只匹配没有原始 GitHub 标签的仓库。没有归到任何主题的仓库仍可通过「全部」或关键词找到。
- 榜单只反映快照时的 GitHub Stars，不代表安全性、兼容性或当前可用性。不提供安装、配置生成、一键接入或已安装状态。

## 浏览「模型排行」

- 在同一面板切换到第四个页签「模型排行」（默认页签仍为「精选插件」）。首次打开时才挂载，支持左右方向键、Home 和 End 在四个页签间切换。
- 支持按来源（Hugging Face 基准榜、Hugging Face 模型库、LMArena、Artificial Analysis、OpenRouter、GitHub 快照）、领域和具体榜单筛选，并按模型名或组织搜索；搜索保留原榜单排名，且不改写原榜单第一名概览卡片。
- 使用 Apache ECharts（Apache-2.0 许可证，许可证与 NOTICE 随 `lib/ECHARTS-LICENSE`、`lib/ECHARTS-NOTICE` 打包发布）按需打包离线渲染横向排名条形图、领域分布图、价格与能力散点图、同来源分项热力图和历史快照对比图；运行时不请求外部排行站点或 CDN。
- 每个图表和明细表均标注来源链接、排名依据、指标单位、来源日期（缺失时标明「来源未提供」）和北京时间抓取时间，不做跨榜或跨来源综合评分。OpenRouter 用量榜标明「用量不代表模型能力」与近似值说明，GitHub 快照标明「第三方汇总」，Hugging Face 基准索引标明「领域分组来自第三方 QuantID」。
- **Artificial Analysis 分发说明**：`docs/model-leaderboards/model-leaderboards-2026-12-27.csv` 保留本地采集快照供参考；由于 Artificial Analysis 免费 API 条款限制公开再分发，在取得分发授权前，发布构建（`INCLUDE_ARTIFICIAL_ANALYSIS = false`）默认将该来源从打包快照 `src/data/model-leaderboards.json` 中排除，并在界面显示「Artificial Analysis 数据未随此版本分发」及原站链接。

## 数据更新

四个页签的数据分别从本地 CSV 或 Markdown 生成，再内置到 Client bundle；打包后的插件不读取仓库中的 `docs/`，浏览时也不会取数、调用模型或查询安装状态。

- **精选插件**：从 `../docs/dsh-star-plugins/dsh-star-top500-<最新日期>.csv` 生成 [`src/data/curated.json`](src/data/curated.json)，只收录 GitHub Stars > 500 的 DSH 插件。换榜时在[生成脚本](scripts/generate-data.mjs)中记录新快照时间，并核对 [`src/data/purposes.json`](src/data/purposes.json) 的 `purposes` 词表及 `byPlugin` 映射（只为入选条目登记用途，每个 ID 至少一个已声明且不重复的标签）。精选榜单有增减时，同步核对 [安装映射](src/data/install-commands.json)；数据生成命令不改写安装映射。
- **Skill 市场**：首版来源为 [仓库快照 CSV](../docs/skill-market/skill-market-2026-12-22.csv)，由其[数据说明](../docs/skill-market/skill-market-2026-12-22.md#数据读取)记录的读取时间是 **2026-12-22 20:59（北京时间）**。只收录 GitHub Stars > 1,000 的仓库，保留 CSV 原排名、简介及原始标签。更新时把新的七列 CSV 放入 `docs/skill-market/`，在[生成脚本](scripts/generate-data.mjs)中显式更新 `SKILL_SOURCE` 和 `SKILL_UPDATED_AT`，不按文件日期自动切换，也不从网络补数。源 CSV 与生成的 [`src/data/skill-repositories.json`](src/data/skill-repositories.json) 同批纳入交付，让干净检出能重新生成和校验。
- **MCP 市场**：首版来自 [2026-12-23 Markdown 仓库榜单](../docs/mcp-market/mcp-market-2026-12-23.md#完整表格)，数据读取于 **2026-12-23 11:44（北京时间）**。更新时保留六列表头，将新版 Markdown 放入 `docs/mcp-market/`，在[生成脚本](scripts/generate-data.mjs)中显式更新 `MCP_SOURCE`、`MCP_UPDATED_AT`，重新生成 [MCP 快照](src/data/mcp-repositories.json)。榜单不是全量：首版仍有 61,394 个 Glama 条目未查到 GitHub 信息，MCP Market 未获取到数据。
- **模型排行**：首版来自 [模型排行主 CSV](../docs/model-leaderboards/model-leaderboards-2026-12-27.csv)（完整快照 700 条、72 个榜单；当前发布构建排除 Artificial Analysis 后打包 620 条、65 个榜单）与 [Hugging Face 基准索引 CSV](../docs/model-leaderboards/model-leaderboards-hf-benchmarks-2026-12-27.csv)（66 个基准），说明文档见 [`docs/model-leaderboards/model-leaderboards-2026-12-27.md`](../docs/model-leaderboards/model-leaderboards-2026-12-27.md)。手动更新时，在 `docs/model-leaderboards/` 新增带日期的数据文件，在[生成脚本](scripts/generate-data.mjs)中显式更新 `MODEL_LEADERBOARDS_SOURCE`、`MODEL_HF_BENCHMARKS_SOURCE` 和 `MODEL_SNAPSHOT_DATE`，运行 `npm run data` 与 `npm run verify` 检查差异后随插件版本发布。
- **主题词表**：[Skill 词表](src/data/skill-topics.json)和 [MCP 词表](src/data/mcp-topics.json)分别维护。用去首尾空白、不区分大小写的完整别名归类；改词表时保留稳定 ID 并核对含义。`data:check` 要求每份词表恰好 100 项，拒绝重名和冲突别名；Skill 每个主题至少匹配 1 个仓库，MCP 每个主题至少匹配 3 个，且不设通用「MCP」主题。

```sh
npm run data         # 本地生成四份快照
npm run data:check   # 重算并比对四份快照，再校验两份主题词表
npm run build
```

## 开发与验证

```sh
npm run verify   # data:check + typecheck + check:build + check:bundle + test
```

## 模型排行（四源加权综合榜）

「模型排行」页签不再按各开源榜单分块罗列，而是基于 **Artificial Analysis、LMArena、OpenRouter、GitHub 快照** 四家最新数据（2026-12-27 快照）经统一实体对齐（含推理档位区分）、P5–P95 截断归一化与加权计算，输出 6 个仿 Artificial Analysis 风格与配色的综合分栏：

1. **综合智能（Intelligence）**：AA 45% + LMArena 30% + GitHub 快照 15% + OpenRouter 10%
2. **编码与工程（Coding & Engineering）**：AA 45% + LMArena 30% + OpenRouter 15% + GitHub 快照 10%
3. **智能体（Agentic）**：AA 45% + LMArena 30% + GitHub 快照 15% + OpenRouter 10%
4. **成本与性价比（Cost & Value）**：AA 50% + OpenRouter 50%（附智能 vs 成本帕累托散点图）
5. **速度与延迟（Speed & Latency）**：AA 60% + OpenRouter 40%
6. **上下文与特性（Context Window & Openness）**：AA 与 OpenRouter 客观规格交叉核验

> **许可提示（`distributionMode: "local-personal-only"`）**：当前本地构建包含通过本机浏览器渲染与截图抓取的 Artificial Analysis 数据（截图留证位于 `docs/model-leaderboards/snapshots/aa-2026-12-27/`），仅限本机个人 DSH 使用，不得公开推送或上架插件市场。如需公开分发，请切换为 3 源公开合规模式（排除 AA 受限数据）或另行取得 Artificial Analysis 书面再分发授权。
