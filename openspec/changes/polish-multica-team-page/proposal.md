# Proposal

## Why

团队页的智能体创建/编辑目前会替换整个页面，长表单沿用页面式 header/footer，归档与未保存确认又使用浏览器原生 `window.confirm`，导致导航、样式和焦点行为不一致。推理等级虽已有数据与保存链路，但控件缺少可见标签且在无模型/无目录时难以理解；小队虽已支持多成员，默认视图和取反逻辑仍让用户误以为只能选一个。

## What Changes

- 整体优化团队页 Agents、Runtimes、Squads、Members 四个分区的页头、列表/详情分栏、搜索过滤、状态徽标、空状态、间距与响应式布局；宽屏提高信息密度，窄屏保证详情和主要操作可达。
- 将“新建智能体”和“编辑智能体”改为复用同一表单的统一 Modal，保留后台列表/详情上下文；创建、编辑、未保存关闭、归档/恢复和小队确认统一使用共享 Modal 与按钮体系。
- 为推理等级增加清晰可见的字段标签、支持等级和不可用解释；保持 Runtime 切换清空模型与等级、模型切换清理不兼容等级、保存及 Run 快照规则，禁止用硬编码等级填充目录。
- 将小队创建/编辑迁移到统一 Modal，提供明确的多成员选择器、已选数量/标签、搜索与全选/清空能力；leader 使用独立单选并始终计入成员，修复取消普通成员时连带移除 leader 的前端状态逻辑。
- 保留 Host 既有 `memberIds` 多成员契约和 1–64 人限制，以三个以上 Agent 的创建、改 leader、取消成员和保存测试证明多人编组，不重写 Squad 后端或固定 leader 委派模型。
- 在 Members 增加真实本机连接/配置指引：准备受支持 CLI、检测 Runtime、创建并绑定 Agent、分派任务，并提供跳转 Runtimes/Agents 的操作；明确当前版本不能从其他机器注册或连接 Runtime，不展示伪造的跨机命令、地址、token 或邀请。
- 将智能体/小队保存错误改为 Host 的真实脱敏错误，保留未保存输入；所有团队样式继续集中在 `src/client/styles.css`，单选复用 Select，多选复用同一弹出层和语义令牌。

## Non-Goals（明确不做）

- 本轮按用户选择只补真实连接说明，不实现跨机 Runtime 注册、TCP 服务、远程成员、邀请、presence 或云端协作。
- 不改变 Runtime probe、CLI 安装门禁、凭据存储、Agent 权限、Squad leader 分派和 Run bridge 的本机 socket 边界。
- 不新增模型/推理等级目录来源，不自动选择模型或提高权限，不修改六个 DSH 工具 schema。
- 不引入前端依赖、页面私有 CSS 或另一套 Modal，不处理任务执行列表和收件箱分页。

## Capabilities

### New Capabilities

- `multica-team-management`：补充团队四分区布局、Agent/Squad Modal、推理等级可见性、多成员编组和真实本机成员指引；沿用活动 change 的同名能力路径。
- `multica-dsh-workbench`：补充共享多选、Modal 堆叠/焦点和团队页统一视觉约束；当前 `openspec/specs/` 尚无已归档基线。

### Modified Capabilities

- （无；`openspec list --specs` 当前没有已归档 capability，相关行为以 ADDED delta 补充。）

## Impact

- Client：Agents、Runtimes、Squads、Members overlays，Agent 表单、ModelPicker、共享 Select/新增多选、Modal、MulticaShell 团队分区导航、locale 和 `styles.css`。
- Host：继续使用现有 Agent/Runtime/Member/Squad actions 和 SQLite 契约，不需要数据库迁移或新增网络协议；仅可能补充展示所需的现有数据组合，不暴露秘密。
- 测试：共享组件、Team UI、ModelPicker、Squad service、i18n、视觉矩阵与真实 DSH Web 操作，重点覆盖三 Agent 多人编组和推理等级保存。
- 发布与留档：相关 overlay manifest、README、包版本、lockfile 和 `lib/` 构建产物同步；不修改 `upstream/` 镜像或 `thirdparty/`。
