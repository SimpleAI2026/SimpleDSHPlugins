# Skill Repository Market Spec Delta

## REMOVED Requirements

### Requirement: Filter Repositories By Original GitHub Tags

**Reason**: 直接使用原始 GitHub 标签会把同义写法和低信息量词拆成大量独立选项。

**Migration**: 用「主题标签」替换原始标签选项；已归并的旧标签可在「更多」中搜索并定位到对应主题。仓库原始标签仍保留在现有的卡片及详情展示中。

## ADDED Requirements

### Requirement: Filter Repositories By Canonical Topics

Skill 市场 SHALL 提供恰好 100 个有匹配仓库的主题标签，同义标签及常见拼写变体只对应一个选项；「全部」「无标签」不计入 100 个。用户 SHALL 可单选一个主题或上述两个选项之一。主题以实际原始标签的完整别名匹配，一个仓库可归入多个主题但对同一主题只计一次。选项计数 SHALL 基于全榜单，结果计数基于当前筛选。

#### Scenario: Every topic is unique and supported by the snapshot

- **WHEN** 用户浏览未输入标签查询的完整主题词表
- **THEN** 共 100 个不同的主题选项，每个选项至少能找到一个实际仓库，选项不是重复的大小写、单复数、分隔符写法或无实际含义的占位词
- **AND** 「全部」仍含当前快照的 1,581 个仓库，不因主题映射排除任何仓库

#### Scenario: Aliases match the union of repositories without double counting

- **WHEN** 用户选择「MCP」主题，且有仓库分别只带 `mcp`、只带 `mcp-server` 或同时带两者
- **THEN** 这些仓库均以原排名各出现一次，标签计数不是别名计数相加；不因任意原始标签包含 `mcp` 字样而自动加入结果

#### Scenario: Retain discoverability for a distinct ecosystem

- **WHEN** 用户用原标签 `openclaw` 搜索并选择「OpenClaw」主题，再用主搜索查找 `OPENCLAW/OPENCLAW`
- **THEN** 「OpenClaw」拥有独立的 `openclaw` 标识，不与其他生态合并；主搜索与该主题取交集，仍能找到 `openclaw/openclaw`

#### Scenario: Unmapped raw topics are not treated as missing metadata

- **WHEN** 用户选择「无标签」且未输入仓库关键词
- **THEN** 当前快照仍显示原始 Tags 为空的 432 个仓库（包括 `mattpocock/skills`）；有原始 Tags 但未归入任一主题的仓库不会计入「无标签」，仍可通过「全部」及仓库关键词找到

### Requirement: Discover Topics Without Changing Repository Results

主题选项 SHALL 按仓库数降序、同数按稳定标签标识排列，默认显示「全部」「无标签」与前 20 个主题及「更多」。展开后 SHALL 可分页浏览全部主题，标签选项搜索 SHALL 按标签名称或原始别名做去首尾空白、不区分大小写的子串匹配；标签搜索、翻组和展开／收起 MUST NOT 改变已选筛选、仓库查询或仓库页码。

#### Scenario: Browse the whole vocabulary without repeated shortcuts

- **WHEN** 用户展开「更多」并在无标签查询时逐组浏览
- **THEN** 每组最多 24 个主题，5 组共覆盖 100 个主题，每个主题只出现一次；展开状态不再重复渲染快捷标签
- **AND** 收起后恢复快捷标签；已选非快捷主题仍在结果摘要中可见、可清除

#### Scenario: A legacy alias finds the canonical option

- **WHEN** 用户翻到第二组以后，搜索 `  MCP-SERV  `（`mcp-server` 的部分拼写）
- **THEN** 标签区回到第一组并可选中「MCP」，不出现独立的 `mcp-server` 选项；子串只用于搜索选项，不改变仓库结果或页码，真正选择主题后才按原有规则更新结果并回到第一页

#### Scenario: Filter labels are distinct from GitHub metadata

- **WHEN** 用户选中规范主题后打开任一仓库详情
- **THEN** 筛选和结果摘要标为「主题标签」，卡片与详情仍展示 GitHub 原始标签，而不是以主题词表覆盖源字段

## MODIFIED Requirements

### Requirement: Preserve Independent Market State

在同一次面板挂载期间，切换市场页签 SHALL 保留各自的搜索、筛选、布局与阅读位置，Skill 页签另保留当前结果页码；两边的数据、分类和操作状态 MUST NOT 串用。正在进行的精选插件安装 SHALL 保留原进度和最终结果；切换市场页签 MUST NOT 发起、重试或取消原安装。

#### Scenario: Restore each market after browsing the other one

- **WHEN** 用户在精选插件选择用途和市场分类，切到 Skill 市场选主题标签、搜索并改用列表，随后在两个页签之间往返
- **THEN** 两边恢复各自的筛选、布局与有效阅读位置，互不继承另一个市场的关键词、标签、排名或页码

#### Scenario: A pending plugin install survives a market switch

- **WHEN** 用户显式确认安装一个 DSH 插件，在结果返回前切到 Skill 市场，之后切回「精选插件」
- **THEN** 该插件显示原请求的运行中状态或实际结果，安装调用总共一次；Skill 页签不显示该安装的任何状态
