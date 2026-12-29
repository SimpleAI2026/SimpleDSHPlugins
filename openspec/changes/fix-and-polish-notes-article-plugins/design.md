# Design

## Context

根因与范围见 proposal.md。补充约束：

- 5 个插件是独立 bundle，各有 `node_modules`、构建脚本和提交的 `lib/`；仓库根没有 `package.json`。React 均为 19.3.1，esbuild 均为 0.25.1。
- 桌面 profile 以 `link:` 安装，运行提交的 `lib/`；README 另提供按子目录的 Git 安装。
- 笔记与文章插件从未启动成功过，`apply` 之后的路径没有被真实宿主验证过；现有单测用桩对象，绕过了 Cordis 的服务访问检查。
- Multica、MyCreator 已有带测试的弹窗、下拉、按钮实现，部分测试断言类名与 CSS 内容。
- 三个插件有多个未完成的活动 change。

## Goals / Non-Goals

**Goals:** 启动与持久化按宿主真实接口工作；公共界面行为单点维护；每个插件仍可独立安装运行。

**Non-Goals:** 不引入 monorepo/workspace；不抽 Host 代码与构建脚本；不统一三个既有插件的外观。

## Decisions

### D1 插件形态与服务声明

bundle 形态（`dsh.bundle` + `cordis.patch.yml`）与插件目录不变。

- `inject = ['tools', 'storageDomain']`：持久化是核心能力，缺失时宁可不启动。备选「可选 + 内存回退」会让用户以为已保存，否决。
- `fs`、`directoryPicker`、`connection` 是可选能力：用 `ctx.get(name)` 在调用时惰性获取，不直接读属性。

### D2 存储

用 `defineDomain` 声明领域并用 `ctx.storageDomain.open(spec)` 打开，整份状态放在 `global` 单例（zod schema，非 null）。

- 领域名：`knowledge_notes`、`wechat_article`，版本 1。
- 打开过程保存为一个 Promise，接口处理前 `await`；失败时返回 `STORAGE_UNAVAILABLE`，去掉静默内存回退。
- dispose 时 `close()`，避免热重载时 `already-open`。
- 依赖：`@deepseek-ai/dsh-storage-domain` 进 peer + dev（范围同其他 DSH 包），`zod@^4` 进 dependencies，构建时保持 external。
- 备选「自写 JSON 文件」：重复宿主能力，否决。

### D3 目录选择

`ctx.get('directoryPicker')?.capability()`：`kind === 'native'` 时调用 `pick(request.signal)`；其他情况返回 `supported: false`，面板显示路径输入框。`browse` 型的应用内目录浏览本次不实现。

### D4 `libs/`：构建时内联的公共源码

插件用相对路径导入（如 `../../../libs/ui/dialog.tsx`），由各自 esbuild 打进 `lib/client.js`。运行时不存在插件间依赖。

备选与否决理由：

- 运行时公共插件：Client 只能外置 DSH 平台模块，跨插件引用没有文档依据，且多一个安装前置。
- 发布 npm 包：多一套版本与发布流程。
- 路径别名（`@libs/*`）：Node 直接运行 `.ts` 的测试不解析别名。

`libs/` 的规则：

- 只依赖 `react`、`react-dom`（平台外置模块）；不引入其他 npm 包、`node:` 内置模块、插件代码或 DSH 运行时模块。
- `libs/package.json` 只声明 `"type": "module"`。
- 组件不自己 `import` CSS；公共样式由独立模块导出，只有需要它的插件引入。

各插件接入改动：`tsconfig` 增加指向本插件 `@types/react*` 的 `paths`。`libs/tsconfig.json` 只声明 `jsx: react-jsx`，供 esbuild 按源码目录读取（否则未显式设置 JSX 的打包会要求全局 `React`）。只有引入公共样式的插件需要 `.css` 的 `text` loader。

| 路径 | 内容 |
| --- | --- |
| `libs/ui/focus.ts` | 弹窗焦点行为（`useDialogFocus`） |
| `libs/ui/dialog.tsx` | Modal、`useDialogs()`（prompt / confirm） |
| `libs/ui/popover.tsx`、`toast.tsx`、`use-busy.ts`、`use-narrow.ts` | 浮层、浮动提示、防重复提交、窄宽判断（笔记、文章使用） |
| `libs/ui/controls.tsx` | Button、SegmentedControl、Select、Toolbar、Notice、EmptyState |
| `libs/ui/icons.tsx` | 线性 SVG 图标 |
| `libs/ui/style.ts` | 样式注入与按插件限定作用域 |
| `libs/ui/styles.ts`、`tokens.css`、`components.css` | 公共样式（笔记、文章使用） |
| `libs/client/panel.ts` | `main` 与 `sidebar.panellist` 注册 |
| `libs/client/api.ts` | 带 `contractVersion` 的 POST 调用与错误类型 |

接入范围：

| 公共项 | 笔记 / 文章 | Multica | MyCreator | Star500 |
| --- | --- | --- | --- | --- |
| 弹窗焦点行为 | ✓ | `Modal` | `Modal`、`useDialogFocus` | 两处弹窗 |
| Button / Select / Notice | ✓ | ✓ | 不接 | 不接 |
| SegmentedControl | ✓ | ✓ | 不接 | 视图切换、开闭源筛选 |
| EmptyState | ✓ | ✓ | 不接 | ✓ |
| 样式注入 | ✓ | ✓ | 不接 | ✓ |
| 面板注册、API 调用 | ✓ | 不接 | 不接 | 不接 |

「不接」指实现差异大或属于领域组件（如 `JimengSelect`、Multica 的 `Popover`/`MultiSelect`、各自的接口协议），强行合并会改变行为。

### D5 三个既有插件保持外观

公共组件接受类名前缀（默认 `dshx`）。三个插件传入自己的前缀（如 `multica`），渲染出与现在一致的 DOM 和类名，继续用自己的 CSS，不加载公共样式。插件内原有组件文件保留为薄适配层（注入文案、图标、特有逻辑），调用方与现有测试的导入路径不变。

备选「三个插件改用公共样式 + 主题变量映射」：需要重写数千行 CSS，回归面过大，否决。

弹窗焦点行为取两家现有实现的并集：层叠栈、Tab 循环、关闭后还原焦点、忙碌时不关闭、输入法组合中忽略 Escape、允许调用方声明「浮层展开时不处理 Escape」、允许浮层节点归属弹窗。

### D6 样式隔离

每个插件内联自己那份公共样式并注入同一个文档，版本不同时会互相覆盖。公共样式的选择器统一限定在 `[data-dshx="<插件名>"]` 下（用 `:where()` 保持低优先级），插件根节点与挂到 `body` 的弹层都带该属性。

### D7 视觉与交互（笔记、文章）

- 字体 `-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif`；4/8px 间距；圆角 8/12/16。
- 背景、文字与强调色沿用 DSH `--dsw-alias-*` 令牌；强调色为 `--dsw-alias-brand-primary`（回退 `#3d55d9`），悬停与浅底色由它派生。
- 工具栏半透明 + `backdrop-filter`，减少透明度时回退实色；过渡 150–250ms，只动 `transform`/`opacity`/颜色。
- 笔记：三栏（侧栏 / 编辑 / 链接），链接栏可收起；工具栏主按钮「新建笔记」。
- 文章排版：左侧文件菜单、中间视图分段控件、右侧样式弹层（主题/主色/字号/脚注）与主按钮「复制到公众号」。
- `.wx-phone-frame` 内的文章内容保持样式隔离，公共样式不得影响导出 HTML。

### D8 安装与构建

- `link:` 与本地目录安装：运行提交的 `lib/`，无影响。
- 子目录 Git 安装：整个仓库会被取下，带 `prepare` 的插件能读到 `../libs`。推送后须按 README 的 `github:` 命令实测一次；若失败，去掉对应插件的 `prepare`（`lib/` 已提交）。
- `npm pack`：产物只含 `files`，公共代码已内联。

### D9 工具面、长任务、边界、配置

工具名、参数、写操作审批和配置项不变，仅改展示文案。无新增外部或本地服务，无后台任务；目录选择与渲染沿用请求 `AbortSignal`。

### D10 分阶段验收

按顺序实施，每步单独可验证、可回滚：启动修复 → `libs/` 与笔记、文章 → Star500 → MyCreator → Multica。迁移阶段以各插件现有测试为回归基线，不放宽断言。

## Risks / Trade-offs

- [改 `libs/` 后漏重建某个插件] → 每个插件的 `check:build` 会报产物过期；AGENTS.md 规定改 `libs/` 须重建并 bump 所有产物变化的插件。
- [一处缺陷影响 5 个插件] → `libs/` 行为有单测；分插件逐个迁移。
- [与三个插件的未完成 change 改到同一文件] → 迁移每个插件前核对其未完成任务与工作区改动，有重叠先告知用户。
- [启动修好后暴露更多未验证路径] → 人工验收覆盖每个面板动作。
- [DSH 内置 pnpm 的 Git 安装行为与本机实测版本不同] → D8 的推送后实测。

## Migration Plan

重建受影响插件的 `lib/`，重启 DSH 即生效。无数据迁移。回滚为还原对应阶段的提交并重建。

## Open Questions

- 毛玻璃透明度与深色下派生色的最终取值，可在视觉验收时微调。
