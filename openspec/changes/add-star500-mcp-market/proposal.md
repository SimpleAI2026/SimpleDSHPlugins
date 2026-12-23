# Proposal

## Why

Star500 面板已有「精选插件」和「Skill 市场」，但用户还不能在这里发现热门的 MCP server 仓库。`docs/mcp-market-2026-12-23.md` 已整理出 634 个 GitHub Stars > 1000 的 MCP 仓库，可以沿用 Skill 市场的浏览方式离线提供。

## What Changes

- 在现有面板增加第三个一级页签，顺序为「精选插件｜Skill 市场｜MCP 市场」。默认仍打开「精选插件」，不增加侧栏入口或 DSH 设置页入口。
- 「MCP 市场」收录来源表中 Stars **严格大于 1,000** 的仓库，一行一个仓库，当前为 634 个。排名、仓库名、简介、Stars、Tags 和 GitHub 地址均取自该表。来源没有 Skill 数量这类字段，界面不显示也不编造。
- 搜索、主题标签筛选、「无标签」、卡片／列表、每页 60 条、详情弹窗、键盘操作和空态与 Skill 市场一致，两边的浏览状态互不影响。
- MCP 市场使用**自己的 100 个主题标签**，不直接套用 Skill 词表。榜单里全是 MCP 仓库，因此不设「MCP」主题；补上 OCR 与 PDF、游戏开发、网页搜索等 Skill 词表没有的主题。
- 只读浏览：不提供安装、一键接入 DSH、MCP 配置片段、命令复制或已安装状态。来源表没有启动命令、传输方式或凭据要求，不能据此生成可用配置。
- 不做：在线刷新榜单、调用 GitHub 或 MCP 市场接口、跨榜单合并去重、修改来源文档、修改 Skill 市场的数据或词表。

## Capabilities

### New Capabilities

- `mcp-repository-market`：在 Star500 面板离线浏览 MCP 仓库快照，按主题标签和关键词筛选，查看详情并跳转 GitHub。

### Modified Capabilities

- `skill-repository-market`：面板的一级页签由两个增为三个，其余 Skill 市场行为不变。

## Impact

- 只涉及 `Star500Plugin` 的数据生成与校验、Web Client、测试、发布物，以及相应的 README 和投稿文档。不新增运行时依赖、Host 工具、Remote 方法、Slot 或配置项。
- Client 产物现为 1,274,458 字节。MCP 快照按现有格式序列化约 382 KB，预计产物增至约 1.65 MB（估算，以构建结果为准）。
- 本变更建立在工作区中**尚未提交**的 Skill 市场代码之上（`add-star500-skill-market`、`refine-star500-market-tags`），两者的真实 GUI 验收仍未完成。
- 来源表并非全量：文档写明有 61,394 个 Glama 条目尚未查到 GitHub 信息，MCP Market 也没有拿到数据。界面和发布说明不得宣称「收录全部」MCP server。
