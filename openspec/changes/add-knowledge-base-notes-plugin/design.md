# Design

## Context

需求与范围见 `proposal.md`，用户与开源生态调研见 `research.md`，对外行为契约见 `specs/` 下四份 spec。本设计只讨论怎么实现；本阶段仍不创建插件目录或业务源码。对原稿的审查结论和逐项修订见 `review.md`。

### DSH 基线（2026-12-25 实测）

- 本机 DSH CLI 为 `0.3.0-rc.5`，随包 Node 为 `24.22.3`。仓库文档的 API 快照基线较旧，新插件以实现时实际安装的 DSH 和仓库现有 0.3.x 插件为准，不宣称兼容未测版本。
- 已确认可得的能力：`dsh.bundle.patch`、`dsh.client`、Host 的 `ctx.tools.register(defineTool(...))`、Client 的 `main` / `sidebar.panellist` slots、`layout.selectPanel(null)`、`connection.fetch.register`、`ctx.fs`、`ctx.storageDomain`、`ctx.directoryPicker`、`ctx.approval` 与 `tools/pre-execute` 的 `ask` 决策。
- `ctx.fs` 提供可比较的 canonical target、包含判断、带版本的读写、原子单文件发布和 watch；没有创建目录、移动目录的原语。`ctx.storageDomain` 是本机已有的持久化 service。`tools/pre-execute` 返回 `ask` 后由 DSH 的审批管线决定，只有 `allowed-once` 才能进入工具实现。
- `connection.fetch.register` 是现有 0.3.x 插件正在使用的 Host/Client 精确 Fetch 路由机制；本插件不需要为了界面通信引入 Typert Remote 代码生成。

## Goals / Non-Goals

**Goals:**

- 让“用户选定的本地 Markdown 文件夹”成为唯一权威数据，所有摘要、双链、标签、搜索与反链都可由磁盘重建。
- 界面和会话工具共用同一个 Host 领域服务，不让 Client 或模型绕过路径校验、版本校验和审批。
- 在外部编辑器并发修改、进程重载、部分写入失败时仍能解释清楚状态，并避免静默丢稿。
- 把 DSH 原生能力当扩展点，不重建一套文件系统、权限系统或设置系统。

**Non-Goals:**

- 不做同步、协作、加密、发布、Canvas、数据库视图、图形化关系图、向量检索、日记与模板。
- 不做富文本 WYSIWYG；首期是受控的 Markdown 源码编辑和渲染预览。
- 不接管或修改 DSH 的全局文件工具，也不尝试兼容其他笔记插件的数据或数据库。
- 不支持远程执行主机上的知识库：知识库是用户在本机 Host 上选择的目录。这不是“任意路径都能被模型访问”的授权。

## Architecture

```text
DSH Web Client
  KnowledgeNotes main panel / sidebar entry
  ├─ vault switcher, tree, editor, preview, backlinks, search, overview
  └─ one authenticated JSON Fetch route + revision-based polls
                    │
DSH Host (single source of truth)
  ├─ VaultRegistry        user-managed vault records and preferences (storageDomain)
  ├─ VaultFs              path grammar, containment, symlink policy, versioned file ops
  ├─ FoamKernel           foam-core: workspace / resources / graph / tags (Host only)
  ├─ FullTextIndex        MiniSearch over note bodies (rebuildable, Host only)
  ├─ VaultWatcher         fs.watch + debounced invalidation + explicit refresh fallback
  ├─ KnowledgeService     commands and queries shared by HTTP routes and agent tools
  └─ NoteTools            read / search / create / append / update
                    │
Local disk: user-selected vaults (Markdown + attachments) + <vault>/.foam/trash/
Plugin state: DSH storageDomain; never the source of truth for note content
```

建议目录：

```text
KnowledgeNotesPlugin/
  package.json              # dsh.bundle.patch、dsh.client、exports、engines、peer/dev dependencies
  cordis.patch.yml
  src/shared/               # DTO、限制、错误码，以及预览用的最小链接标记语法
  src/host/
    index.ts                # Bundle 入口，注册 service、路由、工具
    vault-registry.ts       # 用户登记的知识库和偏好
    vault-fs.ts             # 唯一允许触盘的内部边界
    foam-data-store.ts      # 把 VaultFs 提供给 foam-core 的 IDataStore 适配
    foam-kernel.ts          # FoamWorkspace、FoamGraph、FoamTags 的生命周期
    fulltext-index.ts       # MiniSearch 全文索引、snippet 定位
    foam-watcher.ts         # 把 ctx.fs.watch 的事件适配为 Foam IWatcher
    routes.ts               # connection.fetch.register
    tools.ts                # defineTool 与审批钩子
  src/client/               # React 面板，只经 Host 服务访问文件
  test/                     # 单元、集成、协议、生命周期测试
  lib/                      # 构建产物
  locale/ icon.svg docs/DETAIL.md README.md
```

### 数据模型

- **Vault**（持久）：`id`（随机、不可从路径推导）、用户起的 `name`、canonical 的 `rootPath`、`lastNotePath`。路径失效时记录仍保留，视图状态标为不可用；用户不能靠“重命名同名文件夹”使它悄悄换一个库。
- **VaultSnapshot**（内存）：`revision`、`status`、Foam 的 `workspace` / `graph` / `tags`、全文索引，以及从 Foam `Resource` 投影的 DTO。Foam 的 `Resource` 含标题、front matter、段落、块、标签、别名、双向/Markdown 链接、脚注与任务；`FsVersion`、大小和 mtime 由外层 `VaultFs` 补上。`revision` 仅代表 Host 的这一次快照；重载后重新开始，不作持久化。
- **路径键**：统一为 UTF-8、POSIX 分隔符、相对 vault root 的字符串，不含前导 `/`、`.`、`..`。界面展示名称可以不同，所有 API 和工具都用这个键。
- **索引**：Foam 的 workspace/graph/tags 与 MiniSearch 索引完全由磁盘派生，不写索引文件。重启重新扫描；没有“缓存损坏覆盖笔记”的路径。

## Decisions

### D0. 知识内核复用 Foam Core；搜索复用 MiniSearch

**选择**：Host 侧以 npm 包 `foam-core@0.55.0` 为知识内核，不重写 Markdown 元数据解析、资源模型、标识符解析、块/标题定位、标签和链接图。Foam Core 是 Foam 主仓中与 VS Code 解耦的 TypeScript 核心（MIT；npm latest 0.55.0，发布于 2026-12-19）；其 README 声明主入口不依赖 Node 内置模块、可由 Node 或浏览器打包使用，实施时仍需用实际导入和 bundle 证明。它在 `package.json` 内称为 `@foam/core`，但实际发布名是 **`foam-core`**（scoped 名在 npm 为 404）；实施时只按发布名和锁定版本安装，不复制仓库源码。

**使用边界**：

- 使用 `URI`、`MarkdownResourceProvider` 生成的 `Resource`（links、sections、blocks、tags、aliases、frontmatter）、`FoamWorkspace`、`FoamGraph`、`FoamTags`、`listOrphans` / `listPlaceholders` / `resolveNote` 以及 `searchWorkspace`。标题快速打开用 `searchWorkspace`；正文全文搜索不由它提供，另用 `minisearch@7.3.0`（MIT，2026-12-22 仍活跃）建立 Host 内存索引并保留原行号/片段的映射。MiniSearch 的自定义分词器负责中文 bigram 与英文词元，UI 只消费统一结果 DTO。
- `foam-core` 只在 Host 加载，Client 不打包它，也不把它的内部对象直接序列化给 UI。Host 把 `Resource`/Connection 投影成有版本和稳定错误码的 DTO。
- 用 `IDataStore` 适配器把 `VaultFs` 提供给 Foam。`list` / `read` 必须经过路径与边界检查；`write` / `move` / `delete` 只能由已准备的变更计划调用并检查 `FsVersion`。Foam 的接口没有“版本前置条件”参数，因此不直接调用 `renameNote` / `noteMove` / `noteDelete` 这类会立即写入的高层命令；使用它的纯规划函数（`computeWikilinkRenameEdits`、`computeDirectoryWikilinkRenameEdits`）与资源模型，再由本插件按前面 D5/D6 的 CAS 步骤提交。Markdown 相对链接的改写由本插件补足，Foam 只负责 wikilink。
- Foam 的默认解析会把同名 wikilink 解析到排序后的第一个候选。为满足本插件的显式消歧行为，`FoamKernel` 适配层在入口用 `FoamWorkspace.listByIdentifier` 检查多候选：有歧义时把该边从权威反链/统计中排除并交给 UI 候选选择，不能用 Foam 的“第一个”当作已解析；重命名计划同样不得更新有歧义的边。这是薄策略适配层，不改 Foam 源码。
- `bootstrap` 没有 `AbortSignal`，不能包一层便声称取消有效。实现使用 Foam 的公开低层入口：abort-aware 的 `IDataStore`、`FoamWorkspace.fromProviders`、带 `pause` 的 `FoamGraph.fromWorkspaceInBatches`，并在每个 await 边界检查取消。`foam-core/scripting` 是另一个会使用 Node `vm` 的入口，首期禁用 JavaScript 模板与查询，不导入它；`foam-core` 自带的脚本/查询功能也不作为本插件能力。
- 头部的 `.foam/**` 是 Foam 默认忽略目录。回收站因此使用 `.foam/trash/<opaque-id>/`（元数据仍由本插件写 manifest），这样 Foam 的 matcher 与本插件都不会重新索引回收站；其他排除项仍由本插件配置。适配层必须验证 Foam 不会把 `.foam`、忽略目录或符号链接放进 workspace。

**没有选别的路线的原因**：

- `markdown-oxide` 是活跃的 Apache-2.0 LSP，但只能作为外部 Rust 二进制/LSP 服务使用，没有 npm 内核包；为了首期引入外部进程、安装和 UI/LSP 桥接，收益不抵成本，列为后续可选适配器。
- Dendron 的 `@dendronhq/engine-server` 在 npm 的许可证是 GPLv3，且 0.122.0 自 2023 年起未更新；会带来许可证约束和维护风险。整仓虽有 Apache-2.0 元数据，也不能覆盖这个引擎包的 GPL 声明。
- SilverBullet、Logseq、思源、Trilium、Joplin、AFFiNE、AppFlowy 都是完整应用（部分 AGPL 或 source-available），不是可嵌入的 headless 内核；引入后会重复 UI、存储和服务端，越过本插件的范围。
- 自己写 Markdown 元数据/链接图解析器会重新引入 Foam 已处理过的 front matter、块 ID、标题锚点、同名标识符和重命名等边界，核心工作量与风险都比适配 Foam 更大。仅保留同名歧义、Markdown 相对链接改写与版本提交这三处必须自有的策略层。

依赖治理：锁精确版本；在包的 NOTICE/README 中保留 Foam 的 MIT 版权与许可（其 LICENSE 还包含 Microsoft 的 MIT 声明，GitHub 自动 SPDX 识别为 `NOASSERTION`，npm `license` 字段为 `MIT`，以实际 LICENSE 原文为准）。升级先跑 Foam 上游 fixture 与本插件链接/重命名黄金测试，不跟 floating range。`foam-core` 的主入口为 CommonJS + TypeScript 类型，Host ESM 通过导入互操作验证；其传递依赖的许可证在实施前逐一审计，不能只看包自身。

### D1. 范围和交付形态

固定采用 `KnowledgeNotesPlugin/` 与包名 `dsh-knowledge-notes-plugin`，新增根目录插件，不改已有插件。Host ESM 入口承载文件、索引、路由和工具；Web Client 入口只注册面板、侧栏入口和客户端状态。通过 `dsh.bundle.patch` 安装，`dsh.client.platform: "web"` 并从 `exports["./client"]` 暴露构建产物。初始 `engines.dsh` 以实测的 `>=0.3.0-rc.5 <0.4.0-0` 为基线，Node 与 peer/dev 依赖和当前 0.3.x 插件对齐；更新基线时按仓库 4.1 同步。

面板以 `main` 的独立 key 注册，`sidebar.panellist` 的入口 id 与它一致；“返回对话”走 DSH 的 layout 选择（已有插件使用 `layout.selectPanel(null)`）。插件不替换根节点、不建 iframe。界面文字走 Client locale，控件使用 DSH theme token，不加载其他插件的 Client 内部模块。包内还必须有本地化显示名、描述、原始图标与详情文档；它们属于安装体验，不进入行为 spec。

本机知识库工具声明为本地独立操作，不随会话所选执行主机改变；模型调用它时读写的始终是用户在本机配置的 vault。它不接收宿主绝对路径，也不是通用文件浏览工具。

### D2. 状态：文件、DSH 存储和内存索引分开

- 笔记、附件和回收站中的原文只在 vault 中。插件绝不把笔记正文或索引当作数据库内容。
- 用户登记的知识库、上次打开位置、偏好存到 DSH `ctx.storageDomain` 的一个版本化 domain，使用 DSH 的 schema 与域生命周期，不手写 profile 文件。`storageDomain` 不可用时插件报告不可用，不退回 `localStorage` 或把状态写进 vault。
- 知识库列表由用户界面管理，不放进静态 `cordis.patch.yml`。这样增加 vault 不需要编辑配置或重启；配置只保留运维旋钮。把列表硬写到一个 YAML 会造成“配置有一份、界面又有一份”的双真相。
- 持久化 domain 的读取/写入经领域服务；插件卸载时关闭它。外部删除/移动 vault 是运行时“不可用”状态，不应让整个插件加载失败；类型非法的配置才是加载期错误。

### D3. Host 是唯一领域权威，客户端不直接碰文件

`KnowledgeService` 提供查询和命令；HTTP 路由与 Agent 工具都调用它。Client 不依赖 Node 文件系统，不自行解析链接来决定服务端行为。每条响应都带当前 `vaultId` 和 `revision`；UI 收到旧 revision 的响应时丢弃，不用迟到响应覆盖新状态。两个窗口看到的是同一个 Host 的权威状态。

Host/Client 的传输使用 `connection.fetch.register` 注册的单一 JSON 操作入口（POST、缓冲请求体、固定前缀）；操作名是封闭联合，错误用稳定的 `{code,message,details?}` 返回，不返回堆栈或绝对路径。附件和图片由 Client 用同一个受信 Fetch 通道取字节后生成 object URL，不拼 `file://`，不把绝对路径写进 `<img src>`。该路线沿用现有插件的做法，因为第三方 Bundle 不必为协议生成 Typert 代码；它仍受 DSH Connection 的信任检查保护。

“实时”采用可验证的最小机制：Host 文件和索引变化递增 revision；面板可见且有焦点时低频拉取 revision 和当前文档元数据（默认 1.5s），窗口 focus、显式刷新和任何本地操作后立即拉取。未开放树或文档的内容不拉。首期不引入自建 SSE/WebSocket 通道，避免依赖未核实的流式路由语义。只有 index 变为新 revision 后 UI 才把“搜索中/索引中”状态换成结果。

初始操作集合（全部经同一个精确 Fetch 路由，路径为内部实现边界，不是新的 DSH API）：

| 类别 | 操作 |
| --- | --- |
| 用户管理 | `vault.list`、`vault.add`、`vault.remove`、`vault.select`、`preference.set` |
| 只读 | `tree.list`、`note.read`、`note.search`、`note.backlinks`、`overview.get`、`index.refresh` |
| 有版本前置的写 | `note.create`、`note.save`、`note.rename`、`note.move`、`note.delete`、`trash.list`、`trash.restore` |

写请求返回新 `revision` 和必要的 `version`；`save` 必须带 `expectedVersion`，`create` 不带且用 `createIfAbsent`。`vault.add/remove` 和用户删除入口只做界面授权，不出现在 Agent 工具中。错误以封闭 `code` 返回（如 `VAULT_UNAVAILABLE`、`PATH_OUTSIDE_VAULT`、`STALE_VERSION`、`NAME_CONFLICT`、`UNSUPPORTED_ENCODING`），由 Client 映射为具体下一步。

### D4. 路径安全用 canonical containment + 拒绝符号链接

`VaultFs` 是所有读写的唯一入口，依次做：

1. 接收 vault id 和 vault-relative 路径；拒绝绝对路径、空段、`.`/`..` 段、NUL、控制字符和任何 canonical 结果在 root 外的路径。
2. 文字链接中合法的 `../assets/x.md` 可以在 vault 内归一化后再校验；它和模型调用的“路径参数不能含 `..`”是两套入口，不能把链接语法直接当工具参数。
3. 用 `ctx.fs.resolve(root)` 得到 root target，`resolve(child)` 后以 `contains(root, child)` 判归属；不靠字符串前缀、`path.join` 或比较 `startsWith` 判断。
4. 对写入目标逐段 `lstat`，任一路径分量是符号链接就拒绝写入；索引扫描也跳过符号链接，避免越界读和同名别名。读取普通文件可由 `ctx.fs` 做文本解码，但最终仍以 canonical target 校验。
5. `ctx.fs` 的 `writeText` 做单文件原子发布。新建用 `createIfAbsent`，覆盖用 `replaceIfVersion`；不在应用层重新实现“临时文件 + rename”，那会丢掉版本锁和平台语义。`ctx.fs` 没有目录创建/目录移动原语，因此目录操作放在本地 vault 专用的薄适配器中，仍走同一 canonical 校验，只支持本机目录，不用于远程 Host。

写入前不接受来自模型的 shell 命令，也不把用户文件名拼接给 shell。扫描忽略 `.foam/`、`.obsidian/`、`.git/`、`node_modules/` 和配置的可忽略模式，默认不跟随附件之外的链接。非 UTF-8、含 NUL 或超过配置上限的文件按只读异常条目保留，绝不在 UI 编辑后以替换字符的内容覆盖。

### D5. 并发编辑：版本令牌和可见冲突，而不是更短防抖

- 读取以 `stat → readText → stat` 取得内容和与之对应的 `FsVersion`；两次 stat 的版本不同就重读，只有稳定的一对才成为编辑基线。保存把该 token 作为 `replaceIfVersion` 的前置条件；写成功才把新 token 设为基线。多个保存按“vault + 路径”串行，一个保存未结束时新编辑只更新 dirty 标记，结束后合并写一次，禁止乱序 POST。
- 默认自动保存，编辑静止约 800ms 后触发；有显式保存按钮和“已保存 / 保存中 / 有未保存修改 / 冲突”状态。切换笔记、返回对话和面板卸载前先 flush；浏览器强杀进程不保证 flush，UI 必须显示最后已保存版本，不用“已自动保存”掩盖。
- 保存前检查外部 revision。若编辑器没有本地未保存修改而文件变了，重新载入并提示；若有本地修改，进入冲突状态，显示本地文本、磁盘文本和差异，提供“保留本地（再次以新版本确认写入）”“载入磁盘版本”“另存为新笔记”。任一选择前不写盘。
- 覆盖已有内容要显式确认；`createIfAbsent` 同名失败时保留打开中的编辑草稿，让用户改路径，不静默替换。
- 用 version 而不是 mtime 作为写入前置：mtime 在快速连续写、粗粒度时钟或网络盘上不可靠。若底层 provider 没有版本能力，插件拒绝自动保存而不降级为无保护覆盖。

### D6. 文件操作与可恢复删除

- 新建笔记只接受名称/目录，不接受嵌套路径名；自动加 `.md` 并校验最终路径。重名和大小写冲突由 `createIfAbsent` 最终裁决，界面只做提前提示。
- 删除默认移入 `<vault>/.foam/trash/<opaque-id>/`，同时在该目录写一个最终不可变的 `manifest.json`（原相对路径、删除时间、类型、条目 id）；路径和条目 id 都不用原始文件名拼接。移入回收站使用移动而非先复制正文再删除源文件；同盘移动失败时不删源。恢复时目标已存在则拒绝覆盖，给出恢复为可用名称或取消。
- 首期不提供系统回收站和自动清空。`.foam/` 被 Foam 的 ALWAYS_EXCLUDED 和本插件索引默认忽略；卸载插件不删除 vault 或回收站。用户仍能通过普通文件管理器看到这些隐藏文件。
- 重命名/移动笔记先建立“改名 + 受影响链接”的计划，用户确认后，先做文件移动，再逐文件用版本前置更新链接。跨文件没有事务，所以每个文件成功后记录进度；遇到冲突保留已完成的改名和已更新文件，其余标为待处理并由界面提供重试或保留旧链接，绝不宣称“全部原子成功”。用户拒绝更新链接时只移动笔记。文件夹移动先做一次本地原子 rename，再走同一链接计划；只在同一 vault、同一卷内执行。

### D7. 链接、标签和搜索语义

- 资源、区间和初始链接候选来自 Foam 的 `MarkdownResourceProvider` / `Resource`；下列规则是插件对候选的接受策略，不另写 Markdown 解析器。双链仅取正文（Foam 已排除代码块和行内代码）：`[[目标]]`、`[[目标|别名]]`、`[[目标#标题]]`；反斜杠转义不当作链接。目标有 `/` 时按 vault 根路径匹配；没有 `/` 时先按文件 basename 精确匹配，其次做大小写折叠匹配；不按“相对当前笔记”猜路径。多个候选永不擅自选，返回候选列表供选择；这类边不进入权威反链或统计。
- Markdown 相对链接 `[文字](路径.md#标题)` 也参与打开、反链和失效链接统计，路径相对来源笔记所在目录解析，结果必须仍在同一 vault。外部 URL、`mailto:`、图片嵌入不是笔记链接。`#^block-id`、嵌入、Dataview 和 Obsidian 插件查询不支持；解析不了的原样当普通文本/未解析候选，不报错中断索引。
- 打开已有笔记跳标题时按标题文本定位；同名标题定位第一个并提示存在多个。目标不存在可新建，已有目标但标题不存在则打开笔记并提示未找到锚点。
- 标签以 Foam 的 `FoamTags` 和 `Resource.tags` 为主：正文中前置空白或行首起始的 `#` 加非纯数字标签，支持 CJK、字母、数字、`_`、`-`、`/`；同时读 YAML front matter 的 `tags` 数组或字符串。代码、URL、标题井号和 HTML 注释均排除，front matter 按 YAML 解析失败时仍展示原文且不生成标签。若 Foam 的语法超出或少于这条边界，由适配层过滤，不改内核。
- 全文搜索用 Host 内的 MiniSearch：对标题/路径/正文分别分词（中文 bigram、英文词元），查询各词 AND，正文候选再回查原文得到真实行号和稳定片段。结果按标题命中优先、路径稳定排序；不做向量/语义检索、不越 vault。标题取首个 H1，否则文件名。快速打开使用 Foam 的 `searchWorkspace`（只有标题/别名等元数据，不把正文搜索伪装成 Foam 能力）。
- 概览的计数口径固定：笔记数=当前快照收录的 Markdown 文件数；链接数=成功解析的链接引用出现次数（不是去重边数）；标签数=唯一标签数；孤立笔记=没有任何已解析入链或出链的笔记；失效链接=目标不存在的链接，附来源路径和行。重复链接如实计数。

### D8. 索引生命周期与规模策略

- 每个 vault 的索引在首次被界面或工具使用时构建；不同时扫描所有 vault，避免启动时遍历全盘。首次加载用 `FoamWorkspace.fromProviders`（传入 abort-aware 的 `FoamDataStore`）、`FoamGraph.fromWorkspaceInBatches` 和 `FoamTags`，再做 MiniSearch 索引；UI 可显示进度。工具等待有界准备时间，取消信号到达就停止等待，不返回“看起来没有结果”的半成品。
- `FoamWatcher` 把 `ctx.fs.watch` 的增/改/删事件适配为 Foam `IWatcher`，并在 workspace 的 onDidAdd / onDidUpdate / onDidDelete 上增量更新 MiniSearch 与 revision。watcher 不支持或丢事件时，focus/显式刷新会重新列出目录并以 `fetchAndSet` / `delete` 对账。初始构建与对账有并发上限（小于 Foam 默认的 256）；IO、批间 pause 和全文索引批处理都观察 `AbortSignal`。
- 每次快照有递增 revision；Foam 解析/依赖版本、忽略规则或目录结构改变时清空对应派生数据。宿主卸载取消 watcher、批任务和等待者；不再列此 vault 后释放其索引。没有持久索引，因此没有 schema 迁移/损坏索引；性能问题用可丢弃的内存索引解决，不在首期引入 SQLite/FTS 依赖。
- 文件读取按字节上限；统计、反链等由同一 snapshot 计算，不在多个客户端各算一份。大 vault 下不把整棵树一次性放进工具响应。

### D9. Agent 工具面

Host 注册只读工具：`kb_list`（可选目录与深度）、`kb_search`（query/tags/limit）、`kb_read`（路径、起止行）、`kb_backlinks`（路径）。启用自动写入时再注册 `kb_create`、`kb_append`、`kb_update`。这些工具都不接受绝对宿主路径，不提供删除、重命名、改知识库根或改审批策略的工具；`vault` 参数只能选择已登记 id。

- `kb_read` 返回正文、起止行、总行数、当前版本和不完整提示；默认最多 240 行/64 KiB，超出必须显式分段。`kb_search` 默认前 20 条、片段约 160 字，明确返回 `truncated`；`kb_list` 默认受限深度/条数。截断时同时返回继续查询的方法（路径或游标），不静默少数据。
- `kb_create` 用 `createIfAbsent`。`kb_append` / `kb_update` 必须携带从 `kb_read` 得到的版本（或等价前置条件），版本过期直接返回 `STALE_VERSION` 和重新读取建议，不覆盖外部修改。更新内容由模型提交，但在审批卡片中用 `presentCall` 的 diff 视图展示路径和改前/改后文本；`append` 展示唯一尾段或追加块。
- 写入授权不在工具内部另造确认框。用 Host 的 `tools/pre-execute` 监听器仅对这三个自有工具返回 `{kind: "ask", reason, displayReason}`，其余调用 `next()`；DSH 审批的 `allowed-once` 才进入实现，默认、拒绝、取消、无审批者都失败关闭。一次确认不延续到之后的调用。`agentWriteEnabled` 为 false 时三个写工具根本不注册；改变会话 approval policy 只由用户在 DSH 中做，插件不代为降级。
- 所有 execute 接收并转发 `exec.signal`；写操作在获得批准后重新检查版本和路径，再执行一次原子写。结果用结构化 DTO（path、version、changed、warnings）交给 `defineTool` 的 output schema 和纯 render，不把 UI 文案当 success 值。注册 disposer 绑定插件生命周期，卸载不残留工具。

### D10. 配置和默认值

| 配置（`cordis.patch.yml`） | 默认 | 行为 |
| --- | --- | --- |
| `agentWriteEnabled` | `true` | 关闭后不注册写工具；开启也仍要逐次 DSH 审批 |
| `ignoreGlobs` | `.foam/**`、`.obsidian/**`、`.git/**`、`node_modules/**` | 排除索引和目录树 |
| `maxNoteBytes` | 2 MiB | 超限文件只读呈现，工具拒绝全量读 |
| `autoSaveDelayMs` | 800 | 仅改变用户输入后的保存延迟，不取消版本校验 |
| `pollIntervalMs` | 1500 | 面板可见时对 Host revision 的轮询上限 |

配置由 schema 在加载期校验并给出字段路径和修正建议；path 不可用、权限拒绝是运行时状态，不用“配置非法”掩盖。知识库清单、上次选择与笔记位置存 `ctx.storageDomain`，主题遵循 DSH 主题，不复制主题颜色。阈值只作为可调默认值，提高上限不是绕过边界校验。

### D11. 长任务、取消和清理

索引重建、目录对账、文件监听属于 Host 后台工作；每次调用有 owner、AbortSignal 和去抖队列。卸载、关闭 vault、切换 vault 时立即 abort 并 await 结束，绝不留下 watcher/定时器。工具执行只“等待索引”或在自身调用内扫描，不创建超出模型调用的不可控后台作业。若实现中出现需离开调用的重任务，必须用 DSH 已提供的 job 能力并遵守其所有权；首期不引入自定义 job API。UI 的请求用 fetch AbortSignal，切走就取消，取消不产生写入。

### D12. 验收分层

1. 内核适配：用 Foam fixture 和自建针对样例验证 front matter、wikilink/Markdown 链接、标题/块定位、标签、同名候选与重命名计划；验证未导入 `foam-core/scripting`，并固定检查 `foam-core` 版本、CJS/ESM 互操作和许可证声明。
2. Host 集成（临时目录 + fake/真实 fs 能力）：创建/版本冲突/删除恢复/符号链接越界/外部修改重组；启动、重载和卸载后工具、路由、watcher 不残留；storageDomain 失败时不丢笔记；Foam 低层加载和 MiniSearch 更新能被取消。
3. 协议与 UI：Host/Client DTO、过期 revision、并发保存、取消、空态和不可用态；真实 DSH 窗口看 loading、冲突与窄面板，实际截图/手验，不把 jsdom 当界面验收。
4. 在自定义 profile 安装真实 Bundle、`--dump-config`、一条会话工具调用与用户拒绝路径；再在桌面 app 的设置页安装验证。只在真实 DSH 中确认的项才能记通过。
5. 安全矩阵：`..`、绝对路径、编码后的分隔符、symlink 与嵌套链接、恶意 Markdown 的 script/`javascript:` 链接、过大/非 UTF-8 文件、恶意的工具参数。最后核对未修改 `docs/how-to-build-a-dsh-plugin.md` 和既有插件。

### D13. 发布与回滚

这是新增插件，不改任何已有数据。禁用它即可停掉界面与工具；vault 中笔记保持普通 Markdown，`.foam/trash` 仍可由文件管理器恢复。卸载不删除 vault/回收站；重新安装可从 storageDomain 恢复偏好（若后端仍保留）。若某个 DSH 版本不再提供所需 service，应让 Bundle 明确不可用并说明原因，而不是退化成不受约束的 Node 文件访问。版本、lockfile、peer/dev 依赖和产物按仓库 4.1 成对更新，并保留 Foam/MiniSearch 的许可证声明。

## Risks / Trade-offs

| 风险 | 应对 |
| --- | --- |
| DSH API 在 0.3.x 内变化 | 最小使用已实测的 service/slot；实现首步升级到目标版本做编译和 live 验证，版本范围不夸大 |
| Foam Core 仍是 0.x，其依赖较旧或语义与本插件有差异 | 锁精确版本；只用公开导出；不直接调用无版本保护的写命令；用黄金样例和升级回归识别差异；必要时在适配层修正，不复制内核源码 |
| 同一文件被 Obsidian 和其他编辑器改 | FsVersion 前置写 + 冲突界面；不承诺消除外部编辑器的竞争，只保证本插件不静默覆盖 |
| 多文件重命名链接无跨文件事务 | 文件先移、逐文件 CAS、明确 pending 状态和可重试；不假装原子 |
| 超大 vault 拖慢 Host | 按需扫描、批处理、abort、内存快照；先测真实规模，不提前引入数据库索引 |
| Markdown 预览执行不可信内容 | 原文转义、禁 raw HTML、链接协议白名单、预览不用宿主高权限接口；附件经 blob 读取 |
| 文件操作绕过用户对会话沙箱的预期 | 只作用于用户明确登记的 vault；所有写工具另有 DSH 逐次审批；不暴露任意文件操作工具 |

## Migration Plan

无既有数据迁移。安装后通过目录选择器登记第一个 vault，并可随时移除登记（不删除磁盘）。回滚为禁用/卸载插件；链接改写和重命名属于用户确认过的内容修改，不自动撤销。

## Open Questions

没有会改变首期行为、接口或任务拆分的未决问题。关系图、系统回收站、日记/模板、WYSIWYG、与其他笔记插件的兼容都属于后续需求，不在本次批准范围内。
