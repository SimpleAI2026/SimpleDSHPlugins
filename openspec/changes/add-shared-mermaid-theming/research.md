# 调研：可自定义样式的开源 Mermaid 美化项目

## 1. 原始需求（用户原文）

> 在 libs 中引入 mermaid 美化后的插件能力？搜索 github 上是否开源项目，可以自己调整样式等开源项目

> 先调研然后写 openspec

用户没有设置 Stars 门槛，因此本调研同时收录高星项目和少量功能贴近的小项目，并分别标明。本阶段只写调研与 OpenSpec。

## 2. 调研方法

- 在 GitHub 搜索仓库，关键词包括 beautiful mermaid、mermaid theme、mermaid themes、mermaid styler、mermaid beautifier、mermaid css、mermaid renderer、mermaid theme in:name、topic:mermaid-theme、pretty mermaid in:name、dsh mermaid in:name，并用网页搜索补充。
- 下表数据通过本机 `gh api` 逐个读取仓库、默认分支最近提交、最新 Release、README 和 package.json 得到。查询时间：2026-12-28 16:01–16:04（Asia/Shanghai）。日期均已换算为北京时间。
- npm 元数据查询于 2026-12-28 16:03（Asia/Shanghai）。为测量体积，仅在内存中读取了部分 npm 发布包，没有安装到仓库。
- 维护状态只根据提交和发布日期判断，未归档不等于仍在积极维护。本次没有实际运行这些候选渲染器做视觉对比。

## 3. GitHub 数据

| 项目 | Stars | 许可证（GitHub） | 默认分支最近提交 | 最新 Release | 归档 |
| --- | ---: | --- | --- | --- | --- |
| [mermaid-js/mermaid](https://github.com/mermaid-js/mermaid) | 91,669 | MIT | 2026-12-25（ef22d26） | mermaid@13.0.0（2026-12-17） | 否 |
| [lukilabs/beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) | 11,322 | MIT | 2026-05-06（2ac8bbb） | v1.1.2（2026-02-26） | 否 |
| [obsidianmd/pele](https://github.com/obsidianmd/pele) | 5,158 | NOASSERTION；LICENSE 正文为 MIT，另含 ISC 图标声明 | 2026-10-31（3a2f075） | 1.13.0（2026-10-31） | 否 |
| [imxv/Pretty-mermaid-skills](https://github.com/imxv/Pretty-mermaid-skills) | 1,627 | MIT | 2026-08-23（e234ab7） | 无 GitHub Release | 否 |
| [gotoailab/modern_mermaid](https://github.com/gotoailab/modern_mermaid) | 466 | MIT | 2026-06-07（a021cbc） | 无 GitHub Release | 否 |
| [excalidraw/mermaid-to-excalidraw](https://github.com/excalidraw/mermaid-to-excalidraw) | 929 | MIT | 2026-11-10（4187e84） | v1.1.0（2024-07-10） | 否 |
| [mermaid-js/mermaid-live-editor](https://github.com/mermaid-js/mermaid-live-editor) | 6,969 | MIT | 2026-12-25（6a234ae） | 无 GitHub Release | 否 |
| [mermaid-js/mermaid-cli](https://github.com/mermaid-js/mermaid-cli) | 5,240 | MIT | 2026-11-02（1423a0d） | 12.2.0（2026-11-02） | 否 |
| [1jehuang/mermaid-rs-renderer](https://github.com/1jehuang/mermaid-rs-renderer) | 1,856 | MIT | 2026-09-07（3726ccb） | v0.3.1（2026-07-07） | 否 |
| [sametcn99/vitepress-mermaid-renderer](https://github.com/sametcn99/vitepress-mermaid-renderer) | 70 | MIT | 2026-12-24（955626a） | v1.3.0（2026-12-24） | 否 |
| [MrmoLabs/dsh-mermaid](https://github.com/MrmoLabs/dsh-mermaid) | 26 | MIT | 2026-12-19（92a7402） | v0.6.0（2026-12-19） | 否 |
| [timedomain1/dsh-mermaid-renderer](https://github.com/timedomain1/dsh-mermaid-renderer) | 2 | MIT | 2026-12-28（b21303d） | v1.3.1（2026-12-28） | 否 |
| [Gordonby/MermaidTheming](https://github.com/Gordonby/MermaidTheming) | 14 | 未声明 | 2022-07-14（ed362be） | 无 GitHub Release | 否 |
| [jiahui-qin/easy-mermaid](https://github.com/jiahui-qin/easy-mermaid) | 1 | MIT | 2026-12-16（7a13b1f） | 无 GitHub Release | 否 |

## 4. 功能与适用性对比

| 项目 | 运行环境 | 与官方 Mermaid 的关系 | 可调整的样式 | 体积与许可证评估 | 结论 |
| --- | --- | --- | --- | --- | --- |
| mermaid-js/mermaid | 浏览器；Node 需额外 DOM 环境或 CLI | 官方本体 | 本仓库已装的 11.14.0 支持 `theme`（default、base、dark、forest、neutral、neo、redux 等）、`themeVariables`（配色、字体、字号、radius、strokeWidth 等）、`themeCSS`、`look`（classic、handDrawn、neo）、`layout`；流程图可调 `curve`、`nodeSpacing`、`rankSpacing`、`padding`。作者还可在源码中用 style、classDef、linkStyle | MIT。本地 11.14.0 的 `dist/mermaid.min.js` 为 3,164,970 字节，gzip 约 870,292 字节；npm 最新 13.0.0 已拆成多个子包 | **推荐作为渲染引擎**。WechatArticlePlugin 已通过 @wenyan-md/core 打包，不升级、不重复引入 |
| lukilabs/beautiful-mermaid | 纯 TypeScript，无 DOM 依赖，可用于浏览器和 Node；输出 SVG 或 ASCII | 独立渲染器，不依赖官方 Mermaid；依赖 elkjs、entities | 15 套主题；最少只需 bg、fg 两色，可再设 line、accent、muted、surface、border；支持 CSS 变量实时换主题、Shiki 主题、字体、画布边距和节点间距。README 的 RenderOptions 未列出圆角选项 | MIT；elkjs 0.11.0 为 EPL-2.0。beautiful-mermaid 1.1.3 的 dist/index.js 335,537 字节（gzip 68,161），不含 elkjs；elkjs 0.11.0 的 elk.bundled.js 1,627,496 字节（gzip 471,815） | 主题设计最值得借鉴。只支持流程图、状态图、时序图、类图、ER 图、XY 图 6 类；最近提交距今约 7 个多月 |
| obsidianmd/pele | 同步渲染 SVG，浏览器中可用 `mount()` 挂载；可按图类型拆分加载 | 独立渲染器，无运行时依赖；README 称支持 Mermaid 12.1.0 的全部内置图类型，使用自己的布局和视觉风格 | CSS 变量：--pele-bg、--pele-fg、--pele-muted、--pele-line、--pele-surface、--pele-border、--pele-accent、--pele-font、--pele-radius，以及 8 个图表系列色 | 主体 MIT，重置图标为 Lucide ISC；GitHub 未给出单一许可证标识。1.13.0 的 dist/pele.js 729,332 字节（gzip 273,485） | **首选备选渲染器**，尤其适合将来给没有 Mermaid 的 KnowledgeNotesPlugin 增加图表。替换现有引擎会改变布局和外观 |
| imxv/Pretty-mermaid-skills | Node CLI、AI Agent Skill | 基于 beautiful-mermaid，PNG 使用 @resvg/resvg-js | 15 套主题、自定义颜色、ELK 布局间距；6 类图 | MIT；含原生 PNG 渲染依赖 | 适合离线批量生成，不适合作为面板公共库 |
| gotoailab/modern_mermaid | 浏览器 React 编辑器 | 依赖官方 mermaid ^11.12.1 | 10 余套主题、背景、字体、深色模式、节点改色、缩放平移、PNG/JPG 导出。`src/utils/themes.ts` 用 `theme: 'base'` + `themeVariables` + `themeCSS` 定义主题 | MIT；整个应用依赖 Tailwind 等 | **交互和官方主题配置的主要参考**，不整体引入 |
| excalidraw/mermaid-to-excalidraw | 浏览器或 jsdom（需要 DOMParser） | 当前版本用 pele 解析，不需要官方 Mermaid 运行时 | 转成可继续编辑的 Excalidraw 元素，保留 style、classDef 等颜色 | MIT；显示还需 @excalidraw/excalidraw | 适合手绘编辑场景，不适合作为默认静态渲染 |
| mermaid-js/mermaid-live-editor | 浏览器 Svelte 应用，可 Docker 自托管 | 依赖官方 mermaid 13.0.0 | 实时编辑、预览、保存 SVG | MIT；依赖 Monaco 等，是完整应用 | 仅作外部调试工具参考 |
| mermaid-js/mermaid-cli | Node CLI / Docker | 依赖官方 mermaid 和 Puppeteer | 主题、背景、通过 --cssFile 传入 themeCSS | MIT；需要无头浏览器 | 不引入，避免 Host 运行无头浏览器 |
| 1jehuang/mermaid-rs-renderer | Rust 原生程序 / CLI | 独立 Rust 渲染器 | README 展示了 Theme 与 LayoutConfig，以及源码中的 init 主题配置 | MIT | 需要额外原生程序或编译步骤，不引入 |
| sametcn99/vitepress-mermaid-renderer | 浏览器，Vue / VitePress | peer 依赖官方 mermaid 11、12 或 13 | 深浅主题自适应、缩放、平移、全屏、下载；会自动注入样式表 | MIT；npm 包解包 87,803 字节（不含 mermaid） | 查看器交互参考；绑定 Vue，自动注入样式不符合 libs 规则 |
| MrmoLabs/dsh-mermaid | DSH Web 与桌面端插件 | DSH 会话中的 Mermaid 图表插件 | 跟随 DSH、官方主题、自定义字体字号与配色、classic / handDrawn、高级 themeVariables JSON | MIT | 同为 DSH 插件，可作为设置界面参考；Stars 少，不整体引入 |
| timedomain1/dsh-mermaid-renderer | DSH Web 与桌面端插件 | DSH 会话图表卡片，懒加载 Mermaid 引擎 | 查看、缩放、平移、复制源码 | MIT | 仅参考；Stars 很少 |
| jiahui-qin/easy-mermaid | 浏览器 React 应用 | 依赖官方 mermaid 和 @mermaid-js/layout-elk | README 称 13 套预设（GitHub 简介写 12 套）；可调 ELK/Dagre、连线、间距、字体、颜色、圆角和原始 themeVariables | MIT | 功能最贴近“自己调整样式”，但只有 1 Star，仅作功能清单参考 |
| Gordonby/MermaidTheming | Markdown 中的 Mermaid 指令示例 | 官方 Mermaid 的 init 指令 | 深色主题、字体、连线示例 | GitHub 未检测到许可证 | 2022 年后无提交，不复制内容 |

npm 包的“解包大小”包含类型声明和多种构建格式，不等于实际打进插件的体积，因此上表优先列具体发布文件。实际增量须在实施时用插件构建结果测量。

## 5. 仓库现状

- `libs/README.md`：`libs/` 只放源码，不是 npm 包；只能依赖 react、react-dom；不得引入其他 npm 包、`node:` 内置模块、插件代码或 DSH 运行时模块。组件不 import CSS，公共样式只从 `ui/styles.ts` 导出，并写在 `:where([data-dshx="__SCOPE__"])` 内。当前直接引用 `libs/` 的插件是 KnowledgeNotesPlugin、WechatArticlePlugin、Star500Plugin。
- WechatArticlePlugin 0.2.0：`src/client/renderer-client.ts` 缓存一个 `createBrowserMermaidRenderer`，配置为 `securityLevel: 'strict'` 和 `flowchart.htmlLabels: false`，没有设置主题。每篇文章最多 20 个图表，单个源码 64 KiB，单个输出 2 MiB；单块失败保留源码。Host 关闭 Mermaid，返回待客户端渲染状态。
- @wenyan-md/core 3.0.14（Apache-2.0）锁定 mermaid 11.14.0。`createBrowserMermaidRenderer` 接受 `mermaidConfig`，每次调用 `renderHtml` 都会重新 `mermaid.initialize`。WechatArticlePlugin 当前的 `lib/client.js` 为 12,049,936 字节。
- **静态检查发现的导出风险**：Mermaid 把大部分主题样式写在 SVG 内的 `<style>` 中。`renderer-client.ts` 在拿到渲染结果后立即调用 `sanitizeHtmlWithWindow`，而 `src/shared/sanitizer.ts` 禁止 `style` 标签；提取出的 SVG 也被放进新的 `figure`，没有 Wenyan 后处理所查找的 `data-wenyan-diagram="mermaid"` 标记，所以 Wenyan 的 `postRenderMermaidDiagrams` 不会再内联这些样式。最终样式过滤只允许 fill、stroke、stroke-width 等部分 SVG 属性，不允许自定义 CSS 变量、rx、ry。这是阅读源码得出的结论，尚未在桌面端截图验证。实施时必须先验证，并在消毒前把安全样式转成内联属性，否则换主题可能看不到效果。
- 深色主题的 PNG：现有 `svgHtmlToPngBlob` 先用白色填充画布，再绘制 SVG。深色图表若没有自带背景，浅色文字会看不清，因此美化后的深色 SVG 需要自带不透明背景。
- KnowledgeNotesPlugin：`src/client/markdown-preview.tsx` 把所有围栏代码块（包括 mermaid）显示为纯文本代码，并丢弃围栏语言信息；该插件没有 Mermaid 依赖，当前 `lib/client.js` 为 93,391 字节。若接入官方 Mermaid，体积会显著增加。
- MyCreatorPlugin、MulticaPlugin、Star500Plugin 的源码（排除数据文件）未发现 Mermaid 渲染。
- Mermaid 11.14.0 默认的 `secure` 列表为 secure、securityLevel、startOnLoad、maxTextSize、suppressErrorRendering、maxEdges。图表源码中的指令仍可能覆盖主题，因此需要定义优先级。
- `openspec/specs/` 目前为空。相关的进行中变更有 `add-wechat-article-markdown-plugin`（定义了现有 Mermaid 渲染）和 `fix-and-polish-notes-article-plugins`（创建了 `libs/`，尚未提交）。

## 6. 结论

推荐路线：**不整体引入第三方渲染器**。在 `libs/` 新增自写的轻量主题、SVG 样式内联和调整界面源码，借鉴 beautiful-mermaid 的少量颜色派生主题、modern_mermaid 的官方 Mermaid 主题配置方式；渲染由使用方插件注入。WechatArticlePlugin 继续使用现有 @wenyan-md/core + Mermaid 11.14.0。

理由：

1. 完全遵守 `libs/` 现有依赖规则，不需要放宽。
2. 保留官方 Mermaid 的图表类型覆盖，已有文章不会因为换引擎而失效。
3. 首个使用方不增加新的 npm 依赖，许可证只需保留现有依赖的声明。
4. 用户可以在界面上调整配色、字体、圆角、连线和间距。

如果用户更看重完全不同的视觉风格，备选是由使用方插件引入 beautiful-mermaid（6 类图）或 pele（覆盖面更广），不支持的图回退到官方 Mermaid。若用户希望 `libs/` 自带完整渲染，则需要用户明确同意修改 `libs/` 规则，不推荐。

第三方代码与主题：本方案默认自行编写预设，不复制第三方源码。若实施时复制任何 MIT 主题数据或代码，须固定上游提交并保留版权和许可证声明。

## 7. 调研后的用户决定（2026-12-28）

> 采用推荐线路：在 libs/diagram/ 自己写轻量的主题、SVG 样式处理和调整界面，借鉴 beautiful-mermaid 的配色方式和 modern_mermaid 的主题配置，先不更新其他 WechatArticlePlugin

上文保留初版调研记录。根据该决定，本期只新增公共库，不接入或修改任何插件；插件接入留到后续阶段，届时由用户另行决定。
