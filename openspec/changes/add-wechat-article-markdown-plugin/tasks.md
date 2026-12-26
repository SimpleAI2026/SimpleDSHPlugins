# Tasks

> 以下任务均**待用户批准后实施**。本阶段只完成调研与 OpenSpec 规划，不创建 WechatArticlePlugin/，不安装依赖，不提交，不推送。

## 0. 规划阶段（本次）

- [x] 0.1 阅读 AGENTS.md、openspec/config.yaml、已有 OpenSpec 变更和现有插件结构。
- [x] 0.2 检索 GitHub 上 Stars > 1000 的公众号排版、Markdown 编辑器和 Mermaid 相关项目，并用 GitHub API 重新读取 Stars、Description、Topics。
- [x] 0.3 编写 research.md，包含原始需求原文、调研方法、读取时间、结果表、排除项和结论。
- [x] 0.4 编写 proposal.md、specs/、design.md、tasks.md。
- [x] 0.5 按当前 DSH 0.3.0-rc.5 核对原方案，收敛主题/发布/写工具等未决事项，并补全图片兼容、路径授权、草稿与审批设计；追加核对可复用的 Wenyan Core 内容内核；见 `review.md` 与 `research.md` 第 7 节。
- [x] 0.6 再次按 DSH 0.3.0-rc.5 实际服务和 `@wenyan-md/core@3.0.14` 发布包复核：改正目录选择、文件写入、Mermaid 降级、工具职责和跨端输出承诺，见 `design.md` D16 与 `review.md`。
- [ ] 0.7 用户审阅本轮修订后的变更并决定是否批准实施。

## 1. 阶段 0：外部兼容性闸门

- [ ] 1.1 用固定样张（标题、段落、嵌套列表、表格、引用、代码、外链脚注、任务列表）在真实公众号编辑器粘贴，记录日期、DSH/公众号入口、通过项与失真项。
- [ ] 1.2 用同一批样张验证本地 Base64 PNG、远程图片、Mermaid SVG/PNG、公式 SVG/PNG：分别记录能否保留、丢失位置和需手动上传的行为；不要只依据仓库 README。
- [ ] 1.3 把结果写成本地、版本化的兼容记录，并据此确认首期“文本可粘贴”“图片需逐张复制”“图表可粘贴”各自的界面文案和默认值；未通过的真实编辑器项保持未验收。
- [ ] 1.4 若四类资产都不能在公众号中稳定保留，锁定“正文 HTML 可粘贴 + 每张图片单独复制/手动上传”的降级交付，不引入公众号凭据或第三方图床。

## 2. 基线与 Bundle

- [ ] 2.1 创建 `WechatArticlePlugin/` 的 `package.json`、`cordis.patch.yml`、构建和测试骨架；按实测 DSH 0.3.x 填写 `dsh.bundle.patch`、`dsh.client.platform: web`、`exports`、`engines`、peer/dev 依赖。
- [ ] 2.2 在自定义 profile 安装最小骨架，确认 Host ESM、Client `main` / `sidebar.panellist`、返回对话的 layout 选择；记录 `--dump-config` 和真实窗口结果。
- [ ] 2.3 定义公开 DTO、诊断码、主题参数 schema、配置 schema（含 D9 资源预算）和稳定的服务边界；目录选择走 Client 的 `uiWorkspace.pickDirectory`，文件操作走 Host 的 `ctx.fs`，不从 Host `directoryPicker` 假设 `pick()`；只从已证实的 DSH service 接出功能。
- [ ] 2.4 由 Host 打开版本化的 `ctx.storageDomain` 保存草稿、来源路径、主题/参数和偏好，使用 revision 比较；验证关闭、重载、损坏 schema、不可用状态及两个窗口同时写草稿时的冲突，不在 vault 中建数据库。
- [ ] 2.5 注册经 `connection.fetch.register` 的固定 JSON 路由并加上受信图片字节读取；验证未授权访问和卸载后的路由清理。
- [ ] 2.6 锁定 `@wenyan-md/core@3.0.14`、`jsdom`、`DOMPurify`、`css-tree`，核对实际 `exports`、ESM/CJS 互操作和传递依赖许可证；确认插件只从主入口导入，不加载 `./wrapper`、发布/凭据/HTTP 入口，也不安装 wrapper 发布专用 peer。

## 3. Wenyan Core 渲染适配与主题

- [ ] 3.1 封装 Wenyan Core 主入口：Client 注入浏览器 Mermaid 逐块适配器，Host 用主入口 + JSDOM 并关闭 Mermaid；两边先 `handleFrontMatter` 再渲染正文，统一处理空输入、元数据、错误和输出 DTO，并记录 renderer。验证初始化开销、取消边界和 Host 不加载 wrapper/Mermaid。
- [ ] 3.2 实现 DOMPurify 的标签/属性/URL/CSS allowlist 与最终 HTML 消毒，处理源 HTML 与主题生成的内联样式；禁止脚本/事件/危险协议，不把未经消毒的字符串赋给活 DOM。
- [ ] 3.3 从 Wenyan Core 公开主题注册表加载并白名单 `default`、`orangeheart`、`lapis` 三套主题，核对作者/许可证并保留版权声明；集合不静默替换，禁止来源不明或 GPL 主题。
- [ ] 3.4 用 `css-tree` 展开主题 CSS 变量、做 `:root`/`var()` 解析，按每套主题声明的目标覆盖主色/字号，再把解析后的 CSS 交给 `applyStylesWithResolvedCss`；覆盖 `createCssApplier` 跳过变量、`createCssModifier` 只 prepend 的上游限制，不支持的参数不假装支持，非法值保持旧值。
- [ ] 3.5 先把相对/内部链接移除 `href`（不进入脚注），再使用 core 的 `isAddFootnote` 语义（每个合格外链按出现顺序编号、允许关闭）；按规格验证文末引用与关闭行为，不自建去重脚注算法。
- [ ] 3.6 为适配层写快照/单测：难例 Markdown、front matter、Client 逐块 Mermaid 与 Host 源码保留、公式失败回退、恶意 HTML/URL、主题变量与声明的参数、代码缩进、来源定位，以及同输入的结构/诊断一致性；不要求跨端图表几何或 HTML 字节一致。

## 4. 本地文件、图片与草稿

- [ ] 4.1 实现通过 `uiWorkspace.pickDirectory` 或明确路径打开 `.md`、另存和显式保存；经 `ctx.fs` 的 `resolve`/`contains`/`replaceIfVersion` 检查版本与原子写入，外部变化时提示冲突，转换/复制不自动写回；不解析成不可访问主机的同名本地路径。
- [ ] 4.2 实现草稿恢复、未保存提示、离开前 flush；验证面板重开和 DSH 重启后的状态，处理用户清除草稿。
- [ ] 4.3 实现本地图片授权范围、`ctx.fs` canonical 边界、仅位图的解码与大小/像素限制、缺失/越界/非法图提示；Host 不下载远程图片。
- [ ] 4.4 实现通过受信请求读取图片 Blob 和预览 object URL；本地图片导出内嵌且不写宿主绝对路径，远程图保留 https 地址并标为“非完全自包含”；不能执行 SVG 或不安全 data URL。
- [ ] 4.5 实现“每张图片复制 PNG”和手动上传说明；根据阶段 0 兼容记录决定是否启用“一键粘贴带图”文案，不未验先宣称。

## 5. Mermaid、公式与代码高亮

- [ ] 5.1 在 Client 为每个 Mermaid 代码块单独调用 Wenyan Core 的 `createBrowserMermaidRenderer`（保留严格安全模式和 HTML label 关闭），再替换成功块、降级失败块；生成资产状态和逐块诊断，不让一个语法错误拖垮全文或清空其他图表。转换 SVG 供公众号使用的表示，并验证 PNG/手动复制降级。
- [ ] 5.2 使用 Wenyan Core 的 MathJax 设置解析行内/块级公式，保留其 SVG 输出或按兼容记录栅格化；失败保留原文，不把没渲染的公式显示为图片。
- [ ] 5.3 直接使用 core 的 highlight.js/高亮主题，不重写高亮器；验证未知/无语言、缩进、空白和换行。
- [ ] 5.4 验证 Host 主入口 + JSDOM 在关闭 Mermaid 时的实际输出：Markdown/主题/公式/高亮可用，Mermaid 围栏保留且结果为 `requires_client_render`；断言没有加载 wrapper、Node Mermaid 或发布依赖，也不伪造图表。
- [ ] 5.5 测量 Wenyan Core/上游 Mermaid/公式依赖的体积和首屏路径；按真实 DSH 0.3.x Client 构建能力做按需 chunk，若不可用就采用用户触发的渲染按钮。

## 6. 面板、复制与导出

- [ ] 6.1 实现主面板与侧栏入口、编辑/预览分栏和窄面板单栏、主题/参数切换、标题/作者信息等界面状态；外层只用 DSH theme token，文章预览使用主题色。
- [ ] 6.2 实现转换状态、错误/诊断/兼容提示和取消；异步渲染有 generation，旧结果不得覆盖新编辑，主 HTML 与主题重绘不以迟到 response 覆盖当前草稿或主题。
- [ ] 6.3 实现一次用户 gesture 内的富文本 `text/html` + `text/plain` 剪贴板写入、失败回退（导出/手动复制）和复制后的图片核对提示；不在异步完成后才假装剪贴板成功。
- [ ] 6.4 实现用户目录/授权输出目录下的 HTML 导出与不覆盖策略（UI 替换须明确确认），测试本地图片全部内嵌时可离线打开、远程图不入正文时标为“非完全自包含”、无脚本/事件属性、主题样式可见。

## 7. 智能体工具与审批

- [ ] 7.1 用 `defineTool` + `ctx.tools.register` 注册 `wechat_article_convert`（总是写新文件）、`wechat_article_themes`、`wechat_article_check`（只读），提供有界 DTO/诊断/资产状态和完整 output schema；convert 不返回整篇 HTML，也没有无写盘模式。
- [ ] 7.2 限制工具的输入来源目录、输出根和来源图片范围；使用 `ctx.fs` 与当前沙箱，面板选择的目录不进入工具输入；从 `sourcePath` 转换时嵌入来源目录内的合规位图，内联 Markdown 不猜相对图片目录；用 `createIfAbsent` 从不覆盖已有输出，不修改 Markdown，不读取任意 Host 路径，核对结果不泄露未授权路径或图像字节。
- [ ] 7.3 只对 `wechat_article_convert` 通过 `tools/pre-execute` 返回 `ask`，`check`/`themes` 直接 `next()`；在真实 DSH 验证批准、拒绝、取消、无审批者、“批准一次不复用”、目标已存在时不覆盖。
- [ ] 7.4 确保 `exec.signal` 传递到可取消的转换/图片读取/渲染阶段；上游同步解析若无法抢占，返回后丢弃结果，取消不发布部分输出、不遗留临时文件。
- [ ] 7.5 验证 Host 含 Mermaid 的转换总是返回源码与 `requires_client_render`（不是失败成图），公式/主题失败则另行显式降级；在 Web 面板可重新渲染图表，不能把未成图算成功。

## 8. 验收与发布准备

- [ ] 8.1 在自定义 profile 和桌面 App 安装真实 Bundle，运行 `--dump-config`、工具调用和卸载/重载；确认路由、Client 注册与临时资源清理。
- [ ] 8.2 在真实 DSH 窗口验收空态、编辑预览、保存冲突、两个窗口草稿冲突、主题切换、复制失败回退、导出、取消、窄面板和键盘焦点；未真实验证的项目标为未验收。
- [ ] 8.3 安全矩阵：raw HTML、`javascript:`、越界或符号链接逃逸的本地图片、远程 img、异常编码/大小、Mermaid label 注入、公式注入、剪贴板权限、面板授权不扩给模型工具。不得把 jsdom/快照当作 UI 验收。
- [ ] 8.4 按阶段 0 的固定样张在真实公众号后台人工比对并记录，不把 README 或自动测试当平台验收；无法验证的输出不得宣称已支持。
- [ ] 8.5 按 `AGENTS.md` 4.1 检查版本、lockfile、peer/dev 依赖、构建产物与许可证声明，确认未修改 `docs/how-to-build-a-dsh-plugin.md`、已有插件与 `thirdparty/`。
- [ ] 8.6 运行插件类型检查、构建检查和 `npm run verify`，保留失败与修复记录；未通过前不宣称可发布。
