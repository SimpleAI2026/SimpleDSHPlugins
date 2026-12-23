# Skill Repository Market Spec Delta

## Purpose

让用户在 Star500 的同一面板发现包含 Skill 的热门 GitHub 仓库，按快照中的原始标签和关键词缩小范围。仓库目录与可安装的 DSH 精选插件榜单分开，不对仓库的兼容性或单个 Skill 的可安装性作承诺。

## ADDED Requirements

### Requirement: Separate Markets In The Existing Star500 Panel

Star500 SHALL 在原「精选插件」侧栏入口对应的面板内提供并列的「精选插件」和「Skill 市场」页签，首次打开默认选中「精选插件」，保留「返回对话」。市场页签 SHALL 可用键盘切换，具有可见焦点与可识别的选中态；非活动内容 MUST NOT 进入键盘焦点序列。原 DSH 插件榜单的收录条件、顺序、用途／市场分类、详情和安装行为 MUST NOT 改变。

#### Scenario: The existing entry opens the plugin catalogue by default

- **WHEN** 用户首次点击原侧栏「精选插件」入口
- **THEN** 同一面板上方显示「精选插件」与「Skill 市场」两个页签，默认显示 GitHub Stars > 500 的 204 个 DSH 插件及原有操作，不额外出现侧栏入口

#### Scenario: Keyboard navigation switches market without leaving the panel

- **WHEN** 用户聚焦市场页签并用方向键或 Home／End 切换
- **THEN** 焦点和选中态随活动页签移动，只能操作活动内容，仍可点击「返回对话」回原对话面板

### Requirement: Repository Snapshot Admission And Ranking

「Skill 市场」SHALL 只用随插件构建的 CSV 快照，首版取 `docs/skill-market-2026-12-22.csv`；一行对应一个仓库，按不区分大小写的 `owner/name` 标识。只有 `GitHub Stars` 严格大于 1,000 的仓库 SHALL 入榜。结果 SHALL 依 CSV `排名` 升序保留原名次，符合 Stars 降序、同 Stars 按仓库名不区分大小写排列；筛选、分页和切换视图 MUST NOT 重编号。

#### Scenario: The dated snapshot produces a separate full repository ranking

- **WHEN** 按 2026-12-22 快照生成数据并打开默认无筛选的「Skill 市场」
- **THEN** 榜单总数为 1,581 个不同仓库，原排名 #1 为 `morluto/rea`（507,404 Stars），#1581 为 `officecli/officedex`（1,001 Stars）；没有把仓库展开成 46,127 个 Skill 条目
- **AND** 副标题显示 `GitHub Stars > 1000 的 Skill 仓库，共 1,581 个，按 Star 排名排列。数据来源：docs/skill-market-2026-12-22.csv，更新时间：2026-12-22 20:59（北京时间）`；数量来自生成数据，时间来自已记录的快照时间，不取启动时间或文件修改时间

#### Scenario: Exclude the threshold boundary and retain original ranks

- **WHEN** 数据校验输入包含有效的 1,001、1,000 和 999 Stars 记录，或筛选结果只剩原榜单的部分仓库
- **THEN** 只有大于 1,000 的记录入榜，剩余条目保持 CSV 名次及相对顺序

#### Scenario: Invalid data is rejected at build verification

- **WHEN** 快照缺失必需列、记录列数错误、仓库标识或排名重复（即便重复行之一不满足 Stars 门槛）、数值非法、Stars 与排名顺序冲突、仓库链接不合法，或内置快照与重新生成结果不一致
- **THEN** 数据校验失败并标明来源及错误；不得静默丢错行、猜字段、覆盖为部分榜单或在运行时向 GitHub 补数

### Requirement: CSV Fields In Repository Views

Skill 卡片／列表 SHALL 展示原排名、CSV `仓库` 中的完整 `owner/name`、`Description`、CSV Stars、`Skill 数量` 和该行 GitHub 仓库链接。详情 SHALL 展示以上字段及全部原始 GitHub Tags；卡片内简介全文可读，列表可缩略，详情可见全文。Stars 可简写，但 MUST 提供精确值；空简介 SHALL 显示「暂无简介」，空 Tags SHALL 显示「无标签」，MUST NOT 生成替代简介或分类标签。

#### Scenario: Display CSV text and numbers in card, list and detail

- **WHEN** 用户查看 `openclaw/openclaw` 并在卡片、列表和详情之间切换
- **THEN** 名称大小写、简介原文、#2、396,612 Stars、117 个 Skill 和 GitHub 地址与 CSV 相符；详情的 Tags 与 CSV 顺序一致

#### Scenario: Keep rows with missing optional fields discoverable

- **WHEN** 用户搜索没有 Tags 的 `mattpocock/skills`，或没有简介及 Tags 的 `anthropics/financial-services`
- **THEN** 两行仍在原排名的仓库结果中；缺失字段使用对应空值文案，搜索原名称可找到，不把空值文案当作源简介或真实标签

### Requirement: Filter Repositories By Original GitHub Tags

Skill 分类 SHALL 使用 CSV `Tags` 的实际标签，不映射到用途词表。用户 SHALL 可在「全部」「无标签」或一个真实标签中单选，并可不区分大小写搜索全部真实标签。真实标签按规范化后的完整标签匹配而非子串；有多个 Tags 的仓库可以由各相关标签找到。同一仓库对同一标签只计一次；标签计数基于未筛选的快照，结果计数基于当前筛选。

#### Scenario: Frequently used tags are selectable without expanding the picker

- **WHEN** 用户首次打开「Skill 市场」
- **THEN** 直接显示可点击的「全部」「无标签」和按仓库数降序、同数按标签键字典序排列的前 20 个真实标签（不足则全部显示），以及带下拉图标的「更多」按钮；不使用下拉选择框遮住快捷标签
- **AND** 点击可见标签立即筛选；展开「更多」后显示可搜索和翻组的标签区，收起时恢复快捷标签，不改变当前筛选或仓库页码

#### Scenario: Exact tag filtering and overlapping counts

- **WHEN** 用户选择 `mcp`，再改选 `mcp-server`
- **THEN** 每次只显示确实包含所选完整标签的仓库；同时具有两者的仓库在每次筛选中各出现一次，只含 `mcp-server` 的仓库不因子串命中 `mcp`

#### Scenario: Find a tag outside the initially displayed options

- **WHEN** 用户点击「更多」，翻到第二组或更后的标签选项，再搜索 `  COMPETITOR-ANALYSIS  `
- **THEN** 标签选项回到首组，可选择 `competitor-analysis` 并找到原榜单 #1571 的 `arnabbagxd/Brand-building-skills`；输入或清空标签搜索只重置标签选项组，不改变此前已选标签、仓库结果或仓库页码

#### Scenario: Browse repositories without a GitHub tag

- **WHEN** 用户选择「无标签」且未输入仓库关键词
- **THEN** 当前快照显示 432 个匹配仓库（含 `mattpocock/skills`）；切回「全部」恢复 1,581 个仓库，且计数是仓库数而不是 Skill 数量

### Requirement: Combine Tag And Repository Search

主搜索 SHALL 按完整仓库名或 CSV 简介做去首尾空白、不区分大小写的字面子串匹配，与已选标签取交集。结果摘要 SHALL 报告全量匹配仓库数及已选标签；清除标签 SHALL 保留主搜索。零结果 SHALL 提供「清除搜索与筛选」，恢复全部结果但保留卡片／列表视图。

#### Scenario: A tag and repository keyword narrow results together

- **WHEN** 用户选 `openclaw` 标签并搜索 `OPENCLAW/OPENCLAW`
- **THEN** 只显示满足两项条件的 `openclaw/openclaw`，原仓库总数与标签总数不变；移除标签不清除输入的仓库关键词

#### Scenario: Recover from an empty result

- **WHEN** 当前标签和关键词无共同匹配，用户点击「清除搜索与筛选」
- **THEN** 显示空态及零计数后恢复全榜单第一页，仓库关键词与标签筛选被清空，焦点回到主搜索框，视图模式不变

### Requirement: Browse Ranked Repositories In Both Layouts

Skill 市场 SHALL 默认使用响应式卡片，并支持切换到紧凑列表。两种视图 SHALL 使用相同的结果、页码和顺序，保留筛选及当前阅读条目；所有结果均可通过每页 60 条的本地分页到达，末页不足 60 条时显示剩余项。仓库搜索或标签改变 SHALL 回到第一页并重置至有效阅读位置；窄面板 SHALL 单列、长内容可换行，无横向溢出。

#### Scenario: Reach the last repository without changing its rank

- **WHEN** 用户在无筛选的市场中翻到末页并在卡片／列表间切换
- **THEN** 未筛选时首页含 #1 至 #60，第 27 页含 #1561 至 #1581，可打开 #1581 的仓库详情；匹配总数仍为 1,581，切换不改变页码、当页条目和名次，也不发起网络取数

#### Scenario: A filter applied on a late page results in a valid first page

- **WHEN** 用户在末页选择 `openclaw` 标签或输入仓库关键词
- **THEN** 显示新结果的第一页或可恢复的空态，不停在失效页码或空白滚动位置

### Requirement: Preserve Independent Market State

在同一次面板挂载期间，切换市场页签 SHALL 保留各自的搜索、筛选、布局与阅读位置，Skill 页签另保留当前结果页码；两边的数据、分类和操作状态 MUST NOT 串用。正在进行的精选插件安装 SHALL 保留原进度和最终结果；切换市场页签 MUST NOT 发起、重试或取消原安装。

#### Scenario: Restore each market after browsing the other one

- **WHEN** 用户在精选插件选择用途和市场分类，切到 Skill 市场选真实标签、搜索并改用列表，随后在两个页签之间往返
- **THEN** 两边恢复各自的筛选、布局与有效阅读位置，互不继承另一个市场的关键词、标签、排名或页码

#### Scenario: A pending plugin install survives a market switch

- **WHEN** 用户显式确认安装一个 DSH 插件，在结果返回前切到 Skill 市场，之后切回「精选插件」
- **THEN** 该插件显示原请求的运行中状态或实际结果，安装调用总共一次；Skill 页签不显示该安装的任何状态

### Requirement: Read Only Browsing And Explicit Repository Navigation

Skill 页签 SHALL 只读本地快照；打开面板、搜索、筛选、翻页、切换布局和打开详情 MUST NOT 发起外部或 Host 业务请求。页面 MUST NOT 提供安装、下载、命令复制、已安装查询或模型操作。CSV 文本 SHALL 按纯文本渲染，只有用户主动触发的 `https://github.com/<owner>/<name>` 仓库链接 SHALL 在新窗口／外部浏览器打开，使用 `noopener noreferrer`。

#### Scenario: Browse without a network or plugin manager

- **WHEN** GitHub 不可达或插件管理 Remote 不可用，用户在 Skill 页签浏览、搜索、换页、打开和关闭详情
- **THEN** 快照仍可用，面板业务请求为零，没有安装按钮、命令或安装状态；关闭详情可用 Escape，焦点回到原条目或结果区域

#### Scenario: Open the actual repository by explicit navigation

- **WHEN** 用户点击 `mattpocock/skills` 卡片、列表或详情中的「GitHub 仓库」
- **THEN** 打开 CSV 中的 `https://github.com/mattpocock/skills`，不误开详情、不启动安装；非 GitHub 的或危险协议的 URL 不可成为可点击链接
