# Design

## Context

见 proposal.md 和 [research.md](./research.md)。`libs/` 是由各插件 esbuild 内联的公共源码，只能依赖 react、react-dom。WechatArticlePlugin 已在客户端通过 @wenyan-md/core 3.0.14 使用 Mermaid 11.14.0；该渲染器每次渲染都会用传入的 `mermaidConfig` 调用 `mermaid.initialize`。Mermaid 11.14.0 的 `setSiteConfig` 每次从默认配置重新合并，但 Mermaid 仍是全局单例，并发渲染会互相干扰。KnowledgeNotesPlugin 目前把 Mermaid 代码块显示为纯文本。

已证实的 DSH 能力：现有插件使用 `dsh.bundle` 和现有面板入口。本变更不新增 DSH API。本期只新增公共库，不接入任何插件面板；插件内的实际显示效果留到后续接入时验收。

## Goals / Non-Goals

**Goals:**
- 在不改变 `libs/` 依赖规则的前提下，只在公共库中提供可复用、可自定义的 Mermaid 美化能力。
- 让美化结果在预览、HTML 导出和 PNG 中保持一致。

**Non-Goals:**
- 本期不接入或修改任何插件，包括插件测试和文档。
- 不替换渲染引擎，不统一各插件的 Markdown 解析，不新增持久化存储。

## Decisions

### D1. `libs/` 放主题与界面，使用方注入渲染器（用户已选定）

新增以下文件（名称可在实施时微调）：

| 路径 | 职责 |
| --- | --- |
| `libs/diagram/themes.ts` | 预设、参数类型、校验、颜色派生、生成 Mermaid 配置对象 |
| `libs/diagram/svg.ts` | 用浏览器原生 DOM API 把 SVG 样式内联、设置圆角和背景、保留箭头 |
| `libs/diagram/queue.ts` | 串行渲染队列 |
| `libs/diagram/DiagramStyleEditor.tsx` | 受控的样式调整面板，复用 `libs/ui/controls.tsx` |
| `libs/diagram/MermaidDiagram.tsx` | 接收源码、渲染回调和消毒回调的通用预览组件 |
| `libs/ui/diagram.css` | 图表界面样式，由 `libs/ui/styles.ts` 新增独立导出 `diagramCss(scope)` |

不把新样式并入现有 `sharedCss`，避免未接入插件的产物变化。`diagram.css` 的规则全部写在 `:where([data-dshx="__SCOPE__"])` 内。本期在插件目录之外运行独立的样式隔离测试，不修改 `WechatArticlePlugin/test/libs-ui.test.mjs`。

接口使用结构化类型，不导入 Mermaid 类型：

```ts
type DiagramRender = (
  source: string,
  config: Record<string, unknown>,
  signal?: AbortSignal,
) => Promise<string>; // 返回 SVG 字符串
type DiagramSanitize = (svg: string) => string;
```

本期不把这些接口接入任何插件。后续 WechatArticlePlugin 的文章是整篇 HTML，计划继续使用自己的逐块流程，只复用主题、队列和 SVG 处理；通用预览组件可供后续插件使用。

### D2. 备选方案（保留记录，用户已选择 D1）

1. **备选 A：使用方插件引入 beautiful-mermaid。** 视觉变化更明显，15 套主题；只支持 6 类图，需要为其他图回退到官方 Mermaid，并额外打包 elkjs（EPL-2.0）。`libs/` 规则仍可不变。
2. **备选 B：使用方插件引入 pele。** 无运行时依赖，覆盖 Mermaid 12.1.0 内置图类型，适合将来给 KnowledgeNotesPlugin 增加图表。替换现有文章渲染会改变已有图表布局。
3. **备选 C：修改 `libs/` 规则，允许 `libs/diagram/` 直接依赖某个渲染器。** 使用方接入最简单，但破坏现有公共库约束，并增加所有接入方的耦合。只有用户明确同意后才能实施。
4. **备选 D：嵌入 modern_mermaid 等完整编辑器。** 功能多，但依赖 Tailwind 等，体积和改造成本高。

用户已选择 D1。WechatArticlePlugin 已经打包官方 Mermaid，后续若接入，兼容性和增量成本最好。

### D3. 主题与配置映射

预设自行编写，不复制第三方代码。

借鉴 beautiful-mermaid 的配色方式：每套主题以背景色 `bg` 和前景色 `fg` 为基础，并可提供可选的 `accent`、`line`、`muted`、`surface`、`border`。未单独指定的颜色在 TypeScript 中用十六进制颜色混合计算：文字取 fg；节点填充取少量 fg 混入 bg；节点边框、连线、连线标签和分组使用不同比例的 fg 与 bg 混合；箭头和强调部分取 accent。计算结果直接写成十六进制值，不依赖 CSS `color-mix()` 或页面 CSS 变量，保证导出的 SVG 自包含。用户修改背景色或文字色时，未单独覆盖的派生颜色随之重新计算。

借鉴 modern_mermaid 的主题配置：把派生结果转换为官方 Mermaid 配置对象，固定 `theme: 'base'`，颜色和字体写入 `themeVariables`，连线宽度等补充样式生成受限的 `themeCSS`。`themeCSS` 只由经过校验的参数生成，不接受用户输入的任意 CSS。

预设：

- `clean-light` 简洁浅色（默认）
- `dark` 深色
- `soft-blue` 柔和蓝色
- `warm` 暖色
- 公共库另提供通用的派生函数：调用方传入一个主色，即可生成以该主色为强调色的浅色配色。
- 后续文章插件可在此基础上提供 `article`（跟随当前文章主色）和 `original`（走原有流程），本期不实现这两个文章插件选项。

美化配置固定使用 `theme: 'base'`，映射到 `themeVariables`：`background`、`primaryColor`、`mainBkg`、`primaryBorderColor`、`nodeBorder`、`primaryTextColor`、`textColor`、`lineColor`、`edgeLabelBackground`、`clusterBkg`、`clusterBorder`，以及时序图的 `actorBkg`、`actorBorder`、`actorTextColor`、`actorLineColor`、`signalColor`、`signalTextColor`。深色预设设置 `darkMode: true`。

参数范围：
- 颜色：`#rgb` 或 `#rrggbb`，统一规范为 `#rrggbb`。
- 字体：系统无衬线（默认，沿用 Wenyan 当前中文字体栈）、系统衬线、系统等宽。同时写入顶层 `fontFamily` 和 `themeVariables.fontFamily`。
- 字号：12–24 px，默认 15 px。
- 圆角：0–20 px，默认 8 px。Mermaid 11.14.0 的 `themeVariables.radius` 只在部分样式中生效，因此渲染后对流程图等图中 `.node > rect` 的矩形节点设置 `rx`、`ry`；保留源码中用户指定的形状特征。实施时用样例确认选择器。
- 绘制风格：`classic` 或 `handDrawn`；手绘时固定 `handDrawnSeed`，保证重复渲染稳定。
- 流程图连线：`basis`、`linear`、`stepAfter`。
- 间距：紧凑 30/30、标准 50/50、宽松 80/80，对应 `flowchart.nodeSpacing` / `rankSpacing`。
- 布局固定为内置 `dagre`，不引入 ELK。

固定安全配置：`securityLevel: 'strict'`、`startOnLoad: false`、`htmlLabels: false`、`flowchart.htmlLabels: false`。

### D4. 源码内样式的优先级

美化模式下，将 `theme`、`themeVariables`、`themeCSS`、`fontFamily`、`fontSize`、`look`、`layout`、`htmlLabels`、`flowchart` 加入 `secure`，并保留 Mermaid 默认的 secure 项。Mermaid 11.14.0 会从源码指令和 front matter 配置中删除 secure 项。这样面板设置优先，源码本身不改。公共库提供检测函数，检测到这些全局设置时返回提示，公共预览组件显示该提示；后续接入的文章插件可据此增加警告诊断。

节点级 `style`、`classDef`、`linkStyle` 不在上述配置中，继续生效。原始样式模式不改变现有优先级。

### D5. SVG 样式内联

当前文章流程（本期不修改）在第一次消毒时就删除 SVG 内的 `<style>`，而 Wenyan 的内联后处理只查找带 `data-wenyan-diagram="mermaid"` 的外层元素；插件提取 SVG 后放入的新 `figure` 没有这个标记。公共 SVG 处理函数要求调用方在第一次消毒前调用，处理步骤如下：

1. 用 `DOMParser` 在惰性文档中解析渲染结果，不插入当前页面。
2. 读取 SVG 内 `<style>`，用浏览器原生 `CSSStyleSheet.replaceSync()` 解析规则。若目标环境不支持，使用方可通过回调提供解析器（WechatArticlePlugin 已有 css-tree）。不在 `libs/` 引入 CSS 解析库。
3. 只处理当前 SVG 内的元素。按 `!important`、选择器特异性和出现顺序计算层叠，再合并元素原有的内联样式；保留作者的节点级样式。
4. 只复制白名单视觉属性：fill、stroke、stroke-width、stroke-dasharray、stroke-linecap、stroke-linejoin、opacity、fill-opacity、stroke-opacity、color、font-family、font-size、font-weight、font-style、text-anchor、dominant-baseline、rx、ry。丢弃外部 url()、@import 和表达式。fill、stroke 中指向同一 SVG 内部 `#id` 的引用仅在必要时保留为属性。
5. 箭头：优先保留 SVG 内的 `marker` 元素和 `marker-start` / `marker-end` 属性，并把 marker 的颜色写入其图形属性。若本期验证发现箭头样式丢失，则在公共 SVG 处理函数中把箭头转换为普通路径；后续插件接入时再检查各插件自身的消毒流程。
6. 按 viewBox 在 SVG 最前面插入不透明背景矩形。
7. 删除 `<style>`，然后交给调用方提供的消毒回调。

后续接入 WechatArticlePlugin 时需要调整的消毒白名单和 PNG 数据来源，见 [future-wechat-article-integration.md](./future-wechat-article-integration.md)。本期只实现公共 SVG 处理函数。

### D6. 公共预览与并发

- 公共预览组件使用 `libs/diagram/queue.ts` 串行渲染。每次渲染前检查 AbortSignal；渲染器单次渲染无法强制中断，完成后丢弃已取消或已被取代的结果。
- 样式调整面板是受控组件，样式值由调用方持有；公共库不读写插件草稿、Host 存储或浏览器持久化存储。
- 后续文章插件的接入方式保留在 [future-wechat-article-integration.md](./future-wechat-article-integration.md)。

### D7. 插件目录、Bundle、服务与工具边界

- 不新增插件目录，不改变任何插件的 `package.json` bundle 字段、`cordis.patch.yml` 或入口。
- 纯本地浏览器渲染，不连接外部或本地服务，不新增 Host 路由。
- 不新增或修改智能体工具。Host 继续关闭 Mermaid。
- 长任务与取消：公共库提供串行队列和 AbortSignal 检查；后续接入插件时沿用各插件现有的数量和大小限制、防抖和 generation 检查。

### D8. 配置项

本期配置项仅限 D3 列出的图表样式参数，由调用方通过受控组件传入。公共组件默认使用 `clean-light`，这只是公共库的默认值，不代表文章面板将来的默认主题。不新增 DSH 配置或环境变量。

### D9. 分阶段验收

1. 公共模块单元测试：预设、颜色派生、参数校验、配置映射、SVG 内联、队列、依赖边界。
2. 公共界面测试：使用模拟渲染回调和消毒回调，验证样式调整、取消、消毒和错误显示。
3. 独立浏览器验证：在仓库外的临时页面中，复用本机已安装的 Mermaid 和公共模块，检查流程图、时序图、类图、状态图、ER 图、饼图、甘特图，以及中文标签和深浅主题。
4. 不影响现有插件：用各插件现有的只读 `npm run check:build` 检查产物，并对比实施前后的插件文件，确认插件源码、测试、文档、产物和版本均未因本变更而改变。
5. 后续阶段：用户另行决定接入某个插件后，再做该插件内的集成和 DSH 桌面端验收。

本期测试放在仓库外的临时目录中运行，复用本机已有的 esbuild、TypeScript、React 和 jsdom 等工具，不安装依赖，也不向插件目录写入测试文件。测试结果记录在本变更目录。

## Risks / Trade-offs

- [Mermaid 不同图类型的 SVG 结构不同，圆角和部分颜色不能覆盖所有图] → 以流程图和时序图为主要验收对象，其他图保证可读；界面说明适用范围。
- [样式内联的层叠计算与浏览器不完全一致] → 用真实 Mermaid 输出做浏览器测试，覆盖节点级 style、classDef 和 linkStyle；jsdom 若缺少 CSSStyleSheet，测试中注入 css-tree 解析器。
- [后续插件消毒时可能删除公共库写入的 SVG 样式] → 本期不改插件消毒规则；后续接入 WechatArticlePlugin 时，白名单扩展仅限 SVG 内部视觉属性，继续禁止 style 标签、脚本和外部资源，并增加针对正文和 SVG 的安全测试。
- [后续接入时默认外观变化可能影响已有文章的再次导出] → 本期不接入插件；后续接入前由用户决定文章面板默认主题，并保留恢复原始样式的方案。
- [多个插件各自打包 Mermaid 时，全局配置仍可能冲突] → 本期不接入插件；后续插件接入时再验证跨插件影响。
- [公众号编辑器可能过滤 SVG] → 后续接入时保留现有「复制 PNG」降级路径，不承诺整篇直接粘贴。
- [与未提交的 `fix-and-polish-notes-article-plugins` 改动重叠] → 实施前重新检查工作区，在现有改动上增量修改。

## Migration Plan

用户明确批准后实施本期公共库。无需迁移数据，现有插件无需回滚。回滚时移除新增的公共模块、独立样式导出和 `libs/README.md` 中的对应登记。后续插件接入须由用户另行决定。

## Open Questions

- 后续接入 WechatArticlePlugin 时，文章面板默认使用美化主题还是原始样式，以及图表样式是否随草稿保存，均由用户届时决定。
- KnowledgeNotesPlugin 后续接入时选择官方 Mermaid 还是 pele，可在单独变更中根据体积和视觉验收决定，不影响本变更。

