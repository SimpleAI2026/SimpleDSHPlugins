# Design

## Context

`Star500Plugin` 的 Client 使用 React TSX + 单个字符串 CSS（`src/client/styles.ts` 的 `CURATED_CSS`），没有外部 UI 框架或图标库。`index.tsx` 只注入一次 `<style>`，三个市场共用 `.s500-*` class；自定义瀑布流由 `layout.ts` 读取实际卡片高度和宽度计算位置。因此名称换行、按钮高度、安装面板展开和字体变化都可以由既有 `ResizeObserver` 重新排版，不需要改布局算法。

基线（当前工作树）已完成：Chrome 浅/深色、375/1280 宽度渲染与截图，无横向溢出和卡片重叠；223 个可见按钮均低于 44px；浅色兜底的 `#8b949e` 文本对比度 3.08:1、`#4d6bfe` 4.33:1，星标 `#e3a008` 2.26:1；基线 `npm run verify` 通过（123 tests）。

约束：

- 视觉变更必须兼容 DSH 宿主 CSS 变量与原生面板结构，不能假设新的 DSH slot、Remote 或配置 API。
- `refine-star500-market-tags` 的搜索单圈焦点和卡片标签细描边仍是当前有效基线；本 change 保留这两条行为，并显式增强焦点颜色、名称展示与安装/复制反馈。
- `package.json` 当前版本 `0.3.0`，`Star500Plugin` 工作树在审查时无用户未提交修改；其它目录存在大量无关未提交改动，不触碰。

## Goals / Non-Goals

**Goals:**

- 在统一 token 下提高三个市场的扫读层级、名称可读性、对比度、键盘焦点与触屏可达性，同时保留桌面紧凑密度。
- 修复两个可观察反馈缺陷：安装取消/接口未执行被误画成失败 alert；剪贴板写入失败被静默吞掉。
- 用真实浏览器在浅/深色、粗/细指针、375/768/1280 宽度、减少动效与强制颜色模式下验证成品，而不只依赖源码字符串测试。

**Non-Goals:**

- 不更换框架、CSS 方案、图标库或字体依赖，不重写瀑布流/滚动锚点/筛选状态机。
- 不增加卡片图片、全量字段编辑器、批量安装或排序器。
- 不承诺在任意第三方自定义 DSH 品牌色下都自动保证文字对比度；默认和常见 DSH 变量组合须达标，宿主语义变量优先。

## Decisions

### D1. 方向与三层 token

方向块：

> 面向高频浏览、筛选和安装 DSH 资源的开发者，采用瑞士功能主义的数据榜单界面。字体沿用宿主系统无衬线栈、数字使用 `tabular-nums`、命令使用既有等宽栈。配色以 DSH 中性表面和冷蓝强调色为主，状态色只承担状态语义。记忆点是「清晰排名徽标 + 可完整扫读的名称 + 统一底部账本行」。密度桌面均衡紧凑、触屏更宽松；动效仅 150ms 颜色/阴影过渡。

Token 放在 `.s500-panel-host` 内，组件规则只引用 `--s500-*` 语义/组件变量：

| 层 | Token 与值 | 用途 |
| --- | --- | --- |
| Primitive / 空间 | `--s500-space-1:4px`、`-2:8px`、`-3:12px`、`-4:16px`、`-5:20px`、`-6:24px`、`-8:32px` | 4px 网格；替代散落的 5/6/10/14/18px 间距 |
| Primitive / 圆角 | `--s500-radius-sm:8px`、`md:12px`、`lg:16px`、`pill:999px` | 控件 8px、卡片 12px、弹窗 16px、胶囊筛选 |
| Primitive / 字号 | `--s500-text-xs:12px`、`sm:13px`、`md:15px`、`lg:16px`、`title:24px` | 5 档字号；消除 11px 小字和零散 14/18/22px 组合 |
| Semantic / 表面文字 | `--s500-bg`、`surface`、`surface-2`、`text`、`text-2`、`text-3` | 仍映射 `--dsw-alias-bg-*` 和 `--dsw-alias-label-*`；`text-3` 浅色兜底改 `#68707d`，并与 `text-2` 一样保证可读，不靠浅灰压层次 |
| Semantic / 强调与动作 | `--s500-accent`（宿主变量或 `#3d55d9`）、`--s500-accent-strong`（`#344cc9`）、`--s500-accent-soft`（`#eef1ff`）、`--s500-action-bg:#3d55d9`、`--s500-action-hover:#2f46bd`、`--s500-on-action:#fff` | 选中、链接、焦点用 `accent-strong`；主按钮固定用高对比深蓝底白字；宿主品牌色仍用于柔和强调表面 |
| Semantic / 状态 | `--s500-star:#9a5a00`、`--s500-success`（宿主或 `#177a3e`）、`--s500-error`（宿主或 `#c92a35`） | 星标和安装状态；深色覆盖为 `#f4c95d` 及宿主状态变量/可读亮色 |
| Semantic / 阴影与动效 | `--s500-shadow-card`、`--s500-shadow-modal`、`-dur-fast:150ms`、`-ease-out:cubic-bezier(.2,.8,.2,1)` | 卡片静止近乎无影、hover 轻抬升视觉（只改 border/shadow，不 transform），弹窗单一深阴影 |

`body[data-ds-dark-theme] .s500-panel-host` 覆盖浅色专用 accent/text 兜底（如 `accent-strong:#a9b8ff`、`accent-soft` 用宿主 `surface-2` 与 accent 混合、成功/失败/星标可读亮色）。验证对比度： `#344cc9` on `#ffffff` = 6.95:1、on `#eef1ff` = 6.17:1；`#fff` on `#3d55d9` = 6.00:1；`#9a5a00` on `#fff` = 5.47:1；`#68707d` on `#f4f5f7` = 4.58:1。

替代方案：完全使用宿主 `brand-primary` 作为按钮底色/链接色——已被基线对比度（4.33:1）否定；全部控件换成浅色胶囊底——会造成筛选区色块噪声，放弃。

### D2. 卡片、工具栏与列表层级（不改 DOM 主结构）

- `.s500-panel-host` 与其后代统一 `box-sizing:border-box`；根面板保留宿主高度和 `.s500-root` 唯一主滚动容器。
- 市场 tabs 与「用途/市场分类」tabs 保持下划线语法，市场 tabs 通过 `.s500-market-tabs` 加强 14/15px 字重层级；选中色用 `accent-strong`。
- 搜索工具栏继续 sticky；padding 收敛到 8px，底部用极细边框和极轻阴影与下方筛选区分离。搜索框保持 1px 边框，`focus` 时 `border-color:var(--s500-accent-strong)`、`outline:none`、`box-shadow:none`，满足单圈且不改 `1px` 尺寸。
- 筛选 chip 桌面 `min-height:32px`、padding `5px 12px`；选中态用 `accent-soft` 背景 + `accent-strong` 文字/边框，普通文字不再使用低对比 accent。所有按钮 hover/active/disabled 明确，通用 `:focus-visible` 用 2px `accent-strong` outline + 2px offset，搜索框由更高优先级规则维持无 outline。补齐 forced-colors 下 `Highlight` 焦点。
- 卡片 card 模式：padding 16px、gap 10px、radius 12px、header `align-items:flex-start`；名称改为 `white-space:normal; overflow-wrap:anywhere`，所有名称完整可读。`.s500-grid[data-view='list']` 用更高优先级恢复 `white-space:nowrap; overflow:hidden; text-overflow:ellipsis`，保证列表紧凑。
- 排名徽标保留低饱和软底但文字用 `accent-strong`，宽度用最小 `2.5rem` 和居中减少长短跳动；卡片标签继续细描边无填充。用途多项之间以 CSS 小圆点分隔，避免无分隔文字粘连。
- 卡片 footer 加 `border-top` 与 `padding-top:12px`，列表 footer 去分隔线保持紧凑。空状态用单一浅色表面与边框容器，不增加插图。
- `index.tsx` 返回对话按钮增加线性箭头 SVG，`MarketViews.tsx` 外链和关闭按钮分别用一致的 `strokeWidth` 线性 SVG 替换 `↗`/`×` 字符，SVG 均 `aria-hidden`、`focusable="false"`；文字与 `aria-label` 不变。

### D3. 桌面紧凑尺寸与触屏 44px 分离

基础桌面保持信息密度：视图图标 36×36px、弹窗关闭 32×32px、chip 32px 高、安装按钮 32px 高、返回按钮 36px 高。触屏规则用 `@media (pointer: coarse)` 覆盖：

- `.s500-panel-host button { min-width:44px; min-height:44px; }`，同时把固定尺寸的视图按钮和关闭按钮在媒体查询内改为 `44×44px`（而不是只设 `min-*` 却被固定 `height` 覆盖）。
- 输入框 `min-height:44px`，分页按钮与复制按钮同样满足最小 44px；flex gap 保持 8px，避免放大后的热区互相覆盖。
- 不以 `transform:scale` 放大热区，避免视觉模糊与布局测量不一致；也不使用负 inset 伪元素，避免相邻按钮热区重叠。

### D4. 安装状态与复制反馈组件化

在 `CuratedMarket.tsx` 将结果展示映射集中为纯函数 `installMessagePresentation(outcome)`（或等价局部 helper）：

- `kind === 'installed'` → class `is-ok`、`role="status"`；
- `kind === 'failed'` → class `is-error`、`role="alert"`；
- `kind === 'cancelled' | 'unavailable'` → class `is-status`（中性正文色 + `surface-2` 小圆点/背景即可，不给失败红）、`role="status"`。

重试条件保持现有 `managerAvailable && outcome.kind !== 'installed'`，因此 cancel 在接口仍可用时可显式重试，unavailable 保留手动命令。安装调用、inFlight 去重、collapsed 和按钮文案均不改。

新增文件内私有组件 `CopyCommandButton({ command })`：

- 每个按钮维护自己的 `idle | copied | failed` 状态；成功 `set('copied')` 并清除失败提示，失败 `set('failed')`。
- 剪贴板或 `writeText` 不存在时主动抛错并进入同一 `catch`，不产生未处理 rejection；使用 `writeText.call(navigator.clipboard, command)` 保持方法调用上下文。
- 失败提示用独立 `<span role="status">复制失败，请手动选择命令</span>` 并以 `useId` 通过 `aria-describedby` 关联按钮；不替换 `<code>` 内容，`user-select:all` 保留。
- 卡片 `InstallPanel` 与详情 `PluginDetailModal` 共用该组件，避免两套反馈不一致。复制按钮的 class 与尺寸选择器保持 `.s500-install-copy` 兼容。

### D5. Bundle、服务边界、工具面、长任务与配置项核对

- **插件目录与 Bundle**：只改 `Star500Plugin/`；`dsh.bundle.patch`、`main`、`exports`、`files`、构建脚本与入口均不变。CSS/SVG 由 esbuild 内联进 `lib/client.js`，运行 `npm run build` 提交生成物。无新增 npm 依赖。
- **外部/本地服务边界**：浏览仍只用本地 JSON；安装仍只在用户确认后调用既有 `remote.pluginManager.installBundle`，无新增 HTTP、WebSocket 或模型请求。剪贴板是浏览器本地 API。
- **工具面与 RPC**：不新增或修改 Host 工具、`mycreator` 工具、RPC 路由与参数；`slots` 注册项和 Panel key 不变。
- **长任务、取消与安装并发**：安装 Promise 生命周期、运行中禁用、取消结果映射、重试与跨市场隐藏状态保持不变；视觉状态组件不使用定时器。Dsh 会话、任务与后台 job 均不涉及。
- **配置项**：不新增全局配置或持久化字段；视觉 token 是组件内部 CSS 变量，不写入用户配置。

### D6. 分阶段验收

1. **计划门**：proposal、spec、design、tasks 完整且 `openspec validate polish-star500-market-visuals --strict` 通过，取得用户对该 change 的明确批准后才开始源码/测试编辑。
2. **组件与单元层**：先改 `MarketViews.tsx`、`CuratedMarket.tsx`、必要时 `index.tsx` 和 `styles.ts`，更新/补充 UI 测试：名称换行、通用焦点规则、SVG aria-hidden、cancel/unavailable/failed 三种 role/class、重试保留、复制成功/拒绝恢复/无接口、原安装防重复与离线断言。`npm run typecheck && npm run build && npm test` 通过。
3. **真实浏览器视觉与几何层**：在隔离临时 HTML harness 渲染真实 Client，运行 Chrome/Playwright 检查浅/深色、375/768/1280、`pointer:coarse`、减少动效、forced-colors。断言无横向溢出、无卡片重叠、触屏所有可见按钮 ≥44×44、搜索单圈、关键文字/背景计算色对比度达标；截图人工复核卡片、列表、标签展开、安装确认/取消/失败、详情弹窗。
4. **发布层**：版本 `0.3.0` → `0.4.0`，同步 `package-lock.json` 两处版本并检查 `docs/dsh-market-submission.md` 对应引用；按 AGENTS.md 4.1 扫描全部插件版本但不改其它插件。`npm run verify` 与 `openspec validate --all --strict` 执行并记录结果（后者若被无关活动 change 影响，保留原始输出，不改他人文件）。

## Risks / Trade-offs

- **[Risk] 名称换行增加部分卡片高度和瀑布流重排** → 这是为完整名称可读性主动接受的代价；`layout.ts` 已监听卡片尺寸并重新计算，桌面保持 32px 紧凑控件避免无必要增高，列表仍单行。
- **[Risk] 触屏 44px 让筛选区更高** → 只在 `(pointer: coarse)` 生效；筛选选项自然换行且可滚动，不用横向滚动牺牲键盘可达性。
- **[Risk] 宿主自定义品牌色仍可能对比度不足** → 文字/按钮/焦点关键组合使用已验证的语义强对比 token，宿主品牌色只用于柔和底纹和非文字装饰。
- **[Risk] CSS 测试的 JSDOM 不完整支持媒体查询与 `:focus-visible` 强制状态** → 单元测试覆盖 DOM/role/行为与规则存在，真实 Chrome 脚本覆盖媒体查询、计算样式与对比度，报告分别标明证据来源。
- **[Risk] 工作树其它 change 或并发任务产生新文件** → 所有编辑使用精确路径，不执行 `git add`/`git reset`/`git checkout`，不清理非本次创建的目录或文件。

## Migration Plan

1. 纯前端视觉与状态展示升级，无持久化迁移；安装中的 `state` 只在面板挂载期间存在。
2. 用户安装 `0.4.0` 后重启 DSH 使 Client bundle 生效；旧 `0.3.0` 回滚不需要数据清理。
3. 不执行 `openspec archive`，除非用户完成验收后另行明确要求。

## Open Questions

无（方向、颜色、触屏尺寸策略、取消/不可用反馈和复制错误文案均已在规格中固定）。
