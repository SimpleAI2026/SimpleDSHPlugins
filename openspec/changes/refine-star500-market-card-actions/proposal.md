# Proposal

## Why

精选插件卡片的「安装」按钮目前位于卡片头部右侧（32px 高），用户希望把它移到底部并缩小到与标签徽标一致的尺寸，同时增加一键复制给 Agent 的「使用提示词」。Skill 市场目前完全只读，用户发现感兴趣的 Skill 仓库后需要手动拼接介绍与安装指令；而本机 DSH 运行时已核实没有安装 Skill 的 CLI 子命令或 Remote 接口，因此应通过真实、可验证的剪贴板提示词把使用与安装意图交给 Agent，而不是伪造「一键安装」或把仓库地址传给只接受 DSH Bundle 的 `installBundle`。

## What Changes

- **精选插件卡片底部操作区**：头部不再渲染「安装」按钮。卡片底部在原「Stars 左置、GitHub 仓库链接右置」底栏之下新增独立操作行：左侧「使用提示词」、右侧「安装」。安装确认、进度、结果与手动命令面板在卡片内按钮区下方展开；点击两个按钮或选择提示词文本均不触发卡片详情弹窗。卡片视图与列表视图共用该结构。
- **精选插件「使用提示词」**：点击只写入剪贴板，不自动跳转或发送对话。提示词格式固定为 `当前插件：<repoUrl>，安装方式：<githubCommand>，介绍其功能以及如何使用`：`<repoUrl>` 取条目的 `repoUrl`，`<githubCommand>` 取 `src/data/install-commands.json` 对应条目的 `githubCommand`。以榜单第 1 名 `nexu-io/open-design#packages/dsh-runtime` 为例，生成结果与需求样例的地址、子目录和命令一致（末尾笔误「比如何使用」已按用户确认修正为「以及如何使用」）。
- **精选插件「安装」行为保留**：仍走现有展开确认 → `pluginManager.installBundle(installSpec, { enabled: true })` 流程，保留同步防重复锁、`安装中…` / `已安装` / 失败 / 取消 / 接口不可用语义、手动安装命令与重启提示；只有位置、尺寸和相邻按钮变化。
- **tag 尺寸按钮**：桌面鼠标／精确指针环境下，「使用提示词」和「安装」按钮与卡片 `.s500-tag` 同尺度：`font-size: var(--s500-text-xs)`（12px）、`line-height: 1.4`、`padding: 2px var(--s500-space-2)`（2px 8px）、`border-radius: var(--s500-radius-sm)`（8px）、1px 边框，取消桌面 `min-height: 32px`（计算外高约 22.8px，与卡片 tag 一致）。按钮保持纯文字、不新增图标（需求中的「安装 icon」按现有「安装」按钮整体尺寸理解，已与需求方确认按按钮尺寸处理）。触屏／粗指针（`pointer: coarse`）环境继续满足既有规范的至少 44×44px 点击目标。
- **Skill 市场增加「使用提示词」和「安装」**：仅 Skill 页签的仓库卡片／列表项底部渲染上述同款操作行（左侧「使用提示词」、右侧「安装」，同 tag 尺寸），头部不放安装按钮。两个按钮都只复制提示词到剪贴板，不直接安装：
  - 「使用提示词」复制：`当前 Skill 仓库：<repoUrl>，介绍其中的 Skill 功能以及如何在 DSH 中使用`。
  - 「安装」复制 Agent 安装提示词：`当前 Skill 仓库：<repoUrl>，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用`。
  - `<repoUrl>` 只使用经现有 `repositoryHref` 校验通过的 `https://github.com/<owner>/<name>` 地址。Skill「安装」成功后按钮只短暂显示「已复制」，MUST NOT 显示「已安装」，MUST NOT 调用 `pluginManager.installBundle` 或 `remote.skills`，MUST NOT 直接读写磁盘、执行命令或抓取仓库。
- **提示词复制反馈**：精选插件与 Skill 市场的提示词复制共用一致的反馈语义——写入成功时当前点击按钮显示「已复制」，2 秒后恢复原文案（重复点击重置计时，组件卸载清理计时器）；剪贴板接口缺失或 Promise 拒绝时不抛未处理异常，在卡片内展示完整、可选择的提示词纯文本并以 `role="status"` 提示「复制失败，请手动选择提示词」，后续复制成功清除失败提示。
- **明确不做（范围边界）**：
  - 不把提示词自动填入或发送到会话输入框，不修改当前会话或 URL。
  - 不新增 Host 工具、Host 服务、配置项、持久化或后台长任务；不在面板内直接安装 Skill 到磁盘，也不执行 `npx skills` 等第三方命令。
  - 不给 MCP 市场或「模型排行」页签增加这两个按钮；MCP 市场继续保持原有只读规范。详情弹窗本次不新增这两个按钮。
  - 不改榜单数据源、排名、筛选、主题词表、分页大小、安装来源映射或模型排行；不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 既有文件。

## Capabilities

### New Capabilities

无（复用既有 capability 路径，不新建近义 capability）。

### Modified Capabilities

- `curated-plugin-market`: 修改 `Install Button`（安装按钮从头行右侧移至底部操作行右侧、桌面尺寸对齐 tag、点击隔离），并新增精选插件「使用提示词」复制与反馈需求。
- `skill-repository-market`: 修改 `Read Only Browsing And Explicit Repository Navigation`（把「禁止一切安装／复制按钮」收窄为「禁止直接安装、下载、执行命令与已安装状态，允许纯本地提示词复制按钮」），并新增 Skill「使用提示词」与「安装」（Agent 安装提示词复制）行为及 MCP 隔离需求。

## Impact

- **受影响代码**（均在获批后实施，本次仅写规划）：
  - `Star500Plugin/src/client/MarketViews.tsx`：`MarketCard` 的头部 `action` 改为底部操作区渲染，扩充 `CARD_CONTROL` 交互隔离范围，保留 `.s500-card-foot` 的 Stars 与链接布局。
  - `Star500Plugin/src/client/CuratedMarket.tsx`：`PluginCard` 改为底部「使用提示词 + 安装」操作行，接入提示词构建与复制反馈；`InstallPanel` 与 `pluginManager` 流程保持原逻辑。
  - `Star500Plugin/src/client/RepositoryMarket.tsx` 与 `Star500Plugin/src/client/index.tsx`：通过显式市场类型或可选操作渲染参数区分 Skill 与 MCP，只有 `skill` 页签传入提示词操作；不把 Skill 仓库交给 `installInfoFor` 或 `getPluginManager`。
  - 提示词构建与剪贴板写入封装为可单测的纯函数／小工具（如新增 `src/client/promptActions.ts` 或就近放入现有工具模块），`src/client/styles.ts` 调整按钮尺寸、底部操作行和失败提示样式，并保证 `@media (pointer: coarse)` 的 44px 规则不被覆盖。
- **测试**：`test/ui.test.mjs` 现有「安装按钮在 `.s500-card-head` 内」「Skill 市场不出现安装按钮或 `/安装|已安装/` 文案」等断言与新需求直接冲突，实施时必须同步更新；新增提示词精确字符串、剪贴板成功/拒绝/接口缺失、2 秒恢复与卸载清理、不打开详情弹窗、Skill 不调用 `installBundle`、MCP 无提示词按钮、桌面 tag 尺寸与粗指针 44px CSS 契约测试。
- **文档、描述与发版（AGENTS.md 4.1）**：同步更新 `Star500Plugin/README.md`（展示项表格、安装按钮位置、Skill 市场「只读、不提供安装按钮」旧说明）和 `package.json` 的 `description`（当前写 `read-only Skill and MCP repository markets`，需改为准确描述 Skill 浏览加提示词复制、MCP 只读）。版本号在当前工作树待发布版本 `0.5.3` 基础上按「新增用户可见能力」升 MINOR 至 `0.6.0`（若实施时基线版本已变，则以当时工作树版本为基线递增，不回退他人未提交改动），同步 `package-lock.json` 顶层 `version` 与 `packages[""].version`、`docs/dsh-market-submission.md` 的 Star500 版本与说明，运行 `npm run build` 重建 `lib/` 并运行 `npm run verify`。
- **DSH 能力证据分级**：
  - 已由本地文档／运行时代码证实：`dsh` CLI 顶层只有 `plugin` 等启动／转发参数，`dsh skill --help` 被当作名为 `skill` 的 profile 启动并报不存在；`ctx.remote.skills` 对应 `SessionSkillCatalog`，仅暴露 `@Remote list` 查询会话可见 Skill，无安装方法；`pluginManager.installBundle` 面向插件 Bundle，非 Bundle 目标会报 `not-bundle`；DSH 文件系统 Skill 默认扫描根按优先级含 `<projectRoot>/.dsh/skills`、`<projectRoot>/.agents/skills`、`<dshHome>/skills`（默认 `~/.dsh/skills`）和 `~/.agents/skills`，目录型 Skill 入口为 `<skill-name>/SKILL.md`；插件现有 `CopyCommandButton` 已验证 `navigator.clipboard.writeText` 的成功／拒绝分支处理模式。
  - 既有未实测项保持原状：README 已注明 `installBundle` Remote 在桌面 App 中是否对第三方插件开放尚未实测，本变更不扩大也不改变该接口承诺。
  - 推断／不承诺结果：提示词交给 Agent 后的实际安装与介绍效果取决于用户粘贴到的会话、模型行为与宿主文件／终端权限；插件只保证提示词内容与复制反馈真实，不把复制动作宣称为已安装，也不校验磁盘上的 Skill 安装结果。
- **OpenSpec 基线现状**：当前 `openspec/specs/` 为空，`openspec list --specs` 返回 `No specs found`，相关基线 change（`add-curated-plugin-market`、`add-star500-skill-market`、`add-star500-mcp-market` 等）尚未归档。本变更沿用这些在途基线的 capability 名称并使用 `MODIFIED` / `ADDED`（与在途 `refine-star500-market-tags` 一致）；归档顺序约束写入 `design.md`。
- **工作树保护**：`Star500Plugin` 当前已有未提交改动（`0.5.3` 版本、`libs/ui` 的 `EmptyState`/`installStyle`/`SegmentedControl` 复用、模型排行相关修改等）。实施时只在现有工作树上做增量修改，不回滚、不覆盖这些改动，也不改动其它插件。
