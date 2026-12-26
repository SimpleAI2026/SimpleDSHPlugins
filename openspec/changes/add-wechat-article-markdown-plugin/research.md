# 调研：Markdown 转微信公众号文章与 Mermaid 相关开源项目（GitHub Stars > 1000）

所属变更：`add-wechat-article-markdown-plugin`

## 1. 原始需求（用户原文）

> 增加其他几个事项：做一个类似 obsidian 的DeepSeek 插件，管理整体的知识库和笔记的能力，做一个类似写公众号文章，md 转换为公众号文章，mermaid 等都支持的能力，先调研开源市场 github，star 超过 1000 的类似的项目，写连个详细的 openspec + 调研的信息信息和原始需求也放到 openspec 中

说明：「写连个」按「写两个」理解。本调研对应其中第二个事项：做一个类似写公众号文章的能力，把 Markdown 转换为公众号文章，并支持 mermaid 等。第一个事项（类似 Obsidian 的知识库笔记插件）见 `openspec/changes/add-knowledge-base-notes-plugin/research.md`。

## 2. 调研范围

- 目标：找出 GitHub 上 Stars **严格大于 1,000** 的以下项目：
  1. Markdown 转微信公众号文章、公众号排版工具；
  2. Markdown 编辑器（作为写作与预览界面的参照）；
  3. Mermaid 及支持 Mermaid 的 Markdown 编辑/渲染项目；
  4. Markdown 解析、HTML 与 Markdown 互转等转换基础库（作为实现参照）。
- 不纳入：公众号文章下载/抓取/转 Markdown（方向相反）、微信机器人/SDK/小程序框架、简历排版、幻灯片工具等。排除清单见第 5 节。

## 3. 调研方法

1. 在用户 Mac 上通过已登录的 GitHub CLI（`gh api -X GET search/repositories`）检索，按 Stars 降序，每个查询取前 100 条。
2. 检索词（均附加 `stars:>1000`）：
   - `公众号 markdown`（16 条）、`公众号`（116）、`markdown 微信`（18）、`排版 markdown`（13）
   - `wechat markdown`（17）、`weixin markdown`（9）、`wechat editor`（3）
   - `topic:wechat`（215）、`topic:weixin`（69）
   - `topic:markdown`（494）、`markdown editor`（94）、`topic:markdown-editor`（58）、`topic:markdown-to-html`（14）
   - `topic:mermaid`（25）、`mermaid`（34）、`topic:diagram mermaid`（2）
3. 合并去重后，按 Description 关键词（markdown、md、排版、文章、editor、编辑、article 等）粗筛，再逐个阅读候选仓库的 Description、Topics 和 README。Mermaid 支持情况以 README 或 Topics 中的明确描述为准；README 未提及的，不写成「支持 Mermaid」。
4. 对入选仓库调用 `gh api repos/<owner>/<repo>` 重新读取 Stars、Description、Topics、归档状态和许可证；对许可证标识为 `NOASSERTION` 的重点项目读取 LICENSE 原文。
5. **Stars 读取时间：2026-12-25 12:20:00 至 12:21:42（北京时间）**。表中 Stars、Description、Topics 均来自这次读取，未手工修改。
6. 「与本需求的关系」「可借鉴点」是根据 Description 与 README 归纳的判断，不是 GitHub 原始字段。

## 4. 调研结果

初次清单共收录 **58** 个仓库，Stars 范围 1,025 至 91,633，按 Stars 从高到低排列。Topics 为空的仓库记为「（无）」。


| # | 仓库 | Stars | Description | Topics | 与本需求的关系 | 可借鉴点 | 状态 / 许可证 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | [mermaid-js/mermaid](https://github.com/mermaid-js/mermaid) | 91,633 | Generation of diagrams like flowcharts or sequence diagrams from text in a similar manner as markdown | diagrams, diagrams-as-code, documentation, flowchart, javascript, mindmap, typescript, uml-diagrams | Mermaid 基础：用文本生成流程图、时序图等图表 | 在浏览器中把 mermaid 代码块渲染为 SVG，是公众号图表支持的核心依赖候选 | 未归档 / MIT |
| 2 | [marktext/marktext](https://github.com/marktext/marktext) | 65,278 | 📝A simple and elegant markdown editor, available for Linux, macOS and Windows. | editor, electron, focus-mode, latex, linux, mac, macos, markdown, marktext, source-code, typewriter-mode, windows | Markdown 编辑器：简洁优雅的桌面 Markdown 编辑器 | 所见即所得、源码/打字机/专注模式；README 未提及 Mermaid | 未归档 / MIT |
| 3 | [jgm/pandoc](https://github.com/jgm/pandoc) | 47,376 | Universal markup converter | commonmark, converter, document, haskell, markdown, markup, pandoc, presentation, publishing | 相关：通用标记转换器 | Markdown 转 HTML 的转换能力参考；Haskell 实现，不适合直接嵌入 | 未归档 / GPL-2.0 |
| 4 | [markedjs/marked](https://github.com/markedjs/marked) | 37,377 | A markdown parser and compiler. Built for speed. | commonmark, compiler, gfm, hacktoberfest, markdown, parser | 相关：Markdown 解析与编译库 | 浏览器端 Markdown 转 HTML 的候选解析器 | 未归档 / NOASSERTION |
| 5 | [benweet/stackedit](https://github.com/benweet/stackedit) | 23,124 | In-browser Markdown editor | blogger, couchdb, dropbox, editor, gist, github, gitlab, google-drive, javascript, markdown, offline, stackedit, wordpress, zendesk | Markdown 编辑器：浏览器内 Markdown 编辑器 | 离线编辑与导出 | 未归档 / Apache-2.0 |
| 6 | [markdown-it/markdown-it](https://github.com/markdown-it/markdown-it) | 22,093 | Markdown parser, done right. 100% CommonMark support, extensions, syntax plugins & high speed | commonmark, javascript, markdown | 相关：Markdown 解析器，支持插件扩展 | 插件机制便于扩展 Mermaid 代码块与公众号样式输出；raphael-publish README 写明使用 markdown-it | 未归档 / MIT |
| 7 | [pandao/editor.md](https://github.com/pandao/editor.md) | 14,304 | The open source embeddable online markdown editor (component). | codemirror, commonmark, documentation, editor, flowchart, gfm, javascript, jquery, katex, markdown, markdown-editor, markdown-writer, marked, sequence-diagram, toc | Markdown 编辑器：可嵌入的在线 Markdown 编辑器组件 | 编辑/预览分屏组件形态 | 未归档 / MIT |
| 8 | [doocs/md](https://github.com/doocs/md) | 13,670 | ✍ WeChat Markdown Editor \| 一款高度简洁的微信 Markdown 编辑器：支持 Markdown 语法、自定义主题样式、内容管理、多图床、AI 助手等特性 | ai-bot, doocs, editor, llm, markdown, markdown-editor, tailwindcss, vite, vue, vue3, wechat, weixin | 直接同类：微信 Markdown 编辑器，Markdown 即时渲染为微信图文 | 主题与自定义 CSS、代码高亮主题、本地草稿、导入导出；README 明确支持 Mermaid 图表、PlantUML、KaTeX | 未归档 / WTFPL |
| 9 | [Milkdown/milkdown](https://github.com/Milkdown/milkdown) | 12,154 | 🍼 Plugin driven WYSIWYG  markdown editor framework. | editor, gfm, javascript, markdown, markdown-editor, milkdown, prosemirror, remarkjs, rich-text-editor, typescript, wysiwyg, wysiwyg-editor | Markdown 编辑器：插件驱动的所见即所得 Markdown 编辑器框架 | 所见即所得编辑器框架；README 未提及 Mermaid | 未归档 / MIT |
| 10 | [mixmark-io/turndown](https://github.com/mixmark-io/turndown) | 11,558 | 🛏 An HTML to Markdown converter written in JavaScript | browser, commonmark, gfm, html, html-to-markdown, javascript, markdown, node | 相关：HTML 转 Markdown 转换器 | 把粘贴的富文本转为 Markdown；raphael-publish 的魔法粘贴使用 turndown | 未归档 / MIT |
| 11 | [Vanessa219/vditor](https://github.com/Vanessa219/vditor) | 11,495 | ♏  一款浏览器端的 Markdown 编辑器，支持所见即所得（富文本）、即时渲染（类似 Typora）和分屏预览模式。An In-browser Markdown editor, support WYSIWYG (Rich Text),  Instant Rendering (Typora-like) and Split View modes. | commonmark, editor, gfm, lute, markdown, md, react, rich-text, typescript, typora, vue, wysiwyg | Markdown 编辑器：浏览器端 Markdown 编辑器，支持所见即所得、即时渲染和分屏预览 | README 写明支持复制到微信公众号/知乎、内置 wechat 主题，并通过 Mermaid 支持流程图等 | 未归档 / MIT |
| 12 | [lukilabs/beautiful-mermaid](https://github.com/lukilabs/beautiful-mermaid) | 11,317 | （无） | （无） | Mermaid 相关：Mermaid 图表渲染 | 图表美化渲染参考 | 未归档 / MIT |
| 13 | [hackmdio/codimd](https://github.com/hackmdio/codimd) | 10,162 | CodiMD - Realtime collaborative markdown notes on all platforms. | codimd, collaboration, hackmd, markdown, notes, realtime | Markdown 编辑器：实时协作 Markdown 笔记 | 协作编辑；非公众号方向 | 未归档 / AGPL-3.0 |
| 14 | [sparksuite/simplemde-markdown-editor](https://github.com/sparksuite/simplemde-markdown-editor) | 10,124 | A simple, beautiful, and embeddable JavaScript Markdown editor. Delightful editing for beginners and experts alike. Features built-in autosaving and spell checking. | （无） | Markdown 编辑器：可嵌入的 JavaScript Markdown 编辑器 | 轻量编辑器组件 | 未归档 / MIT |
| 15 | [MacDownApp/macdown](https://github.com/MacDownApp/macdown) | 9,849 | Open source Markdown editor for macOS. | cocoa, macos, markdown, markdown-converter, markdown-convertor, markdown-editor, markdown-to-html, markdown-viewer, markdown-writer, objective-c, xcode | Markdown 编辑器：macOS 开源 Markdown 编辑器 | 编辑与预览 | 未归档 / 未声明 |
| 16 | [joemccann/dillinger](https://github.com/joemccann/dillinger) | 8,297 | The last Markdown editor, ever. | blog, blogging, editor, ide, javascript, markdown, md, node, nodejs, writing | Markdown 编辑器：在线 Markdown 编辑器 | 编辑与导出 | 未归档 / MIT |
| 17 | [hedgedoc/hedgedoc](https://github.com/hedgedoc/hedgedoc) | 7,633 | HedgeDoc - Ideas grow better together | codimd, collaboration, diagrams, editor, hackmd, hacktoberfest, hedgedoc, markdown, notes, real-time | Markdown 编辑器：实时协作 Markdown 笔记平台 | 协作笔记；非公众号方向 | 未归档 / AGPL-3.0 |
| 18 | [mermaid-js/mermaid-live-editor](https://github.com/mermaid-js/mermaid-live-editor) | 6,965 | Edit, preview and share mermaid charts/diagrams. New implementation of the live editor. | diagrams, mermaid | Mermaid 相关：编辑、预览和分享 Mermaid 图表 | 图表编辑与预览交互 | 未归档 / MIT |
| 19 | [wechatsync/Wechatsync](https://github.com/wechatsync/Wechatsync) | 6,794 | 一键同步文章到多个内容平台，支持今日头条、WordPress、知乎、简书、掘金、CSDN、typecho各大平台，一次发布，多平台同步发布。解放个人生产力 | blog, chrome, chrome-extension, markdown, multiplatform, spider, vue, wechat-official-account, writer | 相关：浏览器扩展，把文章同步到 30+ 平台（含微信公众号），默认存为草稿 | 多平台草稿同步；依赖浏览器登录态，不作为首期发布通道 | 未归档 / GPL-3.0 |
| 20 | [purocean/yn](https://github.com/purocean/yn) | 6,794 | A highly extensible Markdown editor featuring version control, AI Copilot, document annotations, mind maps, document encryption, executable code snippets, chart embedding, HTML applets, plugins, and macro replacement. Its integrated sidebar terminal makes working with AI faster and more convenient. | agent, chatgpt, deepseek, drawio, editor, electron, gemini, koa2, markdown, markdown-editor, markdown-it, mermaid, monaco-editor, notebook, openai, opencode, plantuml, reveal-js, vscode, vue | Markdown 编辑器：可扩展的 Markdown 编辑器，带版本控制、AI Copilot 等 | README 写明支持嵌入 Mermaid 图形 | 未归档 / AGPL-3.0 |
| 21 | [gsantner/markor](https://github.com/gsantner/markor) | 6,630 | Text editor - Notes, ToDo & Filemanager (for Android) - Markdown, todo.txt, plaintext, math, .. | android-app, asciidoc, clipboard, csv-reader, editor, education, filemanager, markdown, markdown-editor, org-mode, org-mode-notes, orgmode, plaintext, school, syncthing, task-list, todo, todotxt, university, zim-wiki | Markdown 编辑器：Android 文本编辑器，支持 Markdown、待办等 | 移动端编辑 | 未归档 / NOASSERTION |
| 22 | [hinesboy/mavonEditor](https://github.com/hinesboy/mavonEditor) | 6,544 | mavonEditor - A markdown editor based on Vue that supports a variety of personalized features | editor, html, javascript, markdown, vue, webpack | Markdown 编辑器：基于 Vue 的 Markdown 编辑器 | Vue 编辑器组件 | 未归档 / MIT |
| 23 | [mermaid-js/mermaid-cli](https://github.com/mermaid-js/mermaid-cli) | 5,236 | Command line tool for the Mermaid library | cli, diagrams, mermaid | Mermaid 相关：Mermaid 命令行工具 | 服务端/命令行渲染图表为图片的参考；依赖浏览器环境 | 未归档 / MIT |
| 24 | [obsidianmd/pele](https://github.com/obsidianmd/pele) | 5,129 | Renders Mermaid diagrams faster than you'd run from a volcano! 🌋 | charts, diagramming, diagrams, mermaid, mermaid-diagrams, mermaidjs | Mermaid 相关：更快渲染 Mermaid 图表 | 图表渲染性能参考 | 未归档 / NOASSERTION |
| 25 | [KDE/ghostwriter](https://github.com/KDE/ghostwriter) | 5,080 | Text editor for Markdown | （无） | Markdown 编辑器：Markdown 文本编辑器 | 专注写作 | 未归档 / GPL-3.0 |
| 26 | [Tencent/cherry-markdown](https://github.com/Tencent/cherry-markdown) | 4,952 | ✨ A Markdown Editor | editor, javascript, markdown | Markdown 编辑器：腾讯开源 Markdown 编辑器 | README 写明支持 Mermaid 图表（可拖拽调整大小与对齐）、数学公式 | 未归档 / NOASSERTION |
| 27 | [isjiamu/gzh-design-skill](https://github.com/isjiamu/gzh-design-skill) | 4,684 | 把 Markdown 一键排成可直接粘进公众号编辑器的精致 HTML —— 6 套精选主题 + 主题生成器 + 双关卡校验。An AI-agent skill that turns Markdown into paste-ready WeChat article HTML. | agent-skill, ai-agent, claude-code, codex, cursor, gongzhonghao, html, markdown, rich-text, skill, typesetting, wechat, weixin | 直接同类：给 AI Agent 用的公众号排版 Skill，把 Markdown 排成可直接粘进公众号编辑器的 HTML | 样式全部内联、规避公众号过滤的写法、产物校验脚本、带复制按钮的预览页 | 未归档 / NOASSERTION |
| 28 | [mdnice/markdown-nice](https://github.com/mdnice/markdown-nice) | 4,678 | 支持主题设计的 Markdown 编辑器，让排版变 Nice | antd, markdown, react, wechat | 直接同类：支持自定义样式的 Markdown 编辑器，支持微信公众号、知乎和稀土掘金 | 主题样式体系与多平台排版 | 未归档 / GPL-3.0 |
| 29 | [lyricat/wechat-format](https://github.com/lyricat/wechat-format) | 4,554 | 微信公众号排版编辑器，转换 Markdown 到微信特制的 HTML | （无） | 直接同类：把 Markdown 转换为微信特制 HTML 的公众号排版编辑器（README 注明已停止维护） | 修复列表被微信编辑器重置样式、外链转文末参考文献 | 未归档 / 未声明 |
| 30 | [shd101wyy/markdown-preview-enhanced](https://github.com/shd101wyy/markdown-preview-enhanced) | 4,464 | One of the 'BEST' markdown preview extensions for Atom editor! | atom, atom-package, katex, markdown, markdown-editor, mathjax, mermaid, pandoc, plantuml, toc | Markdown 渲染：Markdown 预览扩展 | README 写明支持 Mermaid、PlantUML、GraphViz 等多种图表 | 未归档 / NOASSERTION |
| 31 | [yuzutech/kroki](https://github.com/yuzutech/kroki) | 4,444 | Creates diagrams from textual descriptions! | api, blockdiag, bpmn, bytefield, c4, diagrams, ditaa, erd, excalidraw, graphviz, hacktoberfest, images, mermaid, pikchr, plantuml, svgbob, text, uml, umlet, wavedrom | 图表相关：从文本描述生成图表的服务，支持多种图表语言 | 统一图表渲染接口；需要服务端，不作为默认方案 | 未归档 / MIT |
| 32 | [nicejade/markdown-online-editor](https://github.com/nicejade/markdown-online-editor) | 4,001 | 📝 基于 Vue2、Vditor，所构建的在线 Markdown 编辑器，支持绘制流程图、甘特图、时序图、任务列表、echarts 图表、五线谱，以及 PPT 预览、视频音频解析、HTML 自动转换为 Markdown 等功能。https://www.niceshare.site | editor, flowchart, gantt-diagram, markdown, sequence-diagram, to-do-list, vditor, vue | Markdown 编辑器：基于 Vue2、Vditor 的在线 Markdown 编辑器 | 描述写明支持绘制流程图、时序图等 | 未归档 / MIT |
| 33 | [geekjourneyx/md2wechat-skill](https://github.com/geekjourneyx/md2wechat-skill) | 3,866 | 面向 AI Agent 的微信公众号创作与发布 CLI：Markdown 排版、AI 配图、预览与草稿创建；支持由浏览器 Agent 保存知乎、CSDN、头条未发布草稿。 | agent-cli, ai-agent, ai-writing, claude-code, claude-skills, cli, go, markdown, markdown-converter, markdown-formatter, markdown-to-html, markdown-to-wechat, mcp-server, md2wechat, wechat, wechat-article, wechat-mp, wechat-official-account, wechat-public-account, weixin | 直接同类：面向 AI Agent 的公众号创作与发布 CLI；README 提到 DSH 插件 dsh-md2wechat | convert/inspect/preview 命令拆分、草稿前检查；许可证为 Source Available（基于 BSL 1.1），且排版预览依赖付费 API，不宜复制或默认依赖 | 未归档 / NOASSERTION |
| 34 | [blossom-editor/blossom](https://github.com/blossom-editor/blossom) | 3,795 | A markdown editor that you can deploy on your own servers to achieve cloud storage and device synchronization（支持私有部署的云端存储双链笔记软件） | blog, client-server, editor, markdown | Markdown 编辑器：可自部署的 Markdown 编辑器 | 云端存储与同步 | 未归档 / MIT |
| 35 | [mdx-editor/editor](https://github.com/mdx-editor/editor) | 3,739 | A rich text editor React component for markdown | editor, lexical, markdown, markdown-editor, mdx, react, reactjs, rich-text-editor | Markdown 编辑器：React Markdown 富文本编辑器组件 | React 编辑器组件候选 | 未归档 / MIT |
| 36 | [lukakerr/Pine](https://github.com/lukakerr/Pine) | 3,478 | A modern, native macOS markdown editor | editor, lightweight, macos, markdown, markdown-editor, minimal, osx, swift | Markdown 编辑器：macOS 原生 Markdown 编辑器 | 原生编辑体验 | 未归档 / NOASSERTION |
| 37 | [Ionaru/easy-markdown-editor](https://github.com/Ionaru/easy-markdown-editor) | 3,097 | EasyMDE: A simple, beautiful, and embeddable JavaScript Markdown editor. Delightful editing for beginners and experts alike. Features built-in autosaving and spell checking. | markdown, markdown-converter, markdown-editor, markdown-parser, markdown-to-html, markdown-viewer | Markdown 编辑器：可嵌入的 JavaScript Markdown 编辑器 | 轻量组件 | 未归档 / MIT |
| 38 | [uiwjs/react-md-editor](https://github.com/uiwjs/react-md-editor) | 2,949 | A simple markdown editor with preview, implemented with React.js and TypeScript. | editor, javascript, markdown, markdown-editor, react, react-markdown-editor, reactjs, textarea, textarea-editor, typescript | Markdown 编辑器：React 实现的带预览 Markdown 编辑器 | README 写明支持自定义 Mermaid 预览 | 未归档 / MIT |
| 39 | [outline/rich-markdown-editor](https://github.com/outline/rich-markdown-editor) | 2,930 | The open source React and Prosemirror based markdown editor that powers Outline. Want to try it out? Create an account: | editor, hacktoberfest, javascript, markdown, prosemirror, wysiwyg, wysiwyg-editor | Markdown 编辑器：Outline 使用的 React/Prosemirror Markdown 编辑器（已归档） | 所见即所得编辑器；已归档 | 已归档 / BSD-3-Clause |
| 40 | [MadMaxChow/VLOOK](https://github.com/MadMaxChow/VLOOK) | 2,629 | VLOOK™ 是优雅好用的 Typora/Markdown 主题包和排版增强插件。  VLOOK™ is an elegant and practical THEME PACKAGE × TYPESETTING PLUS for Typora/Markdown | document, layout, markdown, presentation, theme, typesetting, typora | 相关：Typora/Markdown 主题包与排版增强插件 | 中文排版主题参考 | 未归档 / MIT |
| 41 | [imzbf/md-editor-v3](https://github.com/imzbf/md-editor-v3) | 2,627 | Markdown editor for vue3, developed in jsx and typescript, dark theme、beautify content by prettier、render articles directly、paste or clip the picture and upload it... | editor, jsx, markdown, markdown-editor, theme, tsx, vue, vue3 | Markdown 编辑器：Vue3 Markdown 编辑器 | README 写明支持 mermaid 与 katex | 未归档 / MIT |
| 42 | [drl990114/MarkFlowy](https://github.com/drl990114/MarkFlowy) | 2,488 | A high-performance, local-first Markdown editor and general-purpose text editor for Windows, macOS, and Linux, with WYSIWYG and Markdown source editing. | ai, chatgpt, cross-platform, deepseek, editor, linux-app, local-first, macos-app, markdown, markdowneditor, notes-app, reactjs, rust-lang, tauri, typescript, windows-app | Markdown 编辑器：本地优先的跨平台 Markdown 编辑器 | README 写明支持 Mermaid 图表 | 未归档 / AGPL-3.0 |
| 43 | [retext-project/retext](https://github.com/retext-project/retext) | 2,072 | ReText: Simple but powerful editor for Markdown and reStructuredText | editor, markdown, markdown-editor, markup-language, restructuredtext | Markdown 编辑器：Markdown 与 reStructuredText 编辑器 | 桌面编辑 | 未归档 / GPL-2.0 |
| 44 | [jamiemcg/Remarkable](https://github.com/jamiemcg/Remarkable) | 2,040 | Remarkable - The Markdown Editor for Linux http://remarkableapp.github.io | linux, live-preview, markdown, markdown-editor, syntax-highlighting, ubuntu | Markdown 编辑器：Linux Markdown 编辑器 | 实时预览 | 未归档 / MIT |
| 45 | [markdown-viewer/markdown-viewer-extension](https://github.com/markdown-viewer/markdown-viewer-extension) | 1,909 | Markdown to perfect Word in one click — Mermaid, Vega, drawio, canvas, Infographic, Graphviz, LaTeX (editable), code highlighting, local processing | （无） | Markdown 渲染：一键把 Markdown 转为 Word，描述提及 Mermaid 等 | 图表转图片后嵌入文档的思路 | 未归档 / GPL-3.0 |
| 46 | [1jehuang/mermaid-rs-renderer](https://github.com/1jehuang/mermaid-rs-renderer) | 1,854 | A fast native Rust Mermaid diagram renderer. No browser required. 500-1000x faster than mermaid-cli. | cli, diagram, flowchart, mermaid, rust, svg | Mermaid 相关：Rust 原生 Mermaid 渲染器，无需浏览器 | 无浏览器渲染 SVG 的候选，需在实施时验证图表类型覆盖 | 未归档 / MIT |
| 47 | [tianyaxiang/neurapress](https://github.com/tianyaxiang/neurapress) | 1,838 | NeuraPress 是一个现代化的 Markdown 编辑器，专注于提供优质的微信公众号排版体验。响应式设计，支持移动设备。搭配 DeepSeek和微信公众号助手使用，碎片时间也能用手机发有排版的文章了。 | markdown-editor, markdown-to-html, nextjs | 直接同类：专注微信公众号排版体验的 Markdown 编辑器 | 实时预览、模板切换、一键复制带格式内容、移动端编辑 | 未归档 / MIT |
| 48 | [AlexanderGrooff/mermaid-ascii](https://github.com/AlexanderGrooff/mermaid-ascii) | 1,646 | Render Mermaid graphs inside your terminal | （无） | Mermaid 相关：在终端渲染 Mermaid 图 | 文本化预览参考 | 未归档 / MIT |
| 49 | [imxv/Pretty-mermaid-skills](https://github.com/imxv/Pretty-mermaid-skills) | 1,623 | AI Agent Skill to generate and render beautiful Mermaid diagrams as SVG or terminal ASCII — 15 themes, 6 diagram types, batch CLI, no browser. | agent-skills, ai-agents, ascii-art, claude-code, codex, cursor, diagram-generator, documentation, flowchart, mermaid, mermaid-diagram, skills, svg | Mermaid 相关：生成并渲染 Mermaid 图表为 SVG 或 ASCII 的 Agent Skill | 面向智能体的图表生成 | 未归档 / MIT |
| 50 | [maqi1520/mdx-notes](https://github.com/maqi1520/mdx-notes) | 1,594 | ⛷ Cross-platform note-taking software, public layout editor, using MDX ⛷ 跨平台笔记软件，公众号排版编辑器，使用MDX来排版 | markdown, markdown-editor, mdx, nextjs, note-taking, notes | 直接同类：公众号排版编辑器，同时是跨平台 Markdown 笔记软件，使用 MDX 排版 | 一键复制到公众号、外链转 span、脚注、桌面版本地文件管理；可衔接知识库笔记 | 未归档 / GPL-3.0 |
| 51 | [laobubu/HyperMD](https://github.com/laobubu/HyperMD) | 1,586 | A WYSIWYG Markdown Editor for browsers. Break the Wall between writing and previewing. | codemirror, editor, markdown, markdown-editor, typescript, wysiwyg | Markdown 编辑器：浏览器所见即所得 Markdown 编辑器 | README 提及 Mermaid | 未归档 / MIT |
| 52 | [xykong/flux-markdown](https://github.com/xykong/flux-markdown) | 1,401 | Markdown Preview Enhanced for macOS QuickLook | developer-tools, gfm, katex, macos, markdown, markdown-preview, markdown-viewer, mermaid, quicklook, quicklook-extension, swift | Markdown 渲染：macOS QuickLook 的 Markdown 预览 | README 写明支持 Mermaid 图表 | 未归档 / GPL-3.0 |
| 53 | [caol64/wenyan-mcp](https://github.com/caol64/wenyan-mcp) | 1,380 | 文颜 MCP Server 可以让 AI 自动将 Markdown 文章排版后发布至微信公众号。 | mcp-server, wechat, wenyan | 直接同类：文颜 MCP Server，让 AI 把 Markdown 排版后发布到微信公众号草稿箱 | AI 调用渲染、主题管理、发布草稿的工具划分；发布草稿需要公众号 AppID/Secret | 未归档 / Apache-2.0 |
| 54 | [marswaveai/ColaMD](https://github.com/marswaveai/ColaMD) | 1,343 | A free, elegant Markdown editor for macOS, Windows and Linux. Simple by design, always in sync with the file on disk. | electron, linux, macos, markdown, markdown-editor, notes, open-source, windows, writing, wysiwyg | Markdown 编辑器：跨平台 Markdown 编辑器 | README 写明 Mermaid 渲染，并支持带格式复制到微信等富文本编辑器 | 未归档 / MIT |
| 55 | [caol64/wenyan](https://github.com/caol64/wenyan) | 1,107 | 文颜- Markdown文章排版美化工具，支持微信公众号、今日头条、知乎等平台。 | swiftui, wechat, wenyan | 直接同类：多平台 Markdown 排版与发布工具（macOS 版），支持微信公众号、知乎、今日头条等 | 内置与自定义主题、链接转脚注、front matter、导出长图 | 未归档 / Apache-2.0 |
| 56 | [tenngoxars/WeMD](https://github.com/tenngoxars/WeMD) | 1,047 | 更优雅的 Markdown 公众号编辑器 | markdown-editor, markdown-it, markdown-to-html | 直接同类：用 Markdown 写公众号的编辑器，本地优先 | 十余款主题、可视化设计器、公众号深色模式预览、复制到公众号、导出 HTML/PNG 长图；README 明确支持 Mermaid 图表 | 未归档 / MIT |
| 57 | [markrahq/markra](https://github.com/markrahq/markra) | 1,034 | A WYSIWYG Markdown editor with native AI. Fully open source. Free to use. Your data stays local. | ai-editor, ai-writing, desktop-app, local-first, markdown-editor, react, tauri, typescript, wysiwyg-markdown | Markdown 编辑器：带原生 AI 的所见即所得 Markdown 编辑器 | README 写明内联渲染 Mermaid 图表 | 未归档 / AGPL-3.0 |
| 58 | [liuxiaopai-ai/raphael-publish](https://github.com/liuxiaopai-ai/raphael-publish) | 1,025 | Raphael Publish - 公众号排版大师 \| 现代 Markdown 排版引擎 | markdown, markdown-editor, wechat | 直接同类：面向微信公众号的 Markdown 排版引擎 | 富文本粘贴转 Markdown、外链图片转 Base64、列表与表格 DOM 重塑、手机/平板/桌面预览 | 未归档 / MIT |

### 4.1 直接面向公众号的项目

上表中直接面向「Markdown 转公众号文章 / 公众号排版」的项目有 13 个：

| 仓库 | Stars | 类型 | Mermaid（README 依据） |
| --- | --- | --- | --- |
| doocs/md | 13,670 | 微信 Markdown 编辑器 | README 写明「支持 Mermaid 图表、PlantUML」 |
| wechatsync/Wechatsync | 6,794 | 多平台文章同步浏览器扩展（含公众号，默认草稿） | 未提及 |
| isjiamu/gzh-design-skill | 4,684 | AI Agent 公众号排版 Skill | 未提及 |
| mdnice/markdown-nice | 4,678 | 支持主题设计的 Markdown 编辑器，支持公众号、知乎、掘金 | 未提及 |
| lyricat/wechat-format | 4,554 | Markdown 转微信特制 HTML（README 注明停止维护） | 未提及 |
| geekjourneyx/md2wechat-skill | 3,866 | 面向 AI Agent 的公众号创作与发布 CLI | 未提及 |
| tianyaxiang/neurapress | 1,838 | 公众号排版 Markdown 编辑器 | 未提及 |
| maqi1520/mdx-notes | 1,594 | 公众号排版编辑器 + 跨平台笔记软件 | 未提及 |
| caol64/wenyan-mcp | 1,380 | 文颜 MCP Server，AI 排版并发布到公众号草稿箱 | 仅在示例中出现 mermaid 代码块，未明确说明支持 |
| caol64/wenyan | 1,107 | 文颜 macOS 版，多平台 Markdown 排版与发布 | 未提及 |
| tenngoxars/WeMD | 1,047 | 本地优先的公众号 Markdown 编辑器 | README 写明支持 Mermaid 图表 |
| liuxiaopai-ai/raphael-publish | 1,025 | 公众号 Markdown 排版引擎 | 未提及 |
| Vanessa219/vditor（编辑器，README 写明支持复制到微信公众号/知乎） | 11,495 | 浏览器端 Markdown 编辑器 | README 写明通过 Mermaid 支持流程图、时序图、甘特图 |

另有思源笔记 `siyuan-note/siyuan`（47,828，见知识库调研）README 写明支持「Copy to WeChat MP」，`marswaveai/ColaMD`（1,343）README 写明支持带格式复制到微信等富文本编辑器。

### 4.2 已有的 DSH 公众号相关插件（均未超过 1,000 Stars，不计入上表）

| 仓库 | Stars（检索时） | Description |
| --- | --- | --- |
| geekjourneyx/dsh-md2wechat | 6 | DSH 一站式公众号创作插件，集成写作润色、标题优化、主题与高级模块排版、智能配图，支持预览、导出及保存到公众号草稿箱。 |
| lqshow/dsh-wechat-studio | 64 | 微信公众号全链路成稿台（支持 DeepSeek Harness / Antigravity / CLI）…… |
| jerryjiao/dsh-wewrite | 17 | 微信公众号 AI 写作插件，跑在 DeepSeek Harness 里…… |
| Geekhyt/dsh-markdown-studio | 8 | 专注 Markdown 写作，公众号精美版式一键直出 —— DeepSeek Harness 本地优先写作与微信公众号排版插件（8 套主题 · 自定义 CSS · 自定义写作 Skill） |

`geekjourneyx/md2wechat-skill` 仓库的 `docs/DSH.md` 说明 `dsh-md2wechat` 是为 DSH 开发的公众号创作插件：在对话中写作，在右侧文章面板润色正文、调整标题、切换主题和配图，再导出 HTML 或保存到公众号草稿箱；插件调用单独安装的 md2wechat CLI。该文档还说明预览和导出 HTML 需要 md2wechat API Key，预览会把文章发送到付费排版服务；保存草稿另需公众号 AppID 和 Secret。`md2wechat-skill` 的 LICENSE 为 Source Available（基于 Business Source License 1.1）。

## 5. 排除的项目与理由

| 仓库 | Stars（检索时） | 排除理由 |
| --- | --- | --- |
| wechat-article/wechat-article-exporter | 13,262 | 公众号文章批量下载，方向与「Markdown 转公众号」相反 |
| qiye45/wechatDownload | 10,329 | 公众号文章批量下载 |
| rachelos/we-mp-rss | 5,450 | 公众号转 Markdown / PDF、RSS 订阅，方向相反 |
| jackwener/wechat-article-to-markdown | 1,110 | 公众号文章抓取并转为 Markdown，方向相反 |
| wnma3mz/wechat_articles_spider、striver-ing/wechat-spider、lqqyt2423/wechat_spider | 3,495 / 3,018 / 1,604 | 公众号文章爬虫 |
| iniwap/AIWriteX、Anning01/AIMedia | 2,483 / 2,730 | 自动抓热点、AI 生成并发布文章，不是 Markdown 排版转换工具 |
| hanshuaikang/AI-Media2Doc | 4,128 | 音视频转文档 |
| icindy/wxParse、sbfkcel/towxml、TooBug/wemark | 7,694 / 2,891 / 1,310 | 微信小程序内的 HTML/Markdown 渲染库，不是公众号文章排版 |
| mdnice/markdown-resume、hua1995116/react-resume-site | 1,984 / 2,340 | 简历排版 |
| slidevjs/slidev、marp-team/marp | 49,927 / 12,857 | Markdown 幻灯片 |
| mermaidjs/mermaid-live-editor、mermaidjs/mermaid.cli | 1,021 / 1,086 | 已迁移的旧仓库，分别指向 mermaid-js/mermaid-live-editor 与 mermaid-js/mermaid-cli |
| outline/rich-markdown-editor | 2,930 | 已归档（列入结果表并标注，仅作历史参考） |
| binarywang/WxJava、wechaty/wechaty 等 | 不等 | 微信开发 SDK / 机器人框架，与文章排版无关 |

说明：排除表中的 Stars 来自检索阶段（2026-12-25 12:10 前后，北京时间），只用于说明排除对象。

## 6. 调研结论

1. Markdown 转公众号文章已有成熟开源方案。代表项目：doocs/md（13,670）、mdnice/markdown-nice（4,678）、isjiamu/gzh-design-skill（4,684）、lyricat/wechat-format（4,554）、geekjourneyx/md2wechat-skill（3,866）、WeMD（1,047）、raphael-publish（1,025）。
2. 这些项目的共同做法：
   - **样式内联**：公众号编辑器会过滤 `<style>`、class 等写法，因此输出时把样式写成内联 `style`（gzh-design-skill README 明确说明「所有样式内联」并规避公众号会过滤的写法）。
   - **主题**：提供多套排版主题，部分支持自定义 CSS（doocs/md、mdnice、WeMD、wenyan）。
   - **一键复制**：复制带格式的富文本到剪贴板，粘贴进公众号编辑器（neurapress、WeMD、raphael-publish、mdx-notes）。
   - **图片处理**：外链图片转 Base64（raphael-publish），或上传到图床/微信素材（doocs/md、WeMD、wenyan）。
   - **微信兼容修复**：列表和表格在微信中不塌陷（raphael-publish、wechat-format），外链转文末脚注（wechat-format、wenyan、mdx-notes）。
   - **多端预览**：手机、平板、桌面宽度预览（raphael-publish），公众号深色模式预览（WeMD）。
3. Mermaid 支持：doocs/md、WeMD 明确支持 Mermaid；Vditor、Cherry Markdown、markdown-preview-enhanced、react-md-editor、md-editor-v3、MarkFlowy、ColaMD、Markra 等编辑器/渲染器也支持 Mermaid。Mermaid 本体 `mermaid-js/mermaid`（91,633）在浏览器中渲染 SVG；公众号文章中通常需要把图表转成图片，具体兼容性需在实施时实测。
4. 发布到草稿箱：wenyan-mcp、md2wechat 支持保存到公众号草稿箱，但需要公众号 AppID/Secret，且 md2wechat 的部分能力依赖付费 API。首期建议以「生成可复制的公众号 HTML」为主，草稿箱发布作为可选后续能力。
5. 许可证：doocs/md 为 WTFPL，WeMD、raphael-publish、neurapress 为 MIT，mdnice、mdx-notes 为 GPL-3.0，md2wechat 为 Source Available。插件可以借鉴思路，复制代码前必须核对许可证。
6. 对本插件的启示：做成 DSH 双端插件，提供 Markdown 编辑 + 公众号样式预览 + 主题切换 + Mermaid 等图表渲染为图片 + 一键复制到公众号 + 导出 HTML；同时注册工具，让会话中的智能体把 Markdown（包括知识库中的笔记）转换为公众号 HTML。详见 `design.md`。

以上是应用层调研；本轮追加的“直接复用可嵌入的开源排版内核”结论见第 7 节，并取代原方案中自行实现 Markdown/样式管线的默认路线。

## 7. 追加调研：可复用的公众号渲染内核（2026-12-25 14:42–14:45，Asia/Shanghai）

### 7.1 检索方法与判断标准

1. 对 GitHub 上的公众号排版项目，核对仓库 Stars、许可证和是否有**独立发布的 npm 库**；`gh api repos/...` 读取仓库字段，`registry.npmjs.org` 读取实际发布名、最新版本、解包体积、导出映射和依赖。
2. 拉取 tarball 阅读 README、`exports`、类型声明和关键实现，不以仓库首页“支持 Markdown/Mermaid”代替“有可嵌入 API”。
3. 判断标准：能在 Node/browser 直接引入；支持 Markdown + 主题 + 代码高亮 + Mermaid；主题/输出的许可证允许再分发；能产出适合公众号的内联样式 HTML；发布物确实包含我们需要的入口。

### 7.2 候选对比

| 候选 | Stars / 许可证 | 发布物与关键事实 | 判断 |
| --- | --- | --- | --- |
| **caol64/wenyan-core → [`@wenyan-md/core`](https://www.npmjs.com/package/@wenyan-md/core)** | 核心仓 45，Apache-2.0；其上层 [caol64/wenyan](https://github.com/caol64/wenyan) 为 1,107 Stars、Apache-2.0 | `@wenyan-md/core` `3.0.14`，2026-12-17 发布，ESM，解包约 200 KB；`createWenyanCore`、`renderMarkdown`、`applyStylesWithTheme`、`handleFrontMatter`；内置 8 套主题、`highlight.js`、MathJax、Mermaid 的环境注入渲染器、微信后处理。依赖 `marked`、`mermaid`、`mathjax-full` 等；`jsdom` 是可选的 Peer（Node 渲染需要）。 | **首选**。它正好提供“Markdown → 样式 HTML → 公众号”的完整内核，并且有正式 npm 发布物。核心仓库单独 Stars 未达 1,000，但它是已超过 1,000 Stars 的 Wenyan 项目的官方内核库；将这个问题在选型中明确记录，不拿上层 Stars 冒充核心仓 Stars。 |
| [doocs/md](https://github.com/doocs/md) | 13,669，WTFPL | 仓库含 `packages/core`，使用 `marked`、Mermaid、KaTeX、PlantUML、主题 CSS 等；但 `@md/core` 在 npm 为 404，`packages/core/package.json` 的 exports 直接指向 `src/*.ts` 且依赖 `workspace:*` 的 `@md/shared`。 | **暂不默认采用**。能力和许可证都好，但不是可直接安装的发布内核；要复制/改写大量源码和 workspace 依赖，维护成本高于先适配 Wenyan。保留为路线 B。 |
| [mdnice/markdown-nice](https://github.com/mdnice/markdown-nice) | 4,678，GPL-3.0 | 公众号排版应用，无法找到可直接引入并允许再分发的 headless 内核 | 排除：完整应用，GPL-3.0 的整包复用有额外发行约束。 |
| [WeMD](https://github.com/tenngoxars/WeMD) / [raphael-publish](https://github.com/liuxiaopai-ai/raphael-publish) / [neurapress](https://github.com/tianyaxiang/neurapress) | 依次 1,047 / 1,025 / 1,838；MIT | 都是编辑/排版应用；本次未发现像 `@wenyan-md/core` 那样独立发布的完整内核。 | 主题和交互可参考，不整包嵌入。 |
| [md2wechat-skill](https://github.com/geekjourneyx/md2wechat-skill) / [wenyan-mcp](https://github.com/caol64/wenyan-mcp) | 3,866 / 1,380 | Agent CLI/MCP，不是渲染内核；md2wechat 还是 Source Available 且部分能力依赖付费服务 | 排除作为内核；只参考工具面。 |

### 7.3 Wenyan Core 的实际接口与限制

- 浏览器路径：`createWenyanCore({ isConvertMathJax: true, isWechat: true, mermaid: { enabled: true, renderer: ... } })` → `handleFrontMatter` → `renderMarkdown` → 传入带 `#wenyan` 根的 DOM 节点 → 解析主题 CSS 后调用 `applyStylesWithResolvedCss`。`isWechat: true` 会清洗部分微信不兼容结构，并把 CSS 规则应用到元素的 `style` 属性。
- Node 路径（仅作能力记录）：npm 的 `@wenyan-md/core/wrapper` 导出 `renderStyledContent` / `prepareRenderContext`，内部用 JSDOM 加未在主入口导出的 `createNodeMermaidRenderer`。**官方文档写的是 `@wenyan-md/core/node`，但 3.0.14 的 `exports` 没有 `./node`。** 2026-12-25 复核还发现 `./wrapper` 在模块加载时即实例化全局 `ConfigStore`、在用户主目录创建/读取 Wenyan 配置，并静态引入 `./publish` 等发布模块和发布专用 peer；因此本插件 Host 不采用 wrapper，改用主入口 + JSDOM 且关闭 Mermaid（见 7.5）。
- 发布包还包含 `./publish`、`./wechat`、`./http` 和 wrapper 里的发布函数；本期不直接导入或暴露这些入口，不调用发布函数，不读取 AppID/Secret，不安装 mcp 或 CLI，也不加载会连带导入它们并产生配置副作用的 wrapper。
- 它的 `renderMarkdown` 基于 `marked`，默认允许原始 HTML；库内没有找到 HTML sanitizer。来源不可信时，必须由本插件在进入主题应用/最终展示前以 `DOMPurify`（或等价严格 allowlist）消毒；不能把“上游支持 Markdown”当作安全边界。
- 代码里的 `isAddFootnote` 会为 DOM 中每个 `a[href]` 追加编号（不去重，也不区分内外链），与早先草拟的“只转外链、首次出现去重”不同。采用它时必须改规格，或者关闭它并保留本插件的链接策略；不能称两者天然一致。
- 内置主题的 CSS 中，`orangeheart` 等来自注明作者的 Typora 主题。已核对的主要上游主题（`evgo2017/typora-theme-orange-heart`、`YiNNx/typora-theme-lapis`、`sumruler/typora-theme-phycat`）均为 MIT；Wenyan Core 包为 Apache-2.0。采用主题时保留作者/许可证声明，只暴露已核对主题。
- 3.0.14 的实现里 `createCssApplier` 明确跳过 `:root` 选择器；`createCssModifier` 对“替换已有属性”的测试注释也承认当前实现只 prepend。使用 `lapis`/`phycat` 这类依赖 CSS 变量的主题，或做“主色/字号”参数时，需要本插件的 CSS 变量解析/参数覆盖适配并做回归；不能假定上游的变量与修改 API 已语义正确。
- MathJax 输出是内联 SVG（`isConvertMathJax`），Mermaid 渲染器输出的也是 SVG；是否能直接粘贴进公众号，仍是第 7.4 节的真实编辑器闸门，不把“能输出 SVG”写成“公众号一定接受”。

### 7.4 对方案的直接影响

1. Host/Client 的 Markdown、富文本主题、代码高亮和数学公式统一改用 `@wenyan-md/core` 主入口，删除自写 parser/theme/renderer 的默认路线。Host 和 Client 共用同一套主题、参数、脚注与扩展配置。保留自己的只有 DSH bundle/路由、路径权限、草稿/版本、HTML 消毒、图片嵌入与公众号粘贴降级策略、兼容检查和验收。
2. 以 npm 的真实入口锁定 `@wenyan-md/core@3.0.14`，Host 增加 `jsdom`，另加 `dompurify`、直接使用的 `css-tree` 与主入口浏览器 Mermaid 适配层；不导入 wrapper，也不引入发布/凭据路径。
3. 不再假定有可用的 Node Mermaid；图表由 Client 的浏览器渲染承担，Host 只返回待面板渲染的源码状态。主题调用使用展开后的 CSS 与 `applyStylesWithResolvedCss`，不直接调用已知有缺陷的 modifier。
4. 真实公众号阶段 0 仍然必须做：MD 文本、代码、表格、SVG 公式、SVG Mermaid、外链脚注、图片分别对比“粘贴后是否保留”，并记录哪些地方降级为逐张图片/手动上传。

### 7.5 发布包复核：wrapper 副作用与逐块 Mermaid 语义（2026-12-25）

以下结论来自 `@wenyan-md/core@3.0.14` 的 npm tarball（未安装到仓库或插件目录）：

1. `package.json` 的主入口是 `./dist/core.js`，可用导出为 `.`、`./publish`、`./wrapper`、`./wechat`、`./http`；主入口导出 `createWenyanCore`、`createBrowserMermaidRenderer`、`replaceMermaidCodeBlocks`、`getAllGzhThemes` 等，不导出 Node renderer。`peerDependencies` 为 `form-data-encoder`、`formdata-node`、`jsdom`。
2. `./wrapper` 顶层实例化 `new ConfigStore()`，其构造函数立即调用 `load()`，进而 `ensureDir(configDir)` 并在用户主目录读取/创建 Wenyan 配置；同一模块还顶层创建 JSDOM、`createWenyanCore` 实例并静态导入 `./publish`。因此“只导入 wrapper 但不调用发布”不是无副作用、无额外依赖的路径。
3. `createWenyanCore` 返回 Promise；其 Mermaid 选项是文档级 `MermaidRenderer.renderHtml(html)`。`replaceMermaidCodeBlocks` 遍历所有 `pre > code.language-mermaid`，每块调用 `mermaid.render`；任一异常在 `renderHtml` 中统一抛出，整篇 `renderMarkdown` 失败。要满足逐块失败，Client 适配器必须把每个块单独交给官方 renderer，不能把整篇直接交给它。
4. 主入口的 `applyStylesWithResolvedCss` 可接收解析后的 `themeCss`/`hlThemeCss`；`applyStylesWithTheme` 会先再运行 `createCssModifier(DEFAULT_CSS_UPDATES)`。本插件的主题变量展开和参数覆盖应走前者。
5. `css-tree` 已在 core 的运行时依赖中；插件直接 import 时仍需在自身直接依赖中声明并锁定，不能依赖传递依赖。

这些事实改变了 Host 的选型：Host 只使用主入口 + JSDOM 完成非 Mermaid 转换，不加载 wrapper，不承担 Node 图表渲染；文章面板是 Mermaid 与最终交互式导出的权威渲染位置。
