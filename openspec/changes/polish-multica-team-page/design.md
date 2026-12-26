# Design

## Context

`AgentsPage` 在 create/edit 模式直接 return `ManualCreateAgentPage`，因此整个团队分栏被替换；`SquadsPage` 同样在内容区嵌入页面式表单。Agent 表单已经维护 `reasoningEffort` 并提交，ModelPicker 也渲染等级 Select，但它只有 aria-label，且在未选模型或 efforts 为空时 disabled。SquadService 和 UI 已使用 `memberIds`，但默认只选第一个 Agent，普通成员取消处理还同时过滤 leader。

当前产品边界是本机单用户：Member 只返回本地 owner，Runtime 来自本机 CLI probe，Agent Bridge 只开放 Unix socket / Windows named pipe。用户已选择本轮只补真实连接说明，因此本设计不引入跨机协议。

本变更保持 `MulticaPlugin/` 的 Host + Web Client Bundle、`dsh.bundle.patch → cordis.patch.yml`、ESM 入口和 `lib/` 交付形态。现有认证 `POST /api/multica`、Host actions、SQLite 和本机 Runtime/bridge 边界不变，不启动 TCP 或第二服务。

## Goals / Non-Goals

**Goals:**

- 在不改变 Agent/Squad Host 契约的前提下完成团队页 Modal 化、多人编组和视觉统一。
- 让推理等级的可见性、禁用原因和持久化可测试，而不是新增一套模型配置。
- 用共享多选和 Modal stack 支撑表单上的确认，消除原生 confirm 和焦点竞争。
- 在 Members 提供可执行的本机配置路径与明确的跨机不支持说明。

**Non-Goals:**

- 不修改 Runtime probe、CLI 安装、凭据、Run 调度、Squad 委派和权限规则。
- 不新增 Host action、数据库字段/表、DSH 工具 schema、外部依赖或配置项。
- 不实现远程成员、跨机 Runtime、邀请或在线状态，不生成连接地址/token。

## Decisions

### 1. Agent 与 Squad 表单改为 Modal 内容组件

- `AgentsPage` 不再因 create/edit 提前 return 全页表单；保留列表、详情和 selectedId，以 `mode` 控制 `AgentFormDialog`。创建和编辑继续使用同一份字段状态与 submit 逻辑。
- 将 ManualCreateAgentPage 的页面 header/footer 拆为 Modal title、body form 和 footer actions；footer submit 通过 form id 关联，保存中禁用重复提交。成功后 invalidateTeam、选中返回 Agent 并关闭，失败使用 `localeRuntime.errorMessage(cause)` 且保持 dirty 与全部输入。
- `SquadsPage` 采用同一 Dialog 结构，SquadDetailPage 的编辑态只负责表单内容；创建/编辑成功后回到对应 Squad 详情。
- 未保存请求关闭先打开确认 Modal；归档 Agent/Squad 也使用共享确认 Modal。恢复等无危险操作不增加多余确认。

备选方案是保留页面式表单只调整 CSS；这无法满足新建智能体复用 Modal 和保留列表上下文的要求，因此不采用。

### 2. Modal stack 统一管理最上层交互

- 在共享 Modal 内维护模块级打开栈：每个实例 mount 入栈、unmount 移除，只有栈顶实例处理 Escape、Tab focus trap 和 backdrop close。
- 每个实例分别记录打开前的 activeElement；关闭上层先归还下层触发点，关闭底层再归还团队页按钮。清理所有 document 监听，避免多层全局 keydown 竞争。
- busy 实例可禁止关闭，确认 Modal 的取消始终可用；多层 z-index 按栈顺序计算，多选 popover 只属于其所属层级。
- 与收件箱 change 共用同一 Modal 兼容扩展；无论哪个 change 先落地，都保留现有 props 和单层行为，合入时只保留一个 stack 实现。

### 3. 推理等级使用真实目录并增强可发现性

- ModelPicker 将 effort Select 改为可见 `label={effortLabel}`，保留完整模型 ID 和实际 efforts；增加辅助说明区分“未选模型”“目录不可用”“模型不支持等级”和“跟随 Runtime 默认”。
- Runtime 切换继续同时清空 model/reasoningEffort，模型切换只在新 efforts 不包含原值时清空等级。目录刷新保留既有错误与旧目录语义，不用硬编码选项替代。
- 保存测试读取 `agent.create/update` payload 的 reasoningEffort，并通过既有 Run 模型快照测试确认执行仍读取 Agent 配置；无 efforts 时保存 null/默认，不禁用整个表单。
- 模型目录刷新按钮在 Modal 内保持 busy，刷新完成只更新相关 Team 查询，不重置名称、指令等 dirty 字段。

### 4. 共享 MultiSelect 与 leader 固定规则

- 新增轻量 `src/client/ui/MultiSelect.tsx`，不引入依赖。trigger 使用 `aria-expanded`，弹出层支持 search、箭头/Home/End、Enter/Space、Escape、焦点归还和 `aria-selected`；禁用项同时提供 `aria-disabled` 与原因。
- 弹出层通过 portal 锚定 trigger 并做视口碰撞处理，避免被 Modal body 的 overflow 裁切；样式与 z-index 由同一 `styles.css` 和 Modal stack 管理。
- 已选成员以可移除标签和计数显示。全选只添加可选普通成员，清空只移除可选普通成员；leader 固定选中且不可移除，归档 Agent 不可新增。
- Squad 状态统一由 `toggleMember(id)`、`changeLeader(id)`、`clearMembers()` 等原子操作维护，提交时 `[...new Set([leaderAgentId, ...memberIds])]`。普通成员取消只过滤该 id，不再同时过滤 leader。
- Host 继续使用 squadInputSchema 的 1–64 和活跃 Agent 校验，不需要数据库迁移。详情直接渲染保存后的 `squad.members`，证明多人编组结果而非只看表单勾选。

备选方案是使用原生 `<select multiple>`；其触摸和键盘体验不一致，也无法清晰呈现固定 leader 与已选标签，因此不采用。

### 5. Members 只组合现有真实数据与导航

- MulticaShell 向 MemberDetailPage 传 `onNavigate(section)`，按钮通过既有 teamSection 状态/localStorage 跳转 Runtimes 或 Agents，不新增 UI intent 类型。
- MemberDetailPage 复用 useRuntimes 展示当前已有的 machineName/provider/status，不读取额外系统信息。指引分为：准备受支持 CLI → Runtimes 检测/排查 → Agents 创建并绑定 → 返回任务分派。
- DeepSeek profile 或 CLI 缺失继续链接到现有 Runtime 安装/修复区，只有用户显式确认才执行既有安装动作；Members 自身不执行安装。
- 跨机区域明确“当前版本不支持从其他机器注册或连接 Runtime”，不显示地址、命令、token 或邀请。未来若需要该能力，另开跨机协议与安全设计 change。

### 6. 团队视觉、工具面、长操作与配置

- 统一 team tabs、页头、sidebar list tools、详情 sections、badge 和空状态的间距/尺寸；Agents 搜索与过滤宽屏同排，Runtime/Squad 沿用相同分栏，Members 卡片改为与整体一致的内容宽度。
- 所有团队原生单选迁移到共享 Select；CSS 只修改 `styles.css` 的 shared/team/responsive 分区，深浅主题继续走 DSH alias → Multica tokens。
- 六个 `defineTool` 名称/schema 不变。Runtime probe、模型刷新和保存沿用现有 Host action 与 busy；组件卸载只停止客户端等待，不宣称取消 probe/CLI，重新打开后读取 Host 权威状态。
- 不新增 `cordis.patch.yml` 配置。Modal open/dirty/multi-select 查询为临时 UI 状态，团队实体仍以 SQLite 为权威；无新增长任务或 job。
- 修改 overlays 后更新 manifest 哈希/测试映射，重建 `lib/`。用户可见交互改进按 0.x MINOR bump，同步 package、lockfile、README 和发布文档。

## Risks / Trade-offs

- [嵌套 Modal 与多选 popover 可能竞争 z-index 和焦点] → 统一栈与层级来源，组件测试覆盖三层顺序、Escape、Tab、卸载监听和焦点归还。
- [长 Agent 表单进入 Modal 后滚动区域可能过小] → body 独立滚动、footer 固定、宽屏限制高度、compact 全屏，真实 375/520/900px 几何验收。
- [目录无 efforts 时用户仍可能认为功能缺失] → 显示可见标签和具体原因，同时用支持 high 的模型验证保存与 Run 快照。
- [全选/清空可能误删 leader] → leader 作为 pinned 值独立于普通成员集合，三 Agent 测试覆盖所有批量操作和更换 leader。
- [真实错误可能包含秘密] → 继续使用 Host 脱敏错误映射，测试 token 不出现在 Modal、日志或工具结果。
- [成员指引被误认为跨机承诺] → 文案明确当前能力边界，只链接现有本机页面；测试禁止展示虚构 URL/token/远程在线状态。
- [默认视觉报告可能隐藏 failures] → 使用 `runVisualCheck({ requireMatrixPass: true })`，并新增团队四个分区及两种 Modal 的几何检查。

## Migration Plan

1. 先实现共享 Modal stack 与 MultiSelect，保持单层 Modal 和现有 Select 行为回归通过。
2. 将 Agent 表单与确认迁移到 Modal，接入推理等级标签、真实错误和保存测试。
3. 将 Squad 表单迁移到 MultiSelect/Modal，以三 Agent 验证 memberIds、leader 和详情，再调整四分区视觉。
4. 增加 Members 指引与分区导航，更新中英文、README 和 manifest。
5. 更新版本、lockfile 与 `lib/`，执行完整验收。回滚仅恢复代码和构建产物，无数据迁移或外部连接状态需要清理。

## Phased Verification

- **共享组件**：shared-ui、ModelPicker 测试覆盖多选键盘、固定项、嵌套 Modal、焦点和 busy。
- **Team UI**：创建/编辑 Agent、名称冲突、未保存取消/放弃、推理等级保存与切换、归档确认；三 Agent 小队创建/编辑/取消/全选/清空与详情。
- **Host 回归**：team-service、squad-service、runtime-models、model-snapshot，证明既有契约、权限和 Run 快照不变。
- **真实 DSH Web**：四分区切换、本机指引跳转、Agent/Squad Modal、Runtime probe/模型刷新 fake CLI、375–1280px 双语深浅主题严格视觉矩阵。
- **发布**：`npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`；不调用未经授权的真实外部模型。
