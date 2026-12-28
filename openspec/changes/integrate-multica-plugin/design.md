# Design

## Context

需求与范围见 `proposal.md`，行为契约见六份 `specs/<capability>/spec.md`。本设计只解决如何把这些契约转化为可维护的 DSH 插件。

已核实的上游现状：

- `thirdparty/multica` 当前为 commit `424f961ff6a134ef031f9fdf62e6206bfdcd28db`（`v0.17.2-18-g424f961ff`）。
- 前端依赖方向是 `views -> core + ui`，`core` 与 `ui` 相互独立；TanStack Query 管服务端状态，Zustand 管筛选、草稿、弹窗和布局等客户端状态。
- 上游 Run 链路为 Issue → Server 队列 → daemon/Runtime → CLI → Run transcript/comment；Runtime 是“机器 + 一个 CLI”，不是 Agent 本身。
- Claude Code 使用双向 stream-json，Codex 使用 stdio `app-server` JSON-RPC，Antigravity 使用非交互 `-p` 与 stream-json/`--conversation`；Kimi 使用 `kimi acp` 的 ACP JSON-RPC，DeepSeek Harness 使用隔离 `multica` profile 提供的版本化 JSONL stdio。五者启动、模型目录、恢复与取消语义不同，必须保留独立 adapter 或明确的共享协议层。
- 上游 `server/pkg/agent/kimi.go` 已提供 ACP initialize、session/new/resume、session/set_model、当前 turn 过滤、工具归一和错误处理参照；`dsh.go` 与 daemon 的 profile/probe 代码已提供 `--list-models`、`provider/model`、推理等级、execute/cancel 和 profile 门禁参照。
- DeepSeek 的 `--stdio` 来自独立 Multica Runtime profile，裸 `dsh` 不具备该协议。profile 安装会修改另一个 DSH home，必须使用隔离 profile、用户提供的已审查 bundle 和显式确认；缺失、版本不兼容与临时 probe 失败要分别呈现。
- 当前插件实现仍存在视觉与文案债：`src/client/styles.css` 是低层级的中性表单堆叠，内部一级侧栏在 1280px 下挤压详情；`MulticaShell.tsx`、Issue/Inbox/Run overlay 与 ToolView 仍有硬编码英文，`locale/*.json` 只有少量外壳词条，`team-copy.ts` 与 Shell `COPY` 形成平行词典。
- MyCreator 已在真实 DSH 中验证 `--dsw-alias-* → 插件语义令牌`、顶部胶囊导航、32/36px 桌面控件、浅深主题、两行窄屏顶栏与真实浏览器测量方式。Multica 复用这些设计契约和测试方法，保留自身任务密度与品牌，不引入 MyCreator 业务组件依赖。
- 上游前端不是纯 MIT/Apache 2.0：完整 Multica License 对商业嵌入、品牌与版权声明有额外条件；`server/ee`、`packages/ee` 不适用同一许可，本变更不拷贝这两处。

已核实的 DSH 现状：

- 本机 CLI 为 `0.3.0-rc.5`；仓库文档快照较早，实际 `engines.dsh` 必须按最终实测版本确定。
- Bundle 使用 `dsh.bundle.patch`，Host 工具使用 `defineTool + inject: ['tools']`；Client 可通过 `main`、`sidebar.panellist`、`tool.call.toolview` 扩展。
- 双端 Bundle 已在本仓库 MyCreator/Star500 中验证了 `__ModuleLoader__.load`、React 外置和 `connection.fetch.register` 形式；Multica 复用这些交付模式，不自造 UI 或 Host 通道。
- DSH job-controller 文档明确 job 名册和输出环是进程内投影，Host 重启会丢失。因此 Multica Run/SQLite 是权威事实，DSH jobs 只能作为可选观察投影，不能替代持久 Run。

## Goals / Non-Goals

**Goals:**

- 单一 Bundle 内完成本地领域服务、持久化、五类 CLI 执行和 React 工作台，无额外 Go/PostgreSQL/Next.js 运行时。
- 用 MyCreator 已验证的主题与交互契约重塑所有核心页面，并以单一 locale 服务消除中英文遗漏和重复词典。
- 为五类 Runtime 提供真实动态模型目录、完整模型 ID 与可选推理等级，模型选择必须在 prompt 前生效。
- 让上游叶子组件尽可能逐字复用，平台差异集中在可审阅覆盖层，所有功能与文件可追踪。
- Run 的受理、观察、取消、重启恢复和最终回写彼此独立，浏览器或 DSH 工具调用断开不会误杀后台任务。
- 默认测试不读取真实用户 CLI 凭据、不启动真实 Agent，真实 smoke 只使用临时仓库并需显式授权。

**Non-Goals:**

- 不建立与本地 SQLite 并行写入的第二套远端状态机；未来远端协作只能通过新的 change 替换数据访问实现。
- 不为追求“原样复用”而拖入计费、IM、协同文档、移动、Electron 或完整 VCS 依赖闭包。
- 不实现通用终端录屏、GUI 自动化或任意进程注入；只支持受管 CLI 协议。
- 不新增直连模型 API 的第二套执行链路，不把 DeepSeek Runtime profile 的安装视为默认副作用。
- 不让 Multica 在运行时导入 MyCreator 的 Client、样式表或业务组件；参照其设计契约，插件各自独立发布。
- 不把 Multica 的 Run 直接等同于 DSH Session，也不把 DSH jobs 的瞬时输出等同于持久执行转录。

## Decisions

### D1. 单包双端 Bundle 与目录边界

采用仓库根 `MulticaPlugin/`，包名 `dsh-multica-plugin`。首版只承诺在实际安装并通过验收的 DSH 0.3.x 范围上发布，目标实测基线为 `0.3.0-rc.5`；Node 下界遵循该 DSH 版本要求并覆盖 `node:sqlite`，候选为 `>=24.22.3`。若 npm 没有对应 dev 包，先选择已发布版本做类型检查，再收紧 `engines.dsh` 到真实实测下界，不 pin 未发布版本。

```text
MulticaPlugin/
  package.json                       # dsh.bundle + dsh.client + exports + engines
  package-lock.json
  cordis.patch.yml                   # id: multica, name: dsh-multica-plugin
  tsconfig.json
  LICENSE / NOTICE / README.md / icon.svg
  locale/{zh-CN,en}.json
  migrations/                        # 仅 SQL；编号、升级与回滚说明
    0001_initial.sql
    0002_model_selection.sql         # Agent/Run 推理等级与实际模型快照
  upstream/
    manifest.json                    # 基线、功能、文件、覆盖层、测试、许可映射
    packages/
      ui/...                         # 原相对路径的逐字拷贝
      core/...
      views/...
  overlays/
    packages/
      core/api/...                   # DSH Host API client 适配
      core/realtime/...              # 持久事件轮询 → Query cache
      views/navigation/...           # DSH 工作台导航
      views/platform/...             # DSH 主题、窗口和存储适配
      views/issues/components/issue-detail.tsx
                                     # 只裁掉明确不支持的面板，保留核心结构
  src/
    shared/
      contracts/                     # DTO、请求/响应、错误、事件 envelope、Zod schema
      domain/                        # 状态、优先级、过滤、Inbox/Run 纯规则
      runtime-protocol/              # ProviderEvent、RunEvent、usage、capability、ModelDescriptor 类型
      agent-bridge-protocol/         # 受控 Agent 回写/委派的版本化消息
      index.ts
    host/
      index.ts                       # name/inject/Config/apply；组合根
      config.ts                      # Schemastery 与加载期校验
      lifecycle.ts                   # 启停、HMR、恢复和有序清理
      db/
        database.ts                  # node:sqlite、WAL、busy timeout
        migrate.ts                   # 事务迁移与备份点
        transaction.ts               # 单写者队列、CAS、幂等键
        outbox.ts                    # 同事务领域事件、游标与保留策略
      modules/
        workspace/{service,repository}.ts
        issue/{service,repository,rules}.ts
        inbox/{service,repository,rules}.ts
        team/{agent-service,runtime-service,squad-service}.ts
        run/{service,repository,scheduler,recovery}.ts
      agent/
        supervisor.ts                # Provider 无关执行生命周期
        process.ts                   # spawn、AbortSignal、进程组/树
        process-unix.ts / process-windows.ts
        stream.ts                    # 有界按行读取、半行拼接、背压
        normalize.ts                 # ProviderEvent → RunEvent
        redact.ts                    # 秘密与敏感路径脱敏
        workdir.ts                   # worktree/in-place 与路径锁
        providers/
          claude.ts / claude-protocol.ts
          codex.ts / codex-rpc.ts
          antigravity.ts / antigravity-protocol.ts
          acp-client.ts / acp-protocol.ts # 有界 ACP JSON-RPC、会话与权限请求
          kimi.ts / kimi-protocol.ts     # Kimi 工具、模型与当前 turn 归一
          dsh.ts / dsh-protocol.ts       # 版本化 JSONL、模型目录、execute/cancel
          dsh-profile.ts                 # 隔离 profile 的 probe 与显式安装门禁
          models.ts                      # ModelDescriptor 归一与目录失效处理
        bridge/
          server.ts                  # 仅本机 socket/named pipe 的 Run 回写入口
          token.ts                   # Run 级随机凭据与撤销
          cli.ts                     # 供受管 Agent 显式调用的 TS Node helper
      routes/
        register.ts                  # connection 延迟注入与卸载清理
        api.ts                       # /api/multica 一元命令/查询
        events.ts                    # afterSeq 增量读取/reset 语义
        assets.ts                    # 附件/日志的路径与大小边界
      tools/
        register.ts                  # 六个 defineTool
        presenters.ts                # 纯 presentCall/presentResult
      jobs.ts                        # 可选 DSH jobs 观察投影，不是 Run 真相
      secrets.ts                     # DSH credentials 适配/非持久降级
    client/
      index.tsx                      # slots 注册、样式与资源清理
      app/MulticaShell.tsx            # 顶部一级导航、工作区和路由状态
      app/routes.ts                  # inbox/issue/team/run 内部路由
      app/locale.ts                  # ctx.locale 注册、订阅、回退与格式化
      app/copy.ts                    # 类型化词典键与共享 UI 文案选择器
      api/host-client.ts             # 请求、取消、契约校验与错误码本地化
      api/event-source.ts            # 增量轮询、快照重置、可见性
      platform/
        navigation.tsx               # AppLink/useNavigation 等 DSH 实现
        auth.ts                      # 本地 owner，不伪造成远端账号
        workspace.ts                 # 当前 Workspace 与 cwd
        preferences.ts               # 仅持久 UI 偏好/草稿/布局
        theme.ts                     # DSH 主题 → Multica token
      ui/
        PanelIcon.tsx / ErrorBoundary.tsx / ConfirmDialog.tsx
        Button.tsx / Select.tsx / Badge.tsx / Notice.tsx / EmptyState.tsx
        ModelPicker.tsx              # 分组搜索、完整 ID、默认模型与推理等级
      styles.css                     # .multica-plugin 作用域、DSH alias → 语义 → 组件令牌
  scripts/
    build.mjs                        # 合并镜像/覆盖层并构建 Host/Client/公共入口
    check-bundle.mjs                 # React 外置、导入边界与 ModuleLoader 检查
    upstream-check.mjs               # 只读基线/哈希/闭包/许可检查
    upstream-sync.mjs                # 候选报告与显式接受，不写 thirdparty
    real-agent-smoke.mjs             # 默认拒绝，需显式开关与 provider
  test/
    domain/*.test.ts
    host/*.test.ts
    client/*.test.tsx
    contract/*.test.ts
    fixtures/
      providers/{claude,codex,antigravity,kimi,dsh}/*.jsonl
      fake-cli/*.ts                  # 由 Node 24 执行，不解析真实 CLI
    client/{visual-contract,i18n-contract}.test.ts
    e2e/*.md                         # 人工 DSH/真实 CLI 验收脚本与记录模板
```

`lib/index.js`、`lib/client.js` 和公共入口由 esbuild 生成；Client 使用 `window.__ModuleLoader__.load({ id: 'dsh-multica-plugin', factory })`，React/ReactDOM 与 DSH 平台包外置。`.cache/multica-client/` 是每次构建重新生成的合并源码，不作为手工编辑位置，也不进入发布包。

备选方案：

- 直接嵌入上游 Next.js/Electron：会增加重复运行时并绕开 DSH 生命周期，拒绝。
- 直接调用上游 Go daemon：违背全 TS 和轻量 Bundle 目标，拒绝。
- 整仓拷贝后自由修改：升级无法定位语义差异，拒绝；改为选择性镜像 + 覆盖层。

### D2. 总体架构与依赖方向

```text
┌──────────────────────────── DeepSeek Harness Desktop / Web ────────────────────────────┐
│                                                                                        │
│  ┌──────────────────────────── Web Client ──────────────────────────────────────────┐  │
│  │ DSH slots: main / sidebar.panellist / tool.call.toolview                         │  │
│  │                                      │                                           │  │
│  │ MulticaShell ──> upstream views ────> upstream core queries/stores               │  │
│  │      │                │                       │                                  │  │
│  │      │                └────> upstream ui (独立、无 Host/Node)                     │  │
│  │      │                                        │                                  │  │
│  │ DSH navigation/auth/theme/platform overlays    │                                  │  │
│  │ HostClient + EventSource <─────────────────────┘                                  │  │
│  └───────────────────┬──────────────────────────────────────────────────────────────┘  │
│                      │ DSH authenticated connection.fetch                              │
│  ┌───────────────────▼──────────────────────────── Host ─────────────────────────────┐ │
│  │ Cordis apply/effect/inject                                                        │ │
│  │  ┌──────────────┐   ┌──────────────────────────────────────────────────────────┐  │ │
│  │  │ defineTool x6│──>│ Application services                                     │  │ │
│  │  └──────────────┘   │ Workspace / Issue / Inbox / Team / Run                  │  │ │
│  │  /api/multica ─────>│  validation → transaction → notifications/outbox        │  │ │
│  │                     └───────────────┬───────────────────────────┬──────────────┘  │ │
│  │                                     │                           │                 │ │
│  │                           ┌─────────▼─────────┐       ┌─────────▼──────────────┐  │ │
│  │                           │ SQLite + outbox   │       │ Run Scheduler          │  │ │
│  │                           │ authoritative     │       │ capacity/lease/recovery│  │ │
│  │                           └───────────────────┘       └─────────┬──────────────┘  │ │
│  │                                                                 │                 │ │
│  │                     ┌───────────────────────────────────────────▼──────────────┐  │ │
│  │                     │ Agent Supervisor                                         │  │ │
│  │                     │ workdir lock / process tree / stream / redact / finalize │  │ │
│  │                     └───────────────┬───────────────┬───────────────┬──────────┘  │ │
│  │                          Claude / Codex / Antigravity / Kimi ACP / DSH stdio       │ │
│  │                                     │               │               │             │ │
│  │                     ┌───────────────▼───────────────▼───────────────▼──────────┐  │ │
│  │                     │ Run-scoped Agent Bridge (socket + token; optional tools) │  │ │
│  │                     └──────────────────────────────────────────────────────────┘  │ │
│  └───────────────────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────────────────────┘
                                           │ spawn only; existing CLI login
                       ┌───────────┬───────────┬───────────┬───────────┐
                       ▼           ▼           ▼           ▼           ▼
                   claude CLI  codex CLI   agy CLI     kimi acp    dsh --profile multica
                   stream-json app-server  stream-json ACP JSON-RPC JSONL stdio
```

依赖约束由构建脚本检查：

```text
upstream/views ──> upstream/core + upstream/ui
upstream/core  ──> shared/contracts + shared/domain（仅经适配入口）
upstream/ui    ──> React/已声明 UI 依赖；不得依赖 core、Host 或 Node
Client DSH层  ──> views + shared/contracts
Host modules  ──> shared/domain + shared/contracts + db
Agent adapters──> shared/runtime-protocol + process/stream；不得 import React
shared/*      ──> 不得 import DSH、Node、React 或插件业务实现
```

公共代码采用“单包内公共库 + 稳定 subpath export”，不另建 monorepo：

| 公共入口/模块 | 内容 | 消费者 | 是否对外导出 |
| --- | --- | --- | --- |
| `dsh-multica-plugin/contracts` | DTO、错误、请求响应、事件 envelope、schema 版本 | Host、Client、其他插件 | 是，语义化版本 |
| `dsh-multica-plugin/domain` | Issue 状态、Run 状态、通知/过滤/队列纯函数 | Host、Client 测试 | 是，纯 TS |
| `dsh-multica-plugin/runtime-protocol` | ProviderEvent、RunEvent、capabilities、usage | Adapter、Supervisor、测试 | 是，仅类型和纯 schema |
| `src/host/db` | 迁移、事务、幂等、outbox | Host 各模块 | 否，避免承诺存储内部 API |
| `src/host/agent/process` | 进程树、流读取、取消和清理 | 三个 adapter | 否，安全敏感内部库 |
| `src/shared/agent-bridge-protocol` | Agent 回写/委派请求响应 | Host bridge、CLI helper | 内部版本化，不作为普通公共 API |
| `upstream/packages/ui` | 按钮、弹窗、菜单、图标、Markdown、token | 所有 views | 原样镜像，不单独发包 |
| `upstream/packages/core` | Query keys、mutations、客户端 stores | views | 选择性镜像，不单独发包 |

### D3. 持久化、事务与事件投影

选择 Node.js 内置 `node:sqlite`，避免 Electron/Node ABI 原生依赖。SQL 只描述 schema，全部业务规则在 TS。数据库打开时设置 WAL、合理 busy timeout 与外键检查；关系删除显式按事务执行，不使用隐式级联代替领域清理。

核心表：

| 聚合 | 表 | 关键约束 |
| --- | --- | --- |
| Workspace | `workspaces`、`members`、`workspace_counters` | slug、活跃成员、Issue prefix/下一编号 |
| Issue | `issues`、`projects`、`labels`、`issue_labels`、`issue_relations` | `workspace_id + number` 唯一、`revision`、关系无环由 TS 事务检查 |
| Discussion | `comments`、`subscriptions`、`attachments` | 作者类型/ID、父评论、来源 Run、内容寻址附件 |
| Inbox | `inbox_items`、`inbox_snoozes`、`notification_preferences` | recipient + workspace 索引、按 Issue 聚合、阅读/归档独立 |
| Team | `agents`、`runtimes`、`squads`、`squad_members` | 活跃名称唯一、Runtime provider+machine 唯一、Squad leader；Agent 可选推理等级，Runtime 目录存 ModelDescriptor |
| Run | `runs`、`run_events`、`runtime_sessions`、`run_workdirs` | 状态 CAS、attempt/retry_of、Provider session、PID/启动指纹、请求与实际模型快照 |
| 基础设施 | `schema_migrations`、`idempotency_keys`、`event_outbox`、`ui_preferences` | 请求幂等、全局单调 seq、客户端偏好与服务端数据分离 |

写入规则：

1. 每个领域变更由单一 Host 写者队列进入事务；在事务内校验 workspace、revision、权限、状态迁移和幂等键。
2. Issue 评论、Run 终态、Inbox 通知与 `event_outbox` 在同一事务提交，避免“评论已存在但通知丢失”。
3. Run claim 使用带预期状态的 CAS：`queued → dispatched` 必须写入唯一 lease；进程启动成功后才进入 `running`。
4. 高频流事件先按约 50ms 小批次合并写入，终态 flush 必须等待本批完成；单行、单事件和单 Run 保留量均有限制。
5. `event_outbox` 携带 `seq`、`workspaceId`、`type`、`entityId`、`entityVersion`；Client 的 cursor 太旧或无法识别时返回 `reset: true` 与快照需求，而非静默缺事件。
6. Client 的 TanStack Query cache 只保存可重建投影；Zustand/localStorage 只保存筛选、草稿、面板尺寸等，不落另一份 Issue/Run 权威数据。

默认状态布局：

```text
$DSH_HOME/plugins/dsh-multica-plugin/
  state.sqlite3
  attachments/<sha256...>
  run-logs/<run-id>.jsonl
  worktrees/<workspace-id>/<issue-identifier>/<run-id>/
  bridge/<run-id>.sock                 # Windows 使用当前用户 named pipe
  backups/                             # 迁移前备份，不含 DSH credentials 副本
```

秘密不写入上述数据库或日志。`ctx.credentials` 的实际当前 API 在实施前置任务中核实后封装；不可用时敏感环境变量只能以“本次进程有效”的非持久模式使用，UI 明示重启后需重输。

备选方案：JSON 文件事件库实现简单，但无法可靠支持并发 CAS、过滤、关系和部分写入恢复，因此不采用。

### D4. Host API、工具面与长任务边界

Host 仅经 `connection.fetch.register` 注册 `/api/multica` 与必要的附件/日志读取路由。采用一元命令/查询 envelope，目的是让上游 `core/api/client.ts` 通过一个覆盖层映射到 DSH，而不是在 Host 再实现一套匿名 Next.js REST 服务。

```ts
interface MulticaRequest<T> {
  contractVersion: 1
  action: string
  workspaceId?: string
  requestId: string                 // 变更幂等；查询也用于诊断
  payload: T
}

interface MulticaError {
  code: string
  message: string
  field?: string
  retryable: boolean
  revision?: number
}
```

主要 action：

| 领域 | actions |
| --- | --- |
| UI/Workspace | `ui.heartbeat`、`ui.consumeIntent`、`workspace.list/create/update/switch` |
| Issue | `issue.list/get/create/update/delete/comment/subscribe/unsubscribe/relation.add/relation.remove` |
| Inbox | `inbox.list/count/read/unread/archive/restore/snooze/unsnooze/bulk/preferences.get/preferences.set` |
| Team | `agent.list/get/create/update/archive/restore`、`runtime.list/probe/models`、`member.list`、`squad.list/create/update/archive` |
| Run | `run.list/get/events/dispatch/cancel/retry/steer` |
| 事件 | `events.pull(afterSeq, limit, workspaceId)`；变更响应同时返回最新 seq 触发即时拉取 |

六个 DSH 工具复用同一 application service，不经过 HTTP 自调用：

| 工具 | 行为 | 返回时机 |
| --- | --- | --- |
| `multica_open` | 生成一次性 UI intent，定位 Workspace/Inbox/Issue/Team/Run | Client 就绪后立即返回 intent；headless 返回 `clientReady:false` |
| `multica_workspace` | list/create/update/switch | 事务完成后 |
| `multica_issue` | CRUD、评论、订阅、关系 | 受理/事务完成后；分派只返回关联 Run |
| `multica_inbox` | 查询、阅读、归档、Snooze、批量与偏好 | 实际变更计数产生后 |
| `multica_team` | Agent/Runtime/Member/Squad 查询和受控管理 | 配置或检测结束后 |
| `multica_run` | dispatch/list/get/events/cancel/retry/steer | dispatch 在持久 queued 后返回，不等待模型完成 |

取消边界：

- 查询/同步变更响应 `exec.signal` 与 HTTP `Request.signal`。
- `run.dispatch` 完成数据库受理后，Run 由独立 `AbortController` 和 lease 管理；原调用取消不撤销已受理事实。
- `run.cancel` 只通过 Run ID 请求 supervisor；queued 用数据库 CAS，running 先走 Provider interrupt，再清理进程树。
- `events.pull` 是有界短请求，活跃页面默认 1s、隐藏页面 5s，并可由本地变更立即触发；不假设未验证的 DSH SSE/WebSocket API。
- 若当前 DSH 版本的 `ctx.jobs.start` 类型与注册方式经前置任务确认，则为由 DSH 会话触发的 Run 注册可选 job 投影；RunService 仍是权威，Host 重启后从 SQLite 恢复，而非依赖 job 环。

`presentCall` / `presentResult` 保持纯函数。UI intent 有单调 `seq`，仅实时工具完成卡消费；历史 ToolView 只展示当时的持久结果，轮询只拉取尚未确认的最新 intent。

### D5. Issue、Inbox 与 Squad 领域服务

Issue 状态与 Run 状态使用独立纯状态机：

```text
Issue: backlog/todo ──> in_progress ──> in_review ──> done
            │               │             │             │
            │               └──> blocked──┘             │
            └────────────────────> cancelled <──────────┘
（这些是可编辑状态集合，不代表每次编辑自动创建 Run。）

Run:   queued ──> dispatched ──> running ──> completed
          │           │             ├──────> failed
          │           │             └──────> cancelled
          │           └────> queued（仅未启动且可安全重投）
          └────────────────────────> cancelled

retry/fresh 永远创建 retry_of 指向旧 Run 的新记录，不把终态改回 running。
```

关键编排：

- 创建者、负责人、评论者和直接提及者自动订阅；自己的动作不通知自己。
- Agent/Squad 分派在 `todo` 等自动启动状态且无 blocker 时创建 Run；offline 只导致 queued，不改变目标 Runtime。
- blocker 全部进入 done/cancelled 后，由领域事件重新评估待启动 Issue；循环检测与启动判断在同一事务使用一致数据。
- Run 成功时写带来源的结果评论；仅当 Issue 仍由该工作流处于 `in_progress` 且无其他活跃 Run 时移到 `in_review`。无有效答复不得伪造交付。
- Run 最终失败且无其他活跃/重试 Run 时，默认把 `in_progress` 回退 `todo` 并产生 `task_failed` 通知。
- Squad 分派只启动 leader。leader 可通过 Run-scoped Agent Bridge 将明确子任务委派给同 Squad 成员；Host 校验 leader、成员、目标 Issue、权限和并发后创建新 Run。Agent 不得通过 bridge 任意执行 shell，只能调用白名单领域动作。

Run-scoped Agent Bridge 使用 Node `net` 的本机 socket/named pipe，目录权限为当前用户，消息带版本、随机 Run token、Run/Agent/Workspace ID 和请求 ID。token 只进入受管进程环境，不进入 prompt、日志或数据库明文；Run 终态即撤销。它复用上游 `MULTICA_TOKEN` 的最小权限思想，但使用独立 `DSH_MULTICA_*` 名称，避免与真实 Multica 部署混淆。

### D6. 五类 Provider Adapter、模型目录与进程监管

公共接口统一语义，但模型目录、会话和权限能力由 Provider 自己声明：

```text
probe()        → executable/version/capabilities/available/error
models()       → { status, items: ModelDescriptor[], currentModelId?, error? }
execute()      → AsyncIterable<ProviderEvent> + final result
steer()        → supported=false 或明确 receipt
interrupt()    → Provider 级停止确认或 unsupported
```

`ModelDescriptor` 至少包含 `id`、`label`、`provider?`、`isDefault`、`efforts[]`；effort 包含稳定 ID、显示名与可选默认项。DSH 的 `id` 保留完整 `provider/model`，Kimi 保留 ACP 返回的 `modelId`，不得拆分后猜测重组。Runtime 同时保存 `catalogStatus`、`catalogUpdatedAt` 和脱敏 `catalogError`，目录为空与 Runtime 离线是两个不同状态。

Agent 持久化 `modelId` 与可空 `reasoningEffort`，dispatch 时把二者复制到 Run 的不可变配置快照；Run 另存 Provider 返回的 `effectiveModelId` 与 `effectiveReasoningEffort`（若支持）。切换 Runtime 同时清模型和 effort，切换模型清理不兼容 effort。目录不可用时只允许“跟随 Runtime 默认”或明确的高级模型 ID 配置；任何显式选择在 prompt 前被拒绝都使启动失败，不能悄悄改用默认模型。

| Provider | 启动/协议 | 模型、会话与 steering | TS 重写的主要上游参照 |
| --- | --- | --- | --- |
| Claude Code | `claude -p`，双向 `--output-format stream-json --input-format stream-json`，持续 drain stdout，stdin 支持控制帧 | 按 CLI 实际目录/参数应用模型；`--resume <session>`；仅在 control/turn 回执匹配时确认 steer | `server/pkg/agent/claude.go`、`claude_process.go`、`claude_supplement.go` |
| Codex | `codex app-server --listen stdio://`，串行写 JSON-RPC，处理 initialize/thread/turn 与服务端请求 | 按 app-server 实际能力读取并应用模型；`thread/start`、`thread/resume`、`turn/start`、`turn/steer`、`turn/interrupt` | `server/pkg/agent/codex.go`、`codex_process.go` |
| Antigravity | `agy -p <prompt> --output-format stream-json`，有界 log/transcript 读取，半行处理 | 完整模型/推理变体作为独立 ID；`--conversation <id>`；hook steering 只有明确回执才算成功 | `server/pkg/agent/antigravity.go`、`antigravity_supplement.go` |
| Kimi | `kimi acp`，有界 ACP JSON-RPC 2.0，initialize 后 session/new 或 session/resume，只接受当前 prompt turn 的更新 | `models.availableModels` + `session/set_model`；可选 `session/set_config_option` 应用 effort；`session/cancel` 或明确不支持回执 | `server/pkg/agent/kimi.go`、`kimi_test.go`、`hermes.go` 的 ACP transport |
| DeepSeek Harness | `dsh --profile multica --stdio`，版本化 JSONL execute/cancel；`--probe` 验证 profile，`--list-models` 读取目录 | 完整 `provider/model` + `reasoning_effort`；execute 返回 session、effective model、usage 和 resume_rejected | `server/pkg/agent/dsh.go`、`dsh_test.go`、`server/internal/daemon/dsh_profile.go`、`agents_probe.go` |

Kimi 与 DSH 的设计补充：

- ACP 共享层只负责 JSON-RPC framing、请求 ID、串行写、有界读、initialize、session 生命周期和服务端请求，不把 Kimi 误当作 Claude stream-json。Kimi 专属归一处理工具标题、当前 turn 过滤、历史回放去重、provider stderr 与空输出；恢复失败后 fresh fallback 必须可见。
- ACP `request_permission` 接入既有 Run 权限边界。默认模式不自动批准；`isolated-autonomous` 只能选择用户事前授权且对方实际提供的选项，无法安全映射时返回可见失败，不能编造批准回执。
- DSH 固定使用隔离 `multica` profile，禁止复用当前桌面/CLI 默认 profile。Runtime probe 分别报告 CLI 缺失、profile 缺失、需要手工修复、协议不兼容和暂时不可用。
- `dshProfileBundle` 默认为空。只有用户给出已审查的目录、tarball 或明确包来源并再次确认后，Host 才执行 `dsh plugin --profile multica add <bundle>`；安装失败保留原状态，成功也必须重新 probe。该流程不自动安装 DSH CLI、不覆盖已有 profile、不读取或打印模型凭据。
- 模型目录 probe 与执行 probe 分开限时和隔离失败；单个 Runtime 的目录失败不阻塞其他 Runtime，也不把旧目录标为刚验证。Agent 编辑可手动刷新目录，Run 启动只做有界的选择验证，不长时间等待全量目录。

安全与兼容规则：

- 只用 `spawn(executable, argv)`，不经过 shell；固定协议参数由 adapter 控制，用户自定义参数不能覆盖 `acp`、`--profile`、`--stdio`、结构化传输、会话恢复等托管参数。
- Runtime probe 分别验证结构化协议、恢复、steering 和模型目录能力；不得只凭 `--version` 或 help 文本把 Kimi/DSH 标为可执行，版本未知时关闭未证实能力。
- 上游 Claude 的 `bypassPermissions`、Kimi 的权限请求自动授予与 Antigravity 的自主执行参数只作为协议参照。本插件将它们归入显式 `isolated-autonomous` 权限配置，默认不启用；in-place 每次确认。Codex 的 sandbox/approval 参数以被检测 CLI 的实际 app-server 能力为准。
- 默认复用 CLI 自己的用户级登录，不复制 OAuth/key 文件，不打包模型凭据。首版不做完整 MCP 配置合并、Cursor 登录同步或 Codex 凭据复制；ACP/DSH MCP 能力仅在已有配置模型支持时按声明转发。
- 每个 Run 保存 PID、进程启动指纹、workdir、lease、Provider session 与模型快照。取消先 Provider interrupt/cancel，再对 Unix 进程组或 Windows 进程树发送终止，默认 2s 后强杀并最多 10s 确认清理；失败进入可诊断状态。
- stdout/stderr 使用有界 reader，秘密值先脱敏再持久化；Kimi 历史回放、DSH 非匹配 request_id、未知 frame 均有界处理。最终输出、工具输出和“日志预览”分离，避免将命令输出重复拼成 Agent 答复。
- Host 正常重载时停止新 claim，queued 保留，active Run 进入受控停止/恢复流程；崩溃恢复先核对进程指纹，无法确认旧执行已结束时禁止重复启动。

备选方案：以 DSH Host 内嵌 sessionController 代替独立 Runtime profile 可减少一次安装，但会把 Multica Run 与当前用户会话、工具审批和 Host 生命周期耦合，且没有上游 `dsh.go` 的统一协议边界，本轮不采用。

### D7. 前端镜像、覆盖层与逐文件同步

#### 7.1 三种复用方式

- `verbatim`：纯 UI、图标、token、纯工具函数，字节不变。
- `overlay`：需要替换 Next.js 导航、认证、网络、桌面平台或裁掉非目标面板的文件。`overlays/` 保持同相对路径，构建时覆盖合并目录中的对应文件；原上游镜像仍保留用于 diff。
- `rewrite-ts`：Go Server/daemon 不拷入运行包，只在清单记录 Go 参照与 TS 目标、fixture 和测试。

适配文件必须保留来源与“已修改”声明；完整 LICENSE/NOTICE 随源码和发布物分发。不得复制 `server/ee` 或 `packages/ee`。

#### 7.2 功能到文件的首版映射基线

下表是入口级最小登记，不代表只拷贝这些文件；同步脚本会计算其本地依赖闭包，所有闭包项也必须进入 manifest 或有明确依赖/排除记录。

| 功能 id | 上游入口/参照 | 插件落点与方式 | 核心验证 |
| --- | --- | --- | --- |
| `shell.main` | `packages/views/layout/app-shell-context.tsx`、`layout/panel-nav.tsx` | `src/client/app/MulticaShell.tsx` + `overlay` | 一级导航、返回对话、工作区隔离 |
| `inbox.page` | `packages/views/inbox/components/inbox-page.tsx` | 同路径镜像 + Inbox Host overlay | 三分栏/分栏降级、选中与下一条 |
| `inbox.list` | `inbox-list.tsx`、`inbox-list-item.tsx`、`inbox-tabs.tsx` | 优先 `verbatim` | 聚合、未读、过滤、归档 |
| `inbox.actions` | `use-leave-inbox-row.ts`、`use-inbox-snooze.ts`、`inbox-snooze-menu.tsx` | `verbatim/overlay` | Snooze、撤销、批量 |
| `inbox.state` | `packages/core/inbox/{queries,mutations,filter-store,selection-store}.ts`、`types/inbox.ts` | core API/realtime `overlay` | cache key、未读数、游标重置 |
| `issue.surface` | `packages/views/issues/surface/issue-surface.tsx`、`components/list-view.tsx`、`board-view.tsx` | 入口 `overlay`，共享单元格优先 `verbatim` | 列表/看板同源、拖动与过滤 |
| `issue.detail` | `packages/views/issues/components/issue-detail.tsx` | `overlay`：保留描述/属性/评论/关系/Run，裁掉 VCS/计费/协同等 | 详情、评论、修订冲突 |
| `issue.create` | `packages/views/modals/create-issue.tsx`、`create-issue-dialog.tsx` | `overlay` | 创建、分派、幂等、草稿 |
| `issue.state` | `packages/core/issues/{queries,mutations,blockers}.ts`、`types/issue.ts` | core API `overlay`；纯规则 `verbatim` | 事务、关系、订阅、cache 回滚 |
| `issue.activity` | `components/comment-card.tsx`、`comment-input.tsx`、`process-activity-block.tsx` | `verbatim/overlay` | Markdown、提及、来源 Run |
| `run.log` | `issues/components/execution-log-section.tsx`、`issue-runs-dialog.tsx`、`issue-run-timeline.tsx` | `verbatim/overlay` | 活跃优先、取消、重试、用量 |
| `run.transcript` | `common/task-transcript/agent-transcript-dialog.tsx`、`build-steps.ts`、`trace-event-presenter.ts`、`redact.ts` | 展示优先 `verbatim`，数据来源 `overlay` | 流式转录、工具详情、截断/脱敏 |
| `team.agents` | `agents/components/agents-page.tsx`、`agent-detail-page.tsx`、`create/manual-create-agent-page.tsx` | `overlay`，不引入 AI builder | CRUD、Runtime/模型切换、归档 |
| `team.runtimes` | `runtimes/components/runtimes-page.tsx`、`runtime-detail-page.tsx`、`runtime-list.tsx`、`runtime-machines.tsx` | `overlay`，去掉云 Runtime/远程升级 | 五 CLI 检测、模型目录、状态、负载 |
| `team.models` | `packages/views/agents` 模型选择器与 `packages/views/runtimes` 模型工具 | `src/client/ui/ModelPicker.tsx` + Host models overlay | 完整 ID、分组搜索、默认项、effort、失效清理 |
| `team.members` | `members/member-detail-page.tsx`、`member-profile-card.tsx` | `overlay` 为本机 owner 只读身份 | 不显示虚假邀请/多人状态 |
| `team.squads` | `squads/components/squads-page.tsx`、`squad-detail-page.tsx` | `overlay` 为本地 Agent 编组 | leader 分派与成员委派 |
| `provider.claude` | 上游 `server/pkg/agent/claude*.go` | `src/host/agent/providers/claude*.ts`，`rewrite-ts` | golden stream、resume、interrupt、清理 |
| `provider.codex` | 上游 `server/pkg/agent/codex*.go` | `src/host/agent/providers/codex*.ts`，`rewrite-ts` | JSON-RPC、thread/turn、steer、恢复 |
| `provider.antigravity` | 上游 `server/pkg/agent/antigravity*.go` | `src/host/agent/providers/antigravity*.ts`，`rewrite-ts` | stream/tool、conversation、空输出诊断 |
| `provider.kimi` | 上游 `server/pkg/agent/kimi*.go`、`hermes*.go` | `src/host/agent/providers/{acp-*,kimi*}.ts`，`rewrite-ts` | ACP、当前 turn、模型、取消、恢复、权限 |
| `provider.dsh` | 上游 `server/pkg/agent/dsh*.go`、`server/internal/daemon/{dsh_profile,agents_probe}.go` | `src/host/agent/providers/{dsh*,dsh-profile}.ts`，`rewrite-ts` | profile/probe、模型目录、JSONL、取消、恢复 |
| `backend.issue` | `server/internal/service/issue.go`、`issue_trigger.go`、`issue_blocker.go` | `src/host/modules/issue/*`，`rewrite-ts` | 编号、事务、触发、阻塞 |
| `backend.inbox` | `server/internal/handler/inbox*.go` 与 Inbox 领域参照 | `src/host/modules/inbox/*`，`rewrite-ts` | 通知规则、聚合、归档/Snooze |
| `backend.run` | `server/internal/service/task.go`、`task_claim_decision.go`、`server/internal/handler/task_cancellation_actor.go` | `src/host/modules/run/*`，`rewrite-ts` | CAS、并发、取消、恢复 |

#### 7.3 manifest 记录模型

```json
{
  "schemaVersion": 1,
  "upstream": {
    "repository": "https://github.com/multica-ai/multica",
    "commit": "424f961ff6a134ef031f9fdf62e6206bfdcd28db",
    "description": "v0.17.2-18-g424f961ff",
    "licenseSha256": "<generated>",
    "noticeSha256": "<generated>"
  },
  "features": [
    {
      "id": "inbox.page",
      "entries": ["packages/views/inbox/components/inbox-page.tsx"],
      "pluginEntries": ["src/client/app/MulticaShell.tsx"],
      "tests": ["test/client/inbox-page.test.tsx"]
    }
  ],
  "files": [
    {
      "source": "packages/views/inbox/components/inbox-list.tsx",
      "mirror": "upstream/packages/views/inbox/components/inbox-list.tsx",
      "mode": "verbatim",
      "sourceSha256": "<generated>",
      "mirrorSha256": "<generated>",
      "features": ["inbox.list"],
      "tests": ["test/client/inbox-list.test.tsx"]
    },
    {
      "source": "server/pkg/agent/claude.go",
      "target": "src/host/agent/providers/claude.ts",
      "mode": "rewrite-ts",
      "sourceSha256": "<generated>",
      "features": ["provider.claude"],
      "tests": ["test/host/claude-adapter.test.ts"]
    }
  ]
}
```

构建合并顺序固定为“`upstream/` 镜像 → `overlays/` 同路径覆盖 → `src/client` DSH 入口”。所有源码导入只能解析到合并目录、显式 npm 依赖或 DSH 外置模块；禁止运行时回读 `thirdparty/`。

#### 7.4 升级流程

```text
用户/维护者另行更新只读留档，或提供新的只读上游 checkout
                         │
                         ▼
       upstream:check --candidate <commit> --source <dir>
                         │
             只读扫描 + 哈希 + import 闭包 + license diff
                         ▼
        .cache/upstream/<commit>/report.json + report.md
             │           │             │            │
          added        modified       deleted    overlay conflict
             │           │             │            │
             └───────────┴──── 按功能人工审阅 ───────┘
                         │
                         ▼
             upstream:sync --accept <report-id>
          仅接受已审阅 verbatim 项；协议/overlay 冲突必须手工解决
                         │
                         ▼
       对应功能测试 + adapter fixtures + verify + 真实 DSH/CLI 验收
                         │
                         ▼
              全部通过才更新基线 commit 与发布说明
```

同步命令永不 `git pull`、checkout 或写 `thirdparty/multica`。候选来源可以是另一个只读 checkout；基线不一致时仍可生成 diff，但不能直接标记升级完成。

备选方案：每次整文件手工复制并搜索 import 成本低，但无法证明依赖闭包和协议参照已审阅，因此只保留为同步工具失败时的人工排查手段，不作为常规流程。

### D8. 界面设计、国际化与视觉验收

设计方向：面向需要同时处理任务、通知和多个 Agent 的本机用户，形成“清醒、精密的本机智能体指挥中心”。记忆点是 MyCreator 式顶部胶囊导航、薄荷色激活状态与连续工作表面；桌面保持协作工具密度，触屏保留足够点击区。保留 Multica 名称、Logo、版权和上游品牌色，样式限定 `.multica-plugin`，不依赖 MyCreator 运行时。

#### 8.1 三层主题令牌

```text
DSH body / body[data-ds-dark-theme] 的 --dsw-alias-*
  → .multica-plugin 的 --multica-{bg,surface,surface-2,text,muted,accent,...}
  → --multica-{button,input,card,badge,modal,notice}-*
```

| 语义 | 取值与用途 |
| --- | --- |
| 背景与表面 | `bg`、`surface`、`surface-2`、`popover` 分别映射 DSH base/layer 令牌并带浅色、深色 fallback，三层计算颜色必须可区分 |
| 文字 | `text`、`muted` 分别映射主/次标签；成功文字与品牌填充分开，正文/占位对比度 ≥ 4.5:1 |
| 交互 | `hover`、`active`、`focus`、`control-border` 映射 DSH interactive 令牌；激活同时有边框或字重线索 |
| 状态 | `success`、`warning`、`danger`、`info` 分为文字、填充和软背景，不只靠状态圆点表达 |
| 尺寸 | 桌面控件 `32px`、主要操作 `36px`； coarse pointer 与触屏主要控件 ≥ `44px`；间距沿用 4/8px 网格 |
| 形状与纵深 | 共享 `sm/md/lg/pill` 圆角族，浮层/弹窗/toast 最多三级阴影；边框 1px，不用卡片套卡片制造层级 |
| 动效 | 沿用上游 `100/150/200/260ms` 与 ease 族，仅 transform/opacity 等必要反馈，`prefers-reduced-motion` 下关闭非必要过渡 |

所有 `--dsw-alias-*` 引用必须有 fallback；组件只消费语义或组件令牌，不在页面规则中新增 hex/rgba 字面量。MyCreator 的令牌映射和对比度测量作为参照，实际值须在 Multica 的真实 DSH 页面重新测量。

#### 8.2 顶部命令栏与工作台骨架

```text
┌──────────────────────────────────────────────────────────────────────────────────────────┐
│ [Multica Logo] Multica [Workspace ▾]  [收件箱 4 | 任务 | 团队]  [5 Runtime] [语言] [返回] │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ 页面标题 / 辅助说明                                  [筛选] [视图] [主要操作]             │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│                                                                                          │
│  当前区域工作表面：任务列表/看板 + 详情、收件箱 + 详情、Team 列表 + 配置、Run 转录       │
│                                                                                          │
├──────────────────────────────────────────────────────────────────────────────────────────┤
│ 本机模式 · Multica                                      © Index Labs (Hong Kong) Limited │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

- 一级区域移到顶部胶囊导航，移除当前 216px 内部一级侧栏；DSH 自身侧栏入口保持不变。导航包含图标、文字和未读计数，激活项使用 `aria-pressed` 或等价选中语义。
- 顶栏右侧依次是在线 Runtime/活跃 Run 状态、语言选择、返回 DSH 对话；品牌和工作区选择器在左。语言提供“跟随 DSH / 中文 / English”，不再只有无法回到自动模式的双向按钮。
- Team 的 Agents/Runtimes/Squads/Members 是页面内二级胶囊 Tab，不与一级区域争夺视觉权重。页脚只保留本机模式、品牌和必要版权，不增加运行指标装饰。
- Logo 使用既有 SVG 品牌资产；其他图标统一现有 SVG 描边体系，不用 Unicode/emoji 充当图标。

#### 8.3 共享组件契约

- **按钮**：`primary/secondary/quiet/danger/icon` 共享高度、padding、圆角和状态；每页一个视觉主操作，危险操作不伪装成主 CTA。
- **输入与选择器**：统一背景、边框、占位、焦点、禁用和错误；模型选择器支持分组、搜索、键盘、完整 ID 与默认项，长 ID 截断时保留可访问完整值。
- **卡片与列表**：卡片只用于独立 Issue/Agent/Run 摘要，列表和详情使用连续表面与分隔线，不为每个字段再套卡片。
- **徽章与通知**：状态徽章带文字；页面级 banner、局部 notice、toast 各有固定容器，按钮不压缩正文且不遮挡输入。
- **空/加载/错误**：共享图标、标题、恢复动作和可选诊断，空白页、骨架屏和失败文案不各自实现。
- **弹窗**：头部、唯一滚动正文、固定底栏；确认弹窗宽度小于任务创建弹窗，Escape、焦点圈定与关闭回焦保持现有行为。
- **ToolView**：复用相同徽章与状态色，摘要使用本地化动作和结果，历史回放仍无副作用。

#### 8.4 各区域布局修复

- **Issues**：宽屏列表/看板与详情使用 `minmax(320px,.8fr) + minmax(480px,1.2fr)`，释放内部侧栏后优先保证详情可读。筛选器在工具栏下方独立成区，详情标题、属性、关系和评论各自滚动/换行，不允许 1280px 下顶部被裁切。
- **Inbox**：保留按 Issue 聚合的双栏， triage 是详情内的紧凑操作条；归档/Snooze 后仍打开下一条并保留过滤上下文。窄屏列表↔详情前进/后退，Undo toast 位于安全底部区域。
- **Team**：列表与详情保持双栏，Runtime 以 Provider 图标、名称、在线状态和模型数展示；Agent 编辑按 Identity、Instructions、Runtime & Model、Execution、Access 分组，模型与 effort 在相邻字段中联动。Members 继续明确本机模式。
- **Run**：标题使用 `Agent · Issue identifier · Run #attempt`，完整 UUID 移到可复制的元信息。头部保留状态、耗时、取消；事实区展示请求/实际模型、会话、权限与 worktree。事件行和展开详情共享连续表面，截断、降级、取消未确认均有文字。

#### 8.5 容器驱动响应式

使用 `ResizeObserver` 在 `.multica-plugin` 上设置 `data-layout="wide|medium|narrow|compact"`，测量插件实际可用宽度而非设备名：

| 布局 | 参考容器宽度 | 行为 |
| --- | --- | --- |
| `wide` | `>= 1140px` | 单行顶栏；列表/详情双栏；Team 双栏 |
| `medium` | `780–1139px` | 顶栏可两行；详情属性可折叠；保持主工作区 |
| `narrow` | `500–779px` | 品牌与操作第一行、一级导航第二行；Inbox/Issues 列表↔详情 |
| `compact` | `< 500px` | 单列、全屏详情、操作自然换行；表格退化卡片，弹窗全屏 |

真实浏览器至少覆盖 375、520、640、900、1280px 视口；每档同时检查中文、英文和深浅主题的代表页面。页面级 `scrollWidth > clientWidth`、控件重叠、不可达主操作均视为失败；只有看板列、事件代码和明确局部容器允许自身横向滚动。

#### 8.6 唯一 locale 架构

Client `inject` 与 `dsh.client.inject` 同时包含 locale 服务。`src/client/app/locale.ts` 注册 `multica` namespace 的 `zh-CN`、`en` 词典，绑定并订阅 DSH 语言；React 通过 LocaleContext 向 Shell、上游 overlay、ToolView 提供统一 `t`、当前语言和格式化函数。

语言优先级为：用户插件显式覆盖 → 插件配置 `zh-CN/en` → DSH 当前语言 → 浏览器语言。默认 `followDSH`；DSH 语言变化即时触发 React 更新，显式覆盖只保存在 UI 偏好中，可随时恢复跟随。词典只来自 `locale/{zh-CN,en}.json`，构建时导入并随包发布，不在 `MulticaShell.tsx`、`team-copy.ts` 或 overlay 内另建语言副本。

- 词典键采用 `feature.component.action` 三层结构，插值采用 `{{var}}`，英文使用 `_one/_other`，中文只保留必要 `_other`；禁止用 `locale === 'zh-CN' ? ... : ...` 拼接业务句子。
- 术语遵循上游 conventions：Issue=任务、Run=运行、Agent=智能体、Runtime=运行时、Inbox=收件箱、Workspace=工作区；状态显示为待规划/待办/进行中/审核中/已完成/已阻塞/已取消。API、数据库和协议枚举值不变。
- 品牌、Kimi/Codex/Claude/DeepSeek、完整模型 ID、CLI、路径和 Issue 标识不翻译；中文与英文品牌/缩写之间保留单空格，中文省略号按上游规范使用 `...`。
- 日期、时间、计数和复数使用 `Intl` 与词典能力；搜索可同时匹配当前显示文案和稳定技术值，但提交值始终是原始 ID。
- Host 继续返回稳定错误码与安全技术详情；Client 按错误码显示本地化用户摘要，原始错误只放入可展开诊断并继续脱敏。传输错误不得直接以英文替代所有业务错误。
- 用户标题、描述、评论、模型输出和文件内容不经过翻译。ToolView 与 slot label 也使用同一 namespace。

#### 8.7 静态与真实浏览器验证

静态契约测试扫描真实构建产物：禁止 Shell/overlay 的英文 JSX 残句与按语言三元拼接，验证词典键/占位符一致、共享控件类、DSH alias fallback、令牌尺寸、减少动态效果和 namespace 注册。允许用户数据、品牌、协议值和测试 fixture 白名单，不能用宽松全文件跳过掩盖漏翻。

真实浏览器复用 MyCreator 的测量方法，在 `.cache/e2e/visual/` 保存截图和几何/计算样式结果：

1. 正文与占位文字 ≥ 4.5:1，大字 ≥ 3:1；主按钮在深浅主题下均达标，次要文字与主文字层级可辨。
2. 一级导航、按钮、输入和状态徽章的计算高度符合令牌；激活/悬停/焦点样式可区分。
3. 1280px Issue 详情顶部、筛选器和关系完整；520px 顶栏两行；375px Inbox 与 Run 无页面横向溢出。
4. 中文、英文切换后同一数据不重新创建，所有核心页面无未翻译 chrome；长模型 ID、长标题和多行错误不破坏布局。
5. jsdom 只验证 DOM/规则，不把其颜色与布局结果计为视觉通过。

### D9. 配置项与资源预算

| 配置 | 默认值 | 说明 |
| --- | --- | --- |
| `stateDir` | `$DSH_HOME/plugins/dsh-multica-plugin/` | 必须是可写且经 realpath 校验的插件专属目录 |
| `defaultWorkspaceName` / `defaultIssuePrefix` | `Multica` / `MUL` | 仅首次初始化使用 |
| `enabledProviders` | `['claude','codex','antigravity','kimi','dsh']` | 只控制检测，不安装 CLI |
| `providerPaths` | `{}` | 每个 Provider 的可执行绝对路径覆盖，不含参数；DSH 可指向 Desktop CLI shim |
| `dshProfileBundle` | `''` | 用户显式提供并已审查的 profile bundle 来源；空值禁止安装 |
| `globalMaxConcurrentRuns` | `6` | 本插件全局进程额度，允许五类 CLI 按容量并行 |
| `runtimeMaxConcurrentRuns` | `3` | Runtime 默认值，可被单个 Runtime 更小值覆盖 |
| `agentMaxConcurrentRuns` | `2` | Agent 默认值，0 不用于表示无限 |
| `allowInPlace` | `true` | 是否允许原目录执行（每次执行仍需确认；默认值由 `add-multica-auto-workdir-mode` 调整） |
| `isolatedAutonomy` | `false` | 是否允许用户在隔离 worktree 显式开启自主写入 |
| `eventPollMs` / `hiddenEventPollMs` | `1000` / `5000` | 有界增量轮询；变更后立即拉取 |
| `runtimeProbeIntervalMs` | `120000` | 对齐上游发现节奏；手工 Refresh 立即可用 |
| `runTimeoutMs` | `0` | 默认不按总时长强杀；idle/provider watchdog 独立 |
| `processTerminateGraceMs` / `cleanupConfirmMs` | `2000` / `10000` | 取消与进程树清理预算 |
| `eventBatchLimit` / `runEventMaxBytes` | `200` / `262144` | 事件拉取与单事件上限，超限明确截断 |
| `rawLogRetentionDays` | `30` | 只清理插件管理的日志，不删除用户 worktree 未提交内容 |
| `locale` | `followDSH` | `zh-CN` / `en` 可覆盖 |

配置 schema 在加载时拒绝负并发、非法目录、未知 Provider、过小事件限制与不安全 URL。`dshProfileBundle` 只作为单个 argv 传给明确确认的安装命令，不能拼接 shell，也不能被 Agent 或普通 Run 修改；profile 名固定为 `multica`。patch 只放非秘密默认值，API key/token 不进入 `cordis.patch.yml`。

### D10. 测试与分阶段验收

默认测试使用 Vitest + 临时目录 + fake CLI；React 组件测试使用上游已有 testing-library/jsdom 类别依赖。真实 CLI 由单独 smoke 脚本执行，必须同时设置 `MULTICA_RUN_REAL_AGENT_SMOKE=1`、指定 Provider 和临时测试仓库，默认 verify 永不触发。

阶段门禁：

| 阶段 | 交付闭环 | 必须通过 |
| --- | --- | --- |
| P0 基线与许可 | 固定上游 commit、license/notice、功能/文件 manifest schema | 基线报告、发布授权边界明确，无 thirdparty 写入 |
| P1 Bundle/公共库 | 空工作台可由 DSH 安装打开 | typecheck、Host/Client bundle、slots、卸载清理、公共导入边界 |
| P2 Issue | Workspace→创建/编辑→列表/看板→详情/评论/关系 | SQLite 事务/冲突/幂等、Query cache、窄屏和键盘 |
| P3 Inbox | Issue/评论/失败事件→通知→阅读/归档/Snooze | 聚合、偏好、到期补恢复、撤销、断线 reset |
| P4 Provider 基础 | fake 五协议→统一 RunEvent→转录→取消 | golden fixture、半行/未知/超限、进程树清理、防双结算 |
| P5 Team 与并行真实 Run | Runtime→Agent→Issue 分派→五 CLI 并行→评论/In Review | 每 Provider 单独 smoke、并发/锁、续跑/降级、敏感信息脱敏 |
| P6 Squad/工具面 | leader 委派、六工具、ToolView 与 UI intent | bridge 权限/token 撤销、历史回放无副作用、取消边界 |
| P7 升级与发布 | 模拟上游 added/modified/deleted/conflict，打包与安装 | upstream:check、verify、npm pack、干净 profile、桌面人工验收 |
| P8 视觉与全量国际化 | MyCreator 风格 Shell→共享控件→六区域→ToolView→词典 | 静态契约、双语键完整性、真实浏览器主题/断点/截图/几何 |
| P9 模型与 Provider 扩展 | ModelDescriptor→Agent/Run 快照→Kimi ACP→DSH profile/stdio | 五 Provider fake 并行、模型选择生效、profile 门禁、独立授权 smoke |

标准 `npm run verify` 至少包含：

```text
typecheck
upstream:check
check:build（生成物一致性）
check:bundle（React/DSH external、Node 不入 Client、无 thirdparty 运行时引用）
test（domain/host/client/contract/fixtures/i18n/visual-contract）
npm pack 内容检查（lib、patch、LICENSE、NOTICE、README、locale）
```

性能验收使用至少 1,000 个 Issue、10,000 个 RunEvent 的合成数据：列表分页/虚拟滚动不读取全量转录，事件拉取不超过 batch 上限，连续 delta 不造成无界内存或数据库增长。真实 Provider 只在安装且用户授权时逐项记录版本、协议、模型目录、所选与实际模型、取消/续跑和结果，未安装或缺 profile 的 Provider 标记 `not-tested`，不阻止其他 Provider 的本地验收，但发布说明不得宣称其已验证。

## Risks / Trade-offs

- [上游页面入口依赖大量非目标功能] → 入口允许 `overlay`，优先保留共享叶子组件；import 闭包和排除项由 manifest 审核，避免为原样率引入整套云功能。
- [覆盖层在上游升级后仍可能语义失配] → 基线哈希只证明“文件变了”，不能证明兼容；每个功能必须绑定行为测试，Provider 另绑定 golden fixture 与真实 smoke。
- [CLI 协议随版本变化] → probe capability、结构化错误、未知事件有界保留、版本化 fixture；未验证版本关闭 steering/resume 等增强能力。
- [Kimi ACP 历史回放或权限请求被误计为当前输出/获批] → 当前 turn 门控、会话 ID 与请求 ID 校验、权限显式映射、golden fixture 和真实 smoke。
- [DSH profile 安装引入供应链或配置破坏] → 默认空 bundle、用户审查来源、独立 profile、二次确认、失败不覆盖、安装后强制 probe；默认测试永不安装。
- [模型目录与实际执行模型不一致] → 完整 ID、prompt 前 fail-fast、Run 请求/实际模型双快照、用量按返回模型归属，禁止静默默认回退。
- [MyCreator 样式参照在 Multica 高密度页面失真] → 只复用主题与组件契约，按容器宽度重排，真实浏览器测量对比度与几何，不以静态 CSS 或截图主观判断代替验收。
- [词典迁移遗漏 overlay 或混淆技术值] → 唯一 locale 入口、构建产物残句扫描、键/占位符契约、技术值白名单和全页面双语走查。
- [Node SQLite 同步 API 阻塞 Host] → 单写者、事务短化、列表分页、事件分批与大小预算；先用合成负载测量，不在无数据时引入 worker 双写复杂度。
- [多个 Agent 写同一目录产生冲突] → 默认独立 worktree、原目录显式授权与路径锁；不自动合并、不自动推送。
- [Host 崩溃导致重复执行或孤儿进程] → lease + PID/启动指纹 + 进程树清理 + 恢复门禁；无法确认旧进程时禁止自动重跑。
- [DSH jobs 重启丢失名册] → jobs 仅作投影，SQLite Run 才是事实；恢复后重新建立可观察记录。
- [Agent Bridge 扩大本机攻击面] → 仅本机 socket/named pipe、Run token、白名单领域动作、消息大小限制、终态撤销和审计；不提供任意命令执行。
- [秘密被 CLI 输出或日志泄露] → 优先宿主 credentials、禁止明文 SQLite 持久化、输出脱敏和 fixture 测试；无法安全持久化时只允许非持久模式。
- [Multica License 限制商业嵌入和品牌修改] → 完整分发许可与 NOTICE、保留品牌、license hash 门禁；公开/商业发布前取得用户明确授权结论。
- [单包包含大量 UI 依赖导致产物过大] → 选择性功能闭包、React/DSH 外置、tree shaking、发布体积报告；不以静默功能缺失换体积。

## Migration Plan

1. 初次安装仍创建空默认 Workspace，不扫描或导入其他 Agent 的私人历史；本次视觉、国际化与多模型修订必须兼容已经生成的本地数据。
2. `0002_model_selection.sql` 只追加可空字段：Agent 增加 `reasoning_effort`，Run 增加请求/实际模型与推理等级及快照来源。既有 `agents.model` 原样保留并作为默认请求模型，既有 Run 的快照来源标为 `legacy-unknown`，不根据当前 Agent 配置反推历史执行模型。
3. Runtime 旧 `capabilities_json.models` 字符串数组按 legacy catalog 读取并标记为需要重新探测，不伪造 provider、默认项或 effort；成功刷新后再写 ModelDescriptor。目录刷新失败保留 Agent 已选模型，但启动时按实际 Provider 拒绝/接受结果结算。
4. 既有语言偏好仅在值为 `zh-CN` 或 `en` 时保留为显式覆盖，其余值回到 `followDSH`。Shell `COPY` 与 `team-copy.ts` 的删除不影响用户数据；视觉令牌和布局偏好升级不改变 Issue、Inbox 或 Run 权威记录。
5. DeepSeek profile 不做自动迁移或安装。已有兼容 `multica` profile 通过 probe 后直接复用；缺失、不兼容或需要修复时只显示指引，等待用户提供并确认已审查 bundle。
6. 数据库每次发布只追加分版本迁移；启动迁移前复制 SQLite 一致性备份，迁移在事务中执行并记录版本。失败时保持旧备份和错误日志，禁止继续写入半迁移数据库。
7. 上游前端升级与用户数据升级完全分离：`upstream:sync` 不触碰数据库，数据库迁移也不改变上游基线。回滚代码前停止新 Run 并按恢复流程结算 active Run；不兼容迁移只能恢复对应备份或继续使用兼容代码。
8. 发布物包含 previous-stable 说明、五 Provider 实测矩阵、模型目录与 profile 前置条件、视觉/中英文验收证据和上游 commit。公开/商业发布还需单独完成许可证授权确认。
