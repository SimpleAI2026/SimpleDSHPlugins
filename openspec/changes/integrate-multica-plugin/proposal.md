# Proposal

## Why

DSH 需要一个把 Issue、通知、智能体配置与执行历史连成同一工作上下文的协作工作台，但当前 MulticaPlugin 仍存在内部侧栏挤占内容、视觉层级偏弱、中文界面夹杂大量英文，以及 Runtime 与模型选择仅限 Antigravity、Claude Code、Codex 的问题。此次修订需要参照 `dsh-mycreator-plugin` 已验证的主题与交互体系完成整体美化，补齐全工作流中英文，并扩展 Kimi、DeepSeek Harness 等本机智能体及各自的动态模型目录。

## What Changes

- 新建并持续完善根目录插件 `MulticaPlugin/`（包名 `dsh-multica-plugin`），交付 Host + Web Client 双端 Bundle；业务代码、服务、适配器与前端均使用 TypeScript/TSX，SQL 仅作为 SQLite 建表与迁移语句。
- 提供本地优先的 Workspace 与 Issue 核心闭环：工作区切换、项目/标签、Issue 编号、列表与看板、详情、状态/优先级/负责人、父子 Issue、阻塞关系、Markdown 评论、活动时间线、订阅与执行记录。
- 提供 Inbox：按 Issue 聚合通知、未读计数、已读/未读、归档/恢复、Snooze/到期恢复、筛选、批量处理，以及由分派、提及、评论、状态变化和 Run 失败触发的通知。
- 提供 Team：本机成员身份、Agent 生命周期与配置、Runtime 检测与在线状态、Squad 基础编组与 leader 分派；首版的人类协作边界为本机单用户，不伪造远端成员或在线协作。
- 参照 MyCreator 的 DSH 主题令牌链、顶部胶囊导航、控件尺寸、表面层级、状态反馈和响应式规则重塑工作台；保留 Multica 品牌与高密度协作信息架构，修复宽屏详情挤压和窄屏中英文混排，覆盖 Issues、Inbox、Team、Run 转录、弹窗与 ToolView。
- 以 `ctx.locale` 和 `locale/{zh-CN,en}.json` 建立唯一文案来源，移除组件内分散的中英文副本；所有导航、状态、操作、空/错误/加载状态、确认、快捷键说明与无障碍名称均支持中英文，品牌、模型 ID、Issue 标识和协议枚举保持原值。
- 以 TypeScript 重写本机 Agent Runtime Supervisor，本轮覆盖 Antigravity (`agy`)、Claude Code (`claude`)、Codex (`codex`)、Kimi (`kimi acp`) 与 DeepSeek Harness (`dsh`)：复用各 CLI 已配置的登录，检测可执行文件、版本和结构化协议，独立适配 ACP 与 DSH JSONL stdio，支持并行排队、流式事件、取消、重试和同 Issue 会话续跑。
- 将 Runtime 模型目录从字符串列表升级为动态模型描述与选择契约：展示完整模型 ID、显示名、默认项及可用的推理等级；Kimi 通过 ACP 会话能力与 `session/set_model` 应用选择，DeepSeek 通过独立 `multica` profile 的 `--list-models` 和 `--stdio` 应用 `provider/model` 选择，未提供目录时明确回退 Runtime 默认配置。
- DeepSeek Harness 只有在独立 Runtime profile 探测成功后才可执行；缺失或不兼容时显示修复指引。只有用户显式提供并确认已审查的 bundle 时才允许安装到隔离 profile，不修改当前 DSH 默认 profile，不自动安装 CLI。
- 使用 Node.js 内置 SQLite 持久化 Workspace、Issue、Inbox、Team、Run、RunEvent、模型选择与幂等/outbox 数据；Host 重启后恢复队列和中断记录，运行取消与 HTTP/工具调用取消分离。
- 注册 DSH `main` 工作台、`sidebar.panellist` 入口、`tool.call.toolview` 卡片及 `defineTool` 工具面；Host↔Client 仅经 DSH 已证实的连接路由通信，UI 打开、Issue 操作、Inbox 处理、Team 管理和 Run 控制可端到端验收。
- 从 `thirdparty/multica` 选择性拷贝所需 React/UI/Core/Views 文件到插件内的上游镜像目录，以 DSH 平台适配覆盖层替代 Next.js/Electron/Go 服务端耦合；建立逐文件 `upstream-manifest`、基线 commit、功能归属、目标文件、适配方式、哈希与测试映射，并提供同步检查流程。
- 保留 Multica 上游完整 `LICENSE`、`NOTICE`、版权和品牌信息。当前上游基线记录为 commit `424f961ff6a134ef031f9fdf62e6206bfdcd28db`（`v0.17.2-18-g424f961ff`）；升级只更新插件拷贝，不修改只读留档工作树。

## Non-Goals（明确不做）

- 不移植或内嵌上游 Go Server、Go daemon、PostgreSQL、Next.js 服务、Electron 容器、移动端或完整 `thirdparty/multica` 工作树；不在 DSH 内再启动一套上游 Studio。
- 本轮不承诺上游全部 31 种 Provider，仅验收 Antigravity、Claude Code、Codex、Kimi、DeepSeek Harness；不自动安装 CLI、不读取或导出它们的本地凭据，不新增直连模型 API 或代理模型调用的第二套执行通道。
- 不承诺裸 `dsh` 可直接作为受管 Runtime；DeepSeek 的结构化协议由兼容的 Multica Runtime profile 提供，未通过 probe 的实例必须保持不可用并显示原因。
- 首版不接管无法通过受支持 CLI 协议识别的既有桌面窗口或终端进程；“同时运行”指多个受管 CLI Run 并行，已有登录和可识别会话可复用/续跑。
- 不实现云端多人租户、邀请/SSO、计费、IM 渠道、Autopilot、协同文档、完整 Git 托管/PR 自动化、Gantt/泳道等扩展能力；基础 Projects、Labels、Squads 仅服务于本地 Issue 与 Agent 协作闭环。
- 不把上游同步设计成无审查的自动语义合并；上游变更、覆盖层冲突、删除和协议变化必须产生可审阅报告。
- 不修改 `thirdparty/multica` 既有文件或 `docs/how-to-build-a-dsh-plugin.md`，不在本提案阶段创建 `MulticaPlugin` 业务源码或安装依赖。
- 在未确认 Multica License 的商业嵌入/分发授权前，不把该衍生插件声明为可商业分发或提交到公开市场。

## Capabilities

### New Capabilities

- `multica-issue-tracking`：本地 Workspace、Projects/Labels、Issue CRUD、列表/看板/详情、状态与关系、评论/订阅、活动历史及与 Run 的关联。
- `multica-inbox`：通知生成与聚合、未读、筛选、已读、归档、Snooze、批量处理和通知偏好。
- `multica-team-management`：本机成员、Agent、Runtime、Squad 的配置、状态、归档和分派约束，以及动态模型目录、模型与推理等级选择。
- `multica-agent-execution`：五类 CLI 的检测、统一适配、并行调度、持久 Run 状态机、流式事件、模型选择生效、会话续跑、取消/重试和恢复。
- `multica-dsh-workbench`：DSH Bundle、Host/Client 路由与工具面、MyCreator 风格主题与导航、全量中英文、配置/状态隔离及端到端验收。
- `multica-upstream-synchronization`：上游文件选择、逐文件对应关系、DSH 覆盖层、许可证继承、同步检查与升级审阅。

### Modified Capabilities

- （无；当前 `openspec/specs/` 没有可复用的已归档能力。）

## Impact

- 主要交付路径为 `MulticaPlugin/` 及本 change；实施会新增或修改 `package.json`、`cordis.patch.yml`、Host/Client/Shared TS 源码、上游镜像与覆盖层、SQLite migrations、同步脚本、测试、README、LICENSE 和 NOTICE。
- 视觉与国际化影响 Client Shell、共享控件、样式令牌、六类业务页面、ToolView、locale 词典及真实浏览器测试；不改 Issue/Inbox 的领域状态机与既有数据归属。
- 多模型影响 Provider 注册与协议、Runtime/Agent DTO、模型目录持久化、Agent 编辑表单、Run 配置快照与真实模型回执；新增字段以追加迁移和默认值兼容既有记录。
- DSH 能力只采用已证实的 Cordis 生命周期、`defineTool`、`connection.fetch.register`、Client slots、`ctx.locale`、`__ModuleLoader__.load` 等机制；当前本机验收基线为 DSH `0.3.0-rc.5`，实施时固定实际发布且验证通过的 `engines.dsh`、peer/dev 依赖和 Node 下界。
- 预计沿用 React 19、TanStack Query、Zustand、Zod、i18next 与 esbuild 等已声明依赖；Kimi ACP 和 DSH JSONL 使用 Node 内置能力实现，不为新协议引入未确认的重型依赖或第二份 React。
- 本插件发布物变化遵循仓库版本、lockfile、构建产物和发布文档同步规则；新增用户可见能力按 0.x MINOR bump，不改动无关插件，不无故 bump MyCreatorPlugin 或 Star500Plugin。
