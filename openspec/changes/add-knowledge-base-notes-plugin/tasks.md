# Tasks

> 以下任务均**待用户批准后实施**。本阶段只完成调研与 OpenSpec 规划，不创建 `KnowledgeNotesPlugin/`，不安装依赖，不提交，不推送。

## 0. 规划阶段（本次）

- [x] 0.1 阅读 `AGENTS.md`、`openspec/config.yaml`、已有 OpenSpec 变更和现有插件结构。
- [x] 0.2 检索 GitHub 上 Stars > 1000 的知识库/笔记类项目，并用 GitHub API 重新读取 Stars、Description、Topics。
- [x] 0.3 编写 `research.md`，包含原始需求原文、调研方法、读取时间、结果表、排除项和结论。
- [x] 0.4 编写 `proposal.md`、`specs/`、`design.md`、`tasks.md`。
- [x] 0.5 按当前 DSH 0.3.0-rc.5 核对原方案，将阻塞实现的“待确认”事项收敛为设计决定，并补全目录边界、并发、审批、存储与验收设计；见 `review.md`。
- [ ] 0.6 用户审阅本变更并决定是否批准实施。

## 1. 基线与 Bundle 骨架

- [ ] 1.1 在 `KnowledgeNotesPlugin/` 创建 `package.json`、`cordis.patch.yml`、构建与测试骨架；`dsh.bundle.patch`、`dsh.client.platform: web`、`exports`、`engines` 和 Host/Client peer、dev 依赖按当前 DSH 0.3.x 实测基线成对填写。
- [ ] 1.2 在自定义 profile 安装最小骨架，确认 Host ESM 入口、Client `main` / `sidebar.panellist` slots 和 `layout.selectPanel(null)` 可用；记录 `--dump-config` 和真实窗口结果，未验证的 API 不进入依赖声明。
- [ ] 1.3 定义共享错误码、DTO、配置 schema 和可调默认值；加入带本地化显示名、图标、详情的安装元数据，先验证安装/卸载路径。
- [ ] 1.4 定义并打开版本化的 `ctx.storageDomain`：知识库记录、上次打开位置和偏好；为 domain 关闭、schema 解析失败及不可用状态写测试。
- [ ] 1.5 注册单一的 `connection.fetch.register` JSON 操作入口及稳定的 area/error envelope；让 Client 只经该入口访问 Host，确认卸载时路由被释放。

## 2. 知识库登记与文件边界

- [ ] 2.1 实现用户选择目录的流程（`ctx.directoryPicker` 可用时用其 capability，不可用时明确输入路径）以及登记、移除、切换；未确认的目录不扫描。
- [ ] 2.2 实现知识库记录与运行状态分离：目录不可用时保留记录并显示原因，不创建同名目录、不切换到别的库；验证重启恢复和 storage 不可用时的行为。
- [ ] 2.3 实现 `VaultFs` 的 vault-relative 路径语法、canonical resolve 与 `ctx.fs.contains` 校验；写路径拒绝符号链接，Markdown 链接解析与工具参数走不同入口。
- [ ] 2.4 用 DSH 带版本的文件写入与原子发布实现读、创建、更新；目录操作走本机薄适配器并复用边界校验；拒绝绝对路径、`..`、越界链接及编码变体。
- [ ] 2.5 处理忽略目录、大小上限、非 UTF-8/NUL 文件和只读权限，保证异常文件不被编辑保存覆盖。

## 3. 编辑、删除与批量变更

- [ ] 3.1 实现笔记加载、编辑状态机、800ms 自动保存、手动保存、提示与离开前 flush；每个保存携带版本前置条件并按路径串行。
- [ ] 3.2 实现外部变更检测和四态（无变更/外部更新/本地冲突/保存失败）界面；冲突确认前不覆盖任一方，另存为新笔记路径可用。
- [ ] 3.3 实现新建、重命名、移动；用 Foam 的资源模型和纯规划函数生成受影响链接计划，Markdown 相对链接的编辑由本插件补齐，再逐文件带版本写并记录部分成功和待处理项。
- [ ] 3.4 实现 `.foam/trash/<id>/` 的 manifest、移动、恢复和路径冲突处理；验证不自动清空、默认忽略回收目录、卸载不删除 vault 或回收站。
- [ ] 3.5 完成文件夹移动/重命名的本地路径操作及链接计划，验证同卷、跨目录冲突和失败恢复边界。

## 4. Foam 内核、索引与检索

- [ ] 4.1 将 `foam-core@0.55.0` 和 `minisearch@7.3.0` 作为 Host 精确锁定的依赖；核验实际 npm 包名（不是 `@foam/core`）、ESM/CJS 互操作、主入口无 Node 内置依赖、许可证/版权声明、传递依赖及 bundle 影响。不引入 `foam-core/scripting`。
- [ ] 4.2 实现 `FoamDataStore` 与 `FoamWatcher`：经 `VaultFs` 进行 list/read/受控 write/move/delete，把 `ctx.fs.watch` 增改删事件接入 Foam。用 `FoamWorkspace.fromProviders`、abort-aware data store、`FoamGraph.fromWorkspaceInBatches` 和 `FoamTags` 建立内存内核；验证取消、卸载和三套实例资源释放。
- [ ] 4.3 以 Foam `Resource` 投影标题、front matter、section/block、标签、别名、链接和位置；实现本插件对有 `/` 路径、basename、大小写、歧义候选、Markdown 相对链接和失效链接的策略层，验证未把 Foam 的“第一个候选”当作已解析。
- [ ] 4.4 用 Foam 的 `computeWikilinkRenameEdits` / `computeDirectoryWikilinkRenameEdits` 形成计划输入，补上 Markdown 相对链接改写；写盘仍走本插件的版本检查和 CAS。用上游 fixture 与自建黄金样本覆盖块、标题、转义、非法 YAML、别名、歧义和重命名。
- [ ] 4.5 用 MiniSearch 建立 Host 全文索引、中文 bigram/英文词元分词及真实行号/片段映射，标题快速打开用 Foam `searchWorkspace`；保持搜索、标签筛选、反链上下文和统计都读同一个 revision 的 Foam/MiniSearch 快照。
- [ ] 4.6 实现按需构建、watcher 增量更新、focus/显式刷新对账和 revision；保证笔记数、链接数、标签数、孤立笔记、失效链接按固定口径计算，不返回半成品，不越 vault 搜索。

## 5. Client 工作台

- [ ] 5.1 实现主面板布局、侧栏入口、知识库切换/空态/不可用态、目录树与索引进度；窄面板折叠左右栏，颜色只用 DSH theme token。
- [ ] 5.2 实现源码编辑/预览、自动保存状态、冲突选择、重命名与删除/恢复界面；键盘焦点、按钮标签和错误消息可用。
- [ ] 5.3 接入 revision 拉取和请求取消，旧响应不覆盖新状态；焦点恢复时对账外部修改，窗口间不各自维护一份索引。
- [ ] 5.4 实现预览安全：原始 HTML 当文本、链接协议白名单、附件经受信 Fetch 和 object URL、库外图片不读取。

## 6. Agent 工具与审批

- [ ] 6.1 用 `defineTool` + `ctx.tools.register` 注册 `kb_list`、`kb_search`、`kb_read`、`kb_backlinks`；声明 output schema、纯 render、本地 Host 语义并转发 `exec.signal`。
- [ ] 6.2 实现 `kb_create`、`kb_append`、`kb_update`、版本前置和结构化结果；`agentWriteEnabled=false` 时不注册，旧版本返回冲突。
- [ ] 6.3 只对自有写工具通过 `tools/pre-execute` 返回 `ask`，其余调用 `next()`；用真实 DSH 审批验证允许一次、拒绝、取消、无审批者四种结果，拒绝无写入。
- [ ] 6.4 实现工具结果上限、截断和继续查询提示；验证无法传绝对路径、不能改登记、不能删除笔记，批准不跨调用复用。

## 7. 验收与发布准备

- [ ] 7.1 为 Foam/MiniSearch 适配层、路径校验、版本写、watcher、存储和工具编写单元/集成测试；覆盖上游 fixture 差异、同名候选、Markdown 链接、取消和恶意输入。
- [ ] 7.2 覆盖真实 DSH 自定义 profile 安装、卸载/重载无残留、两个窗口并发、外部编辑器修改、权限拒绝和窄面板的验收；未在真实 DSH 界面验证的项目不得标为通过。
- [ ] 7.3 记录真实规模 vault 的首次索引与交互测量，确认批处理、取消和大文件策略不阻塞界面；不把性能目标写成假绿测试。
- [ ] 7.4 按 `AGENTS.md` 4.1 检查版本、lockfile、peer/dev 依赖、构建产物与文档版本引用，确认未修改 `docs/how-to-build-a-dsh-plugin.md`、既有插件或 `thirdparty/`。
- [ ] 7.5 运行插件类型检查、构建检查和 `npm run verify`，保留失败与修复记录，未通过前不宣称可发布。
