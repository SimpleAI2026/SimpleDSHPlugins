# 调研：类似 Obsidian 的知识库与笔记开源项目（GitHub Stars > 1000）

所属变更：`add-knowledge-base-notes-plugin`

## 1. 原始需求（用户原文）

> 增加其他几个事项：做一个类似 obsidian 的DeepSeek 插件，管理整体的知识库和笔记的能力，做一个类似写公众号文章，md 转换为公众号文章，mermaid 等都支持的能力，先调研开源市场 github，star 超过 1000 的类似的项目，写连个详细的 openspec + 调研的信息信息和原始需求也放到 openspec 中

说明：「写连个」按「写两个」理解。本调研对应其中第一个事项：做一个类似 Obsidian 的 DeepSeek Harness（DSH）插件，具备管理整体知识库和笔记的能力。第二个事项（Markdown 转换为公众号文章）见 `openspec/changes/add-wechat-article-markdown-plugin/research.md`。

## 2. 调研范围

- 目标：找出 GitHub 上 Stars **严格大于 1,000** 的、类似 Obsidian 的知识库、笔记、双链、本地 Markdown 知识管理开源项目，为 DSH 知识库笔记插件的方案提供参照。
- 纳入：笔记应用、个人知识管理（PKM）、双链/大纲笔记、本地 Markdown 知识库、个人 wiki、团队知识库/wiki，以及与 Obsidian 知识库直接相关的生态项目（如 Dataview、Agent Skills、数字花园发布）。
- 不纳入：课程/读书/面试「笔记」资料合集、awesome 列表、Obsidian 主题、RAG/企业知识问答平台、手写笔记应用、以文档生成为主的工具。排除清单见第 5 节。
- Obsidian 本身：Obsidian 应用源码未公开。`obsidianmd` 组织下公开的是发布与社区插件列表（`obsidianmd/obsidian-releases`）、Agent Skills、API 类型定义等，没有应用本体源码仓库，因此 Obsidian 本体不作为开源项目收录，只在排除说明中记录。

## 3. 调研方法

1. 在用户 Mac 上通过已登录的 GitHub CLI（`gh api -X GET search/repositories`）检索，按 Stars 降序，每个查询取前 100 条。
2. 检索词（均附加 `stars:>1000`）：
   - `obsidian`（171 条）、`topic:obsidian`（102）、`topic:obsidian-md`（70）
   - `topic:note-taking`（85）、`topic:notes`（93）、`topic:notes-app`（32）
   - `topic:knowledge-base`（93）、`topic:knowledge-management`（42）、`topic:personal-knowledge-management`（14）
   - `topic:zettelkasten`（19）、`topic:second-brain`（34）、`topic:outliner`（7）、`topic:wiki`（76）
   - `topic:markdown-editor`（58）、`topic:logseq`（4）、`anytype`（3）、`topic:knowledge-graph note`（8）
   - 中文词：`笔记`（158）、`知识库`（88）
   - 另查 `orgs/obsidianmd/repos` 确认 Obsidian 是否有公开源码。
3. 合并去重后共 623 个仓库；按名称与 Description 关键词（note、笔记、knowledge、知识、wiki、obsidian、markdown、second brain、zettel 等）粗筛，再逐个阅读候选仓库的 GitHub Description、Topics 和 README，判断是否属于知识库/笔记类。
4. 对入选仓库调用 `gh api repos/<owner>/<repo>` 重新读取 Stars、Description、Topics、归档状态和许可证。
5. **Stars 读取时间：2026-12-25 12:20:00 至 12:21:42（北京时间）**。表中 Stars、Description、Topics 均来自这次读取，未手工修改。
6. 「与本需求的关系」「可借鉴点」是根据 Description 与 README 归纳的判断，不是 GitHub 原始字段；README 未写明的功能不写入。

## 4. 调研结果

初次清单共收录 **62** 个仓库，Stars 范围 1,092 至 83,281，按 Stars 从高到低排列。Topics 为空的仓库在表中记为「（无）」。许可证为 GitHub API 返回的 SPDX 标识；`NOASSERTION` 表示 GitHub 无法识别为标准许可证，需查看仓库 LICENSE 原文（例如 Outline 为 Business Source License 1.1，Joplin 为 AGPL-3.0-or-later，Anytype 为 Any Source Available License 1.0，AFFiNE 为分区授权）。


| # | 仓库 | Stars | Description | Topics | 与本需求的关系 | 可借鉴点 | 状态 / 许可证 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | [toeverything/AFFiNE](https://github.com/toeverything/AFFiNE) | 83,281 | There can be more than Notion and Miro. AFFiNE(pronounced [ə‘fain]) is a next-gen knowledge base that brings planning, sorting and creating all together. Privacy first, open-source, customizable and ready to use. | app, crdt, editor, electron, knowledge-base, markdown, miro, notes, notion, notion-alternative, rust, rust-lang, rust-language, table, tableview, whiteboard, wiki, workspace | 同类：本地优先的知识库与工作区，融合文档、白板和表格，定位为 Notion 与 Miro 的替代 | 块编辑器、文档与白板双模式、本地优先数据所有权；许可证为分区授权，复用前需逐目录核对 | 未归档 / NOASSERTION |
| 2 | [AppFlowy-IO/AppFlowy](https://github.com/AppFlowy-IO/AppFlowy) | 80,878 | Bring projects, wikis, and teams together with AI. AppFlowy is the AI collaborative workspace where you achieve more without losing control of your data. The leading open source Notion alternative. | blog, confluence-alternative, content-management, content-services, documentation, flutter, note-taking, notion-alternative, project-management, task-management, team-collaboration, wiki | 同类：带 AI 的协作工作区，覆盖项目、wiki 与团队文档，Notion 替代 | 文档/数据库/看板多种视图、跨平台原生体验；AGPL-3.0，Flutter/Rust 技术栈不适合直接嵌入 DSH | 未归档 / AGPL-3.0 |
| 3 | [usememos/memos](https://github.com/usememos/memos) | 65,289 | Memos is an open-source, self-hosted note-taking app that brings your everyday thoughts together in a personal timeline. Your data stays yours, and you choose what to keep private or share. | docker, foss, go, markdown, memo, microblog, note-taking, notes, open-source, own-your-data, react, self-hosted, sqlite, timeline | 部分同类：自托管的轻量 Markdown 笔记，按时间线记录日常想法 | 轻量快速记录、标签串联、自带 API 与 MCP server 的思路 | 未归档 / MIT |
| 4 | [laurent22/joplin](https://github.com/laurent22/joplin) | 57,806 | Joplin - the privacy-focused note taking app with sync capabilities for Windows, macOS, Linux, Android and iOS. | android, dropbox, electron, enex-files, evernote, javascript, joplin, nextcloud, nodejs, note-taking, notesnook, obsidian, onedrive, react-native, standardnotes, synchronisation, web-clipper, webdav | 同类：注重隐私的笔记应用，笔记本层级组织，多端同步 | 笔记本/标签组织、全文搜索、Evernote 导入、插件与主题扩展；端到端加密同步可作后续参考 | 未归档 / NOASSERTION |
| 5 | [siyuan-note/siyuan](https://github.com/siyuan-note/siyuan) | 47,828 | An open-source, privacy-first, self-hosted knowledge workspace where humans and AI agents work together 开源、隐私优先、自托管的知识工作空间，让人与智能体在此协作 | ai-agent, knowledge-base, local-first, markdown, mcp, mindmap, note-taking, self-hosted, siyuan, workspace | 高度同类：隐私优先、可自托管的知识工作空间，面向人与 AI 智能体协作 | 内容块、块级引用与双向链接、Markdown 所见即所得、SQL 查询嵌入、闪卡；README 写明支持复制到微信公众号，可作为两个插件之间的衔接点 | 未归档 / AGPL-3.0 |
| 6 | [logseq/logseq](https://github.com/logseq/logseq) | 46,056 | A privacy-first, open-source platform for knowledge management and collaboration. Download link:  http://github.com/logseq/logseq/releases. roadmap: https://logseq.io/p/NX4mc_ggEV | clojure, git, graph, knowledge-base, knowledge-graph, local-first, markdown, note-taking, ocaml, org-mode, pkm | 高度同类：隐私优先的知识管理与协作平台，大纲式双链笔记 | 大纲/块、双向链接、本地文件优先；README 提到数据库版本处于 beta，文件版思路更适合本地 Markdown 库 | 未归档 / AGPL-3.0 |
| 7 | [outline/outline](https://github.com/outline/outline) | 41,678 | The fastest knowledge base for growing teams. Beautiful, realtime collaborative, feature packed, and markdown compatible. | docker, javascript, mobx, nodejs, react, slack, wiki | 同类：面向团队的知识库，实时协作、Markdown | 文档树、集合、全文搜索、协作编辑；许可证为 Business Source License 1.1，不宜复制代码 | 未归档 / NOASSERTION |
| 8 | [TriliumNext/Trilium](https://github.com/TriliumNext/Trilium) | 39,657 | Build your personal knowledge base with Trilium Notes | electron, electron-app, knowledge-base, knowledge-graph, knowledge-management, knowledge-management-graph, local-first, note-managment, note-taker, note-taking, notebook, notes, notes-app, personal-knowledge-base, personal-wiki, scriptable, self-hosted, self-hosting, wiki | 高度同类：构建个人知识库的笔记应用 | 任意深度笔记树与克隆、笔记属性与查询、版本历史、可选 AI 助手与 MCP server | 未归档 / AGPL-3.0 |
| 9 | [requarks/wiki](https://github.com/requarks/wiki) | 29,536 | Wiki.js \| Next Generation Open Source Wiki | cross-platform, documentation, git, markdown, nodejs, open-source, wiki | 部分同类：开源 wiki 引擎，用于团队文档与知识库 | 页面树、权限与多存储后端；偏服务端部署，DSH 插件不宜内嵌 | 未归档 / AGPL-3.0 |
| 10 | [notable/notable](https://github.com/notable/notable) | 23,474 | The Markdown-based note-taking app that doesn't suck. | cross-platform, electron, linux, mac, markdown, note, react, windows | 同类：基于 Markdown 的笔记应用 | 笔记即 Markdown 文件、标签组织、跨笔记搜索替换 | 未归档 / 未声明 |
| 11 | [docmost/docmost](https://github.com/docmost/docmost) | 22,738 | Docmost is an open-source collaborative wiki and documentation software. It is an open-source alternative to Confluence and Notion. | ai, ai-agents, collaborative, confluence, document, documentation, documents, dot, dots, drawio, knowledge-base, mediawiki, miro, notion, notion-alternative, open-source, opensource, quip, realtime-collaboration, wiki | 部分同类：开源协作 wiki 与文档软件 | 空间/页面层级、实时协作；偏团队服务端 | 未归档 / AGPL-3.0 |
| 12 | [BookStackApp/BookStack](https://github.com/BookStackApp/BookStack) | 19,186 | NOW MANAGED ON CODEBERG | bookstack, documentation, laravel, php, selfhosted, wiki | 部分同类：以书架/书/章节/页面组织的文档与知识平台 | 层级化知识组织方式；README 标注现由 Codeberg 管理 | 未归档 / MIT |
| 13 | [foambubble/foam](https://github.com/foambubble/foam) | 17,553 | A personal knowledge management and sharing system for VSCode | graph-visualisation, markdown, markdown-editor, note-taking, notes-app, personal-knowledge-base, pkm, vscode, zettelkasten | 高度同类：VSCode 中的个人知识管理与分享系统 | [[wikilink]]、反向链接、图谱视图、每日笔记、模板 | 未归档 / NOASSERTION |
| 14 | [streetwriters/notesnook](https://github.com/streetwriters/notesnook) | 15,115 | A fully open source & end-to-end encrypted note taking alternative to Evernote. | asp-net-core, dotnet-core, electron, foss, hacktoberfest, note-managment, note-taking, note-taking-app, notebook, notes, notes-app, open-source, opensource, privacy, productivity, react, react-native, reactjs, self-hosted | 同类：端到端加密的笔记应用，Evernote 替代 | 笔记本组织与加密；加密不是首期目标，仅作隐私设计参考 | 未归档 / GPL-3.0 |
| 15 | [Zettlr/Zettlr](https://github.com/Zettlr/Zettlr) | 14,062 | Your One-Stop Publication Workbench | desktop, docx, electron, html, languages, libreoffice, linux, macos, markdown, nodejs, office, offline, pandoc, pdf, productivity, windows, zettlr | 部分同类：面向写作与发表的 Markdown 工作台 | 文件树、Markdown 写作、导出；偏学术写作 | 未归档 / GPL-3.0 |
| 16 | [jackyzha0/quartz](https://github.com/jackyzha0/quartz) | 13,777 | 🌱 a fast, batteries-included static-site generator that transforms Markdown content into fully functional websites | digital-garden, networked-thought, obsidian, obsidian-md, quartz-ssg, static-site-generator | 相关：把 Markdown 笔记与数字花园发布为网站的静态站点生成器 | wikilink、反向链接、图谱的发布侧实现；可作为知识库导出/分享的参考 | 未归档 / MIT |
| 17 | [codexu/note-gen](https://github.com/codexu/note-gen) | 13,165 | Capture first. Organize later. A local-first Markdown app that turns scattered records into clear notes with AI. | agent, ai-notes, knowledge-base, knowledge-management, llm, local-first, markdown, markdown-editor, mcp, nextjs, note-taking, open-source, personal-knowledge-management, rag, tauri, webdav | 同类：本地优先的 Markdown 应用，先收集再整理，用 AI 把零散记录整理成笔记 | 收集箱 + AI 整理流程，契合 DSH 会话中由智能体整理笔记的场景 | 未归档 / GPL-3.0 |
| 18 | [vnotex/vnote](https://github.com/vnotex/vnote) | 13,124 | A pleasant note-taking platform with native speed, majoring in Markdown, MindMap, AsciiDoc, Typst, rich text, and plain text. | asciidoc, editor, markdown, mathjax, mindmap, note-taking, rich-text-editor, todo-app, typora-alternative, typst, vim | 同类：以 Markdown 为主的笔记平台，兼具思维导图等格式 | 笔记本目录管理与编辑体验结合 | 未归档 / LGPL-3.0 |
| 19 | [blinkospace/blinko](https://github.com/blinkospace/blinko) | 11,322 | An open-source, self-hosted personal AI note tool prioritizing privacy, built using TypeScript . | markdown, memos, nextjs, notebook, openai, postgres, react, self-hosted | 部分同类：自托管的个人 AI 笔记工具 | 快速记录与 AI 辅助检索 | 未归档 / GPL-3.0 |
| 20 | [chaitin/PandaWiki](https://github.com/chaitin/PandaWiki) | 10,706 | PandaWiki 是一款 AI 大模型驱动的开源知识库搭建系统，帮助你快速构建智能化的 产品文档、技术文档、FAQ、博客系统，借助大模型的力量为你提供 AI 创作、AI 问答、AI 搜索等能力。 | ai, docs, document, documentation, kb, knownledge, llm, self-hosted, wiki | 部分同类：AI 大模型驱动的知识库搭建系统，用于产品文档、FAQ、博客 | 知识库目录与 AI 问答；偏对外发布的文档站 | 未归档 / AGPL-3.0 |
| 21 | [vimwiki/vimwiki](https://github.com/vimwiki/vimwiki) | 9,525 | Personal Wiki for Vim | hacktoberfest, personal-organizer, vim, vim-plugin, vimwiki, wiki | 同类：Vim 的个人 wiki，由相互链接的文本文件组成 | 纯文本链接 wiki 的最小模型 | 未归档 / NOASSERTION |
| 22 | [anyproto/anytype-ts](https://github.com/anyproto/anytype-ts) | 9,241 | Official Anytype client for MacOS, Linux, and Windows | anytype, e2ee, local-first, offline-first, p2p, privacy | 同类：本地优先、点对点、端到端加密的个人知识库 | 对象与关系模型、自定义数据类型；许可证为 Any Source Available License 1.0 | 未归档 / NOASSERTION |
| 23 | [Laverna/laverna](https://github.com/Laverna/laverna) | 9,154 | Laverna is a JavaScript note taking application with Markdown editor and encryption support. Consider it like open source alternative to Evernote. | laverna, note-taking, peer-to-peer, socket-io, webrtc, websocket | 同类：带 Markdown 编辑器和加密的 JavaScript 笔记应用 | 浏览器内存储笔记；参考价值有限 | 未归档 / MPL-2.0 |
| 24 | [tw93/MiaoYan](https://github.com/tw93/MiaoYan) | 8,918 | ⛷ A light, native Markdown notebook for Mac, iPhone and iPad. | editor, ios, ipad, latex, local-first, macos, markdown, markdown-editor, mermaid, notes-app, obsidian-alternative, swift, typora-alternative | 高度同类：Mac 原生的本地 Markdown 笔记应用 | 文件夹/笔记/编辑器三栏、wikilink、Mermaid、版本历史；README 明确支持 Mermaid | 未归档 / MIT |
| 25 | [TiddlyWiki/TiddlyWiki5](https://github.com/TiddlyWiki/TiddlyWiki5) | 8,722 | A self-contained JavaScript wiki for the browser, Node.js, AWS Lambda etc. | hacktoberfest, html, javascript, linux, notepad, notes, tiddlywiki, wiki, windows | 同类：非线性个人网络笔记本，单文件 wiki | 非线性链接与标签组织 | 未归档 / NOASSERTION |
| 26 | [windingwind/zotero-better-notes](https://github.com/windingwind/zotero-better-notes) | 8,557 | Everything about note management. All in Zotero. | addon, knowledge, markdown, mindmap, note, notes, obsidian, obsidian-md, plugin, zotero, zotero-addon, zotero-plugin | 部分同类：Zotero 内的笔记管理插件 | 文献笔记与双链；依赖 Zotero，不作为主体参考 | 未归档 / AGPL-3.0 |
| 27 | [reorproject/reor](https://github.com/reorproject/reor) | 8,522 | Private & local AI personal knowledge management app for high entropy people. | ai, lancedb, llama, llamacpp, local-first, markdown, note-taking, ollama, pkm, rag, second-brain, vector-database | 同类：私有、本地的 AI 个人知识管理应用（仓库已归档） | 本地向量检索关联笔记的思路；已归档，仅作思路参考 | 已归档 / AGPL-3.0 |
| 28 | [xwmx/nb](https://github.com/xwmx/nb) | 8,512 | CLI and local web plain text note‑taking, bookmarking, and archiving with linking, tagging, filtering, search, Git versioning & syncing, Pandoc conversion, + more, in a single portable script. | archiving, bash, bookmark-manager, bookmarks, cli, command-line, git, knowledge-base, markdown, note-taking, notebook, notes, notes-app, pandoc, productivity, shell, sync, vim, vscode, zettelkasten | 同类：命令行与本地 Web 的纯文本笔记、书签与归档工具，支持链接与标签 | 命令行操作笔记库，可参考智能体工具面的命令设计 | 未归档 / AGPL-3.0 |
| 29 | [glushchenko/fsnotes](https://github.com/glushchenko/fsnotes) | 7,652 | Fast Markdown note-taking app for Mac and iPhone | ios, macos, markdown, note-taking, notebook, notes-app, swift | 同类：macOS/iOS 原生笔记应用，笔记保存为可移植的 Markdown 或纯文本文件 | 文件即笔记、快速搜索 | 未归档 / MIT |
| 30 | [dendronhq/dendron](https://github.com/dendronhq/dendron) | 7,470 | The personal knowledge management (PKM) tool that grows as you do! | dendron, markdown, markdown-editor, pkm, vscode, zettelkasten | 高度同类：随使用成长的个人知识管理工具，基于 VSCode | 层级命名、渐进结构化、重构笔记时保持引用一致 | 未归档 / Apache-2.0 |
| 31 | [massCodeIO/massCode](https://github.com/massCodeIO/massCode) | 7,139 | Local-first Markdown developer workspace: code snippets, linked notes, HTTP/GraphQL/WS client, Excalidraw drawings, math notebook, dev tools, BYOK/local AI, and a local MCP server for Claude Code & Cursor. | ai-assistant, api-client, bruno-alternative, claude-code, code-snippets, cursor, developer-tools, developer-workspace, excalidraw, graphql, http-client, knowledge-base, local-first, markdown, math-notebook, mcp, mcp-server, notes, open-source, postman-alternative | 部分同类：本地优先的开发者工作区，包含代码片段与关联笔记，内置本地 MCP server | 纯 .md 文件存储、关联笔记、面向智能体的 MCP 接口 | 未归档 / AGPL-3.0 |
| 32 | [taniarascia/takenote](https://github.com/taniarascia/takenote) | 7,118 | 📝  ‎ A web-based notes app for developers. | github-sync, hacktoberfest, markdown-editor, note-taking, notes, notes-app, typescript | 同类：面向开发者的 Web 笔记应用 | 纯文本笔记与 Markdown 预览 | 未归档 / MIT |
| 33 | [silverbulletmd/silverbullet](https://github.com/silverbulletmd/silverbullet) | 6,890 | The malleable knowledge base for you and your team. Powered by Markdown and Lua. | end-user-programming, knowledge-management, lua, markdown, note-taking, personal-knowledge-management | 高度同类：可编程的 Markdown 知识库 | 页面链接、查询与脚本扩展 | 未归档 / MIT |
| 34 | [standardnotes/app](https://github.com/standardnotes/app) | 6,779 | Think fearlessly with end-to-end encrypted notes and files. For issues, visit https://standardnotes.com/forum or https://standardnotes.com/help. | encrypted, evernote, markdown, note-taking, notes, privacy, secure, snippets | 同类：端到端加密的笔记应用 | 加密同步；非首期目标 | 未归档 / AGPL-3.0 |
| 35 | [athensresearch/athens](https://github.com/athensresearch/athens) | 6,297 | Athens is no longer maintainted. Athens was an open-source, collaborative knowledge graph, backed by YC W21 | hacktoberfest, knowledge-base, knowledge-graph, knowledge-management, memex, notetaking, tools-for-thought | 同类：开源协作知识图谱（README 注明已不再维护） | 大纲与双向链接；已停止维护 | 未归档 / NOASSERTION |
| 36 | [org-roam/org-roam](https://github.com/org-roam/org-roam) | 6,065 | Rudimentary Roam replica with Org-mode | hacktoberfest, memex, org-mode, pkm, roam, zettelkasten | 同类：Org-mode 生态中的纯文本知识管理系统，借鉴 Roam 与卡片盒笔记法 | 非层级笔记、反向链接 | 未归档 / GPL-3.0 |
| 37 | [pbek/QOwnNotes](https://github.com/pbek/QOwnNotes) | 6,016 | QOwnNotes is a plain-text file notepad and todo-list manager with Markdown support and Nextcloud / ownCloud integration. | bookmark, c-plus-plus, caldav, chrome-extension, dropbox, firefox-extension, llm, local-first, markdown, nextcloud, nextcloud-notes, note-taking, notebook, notes, owncloud, pim, pkm, qownnotes, qt, second-brain | 同类：支持 Markdown 的纯文本记事本与待办管理 | 本地文件、与 Nextcloud 同步 | 未归档 / GPL-2.0 |
| 38 | [tagspaces/tagspaces](https://github.com/tagspaces/tagspaces) | 5,440 | TagSpaces is an offline, open source, document manager with tagging support | electron, javascript, note-taking, offline-first, open-source, self-hosting, tagspaces | 部分同类：离线的本地文件管理与标签工具 | 基于文件标签的组织方式 | 未归档 / AGPL-3.0 |
| 39 | [basicmachines-co/basic-memory](https://github.com/basicmachines-co/basic-memory) | 5,083 | AI conversations that actually remember. Never re-explain your project to your AI again. Join our Discord: https://discord.gg/tyvKNccgqN | ai, claude, knowledge-management, knowlege-graph, llm, local-first, markdown, mcp, obsidian, obsidian-md, open-source, privacy-first, privacy-first-ai, productivity, python | 相关：以纯 Markdown 保存的 AI 持久记忆与知识管理 | Markdown 知识图谱、MCP 接入，适合智能体读写知识库的设计参考 | 未归档 / AGPL-3.0 |
| 40 | [inkeep/openknowledge](https://github.com/inkeep/openknowledge) | 5,056 | Beautiful, AI-native markdown IDE and LLM wiki | 2nd-brain, agent-skills, claude, codex, company-brain, docs, knowledge-, knowledge-base, knowledge-management, llm, llm-wiki, llm-wiki-karpathy, markdown, markdown-editor, md, mdx, notes, pkm, second-brain, skills | 同类：面向知识库、wiki 与笔记的 AI 原生 Markdown 编辑器 / LLM wiki | 本地知识库与 Markdown IDE 形态 | 未归档 / GPL-3.0 |
| 41 | [tianma-if/edgeever](https://github.com/tianma-if/edgeever) | 4,643 | AI-native note-taking app & Notion/Obsidian/Evernote alternative. Instant all-platform sync, rich notes (tables, whiteboards, mind maps, diagrams, posters), web clipper & MCP. 100% free on Cloudflare or Docker. | ai-agent, cloudflare, cloudflare-workers, diagrams, docker, evernote, evernote-alternative, knowledge-base, markdown, mcp, mindmap, note-taking, notion-alternative, obsidian, obsidian-alternative, offline-first, pkm, second-brain, self-hosted, web-clipper | 同类：AI 原生笔记应用，Notion/Obsidian/Evernote 替代 | 多端同步、网页剪藏、MCP | 未归档 / AGPL-3.0 |
| 42 | [mrnote-ai/MRNote](https://github.com/mrnote-ai/MRNote) | 4,300 | There can be more than Notion, Miro and Microsoft Office. MRNote is a next-gen AI workspace that brings writing, drawing, planning and real Word, Excel, PowerPoint and PDF editing all together. Built on open-source editors, collaborative and ready to use. MRNote grew out of MR Office (5k+ stars on GitHub). | ai, app, crdt, docx, editor, electron, knowledge-base, markdown, mcp, miro, notes, notion, notion-alternative, office-suite, pptx, table, whiteboard, wiki, workspace, xlsx | 部分同类：写作、绘图与计划一体的 AI 工作区 | 块编辑与白板；参考价值一般 | 未归档 / AGPL-3.0 |
| 43 | [nuttyartist/notes](https://github.com/nuttyartist/notes) | 4,274 | Fast and beautiful note-taking app written in C++. Write down your thoughts. | c-plus-plus, cross-platform, gui, local-first, markdown, note-managment, note-taker, note-taking, note-taking-app, notes, personal-knowledge-base, productivity, qt, qt5, qt6 | 同类：跨平台笔记应用 | 笔记本与标签的基础笔记管理 | 未归档 / MPL-2.0 |
| 44 | [GitJournal/GitJournal](https://github.com/GitJournal/GitJournal) | 4,261 | Mobile first Note Taking integrated with Git | git, google-keep, journal, knowledge-graph, knowledge-management, markdown, memex, note-taking, notes, notes-app | 同类：移动优先、与 Git 集成的 Markdown 笔记 | Markdown + YAML 头、Git 存储 | 未归档 / AGPL-3.0 |
| 45 | [Smaug6739/Alexandrie](https://github.com/Smaug6739/Alexandrie) | 4,038 | 📚 The open-source, offline-first Notion, Obsidian & Confluence alternative. Advanced Markdown, multi-tenant teams, OIDC/SSO, and local S3 backups. Deploy in one command. | docker, golang, kanban, knowledge-base, knowledge-management, markdown, note-taking, notes, notes-app, notion, nuxt, nuxtjs, offline-first, oidc, pwa, selfhosted, sso, vue, vuejs, wiki | 同类：自托管开源知识库，带扩展 Markdown 编辑器，离线可用 | 分类组织、搜索、导出 | 未归档 / MIT |
| 46 | [dullage/flatnotes](https://github.com/dullage/flatnotes) | 3,309 | A self-hosted, database-less note taking web app that utilises a flat folder of markdown files for storage. | markdown, note, note-taking, notes, notes-app, wiki | 同类：自托管、无数据库、以 Markdown 文件夹存储的笔记 Web 应用 | 平铺 Markdown 文件夹作为存储 | 未归档 / MIT |
| 47 | [archivy/archivy](https://github.com/archivy/archivy) | 3,286 | Archivy is a self-hostable knowledge repository that allows you to learn and retain information in your own personal and extensible wiki. | cli, digital-brain, elasticsearch, hacktoberfest, knowledge, knowledge-base, note-taking, productivity, python | 部分同类：可自托管的知识库，用于学习与保存信息 | 收藏与笔记结合 | 未归档 / MIT |
| 48 | [zmister2016/MrDoc](https://github.com/zmister2016/MrDoc) | 3,252 | mrdoc,online document system developed based on python. It is suitable for individuals and small teams to manage documents, wiki, knowledge and notes. 觅思文档，适合于个人和中小型团队的在线文档、知识库系统，支持知识库管理、文档发布和AI问答。 | ai-knowledge-base, document-management, knowledge-management, markdown, wiki | 部分同类：面向个人与中小团队的自托管文档与知识库 | 文集/文档层级 | 未归档 / GPL-3.0 |
| 49 | [dnote/dnote](https://github.com/dnote/dnote) | 3,111 | A shared memory for you and your agents | agentic-coding, claude, cli, command-line-tool, developer-tools, dnote, note-taking, notebook, personal-knowledge-base | 部分同类：面向用户与智能体的共享记忆/笔记 | 命令行笔记与智能体共享 | 未归档 / Apache-2.0 |
| 50 | [zk-org/zk](https://github.com/zk-org/zk) | 2,953 | A plain text note-taking assistant | cli, documentation-tool, note-taking, notes-app, second-brain, wiki, zettelkasten | 同类：维护纯文本卡片盒或个人 wiki 的命令行助手 | 链接、标签、全文搜索的命令行模型 | 未归档 / GPL-3.0 |
| 51 | [gamosoft/NoteDiscovery](https://github.com/gamosoft/NoteDiscovery) | 2,917 | Your Self-Hosted Knowledge Base | alternative, docker, evernote, fastapi, free, hosted, knowledge-base, markdown, note, note-taking, notion, obsidian, onenote, open-source, privacy, python, second-brain, self-hosted, zettelkasten | 同类：自托管知识库/笔记应用 | 自托管 Markdown 知识库 | 未归档 / MIT |
| 52 | [dvorka/mindforger](https://github.com/dvorka/mindforger) | 2,738 | Thinking notebook and Markdown editor. | debian, ide, knowledge, knowledge-management, linux, macos, markdown, markdown-editor, markdown-ide, notebook, openai, outliner, qt, research, study, tarball, ubuntu, windows | 同类：思维笔记本与 Markdown 编辑器 | 笔记库、大纲与 Markdown 编辑 | 未归档 / GPL-2.0 |
| 53 | [revezone/revezone](https://github.com/revezone/revezone) | 2,664 | A lightweight local-first graphic-centric  productivity tool to build your second brain. Supporting Excalidraw/Tldraw whiteboard and notion-like note. 一款以图形为中心、轻量级、本地优先的用于构建第二大脑的效率工具。支持 Excalidraw、Tldraw 白板和类 Notion 笔记。 | brain-storms, canvas, capture-organize-distill-express, excalidraw, knowledge-management, lightweight, local-first, mind-management, note, note-taking, notion, pkm, second-brain, tldraw, whiteboard | 部分同类：本地优先、以图形为中心的第二大脑工具 | 白板与笔记结合 | 未归档 / AGPL-3.0 |
| 54 | [ZenNotes/zennotes](https://github.com/ZenNotes/zennotes) | 2,657 | Keyboard-first local Markdown notes with Vim motions, diagrams, and MCP integration. | electron, local-first, markdown, mcp, notes, vim | 同类：键盘优先的本地 Markdown 笔记，支持 Vim 操作、图表与 MCP 集成 | 本地 Markdown、图表、MCP | 未归档 / MIT |
| 55 | [WizTeam/WizQTClient](https://github.com/WizTeam/WizQTClient) | 2,651 | 为知笔记跨平台客户端 | （无） | 同类：为知笔记跨平台客户端 | 传统笔记客户端；参考价值有限 | 未归档 / NOASSERTION |
| 56 | [batnoter/batnoter](https://github.com/batnoter/batnoter) | 2,417 | An open source, markdown-based, self-hosted note taking webapp. | container-ready, contributions-welcome, git, github, markdown, mui, note, note-app, note-taking, notes, productivity, react, reactjs, typescript, webapp | 同类：基于 Markdown、自托管的笔记 Web 应用 | Markdown 笔记与 Git 存储 | 未归档 / MIT |
| 57 | [Feel-ix-343/markdown-oxide](https://github.com/Feel-ix-343/markdown-oxide) | 2,369 | PKM Markdown Language Server | language-server-protocol, lsp, lsp-server, markdown, obsidian, obsidian-md, rust, rust-lang, rust-language-server, vscode-language-support, vscode-languageserver | 相关：面向 PKM 的 Markdown 语言服务器 | wikilink 补全、反向链接等编辑辅助 | 未归档 / Apache-2.0 |
| 58 | [Zleap-AI/SAG-Wiki](https://github.com/Zleap-AI/SAG-Wiki) | 2,256 | A free, open-source platform for managing knowledge locally | knowledge-base, knowledge-graph, rag, rust, sag, sag-wiki, wiki | 部分同类：本地管理知识的开源平台 | 本地知识管理 | 未归档 / MIT |
| 59 | [fantasticit/think](https://github.com/fantasticit/think) | 2,139 | 云策文档是一款开源知识管理工具。通过独立的知识库空间，结构化地组织在线协作文档，实现知识的积累与沉淀，促进知识的复用与流通。 | collaborative-editing, nestjs, nextjs | 部分同类：开源知识管理工具，以独立知识库空间组织协作文档 | 知识库空间与文档树 | 未归档 / MIT |
| 60 | [fccview/jotty](https://github.com/fccview/jotty) | 2,073 | Lightweight but powerful alternative for managing your personal, file based, notes and checklists. | checklists, homelab, notes, opensource, selfhosted, task-manager | 部分同类：基于文件的个人笔记与清单管理 | 文件式笔记 | 未归档 / AGPL-3.0 |
| 61 | [suziwen/markdownxiaoshujiang](https://github.com/suziwen/markdownxiaoshujiang) | 1,745 | 小书匠是一款本地优先，去中心化，分布式，支持选择性同步的全平台覆盖知识管理笔记软件。 | drawio, dropbox, editor, evernote, knowledge-management, markdown, mindmap, notes, notes-app, notes-taking-app, pkms, wiz | 同类：本地优先、支持选择性同步的全平台笔记软件 | 本地优先笔记 | 未归档 / 未声明 |
| 62 | [0xGG/crossnote-app](https://github.com/0xGG/crossnote-app) | 1,092 | 📝 Local-first markdown notebook - notes live in your browser or local folders as plain markdown files, synced with in-browser git. No server, no account, works offline. | file-system-access-api, git, indexeddb, isomorphic-git, local-first, markdown, markdown-editor, note-taking, notebook, notes-app, offline-first, privacy, react, self-hosted, typescript, vite | 同类：本地优先的 Markdown 笔记本（README 说明原后端已关闭、正在重建） | 本地文件夹 Markdown 笔记 | 未归档 / AGPL-3.0 |

## 5. 排除的项目与理由

| 仓库 | Stars（检索时） | 排除理由 |
| --- | --- | --- |
| obsidianmd/obsidian-releases | 24,320 | Obsidian 社区插件列表、主题列表与发布页，不是知识库应用源码；Obsidian 本体未开源 |
| khoj-ai/khoj | 38,538 | 个人 AI 助理 / RAG 问答，重点是从网页和文档中回答问题，不是笔记与知识库管理 |
| lfnovo/open-notebook | 43,219 | NotebookLM 式的资料问答与学习工具，不是笔记/双链知识库 |
| halo-dev/halo | 40,850 | 建站与博客工具，知识库只是其用途之一 |
| hcengineering/platform（Huly） | 28,386 | 项目管理平台，README 注明仓库已冻结、不再积极维护 |
| TriliumNext/Notes | 2,922 | Trilium 的旧仓库，已归档，由 TriliumNext/Trilium 取代 |
| notea-org/notea | 2,133 | 自托管笔记应用，已归档 |
| logseq/og | 383 | Logseq 文件版仓库，Stars 不超过 1,000 |
| xournalpp/xournalpp、flxzt/rnote、saber-notes/saber、LinwoodDev/Butterfly | 15,865 / 12,019 / 5,215 / 2,166 | 手写/绘图笔记，和本地 Markdown 知识管理差异较大 |
| MarkEdit-app/MarkEdit | 6,148 | 纯 Markdown 文本编辑器，没有知识库组织能力 |
| 课程、读书、面试笔记类仓库（如 fengdu78/Coursera-ML-AndrewNg-Notes、huihut/interview） | 不等 | 是具体学科的笔记资料，不是笔记软件 |
| kmaasrud/awesome-obsidian、tehtbl/awesome-note-taking | 9,612 / 1,052 | 资源列表，不是项目本体 |
| kepano/obsidian-minimal、AnuPpuccin/AnuPpuccin 等 | 不等 | Obsidian 主题 |
| Tencent/WeKnora、chatchat-space/Langchain-Chatchat 等 | 不等 | RAG / 知识问答平台，不是笔记管理 |
| Obsidian 同步、剪藏、看板、日历等单点插件（如 vrtmrz/obsidian-livesync、obsidianmd/obsidian-clipper） | 不等 | 只覆盖 Obsidian 的单项扩展能力，不作为同类项目收录 |

说明：排除表中的 Stars 来自检索阶段（2026-12-25 12:10 前后，北京时间），只用于说明排除对象，不作为收录依据。

## 6. DSH 生态中的相关插件（均未超过 1,000 Stars，不计入上表）

检索 `dsh plugin note`、`deepseek harness obsidian` 等关键词时，发现若干已有的 DSH 笔记/Obsidian 相关插件，Stars 均低于 1,000，因此不满足本次收录条件，但可作为同类 DSH 插件的现状参考：

| 仓库 | Stars（检索时） | Description |
| --- | --- | --- |
| mingzeng21/dsh-obsidian | 67 | Connect DeepSeek Harness (dsh) to a local Obsidian vault: search, read, write, move, and trash notes |
| spark-ai-boy/dsh-obsidian-bridge | 31 | 一个把本地 Obsidian 知识库接入 DeepSeek Harness 的插件：数据大盘、按标题切片的混合检索、带引用的 Agent 工具，以及「先提案、后写入」的安全笔记操作。 |
| XieZongChen/dsh-md-notes | 16 | A note-taking plugin for DeepSeek Harness (DSH). It provides a full MD notes manager and MD notes ed… |
| Bob-Bo1/obsidian-workbench | 3 | Obsidian-style workbench plugin for DeepSeek Harness |

这些插件说明「DSH 连接本地 Markdown / Obsidian 库」已有先例，但规模较小。首期只处理用户指定的普通 Markdown 文件，不兼容或导入这些插件自己的数据库；是否联动属于后续需求。

## 7. 调研结论

1. 类似 Obsidian 的开源项目数量多、成熟度高。Stars 最高的是 AFFiNE（83,281）、AppFlowy（80,878）、Memos（65,289）、Joplin（57,806）、思源笔记 siyuan（47,828）、Logseq（46,056）、Outline（41,678）、Trilium（39,657）。
2. 与「本地 Markdown 知识库」最接近的共同特征：
   - **文件即笔记**：MiaoYan、FSNotes、flatnotes、GitJournal、massCode 等把笔记保存为普通 Markdown 文件或文件夹，便于用户用其他工具打开，也便于智能体读写。
   - **双链与反向链接**：思源（块级引用与双向链接）、Foam（wikilink、反向链接、图谱）、Dendron、Org-roam、markdown-oxide。
   - **层级组织**：Trilium 的任意深度笔记树与克隆、Joplin 的笔记本、BookStack 的书架/书/章节/页面。
   - **检索与查询**：全文搜索普遍存在；Dataview、思源 SQL 嵌入、Trilium 属性查询提供结构化查询。
   - **面向智能体**：思源、Trilium、Memos、massCode、EdgeEver 的 README 提到 MCP 或 AI 智能体协作；obsidian-skills、basic-memory 面向智能体读写 Markdown 知识库。
3. 许可证方面，多数项目为 AGPL-3.0 / GPL-3.0；Outline（BSL 1.1）、Anytype（ASAL 1.0）属于 source-available。DSH 插件应**借鉴交互与数据模型，不复制这些项目的源码**，避免许可证传染与署名问题。
4. 思源笔记 README 写明支持「Copy to WeChat MP」，mdx-notes 同时是笔记软件和公众号排版编辑器，说明知识库笔记与公众号文章之间存在自然衔接：从笔记导出为公众号文章。这一点与第二个变更相关，作为可选后续能力记录。
5. 对本插件的启示：以**用户指定的本地 Markdown 文件夹（知识库）**为数据源；提供目录树、编辑/预览、`[[双链]]` 与反向链接、标签、全文搜索、日记/模板等核心能力；同时向 DSH 会话注册笔记工具，让智能体可以检索、阅读并在用户确认后写入笔记。详见 `design.md`。

以上是应用层的初次调研；可嵌入 DSH 的具体内核选型以下面的第 8 节为准，其中 `foam-core` 替代了原方案中自建解析器和链接图的前提。

## 8. 追加调研：可复用的开源知识内核（2026-12-25 14:08–14:12，Asia/Shanghai）

### 8.1 方法与结论

原方案把“自建 Markdown 解析 + 链接图”当成默认前提。追加检索改为找**能嵌入 DSH Host 的 headless 内核**，而不是再找一套完整笔记应用：

1. 用 GitHub Search API 检索 `topic:pkm language:TypeScript stars:>1000`、`backlinks language:TypeScript stars:>1000`、`wikilinks language:TypeScript stars:>1000` 等组合，并对候选仓库读取当前 Stars、许可证、归档状态、最后推送时间。
2. 用 npm registry 检查是否有可安装的库、真实发布名、版本、许可证、依赖数和解包体积；查看 npm tarball 的 README、类型声明和关键源码入口，区分“库”与“应用”。
3. 结论：**首选复用 Foam 的 `foam-core`**。它把 Markdown 资源模型、双链/Markdown 链接、front matter、标题/块、标签、workspace、graph、placeholder、orphan 和重命名编辑计算做成与 VSCode 无关的 npm 包，且许可证和活跃度满足要求。正文全文检索是 Foam 的缺口，另选 MiniSearch。

### 8.2 内核候选评估

| 候选 | Stars（本次 API） | 许可证 / 发布物 | 能否直接复用的内核 | 判断 |
| --- | --- | --- | --- | --- |
| [foambubble/foam](https://github.com/foambubble/foam) | 17,553 | GitHub SPDX 为 `NOASSERTION`；[LICENSE](https://github.com/foambubble/foam/blob/main/LICENSE) 原文为 MIT 声明（另含 Microsoft MIT 声明）；npm [`foam-core`](https://www.npmjs.com/package/foam-core) `0.55.0`（2026-12-19 发布，解包约 2.67 MB，`license: MIT`） | **是**：`FoamWorkspace`、`FoamGraph`、`FoamTags`、`Resource`/`URI`、resource provider、markdown parser、`searchWorkspace`、`computeWikilinkRenameEdits` 等公共 API；有类型声明，主入口面向 Node 和浏览器打包 | **首选**；但它是 0.x、依赖较旧，且 `noteMove` 等写命令不提供版本前置，需由本插件适配 |
| [Feel-ix-343/markdown-oxide](https://github.com/Feel-ix-343/markdown-oxide) | 2,369 | Apache-2.0；无 npm 包，提供 Rust LSP 二进制 | 否（作为外部服务可接）：解析/补全/反链在语言服务器内，需要另起进程和 LSP 客户端 | 保留为后续可选适配器；不作为首期内核，避免额外运行时和安装门槛 |
| [silverbulletmd/silverbullet](https://github.com/silverbulletmd/silverbullet) | 6,890 | MIT（仓库）；npm `@silverbulletmd/silverbullet` 3.0.0 是完整自托管应用 | 否：Rust server + TypeScript client + 自带数据库/Lua 运行时，不是可摘取的 headless 图内核 | 不做默认依赖；引入相当于在 DSH 内再放一套应用 |
| [dendronhq/dendron](https://github.com/dendronhq/dendron) | 7,470 | 仓库为 Apache-2.0，但核心包 [`@dendronhq/engine-server`](https://www.npmjs.com/package/@dendronhq/engine-server) `0.122.0` 的 npm 许可证是 GPLv3，2023-05-05 后未发布 | 技术上可评估，许可证和时效不合格 | 排除；GPLv3 会给插件发行带来额外约束，且引擎已长期无更新 |
| [AgriciDaniel/claude-obsidian](https://github.com/AgriciDaniel/claude-obsidian) | 17,315 | MIT；仓库由 `.claude-plugin`、agent skill/脚本/说明构成 | 否：是面向 Claude/Obsidian 的技能与流程，不是可安装的 Graph/解析库 | 不纳入内核；只可参考工作流 |
| [zhitongblog/solomd](https://github.com/zhitongblog/solomd) | 2,022 | MIT；Tauri/Rust 桌面应用，无根 npm 包 | 否：完整编辑器 | 不纳入内核 |
| [shuaiplus/inkstone](https://github.com/shuaiplus/inkstone) | 1,251 | GitHub SPDX 为 `NOASSERTION`；Cloudflare Workers 自托管笔记应用 | 未发现可嵌入的 headless core，且许可证需解释 | 不作为候选 |

说明：`foam-core` 仓库 `package.json` 的 `name` 是 `@foam/core`，但 npm 的 scoped 地址返回 404；项目的 [README](https://github.com/foambubble/foam/blob/main/packages/foam-core/README.md) 也写明“仓库内叫 `@foam/core`，npm 发布名是 `foam-core`”。实现必须锁定并安装真实发布名，不能照抄仓库名。

Foam Core 的关键入口与边界（来自 0.55.0 的 npm README/类型声明/源码）：

- `bootstrap({ roots, dataStore, matcher, watcher })` 返回 `{ workspace, graph, tags, dispose() }`；`Resource` 包含 title、front matter、sections、blocks、tags、aliases、links、footnotes、tasks。
- 公共规划 API 有 `computeWikilinkRenameEdits`、`computeDirectoryWikilinkRenameEdits`、`listDirectoryRenamePairs`；高层 `renameNote` / `noteMove` 的 README 表示会直接通过 `dataStore` 改文件，且 `IDataStore.write/move` 没有版本参数。因此只复用纯规划和资源模型，不直接把高层写操作当成本插件的提交路径。
- 默认 `ALWAYS_EXCLUDED` 含 `.foam/**`；默认 matcher 还排除 `.git` 等。回收站沿用 `.foam/trash/` 可使 Foam 与插件都忽略它。
- `bootstrap` 的选项没有 `AbortSignal`。需要取消长加载时使用其公开低层 API（`FoamWorkspace.fromProviders`、`FoamGraph.fromWorkspaceInBatches` 的 `pause`、abort-aware 的 `IDataStore`），不要把 `Promise.race` 包装说成“已取消”。
- `foam-core/scripting` 使用 Node `vm` 运行 JavaScript 模板/查询；首期不导入、不启用该入口，避免执行不受信任的 vault 脚本。
- Foam README 声明主入口没有 Node 内置依赖并可由浏览器打包，但本插件只把 `foam-core` 放在 Host 侧；客户端仍然只消费 Host DTO，避免把 2.67 MB 及传递依赖带入 Web bundle。该 Host-only 决定需要在实际构建中测量验证。

### 8.3 全文搜索与配套组件

Foam 的 `searchWorkspace` 明确是“在内存中的 workspace 索引上按标题、别名、tag、front matter 匹配，每篇只返回标题行匹配，不读正文”。它适合“按标题快速打开”，不能冒充全文搜索。追加的搜索候选：

| 候选 | Stars | 许可证 / 版本 | 判断 |
| --- | --- | --- | --- |
| [lucaong/minisearch](https://github.com/lucaong/minisearch) | 6,248 | MIT；npm `minisearch` 7.3.0，2026-12-22 仍活跃，Node/浏览器通用 | **采用**在 Host 侧建正文全文索引；中文用 bigram、英文用词元分词，候选再回查原文定位行号和片段 |
| [nextapps-de/flexsearch](https://github.com/nextapps-de/flexsearch) | 13,827 | Apache-2.0；npm `flexsearch` 0.8.212；浏览器/Node 全文库，最后推送 2026-06-28 | 作为备选。当前不做双搜索引擎，优先 MiniSearch 的可读性和内存索引能力 |

渲染/编辑组件与知识内核分开选型：Markdown 解析索引用 Foam，预览渲染可在实施时选一个无 Node 依赖的 Markdown 库；不让预览库变成双链/标签/反链的另一套真相，也不把编辑器框架当知识内核。

### 8.4 对设计的直接影响

- 删除“自建双链/标签/链接图解析器”的默认方案，改为 Foam Core 适配层；只有同名候选策略、Markdown 相对链接改写和版本前置提交是本插件必须自有的薄层。
- 将 `.dsh/trash/` 统一改为 `.foam/trash/`，借用 Foam 默认排除和回收站约定。
- 把全文搜索与 Foam 的标题搜索分开：`searchWorkspace` 做标题快速打开，MiniSearch 做正文；UI 和 Agent 工具共用同一个合并后的结果 DTO。
- 在依赖治理和验收任务中加入：锁定真实 npm 名与版本、保留 MIT 声明、审计传递依赖、验证 CJS/ESM 导入、不得导入 `foam-core/scripting`、测量 Host-only 打包影响。
