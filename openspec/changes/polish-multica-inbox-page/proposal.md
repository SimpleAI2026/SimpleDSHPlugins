# Proposal

## Why

收件箱当前把筛选与批量操作挤在可换行的同一区域，超过 50 条后没有继续加载入口，通知偏好和“完成并归档”的错误反馈也不完整，导致高密度信息难以扫描且部分操作结果不可靠。全局底部栏同时占用纵向空间，需要在遵守 Multica License 的前提下清理其展示方式。

## What Changes

- 重构收件箱工具栏、筛选区和详情 triage 区：宽屏优先单行排列，筛选下拉统一使用共享 `Select`，批量操作与筛选职责分区，窄屏在页面不横向溢出的前提下保持可用。
- 使用 Host 已返回的 `nextCursor` 增加后续页加载，保持服务端过滤、当前选择、未读状态和键盘操作上下文，避免只能看到前 50 个聚合项。
- 统一通知偏好、归档全部、创建子任务等 Modal 的尺寸、头部、滚动区、底部操作和忙碌/错误状态；偏好加载失败与保存失败必须在 Modal 内可见并允许重试。
- 将“完成并归档”由浏览器连续调用两个独立动作改为可恢复的 Host 组合操作，避免任务已完成但通知归档失败时只展示笼统错误；撤销应保持任务状态与通知状态一致。
- 以 `src/client/styles.css` 作为唯一全局组件样式入口，整理共享控件、Modal 和收件箱样式分区，不新增页面私有样式文件或另一套弹窗实现。
- 移除全局底部栏及“本机模式 · Multica”和页脚版权两行展示；顶部继续保留 Multica 产品名，并通过统一的“关于 Multica”Modal 展示原有版权/归属信息。未提供书面 branding waiver，因此不删除 `LICENSE`、`NOTICE` 或许可要求的界面归属信息。
- 保持现有通知生成、已读、归档、Snooze、快捷键和权限规则，仅修复本提案明确列出的展示与操作可靠性问题。

## Non-Goals（明确不做）

- 不新增通知类型、通知渠道、远端成员或跨机协作能力。
- 不在本次扩展作者/时间筛选维度；现有类型、状态、优先级筛选继续在服务端生效。
- 不改变任务自动执行规则或 Team 的 Agent/Squad 配置，这些分别由任务页和团队页 change 负责。
- 不引入新的 DSH API、前端框架、CSS 运行时或弹窗依赖，不修改 `docs/how-to-build-a-dsh-plugin.md` 和 `thirdparty/` 既有文件。

## Capabilities

### New Capabilities

- `multica-inbox`：在既有活动 change 的同名能力基础上补充收件箱布局、分页、偏好反馈及完成归档一致性要求；当前 `openspec/specs/` 尚无已归档基线。
- `multica-dsh-workbench`：补充共享 Select/Modal、唯一样式入口以及页脚清理与许可归属展示要求。

### Modified Capabilities

- （无；`openspec list --specs` 当前没有已归档 capability，相关行为以 ADDED delta 补充。）

## Impact

- Client：`MulticaShell`、共享 `Select`/`Modal`/`Button`、`styles.css`、收件箱 overlays、创建任务 Modal、locale 词典与相应 UI/视觉测试。
- Host：收件箱与任务的组合 triage action、事务和撤销记录；继续使用现有认证 `POST /api/multica` envelope，不新增网络服务。
- 发布与留档：相关 `upstream/manifest.json` 映射、`lib/` 构建产物、README、包版本和 lockfile 必须同步；不修改插件内 `upstream/` 镜像来绕过 overlay。
- 验证：复用现有 Node UI/Host 测试及真实 DSH Web 视觉矩阵，覆盖深浅主题、中英文、375–1280px、50+ 通知、Modal 键盘焦点和组合操作失败恢复。
