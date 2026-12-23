# MCP Repository Market Spec Delta

## Purpose

让用户在 Star500 的同一面板离线发现提供 MCP server 的热门 GitHub 仓库，按主题标签和关键词缩小范围。榜单只反映快照时的仓库热度，不对收录完整性、安全性或与 DSH 的兼容性作承诺。

## ADDED Requirements

### Requirement: MCP Snapshot Admission And Ranking

「MCP 市场」SHALL 只使用随插件构建的本地快照，首版取自 `docs/mcp-market-2026-12-23.md` 的完整表格。一行对应一个仓库，按不区分大小写的 `owner/name` 标识；只有 GitHub Stars 严格大于 1,000 的仓库 SHALL 入榜。结果 SHALL 按来源排名升序排列；筛选、分页和切换视图 MUST NOT 重新编号。

#### Scenario: The dated snapshot produces the full ranking

- **WHEN** 用户首次打开「MCP 市场」且未设筛选
- **THEN** 榜单共 634 个不同仓库，#1 为 `morluto/rea`（508,041 Stars），#634 为 `sbroenne/mcp-server-excel`（1,001 Stars）
- **AND** 副标题显示 `GitHub Stars > 1000 的 MCP 仓库，共 634 个，按 Star 排名排列。数据来源：docs/mcp-market-2026-12-23.md，更新时间：2026-12-23 11:44（北京时间）`，不使用「全部」「完整收录」等说法

#### Scenario: Exclude the threshold boundary

- **WHEN** 来源包含 Stars 为 1,001、1,000 和 999 的有效记录
- **THEN** 只有 1,001 的记录入榜，并保留其来源排名

#### Scenario: A repository listed in several markets

- **WHEN** 同一仓库同时出现在 MCP 市场与另一个榜单，例如 `morluto/rea`
- **THEN** 两个榜单各自按自己的快照显示该仓库的排名和 Stars，不合并也不互相覆盖

### Requirement: Reject Invalid Source Data At Build Time

数据校验 SHALL 在来源表格缺失或不唯一、列不符、排名或仓库重复、数值非法、排序与 Stars 冲突、链接不是对应的 GitHub 仓库根地址，或内置快照与重新生成的结果不一致时失败，并指明来源文件、行号和原因。校验 MUST NOT 跳过错误行、输出部分榜单或联网补数。

#### Scenario: A malformed row stops generation

- **WHEN** 来源表格中某一行缺少一列，或简介中含有未转义的竖线而多出一列
- **THEN** 生成失败并报告该行行号，三份快照均不被改写

#### Scenario: A stale snapshot fails verification

- **WHEN** 来源文档已变化但没有重新生成内置快照
- **THEN** 发布校验失败并提示重新生成，不自动修复文件

### Requirement: Show Source Fields In MCP Views

卡片和列表 SHALL 展示来源排名、完整 `owner/name`、简介、Stars、标签摘要和 GitHub 链接；详情 SHALL 另外展示精确 Stars、完整简介和全部原始标签。空简介 SHALL 显示「暂无简介」，空标签 SHALL 显示「无标签」。MCP 视图 MUST NOT 显示 Skill 数量或来源中不存在的字段。

#### Scenario: Source text is shown as written

- **WHEN** 用户查看 #31 `t8y2/dbx`、#25 `PostHog/posthog` 和 #244 `Ataraxy-Labs/sem` 的详情
- **THEN** `t8y2/dbx` 简介中的 `\|` 显示为普通竖线 `|`；`:hedgehog:` 和 `=&gt;` 按来源文字原样显示，不转换为图标或 HTML

#### Scenario: Repositories with missing fields stay discoverable

- **WHEN** 用户搜索既无简介也无标签的 `brave/brave-search-mcp-server`
- **THEN** 该仓库以 #443 出现并显示对应的空值文案；搜索「暂无简介」不会命中它

### Requirement: Filter MCP Repositories By Topic

MCP 市场 SHALL 提供自己的恰好 100 个主题标签，每个主题在当前快照中至少匹配 3 个仓库；词表 MUST NOT 包含「MCP」主题。主题 SHALL 按原始标签的完整别名匹配，不区分大小写，同一仓库在同一主题中只计一次。用户 SHALL 可单选「全部」「无标签」或一个主题，选项计数基于全榜单。

#### Scenario: Topics help distinguish MCP repositories

- **WHEN** 用户浏览 MCP 市场的全部主题
- **THEN** 共有 100 个不重名的主题，每个主题至少能筛出 3 个仓库，其中没有「MCP」主题
- **AND** Skill 市场仍使用原来的 100 个主题，包括「MCP」

#### Scenario: Browse untagged repositories

- **WHEN** 用户选择「无标签」且未输入关键词
- **THEN** 显示原始标签为空的 91 个仓库，包括 #9 `modelcontextprotocol/servers`

#### Scenario: A repository tagged only as MCP is not untagged

- **WHEN** 仓库有原始标签但没有归入任何主题，例如只带 `mcp-server` 的 `forloopcodes/contextplus`
- **THEN** 它不计入「无标签」，仍可在「全部」中浏览或按关键词找到，详情照常显示原始标签

### Requirement: Browse MCP Results Like The Skill Market

MCP 市场 SHALL 提供与 Skill 市场一致的关键词搜索、主题快捷项与「更多」选项区、卡片／列表切换、每页 60 条的分页、详情弹窗、空态恢复、焦点反馈和标签外观。关键词 SHALL 只匹配仓库名和简介，并与所选主题取交集。

#### Scenario: Reach the last page

- **WHEN** 用户在未筛选时翻到末页，并在卡片和列表之间切换
- **THEN** 第 11 页显示 #601 至 #634；切换视图不改变页码、条目或排名

#### Scenario: Combine a keyword with a topic

- **WHEN** 用户在第 5 页选择一个主题并输入关键词
- **THEN** 结果回到第一页，只包含同时满足两个条件的仓库；移除主题后保留关键词

#### Scenario: Recover from an empty result

- **WHEN** 没有仓库同时满足条件，用户点击「清除搜索与筛选」
- **THEN** 恢复 634 个仓库的第一页，焦点回到搜索框，当前视图不变

### Requirement: Keep MCP Market State Independent

在同一次面板挂载期间，三个市场 SHALL 各自保留搜索、筛选、布局和阅读位置，Skill 与 MCP 市场还 SHALL 各自保留页码。切换页签 MUST NOT 发起、重试或取消精选插件的安装，也 MUST NOT 在其他市场显示安装状态。

#### Scenario: Return to each market where the user left it

- **WHEN** 用户在 Skill 市场翻到第 3 页，在 MCP 市场选择主题并改用列表，再依次返回三个页签
- **THEN** 每个市场恢复自己的条件、视图、页码和阅读位置，互不影响

#### Scenario: A pending install survives browsing MCP repositories

- **WHEN** 用户确认安装一个精选插件，并在结果返回前切到「MCP 市场」再返回
- **THEN** 安装请求总共只发出一次，「精选插件」显示其实际进度或结果

### Requirement: MCP Market Is Read Only

浏览、搜索、筛选、翻页、切换视图和查看详情 MUST NOT 发起网络、Host 或模型请求。MCP 市场 MUST NOT 提供安装、接入 DSH、配置生成、命令复制或已安装状态。来源文字 SHALL 按纯文本显示；只有用户主动点击的对应 GitHub 仓库链接 SHALL 在新窗口打开，并使用 `noopener noreferrer`。

#### Scenario: Browse while offline

- **WHEN** 网络和插件管理接口均不可用，用户在 MCP 市场搜索、筛选、翻页并查看详情
- **THEN** 所有浏览功能照常可用，面板没有发出请求，也没有安装或配置按钮

#### Scenario: Open a repository

- **WHEN** 用户点击 `microsoft/playwright-mcp` 的「GitHub 仓库」
- **THEN** 在新窗口打开 `https://github.com/microsoft/playwright-mcp`，不会同时打开详情
