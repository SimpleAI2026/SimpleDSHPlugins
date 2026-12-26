# Tasks

> 第 1–10 组记录已实施基线；第 11 组起为本次视觉、完整中英文与多模型扩展任务，均**待用户批准后实施**。本规划修订阶段不修改 `MulticaPlugin` 业务源码、不安装依赖、不修改 `thirdparty/multica`。

## 1. P0：上游基线、许可与同步骨架

- [x] 1.1 创建 `MulticaPlugin/upstream/manifest.json`，登记上游仓库、完整 commit、版本描述、D7 的全部功能 id、入口级文件、TS 重写目标和测试字段；运行 JSON/schema 校验，确认 proposal 中六个能力均有功能映射。
- [x] 1.2 将上游完整 `LICENSE` 与 `NOTICE` 拷贝到 `MulticaPlugin/`，计算并登记哈希，在 README 写明来源、修改声明、品牌保留和商业分发授权门禁；用文件比较与 `npm pack` 预检确认两份文件完整。
- [x] 1.3 实现 `scripts/upstream-check.mjs` 的只读基线、来源路径、realpath 边界和 SHA-256 检查；用临时 fixture 验证干净、缺失、额外、漂移和 thirdparty 基线不一致五类结果及退出码。
- [x] 1.4 实现功能入口到相对/包导入的依赖闭包扫描与 `verbatim` / `overlay` / `rewrite-ts` / `excluded` 校验；用包含新增导入、排除项和未登记页面的 fixture 验证报告能定位功能与文件。
- [x] 1.5 实现候选报告和显式接受流程，输出 added/modified/deleted/overlay-conflict/license-review；用两个临时上游 fixture 验证命令不写 thirdparty、不自动解决冲突、不提前推进基线。
- [x] 1.6 在 README 记录常规升级命令、候选只读 checkout 用法、冲突处理和回滚规则；按文档在一个临时目录完成一次模拟升级并确认所有报告路径位于 `MulticaPlugin/.cache/`。

## 2. P1：Bundle、公共库与空工作台

- [x] 2.1 创建 `package.json`、`cordis.patch.yml`、tsconfig 和 npm scripts，声明 `dsh-multica-plugin`、Host/Client 入口、公共 subpath、初始版本和 engines；核对 npm 实际发布包与本机 DSH 后生成 lockfile，并用版本扫描脚本确认 package/lock 一致。
- [x] 2.2 核实当前 DSH 的 `node:sqlite`、credentials、jobs、connection 和 Client slot 类型，固定只使用已证实 API；把检查结果写入 README 兼容矩阵并用 `dsh -V`、类型检查和 `--dump-config-schema` 验证。
- [x] 2.3 建立 `src/shared/contracts`、`domain`、`runtime-protocol` 和公共 exports，加入跨端 DTO/错误/事件 envelope 与 schema 版本；运行公共导入边界测试，确认这些入口不依赖 Node、React 或 DSH 运行时。
- [x] 2.4 实现 `build.mjs` 的镜像→覆盖层合并、Host ESM 和 Client ModuleLoader 构建及 `--check`；用最小 TS/TSX 文件验证重复构建一致、覆盖顺序正确且构建输入不直接来自 `thirdparty/`。
- [x] 2.5 实现 `check-bundle.mjs`，检查 React/ReactDOM/DSH 外置、Client 禁止 Node 和隐式全局、Host 禁止 React、依赖白名单与 ModuleLoader 包装；用故意违反规则的 fixture 验证每类门禁会失败。
- [x] 2.6 实现 Host `apply`、最小配置 schema、stateDir 初始化和 Cordis effect 清理；用 Host 契约测试验证非法配置 fail loudly、默认状态不写入安装目录、重复加载不残留监听器/计时器。
- [x] 2.7 实现 Client `MulticaShell`、`main`、`sidebar.panellist`、返回 DSH 对话和 Inbox/Issues/Team 空状态；用真实构建后的 Client 契约测试验证入口注册、选中恢复与返回调用。
- [x] 2.8 加入 DSH 主题 token 映射、中文/英文词典、焦点/减少动态效果和响应式空壳；用组件测试验证语言切换、键盘焦点、图标 accessible name 与 `<640px` 单列布局。
- [x] 2.9 在自定义 `multica-dev` profile 安装并打开空工作台，运行 `--dump-config`、Host 健康检查和 Client 加载检查；记录实测 DSH/Node 版本与截图，确认禁用/启用后没有重复路由或 slot。

## 3. P1：持久化、Host 路由与事件基础设施

- [x] 3.1 实现 `node:sqlite` 打开、WAL、busy timeout、迁移版本和 `0001_initial.sql` 全量核心表/索引；用临时数据库验证表约束、默认七状态/五优先级、重复迁移和迁移失败不继续写入。
- [x] 3.2 实现单写者事务队列、revision CAS、requestId 幂等响应和迁移前一致性备份；用并发测试验证同键创建只产生一次、过期 revision 返回冲突、失败事务无部分提交。
- [x] 3.3 实现 `event_outbox` 同事务写入、单调 seq、分批拉取、保留窗口和 `reset` 语义；用断线/过期 cursor 测试验证不漏事件、不重复追加且能要求权威快照。
- [x] 3.4 实现 `/api/multica` envelope、逐 action Zod 校验、结构化错误、请求大小限制和 workspace 归属检查；用 Host 路由测试验证畸形负载、跨工作区 ID 和未注册路由均不产生写入。
- [x] 3.5 实现 `connection` 延迟注入、路由卸载清理和 Client HostClient 取消；模拟 Host 后启动、Client 断开和插件重载，验证 UI 可重试且不会把连接失败显示为操作成功。
- [x] 3.6 实现 Client 增量轮询、活跃/隐藏频率、变更后即时刷新、Query cache 失效和乐观更新回滚；用虚拟时钟与乱序事件测试验证 reset、去重、回滚和最终重拉。
- [x] 3.7 封装 credentials secret store 与非持久模式，建立 secret redaction 词表和统一错误脱敏；在宿主 credentials 可用/缺失两种 mock 下验证持久拒绝边界、遮蔽读取、空值保留和日志不泄露。
- [x] 3.8 将 API envelope、事件 cursor、错误码和 stateDir 规则写入 README 开发章节；运行该组 Host/Client 契约测试与文档示例，确认示例字段和实现 schema 一致。

## 4. P2：Workspace 与 Issue 领域闭环

- [x] 4.1 实现默认 Workspace/本地 owner 初始化、创建、重命名、切换、前缀和独立计数器；用两个 Workspace 的持久化测试验证编号、草稿 key、通知和 Team 数据完全隔离。
- [x] 4.2 实现 Issue CRUD、确定性标题回退、稳定 UUID/标识、状态、优先级和 member/agent/squad 负责人；用 service 测试验证空内容拒绝、重复 requestId、终态分派不启动和重启后读取。
- [x] 4.3 实现 Projects、Labels、列表分页、组合过滤和 All issues/My work/Working/Subscribed 查询；用合成数据验证所有过滤维度、标识搜索和内置视图固定条件。
- [x] 4.4 实现 Issue revision 更新、批量逐项结果、父子关系、blocker 无环检查和解除触发；用过期修订、部分失败、自/间接循环和最后一个 blocker 结束场景验证原子性与通知/Run 触发。
- [x] 4.5 实现 Markdown 评论/回复、提及解析、自动订阅、活动时间线和附件元数据；用持久化测试验证作者归属、回复定位、直接提及 Agent 生成 Run、普通成员提及生成通知。
- [x] 4.6 实现 `cancelled` 保留历史与永久删除编排，永久删除前关联 Run 停止和确认；用运行中 Run、停止失败和数据库失败场景验证不假报删除且不留部分领域记录。
- [x] 4.7 按 manifest 拷贝并适配 Issue surface/list/board/create 的依赖闭包，接入 DSH navigation/auth/API；运行 `upstream:check` 和组件测试，确认列表/看板同源、拖动修改、组合过滤和创建幂等。
- [x] 4.8 拷贝并适配 Issue detail/comment/activity/relations 组件，裁掉非目标 VCS/计费/协同面板；用详情测试验证编辑、评论、回复、订阅、父子/阻塞、修订冲突与空/错误状态。
- [x] 4.9 验证创建对话框、看板、详情的键盘操作、焦点恢复、中文/英文和 1280/900/640px 布局；保存人工界面检查记录并确认 ASCII 设计中的主要信息层级与操作均可达。
- [x] 4.10 在真实 DSH 中完成 Workspace→新建 Issue→看板移动→详情评论→重启读取的闭环；运行该阶段 verify，更新 README 已验证功能和限制，不提前宣称 Agent 已可执行。

## 5. P3：Inbox 与通知处理

- [x] 5.1 实现分派、提及、评论、关键属性、blocker 解除和最终 Run 失败的通知规则及自动订阅；用事件矩阵测试覆盖自己的动作不通知、直接提及绕过普通评论偏好、失败只通知一次。
- [x] 5.2 实现按 Issue 聚合、实际未读计数、Inbox/Snoozed/Archived 查询及全量归档过滤/分页；用连续通知、刷新列表和跨页过滤测试验证行数、最新摘要、未读和归档阅读状态。
- [x] 5.3 实现打开定位、已读/未读、归档/恢复、取消订阅并归档和处理后下一条；用 Host+Client 契约测试验证当前评论定位、已读不自动归档、过滤上下文与空 Inbox 状态。
- [x] 5.4 实现 Issue 级 Snooze、期间更新累积、重要事件提前唤醒、到期定时恢复和 Host 重启补恢复；用虚拟时钟与重启测试验证角标、更新数、幂等恢复和取消 Snooze。
- [x] 5.5 实现全部已读、归档全部已读/已完成/全部、确认与限时撤销及通知偏好；用批量测试验证 Snoozed 跳过规则、实际变更计数和 Undo 不回滚后续独立 Issue 编辑。
- [x] 5.6 按 manifest 接入上游 Inbox page/list/tabs/actions/display 组件与 DSH 分栏导航；运行组件和上游映射测试，覆盖 J/K/E/H/U/Z、Archived 恢复、Snoozed 重试和窄屏返回原列表。
- [x] 5.7 实现 Agent 代表本地用户读取/标记通知的 Run 来源校验与审计；用无 Run、跨 Workspace、跨用户和合法来源场景验证拒绝/允许边界以及 Agent 无删除能力。
- [x] 5.8 在真实 DSH 中完成 Issue 活动→Inbox 未读→打开评论→Snooze/归档→Undo→重启恢复闭环；运行 P3 verify 并更新 README 通知偏好与默认行为说明。

## 6. P4：Run 状态机、进程与工作目录基础

- [x] 6.1 实现 Run/RunEvent 持久模型、合法状态 CAS、lease、终态防回滚和幂等结算；用并发完成/失败/取消测试验证只有一个终态、一个结果评论和完整历史。
- [x] 6.2 实现全局/Runtime/Agent 并发额度、持久 FIFO/优先级、单 Provider 故障隔离和事务 claim；用三种 fake Runtime、饱和 Agent 和重启队列测试验证并行、公平和防重复 claim。
- [x] 6.3 实现无 shell 的 `spawn(executable, argv)`、环境白名单、Unix 进程组和 Windows 进程树清理；用 fake 子进程/孙进程验证取消、2s 宽限、强杀、10s 确认和清理失败诊断。
- [x] 6.4 实现有界按行 reader、半行拼接、JSONL 解析、背压、事件截断、原始日志保留和秘密脱敏；用分块/未知/超长/高流量 fixture 验证后续事件不丢失且内存有界。
- [x] 6.5 实现 Git worktree 创建、基线 commit、Run 分支/目录登记、diff 摘要和原目录路径锁；用两个并行 fake Run 验证 worktree 隔离，不自动 merge/push，非 Git/未授权 in-place 在启动前拒绝。
- [x] 6.6 实现权限模式、隔离自主授权、in-place 每次确认和 Run 审计记录；用拒绝、超时、授权和目录切换场景验证未获确认时子进程从未启动。
- [x] 6.7 实现 Supervisor 的启动、事件归一、最终答复评论、In Review/失败回 Todo、空结果诊断和多活跃 Run 防误改状态；用端到端 fake CLI 测试验证 Issue、Run、Inbox 同事务一致性。
- [x] 6.8 实现 queued/running 取消、手动/fresh retry、瞬时错误有限自动重试和认证/配额不自动重试；用 fake 错误矩阵验证 retry_of、attempt、会话策略和原 Run 保留。
- [x] 6.9 实现 Host 重启队列恢复、PID/启动指纹核对、runtime_recovery 结算和旧进程未确认时禁止重跑；用进程存活、PID 复用模拟和崩溃数据库 fixture 验证无双执行。
- [x] 6.10 接入上游 ExecutionLog、Runs dialog 和 task-transcript 组件，完成 Run 列表、流式转录、工具详情、取消/重试与截断标记；用真实构建 Client 测试滚动锚定、Newest first、断线 reset 和关闭观察不杀 Run。

## 7. P4/P5：三种 Provider Adapter 与真实协议验收

- [x] 7.1 实现 Provider registry、PATH/绝对路径检测、版本/能力/模型 probe 和稳定本机 Runtime 身份；用 fake PATH 验证同机三 Runtime、缺一个 CLI、重复扫描不重复记录和参数不经过 shell。
- [x] 7.2 实现 Claude stream-json 双向协议、启动即 drain、控制帧、消息/工具/用量归一和固定参数防覆盖；用上游参照对应的 golden fixture 与 fake `claude` 验证正常、半行、错误结果和空输出。
- [x] 7.3 实现 Claude `--resume`、续跑拒绝后的可见 fresh fallback、steering 回执与 interrupt；用 fake 会话测试旧 Run 不变、continuity 标记、无回执不宣称已注入和取消进程树清理。
- [x] 7.4 实现 Codex stdio app-server 的串行 JSON-RPC、initialize、thread/start、turn/start、通知/服务端请求和事件归一；用 golden fixture 验证请求 ID、乱序响应、未知通知、stderr 诊断和正常结算。
- [x] 7.5 实现 Codex thread/resume、turn/steer、turn/interrupt、启动/首 turn 有界超时与恢复；用 fake app-server 验证 resume 拒绝、steer turn 匹配、超时和终态竞争不产生双评论。
- [x] 7.6 实现 Antigravity `-p` stream-json、工具 step 去重、conversation 捕获、有界 log/transcript 读取和空 stdout 诊断；用 golden fixture 验证工具 DONE/ERROR、文本不重复、半行和超限。
- [x] 7.7 实现 Antigravity `--conversation` 续跑、协议能力 gating、steering 明确回执和取消；用 fake `agy` 验证旧会话恢复、fresh 标记、不支持时排队后续 Run 和超时清理。
- [x] 7.8 增加三种 fake CLI 同时运行、各自工具事件回写和单 Provider 崩溃的集成测试；运行默认套件并审计测试进程列表，确认没有解析或执行真实用户 CLI。
- [ ] 7.9 编写独立真实 Claude smoke 并在用户明确授权后使用临时 Git 仓库验证 probe、启动、写文件、流式转录、取消和续跑；记录 CLI 版本与证据，未执行或失败时标记 `not-tested`/`failed`。
- [x] 7.10 编写独立真实 Codex smoke 并在用户明确授权后完成同一临时仓库验收矩阵；记录 app-server 协议版本、取消和续跑证据，不读取或打印凭据。
- [ ] 7.11 编写独立真实 Antigravity smoke 并在用户明确授权后完成同一临时仓库验收矩阵；记录 `agy` 版本、conversation、取消和空输出行为证据，不把其他 Provider 结果算作它的通过。
- [ ] 7.12 在三种可用真实 CLI 上执行一次并行 Issue Run，验证独立 worktree、转录归属、最终评论、In Review 和 Inbox；生成 Provider 支持矩阵，只有实际通过项才在 README 标为 supported。

## 8. P5/P6：Team、Squad 与 Agent Bridge

- [x] 8.1 实现 Agent 创建/编辑/复制、唯一名称、Runtime/模型切换清理、并发与工作目录配置；用 service+UI 测试验证离线保存、模型失效、协议参数过滤和未保存表单确认。
- [x] 8.2 实现 Agent 环境变量遮蔽、空值保留、显式删除和 secrets 非持久降级；用凭据服务缺失、CLI stderr 含秘密和重新打开编辑页测试验证无明文落盘/日志/工具结果。
- [x] 8.3 实现 Agent 归档/恢复及未完成 Run 取消编排；用活跃 Run、名称冲突和 Runtime 离线测试验证停止新分派、历史保留和恢复前校验。
- [x] 8.4 按 manifest 接入 Agents、Runtimes、Agent detail 和本机 Members 页面，展示 Availability 与 Workload 双状态；用组件测试验证三 Runtime、未安装帮助、queued/running 数量和无虚假邀请/远端成员。
- [x] 8.5 实现 Squad CRUD、活跃 leader 校验、Squad 分派创建 leader Run 和 leader 不可用阻断；用 service+UI 测试验证实际执行 Agent 与 Squad 负责人关联且不静默换 leader。
- [x] 8.6 实现 Run-scoped本机 socket/named pipe、随机 token、版本化 bridge 协议和 TS CLI helper；用非本机/错误 token/过期 Run/超限消息/跨 Workspace 请求验证全部拒绝且日志无 token。
- [x] 8.7 实现 bridge 白名单的评论、状态和 Squad 成员委派，保证每个委派产生独立 Run 并回到原 Issue；用 leader/非 leader/非同 Squad/归档成员场景验证授权和审计，确认无任意 shell API。
- [x] 8.8 在真实 DSH 中完成 Runtime 检测→Agent 创建→Issue 分派→Team 负载→归档恢复，以及 fake leader→成员委派闭环；更新 README 的本机 Members、Squad 和权限模式说明。

## 9. P6：DSH 工具、UI Intent 与 Job 投影

- [x] 9.1 实现 `multica_open`、一次性 UI intent、Client heartbeat/ack 和对应 ToolView；用实时/历史/重复轮询/headless 测试验证最多导航一次、历史无副作用和 `clientReady:false` 不假绿。
- [x] 9.2 实现 `multica_workspace` 与 `multica_issue` 工具及纯 presenters；用真实 defineTool 执行测试覆盖创建并分派、评论、关系、revision 冲突、删除确认和 `exec.signal` 取消。
- [x] 9.3 实现 `multica_inbox` 与 `multica_team` 工具及纯 presenters；验证未读结构化结果、实际变更计数、Runtime probe、秘密不返回和危险配置确认。
- [x] 9.4 实现 `multica_run` dispatch/list/get/events/cancel/retry/steer 及 ToolView；验证 dispatch 在 queued 后立即返回、原调用取消不杀 Run、无 steering 回执排队和历史回放不创建 Run。
- [x] 9.5 根据已核实的当前 DSH jobs API 添加可选会话可见投影，缺失时保持 Multica Run 完整可用；用 Host 重启测试证明 SQLite 恢复不依赖 job 名册/输出环，并避免重复注册 job。
- [ ] 9.6 在真实 DSH 对话中让模型创建 Issue、打开工作台、查询 Inbox、分派/取消 Run，并回放这些历史工具卡片；核对所有卡片只读历史结果且当前 DSH 会话不受意外导航影响。

## 10. P7：同步演练、性能、安全与发布验收

- [x] 10.1 用临时候选上游完成 added/modified/deleted/overlay-conflict/license-change 全量演练，修复同步工具问题并确认协议哈希变化会要求对应 adapter 重验；保留报告作为验收证据。
- [x] 10.2 用至少 1,000 Issue、10,000 RunEvent 做分页、虚拟列表、事件轮询和高频 delta 性能检查；记录内存、查询和批次上限，发现阻塞时在原模块修复并补回归测试。
- [x] 10.3 执行路径穿越、跨 Workspace、畸形协议、秘密泄露、Run token 重放、进程树残留和历史 ToolView 副作用专项检查；逐项保留测试或人工证据，失败项回到所属模块修复。
- [x] 10.4 完成数据库备份/迁移失败/回滚、Host 崩溃恢复和禁用插件时的 active Run 演练；确认 queued 不丢、旧进程未确认不双跑、状态目录和 thirdparty 边界未被破坏。
- [x] 10.5 更新 README 的安装、配置、快捷键、界面、六工具、Provider 实测矩阵、上游基线、同步流程、限制和许可说明；在干净环境按文档执行安装/升级/卸载步骤。
- [x] 10.6 运行 `npm run verify`、构建一致性、Bundle 纯度、上游检查、全部默认测试和 `npm pack` 内容检查；再安装到全新 `multica-dev` profile 并完成 Web/桌面 Issue→Run→评论→Inbox 人工验收。
- [x] 10.7 按仓库规则检查本插件 package/lock/生成物/发布文档版本一致，扫描其他 DSH 插件确认无误 bump；检查 git status 和 thirdparty 工作树，删除本任务产生的临时日志/缓存交付外文件并保留验收证据。
- [ ] 10.8 汇总各 Provider 的 supported/not-tested/failed、已知限制和许可授权状态，确认没有将未实测能力写成完成；全部验收项满足后再提交用户进行实施结果审查。

## 11. P8：MyCreator 风格令牌、共享控件与顶部 Shell

- [x] 11.1 在真实 DSH 中记录当前 Issues、Inbox、Team、Run 的深浅主题与 375/520/640/900/1280px 基线截图和几何数据，复核 1280px 详情裁切与 375px 英文残留；将基线报告保存在 `.cache/e2e/visual/`，确认未改业务源码。
- [x] 11.2 按 D8 建立 `--dsw-alias-*` → `--multica-*` 语义 → 组件三层令牌，收敛颜色、表面、文字、状态、间距、圆角、阴影、32/36px 控件与 44px 触屏变体；新增 CSS 契约测试验证所有 alias 有 fallback、组件无散落颜色字面量和减少动态效果生效。
- [x] 11.3 实现共享 Button、Select、Badge、Notice、EmptyState、Modal 与 SVG 图标状态，替换各页面的平行按钮/提示样式；用真实构建 Client 测试覆盖 hover/focus/active/disabled/loading/empty/error、键盘和焦点恢复。
- [x] 11.4 将一级 Inbox/Issues/Team 移至顶部胶囊导航并移除内部一级侧栏，保留 DSH 侧栏入口、工作区、状态、语言与返回操作；用组件测试验证选中恢复、未读计数、深链接、返回对话和后台 Run 不受影响。
- [x] 11.5 使用 ResizeObserver 实现 wide/medium/narrow/compact 容器布局和 500–779px 两行顶栏；在真实浏览器检查 1280px 单行、520px 两行、375px 单列及键盘可达性，保存首轮 Shell 截图与溢出结果。

## 12. P8：核心页面视觉重塑与真实浏览器矩阵

- [x] 12.1 重塑 Issue 工具栏、筛选、列表/看板、创建与详情，按 D8 释放详情宽度并统一卡片和属性层级；运行 Issue 组件测试与 1280/900/640/375px 浏览器检查，确认标题、关系、评论和主要操作不被裁切。
- [x] 12.2 重塑 Inbox 标签、筛选、通知行、详情 triage、Snooze、偏好和 Undo；运行 Inbox 组件/键盘测试与窄屏检查，确认列表↔详情返回上下文、批量操作和 toast 不遮挡输入。
- [x] 12.3 重塑 Team 二级 Tab、Agent/Runtime/Squad/Member 列表与详情、配置分组和状态徽章；运行 Team 测试并检查 Runtime 在线/离线/未安装、Agent 负载、长名称和长表单在双语下的几何。
- [x] 12.4 重塑 Run 列表、转录、事件详情、取消/重试确认与 ToolView，标题改用 Agent + Issue + attempt，完整 UUID 移入可复制元信息；运行 Run/ToolView 测试并检查滚动锚定、截断、取消边界和历史回放无副作用。
- [x] 12.5 在真实 DSH 主题下执行核心页面深浅主题 × 375/520/640/900/1280px 矩阵，测量正文/占位对比度、控件计算高度、表面层级和页面横向溢出；保存截图与数值，所有 P0/P1 视觉问题关闭后才进入发布验收。

## 13. P8：唯一 locale 服务与全工作流中英文

- [x] 13.1 实现 `src/client/app/locale.ts` 和 LocaleContext，在源码与 `dsh.client.inject` 中声明 locale，注册/绑定/订阅 `multica` namespace，并完成 followDSH、显式覆盖与浏览器回退；用服务 mock 和真实构建测试验证语言切换无需刷新且卸载清理订阅。
- [x] 13.2 将 Shell、Issue surface/list/board/detail/create、状态与优先级全部迁入 `locale/{zh-CN,en}.json`，删除 Shell `COPY` 和按语言三元拼接；用组件测试验证任务术语、计数、日期、空/错误状态和键盘创建流程。
- [x] 13.3 迁移 Inbox 列表、筛选、triage、Snooze、归档确认、通知偏好、Undo 和快捷键说明；分别用中英文运行通知组件测试，确认阅读/归档/Snooze 行为和用户内容不变。
- [x] 13.4 迁移 Team、Agent 表单、Runtime、Squad、Members 与模型选择器，删除 `team-copy.ts` 平行词典；验证智能体/运行时术语、模型 ID 原值、在线/负载状态、安装指引和表单错误双语展示。
- [x] 13.5 迁移 Run 转录、执行状态、取消/重试、截断/连续性提示、ToolView、slot label 与 HostClient 错误映射；用六类工具卡片和 Run 测试验证错误码本地化、技术详情脱敏及历史回放不触发翻译外副作用。
- [x] 13.6 增加真实构建产物的翻译契约检查：两词典键/插值一致、英文复数、中文计数、缺失键当前语言回退、overlay 无未白名单英文 JSX 残句；在真实 DSH 中逐页切换中英文并保存截图，确认无遗漏、技术值未误译、用户数据未改写。

## 14. P9：五 Provider 配置、动态模型目录与 Run 模型快照

- [x] 14.1 将 `kimi`、`dsh` 加入 ProviderId、配置 schema、默认 enabledProviders、providerPaths、cordis patch 和 Host adapter registry，移除 Supervisor 中三值 Provider 断言；用配置测试验证五值接受、未知值拒绝、路径安全和旧配置兼容。
- [x] 14.2 新增 `0002_model_selection.sql` 与共享 ModelDescriptor/effort schema，为 Agent 增加可空 effort、Run 增加请求/实际模型快照；用迁移测试验证旧 agents.model 保留、旧 Run 标为 legacy-unknown、重复迁移和失败备份恢复。
- [x] 14.3 实现 `runtime.models` 的分 Provider 有界目录发现、ModelDescriptor 持久化、catalogStatus/时间/脱敏错误和旧字符串目录兼容；用 fake Runtime 验证目录失败隔离、完整 ID、默认项、同名模型不合并及旧目录不冒充新验证。
- [x] 14.4 扩展 Agent create/update/copy 与 Runtime/模型切换规则，持久化模型和 effort 并清理不兼容值；用 service+UI 测试验证离线保存、历史 Agent 缺字段、同名模型、重启读取及历史 Run 不随新配置变化。
- [x] 14.5 在 dispatch/retry/Squad 委派时复制不可变模型快照，在执行前应用选择并记录 Provider 返回的实际模型和用量归属；用拒绝模型、拒绝 effort、默认模型和 fresh/resume 测试验证失败发生在 prompt 前且无静默回退。
- [x] 14.6 实现分组可搜索 ModelPicker 和既有 Claude/Codex/Antigravity 的专用目录 probe，弃用通用 `--models` 猜测；用键盘/ARIA 与协议 fixture 验证完整 ID、默认项、effort 联动、目录不可用回退和托管参数过滤。

## 15. P9：Kimi ACP Runtime 与真实协议验收

- [x] 15.1 在 upstream manifest 登记 `provider.kimi` 的 `kimi*.go`、必要 `hermes*.go` 参照、TS 目标、测试和许可映射；运行 `upstream:check`，确认 ACP 共享层与 Kimi 专属层均可追溯且未修改 thirdparty。
- [x] 15.2 实现有界 ACP JSON-RPC transport：串行写、请求 ID、initialize、session/new/resume、通知与服务端请求、半行/未知/超限处理；用 golden fixture 和 fake `kimi acp` 验证乱序响应、stderr、超时和无 shell 启动。
- [x] 15.3 实现 Kimi 当前 turn 门控、历史回放去重、消息/思考/工具/错误归一和最终结果提取；用含工具调用、Kimi 标题、旧会话回放、provider 错误和空输出的 fixture 验证转录不重复且不误报成功。
- [x] 15.4 实现 Kimi `models.availableModels`、当前模型、`session/set_model` 与可选 effort 配置；用目录/拒绝/不确认 fixture 验证完整 modelId、prompt 前 fail-fast、默认模型省略和实际模型记录。
- [x] 15.5 实现 Kimi resume/fresh fallback、session cancel、权限请求映射与进程树清理；用恢复拒绝、无 cancel 回执、默认/隔离权限和取消竞态测试验证连续性可见、未授权不自动批准且无双终态。
- [x] 15.6 编写独立 `smoke:kimi`，仅在显式授权、临时 Git 仓库和真实 `kimi acp` 下验证 probe、模型目录/选择、写文件、流式转录、取消和续跑；默认 verify 不调用真实 CLI，未执行时矩阵标记 `not-tested`。

## 16. P9：DeepSeek Harness profile、stdio Runtime 与模型目录

- [x] 16.1 在 upstream manifest 登记 `provider.dsh` 的 `dsh*.go`、daemon profile/probe 参照、TS 目标和测试；运行 `upstream:check`，确认 profile 安装与 stdio 执行两条链路均有映射。
- [x] 16.2 实现隔离 `multica` profile 的 CLI/ shim 发现、`--probe` 和版本能力检测，区分 CLI 缺失、profile 缺失、手工修复、协议不兼容和暂时不可用；用 fake `dsh` 验证不读取当前默认 profile、不修改用户配置且其他 Runtime 不受阻塞。
- [x] 16.3 实现 `dsh --profile multica --stdio` 的版本化 execute/ready/session/text/thinking/tool/usage/result/protocol_error 归一与 request_id 过滤；用 JSONL fixture 验证未知版本、错 request、无终态、半行和敏感输出脱敏。
- [x] 16.4 实现 `--list-models` 的完整 `provider/model`、显示名、默认项、推理等级和 execute 模型选择；用多路由同名模型、空目录、无效 ID、拒绝 effort fixture 验证不猜拆 ID、prompt 前失败和实际模型/用量归属。
- [x] 16.5 实现 DeepSeek resume/resume_rejected、fresh fallback、cancel 帧与有界进程树清理；用取消与终态竞争、恢复拒绝、进程退出和 Host 重启 fixture 验证会话连续性可见且无重复执行。
- [x] 16.6 实现 `dshProfileBundle` 默认空、用户来源确认和显式 `dsh plugin --profile multica add <bundle>` 安装门禁；用无来源、取消确认、恶意 argv、已有 profile、安装失败和成功 fake 测试验证无静默写入，成功安装后必须重新 probe。
- [x] 16.7 编写独立 `smoke:dsh`，仅在显式授权、已审查 Runtime profile 和临时 Git 仓库下验证 probe、模型目录/选择、写文件、流式转录、取消和续跑；缺 profile 或 bundle 时记录 `not-tested`，不得以 DSH Host 工具测试替代真实 Runtime smoke。

## 17. P8/P9：集成验收、文档与发布

- [x] 17.1 增加五类 fake CLI 并行 Issue Run、各自模型/工具事件、单 Provider 崩溃和目录失败隔离的集成测试；审计默认测试进程，确认没有解析/执行真实 `agy`、`claude`、`codex`、`kimi`、`dsh`，也没有真实 profile 安装。
- [x] 17.2 在真实 DSH Web/桌面中完成中英文 × 深浅主题的 Workspace→Issue→Agent/模型→Run→评论→Inbox 闭环，复查顶部导航、弹窗、ToolView、历史回放和 Host 重启；保存视觉、语言、模型选择和业务结果证据。
- [ ] 17.3 在用户明确授权后分别执行可用的真实 Claude/Codex/Antigravity/Kimi/DeepSeek smoke 和一次五 Runtime 并行验收；逐项记录 CLI/协议/模型版本与结果，不可用项标 `not-tested`、失败项标 `failed`，不得相互替代。
- [x] 17.4 更新 README 的视觉与中英文、快捷操作、五 Provider 安装/模型/推理等级、DeepSeek profile 前置条件与安全边界、迁移和实测矩阵；核对文档命令、配置默认值和 UI 文案一致，不宣称未实测能力。
- [x] 17.5 按新增用户可见能力递增 MulticaPlugin 的 0.x MINOR 版本，同步 package/package-lock、cordis patch、构建产物和发布文档；运行仓库全插件版本/engines 扫描，确认未误 bump MyCreatorPlugin 或 Star500Plugin。
- [x] 17.6 运行 `npm run verify`、真实浏览器视觉/翻译检查、`npm pack` 内容检查和干净 `multica-dev` 安装验收，检查 git status、thirdparty 与临时文件；汇总 supported/not-tested/failed 和未决项后提交用户实施审查。

## Workflow follow-up

- 用户审查并确认实施完成后，运行 `openspec validate integrate-multica-plugin --strict` 与 `openspec validate --all --strict`。
- 按用户明确指示归档 change，并核对六份 delta 正确合入 `openspec/specs/`。
