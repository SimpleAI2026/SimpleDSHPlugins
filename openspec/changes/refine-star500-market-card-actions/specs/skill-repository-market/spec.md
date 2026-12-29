# Skill Repository Market Spec Delta

## MODIFIED Requirements

### Requirement: Read Only Browsing And Explicit Repository Navigation

Skill 页签的快照浏览 SHALL 保持本地只读；打开面板、搜索、筛选、翻页、切换布局、打开详情以及点击「使用提示词」或「安装」复制提示词 MUST NOT 发起外部网络、Host 业务或模型请求。除纯本地提示词复制外，页面 MUST NOT 提供直接安装到磁盘、下载文件、自动执行命令、已安装查询或模型调用；「安装」按钮 SHALL 仅复制 Agent 安装提示词，MUST NOT 调用 `pluginManager.installBundle` 或显示「已安装」。文本 SHALL 按纯文本渲染；只有用户主动触发的 `https://github.com/<owner>/<name>` 仓库链接 SHALL 在新窗口／外部浏览器打开，并使用 `noopener noreferrer`。

#### Scenario: Browse without a network or plugin manager

- **WHEN** GitHub 不可达或插件管理 Remote 不可用，用户在 Skill 页签浏览、搜索、换页、打开和关闭详情
- **THEN** 快照仍可用，面板业务与网络请求为零，浏览功能正常；卡片底部提供「使用提示词」与「安装」提示词复制按钮，但没有直接安装执行、下载或已安装状态；关闭详情可用 Escape，焦点回到原条目或结果区域

#### Scenario: Open the actual repository by explicit navigation

- **WHEN** 用户点击 `mattpocock/skills` 卡片、列表或详情中的「GitHub 仓库」
- **THEN** 以 `target="_blank"` 和 `rel="noopener noreferrer"` 打开 CSV 中的 `https://github.com/mattpocock/skills`，不误开详情、不触发提示词复制或安装；非 GitHub 的或危险协议的 URL 不可成为可点击链接

## ADDED Requirements

### Requirement: Skill Prompt And Agent Install Copy Actions

Skill 每张仓库卡片／列表项 SHALL 在底部原 Stars 与 GitHub 链接行下方的独立操作行提供左侧「使用提示词」和右侧「安装」，头部 MUST NOT 放这两个按钮。`<repoUrl>` 取通过现有仓库地址校验的 `https://github.com/<owner>/<name>`。「使用提示词」SHALL 复制 `当前 Skill 仓库：<repoUrl>，介绍其中的 Skill 功能以及如何在 DSH 中使用`；「安装」SHALL 复制 `当前 Skill 仓库：<repoUrl>，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用`。

#### Scenario: Skill usage prompt copies exact text

- **WHEN** 剪贴板可用时，用户在 Skill 市场点击 `mattpocock/skills` 卡片底部左侧的「使用提示词」
- **THEN** `writeText` 恰好收到一次 `当前 Skill 仓库：https://github.com/mattpocock/skills，介绍其中的 Skill 功能以及如何在 DSH 中使用`，按钮短暂显示「已复制」，未打开详情、未调用 `installBundle`、未发起网络或 Host 业务请求

#### Scenario: Skill install button copies Agent install prompt only

- **WHEN** 在监视 `pluginManager.installBundle`、`remote.skills` 与网络传输的环境中，用户点击多 Skill 仓库 `openclaw/openclaw` 底部右侧的「安装」
- **THEN** 剪贴板收到的文本精确等于 `当前 Skill 仓库：https://github.com/openclaw/openclaw，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用`；按钮短暂显示「已复制」后恢复「安装」，全程不显示「已安装」，`installBundle`、`remote.skills` 与网络调用次数均为 0

#### Scenario: Skill header and detail do not duplicate bottom actions

- **WHEN** 用户查看 Skill 市场的卡片、列表行以及打开的详情弹窗
- **THEN** 卡片／列表项头部 `.s500-card-head` 内没有「安装」或「使用提示词」按钮，底部操作行顺序为左「使用提示词」、右「安装」，详情弹窗内不新增这两个按钮

### Requirement: Skill Prompt Copy Feedback And Sizing

Skill 两个提示词按钮 SHALL 在写入成功后显示「已复制」并在 2 秒后恢复原文案（重复点击重置计时、卸载清理计时器）；剪贴板缺失或拒绝时 MUST NOT 抛出未处理异常，SHALL 在卡片内展示对应的完整可选中提示词纯文本及 `role="status"` 的「复制失败，请手动选择提示词」，后续成功复制 SHALL 清除失败提示。两按钮在桌面精确指针下 SHALL 与卡片 `.s500-tag` 同尺度（12px 字号、1.4 行高、2px 8px 内边距、8px 圆角、1px 边框、无 32px 最小高度），粗指针下保持至少 44×44px 点击区域；按钮与反馈区交互 MUST NOT 触发详情弹窗。

#### Scenario: Skill install prompt copy recovers from clipboard denial

- **WHEN** 用户点击 Skill 底部「安装」时第一次 `writeText` 拒绝、第二次成功，随后推进 2 秒计时
- **THEN** 第一次后无未处理异常，卡片内显示完整 Skill 安装提示词与「复制失败，请手动选择提示词」（`role="status"`），不出现「已安装」；第二次后失败提示与反馈文本消失、按钮显示「已复制」，满 2 秒恢复「安装」

#### Scenario: Skill bottom buttons match tag size and avoid opening detail

- **WHEN** 检查非粗指针与 `pointer: coarse` 的按钮 CSS 规则，并点击两个按钮及复制失败时的提示词文本
- **THEN** 非粗指针下两按钮与 `.s500-tag` 的字号、行高、内边距、圆角一致且无 32px 最小高度，粗指针下宽高均不小于 44px；上述点击均未打开详情弹窗，点击卡片非交互区域仍可正常打开详情

### Requirement: Skill Prompt Actions Stay Isolated From Other Markets

Skill 的「使用提示词」、提示词版「安装」按钮及其复制反馈 MUST 仅出现在「Skill 市场」页签；「MCP 市场」与「模型排行」MUST NOT 出现这些按钮或 Skill 提示词内容。MCP 市场的只读约束、精选插件的安装进度与防重复调用以及各市场独立的筛选、页码和阅读位置 MUST NOT 受 Skill 提示词复制影响。

#### Scenario: MCP market remains read only without prompt buttons

- **WHEN** 用户切到「MCP 市场」，浏览卡片、列表并打开详情
- **THEN** MCP 页签内没有「使用提示词」按钮，也没有用于复制安装／接入提示词的「安装」按钮，没有提示词文本块；所有按钮的可访问名称与文本均不含「使用提示词」或「安装」，原 MCP 只读断言继续通过

#### Scenario: Switching markets does not mix prompt feedback or plugin installs

- **WHEN** 用户在 Skill 市场触发一次提示词复制后切到「MCP 市场」与「精选插件」，在精选插件确认安装一个插件（结果返回前再切走并切回），随后再切回 Skill 市场
- **THEN** MCP 与精选插件卡片不显示 Skill 的提示词或复制反馈，`installBundle` 全程只被调用一次且只在精选插件上执行，Skill 与 MCP 各自恢复原有页码、筛选和有效阅读位置
