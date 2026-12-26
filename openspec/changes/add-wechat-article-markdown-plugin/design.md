# Design

## Context

需求与范围见 `proposal.md`，调研见 `research.md`，行为契约见 `specs/` 下四份 spec。本文件说明实现方式。对原稿的问题清单及本轮修订见 `review.md`；仍不创建 `WechatArticlePlugin/` 或业务源码。本轮以 DSH 0.3.0-rc.5 的实际服务契约和 `@wenyan-md/core@3.0.14` 发布包再次核对，关键校正在 D16。

### DSH 基线（2026-12-25 实测）

- 本机 DSH 为 `0.3.0-rc.5`，随包 Node 为 `24.22.3`。文档基线 0.2.2-rc.1 比实际运行时旧，本方案只依赖实测 0.3.x 能力和现有 0.3.x 插件的可用做法。
- 已确认：`dsh.bundle.patch` / `dsh.client`、Host 的 `ctx.tools.register(defineTool(...))`、Client 的 `main` / `sidebar.panellist` slots、`layout.selectPanel(null)`、`connection.fetch.register`、`ctx.storageDomain`、Client 的 `ctx.uiWorkspace.pickDirectory()`、Host 的 `ctx.fs` 与 `tools/pre-execute` 的 `ask` 审批。`ctx.directoryPicker` 在 Host 只有 `capability()`，不是可由 Host 直接调用的 picker；`ctx.fs` 已提供 canonical target、`createIfAbsent` / `replaceIfVersion` 原子写入、`FsVersion` 版本守卫与按调用传入的沙箱策略。
- Host 和 Client 都能运行普通 JavaScript 转换库，但 DSH 不向第三方 Host 插件承诺一个可用的浏览器或 Chromium。首期 Mermaid 只在文章面板的浏览器环境渲染；Host 使用 Wenyan Core 主入口和 JSDOM 做其余转换，不承担图表渲染。
- 公众号编辑器是外部、会变化的系统。调研中有项目称 Base64 图片可直接粘贴，也有实际使用记录称公众号会过滤 Base64 或外链图片，改用公众号 CDN 才能稳定显示。两者只能作为待实测证据，不能当成平台保证。

### 取用的开源内容（2026-12-25 14:42 追加）

- **内容与富文本排版内核**：[`@wenyan-md/core`](https://www.npmjs.com/package/@wenyan-md/core) `3.0.14`（Apache-2.0）。它提供 `handleFrontMatter`、`renderMarkdown`、`applyStylesWithTheme`，内置主题/代码高亮/MathJax/Mermaid，以及 `isWechat` 的结构修复和 CSS 内联。上层 [Wenyan](https://github.com/caol64/wenyan) 为 1,107 Stars；分离出来的 core 仓库本次显示 45 Stars，不能混写为 core 自身超过 1,000。
- **主题内容**：使用 Wenyan Core 的内置公众号主题及其公开注册表。优先暴露已核对上游许可证的 `orangeheart`（evgo2017，MIT）、`lapis`（YiNNx，MIT）、`phycat`（sumruler，MIT）和 `default`（Wenyan 包内 Apache-2.0）；保留包内版权/作者声明。实现前用这三套以上完成许可和实测，不能用来源不明的主题凑数。
- **安全消毒**：Wenyan Core 没有 HTML sanitizer；在调用主题前/输出前使用 `DOMPurify`（MPL-2.0 OR Apache-2.0）按 allowlist 消毒。它只解决可执行内容，不替代本地图片授权和 CSP。
- 各组件职责见 D0；为什么不用 doocs/md 的未发布 `@md/core`、mdnice 或完整应用，见 `research.md` 第 7 节。

## Goals / Non-Goals

**Goals:**

- 用同一套 Wenyan Core 的 Markdown → 内联样式 HTML 管线驱动写稿、预览、导出和智能体转换，避免面板与工具产生不同输出。
- 输出可在本地完整预览，并在全部资源为本地允许文件时自包含导出；远程图片只保留 URL 并明确标为未嵌入。对公众号的复制行为明确区分已验证能力与未验证的平台行为。
- 不让不可信 Markdown、任意本地路径、远程图片或渲染脚本扩大插件的权限。
- 把 Mermaid、公式、代码高亮等重功能隔离处理：Client 的 Mermaid 失败逐块降级，Host 不渲染图表而保留源码，不拖垮文章，不伪造成功。

**Non-Goals:**

- 不自动发布、不登录公众号、不存 AppID/Secret、不上传第三方图床。不能因为公众号编辑器对图片有限制，就偷偷引入账号或云端依赖。
- 不做 AI 写作、改写、选题、配图生成和多平台分发。
- 首期不承诺任意 raw HTML 原样透传；HTML 必须先经 allowlist 消毒。PlantUML、自定义 CSS 主题、Vue/React 组件、MDX 和公众号私有模板语法不在首期范围。
- 不保证所有公众号编辑器版本、移动端和定时群发编辑器对同一 HTML 的渲染一致；验收只认实际页面证据。

## Architecture

```text
DSH Web Client
  WechatArticle main panel / sidebar entry
  ├─ Markdown editor + draft state
  ├─ preview (DSH theme tokens outside, article theme inside)
  └─ theme controls, copy, per-image copy, export, diagnostics
                    │
                    │ authenticated connection.fetch JSON route
                    ▼
DSH Host
  ┌─────────────────────────────────────────────────────────────┐
  │ WechatArticleService                                        │
  │  open/save source · read allowed images · write HTML export │
  │  settings and drafts (ctx.storageDomain)                    │
  └───────────────┬──────────────────────────┬──────────────────┘
                  │                          │
           WenyanRenderer (shared config) ArticleTools (defineTool)
             @wenyan-md/core                 convert / themes / check
             audit + theme params
                  │
     Client: core + browser Mermaid    Host: core main + JSDOM, no Mermaid
     (same theme and sanitizer)        (same theme and sanitizer)

Disk: user-opened Markdown, images, explicitly exported HTML; no source overwrite by conversion
```

建议结构：

```text
WechatArticlePlugin/
  package.json / cordis.patch.yml
  src/render/        # Wenyan Core 主入口调用、主题/参数适配、HTML 消毒、图片与兼容检查
  src/host/          # 文件授权、保存、导出、storage、路由、工具、JSDOM 转换
  src/client/        # 面板、编辑状态、浏览器渲染、剪贴板、图片复制
  test/              # 上游适配、恶意输入、协议、Host 写入与取消、真实 UI 验收记录
  lib/               # Host ESM、Web Client bundle 与按需加载的渲染 chunks
  locale/ icon.svg docs/DETAIL.md README.md
```

### 核心数据

- `ArticleSource`：`markdown`、`sourcePath?`、`themeId`、`themeParams`、`linkMode`、`imageMode`。默认 sourcePath 只用于解析资源和保存路径，不隐式写回。
- `RenderedArticle`：`html`（正文片段）、`documentHtml`（导出文件）、`renderer`（`client` 或 `host`）、`diagnostics[]`、`assets[]`（id、mime、bytes、状态）、`diagramStatus`、`compatProfileVersion`。
- `Diagnostic`：稳定 `code`、严重级别、可定位的原文片段（可得时附行/列）、用户可读信息和修复建议。不能只说“可能有问题”；上游渲出的 HTML 无统一 source map，不能假装每个错误都有精确行号。
- `ArticleDraft`：当前 Markdown、关联的 sourcePath、主题、参数和 revision，由用户编辑产生的草稿，存在 DSH `storageDomain` 中。转换器和工具永远不把 `ArticleDraft` 当用户文件写回。

## Decisions

### D0. 内容内核：复用 Wenyan Core，不自写 Markdown/主题管线

**选择**：以 `@wenyan-md/core@3.0.14`（Apache-2.0）的主入口作为 Markdown → 富文本 HTML、主题、代码高亮和 MathJax 公式的统一来源；Mermaid 也使用同一个主入口导出的浏览器渲染器，但只在文章面板的浏览器中执行。`marked`、`highlight.js`、`mathjax-full`、`mermaid` 及其主题由它编排；插件只做环境适配、安全策略、文件权限、DSH 接入和公众号平台降级，不复制或重写它的 parser/renderer。

**使用方式**：

- Web Client 用包的主入口 `createWenyanCore({ isConvertMathJax: true, isWechat: true, mermaid: { enabled: true, renderer: ... } })`。先 `handleFrontMatter`，再把正文过带逐块适配器的 `renderMarkdown`，放入带 `#wenyan` 根的 DOM，按 D4 先解析主题 CSS 再调用 `applyStylesWithResolvedCss`。
- Host 不用同包的 `./wrapper`，而是用主入口 `createWenyanCore` + 插件自己的 JSDOM 容器：`handleFrontMatter` 后调用 `renderMarkdown`，此时关闭 Mermaid，再按 D4 先解析主题 CSS，在带 `#wenyan` 根的 JSDOM 中调用 `applyStylesWithResolvedCss`。MathJax 与代码高亮仍由上游主入口处理；Mermaid 保留为围栏源码并返回待面板渲染状态。
- 实际发布包有 `./wrapper` 导出，但没有 `./node` 导出。`./wrapper` 不能进入本插件的加载路径：3.0.14 加载它会立即创建 JSDOM、实例化全局 `ConfigStore` 并在用户主目录创建/读取 Wenyan 自己的配置，还会静态引入 `./publish` 等发布模块及其发布专用 peer 依赖（`form-data-encoder`、`formdata-node`）。即使不调用发布函数，这些模块级副作用和额外依赖也不应出现在 DSH 插件里。插件不直接导入 `./publish`、`./wechat`、`./http`，也不读取 AppID/Secret。
- 主入口的 `createWenyanCore` 是异步初始化，浏览器 Mermaid 模块通过其内置渲染器动态导入；插件在用户首次渲染或主题操作时再创建实例，并用 generation/AbortSignal 丢弃过期结果。上游同步解析没有抢占式取消接口，不声称能中止已开始的同步调用。
- 上游没有 HTML sanitizer。最终用于预览、复制和导出的 HTML 必须经过 `DOMPurify` 的严格标签/属性/URI allowlist（Host 用 JSDOM 窗口，Client 用自身窗口）；不能以“主题由上游生成”为由跳过。导出文档再加禁止脚本的 CSP。

**不能直接照搬的上游语义**：

- `isAddFootnote` 为每个 `a[href]`（包括内外链）按出现次数追加编号，不做去重；旧稿写的是“仅外部链接、按首次出现去重”。首期以 Wenyan 的脚注能力为准并改写规格，不再额外造一套脚注系统。
- 上游主题的 CSS 变量和 `createCssModifier` 有已知边界：`createCssApplier` 跳过 `:root`，`createCssModifier` 对已有属性的“替换”在源码测试里注明实际只是 prepend。我们的主题适配层要先用 `css-tree`（MIT）解析/展开变量、按主题声明合并主色/字号覆盖，把解析后的 CSS 交给 core 的 `applyStylesWithResolvedCss`；不能靠调用一个名字看起来合适的 API 就假定参数生效。只暴露已核对上游许可证和可用性的主题。
- 上游的 MathJax/Mermaid 输出是 SVG；它并不能保证公众号后台接受 SVG 内联。实际复制前按兼容性配置决定保留 SVG、转换为位图或逐张复制，真实平台结果仍是阶段 0 闸门。
- 主入口输出原始 HTML；任何直接调用 `innerHTML` 的地方必须先经过本插件的消毒和图片路径重写。Host 的 JSDOM 只负责离屏解析与样式计算，不执行文章脚本，也不加载图片。

**替代方案没有被选中的原因**：doocs/md（13,669 Stars，WTFPL）能力更全，但没有发布可直接安装的 `@md/core`，其 TS 源码依赖 workspace 包；mdnice 为 GPL-3.0 的完整应用；WeMD/raphael-publish 等也没有像 Wenyan Core 这样独立发布的渲染内核。详见 `research.md` 第 7 节。

### D1. 交付与扩展面

固定采用 `WechatArticlePlugin/` 与包名 `dsh-wechat-article-plugin`。Host ESM 提供转换服务、文件读写和工具；Web Client 提供编辑器、预览、复制、导出和浏览器渲染。Bundle 用 `dsh.bundle.patch` 指向 `cordis.patch.yml`，Web Client 使用 `dsh.client.platform: "web"` 和 `exports["./client"]`。初始兼容基线取实测 DSH `>=0.3.0-rc.5 <0.4.0-0`，依赖、版本和 lockfile 按仓库 4.1 成对维护，不把旧文档快照当作验证结果。

主面板与侧栏入口沿用 DSH 的 slot 机制；“返回对话”使用已有 layout 选择路径。界面外框（按钮、菜单、空态、错误）使用 DSH theme token 和 locale；文章预览用主题自身的颜色与字号，不因打开深色模式改写公众号文章主题。不自建 iframe、不修改 DSH 根节点，也不加载其他 Client 插件的内部模块。包附本地化的名称、说明、图标与详情文档。

### D2. 权威状态、草稿与保存

- 用户打开的 Markdown 和图片在磁盘上；打开的文本是草稿。编辑不会自动写回任何文件。复制、预览和工具转换也不会改写输入 Markdown。
- 用户明确点击保存时才写回原文件或另存新文件；写前重新读取并比较打开时的版本，外部文件已变则提示冲突，不能覆盖。保存成功后同步版本。
- 当前未命名草稿和每个最近源文件的工作草稿由 Host 写入 `ctx.storageDomain`，内容跨面板重开/DSH 重启可恢复；若用户选择不保存到源文件，草稿仍在。清除草稿需要用户明确动作。Host 是唯一写入者；每次写草稿或偏好都携带客户端看到的 revision 做比较，多个窗口的迟到写入返回 `DRAFT_CONFLICT`，不能静默覆盖。
- 输出 HTML 是产物而不是源：导出默认新建文件，默认不覆盖；用户明确确认后可替换。HTML 导出目录由用户选择的目录或配置的输出根限定。
- 主题 ID、参数与最近设置属于 plugin preference，存在同一 domain 中；不以 YAML 配置作为动态状态的第二真相。

打开本地文件由 Client 调用 `ctx.uiWorkspace.pickDirectory()`（或等价、经实测的目录选择入口）让用户选定目录，再把目录交给 Host 列出 `.md`；Host 的 `ctx.directoryPicker` 只有 `capability()`，不能写成 Host 直接 `pick()`。没有目录选择能力时显示明确路径输入。上下文只授予用户本次选定的目录，不能由 Markdown 文本扩大。面板临时选择产生的授权只供面板操作用，不自动进入模型工具的输入范围。

文件操作统一经 `ctx.fs` 的 `resolve`、`contains`、`stat`、`listDir`、`readText` / `readBytes` 和 `writeText` / `writeBytes`，不直接调用 Node `fs` 手写路径规范化或“临时文件再 rename”。`ctx.fs.resolve` 处理 canonical 身份和符号链接，`contains` 检查授权目录边界；保存源文件和替换导出使用 `replaceIfVersion`，新建导出使用 `createIfAbsent`，同时尊重当前 DSH 文件系统与沙箱策略。内部的 `directory.listMarkdown`、`document.read`、`document.saveSource`、`document.saveAs`、`document.exportHtml`、`asset.read`、`preferences.save` 统一经精确 Fetch 路由调用，返回封闭错误码（如 `PATH_OUTSIDE_GRANT`、`STALE_SOURCE`、`UNSUPPORTED_ENCODING`、`OUTPUT_EXISTS`、`HOST_UNSUPPORTED`），不把宿主异常或本机路径直接传给 UI。若当前会话的文件系统不能映射到 Host 可访问的工作目录，明确返回不支持，不解析成同名本机路径。

### D3. 共享渲染核心与两种输出角色

输入 `ArticleSource`，输出 `RenderedArticle`；本插件不再维护第二套 Markdown/主题渲染算法，但 Client 与 Host 不是同一个运行环境的同一渲染器。**Client 是交互式预览、复制和导出的权威输出**：它能看到源文件关联的本地图片、完成 Mermaid 浏览器渲染并保留用户当前编辑。**Host 是工具批处理输出**：它用同一主入口、同一主题与参数 DTO 处理 Markdown、主题、公式和高亮，但显式关闭 Mermaid，结果标为 `renderer: "host"` 并列出待客户端渲染的图表。两者正面约束是共享结构、诊断码和主题配置；不承诺 Mermaid 几何、字体度量或最终 HTML 字节相同。面板不解析工具导出的 HTML 来还原 Markdown：`sourcePath` 输入时结果带来源路径，用户可在面板打开原 Markdown 重渲染；内联 Markdown 没有自动的来源交接或“一键重渲染”承诺，须由用户把同一 Markdown 放进面板。

渲染适配器每次按以下步骤执行：

1. **front matter**：调用 Wenyan Core 的 `handleFrontMatter`，取 `content` 与 title/author/digest 等元数据。Wenyan 会额外把 description 生成摘要引用块，这是上游行为，不在本插件重复加工；解析失败要捕获并转成诊断，不能让半截 YAML 进入正文。
2. **Markdown/扩展渲染**：两边都从 `@wenyan-md/core` 主入口创建 core，MathJax 开启。Client 注入浏览器 Mermaid 适配器（逐块调用 `createBrowserMermaidRenderer`）；Host 传 `mermaid: { enabled: false }`，不加载 Mermaid，也不导入 `./wrapper`。主题、扩展开关、文首/文尾规则共用一份配置 DTO，并在结果里记录 renderer。
3. **样式应用**：把 `#wenyan` 根元素放进 DOM（Client 用真实 DOM/离屏容器，Host 用 JSDOM），先按 D4 展开 CSS 变量和参数覆盖，再以 core 的 `applyStylesWithResolvedCss` 应用已解析的 `themeCss`/`hlThemeCss`、脚注和 `isWechat` 后处理。
4. **安全与媒体边界**：源 HTML 在进入活 DOM、主题应用或输出前经过 DOMPurify allowlist（保留 core 样式所需的受控 class/data，移除脚本、事件属性、危险 URI、未授权 `<iframe>/<style>` 等）；最终 HTML 再做一次消毒并对 `style` 属性做 CSS 属性白名单处理。HTML 中的原始 `<img>`/`<a>` 还要经过来源范围、协议与图片授权检查。Host 的 JSDOM 与 Client 的离屏 DOM 在做渲染/样式时都不执行文章脚本或加载图片；浏览器路径必须在离屏 DOM 完成样式和最终消毒后，才能赋给 DSH 页面。图片由 D6 替换为 Blob/object URL 或 data URI。
5. **兼容检查与打包**：在最终 HTML 上检查没有 `<style>` 依赖、没有脚本/事件属性、图片与链接受限、表格可能过宽、图表是否成图。基于同一结果生成 `html` 与 `documentHtml`；后者带 charset、标题与 CSP，不加载脚本。检查不是公众号实测的替代。

Wenyan Core 自身没有 HTML sanitizer，且允许 raw HTML 进入 `marked`；D3 不把这件事当安全保证，也不再把 raw HTML 一律转义文本（那样会绕开上游已支持的 Markdown 语义）。最终 DOM 只保留本插件 allowlist 内的标签/属性与主题生成的内联样式，源 HTML 中的脚本、表单、嵌入和危险 CSS 都被删除或降级为文本。安全的语义标签（如 `<strong>`、`<details>` 的展示内容）可以保留。这个白名单规则、样式属性白名单和 CSP 是本插件新增的安全边界，必须用恶意样本验证。

输入里的公式由 core 的 MathJax 路径渲染，Mermaid 只在 Client 由适配器渲染；本插件仍负责决定是否显示、出错时如何降级以及能否复制。没有对所有失败都精确到行号的 promise：上游返回的是 HTML 字符串，没有 source map；若需要定位，适配层可从原始 Markdown 的对应围栏/片段反查，不能伪造“第 N 行”。

### D4. 主题和参数

主题直接使用 Wenyan Core 的公开主题注册表（`getAllGzhThemes`/`getTheme`）和内置样式内容，不把第三方 CSS 抄进本插件作为自有代码。首期固定暴露并验证 `default`、`orangeheart`、`lapis` 三套（`orangeheart` 与 `lapis` 的 Typora 上游为 MIT，Wenyan 包及其默认主题为 Apache-2.0）；替换任一主题或新增主题都要先核对作者、许可证与输出快照，并修订本变更，不能在实现时静默改集合。保留 NOTICE/版权注释。主题覆盖标题、段落、引用、列表、代码、表格、图片说明和链接；主题若依赖外部字体/图片/脚本则不能被选入。

主题注册表只是素材，不是已正确工作的参数系统。已知边界是：`createCssApplier` 会跳过 `:root`，所以 `lapis` 等主题里的 CSS 变量不能直接按原样内联；`createCssModifier` 的源码测试说明它对已有属性实际上只做 prepend。因此插件用一个独立的 `theme-adapter`：

- 用 `css-tree` 解析主题 CSS，展开 `:root` 自定义属性及 `var()`（不支持的动态值报错，不把 `var(...)` 原样抄进公众号 HTML），再交给 core 的 `applyStylesWithResolvedCss`（或等价的已解析样式入口），明确绕开会再运行有缺陷 modifier 的 `applyStylesWithTheme`。主题解析也属于上游适配层，不能把 `css-tree` 仅列为依赖就假定变量会自然生效。
- 主题参数不是所有主题的通用承诺：每套主题在适配表中声明自己的主色 token/选择器与字号目标。例如 `orangeheart` 与 `lapis` 是否暴露可改主色要由逐主题快照证明；没有稳定语义目标的主题可以只提供字号或只读。只允许经过校验的颜色/有限范围字号，按声明合并为 CSS 覆盖后重新内联。每个暴露主题与每个参数都要有前后快照；无效值拒绝并保留旧值。不依赖上游 `createCssModifier` 完成覆盖。
- 主题 ID 必须存在于已暴露集合；未知值明确报错，不悄悄改用另一套。主题选择由同一份配置驱动预览和导出；不提供任意自定义 CSS、主题设计器或脚本主题。

DSH 的浅色/深色主题只作用于外围 UI，文章预览按照所选公众号主题固定呈现，不能因为 DSH 深色模式把文章背景或字体改掉。

### D5. 链接和公众号文本兼容

- 链接脚注使用 Wenyan Core 的 `isAddFootnote`：正文中每个合格 `a[href]` 出现后按出现顺序编号，文末追加 `引用链接` 列表，同一 URL 出现两次有两个编号，不做去重。链接策略在允许输出前先把相对路径内部链接拆掉或移除 `href`（保留文字），所以它们不进入上游脚注编号；外部 `http(s)`/`mailto` 链接才进入脚注。`linkToFootnote` 关闭时传 `isAddFootnote: false`，保留原链接并提示公众号中外链可能不可点。代码块中的 URL 在 `<code>` 文本里而非链接元素，不参与。
- 相对 Markdown 链接不是外部 URL：它不能作为公众号可访问链接。输出时保留文字并标记“内部链接需另行处理”；不伪造公网地址，也不把本机绝对路径放进 HTML。
- 标题、段落、列表、引用、表格、代码、任务列表的视觉样式由 Wenyan Core 的主题/高亮/微信后处理生成内联样式；本插件不再重写这些 theme renderer。表格宽度、任务列表和嵌套列表沿用 upstream 输出并记录兼容性警告；任务列表不要求脚本，保留其 Markdown 文本语义。
- 输出只保留 DOMPurify allowlist 后的标签/属性、主题生成的 `style` 与安全类名；不能依赖 `<style>`、脚本或事件属性才能阅读。链接 `href` 仅允许 `http(s)`/`mailto` 等安全协议，拒绝 `javascript:`、`file:` 和未验证的 `data:` 源数据。默认对源中 HTML 和最终 HTML 都消毒；无法通过 allowlist 的结构被移除或变为普通文本，而不是“原样透传”。CSS 属性白名单限制源样式里的定位/覆盖风险，最终由主题样式覆盖。
- 导出文档加一个约束默认禁止脚本、只允许内联样式及必要图片来源的 CSP（不影响把正文片段粘贴到公众号）；不把远程资源作为主题的必需依赖。导出和预览不执行任何用户文章里的脚本。

### D6. 图片：可见、可导出和“可粘贴”是三件事

**预览与导出**：本地图片必须按源文件所在目录附近的允许范围读取。Host 在打开文件/选择目录时获得该范围，之后用 `ctx.fs.contains`（其 `resolve` 已处理别名与符号链接）检查；不凭字符串前缀判断，也不允许 Markdown 文本里的 `../../etc/passwd` 扩大授权。网络图片在预览中由浏览器直接加载，作为不可信浏览器请求；Host 转换器不抓取网络图片，因此没有服务端 SSRF。

本地字节由 Client 经受信 Fetch 路由读为 Blob/object URL，不把宿主绝对路径放进 `<img src>`；导出时用经校验的位图转成 `data:` URI，并记录类型和大小。**本地图片可自包含；远程图片在 Host 导出时保留 https 地址、不下载且标为“非完全自包含”**。不在首期嵌入可执行 SVG；SVG 需先作为不可信内容解析并经栅格化，无法安全处理则标记缺失。缺失、越界、非图片、超大图片、总字节超预算逐项标出，不生成假路径或读取成功。允许的图片目录只在用户选择的文件/目录范围内。

Host 工具从 `sourcePath` 转换时，以源文件所在目录为本次读取的图片根，经 `ctx.fs.readBytes` 在字节和像素预算内把获准的本地位图嵌入为 data URI；这使工具导出的 HTML 不依赖只在本机存在的 src 路径。内联 Markdown 没有来源目录，相对图片不能解析，只保留 alt/诊断而不猜一个当前工作目录。超限或越界图片同样不嵌入、不留绝对路径。远程图片保持 https 地址并标为未嵌入。

**复制到公众号**：为文本与内联样式写 `text/html`，同时写纯文本 `text/plain`。富文本剪贴板写入必须在用户点击的 gesture 中执行；异步转换或图片渲染未完成时禁用按钮，不能等了几秒后才调用剪贴板。剪贴板 API 或权限不可用时提示失败，保留“选中预览手动复制”和“导出 HTML”，不谎称已复制。

**平台不确定项**：Base64 位图和外链图片在真实公众号编辑器可能被过滤。因此首期为含图片/图表的文章始终提供每张资产的“复制 PNG”操作和“逐张上传到公众号”的说明；复制正文后提示确认图片。只有经过阶段 0 的真实公众号验收，才可把某个兼容包标为“含图片可一键粘贴”，并把结果写进版本化的兼容记录。未通过时文案和验收只承诺“文本排版可直接粘贴、图片手动上传”，不把平台限制伪装成技术已经解决。这个分支不改变 Markdown 转换、预览和本地图片导出的正确性。

### D7. Mermaid、数学公式和代码

- **Mermaid**：只在 Client 使用 Wenyan Core 主入口的 `createBrowserMermaidRenderer()`（上游配置 `securityLevel: "strict"`、关闭 HTML labels）。Host 显式禁用 Mermaid，保留代码围栏并返回 `requires_client_render`；不导入 `./wrapper`，不承担 Node 图表渲染，也不自绘 SVG。
- **逐块失败**：3.0.14 的 `MermaidRenderer.renderHtml(html)` 会对整篇中的全部 `pre > code.language-mermaid` 循环调用 `mermaid.render`，任一异常直接抛出，整篇 `renderMarkdown` 随之拒绝。因此 Client 适配器不能直接把该 renderer 交给 core 就期待单块降级，而要把每个 Mermaid 代码块交给官方 renderer 单独调用 `renderHtml`（仅含这一个块的最小 HTML），成功后用返回的 `figure` 替换原块，失败只用安全转义的源码和结构化诊断替换该块；非 Mermaid 内容继续由 core 处理。这样不重写 Mermaid 调用，也满足“一张失败不影响其他图表”。Host 不做逐块 Mermaid，文档级降级已由“不渲染并保留所有源码”明确表达。
- **数学公式**：直接使用 core 的 MathJax 转换（`isConvertMathJax`，默认 `$...$`、`$$...$$` 等上游语法），不另接 KaTeX/MathJax。上游微信后处理把 `mjx-container` 转成内嵌 SVG；实际公众号是否接受仍由阶段 0 决定。解析/渲染失败保留源文本和诊断。
- **代码高亮**：直接使用 core 内置的 highlight.js、高亮主题及其内联样式应用；不输出依赖外部 CSS 的 class 才能阅读的代码。未知语言按 core 的普通代码行为输出，缩进和换行以实际快照验证。
- **复制形式**：Client 的图表由 Mermaid 产出 SVG，公式由 core 产出内联 SVG。首期按兼容性配置决定直接复制内联 SVG，或在 Client 将安全 SVG 栅格化为 PNG data URI 后复制；Host 输出不含图表资产，只带公式 SVG 和待渲染围栏，不能宣称已经产出可粘贴图表。PNG 转换和公众号图片上传仍走 D6 的资产/降级路径；真实公众号结果未通过前不升级承诺。

Wenyan 的 `./wrapper` 确有 Node renderer，但它在模块加载时实例化配置存储、写用户主目录并静态引入发布模块，故不作为本插件的 Host 路径。Host 的工具转换因此不是“完整图表成品”，必须把这一点写进结果和界面，而不是把降级藏在日志里。

### D8. 智能体工具与审批

Host 注册三个职责不重叠的工具：`wechat_article_convert`（从 Markdown 文本或允许的本地 Markdown 文件转换，并**总是**新建 HTML 输出文件）、`wechat_article_themes`（列出主题与参数）、`wechat_article_check`（解析和检查，不写文件）。没有“只转换但不写盘的 convert 模式”：模型要结果文件就调用 convert，只要诊断就调用 check；从 `markdown` 或 `sourcePath` 二选一输入。`convert` 的 schema 至少包含 theme/themeParams 与可选的目标目录或文件名，输出路径必须可回报；`sourcePath` 输入时结果也要带来源路径供面板打开，内联 Markdown 不做隐式草稿或 sidecar。工具结果遵循有界输出：返回 `outputPath`、命中的主题、诊断摘要、资产/图表状态、是否截断；不在一次工具结果里返回整篇大 HTML。图表在 Host 未渲染、远程图片未下载等都以结构化状态表达，而非成功文本里夹一句警告。

`convert` 的输入边界有两类：内联 Markdown 不读任何输入文件；`sourcePath` 必须位于当前会话工作目录或用户在配置中为**工具**显式列出的输入目录。面板中用户临时选择的目录不自动进入这里。输出只能写入配置的输出根或当前会话工作目录下的专用输出目录，且从不覆盖已有文件；其他绝对路径一律拒绝。本地图片只能从来源文件所在、已获准的范围读取。工具通过 `ctx.fs` 访问文件，并按会话当前文件系统与沙箱策略执行；只有当前会话工作目录可映射到本机时，才把本地 `workingDirectory` 当作输入。若目标在无法访问的远程执行主机，返回 `HOST_UNSUPPORTED`，不读取同名本机路径、不解码远程主机路径。`inputDirs` 属于用户配置的显式授权，不能由模型参数或面板选择动态扩大。

写一个生成的 HTML 文件也是一次磁盘副作用。`wechat_article_convert` 每次都通过 `tools/pre-execute` 返回 `ask`，由 DSH 的单次审批授权；`themes` 和 `check` 一律 `next()`，不需要写盘授权。用户拒绝/取消/无审批者时不得写文件；一次批准不授权后续调用。审批只回答“是否允许这次写入”，不替代 DSH 沙箱和目标目录校验，也不允许覆盖已有文件。面板中的预览与导出是用户直接操作，不走模型审批。不给模型“发布”或“任意本机路径写文件”的工具。

所有执行接收并转发 `exec.signal`；取消时在可停止的等待点结束，丢弃迟到结果，关闭本次调用创建的资源。最终发布用 `ctx.fs.writeBytes` 的 `createIfAbsent` 原子写入完整 HTML，不自行写临时文件再 rename；失败或取消不产生已发布文件或残留临时文件。上游同步解析不能抢占时，不声称已经中止计算。

### D9. 配置、存储与默认值

| 配置 | 默认 | 说明 |
| --- | --- | --- |
| `defaultTheme` | 第一套已暴露主题 | 必须是下列已暴露集合之一；未知值加载期报错 |
| `outputDir` | 无（只可写会话工作目录的专用子目录） | 用户显式配置的导出根；不得借工具参数越界 |
| `inputDirs` | 无 | 允许工具读取本地 Markdown 的额外用户授权根 |
| `linkToFootnote` | `true` | 传给 Wenyan Core 的 `isAddFootnote`；关闭后保留普通链接 |
| `maxSourceBytes` | 512 KiB | 源 Markdown 超过即拒绝，不进入渲染 |
| `maxOutputBytes` | 16 MiB | 最终 HTML 超过即失败，不发布截断文件 |
| `maxDiagramBlocks` | 20 | 超过数量的图表只保留安全源码并提示 |
| `maxDiagramSourceBytes` | 64 KiB | 单个 Mermaid 块超过即只降级该块 |
| `maxSvgBytes` | 2 MiB | 单张 SVG 超过即不嵌入并标为降级 |
| `maxImageBytes` | 5 MiB | 超限图片不嵌入并报诊断 |
| `maxImagePixels` | 25,000,000 | 超过像素预算的位图不解码/嵌入，防止解码内存膨胀 |
| `diagramScale` | 2 | 需要将图表 SVG 栅格化时的倍率，限制在可渲染像素/字节预算内 |

非法值在加载时用字段路径报错；用户文件不存在、JSDOM/主题解析失败是运行时诊断，不是配置加载失败。上限在执行前或读到大小后检查，不能先无界分配再事后截断；达到预算时区分“整次失败”和“单项降级”，按转换规格执行。主题参数、草稿、最近文件路径和 UI 偏好存 `ctx.storageDomain`，由 Host 打开并持有 domain 句柄、在卸载时关闭；关闭后不得继续写。没有远程账号、凭据或 OAuth 凭据。

### D10. Host/Client 协议与并发

UI 通过 Host 的 `connection.fetch.register` 拿到的精确路由访问 Host（沿用现有 0.3.x 第三方插件的精确 Fetch 路线）；同一个通道用于读取允许的图片字节与获取转换结果。请求/响应有封闭错误码，响应携带 `revision` 和兼容配置版本，Client 忽略迟到的旧响应。文件读取/保存/导出都在 Host 经 `ctx.fs` 的 canonical target、版本守卫和授权检查；Client 不直接访问 Node 文件系统，也不通过 `<img src="file://...">` 绕过授权。

当前没有必须长期存活的 Host 流。交互式主题切换、预览、复制和导出在 Client 里调用 Wenyan Core 主入口与浏览器 Mermaid 完成；需要 Host 的打开/保存/导出首选项/工具调用走明确请求，Host 的转换用主入口 + JSDOM 且关闭 Mermaid。两边共用主题 ID、参数、代码高亮和 `isAddFootnote` 配置 DTO；同一输入的结构与诊断做一致性回归，Mermaid/公式几何以各自真实快照记录，不比较不存在的跨环境一致性。写入成功后由 Host 返回新 revision；带旧 revision 的后续草稿写请求收 `DRAFT_CONFLICT`，不覆盖新内容。异步 Mermaid/公式渲染带 generation 号，旧的渲染完成不能覆盖新输入。多个窗口的草稿写入都经 Host revision 比较，不各自写同名文件或后写者覆盖先写者。

### D11. 界面与错误状态

宽面板为左右分栏（Markdown 编辑 / 手机宽度预览），窄面板切换单栏；工具栏包含打开、保存、另存、主题、主色/字号、复制、导出、检查。预览在窄宽度下仍真实反映文章 CSS，不能仅靠浏览器缩放造成“看起来对了”。主题只改变文章预览，不改变 DSH 的外层主题；文章预览不继承 `--dsw-alias-*` 作为自身排版颜色。

空态提供“新建未命名文章”或“打开本地 Markdown”；加载中显示转换/图片/图表状态；错误区分源语法错误、字段参数错误、权限/路径拒绝、图表失败、剪贴板失败、外部文件冲突。每次失败都保留用户能编辑的草稿与具体下一步。键盘焦点、按钮可访问名称、可读的错误文本按 DSH 同一个应用的一部分处理。

### D12. 性能、依赖和许可证

Wenyan Core 的 Markdown/高亮对中等长度文章可以同步完成，但 MathJax/Mermaid 及其依赖很重；主入口静态带入 MathJax 等模块，只有浏览器 Mermaid renderer 会在内部动态导入 Mermaid。插件把“核心渲染适配器”与轻量编辑界面拆开，在首次预览或主题操作时动态导入适配器；不预先假设 DSH 0.3.x 的 Client 构建能正确处理这套拆分。若 chunk 不可用，退回由用户触发首次初始化/“渲染图表”，并把启动开销记入验收，不能把实验室构建结果当既成事实。预览输入稳定约 200ms 后更新，只是防抖目标，不代表重渲染一定在 200ms 内完成。

首期直接依赖是 `@wenyan-md/core@3.0.14`、`jsdom`（Host DOM）、`DOMPurify`（消毒）和 `css-tree`（主题变量/参数解析），版本全部锁定；`css-tree` 同时也是 core 的依赖，插件直接 import 时必须单独声明而不能靠传递依赖。必须记录每个包及内置主题的许可证、版权声明、产物字节数和实际加载路径；上游的 `mermaid`/`marked`/`highlight.js`/`mathjax-full` 由 core 管理但也要审计并随 lockfile 固定。因为没有导入 `./wrapper`，不安装它只为发布模块声明的 `form-data-encoder`/`formdata-node` peer。禁止复制 GPL/AGPL/source-available 项目的源码或来源不明的主题；调研中的“可借鉴”不是复制许可。没有 Chromium/Playwright 运行时依赖，也不自动下载浏览器。

### D13. 长任务、取消与生命周期

文件打开/保存、图片读取、Wenyan Core 的 Mermaid/公式渲染、图表栅格化和工具导出可能耗时；每个操作都在 D9 的大小/数量预算内、在可取消的等待点响应、登记当前调用 owner。页面的关闭/插件卸载取消 Client 任务和 Host 路由的请求；禁用插件或 DSH shutdown 取消未完成的渲染，关闭文件、JSDOM/上游实例、定时器和本次临时资源。任务控件的“取消”必须取消源操作，而不是只隐藏进度条。上游 core 没有接收 AbortSignal 的同步解析接口，适配层只能停止等待和丢弃过期结果，不能宣称已经终止了同步解析；需要在验收中明确这一限制。工具调用不返回半成品 HTML 或悬空输出路径。不得用自建无主定时器/子进程 substitute 掉 DSH 的生命周期。

初始只按需执行一次行内转换；若真实测量显示主线程确实卡顿，再把纯解析/高亮工作移入 Web Worker。Worker 不能碰 DOM；Mermaid 的 DOM 依赖不可硬塞进 Worker。无测量结果前不承诺并行或吞吐数字。

### D14. 验收分层与兼容性闸门

**阶段 0（实现前，环境事实）**：在真实公众号后台用固定样张验证标题/段落/列表/表格/引用/代码、脚注、Base64 本地图、远程图、Mermaid SVG/PNG、公式 SVG/PNG，并分别记录“原样、栅格化后、逐张图片”哪种表示保留。记录日期、DSH/OS、公众号编辑器入口和结果；如官方编辑器有版本差异，记录哪一个。验收通过后才为对应资产类型启用“可一键粘贴”的文案与默认值。未通过的路径按 D6 的逐图复制/手动上传工作流演示，不把它标成失败以外的成功。

**实现验收**：
1. 适配层测试：Wenyan Core 主入口的每类 Markdown、front matter、大量嵌套、恶意 HTML/URL、主题变量展开与声明的参数覆盖、脚注、Client 逐块 Mermaid（一块失败不拖累其他块）、Host 不渲染 Mermaid 而保留源码、公式失败回退、代码缩进与来源定位；用固定上游版本运行时校验，不能用理想化 fake renderer 代替全部。
2. Host 集成：`ctx.fs` 路径越界、符号链接与版本守卫、来源授权、`createIfAbsent` 覆盖策略、取消、主题/草稿跨重启与并发 revision、卸载后的 storage/路由释放；确认 Host 包不加载 `./wrapper`、Mermaid 或发布依赖。
3. 真实 DSH：自定义 profile 安装、Client slots、从面板打开文件、预览、复制失败回退、导出、工具批准/拒绝/取消和 `--dump-config`。jsdom/快照只算单测，不算真实界面。
4. 真实公众号：按阶段 0 的固定样张人工粘贴比对，并记录“文本成功、图像成功/降级、失真的元素”。如果没有真实后台证据，相关能力必须标为未验收，不能写成已实现。
5. 安全矩阵：原始 HTML、`javascript:`、远程 img、越界路径、符号链接逃逸、异常大小/编码、Mermaid label 注入、剪贴板不可用，以及 DOMPurify 后是否还残留事件属性/危险 URI/不应存在的嵌入。另核对插件工具没有因面板曾选择目录而获得额外输入范围。未修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 或已有插件。

### D15. 发布与回滚

新插件不改用户数据或系统配置。禁用/卸载插件即可停止 UI 和工具，已导出的 HTML 和源 Markdown 保持原样；草稿/设置留在 DSH storage 作为本地恢复数据，由用户清理。输入 Markdown 的唯一人工保存路径会明确显示，工具不写回它。依赖更新、版本、lockfile 和构建产物按仓库 4.1 成对处理。

### D16. 本轮复核后的关键校正（2026-12-25）

1. **Host 不导入 `./wrapper`**：发布包检查发现它加载即创建 JSDOM/配置存储、在用户主目录创建 Wenyan 配置，并静态引入发布模块和两个发布专用 peer。改为 Host 主入口 + JSDOM，Mermaid 只在 Client；工具结果显式 `requires_client_render`。
2. **Mermaid 逐块降级只在 Client 实现**：上游浏览器 renderer 对整篇循环，任一错误整批抛出。Client 需按块调用官方 renderer 做隔离；Host 本来就不渲染，不做不存在的“Node 逐块成功”承诺。
3. **Client 与 Host 是两种输出角色**：Client 的预览/复制/导出是交互权威；Host 是工具批处理，不比较跨环境图表几何或 HTML 字节。共享结构化配置与诊断，不宣称单一输出。
4. **使用 DSH 的真实文件与选择服务**：Client 用 `ctx.uiWorkspace.pickDirectory()`，Host 的 `ctx.directoryPicker` 只有 `capability()`；文件统一走 `ctx.fs` 的 canonical target、版本守卫、沙箱和原子写入，不再手写 rename。UI 的临时授权与模型工具输入分开，模型不能因面板选择而扩权。
5. **工具职责收窄**：`convert` 总是写新文件、每次审批、从不覆盖；`check` 只读且不审批；`themes` 只读。去掉含义含混的“纯转换”分支，工具结果不返回整篇 HTML。
6. **有界资源与导出语义**：增补源、输出、图片、图表与 SVG 预算；预算超限按整次失败或单项降级明确处理。“自包含”只指本地资源全部内嵌，远程图片保持 URL 时标为“非完全自包含”。

## Risks / Trade-offs

| 风险 | 应对 |
| --- | --- |
| 公众号过滤 Base64、外链图或 HTML 属性 | 通过真实编辑器兼容性闸门；本地图片导出与手动逐图复制保底，不把平台行为写成保证 |
| Host 不渲染 Mermaid，工具生成的 HTML 只有图表源码 | 在工具 schema、结果和 UI 中结构化标明 `requires_client_render`；需要成品图表时在文章面板打开 Markdown 渲染后再复制或导出 |
| 上游浏览器 Mermaid renderer 一错全废，或主题 CSS 变量未展开 | Client 适配器逐块调用官方 renderer 隔离失败；主题适配层先展开变量并按主题声明覆盖；失败时显式降级，不伪造图片 |
| 上游 wrapper 的配置和发布副作用、或插件绕过 DSH 文件策略 | Host 只用主入口；文件经 `ctx.fs`、版本守卫和沙箱，UI 授权不并给模型，验收断言不加载 wrapper |
| 重依赖使 DSH Web 变慢 | 按需加载、懒初始化；如果 chunk 机制不支持，将 UI 改成用户触发的渲染，而不是假设可行 |
| XSS 或本地文件泄露 | 对源中 HTML 与最终 HTML 做 DOMPurify allowlist、CSS 属性白名单、URL 协议/图片边界、受信 Fetch、无 file://；不把上游渲染当安全保证，安全测试作为发布门槛 |
| 未验证的平台行为误导用户 | 验收文案精确到“文本/图片/图表、单张/整篇”，只在实际编辑器验证后升级承诺 |
| 用户编辑稿丢失 | 草稿持久化、Host 单写者与 revision 冲突检查、显式保存、离开前 flush、外部修改版本守卫；不自动写回输入 Markdown |

## Migration Plan

无数据迁移。首次打开可新建/打开本地 Markdown；现有 Markdown 不改动。回滚时禁用/卸载即可；此前显式导出的 HTML 和保存的 Markdown 不受影响，草稿可由用户清理。

## Open Questions

没有阻塞首期规格和任务拆分的未决决策。自定义 CSS、PlantUML、发布到草稿箱、多平台分发与知识库插件联动都是后续功能，不会改变本期工具和存储边界。
