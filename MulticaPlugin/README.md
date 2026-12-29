# MulticaPlugin

MulticaPlugin（包名 `dsh-multica-plugin`，当前版本 `0.13.0`）是面向 DeepSeek Harness 的 Multica 核心工作台移植：Workspace、Issue（界面术语“任务”）、Inbox（“收件箱”）、Team，以及 Claude Code、Codex、Antigravity（`agy`）、Kimi（ACP）和 DeepSeek Harness（`dsh --profile multica`）五种受管 Runtime。

> 当前处于实施结果审查前阶段。功能支持和验收状态以本文 Provider 实测矩阵和 OpenSpec `tasks.md` 勾选状态为准；未执行的真实外部模型 smoke 一律标为 `not-tested`，不以 fake 闭环替代真实 smoke 结论。

## 0.13.0 版本说明（0.x MINOR）

### 行为变化：后续运行沿用上次的工作目录

- worktree 模式下，同一任务、同一智能体、同一源仓库的后续运行（手动重试、自动重试、追加要求、要求修改、再次执行、提及唤起）默认在上一次的受管 worktree 与分支里继续，未提交的改动和新文件都保留。旧版本以上一个 worktree 的 HEAD 另开目录，未提交的改动会丢。
- 其他智能体与小队委派成员使用各自的目录。原目录执行方式不变。
- 重试和“立即执行”旁可勾选**从头开始**：基于源仓库已提交内容新建目录，旧目录保留。它与“全新会话重试”互相独立。
- 应沿用的目录丢失时运行以 `workdir_missing` 失败，不会悄悄新建空目录。
- 共用目录的运行一次只执行一个，排队时界面写明原因；上一个进程未确认退出时保持排队，可从头开始绕过。

### 审查闭环

- **查看改动**：待审任务详情和运行记录里可打开改动文件列表与逐文件 diff，范围是相对该工作目录首次基线的累计改动（含已提交、未提交、未跟踪）。上限 500 个文件、单文件 256 KiB 或 2000 行；原目录执行和已删除的目录无法查看。
- **通过 / 要求修改**：“通过”只把任务标为完成，不合并、不推送、不删目录。“要求修改”写一条任务评论，以同一智能体、会话和目录排入后续运行并把任务置回进行中；会话无法续接时会提示改用新会话。批注点在 diff 行上，攒成一批一次发送，发送前只保存在内存里，刷新页面即丢失。
- **追加要求**：运行记录里可“排到下一轮”；支持且正在运行时另有“立即引导”。排队项可撤回；来源运行最终失败或取消时不会自动执行，可“重新发送”。
- **再次执行**：“立即执行”会附带上一次成功交付之后你发表的评论（最多约 8000 字，超出保留最新）。
- 改动读取只认源仓库里登记的 worktree git 目录，并关闭外部 diff、textconv 和 fsmonitor；被改写过 `.git` 指针的目录按不可读处理。仓库自身配置的 clean/smudge filter（如 Git LFS）照常运行。
- 模型工具与 Bridge 协议没有新增动作；`multica_run steer` 生成的后续运行触发类型由 `comment` 改为 `follow_up`。
- 验收：`npm run test:e2e:review`（真实 DSH Web + Chrome + 假 Claude CLI，不调用模型）。

### 找到需要处理的工作

- 任务列表默认分为“需要你”（待审、阻塞、最近一次运行失败且未完结）、“进行中”（有排队或运行中的运行）、“其他”和默认折叠的“已完结”。分组与计数覆盖全部匹配任务，不只当前页；可关闭分组，按工作区记忆。
- 列表行在运行中显示耗时和最近一次工具调用，完成后显示改动文件数与增删行。
- 顶栏的运行时状态同时显示运行中与排队数量，展开可打开任务、查看记录或停止运行。
- `⌘K` / `Ctrl+K` 快速打开任务、智能体、小队和页面，`C` 新建任务。只在焦点位于工作台内时生效，输入框、下拉、菜单和弹窗里不触发，输入法组合期间忽略。

### 评论唤起负责人

- 负责人是智能体且评论没有提及任何智能体时，评论框提供“唤起”开关，**默认关闭**（回复智能体评论时同样关闭）。提及智能体照旧唤起。
- 打开开关提交后排入一次运行（触发类型 `comment_wake`），沿用同一工作目录和会话；智能体正忙时排在当前运行之后。**待审任务会回到进行中。**
- 任务已完结或阻塞、负责人已归档时评论照常保存并说明原因；需要自主写入或原目录授权时先弹确认框。
- 提及智能体时，若任务已完结或阻塞会在提交前说明不会启动运行；该智能体已在运行时会提示评论未送入那次运行。

### 任务详情与操作收敛

- 详情页按处理顺序排列：标题与状态、审查与执行日志、描述、活动与评论；属性、子任务、阻塞、附件和订阅在宽屏进右侧栏。
- 描述默认只读，点“编辑”后修改；界面不再显示内部修订号。
- **位置变化**：删除任务、智能体的复制与归档、收件箱的批量操作与通知设置移入“更多”菜单。

### 工作目录清理

- 团队 → 运行时页的“工作目录”列出插件管理的 worktree：任务、智能体、分支、大小、最后使用时间和是否有未提交改动。大小在限时内统计不完时显示为未知。
- 删除需确认；有未提交改动或无法判断时需明确选择丢弃。正被排队或运行中的运行使用、或上一个进程未确认退出的目录不能删。只能删本工作区记录过、且位于插件受管根下的目录；分支和运行记录保留。
- 删除后该任务的下一次运行需要勾选“从头开始”；删除对话用过的目录后，该对话无法继续，需开始新对话。
- 子模块里有内容、或索引里有 `assume-unchanged` / `skip-worktree` 标记时，状态显示为“改动无法确定”，需明确选择丢弃才能删除。

### 多个 DSH 实例

- 运行记录认领它的 Host 进程。启动恢复和周期复查（15 秒）只结算归属进程已确认退出的运行，第二个实例启动不再把第一个实例正在执行的运行判为失败。
- 停止另一个实例的运行会返回 `run_owned_elsewhere`。并发上限仍按共享数据库里的活跃运行计数。
- **升级时请先退出所有加载本插件的 DSH**：旧版本认领的运行没有归属记录，会在新版本启动时按旧规则结算。

### 数据与回滚

- 迁移 `0007_run_continuity.sql` 只新增列和一张 `host_instances` 表，升级前自动备份数据库；旧 worktree 记录的源仓库在启动时回填，链路不完整的保持为空。
- 回滚到旧版本前先停止所有运行、取消排队的追加要求。回滚后后续运行恢复为每次新建目录。

## 0.12.0 版本说明（0.x MINOR）

- 团队「智能体 / 运行时」详情与对话弹窗的对话界面改由 SimpleChat 呈现（仓库 `libs/simplechat/` 的 vendor 构建，以自有标签 `multica-agent-chat` 注册）。对话仍由本机智能体经 Host 执行，不需要也不展示 Base URL、API Key、Model 等配置；`chat.*` 接口、数据库与模型工具不变。
- 界面变化：最近会话从浮层改为面板内的会话抽屉；「新对话」「最近会话」为图标按钮；面板标题显示当前会话标题。
- 智能体回复中的远程图片不会自动加载，图片语法按文字显示（旧版显示 alt 文字）。
- 弹窗的 Tab 循环现在能进入 Shadow DOM 内的控件（公共库 `libs/ui/focus.ts`）。

## 0.11.1 版本说明（PATCH）

- 弹窗焦点、按钮、下拉、分段控件、提示条、空状态与样式注入改用仓库公共代码 `libs/`，外观与功能不变。
- 弹窗在输入法组合中按 Escape 不再关闭。

## 0.11.0 版本说明（0.x MINOR）

- **工作目录“自动”策略**：智能体新增“自动”并作为默认值。创建 Run 时按实际生效目录判断：有提交且该目录受 Git 跟踪时用独立 worktree；不在仓库内、仓库尚无提交或子目录未被提交时用原目录。目录处于 `.git` 之下但 Git 不可用或报错时返回 `workdir_detection_failed`，不建 Run；目录不存在返回 `local_directory_required`。重试、追加指导沿用原 Run 的方式，同一对话沿用首次准备过的方式（中途 `git init` 后需新开对话）。
- **默认开启原目录执行（默认安全开关变化）**：`allowInPlace` 默认由 `false` 改为 `true`；配置中显式写了 `false` 的仍然生效。界面发起的原目录执行仍逐次确认，分派、评论触发、小队委派等无人确认的派发仍返回 `in_place_confirmation_required`。
- **需要注意**：原目录执行直接修改原文件，插件不备份、不生成改动摘要，重要目录请先自行备份。worktree 只包含已提交内容，看不到未提交的改动。模型工具 `multica_run` 的 `inPlaceAuthorized` 参数由调用方模型填写，插件不会为它另外弹窗；不希望模型能发起原目录执行时，设置 `allowInPlace: false`。
- **数据迁移**：`0006_agent_workdir_auto.sql` 把现有固定为“原目录”的智能体（含已归档）改为“自动”，固定 worktree 的智能体和历史 Run 不变；升级前自动备份数据库。回滚到旧版本时，已迁移的智能体表现为 worktree，不会写原目录。
- **兼容性**：`multica_team` 的 `workdirMode` 新增枚举值 `auto`；`engines.dsh` 与依赖不变。

## 0.10.0 版本说明（0.x MINOR）

- **圆角分级**：新增 `--multica-radius-sm: 4px`。按钮、输入框、下拉、搜索框、分段控件外框、弹窗、浮层、提示条、独立卡片与对话气泡用 8px；圆角容器内的嵌套项（菜单项、多选项、分段选项、模型/多选标签、看板卡片、Markdown 代码块、对话线程项）用 4px；贴边结构（顶栏、侧栏、分栏、团队/收件箱整行列表项、详情内嵌对话面板、窄屏全屏弹窗）用直角；胶囊与圆形只用于状态标记、计数角标、状态点与加载指示。顶栏运行时状态与“最新运行”不再使用胶囊。
- **移除顶栏“关于 Multica”按钮与弹窗**。按 `LICENSE` 第 1(b) 条保留归属信息：版权行改为常驻显示在「团队 → 成员」页面底部。
- **团队页**：智能体详情的对话区移到操作按钮之后、配置属性之前；运行时详情的绑定智能体与对话区移到可用性之后、协议与模型目录之前。运行记录摘要最多两行，来源显示为“直接对话”或任务编号（`run.list` 新增可选只读字段 `issueIdentifier`）。小队成员显示运行时名称与模型，不再显示 UUID；智能体列表显示 Provider 显示名；侧栏搜索与可用性过滤改为上下两行，不再截断占位文字。
- **小队委派可用化**：小队负责人运行启动时，Host 自动在 Agent 指令后附加小队名称、未归档成员（名称、agentId、说明）、任务编号和委派命令；存储的 `runs.prompt` 不变，被委派成员、单智能体运行与直接对话不附加。插件启动时在 `<stateDir>/bin/` 生成 `dsh-multica-bridge` 启动脚本（Windows 为 `.cmd`），以当前 Node 可执行文件运行包内 `lib/bridge-cli.js`，不依赖 PATH。小队详情在负责人为默认权限模式时提示运行时可能拒绝委派命令；不会自动放宽权限。
- **全站对齐**：新增 `--multica-page-inset`（宽/中 20px、窄/紧凑 12px）。页标题、标签栏、列表工具、整行文字、详情标题、分区标题、内嵌对话面板内文与输入框按所在容器对齐；同一行按钮、下拉、输入框统一 32px（窄屏 40px）；复选框统一 16px；弹窗标题、正文与页脚共用内边距；修复新建任务关系字段标签夹在搜索框与下拉之间、智能体弹窗模型列低 14px、窄屏弹窗正文缩进 12px、375px 转录弹窗标题被挤成三行、遮罩超出视口 32px 等问题。入库检查：`npm run test:e2e:alignment`（1280/640/375 实测坐标，容差 1px，不调用模型）。
- **真实 Kimi 验证**：新增 `npm run smoke:kimi:team`，在隔离 `DSH_HOME` 中用真实 DSH Host 与真实 Kimi CLI 运行运行时、智能体、小队用例，模型为 `kimi-code/k3.2-flash`（本机 Kimi CLI 显示名 “K3.2 Flash”）、推理等级 `low`。需要 `MULTICA_RUN_REAL_AGENT_SMOKE=1` 与 `--authorize`；报告见 `docs/multica-kimi-team-test-report.md`。
- **兼容性**：仍为 0.x MINOR 兼容扩展，无数据库迁移，无配置项新增，`multica_*` 模型工具与 Bridge 协议不变。`engines.dsh` 保持 `>=0.3.0-rc.5 <0.4.0-0`；若本机 DSH 已升级到范围之外，测试 harness 仅在临时隔离 profile 中对该精确版本执行 `allow-version --accept-risk`，不改用户 profile。

## 0.9.0 版本说明（0.x MINOR）

- 新增用户可见能力：团队「智能体详情」内嵌对话与大尺寸对话弹窗、运行时详情按绑定 Agent 直接对话与预填 `runtimeId` 新建 Agent；抽出通用 `Modal`/`ConfirmDialog`/`Popover`、`ChatView`/`ChatComposer`/`AgentChatPanel` 以及表单/布局/列表公共组件并在全站复用；统一间距、布局、边框、下拉箭头与状态徽标/优先级对比度（抽样普通文本 ≥4.5:1）。
- 下拉选择（`Select`）全站收口：所有单选下拉（含任务详情优先级原裸 `<select>`）统一走共享 `Select` 的原生内核 + 定制 `chevron-down` 安全区，消除 `density="compact"` 特异性失效死声明并清理迁移后遗留的 `> label > select` 等死选择器；桌面 `default` 32px/14px、`compact` 28px/14px，`narrow`/`compact` 布局 40px/16px，粗指针触控 ≥44px；统一禁用（控制容器 0.48 同步变淡文字/边框/箭头）、错误边框与 option 配色（深色焦点环 fallback 对比 ≥3:1）；顶栏 Workspace/语言、Issues/Inbox 过滤（支持换行不横向裁切）、Agents 工具、属性栏「文字 label + 图标 prefix」同构四项、评论提及与新建任务/Agent/Squad 表单间距和左对齐全部对齐同排控件。
- 兼容性：本次为 0.x MINOR 兼容扩展，**无对外 breaking change**；`multica_*` 模型工具集合与参数、Issue/Run 协议、数据表结构与既有 Workdir/Bridge 行为兼容范围保持不变（Chat 复用既有 `runs` 表，无数据库迁移）。`engines.dsh` 保持 `>=0.3.0-rc.5 <0.4.0-0`。
- 唯一回滚前置条件：回滚到 `0.9.0` 之前的版本前，须先取消所有 `trigger_type='chat'` 的 `queued`/`dispatched`/`running` Run 并确认进入终态（见下文「团队智能体与运行时详情直接对话」末条）。

## 已验证的核心功能

当前已在真实 DSH Web + Chrome、真实 Electron Desktop（隔离 `DSH_HOME` 与临时 user-data-dir）以及 Node Host/Supervisor 中验证：

- Bundle 干净安装到全新 `multica-dev` profile（独立临时 `DSH_HOME`）、主面板与 DSH 侧栏入口、返回对话、Host 重启和应用重启恢复。
- 顶部一级导航（`收件箱 / 任务 / 团队`，英文 `Inbox / Issues / Team`）取代插件内部一级侧栏；顶栏以 Workspace 下拉与新建入口、Runtime 状态、三态语言选择和“返回 DSH 对话”为主，不显示重复的品牌标题、图标或“关于”入口。DSH 侧栏保留 Multica 产品入口，版权/归属信息常驻显示在「团队 → 成员」页面底部。全局 footer 已移除。1280px 单行、窄屏换行、375px 单列布局无页面横向溢出。
- MyCreator 风格三层设计令牌（`--dsw-alias-*`（含 fallback）→ `--multica-*` → 组件令牌）与共享 Button、Select、Badge、Notice、EmptyState、Modal、SVG 图标状态；样式按区域放在 `src/client/styles/*.css`，构建时按文件名顺序拼接注入，Select 支持 compact 密度和错误关联，Modal 统一 body/footer、busy 关闭门禁、嵌套 Escape 与焦点归还。深浅主题切换即时生效（桌面实测插件背景 `rgb(255,255,255)` ↔ `rgb(21,21,23)`）。
- 默认 Workspace、本地 owner、独立计数器、切换与偏好隔离；Issue 创建、列表/看板、组合过滤、详情属性、Markdown 描述/评论/回复、父子关系、blocker、附件和确认删除。任务列表的可用面板宽度达到 720px 时展示“标题 / 状态 / 优先级 / 负责人 / 最新运行”五列表格；不足 720px 时展示可换行的紧凑行，仍可改状态、打开任务或最新运行，无需横向滚动。latestRun 由当前页 Issue IDs 的批量 SQL 投影提供，旧 DTO 缺少字段时明确显示状态未知而非“从未运行”。
- 创建与分派完整消费 `IssueMutationResult.runOutcome`：未分配、queued、coalesced、blocked/unavailable 及 reason 均有可见反馈；连续创建保留上一条 identifier/runId，手动执行使用当前标题与描述，权限确认通过统一 Modal，重复分派直接打开既有 Run。
- Inbox 按 Issue 聚合、打开即读、归档/恢复、Snooze/恢复、批量操作、撤销、通知偏好与键盘 triage；基于 `nextCursor` 的加载更多支持 50+ 项跨页连续选择、后续页失败重试和事件刷新去重。通知偏好在统一 Modal 内提供加载/保存错误与逐项回滚重试；“完成并归档”由 Host 在单事务内更新 Issue 与通知，并通过 `issue_done_archive` undo 联合恢复，revision 冲突不会覆盖后续独立修改。活动流类型标签已本地化（如“分派运行 / Run queued”、“状态变更 / Status changed”）。
- 真实 DSH Web（`npm run test:e2e:p8`）在 `zh-CN/light`、`zh-CN/dark`、`en/light`、`en/dark` 四组组合下完成 Workspace → Issue → Team 表单经 ModelPicker 选模型与推理等级（Kimi）/DeepSeek 完整 `provider/model` → Run 工具事件与模型快照 → Agent 自动评论 + 用户评论 → Inbox 闭环，并验证弹窗几何、顶部导航、历史 ToolView 渲染、页面 reload 与 Host 进程重启后不新增重复 Run。
- 真实 Electron Desktop（`npm run test:e2e:desktop`）完成插件安装 UI、启用、中英文 × 深浅主题切换、Issue 分派 → Run → 评论 → Inbox、转录弹窗和桌面 App 重启持久化。
- 五类 fake CLI（`claude`/`codex`/`agy`/`kimi`/`dsh`）经真实 `ProviderRegistry`、`RuntimeService`、`AgentSupervisor`、`RunScheduler`、`RunService` 并行执行 Issue Run，各自模型/effort 快照、工具事件与评论归属正确；单 Provider 崩溃与模型目录失败相互隔离。
- 默认测试进程哨兵审计（`npm run test:process-audit`）：在 PATH 最前放置 `agy/claude/codex/kimi/dsh` 哨兵可执行文件跑完整默认测试，217+ 测试全过且哨兵执行次数为 0、profile 安装次数为 0。
- `node --test test/inbox-pagination.test.ts test/inbox-triage.test.ts`：覆盖 50+ 通知分页与失败重试、跨页键盘 triage、通知偏好回滚、完成归档事务/幂等、联合撤销、revision 冲突和旧 undo 兼容。
- `npm run test:e2e:inbox-polish`：使用隔离 DSH_HOME、真实 Host/SQLite 和 55 个真实通知验证分页、跨页键盘 triage、完成归档/联合撤销、偏好失败恢复与联合 outbox；只注入指定偏好读写失败，不调用外部模型。
- 280 组严格视觉矩阵（14 种页面/弹层场景 × 深浅主题 × 中英文 × 375/520/640/900/1280px）通过：`runVisualCheck({ requireMatrixPass: true })` 的 failures 为空，覆盖插件根节点边界、五列/筛选几何、长表单 footer、多选 popover、嵌套确认、对比度与键盘导航。视觉脚本通过 DSH 自身侧栏开关收起宿主浮层；双语浏览器检查确认同页切换无 reload，技术 ID 与用户内容不被翻译。

### 本轮硬化与一致性边界

- Host 在删除 Issue 的同一事务内清理工作目录记录，提交后清理附件和 worktree；受管 Provider 在保存与启动时过滤提权参数，DSH 探测、模型发现、安装与执行使用同一可执行路径。子进程 stdin 错误只终止对应 Run。释放时先停止新认领，再清理桥接、路由与数据库；事件发件箱和 RunEvent 按保留阈值实际清理。
- 持久化与临时秘密覆盖使用同一真源，模型目录按字段合并且超时取消发现进程。Run 终态在事务内条件递增 revision，排队和重试都检查 Issue 终态；重试先验证旧进程树已停止，API 重试携带 requestId 并在事务内幂等返回。客户端重试按钮在请求期间禁用。
- UI intent 在工作台挂载前排队，应用去重与 ack 重试分离，停止后丢弃在途响应。Workspace 列表就绪后再解析目标，切换失败显示原因并保留当前 Workspace。打开 Run 通过显式组件状态传递，已挂载详情也能打开转录，不写入 `multica.run.intent.*` 本地存储。
- 事件拉取支持取消、代际隔离、无快照回滚和隐藏页降频。网络失败与非 JSON 响应映射为可重试的 Host 不可用错误；已知错误码有本地化恢复提示，未知错误只回退到经脱敏的 Host 消息。Workspace slug 冲突使用 `workspace_slug_conflict` 和冲突 slug 字段。Markdown 外链以 `noopener noreferrer` 打开，远程图片不自动加载。
- Issue 创建成功但 blocker 关联失败时锁定已创建表单，只重试关联，不重复创建或派发。父任务和 blocker 候选支持服务端查询，长列表可继续加载；详情切换清除回复与 blocker 草稿，写操作失败可见，附件可重复选择同一文件。看板和评论作者复用负责人姓名。
- Inbox 撤销恢复选中与详情，通知偏好、类型、筛选与正文完整本地化，未读可感知，移除行后键盘焦点连续。Team 编辑会话按对象隔离，危险确认在弹窗内显示失败，归档负责人不可提交，Agent 列表失败有重试且禁止空表单提交；持久化开关尊重现有配置，仅切换开关也会保存环境设置。Runtime 安装每次结束都要求重新确认。转录按真实行高计算虚拟窗口。
- 样式使用宿主 alias → Multica 语义令牌 → 组件令牌。主操作为纯色，圆角按 8px 控件 / 4px 嵌套项 / 直角贴边结构分级，胶囊只用于状态与计数；无装饰性渐变、彩色侧边条或 Unicode 图标。次要文字不低于 12px，浮层阴影有纵向偏移，窄布局由容器 `data-layout` 驱动，粗指针图标按钮保持 44px 方形。视觉矩阵仍为 14 个场景 × 2 主题 × 2 语言 × 5 宽度，共 280 组。

### 通用 UI / Chat 公共组件与复用位置

- 基础与反馈：`Button`（`sm/md/lg` 尺寸）、`Select`（原生单选 + 定制 chevron，显式 `label htmlFor`、hint/error 关联）、`Badge`（neutral/info/success/warning/danger 浅底状态色）、`Notice`（零垂直外边距）、`EmptyState`、单源 `UiIcon`（含向下 `chevron-down` 与五档优先级图标）。
- `Select` 单选下拉公共契约（全站所有业务单选下拉唯一出口，不保留绕过共享组件的业务裸 `<select>`）：
  - 原生内核与 DOM：`Select` 保留原生 `<select>`、原生键盘方向键/首字母检索/读屏语义与自动化 `selectOption()`，**不渲染自制 `role="listbox"` 弹层**；`<select>` 设置 `appearance: none`，右侧放兄弟 `UiIcon name="chevron-down"`（14px、`pointer-events: none`），文字区以 `text-overflow: ellipsis` 省略并预留右侧安全区，不与箭头重叠。外层恒为 `<div class="multica-field multica-select-field multica-select-field-${density}">`（含无 `label` 场景），内层 `<span class="multica-select-control">`（`position: relative`，**不设 `overflow: hidden`**，不裁 `:focus-visible` 焦点环）包裹 `<select>` 与 chevron；`hint`/`error` 渲染为包装内的 `<div class="multica-field-hint">` / `<div class="multica-field-error">`，`aria-describedby`、`aria-invalid` 与 `label htmlFor` 关联都留在 `<select>` 上，不产生嵌套 `<label>`。
  - Props（全部向后兼容）：`label?: ReactNode`、`hideLabel?: boolean`、`options?: SelectOption[]`、`hint?: ReactNode`、`error?: ReactNode`、`children?: ReactNode`、`density?: 'default' | 'compact'`（默认 `'default'`）、`fieldClassName?: string`（加到外层 `<div>`，供容器宽度或 grid 占位使用）、`prefix?: ReactNode`（渲染在 `.multica-select-prefix[aria-hidden="true"]` 内，作框内左侧装饰图标，仅放图标如 `StatusGlyph` 或 `<PriorityIndicator showLabel={false} />`，避免与框内文字重复表达同一值；传入时给 `<select>` 加 `multica-select-has-prefix` 预留左 padding）。`className` **仍合并到 `<select>` 元素上**（而非外层 `<div>`），以保持 `.multica-workspace`、`.multica-language-select` 等测试与脚本定位兼容；其余原生 `SelectHTMLAttributes`（含 `required`）原样透传到 `<select>`，label 不单独加 `*` 星号（与 `TextField` 一致）。不新增平行 `size` prop，密度单轨使用 `density`。
  - 高度与字号档位（由 `height` + `padding-block: 0` 精确达成，不靠 `min-height` 压行高）：桌面非粗指针下 `default` 为 **32px**（`--multica-control-h`，padding `0 32px 0 12px`）、`compact` 为 **28px**（`--multica-control-h-sm`，padding `0 28px 0 8px`），两档文字均为 **14px**（`--multica-text-sm`，compact 通过高度与水平内边距区分，不缩成 12px）；带 `prefix` 时左 padding 为 `32px`（compact 为 `28px`）。`narrow`/`compact` 布局下各档统一 **40px** 高、**16px** 文字（`--multica-text-base`，与 compact 文本输入一致以避免聚焦缩放）；`@media (pointer: coarse)` 下所有档位 `height`/`min-height` 均为 `--multica-control-h-touch`（**≥44px**）。
  - 状态、配色与场景分工：颜色只引用 `--multica-*` 令牌。普通语境为 `--multica-input-border` / `--multica-input-bg`，顶栏 `.multica-header` 内 Workspace 与语言下拉统一为 `--multica-button-border` / `--multica-button-bg`、hover `--multica-button-bg-hover`、字重 400；禁用由 `.multica-select-control:has(> select:disabled)` 统一 `opacity: 0.48`（文字、边框与 chevron 同步变淡，`<select>` 不再叠第二层 opacity）加 `cursor: not-allowed`；`[aria-invalid="true"]` 使用 `--multica-danger` 边框；`.multica-select option` 使用 `--multica-text` / `--multica-input-bg` 并继承 `color-scheme`。场景分工：顶栏、Issues/Inbox 过滤、Agents 可用性、表单、属性栏与 `ModelPicker` 推理档位使用 `default` 档；`compact` 档用于表格行内 `StatusSelect`（配外侧 `StatusGlyph`）与评论 `@` 提及等紧凑内联场景；Issue 详情属性栏的状态与优先级用「文字 `label` + 图标 `prefix`」同构结构。
- 弹窗与浮层：增强 `Modal`（`size: confirm/default/wide/full`、`bodyLayout: scroll/fixed`、`description`、`headerExtra`、`initialFocusRef`，继续导出 `useModalOwner`/`focusNextModalControl` 并共享唯一 `modalStack`）用于工作区、Team 表单、转录、运行记录和偏好弹窗；`ConfirmDialog`（失败/返回 false 留窗、busy 门禁、默认聚焦取消）用于任务删除、归档、批量归档、停止运行和权限确认；`Popover`（portal、owner、视口夹紧翻转、外点/Escape、menu 键盘）被 `MultiSelect`、`ModelPicker` 和 Inbox Snooze 复用。
- 表单、布局与列表：`FormField`、`TextField`、`TextAreaField`、`SearchInput`、`SegmentedControl`、`PageHeader`、`Section`/`PropertyGrid`、`MasterDetail`/`SelectableList`、`PriorityIndicator` 已迁移到 Workspace 创建、任务列表/详情/看板、Inbox、Team 四分区、Squad 与运行时绑定智能体列表。优先级以图标+文字表达，胶囊只承载状态或计数。

### 团队智能体与运行时详情直接对话

- 智能体详情在属性区下方挂载内嵌 `AgentChatPanel`，可切换「新对话」「最近会话」或打开大尺寸固定正文对话 Modal。内嵌与 Modal 由同一组件实例管理 `conversationId`，未发送草稿存内存 zustand（key 为 `workspaceId:conversationId`），消息由 React Query 管理，因此切换挂载不丢草稿和消息，也不重复挂载两份输入框 DOM。首轮发送前不会在后端产生空会话。
- 运行时详情列出绑定到该 Runtime 的智能体，默认选中首个未归档智能体；只有已归档智能体时展示归档只读历史并保留新建入口，完全无绑定时展示空态与新建按钮。新建直接挂载既有 `ManualCreateAgentPage`（自身已带 Modal），通过 `defaultRuntimeId` 预填该 Runtime，不创建隐式 Agent。
- 对话绑定真实 `agentId` 和 `runtimeId`，以 `runs.issue_id=NULL`、`trigger_type='chat'`、`trigger_id=conversationId` 持久化，无需数据库迁移。Host 提供 `chat.send`/`chat.history`/`chat.threads`（仅插件 UI HTTP action，不加入 `multica_*` 模型工具枚举）。会话首轮绑定 Agent/Runtime，换目标复用同一 `conversationId` 会被拒绝。
- 权限与队列：`in_place`（固定选择或“自动”策略在非 Git 目录选中）要求全局 `allowInPlace`（默认 `true`）且每轮执行前先弹确认（全局 `allowInPlace=false` 时后端返回 `in_place_disabled`，界面直接提示开启 `allowInPlace` 或改用 `worktree`，不弹无效的单次确认框；`allowInPlace=true` 但未确认时返回 `in_place_confirmation_required` 才弹确认框），后端无授权预检不写 Run、不占幂等键；`isolated-autonomous` 在宿主未全局放开时确认一次。网络结果未知的「重试」沿用同一 `requestId`，失败轮「重新发送」以原用户文本排入队尾且不清输入框草稿。离线 Runtime 允许入队并提示排队，queued 轮和 running 轮可分别取消/停止；归档智能体只读历史并可恢复。
- 执行连续性：同会话 FIFO 串行、同会话最多一个活跃轮；认领时按最新可用 `provider_session_id` 与运行时 `resume` 能力解析续跑，不支持时降级新会话并显示 `fresh-fallback` 提示。历史 `process_cleanup_confirmed=0` 在进程检查确认死亡前阻止下一轮启动。worktree 会话后续轮复用首轮 worktree 并重新校验 `stateDir/worktrees` 边界，保留未提交修改；`diff_summary` 是相对首轮基准的会话累计变更（Chat 面板不将其显示成单轮增量）。无 Issue Run 不写 Issue 评论/活动/状态或失败 Inbox，不启动 Issue Bridge；Chat 不自动重试。
- 数据刷新与消息展示：Chat hooks 复用 Shell 唯一全局事件源，按 `run.*` outbox 失效 `['runs']` 根查询缓存，不创建 per-run EventSource 或 `events.pull` 轮询器。`chat.history` 每轮默认最多 500 条事件并提供 `omittedEvents`，可在界面「加载完整过程」按需分页补齐。delta+final 去重与工具 `callId` 配对由插件的 `chat-model.ts` 完成；呈现（思考与工具折叠、Markdown、底部跟随/回到底部、输入法组合保护）由 SimpleChat 外部后端模式完成，适配层是 `ui/SimpleChatSurface.tsx` 与 `app/chat-state.ts`。更新 SimpleChat：在其仓库执行 `yarn build:min --copy-to ../SimpleDSHPlugins/libs/simplechat` 后重建本插件；`npm run check:vendor` 校验产物与记录的 SHA-256 一致。
- **回滚前置要求**：回滚到不含本变更的旧版本前，必须先取消所有 `trigger_type='chat'` 的 `queued`/`dispatched`/`running` Run 并确认进入终态（清理未确认时也要确认子进程已退出），否则旧版 `finalize` 会在无 Issue Run 上触发 `issue_not_found`。详见 OpenSpec 变更的 `Migration Plan`。

复现命令：
- `npm run test:e2e:p8`：自管理隔离 `DSH_HOME`、全新 `multica-dev` profile 安装、五个 fake CLI 的完整 Web 闭环、ToolView 与 Host 重启验收。
- `npm run test:e2e:host-run`：自管理隔离 `DSH_HOME` 的单 Provider fake CLI Host Run、Inbox triage 和重启持久化验收。
- `npm run test:e2e:chat`：自管理隔离 `DSH_HOME` 的真实 DSH Host + fake Claude CLI 直接对话闭环，验证 `chat.send`/`chat.history`/`chat.threads`、跨轮 resume、会话 FIFO、queued 取消以及无 Issue 评论/活动/Inbox 污染。
- `npm run test:e2e:issue-execution`：真实 Host + fake CLI 验证自动 queued/running/completed、latestRun 五列、未分配后分派、手动 coalesced、blocker/终态拒绝和离线恢复；以 release-file 控制完成时机，全程不调用真实外部模型。
- `npm run test:e2e:team-polish`：使用隔离 DSH_HOME、预置在线 Runtime 和带 low/high 的模型目录，验证 Agent Modal 创建/编辑、推理等级持久化、未保存取消/放弃、归档取消/确认/恢复、三人 Squad 编组与成员/leader 调整，以及 Members 本机指引跳转；通过真实 Host 查询核对数据，不调用外部模型或安装 Runtime。
- `npm run test:e2e:workspace`：使用隔离 DSH_HOME 验证 fresh `default`、旧内置默认重启升级、UI 创建与切换失败单次创建、仅重试切换、返回 default 和 reload 持久化；通过 Host 与 SQLite 核对 ID/slug、owner、独立计数器和通知偏好，不调用外部模型。
- `npm run test:e2e:alignment`：隔离 DSH Web + Chrome + 固定 API fixture，在 1280/640/375 三档实测页面与弹窗控件坐标（左右基线、同行等高、并排字段顶缘、复选框尺寸、遮罩边界、窄屏转录标题行数），结果写 `.cache/e2e/alignment/alignment.json`，不调用模型。
- `MULTICA_RUN_REAL_AGENT_SMOKE=1 npm run smoke:kimi:team -- --authorize`：真实 DSH Host + 真实 Kimi CLI 的团队用例，结果写 `.cache/e2e/kimi-team/result.json`；消耗账户额度。
- `npm run test:e2e:workbench`：在隔离 DSH Web + Chrome 中运行交互矩阵（`scripts/visual-check.mjs --interactions`），覆盖既有焦点/主操作/Runtime 状态检查、打磨专项（Modal inset、归档失败重试、Inbox 未选中布局、related-link 边框等）以及 `polish-complete-matrix`（20 组深浅主题 × 中英文 × 375/520/640/900/1280px × 每组 8 场景）。报告写入 `.cache/e2e/visual/visual-interactions.json`，失败截图写入同目录；全量 14 场景视觉截图矩阵可另调 `runVisualCheck({ requireMatrixPass: true })`。
- `npm run test:e2e:desktop`：自管理隔离桌面 Electron 的插件安装与 P8 闭环验收。
- `npm run test:process-audit`：默认测试进程哨兵审计。
- `npm run test:e2e:runs`：运行转录弹窗与 1280/375 布局验收脚本；默认自启隔离 DSH harness（新构建进临时 bundle），也可通过外部显式传入 `DSH_WEB_URL` 指向已运行实例。
- `npm run test:e2e`、`test:e2e:issues`、`test:e2e:inbox` 是历史脚本，需外部显式提供 `DSH_WEB_URL`，部分旧一级侧栏选择器尚未按 P8 顶部导航重跑基线，本轮未将其作为验收证据。

### 通知默认行为

默认开启评论、提及、分派、关键属性、blocker 解除和未恢复 Run 失败通知；普通状态变化默认关闭。自己的动作不通知自己，直接提及不受普通评论开关影响。Snooze 期间更新累积但不计入未读角标，重要提及、分派和失败可提前唤醒；打开通知只标记当前项已读，不自动归档 Issue。

### Team、Squad 与权限

Members 首版只显示当前 Workspace 的本地 owner，没有邀请、远端成员或多人 presence。Agent 支持创建、编辑、复制、归档和恢复；离线 Runtime 可以保存配置，但 Run 不会转投其他 Provider。新建/编辑 Agent 使用保留列表背景的统一 Modal，未保存关闭与归档使用嵌套确认弹窗，保存失败保留 dirty 输入和脱敏错误。推理等级具有可见标签及未选模型、目录不可用、不支持等级和跟随默认的解释；切换 Runtime 会清空旧模型与推理等级，切换模型时会清理新模型不支持的推理等级。自定义 argv 中的托管协议参数会被过滤（例如 Kimi 的 `acp`/`--model`/`--prompt`，DSH 的 `--profile`/`--stdio`/`--model`）。环境变量只显示键名与遮蔽状态。

Squad 由本机 Agent 组成，创建/编辑使用统一 Modal 与 MultiSelect，支持搜索、全选/清空、已选计数和 1–64 名成员；leader 独立单选并固定计入成员，普通成员切换不会影响其他成员，归档 Agent 不可新增。Issue 始终保留 Squad 负责人，实际执行 Run 固定从 leader 创建。leader 归档或 Runtime 不在线时阻止新自动启动，不静默换 leader。leader 可通过 Run-scoped bridge 委派同 Squad 的活跃成员；每个请求创建独立 Run，所有评论、活动和结果都回到原 Issue。

Members 提供本机配置指引：准备受支持 CLI → Runtimes 检测/修复 → Agents 创建绑定 → 任务分派，并展示真实 Runtime 状态与分区跳转。当前版本不支持其他机器注册或连接 Runtime，没有远程地址、token、邀请或在线状态。

权限模式分为默认 CLI 审批和隔离 worktree 自主写入。自主写入需要配置允许并进入 Run 审计；in-place 默认允许（`allowInPlace`），每次启动、重试都重新确认。智能体工作目录默认“自动”：Git 目录用 worktree，其他目录用 in-place；worktree 不自动 merge 或 push。

### Agent Bridge

受管进程只会获得 `DSH_MULTICA_BRIDGE_SOCKET`、`DSH_MULTICA_BRIDGE_TOKEN`、Run/Agent/Workspace/Issue ID。token 是每次 Run 独立的随机值，Host 仅保存其内存哈希，终态撤销 socket 和 token。macOS/Linux 使用当前用户权限的 Unix socket；Windows 使用当前用户 named pipe。stateDir 过长时使用 `/tmp` 下权限为 `0700` 的短哈希目录，不开放 TCP 端口。

协议仅允许 `issue.comment`、受限的 `issue.status` 和 `squad.delegate`，不包含任意 shell 或通用进程调用。随包构建的 `dsh-multica-bridge <action> <json-payload>` helper 从上述环境读取连接信息；请求采用版本化 JSONL、64KiB 上限和 requestId 幂等，错误响应与日志不回显 token。

## 上游来源与修改

- 上游：<https://github.com/multica-ai/multica>
- 当前基线：`424f961ff6a134ef031f9fdf62e6206bfdcd28db`（`v0.17.2-18-g424f961ff`）。
- 精确功能、入口文件、TypeScript 重写目标和测试对应关系见 `upstream/manifest.json`。
- `upstream/packages/` 保留上游相对路径；`overlays/` 包含 DeepSeek Harness 适配及明确的功能裁剪；Go Server/daemon 能力仅在 `src/host/` 以 TypeScript 重写。
- 所有适配文件都必须保留来源与修改声明。构建不得从 `thirdparty/multica` 动态读取遗漏源码。

## 许可证与分发门禁

本插件包含 Multica 衍生界面与协议实现，完整适用 `LICENSE` 中的 **Multica License**，不是仅使用 Apache License 2.0 的通用文本。

- 发布物必须包含完整 `LICENSE`、`NOTICE`、上游版权与来源说明。
- 保留 Multica 产品名、Logo 及界面中的版权/归属信息，除非另行取得书面 branding waiver。
- 公开托管、商业嵌入或向第三方商业分发前，必须由用户确认已取得所需授权；同步工具检测到许可变化时会阻止直接升级发布。
- `server/ee/` 与 `packages/ee/` 不属于本插件拷贝范围。

## 安装、升级与卸载

CLI 使用独立 Profile，避免影响桌面默认会话：

```bash
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" plugin --profile multica-dev add ./MulticaPlugin
"$DSH" --profile multica-dev --dump-config
"$DSH" --profile multica-dev
```

桌面 App 在“设置 → 插件”中添加同一 Bundle。升级时先执行 `npm run verify` 和 `npm pack --dry-run`，再次执行 `add` 并重启 Host；数据库迁移前会在状态目录创建一致性备份。卸载使用 `dsh plugin --profile multica-dev remove dsh-multica-plugin`。禁用或卸载会停止 active Run 并保留 queued Run 和 SQLite 历史；状态目录不会随包删除，恢复数据前应先备份。

## DSH 兼容性基线

| 能力 | 当前核实结果 |
| --- | --- |
| DSH | 本机 CLI / Desktop 为 `0.3.0-rc.5`；`engines.dsh` 从该实测下界开始 |
| Node / SQLite | Desktop 运行时为 Node `24.22.3`；已用该运行时实际执行 `DatabaseSync` 创建表、写入、读取和关闭 |
| Cordis | `@deepseek-ai/cordis` `4.2.1`，匹配 DSH Tools 的 `~4.2.1` peer 约束 |
| Credentials | `ctx.credentials` 提供 `resolve/describe/set/unset` 与记录级 `readRecord/modifyRecord/deleteRecord`；UI 只读取 configured/writable 等安全字段 |
| Connection | `ctx.connection.fetch.register` 接受精确 `GET/HEAD/POST` 路由和 `buffered/streaming` 请求体；只接受认证 owner Peer，返回**异步** disposer |
| Jobs | `ctx.jobs.start(JobSpec)` 已核实类型；job 名册/输出环是进程内投影，Multica Run 仍以 SQLite 为权威 |
| Client slots | `main` 为 root keyed slot，`tool.call.toolview` 为 session keyed slot；`ctx.layout.selectPanel(null)` 返回当前对话 |

类型与 SQLite 探针位于 `test/api-compatibility.test.ts`。实际 UI/CLI 功能仍需通过后续分阶段验收，不能把类型核实当作功能完成。

## 配置

| 配置 | 默认值 | 行为 |
| --- | --- | --- |
| `stateDir` | `$DSH_HOME/plugins/dsh-multica-plugin/` | SQLite、附件、日志、worktree 和备份的专属状态根 |
| `defaultWorkspaceName` / `defaultIssuePrefix` | `default` / `MUL` | 首次初始化的 Workspace 与 Issue 前缀 |
| `enabledProviders` / `providerPaths` | 五种 CLI（`claude,codex,antigravity,kimi,dsh`）/ `{}` | 只检测指定 CLI；`antigravity` 默认可执行名为 `agy`；路径覆盖必须是不含参数、无前导 `-` 的绝对可执行路径 |
| `dshProfileBundle` | `''` | 可选的 DeepSeek runtime bundle 默认候选；默认空表示绝不提供安装来源。它不会在扫描或启动时自动触发安装，只作为显式确认安装时的缺省候选 |
| `globalMaxConcurrentRuns` / `runtimeMaxConcurrentRuns` / `agentMaxConcurrentRuns` | `6` / `3` / `2` | 全局、新 Runtime 和新 Agent 的并发额度 |
| `allowInPlace` / `isolatedAutonomy` | `true` / `false` | 原目录与隔离自主写入的独立安全开关 |
| `eventPollMs` / `hiddenEventPollMs` | `1000` / `5000` | Host 随事件响应下发给 Client 的活跃/隐藏轮询间隔 |
| `eventBatchLimit` / `runEventMaxBytes` | `200` / `262144` | 事件批次和单 RunEvent 的硬上限 |
| `runtimeProbeIntervalMs` | `120000` | Runtime 定期检测间隔；Team 页可手工立即检测 |
| `runTimeoutMs` | `0` | `0` 不限总时长；大于 0 时超时失败并清理进程树 |
| `processTerminateGraceMs` / `cleanupConfirmMs` | `2000` / `10000` | Provider/进程组停止宽限与清理确认预算 |
| `rawLogRetentionDays` / `locale` | `30` / `followDSH` | 日志保留策略与中英文界面偏好；`locale` 可为 `followDSH`、`zh-CN` 或 `en`（顶栏语言选择也可选“跟随 DSH / 中文 / English”并持久化到本机 localStorage） |

全新状态目录创建名为小写 `default` 的 Workspace，默认 slug 继续为 `multica`。当 `defaultWorkspaceName` 配置为 `default` 时，Host 仅将首条同时匹配旧内置名称 `Multica`、slug `multica` 且 `createdAt=updatedAt` 的未编辑记录规范化为 `default`，并保留其 ID、slug、任务、计数器、草稿和通知偏好；自定义名称与其他 Workspace 不会被重写。新建 Workspace 与默认初始化共用 seed，均包含本地 owner、从 1 开始的独立任务计数器和默认通知偏好（状态变更默认关闭，其余评论、提及、分派、属性及智能体失败通知默认开启）。

秘密环境值不要写入 `cordis.patch.yml`；使用 Agent 编辑页的 DSH credentials 或明确的非持久模式。

## 工作台与快捷键

- 一级区域为顶部导航 Inbox / Issues / Team（中文：收件箱 / 任务 / 团队），DSH 自带侧栏入口保留。选中区域与 Team 二级分区在 localStorage 恢复；深链接 UI intent 仍可用。
- 顶栏控件：Workspace 下拉与新建按钮、三项导航、Runtime 状态、语言三态选择（跟随 DSH / 中文 / English）和次要按钮“返回 DSH 对话”。加载与失败不会显示为 `0/0`；失败入口打开 Team → Runtimes。一级导航用 `ArrowLeft` / `ArrowRight` 切换；Team 页签也支持这两个键及 `Home` / `End`，只有选中页签进入 Tab 顺序。
- 新建 Workspace 使用统一 Modal，仅输入名称并复用 Host `workspace.create` 与 `workspace.switch`；同一表单保留独立 requestId，成功后选中 Host 返回的真实实体并刷新关联查询。若创建成功但切换失败，名称锁定并明确显示部分成功，重试只切换同一实体，不重复创建；关闭后重开会重置表单，已创建实体仍可从下拉选择，关闭不代表 Host 回滚。slug 冲突保留输入并显示具体脱敏错误，名称、ID、slug 与技术内容不翻译。
- 容器宽度响应：`ResizeObserver` 设置 `data-layout="wide|medium|narrow|compact"`；1280/900px 顶栏单行，375/520/640px 窄屏顶栏换为两行，375px 页面单列展示，弹窗最大宽度不超过视口。
- 主题与文字：组件只使用 `--multica-*` 语义色令牌（三层令牌回退到 DSH `--dsw-alias-*`），尊重 `prefers-reduced-motion`。普通正文与控件为 14px，元数据和紧凑表格可用 12px；compact 文本输入和搜索框至少 16px。简单确认框保留四边留白，长表单和转录可全屏；Tab / Shift+Tab 不会穿过最上层弹窗，弹层的 Escape 先关闭选择器并归还焦点。
- 任务描述的未保存草稿不会被后台刷新或无关属性更新覆盖；关闭详情或选择另一任务时可继续编辑或放弃。若描述已被并发修改，保存不会静默覆盖远端内容；可对照已保存文本与草稿，或显式放弃草稿恢复服务端版本。
- ModelPicker：按 provider 分组（无 provider 的模型保持扁平不分组），支持搜索框输入过滤、`ArrowUp`/`ArrowDown` 移动、`Enter` 选中、`Escape` 关闭并归还焦点、点击外部关闭；选中值保留完整模型 ID（Kimi `modelId`、DSH `provider/model`）。模型旁提供“刷新模型目录”触发 `runtime.models` 有界发现；推理等级下拉只列出所选模型实际广告支持的等级。
- Inbox 快捷键：`J/K` 切换、`E` 归档、`H` Snooze、`U` 未读、`Z` 撤销。Archived 可恢复，Snoozed 可提前恢复，窄屏返回保留原列表上下文。Agent 表单离开未保存内容时需确认；环境值只显示遮蔽状态。
- 全局快捷键（焦点在工作台内）：`⌘K` / `Ctrl+K` 快速打开，`C` 新建任务。
- 中英文术语与翻译边界：Issue → “任务”、Run → “运行”、Agent → “智能体”、Runtime → “运行时”、Inbox → “收件箱”；品牌名 Multica、模型 ID、Issue ID（如 `MUL-123`）、命令、路径、工具标识（如 `multica_issue`）和用户标题/评论内容不翻译。语言优先级：用户显式选择 → 插件配置 `locale`（非 `followDSH`）→ DSH active locale → 浏览器语言。所有 UI 文案来自 `ctx.locale` 注册的 `multica` namespace（`locale/zh-CN.json`、`locale/en.json` 键与插值严格一一对应）。

### 模型目录与 Run 模型快照

- 目录发现（`runtime.models`）按 Provider 使用专用协议，不猜测通用 `--models`：
  - Claude：stream-json 控制请求 `list_models`（解析 `resolvedModel`/`value`、`supportedEffortLevels`）。
  - Codex：要求 `--version` ≥ `0.122.0` 后执行 `codex debug models`。
  - Antigravity：`agy models`（解析 `id\tlabel`）。
  - Kimi：短生命周期 `kimi acp` 会话执行 `initialize` + `session/new`（临时目录 cwd，绝不发送 `session/prompt`），解析 `models.availableModels/currentModelId`，并兼容 Kimi ≥0.29 的 `configOptions` model 选项；effort 选项（`thinking`/`thought_level`/`effort`）只在 CLI 版本 ≥ `0.29.0` 时标注到会话当前模型上（不跨模型复制 effort 词汇表）。
  - DeepSeek：`dsh --profile multica --list-models`，保留完整 `id`（`provider/model`）、`label`、`default` 与 `thinking.supported_levels/default_level`。
- 目录结果持久化为 ModelDescriptor 列表并记录 `catalogStatus`（`ready/empty/unavailable/error`）、`updatedAt`、`checkedAt` 和脱敏 `modelError`。刷新失败保留旧目录项与旧 `updatedAt`，不冒充刚刚验证；升级前遗留的纯字符串模型列表标记 `modelCatalogStatus: unavailable`，仍可手工输入模型。目录失败不会阻塞其他 Runtime 的 probe 或 Run。
- Agent 保存 `model` 与 `reasoningEffort`；dispatch/retry/Squad 委派把模型与 effort 复制进 Run 不可变快照（`model_snapshot_source = 'agent'`；历史 Run 为 `'legacy-unknown'`）。Supervisor 只使用 Run 快照而不读取 Agent 最新 model。若目录为 `ready` 但所选模型/effort 已不在目录中，在 spawn/prompt 前以 `failureReason = model_error`、`retryable = false` 失败，不静默换模型。
- 执行前应用与记录：Claude 传 `--model`/`--effort`；Codex `turn/start` 传 `model`/`effort`；Kimi 在 `session/prompt` 前依次 `session/set_model`（完整 `modelId` 原样传递）和 `session/set_config_option`，拒绝、RPC 失败或 `currentValue` 未确认等于请求值都在 prompt 前失败并显示真实原因；DeepSeek 在 execute JSON 帧携带 `model: {provider, id}`（URI decode 后非空）与 `reasoning_effort`，无效模型 ID 在 spawn 前拒绝。Run 终态记录 `effective_model`（Provider 明确返回或唯一非 unknown 用量键）与 `effective_reasoning_effort`，用量按模型归属。

### DeepSeek Runtime profile 前置条件与安全边界

DeepSeek Harness 本身不内置 Multica stdio 协议；必须由隔离的 `multica` DSH profile 加载 Multica runtime bridge bundle（上游为 `@multica-ai/dsh-runtime`，Multica 上游文档注明该 bridge 尚未发布到公共 npm registry）。因此 MulticaPlugin **不默认安装任何东西**：`dshProfileBundle` 默认为 `''`，Host 启动扫描与定时 probe 绝不执行 `dsh plugin ... add`。

- **CLI 与 shim 发现顺序**：显式 `providerPaths.dsh`（绝对路径）→ `PATH` 中的 `dsh` → DSH Desktop 生成的 shim（`DSH Desktop`/`DeepSeek Harness` 应用数据目录下 `host-commands` 与 `cli` 的 generation `bin`）→ macOS `/Applications`（及用户 `~/Applications`）下 `DeepSeek Harness.app` / `DSH Desktop.app` bundle CLI 路径。
- **probe 分类**（`dsh --profile multica --probe`，固定 `--profile multica`）：
  - CLI 缺失 → `status = unavailable`，`executablePath = null`。
  - `multica` profile manifest 未加载 runtime（缺失或仅有 `@deepseek-ai/dsh-base` 骨架）→ `profileVerdict = missing-profile`，`status = unavailable`；**直接返回不启动 `--probe`**（避免 DSH 对缺失 profile 挂起直到超时）。
  - 已有非模板配置/遗留 bridge/依赖但未加载 runtime，或 stderr 命中 bridge/core peer 不兼容拒绝 → `profileVerdict = needs-migration`，`status = unavailable`；提示备份并手工修复，**绝不覆盖**。
  - probe 帧协议版本非 `v=1, runtime="dsh", protocol_version=1` → `profileVerdict = incompatible`，`status = unavailable`。
  - manifest 已加载 runtime 但 `--probe` 超时、非零退出或无帧 → `profileVerdict = unavailable`，`status = offline`（暂时不可用），URL 凭据与秘密脱敏。
  - probe 全程只读取 `<DSH_HOME>/profiles/multica/package.json`，**从不读取或修改默认 profile**（测试在默认 profile `package.json` 位置放置 FIFO 验证永不打开，并用不可改写哨兵文件验证不变）。
- **显式安装门禁**（Host UI action `runtime.installProfile`；UI 仅在 DeepSeek Runtime 非 online 时显示 bundle 输入框、确认复选框与“安装并重新检测”按钮，两者都满足才可点击）：
  - 必须 `confirm: true` 且来源非空；默认 `dshProfileBundle` 仅作为未显式传 bundle 时的候选。
  - 来源校验：只接受明确 npm 包规格或已存在的本地**绝对路径**；拒绝前导 `-`、换行/NUL/控制字符、`;`/`|`/`&`/反引号/`$(`/`<>` 等字符、逗号列表、相对路径、不存在的本地路径及 URL 凭据形态。
  - 拒绝安装到已加载 runtime、需手工迁移或 manifest 不可读/损坏的已有 profile；拒绝时不执行 `plugin add`、不写任何 profile 文件。
  - 执行固定 argv `['plugin', '--profile', 'multica', 'add', <bundle>]`，`shell: false`、单 bundle 单参数、3 分钟超时，子进程 PATH 自动补上 DSH Desktop 的 `runtime-commands` pnpm 目录（可用环境变量 `MULTICA_DSH_PLUGIN_PATH` 指定 pnpm 所在目录）。包管理器输出脱敏并截断。
  - 退出码 0 但 manifest 仍未加载 runtime 视为失败。安装调用结束后**必须重新 probe**，最终 runtime 在线状态只以重新 probe 结果为准（重装后协议不兼容仍报 `unavailable`，不会假报 online）。
  - 模型可调用的 `multica_team` 工具**不提供** `runtime.installProfile` action，防止 Agent 自行改写用户的 DSH 安装。

### 数据库迁移（0.1.x → 0.2.0）

- `migrations/0002_model_selection.sql`：`agents` 增加 `reasoning_effort`；`runs` 增加 `model`、`reasoning_effort`、`effective_model`、`effective_reasoning_effort`、`model_snapshot_source`（默认 `'legacy-unknown'`，`CHECK` 限定 `legacy-unknown|agent`）。旧 Agent 的 `model` 原样保留，旧 Run 标为 `legacy-unknown`。
- `migrations/0003_provider_check.sql`：重建 `runtimes` 表使 provider `CHECK` 支持五值，保留全部既有行；迁移首行指令 `-- multica:foreign-keys-off` 由迁移器在事务前关闭外键、提交后重新开启并执行 `PRAGMA foreign_key_check`（失败回滚并恢复外键开关）。
- 沿用既有迁移前一致性备份、迁移失败回滚与重复打开幂等行为，由 `test/database.test.ts` 覆盖验证。

## 六个 DSH 工具

| 工具 | 行为 |
| --- | --- |
| `multica_open` | 通过一次性 UI intent 打开 Inbox、Issue、Run 或 Team；无 ready Client 时返回 `clientReady:false` |
| `multica_workspace` | `list/create/update/switch` 本机 Workspace |
| `multica_issue` | Issue 查询、创建/分派、编辑、评论、关系、订阅和确认删除 |
| `multica_inbox` | 未读查询、阅读、归档、Snooze、批量和偏好，返回实际变更计数 |
| `multica_team` | Agent/Runtime/Member/Squad 查询与受控管理（含 `runtime.models` 模型目录刷新）；秘密值不进入结果，危险配置需确认；不包含 profile 安装 |
| `multica_run` | `dispatch/list/get/events/cancel/retry/steer`；queued 受理即返回，原调用取消不杀 Run |

六类 ToolView 只从调用参数和持久结果渲染。实时 `multica_open` 结果与当前待消费 intent 的 UUID/序号同时匹配才导航；历史卡片不创建 Run、不重复操作，也不劫持当前会话。`ctx.jobs` 可用时创建会话可见的可选投影，SQLite 始终是 Run 权威，Host 重启不依赖 job 名册或输出环。

手动 `run.dispatch` / `multica_run dispatch` 要求请求的 Agent/Squad 与 Issue 当前负责人一致，且任务不是 `done/cancelled`、没有未完成 blocker；`in_progress` 与 `in_review` 允许继续执行，自动启动仍只遵循既有 `backlog/todo` 规则。负责人不匹配、终态或 blocker 返回稳定 blocked reason 且不插入 Run。Agent Runtime 离线时 queued Run 保留且不转投 Provider，Squad leader 不可用仍阻止启动；活跃 Run 返回 coalesced。自主写入和 in-place 权限仍需既有显式确认。

## Provider 实测矩阵

下表严格区分三类证据：自动化协议/Supervisor 测试（fake CLI）、真实 DSH（Web/Electron）+ fake CLI 闭环（不调用真实模型）、真实外部模型 CLI smoke。只有最后一列实际执行并通过的项才标 `supported`。

| Provider | fake 协议/模型/并发/取消测试 | 真实 DSH + fake CLI 闭环（非真实模型） | 真实 CLI smoke |
| --- | --- | --- | --- |
| Claude Code | 通过（协议 fixture + 五 fake 并行 Run 集成） | `supported`（fake CLI：`npm run test:e2e:host-run`、`npm run test:e2e:desktop`） | `not-tested`（本轮未获真实外部模型授权，未执行） |
| Codex | 通过（协议 fixture + 五 fake 并行 Run 集成） | Node Supervisor 五 fake 并行通过（本轮未单跑 Codex Host UI 闭环） | `supported`（历史基线：codex-cli `0.177.4` probe/写入/流式/取消/续跑通过；本轮未获授权未重跑） |
| Antigravity (`agy`) | 通过（协议 fixture + 五 fake 并行 Run 集成） | Node Supervisor 五 fake 并行通过（本轮未单跑 Antigravity Host UI 闭环） | `not-tested`（本轮未获真实外部模型授权，未执行） |
| Kimi (`kimi acp`) | 通过（19 项 ACP 测试：golden 字节回放、乱序响应、半行/非法 JSON、当前 turn 门控与历史回放去重、tool 归一、deliverable 提取、空输出/429 重试/401 终止错误区分、wire log 用量与 turn 失败、`availableModels`/configOptions、set_model/effort prompt 前 fail-fast、resume 拒绝 fresh fallback、权限选择、cancel 与无 cancel 回执、孙进程组清理） | `supported`（fake ACP CLI：`npm run test:e2e:p8` 中三组 Kimi 模型 `kimi-code/k3` + effort `high` 闭环、Host 重启与历史回放通过） | `not-tested`（`npm run smoke:kimi` 已就绪；未获显式授权未执行） |
| DeepSeek Harness (`dsh`) | 通过（15 项测试：五态 profile 分类、FIFO 默认 profile 零读取、stdio 帧归一/request_id 过滤/半行/版本/无终态/脱敏、完整 `provider/model` 与 effort、模型拒绝不产 tool、resume 回退、cancel 帧与忽略 cancel 清理、安装门禁与重装 probe） | `supported`（fake stdio CLI：`npm run test:e2e:p8` 中 `deepseek-official/deepseek-v4-flash` + effort `high` 闭环通过） | `not-tested`（`npm run smoke:dsh` 已就绪；缺已审查 `multica` profile/bundle 或授权时记 `not-tested`，本轮未执行） |

### 真实 smoke 的显式授权与命令

所有真实 smoke 脚本都要求**同时**满足环境变量 `MULTICA_RUN_REAL_AGENT_SMOKE=1` 和命令行参数 `--authorize`；缺任一条件立即以退出码 `2` 退出，不创建临时仓库、不执行任何外部 CLI（已由 `test/smoke-guard.test.ts` 自动化验证）。默认 `npm test`、`npm run verify` 不会调用这些 smoke 脚本，也不解析真实 `agy/claude/codex/kimi/dsh`。

获得用户对真实模型调用的明确授权后，在 `MulticaPlugin/` 下执行（每个脚本自动使用临时 Git 仓库并把 JSON 证据写入 `.cache/smoke/`）：

```bash
# 逐项 smoke（可选 --model / --effort 指定完整模型 ID 与等级；real-agent-smoke 支持 --model/--effort）
MULTICA_RUN_REAL_AGENT_SMOKE=1 npm run smoke:claude -- --authorize
MULTICA_RUN_REAL_AGENT_SMOKE=1 npm run smoke:codex -- --authorize
MULTICA_RUN_REAL_AGENT_SMOKE=1 npm run smoke:antigravity -- --authorize
MULTICA_RUN_REAL_AGENT_SMOKE=1 npm run smoke:kimi -- --authorize
MULTICA_RUN_REAL_AGENT_SMOKE=1 npm run smoke:dsh -- --authorize   # 需要已审查并已安装的 multica profile；不会自动安装

# 并行验收（默认五 Provider；可用 MULTICA_SMOKE_PROVIDERS 指定子集，结果逐 Provider 独立记录）
MULTICA_RUN_REAL_AGENT_SMOKE=1 MULTICA_SMOKE_PROVIDERS=claude,codex,antigravity,kimi,dsh npm run smoke:parallel -- --authorize
```

- `smoke:kimi` 验证 probe、模型目录/选择与生效模型、写文件、流式 message delta、取消与续跑；模型/effort 不被接受时不发送 prompt。
- `smoke:dsh` 从不调用 `installProfile`：若 `multica` profile 缺失或需手工修复，直接记录 `status: "not-tested"` 并写明 `skipReason`，不以 Host 工具测试或 fake 结果冒充真实 Runtime smoke。
- `smoke:parallel` 按 Provider 独立记录 `supported`/`failed`/`not-tested`（内部以 `passed`/`failed`/`not-tested` 字段保存于 JSON 报告，汇总时对应为 supported/failed/not-tested），不可用项不阻塞其他项执行，也不互相替代结果。

### 已知未决项（截至 `0.2.0` 本轮审查）

- **任务 17.3 / 7.9 / 7.11 / 7.12**：真实外部模型 smoke 与真实 CLI 并行验收需要用户显式授权真实模型调用，本轮未执行，保持 `not-tested`。
- **任务 9.6**：在真实 DSH 对话中由真实模型调用六个 Multica 工具并回放历史工具卡片，隔离 profile 无可用授权模型，保持 `not-tested`（六类 ToolView 的实时/历史渲染、语言切换与零副作用已由组件测试及真实 DSH 页面内历史渲染验收覆盖）。
- **许可授权状态**：插件衍生自 Multica，适用 Multica License（含 Part I 附加条款），包含完整 `LICENSE`、`NOTICE` 与品牌/版权信息；公开托管、商业嵌入或第三方商业分发前仍需权利人确认取得所需许可授权（本轮未获得商业分发授权确认）。
- 任务 **10.8** 保持未勾选，待上述真实 smoke / 对话工具验收与用户实施审查完成后再关闭并归档 OpenSpec change。

## Host API 与状态约定

所有浏览器业务请求通过 DSH 认证的 `POST /api/multica`，不自建匿名公网服务。统一请求 envelope：

```json
{
  "contractVersion": 1,
  "action": "events.pull",
  "workspaceId": "6f7d3c3a-0d1f-4f25-8b26-8b40e473c111",
  "requestId": "client-generated-unique-id",
  "payload": {
    "workspaceId": "6f7d3c3a-0d1f-4f25-8b26-8b40e473c111",
    "afterSeq": 0,
    "limit": 200
  }
}
```

成功响应为 `{ "ok": true, "result": ..., "requestId": "..." }`。失败响应为 `{ "ok": false, "error": ... }`，错误包含 `code`、`message`、`retryable`，可选 `field` 和 `revision`。所有 action 均通过同一 registry 接入并做 schema 与 workspace 校验；Team action 包含 `runtime.list`、`runtime.probe`、`runtime.models` 以及仅限 UI 显式确认调用的 `runtime.installProfile`。

**BREAKING（Host 错误契约）**：`DomainError` 与 workdir 业务拒绝不再统一返回 500 `internal_error`，而是按错误码返回 400/403/404/409 并保留 `retryable`；修订冲突返回 409 与实际 revision。内部异常仅写 Host 日志，响应使用通用 `internal_error`，不回显 SQL、绝对路径或内部异常文本。Multica 请求体上限为 16 MiB，先检查 `content-length`，未声明时按流式字节计数，在读取完整请求体之前拒绝；DSH 连接层通用的 300 MiB 上限不替代此限制。

UI 专用的 `inbox.done_archive` 接收 `issueId`，在同一 SQLite 事务中完成任务状态、通知归档、activity/outbox 与 `issue_done_archive` undo 记录；同一 requestId 重放返回首次结果。`inbox.undo` 对联合记录先校验完成后的 revision，再恢复任务原状态和通知归档状态，且 `suppressDispatch` 防止撤销本身创建新 Run；普通归档、Snooze 等旧 undo 类型保持原分派路径。

### 事件 cursor

1. Client 从 `afterSeq=0` 开始，每次最多接收 200 条；响应含 `nextSeq`、`reset`、`hasMore`。
2. `hasMore=true` 时立即继续拉取，避免事件积压。
3. 活跃页面默认每 1000ms 拉取，隐藏页面每 5000ms；本地变更会触发即时刷新。
4. cursor 过期、位于未来或无法识别时，Host 返回 `reset=true`；Client 先读取权威快照，再从新的 `nextSeq` 继续。
5. Query cache 是可重建投影；只有筛选、草稿和布局偏好写入本地 UI 存储。

### 状态与秘密

默认状态根为 `$DSH_HOME/plugins/dsh-multica-plugin/`，包含 SQLite、附件、Run 日志、worktree 元数据、本机 bridge 和迁移备份。包安装目录及 `thirdparty/` 不作为写入位置。

Agent 环境值通过 `ctx.credentials` 的记录接口保存。凭据服务缺失时，持久保存会失败；显式选择非持久模式后，值只保存在当前 Host 进程，并在 UI 标记重启后需重输。空输入保留旧值，只有显式删除才移除。列表、错误、Run 日志和工具结果不得包含秘密原值。

### 开发验证

```bash
npm run typecheck
npm test
npm run build
npm run check:build
npm run check:bundle
npm run upstream:check
```

`upstream/manifest.json` 当前 `planned: 0`（含 `provider.kimi`、`provider.dsh`、`team.models`、`shell.locale` 映射与 Client 支撑文件登记），`upstream:check` 必须 0 错误通过。完整发布门禁为 `npm run verify`（依次执行 `typecheck`、`upstream:check`、`check:build`、`check:bundle`、`npm test`）。真实 CLI smoke 与外部授权对话验收是独立授权步骤，不属于默认测试；可另用 `npm run test:process-audit` 审计默认测试进程。

## 上游同步

同步命令只读取上游工作树，所有候选报告写入 `MulticaPlugin/.cache/upstream/`。工具不会执行 `git pull`、切换上游 commit 或修改 `thirdparty/multica`。

### 常规检查

```bash
cd MulticaPlugin
node scripts/upstream-check.mjs
```

开发早期可用 `--allow-planned` 显示尚未实施的映射；该选项只把 planned 项降级为警告，不能作为最终发布门禁。添加 `--json` 输出机器可读结果，添加 `--report` 将当前报告写入 `.cache/upstream/`。

### 候选升级

先由维护者另行准备目标版本的只读 checkout。候选 commit 必须等于该 checkout 的实际 `HEAD`：

```bash
node scripts/upstream-sync.mjs \
  --candidate <full-commit> \
  --source /path/to/read-only-multica-checkout
```

命令生成 `.cache/upstream/<commit>-<id>/report.json` 和 `report.md`，按 `added`、`modified`、`deleted`、`overlay-conflict`、`license-review` 分类。新增的导入必须登记；`overlay` 与 `rewrite-ts` 变化必须人工适配并重跑对应测试；许可变化必须单独审查。

确认报告后，只接受逐项指定的原样文件：

```bash
node scripts/upstream-sync.mjs \
  --accept <commit-id-from-report> \
  --file packages/views/example.tsx
```

可重复 `--file` 选择多个文件。接受流程会再次校验候选内容哈希，但不推进上游基线。解决全部冲突并通过各功能测试、完整 `verify` 和必要的真实 Provider 验收后，维护者才能在同一个审阅变更中更新 manifest 基线 commit 和发布说明。

### 冲突与回滚

- 不接受冲突项，不覆盖本地 overlay，不删除仍有映射的上游缺失文件。
- 接受前保存或审查版本控制 diff；需要回滚时恢复对应镜像和 manifest 哈希，继续使用未推进的基线。
- 数据库迁移与上游同步彼此独立，同步命令不会打开或修改用户数据库。
