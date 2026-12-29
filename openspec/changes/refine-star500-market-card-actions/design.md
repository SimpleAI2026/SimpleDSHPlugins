# Design

## Context

动机与已确认的产品取舍见 `proposal.md`（含「Why / What Changes」中的三项用户确认：Skill「安装」复制 Agent 安装提示词、点击仅复制并修正「比如何使用」笔误、独立底部操作行且保留原底栏）。行为规范见 `specs/curated-plugin-market/spec.md` 与 `specs/skill-repository-market/spec.md`。本文件只说明如何实现以及为什么这样实现。

现状关键事实（已通过只读代码与运行时检查确认）：

- `MarketCard`（`Star500Plugin/src/client/MarketViews.tsx:69`）只有两个内部调用方：`CuratedMarket.tsx` 的 `PluginCard`（传 `action` 头部安装按钮与 `children` 安装面板）和 `RepositoryMarket.tsx`（Skill 与 MCP 共用，不传 `action`）。`MarketCard` 当前结构为 `header`（`RankBadge` + `h3` + `action`）→ `.s500-meta` → `.s500-desc` → `children` → `footer.s500-card-foot`（`StarCount` + `ExternalLink`）。
- 卡片点击打开详情的守卫是 `CARD_CONTROL = 'button, a, input, textarea, select, label, [role="button"], .s500-install-panel'` 加文本选区非空判断；键盘打开详情要求 `event.target === event.currentTarget`。
- `.s500-tag`（`styles.ts:488`）为 `font-size: var(--s500-text-xs)`（12px）、`line-height: 1.4`、`padding: 2px 8px`、`border-radius: 8px`；卡片视图下 `.s500-tag` 另有 1px 边框，计算外高约 `16.8 + 4 + 2 = 22.8px`。`.s500-install` 目前为 `min-height: 32px; padding: 4px 12px`。
- `@media (pointer: coarse)` 块中已有 `.s500-panel-host button { min-width: 44px; min-height: 44px }`（优先级 `(0,1,1)`）及一组按钮类的 `min-height: 44px`；`polish-star500-market-visuals` 规范要求粗指针下所有可见按钮 ≥44×44px。
- `curated.json` 共 204 条，`install-commands.json` 的 `commands` 与 204 条一一对应，且每条都有非空 `githubCommand`（全部为 `dsh plugin --profile web add github:...`，子目录条目带 `#path:/...`）。第 1 名 `repoUrl` 为 `https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime`，其 `githubCommand` 正是 `dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime`。部分条目（如第 2 名 `tt-a1i/archify`）`repoUrl` 为仓库根，但 `githubCommand` 带正确的 `#path:` 子目录。
- `repositoryHref(entry)`（`repositoryFilter.ts:14`）已严格校验 `owner/name` 形状与 `repoUrl === https://github.com/${entry.name}`，合法时返回该 HTTPS 地址，否则返回空串；1,581 条 Skill 快照均通过构建期校验。
- DSH 运行时边界：CLI 无 `dsh skill` 子命令；`ctx.remote.skills`（`SessionSkillCatalog`）仅有 `@Remote list`；`pluginManager.installBundle` 只接受 DSH Bundle spec。DSH Skill 发现根包含 `<projectRoot>/.dsh/skills`、`<projectRoot>/.agents/skills`、`<dshHome>/skills`（默认 `~/.dsh/skills`）和 `~/.agents/skills`，目录型 Skill 入口为 `<dir>/SKILL.md`。
- 工作树中 `Star500Plugin` 已有未提交改动（`package.json`/`package-lock.json` 版本为待发布 `0.5.3`，`CuratedMarket.tsx`、`RepositoryMarket.tsx` 引入了 `libs/ui` 的 `EmptyState`，`MarketViews.tsx` 引入了 `SegmentedControl`，`index.tsx` 引入了 `installStyle`，另有模型排行改动与已重建的 `lib/client.js`）。

## Goals / Non-Goals

**Goals:**

- 用一个共享的底部操作区骨架同时服务精选插件与 Skill 仓库，但让两类条目的按钮语义、样式类名和状态完全隔离。
- 提示词字符串集中由可单测纯函数生成，所有 204 个插件与 1,581 个 Skill 仓库都不会拼出 `undefined`、丢失子目录或使用未校验 URL。
- 剪贴板成功、延迟成功／失败乱序、拒绝、接口缺失、重复点击、卸载清理都有确定行为，且失败时用户能手动选中文本复制。
- 桌面精确指针尺寸对齐卡片 tag，粗指针 44px 可达性、键盘焦点、强制颜色与减少动效规则不被破坏。
- 在现有未提交工作树上做增量修改，发版产物（`lib/`、版本三处、`docs/dsh-market-submission.md`、README）与测试一起收口。

**Non-Goals:**

- 不实现 DSH 原生 Skill 安装器、Host 侧 `git clone`/解压器或会话内自动执行器；不引入第三方 Skill 安装 SDK 或网络依赖。
- 不改 `pluginManager.installBundle` 的调用协议、确认文案、安装来源优先级或防重复锁机制。
- 不改 `MarketDialog` 详情弹窗内部操作（详情仍展示原字段与链接；精选详情的安装命令复制保持原样）。
- 不为本变更做整仓 OpenSpec 基线迁移或手工创建 `openspec/specs/` 主规格。

## Decisions

### 1. `MarketCard` 底部操作区：明确 DOM 顺序与可选渲染

把 `MarketCard` 的 `action?: ReactNode` 更名为语义明确的 `actions?: ReactNode`（仅两个内部调用方，TypeScript `typecheck` 能兜底漏改；不保留会在头部渲染的兼容分支，避免误把新按钮又放回头部）。卡片内部顺序固定为：

```tsx
<article className="s500-card" ...>
  <header className="s500-card-head"><RankBadge rank={entry.rank} /><h3 ... /></header>
  <div className="s500-meta">{meta}</div>
  <p className="s500-desc" ...>{description}</p>
  <footer className="s500-card-foot"><StarCount stars={entry.stars} /><ExternalLink ... /></footer>
  {actions ? <div className="s500-card-actions" role="group" aria-label={`${entry.name} 的操作`}>{actions}</div> : null}
  {children}
</article>
```

设计要点与理由：

- `.s500-card-foot` 保留原有 `margin-top: auto`、`border-top` 与左右布局；当卡片内容较短时，底栏连同操作行一起贴向底部。`.s500-card-actions` 位于底栏之下、`{children}`（安装面板／提示词失败反馈）之上，因此按钮是常态下卡片最底一行，点击「安装」后面板在按钮正下方展开，按钮位置不跳动。
- `actions` 为空／`undefined` 时**不渲染** `.s500-card-actions` 容器，保证 MCP 卡片 DOM 中不存在空操作栏，原有间距与测试选择器不受影响。
- `CARD_CONTROL` 追加 `.s500-card-actions, .s500-prompt-feedback`。按钮虽已被 `button` 命中，但失败反馈中的 `<code>` 文本不在原选择器内；加入 `.s500-prompt-feedback` 后，用户点击提示词文本或点击拖拽选字的起点都不会冒泡触发打开详情弹窗。原有非空选区判断保留，继续保护正常文字选择。
- 列表视图沿用同一 `MarketCard` 结构，不复制第二套操作组件；列表下沿用 `.s500-grid[data-view='list'] .s500-card-foot` 去边框的紧凑规则，并为 `.s500-grid[data-view='list'] .s500-card-actions` 保持紧凑间距即可。头部移除按钮后，列表行增加的是底部操作行，净增高度约一个 tag 按钮行（约 23px + gap），不破坏单行缩略名称与简介规则。
- `role="group"` 配 `aria-label`（含条目名）便于读屏用户识别操作组。两个提示词按钮**省略 `aria-label`**，直接以可见按钮文本作为可访问名称，天然满足 Label in Name 且在「已复制」反馈期间不会与可见文本错位；列表定位交给外层操作组的条目名标签。精选真实「安装」按钮保留现有 `aria-label` 规则（含插件名，且前缀与可见文案「安装／已安装」一致）；Skill 按钮一律不加掩盖可见文本的 `aria-label`。

备选方案：把两个按钮塞进原 `.s500-card-foot` 同一 flex 行 → 否决，窄卡片下 Stars、GitHub 链接和两个按钮挤压换行，且违背已确认的「独立操作行 + 保留原底栏」。把按钮放在 `.s500-card-foot` 上方 → 否决，那样最底一行仍是链接而非用户要求的底部按钮。

### 2. 提示词构建：纯函数集中模板，地址先校验

新增 `Star500Plugin/src/client/promptActions.ts`，只放纯函数、类型与剪贴板写入小工具（不依赖 React，方便直接单测）：

- `pluginUsagePrompt(plugin: { repoUrl: string }, info: { githubCommand: string } | undefined): string | undefined`
  - 当 `plugin.repoUrl` 以 `https://`（或既有 `isSafeHttpUrl` 接受的 http/https）开头且 `info?.githubCommand?.trim()` 非空时，精确返回：
    ``当前插件：${plugin.repoUrl}，安装方式：${info.githubCommand}，介绍其功能以及如何使用``
  - 显式使用 `githubCommand` 而非 `installSpec` 或 `installCommands[0]`：用户样例给的就是 GitHub 子目录地址加 `dsh plugin --profile web add github:...#path:...` 命令；`githubCommand` 在全部 204 条中都存在，并保留子目录 `#path:`，不会因 npm 优先策略变成包名而丢失与仓库地址对应的源码路径。
  - 防御分支：若字段缺失／非法返回 `undefined`，调用方禁用「使用提示词」按钮（不拼出含 `undefined` 的提示词，也不弹错误打断浏览）。另在单测中对全部 204 条断言返回非空且包含对应 `repoUrl` 与 `githubCommand`。
- `skillUsagePrompt(repo: Repository): string | undefined` 与 `skillInstallPrompt(repo: Repository): string | undefined`
  - 两者内部统一先取 `const href = repositoryHref(repo)`；`href` 为空时返回 `undefined`（按钮禁用），否则以 `href` 作为 `<repoUrl>`。这样复用现有强校验，即使未来调用方传入非 GitHub 根地址的 mock 数据也不会把危险或错误 URL 写进提示词。
  - 「使用提示词」模板：``当前 Skill 仓库：${href}，介绍其中的 Skill 功能以及如何在 DSH 中使用``。
  - 「安装」模板（固定字符串常量，便于逐字测试）：
    ``当前 Skill 仓库：${href}，请阅读仓库 README 和其中的 SKILL.md，将适合的 Skill 安装到 DSH 可识别的 skills 目录（用户级 ~/.dsh/skills/<skill-name>/ 或当前项目 .dsh/skills/<skill-name>/，保留 SKILL.md 及所需附属文件），安装后介绍其功能以及如何使用``
- **为什么保留字面量 `<skill-name>` 而不替换成 `repo.name`**：榜单条目是整个仓库，例如 `openclaw/openclaw` 含 117 个 Skill；单个 Skill 的目录名与相对路径在仓库子目录里，快照中只有仓库根地址和 `skillCount`，没有逐 Skill 路径。字面量 `<skill-name>` 是写给 Agent 的路径模式占位符，配合「阅读仓库 README 和其中的 SKILL.md」让 Agent 按实际 Skill 目录落盘；把仓库名直接当 skill 目录名会在多 Skill 仓库上指错位置。
- 所有提示词只通过 React 文本节点渲染（`<code>{prompt}</code>`），绝不使用 `dangerouslySetInnerHTML`，仓库名／简介中的特殊字符不会变成 HTML 或额外链接。提示词只写剪贴板，从不调用 `navigator.clipboard.readText`。

### 3. 剪贴板写入与每卡单实例反馈状态机

在 `promptActions.ts` 中导出 `writePromptToClipboard(text: string): Promise<boolean>`：检查 `typeof navigator !== 'undefined'` 且 `typeof navigator.clipboard?.writeText === 'function'`，调用时用 `.call(navigator.clipboard, text)` 保留接收者（与现有 `CopyCommandButton` 一致），`try/catch` 包住同步抛错与异步 reject，成功 `true`、失败 `false`，永不向外抛异常。

在 `MarketViews.tsx` 中实现并导出共享的提示词操作 Hook `usePromptCopyFeedback()` 与失败反馈组件 `PromptCopyFeedback`（供 `CuratedMarket` 与 `RepositoryMarket` 复用，避免两处复制状态逻辑产生偏差；`promptActions.ts` 保持无 React 依赖的纯 TS 模块）：

- 每张卡片只持有一个提示词反馈状态（两个提示词按钮共用）：
  `{ kind: 'idle' } | { kind: 'copied'; source: 'usage' | 'install' } | { kind: 'failed'; source: 'usage' | 'install'; prompt: string }`。
- `timerRef` 保存 2000ms 超时句柄，`attemptRef` 保存单调递增的点击序号，`feedbackId = useId()`：
  - 点击某提示词按钮：先 `clearTimeout(timerRef.current)`，`const attempt = ++attemptRef.current`，`void writePromptToClipboard(text).then((ok) => { if (attempt !== attemptRef.current) return; ... })`。
  - `ok === true`：置 `{ kind: 'copied', source }`，新建 `setTimeout`（2000ms）把状态重置为 `{ kind: 'idle' }` 并清空 `timerRef`。
  - 每次点击开始时先将状态置回 `{ kind: 'idle' }`（清掉上一轮失败提示与 `aria-describedby` 关联），再启动本次 `writeText`；若本次失败再写入新的 `failed` 状态。
  - `ok === false`：置 `{ kind: 'failed', source, prompt: text }`（不启动恢复计时，因为用户需要时间去手动选中文本；失败提示保持到下一次点击开始、成功复制或组件卸载）。
  - **乱序防护**：`attempt !== attemptRef.current` 直接丢弃过期 Promise 结果。这样第 1 次慢 reject 不会覆盖第 2 次快 success 的「已复制」，反之旧 success 也不会覆盖新失败。备选方案（不做序号守卫）在慢剪贴板权限弹窗场景会出现错误回跳，故不采用。
  - `useEffect` 卸载清理：清除 `timerRef.current` 并令 `attemptRef.current += 1`，使卸载后才返回的 Promise 也不会再 `setState`。
- 渲染：
  - 被复制成功对应的那一个按钮文本变为 `已复制`；另一个按钮保持原文案。定时器到期恢复 `idle` 后各自回到原文案。
  - 精选真实「安装」按钮**不参与**提示词 `source` 的 `copied` 显示（`source` 对精选卡片固定只有 `'usage'`），因此它的 `安装 / 安装中… / 已安装` 完全由原有 `InstallState` 驱动。
  - `failed` 时，在 `.s500-card-actions` 之后（与 `children` 同区，顺序放在安装面板之前）渲染一个 `.s500-prompt-feedback`（`role="group"`，`aria-label="提示词复制反馈"`）：
    - `<span id={feedbackId} className="s500-copy-error" role="status">复制失败，请手动选择提示词</span>`；
    - `<code className="s500-prompt-text">{prompt}</code>`（完整提示词纯文本，`user-select: all`、`white-space: pre-wrap`、`overflow-wrap: anywhere`，可选中复制）。
    - 触发失败的按钮带 `aria-describedby={feedbackId}`（仅 failed 时），复用现有 `CopyCommandButton` 的无障碍关联模式；下次点击开始时清除旧失败块，若本次成功则进入「已复制」，若本次再失败则显示本次完整提示词。
- 组件状态归属与 Hooks 规则：
  - 精选卡片的提示词反馈通过 `PluginCard` 内无条件调用 `usePromptCopyFeedback()` 持有，不放进 `CuratedMarket` 的 `installs` Map——它与 `InstallState` 正交，切筛选卸载后重置即可，不需要跨筛选持久化，也不会污染 `inFlight` 防重复锁；`MarketCard` 的 `children` 传入 fragment（先 `PromptCopyFeedback`、后原 `InstallPanel`），使失败反馈紧邻操作行下方、安装面板仍正常展开。
  - Skill 与 MCP 拆成 `RepositoryMarket.tsx` 内部并列的两个卡片子组件：`SkillRepositoryCard`（无条件调用 `usePromptCopyFeedback()`，传 `actions` 与 `PromptCopyFeedback` 作为 `children`）和原只读卡片分支组件 `RepositoryBrowseCard`（不调用提示词 Hook、不传 `actions`/`children`）。`visible.map` 按 `kind === 'skill'` 选择渲染哪一个并统一以 `repo.id` 为 `key`——绝不在同一组件内按 `kind` 条件调用 Hook。筛选、翻页或换 `key` 时状态按条目隔离；切市场页签时现有 `Panel` 用 `hidden`/`inert` 隐藏而非卸载已挂载市场，2 秒计时照常结束恢复，不会卡住「已复制」。
  - 时间测试：组件里用全局 `setTimeout`/`clearTimeout`（浏览器环境即 `window` 计时器），测试通过 jsdom `window.setTimeout` 或注入计时器参数／Node mock timers 驱动，不引入假时钟依赖包。

### 4. 样式类名隔离与 tag 尺寸 CSS

类名约定（避免与现有测试和状态语义串用）：

- 两个精选按钮：「使用提示词」用 `.s500-card-action-btn.s500-prompt-copy`；精选真实「安装」用 `.s500-card-action-btn.s500-install`（保留 `is-installed` 修饰类与 `.s500-install` 查询钩子，仅去掉 32px 最小高度与旧 4px/12px 内边距）。
- 两个 Skill 提示词按钮：「使用提示词」用 `.s500-card-action-btn.s500-prompt-copy`；Skill「安装」用 `.s500-card-action-btn.s500-skill-prompt-install`（**不用** `.s500-install`、**不加** `is-installed`）。这样 `.s500-install` 在 DOM 中继续只代表真实 DSH Bundle 安装按钮，既有测试和辅助脚本能靠它区分两类「安装」；Skill 安装提示词按钮永远不会获得 `.is-installed` 的「已安装」样式语义。

`styles.ts` 调整（默认规则面向非粗指针，粗指针媒体查询位置在其后且优先级足够）：

```css
.s500-card-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--s500-space-2);
}
.s500-card-action-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 0;
  padding: 2px var(--s500-space-2);
  border: 1px solid var(--s500-border-strong);
  border-radius: var(--s500-radius-sm);
  font-size: var(--s500-text-xs);
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--s500-dur-fast) var(--s500-ease-out), border-color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-prompt-copy {
  background: var(--s500-surface);
  color: var(--s500-text);
}
.s500-prompt-copy:hover {
  background: var(--s500-surface-2);
  border-color: var(--s500-accent-strong);
}
.s500-prompt-copy:disabled,
.s500-skill-prompt-install:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.s500-skill-prompt-install {
  border-color: var(--s500-accent-strong);
  background: var(--s500-accent-soft);
  color: var(--s500-accent-strong);
}
```

- `.s500-install` 原规则改为与上面一致的紧凑尺寸（保留 `--s500-action-bg` 实色底与 `--s500-on-action` 白字、hover/active/disabled、`is-installed` 浅色态），确保 `.s500-install` 自身不再声明 `min-height: 32px` 或 `min-height: 32px` 计算来源（规格明确要求 `.s500-install` 不带 `min-height: 32px`；直接改 `.s500-install` 块最干净，再组合 `s500-card-action-btn` 类或直接让 `.s500-install` 复用同一组声明，避免 CSS 覆盖顺序猜测）。**落地做法**：把尺寸声明直接写进 `.s500-card-action-btn`，`.s500-install` 块删除 `min-height: 32px` 与 `padding`、只保留配色和交互态，DOM 上同时带两个类。
- `.s500-skill-prompt-install` 复用现有 `is-installed` 同款的 `--s500-accent-soft` / `--s500-accent-strong` 配色对（该配色对在原视觉规格中已满足浅深色 ≥4.5:1 文字对比度），但只是静态按钮配色而非状态类；若希望读屏／视觉测试完全不误解，可用 `color-mix` 或现有 token，禁止引入硬编码浅底白字。
- 粗指针兼容：`.s500-card-action-btn` 优先级 `(0,1,0)`，`min-height: 0` 会被 `@media (pointer: coarse)` 中 `.s500-panel-host button`（`(0,1,1)`，且位置更靠后）覆盖为 `44px`；为稳妥与自文档化，同时把 `.s500-prompt-copy, .s500-skill-prompt-install` 加进现有 `@media (pointer: coarse)` 的 `min-height: 44px` 选择器组（`.s500-card-action-btn` 也在组内可加，注意组内只写 `min-height` 不覆盖字号/内边距）。不在紧凑类上写固定 `height`（`height: 23px` 会破坏 44px 点击高度），只通过字号/行高/内边距自然形成约 22.8px 外高。
- `.s500-prompt-feedback` 样式：与 `.s500-install-panel` 一致的轻量容器（`padding: var(--s500-space-3)`、细边框、`border-radius: var(--s500-radius-sm)`、`background: var(--s500-surface-2)`、`cursor: default`），内部 `<code>` `display: block; margin-top: var(--s500-space-2); user-select: all;`。该容器样式放在 `@media (pointer: coarse)` 之前，且不给内部元素加按钮最小尺寸。
- 既有焦点（`:focus-visible` 2px outline）、`forced-colors`、`prefers-reduced-motion` 规则已覆盖 `.s500-panel-host button`，新按钮自动继承，不新增第二圈 box-shadow 焦点。

### 5. Skill 与 MCP 显式分流，不触碰插件管理器

- `src/client/index.tsx` 的 `REPOSITORY_MARKETS` 增加显式判别字段：`skill: { ..., kind: 'skill' }`、`mcp: { ..., kind: 'mcp' }`。`RepositoryMarket` 的 props 类型 `RepositorySnapshot` 增加 `kind: 'skill' | 'mcp'`。
- **不用** `noun === 'Skill 仓库'` 字符串判断市场类型——文案调整不应改变权限／操作边界；显式 `kind` 让类型系统和测试都清晰。
- `RepositoryMarket` 仅在 `kind === 'skill'` 时给 `MarketCard` 传 `actions`（包含共享提示词复制组件的两个按钮）以及可能的提示词失败反馈节点；`kind === 'mcp'` 时 `actions` 与反馈节点均为 `undefined`。`MarketCard` 收到 `undefined` 不渲染 `.s500-card-actions`。
- `RepositoryMarket` **不接收** `getPluginManager` prop，也不导入 `install.ts` 的 `installInfoFor` / `runInstall`；`index.tsx` 仍只把 `getPluginManager` 传给 `CuratedMarket`。Skill 组件树内没有任何路径能拿到 `pluginManager`，从结构上保证 `installBundle` 调用为零。
- 测试可在 `mount({ ... })` 的 `ctx.get` 中对 `'remote.skills'` 返回 spy、`ctx.remote` 也挂同名 spy（现有代码不读 `remote.skills`，测试验证其从未被读取或调用），配合 `observeNetwork: true` 验证 Skill 点击两个按钮后 `network.length === 0`、`installBundle` 调用为 0。

### 6. 规范要求的横切边界核对（本变更如何落点）

| 核对项 | 本变更设计落点 |
| --- | --- |
| 插件目录与 bundle 形态 | 目录保持 `Star500Plugin/`，包名 `dsh-star500-plugin`；`package.json` 的 `type: "module"`、`main: "./lib/index.js"`、`exports["./client"]`、`dsh.bundle.patch: "./cordis.patch.yml"` 与 `cordis.patch.yml`、`engines` 均不变。改动只在 Web Client 源码、`styles.ts`、测试、README/描述/版本与构建产物 `lib/`。Host `src/host/index.ts` 不改。 |
| 外部／本地服务客户端边界 | 不接入 ComfyUI、motion-anything 或任何外部 HTTP/WS 服务，不内嵌第三方运行时。提示词复制只用浏览器本地 `navigator.clipboard.writeText`（不联网、不读剪贴板）。插件安装继续复用现有可选 `remote.pluginManager`（Remote 由宿主提供）；Skill 安装交由用户把提示词粘贴给自己的 Agent 会话执行，Star500 自身不充当本地安装服务客户端。 |
| 工具面（Host 工具与 Client slot） | 不新增 `defineTool`、不改 `inject`、不注册新工具或 `tool.call.toolview`；Client 仍只用文档与代码已证实的 `slots.inject('main')` 和 `slots.inject('sidebar.panellist')`。`dsh` CLI 与 Remote 能力均按本机实测事实引用，不自造 `dsh skill` 或 `skills.install` API。 |
| 长任务／取消 | 不引入 `ctx.jobs`、后台长任务或新取消协议。原有 `installBundle` 运行中状态、`inFlight` 同步防重复锁及「安装中切页签不中断」保持不变。剪贴板写入是短 Promise，用 `attemptRef` 序号丢弃过期结果、用 `clearTimeout` + 卸载清理管理 2 秒反馈计时；不伪造 `AbortSignal` 能取消系统剪贴板行为。 |
| 配置项与持久化 | 不新增 Cordis 配置 schema、`Config` 类型、`.env`、profile 配置项或 `localStorage`/`sessionStorage` 持久化。所有按钮反馈只存内存组件 state。 |
| 分阶段验收 | 见「Migration Plan / 分阶段验收」：批准门禁 → 纯函数与 jsdom 契约测试 → 构建/产物/版本全量 `verify` → 真实 DSH 自定义 profile 或桌面 GUI 人工验收（区分已实测与未实测项）。 |

### 7. 测试与发版影响面设计

- **现有冲突断言的精确更新点**（`test/ui.test.mjs`）：
  - 约 `:868-871`：原先断言 `card.querySelector('.s500-card-head > button.s500-install')` 且为头部最后子元素 → 改为断言 `.s500-card-head .s500-install` 为 `null`、`.s500-card-foot` 之后紧邻 `.s500-card-actions`，其中两个按钮依次为 `.s500-prompt-copy`（文本「使用提示词」）与 `.s500-install`（文本「安装」）。
  - 约 `:894`：`rootEl.querySelectorAll('button.s500-install').length === 204` 保持不变（验证 Skill 与 MCP 都没有污染 `.s500-install`），另加 `button.s500-prompt-copy` 在精选页为 204。
  - 约 `:312` 与 `:350-351`：测试标题 `Skill repository card, list and details show snapshot fields but never install controls` 与 `doesNotMatch(market.textContent, /安装|已安装/)`、`.s500-install` 为 null 的断言需拆分改写：保留「无 `.s500-install` / `.s500-install-panel` / `install-cmds` / `已安装` 文案、详情弹窗内无这两个按钮」，改为断言底部存在 `.s500-prompt-copy` 与 `.s500-skill-prompt-install`（文本分别为「使用提示词」「安装」）。
  - 约 `:828-829`（MCP 只读）：原断言已禁止 MCP 出现安装／复制类按钮与 `code/pre/textarea`，保持不放宽；新测试再补「使用提示词」不出现。
  - 约 `:208-238`（焦点与粗指针规则）：`controls` 列表中保留 `.s500-install` 并把 `.s500-prompt-copy`、`.s500-skill-prompt-install` 纳入 `:focus-visible` 与 CSSOM 检查。
  - 所有现有安装流程测试（确认、成功、失败、取消、unavailable、跨市场切换完成、防重复、命令复制失败恢复）只把触发按钮的定位上下文保持在对应卡片底部 `.s500-install` 即可继续复用，验证协议未变。
- **新增测试**：纯函数测试（可放 `test/prompt-actions.test.mjs`，经 `esbuild` 或构建后导入方式参照仓库现有测试模式——现有 `test/*.test.mjs` 主要加载 `lib/client.js` 或读 JSON/纯 mjs 脚本；为免引入新的测试加载机制，纯函数单测可通过 esbuild 在测试内临时打包到内存／临时目录或直接对构建产物暴露的内部纯函数不可行时优先用 esbuild `build({ write: false })` 编译 TS 模块为 ESM data URL 导入，和 `scripts/build.mjs` 同用已有 `esbuild` devDependency，不加依赖）。UI 测试统一走现有 jsdom + `vm.runInContext` 加载 `lib/client.js` 路径，在测试 `setupWindow` 中注入 `navigator.clipboard.writeText` mock（用 `Object.defineProperty(window.navigator, 'clipboard', { value: ..., configurable: true })`，并在 `mount` 后或测试间恢复，避免污染后续测试文件进程）。计时器测试若直接 stub `globalThis.setTimeout` 需确认 Client bundle 内引用的是 VM context 的 `setTimeout`——在 jsdom VM 中运行代码用的是 `window` 的计时器，因此 mock timers 应打在 `window.setTimeout` / `window.clearTimeout`（或传可控计时器依赖给 hook），这一点在实现时先验证再断言时间推进。
- **版本与发版同步（AGENTS.md 4.1）**：
  - 新增「使用提示词」与 Skill 提示词入口属于用户可见新能力 → MINOR。当前工作树 `package.json` 与 `package-lock.json` 已是待发布 `0.5.3`；实施时在提交前将其从当时工作树版本递增（基线仍是 `0.5.3` 则为 `0.6.0`；若其他工作先推高则在其上递增）。三处版本（`package.json.version`、`package-lock.json.version`、`package-lock.json.packages[""].version`）一致；lockfile 用 `npm install --package-lock-only` 或精确同步（不改动无关依赖解析）。
  - `docs/dsh-market-submission.md` 第 6 行 Star500「当前待发布版本」同步为新版本号，并在括号说明中补充底部提示词/安装按钮与 Skill 提示词入口（保留现有待发布 `0.5.3` 的其他说明项，同时核对并更新其中已过时的「只读 Skill」相关表述——该行写的是「只读 Skill 与 MCP 市场各有 100 个主题标签」，改为准确表述如「Skill 与 MCP 市场各有 100 个主题标签」）。README 第 3、21-22、78 行与 `package.json` `description` 同步更新；不改动 `engines.dsh` 或依赖范围，因此其它插件（MyCreator、Multica、KnowledgeNotes、WechatArticle 等）**不** bump 版本。

### 8. OpenSpec delta 与归档顺序设计

- 本 change 的 `specs/` 包含两个既有 capability 路径的 delta（`curated-plugin-market`、`skill-repository-market`），不设 `skip_specs: true`。
- 由于 `openspec/specs/` 目前为空，`openspec validate refine-star500-market-card-actions --strict` 已通过，但会给出两条 INFO：`Archive would refuse this delta: ... target spec does not exist; only ADDED requirements are allowed for new specs`。
- 已用 `Grep` 核对全部 `openspec/changes/`：`Requirement: Install Button` 只出现在 `add-curated-plugin-market`；`Requirement: Read Only Browsing And Explicit Repository Navigation` 只出现在 `add-star500-skill-market`。没有其它在途 change 修改这两个 requirement 头。
- 因此归档前只需保证主规格 `openspec/specs/curated-plugin-market/spec.md` 和 `openspec/specs/skill-repository-market/spec.md` 已由**基线 change**（`add-curated-plugin-market`、`add-star500-skill-market`）经正常 `openspec archive`（或仓库统一的基线 `openspec sync specs` 流程）落盘，再对本 change 执行 `openspec sync-specs`/`archive`。实施任务中只验证 `validate --strict` 通过并记录该前置条件；**不**为消除 INFO 手工编造 `openspec/specs/` 文件，也不把 `MODIFIED` 改成 `REMOVED + ADDED` 绕过基线追踪。

## Risks / Trade-offs

- **[Skill「安装」文案让用户误以为点击即装好]** → 按钮恢复态仍是「安装」但复制反馈只显示「已复制」、绝不显示「已安装」或 `.s500-install` 样式类；README 与 Skill 页说明明确「安装按钮复制供 Agent 执行的安装提示词」。视觉上用浅强调（accent-soft）而非实心主按钮区分于精选的原生安装（Trade-off：两个市场「安装」配色不完全相同，换取语义诚实与防误触，尺寸则完全一致）。
- **[Agent 收到安装提示词后执行结果不可控]** → 提示词明确限定 DSH 官方文档/运行时支持的扫描根（`~/.dsh/skills/<skill-name>/` 或项目 `.dsh/skills/<skill-name>/`）和保留附属文件；设计文档与验收说明写明「Agent 执行效果依赖会话模型与宿主工具权限，插件不担保安装成功」。不把该不确定性伪装成插件功能缺陷，也不因此去写未经证实的 Host 写文件 API。
- **[剪贴板权限弹窗导致 Promise 长时间 pending 或乱序返回]** → `attemptRef` 丢弃非最新一次结果；pending 期间不锁死另一个按钮（提示词按钮无需互斥），只有过期结果会被忽略。
- **[2 秒恢复计时器与页面隐藏/卸载交互]** → 页签切换用 `hidden`/`inert` 保留已挂载市场组件，计时器正常结束恢复原文案；条目被筛选掉或组件卸载时 `useEffect` cleanup 清理定时器并递增序号，杜绝卸载后 setState 警告。测试直接验证 VM `window` 计时器 stub 生效。
- **[缩小按钮后触屏点按区域不达标或测试误判]** → 不用固定 `height` 锁死外高；桌面紧凑样式与 `@media (pointer: coarse)` 的 44px 规则分离，并同时加入粗指针显式选择器组；CSSOM 测试检查紧凑规则不含 `32px` 最小高度且 coarse 规则对三类按钮类均命中 ≥44px。
- **[工作树已有未提交改动被覆盖或误提交]** → 实施前记录 `git status --short Star500Plugin libs` 基线，所有编辑基于当前文件内容做增量替换；禁止 `git checkout -- Star500Plugin`、禁止整目录重置、禁止代为 `git commit`/`push`；`lib/client.js` 用 `npm run build` 正常重建以包含当前工作树全部源码（这本来就是现有工作树的做法），但若 `data:check` 或模型排行未完成任务导致 `verify` 中无关检查失败，如实报告并区分本次相关测试与既有失败，不擅自回滚他人代码。
- **[未归档基线导致 archive 被 CLI 拒绝]** → 按「Decisions 8」先落基线主 specs 再归档本 change；交付时向用户说明 `validate --strict` 的 INFO 含义，不声称现在就能直接 `openspec archive`。

## Migration Plan

### 阶段 0：批准门禁（当前停在这里）

- 仅完成 OpenSpec 四份产物与校验。用户明确批准本 change 后才进入实施；不提前改 `Star500Plugin/src`、`lib`、测试或版本号。

### 阶段 1：实现与自动化验收（获批后）

1. 记录当前 `Star500Plugin` 与 `libs` 工作树状态；新增 `promptActions.ts`（模板、校验、剪贴板写入）与共享底部操作区／提示词按钮组件，接入 `MarketViews.tsx`、`CuratedMarket.tsx`、`RepositoryMarket.tsx`、`index.tsx` 和 `styles.ts`。
2. 更新 `test/ui.test.mjs` 冲突断言并补齐规格全部 Scenario 对应的测试（含纯函数全量数据不变量、精确提示词字符串、2 秒计时/重击/卸载/乱序 Promise、剪贴板拒绝与缺失恢复、点击不弹详情、Skill 零 `installBundle`/零网络/无「已安装」、MCP 无按钮、桌面 tag 尺寸与粗指针 44px CSSOM 检查）。
3. 更新 README（卡片表格、安装按钮位置、提示词格式与 Skill 提示词按钮说明、删除「不提供安装按钮」旧绝对表述并解释新的「安装＝复制 Agent 安装提示词」）、`package.json` `description`、版本三处与 `docs/dsh-market-submission.md`。
4. 在 `Star500Plugin/` 目录内依次执行 `npm run build`、`npm run verify`（覆盖 `data:check`、`typecheck`、`check:build`、`check:bundle`、`npm test`）。执行 AGENTS.md 4.1.6 的版本扫描脚本核对 Star500 三处版本一致，并确认 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 未被改动。
5. 在仓库根执行 `openspec validate refine-star500-market-card-actions --strict`（以及用户要求的 `--all --strict`，若其它既有 change 自身失败则如实区分报告）。

### 阶段 2：真实 DSH GUI 人工验收（需相应环境/操作授权）

- CLI 自定义 profile 实验可用本机 DSH CLI 安装到专用测试 profile（不动 Electron 独占的 `desktop` profile 做 CLI 写入），例如 `dsh plugin --profile <test-profile> add ./Star500Plugin` 后 `dsh --profile <test-profile> --dump-config` 确认配置层；桌面 App 验收走 设置 → 插件 加载本地 `Star500Plugin` 并重启使 Client bundle 生效。
- 人工检查清单：
  - 浅色／深色主题下精选与 Skill 底部两按钮与 `.s500-tag` 视觉高度、字号、圆角一致；375px 窄面板与列表视图无横向溢出、无按钮重叠；键盘 Tab 聚焦只有单圈清晰焦点。
  - 精选第 1 名点击「使用提示词」，粘贴到外部文本编辑器逐字核对 `当前插件：https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime，安装方式：dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime，介绍其功能以及如何使用`；约 2 秒按钮恢复，且未切回对话、未弹详情。
  - 点击精选底部「安装」→ 确认区在按钮下方展开；`pluginManager` 可用时确认安装走原流程并如实显示结果（桌面 App 第三方插件 Remote 权限若仍不可用，记录实测结果而非声称已装好）。
  - Skill 市场分别点击「使用提示词」和「安装」，粘贴核对完整模板（含 `~/.dsh/skills/<skill-name>/` 与 `.dsh/skills/<skill-name>/`），确认无「已安装」、无网络请求；MCP 市场无这两个按钮。
  - 在 WebView DevTools 临时模拟 `writeText` reject，确认出现「复制失败，请手动选择提示词」和可选中全文，手动复制可行且点击文本不开详情，恢复 mock 后再次复制成功清除失败提示。
  - 模拟触屏／粗指针设备量测两个按钮实际点击区域 ≥44×44px。
- 验收记录中把「插件复制与界面行为已实测」和「Agent 粘贴提示词后的安装效果取决于会话执行」分开陈述。

### 回滚与归档

- **回滚**：未发布前若验收失败，仅反向应用本变更涉及的代码／样式／测试／文档 diff 块并重新 `npm run build`；**禁止**整目录 `git checkout -- Star500Plugin`（会连同工作树原有的 `0.5.3`、公共组件复用与模型排行未提交改动一起抹掉）。已发布时回退到上一已验证的 Star500 Bundle 版本；无数据库、配置或本地文件迁移需要回滚。
- **归档**：实现与验收完成、用户要求归档时，先确认基线 `curated-plugin-market` 与 `skill-repository-market` 主 specs 已落盘，再运行 `openspec archive refine-star500-market-card-actions`；归档前再次运行 `openspec validate refine-star500-market-card-actions --strict` 确认通过。
