# libs — 插件公共界面源码

放公共**源码**（唯一例外是下文的 vendor 产物），不是 npm 包。各插件用相对路径导入，由自己的 esbuild 打进 `lib/client.js`，运行时插件之间没有依赖。

| 路径 | 内容 |
| --- | --- |
| `ui/focus.ts` | `useDialogFocus`：移入焦点、Tab 限制、Escape、归还焦点、层叠与输入法处理；可聚焦元素的查找包含开放 Shadow DOM 与插槽内容 |
| `ui/dialog.tsx` | `Modal`、`useDialogs()`（应用内 prompt / confirm） |
| `ui/controls.tsx` | Button、SegmentedControl、Select、Notice、EmptyState，类名前缀可替换 |
| `ui/popover.tsx` | 下拉菜单与设置浮层 |
| `ui/icons.tsx` | 线性图标 |
| `ui/toast.tsx`、`ui/use-busy.ts`、`ui/use-narrow.ts` | 浮动提示、防重复提交、面板窄宽判断 |
| `ui/style.ts`、`ui/scope.ts` | 样式注入与按插件限定作用域 |
| `ui/styles.ts`、`ui/tokens.css`、`ui/components.css` | 公共样式（笔记、文章排版使用） |
| `client/panel.ts` | 面板与侧栏入口注册 |
| `client/api.ts` | 面板到自身 Host 路由的调用与错误类型 |
| `diagram/` | Mermaid 主题配色、SVG 样式内联、串行渲染队列、样式调整面板与预览组件；入口 `diagram/index.ts`，使用手册见 `diagram/README.md` |
| `simplechat/` | SimpleChat 的单文件构建产物、类型声明与来源清单（vendor，见下文） |
| `ui/diagram.css` | 图表界面样式，由 `ui/styles.ts` 的 `diagramCss(scope)` 单独导出 |
| `ui/tree.tsx`、`ui/palette.tsx`、`ui/splitter.tsx` | 可折叠树（`ui/tree.tsx` 支持固定行距虚拟窗口：超过 `virtualThreshold` 且滚动视口高 >0 时仅渲染可见行与冗余行并支持跨窗口键盘滚动聚焦，`clientHeight` 为 0 环境回退全量行）、输入过滤的列表弹窗、拖宽分隔条；样式用 `ui/workspace-styles.ts` 的 `workspaceCss(scope)` |
| `ui/use-dark-theme.ts`、`ui/use-stored.ts` | DSH 深色主题判断、localStorage 界面偏好 |
| `graph/` | 关系图：`model.ts`（零运行时依赖的纯图谱模型：构建/规范化、配色、筛选、局部邻域与相等比较）、`layout.ts`（力导布局纯函数）、`GraphView.tsx`（零依赖画布与交互），样式用 `graph/styles.ts` 的 `graphCss(scope)`；可选的 `ForceGraphView.tsx` 是由使用方传入 `force-graph` 引擎的适配层（支持可选外部预计算坐标 `positions`/`positionsKey` 静态呈现、`refitKey` 复用实例适应窗口与视口裁剪绘制），样式在 `graph/force-graph.css`，由 `forceGraphCss(scope)` 单独导出；入口 `graph/index.ts`（Node/Host 用纯模型请从 `graph/model.ts` 子路径导入），使用手册见 `graph/README.md` |
| `markdown/` | 安全 Markdown：`parse.ts`（解析为语法树，含双链、标签、任务、标注块）、`Markdown.tsx`（渲染，链接/图片/代码块由使用方回调决定）；样式用 `markdown/styles.ts` 的 `markdownCss(scope)` |

## 规则

- `tsconfig.json` 只声明 `jsx: react-jsx`：esbuild 按源码所在目录读取它，缺了它，不显式设置 JSX 的打包会要求全局 `React`。
- 只能依赖 `react`、`react-dom`（DSH 平台模块）。不得引入其他 npm 包、`node:` 内置模块、插件代码或 DSH 运行时模块。
- 组件不 `import` CSS；公共样式只从 `ui/styles.ts` 导出，需要的插件自己引入。
- 公共 CSS 的所有规则写在 `:where([data-dshx="__SCOPE__"]) { … }` 内，`@keyframes` 名带 `__SCOPE__`。插件各自内联一份公共样式，不限定作用域会在版本不一致时互相覆盖。
- 浏览器原生 `prompt` / `confirm` 在桌面端不可靠，一律用 `useDialogs()`。

## vendor 产物：`simplechat/`

- 由 SimpleChat 仓库生成：`yarn build:min --copy-to ../SimpleDSHPlugins/libs/simplechat`。**不得手工修改**，不得使用 `--with-env`（会内联密钥）。
- `simplechat.manifest.json` 记录版本、源提交与各文件 SHA-256；使用方插件的验证命令必须校验（MulticaPlugin 为 `npm run check:vendor`）。
- 使用方打包时须把 `import.meta.env` 定义为 `{}`，避免环境变量进入产物；并以自有标签名注册元素子类。
- 使用方需随发布物附带 SimpleChat 与其内联依赖 `marked` 的许可声明（MulticaPlugin 为 `THIRD-PARTY-NOTICES.md`；`NOTICE` 须与上游一致，不能追加）。
- 目前只有 MulticaPlugin 使用。

## 插件接入

1. `tsconfig.json` 的 `compilerOptions.paths` 指向本插件的 React 类型（本目录没有 `node_modules`）：
   `"react": ["./node_modules/@types/react"]`、`"react/*": ["./node_modules/@types/react/*"]`、`"react-dom": ["./node_modules/@types/react-dom"]`。
2. 引入公共样式时，插件需有 `declare module '*.css'` 声明，且构建配置对 `.css` 使用 `text` loader。
3. 面板根节点带 `data-dshx="<作用域>"`，并用 `<UiScope scope="<作用域>">` 包住，弹窗才能取到样式。

## 修改之后

改动 `libs/` 会改变使用方的 `lib/client.js`：

- 逐个重建使用方（`npm run build`），`npm run check:build` 会报出过期产物。
- 产物有变化的插件按根 `AGENTS.md` 4.1 升版本。
- 单测在 `WechatArticlePlugin/test/libs-ui.test.mjs`；`graph/`、`markdown/` 的单测在 `KnowledgeNotesPlugin/test/workspace.test.mjs`。
- `workspaceCss`、`graphCss`、`markdownCss` 不含设计令牌，须与 `ui/styles.ts` 的公共样式一起引入。

## 图表能力接入

`diagram/` 不包含渲染引擎。使用方插件自行提供渲染回调和消毒回调，再从 `libs/diagram/index.ts` 引入公共组件：

- `MermaidDiagram`：传入 `source`、`style`、`render(source, config, signal)` 和 `sanitize(svg)`。组件会在消毒前把 SVG 样式内联，未提供消毒回调时不显示图表。
- `DiagramStyleEditor`：受控的样式调整面板，通过 `value` 和 `onChange` 由使用方保存设置。
- 需要自行拼接 HTML 的使用方，可直接使用 `createDiagramMermaidConfig`、`inlineDiagramSvg` 和 `createDiagramQueue`。
- 使用界面时，用 `installStyle` 注入 `diagramCss(scope)`；它已包含基础公共样式。未使用图表能力的插件不要引入这些模块。
