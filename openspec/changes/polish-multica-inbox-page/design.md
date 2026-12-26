# Design

## Context

当前 Client 已经有共享 `Select`、`Modal` 和唯一注入的 `src/client/styles.css`，但收件箱仍有原生控件混用、Modal footer 用法不一致和筛选区换行。`inbox.list` 已提供服务端过滤及数字 `nextCursor`，页面却只取 `cursor: 0` 的第一页。`useLeaveInboxRow.markDoneArchive` 在浏览器依次调用 `issue.update` 与 `inbox.archive`，撤销也拆成多个请求。

本变更只修改 `MulticaPlugin/` 的既有 Host + Web Client Bundle。`package.json` 继续以 `dsh.bundle.patch` 指向 `cordis.patch.yml`，Host/Client 继续使用现有 ESM 入口与 `lib/` 构建产物；浏览器只调用现有 DSH 认证 `POST /api/multica`，不新增外部服务、公网监听或本地第二服务。

## Goals / Non-Goals

**Goals:**

- 用向后兼容的共享组件扩展完成收件箱和共用 Modal 的统一，而不是建立另一套 UI 体系。
- 在不改变 Host 过滤语义的前提下消费分页，并让事件刷新、选择和键盘操作跨页一致。
- 将完成归档及联合撤销放入 Host 事务边界，保持既有 outbox、revision 和 undo 约束。
- 清理全局 footer，同时满足 `LICENSE` Part I 1(b) 对产品名、版权和归属展示的要求。

**Non-Goals:**

- 不改动六个 DSH `defineTool` 工具的名称、输入 schema 或 Agent 权限边界；组合 triage action 仅供 UI 使用。
- 不引入新配置项、数据库表、外部依赖或新的通知领域模型。
- 不重写 Run 调度、Provider、Agent Bridge 或跨机连接逻辑。

## Decisions

### 1. 共享组件以兼容扩展为准

- `Select` 保留原生 `<select>` 和现有 props，补充统一的尺寸/密度 class、可见或隐藏 label、错误关联；页面继续提交 canonical enum，不从显示文案反推值。
- `Modal` 保留 `confirm/default/wide` 尺寸和 portal，统一使用 `footer` prop 放操作按钮；增加明确的 busy 关闭门禁与嵌套弹窗焦点处理时，必须保持现有 `onClose`、`closeLabel` 调用兼容。
- `styles.css` 按 tokens、shared primitives、shell、inbox、issues、team、run、responsive 分区，仍由 `src/client/index.tsx` 单次注入。任务页和团队页 change 复用这些 tokens 与结构，不创建 CSS 文件。
- `MulticaShell` 增加“关于 Multica”按钮与统一 Modal，删除 footer DOM 和对应布局样式；顶部品牌不动。原 `shell.footer.copyright` 文案迁移到 about 文案键，避免丢失版权内容。只有取得书面 branding waiver 后才能另行删除该界面归属。

备选方案是新建自定义下拉和页面级 CSS/弹窗；这会重复键盘与无障碍逻辑并扩大主题漂移，因此不采用。

### 2. 分页使用 TanStack Query 的无限查询投影

- 在收件箱 query 层使用项目已有的 `useInfiniteQuery`：query key 包含 workspace、tab 和全部过滤条件，`pageParam` 从 0 开始，`getNextPageParam` 读取 `nextCursor`。
- 渲染前按通知 `id` 去重并 flatten pages；`rows` 仍是单一有序数组，使现有 selection store、`J/K`、下一条选择和详情查找复用同一逻辑。
- `issue/inbox` outbox 事件继续使 `['inbox']` 失效，React Query 从第一页重取已加载页，避免新通知插入导致 offset 页重复；渲染去重作为第二层防护。
- 切换过滤或 tab 清空不适合新结果的选择，但保留 workspace 维度的草稿和其他 UI 偏好。后续页错误与第一页错误分开渲染，后续页失败不清空 pages。

备选方案是在组件内手工拼接多次 `useQuery`；它会让缓存失效、请求去重和错误恢复更难验证，因此不采用。

### 3. 完成归档由 Host 协调事务

- 增加内部 `inbox.done_archive` action，由 Host 的 inbox triage 协调器在同一 `HostDatabase.write` 事务内调用 Issue 更新与 Inbox 归档；action 接收 notification/issue 标识和 requestId，返回任务、通知变更数及 undoId。
- 扩展 undo payload 为 `issue_done_archive` 类型，记录原任务状态、完成后的 revision、原通知/归档快照。联合撤销在同一事务内先校验当前 revision，再恢复两侧；revision 不匹配时返回 conflict，两侧均保持不变。
- 现有 `inbox.undo` 根据 undo 类型分派：普通归档、Snooze 等继续走原逻辑，联合类型走 triage 协调器。既有 undo JSON 无需迁移，新增类型只影响新记录。
- Issue outbox、activity 和 Inbox outbox 仍在同一事务写入；任一语句失败即回滚。Client 收到成功后统一失效 `issues/issue/activity/inbox/runs` 查询，不再自行拼接两个业务请求。

备选方案是保留浏览器两阶段调用并增加补偿请求；网络中断仍可能留下中间状态，因此不采用。

### 4. 请求取消与忙碌只控制客户端等待

- 过滤变化和组件卸载可中止尚未完成的列表请求；每次创建/归档/偏好写入使用独立 requestId 和 busy 防重复提交。
- 关闭 Modal 只停止客户端等待或关闭视图，不宣称 Host 已回滚。若允许写操作期间关闭，重新打开前必须失效查询并读取权威状态；危险确认在写入期间默认禁止重复关闭和重复提交。
- 本变更没有长任务或后台 job；Run 的取消语义、SQLite 权威状态和现有轮询间隔不变。

### 5. Bundle、配置与发布保持现有边界

- 继续使用现有 Host action registry、Zod envelope 和 React/TanStack Query，不假设新的 DSH slot 或 API。
- 不新增 `cordis.patch.yml` 配置；筛选、分页和 Modal 状态属于临时 UI 状态，只有已有语言/区域选择等偏好继续按原方式持久化。
- 修改 overlay 后同步 `upstream/manifest.json` 的哈希与测试映射，运行 `npm run build` 重新生成 `lib/`。发布内容变化按 0.x MINOR bump，并同步 package、lockfile、README/发布说明。

## Risks / Trade-offs

- [数字 offset 在新通知插入时可能移动页边界] → 通过 inbox 事件使已加载页失效重取，并按通知 id 去重；测试覆盖加载第二页后收到新通知。
- [组合撤销可能覆盖用户之后的独立任务编辑] → 以完成后的 revision 作为联合撤销前置条件，冲突时整个撤销失败并提示刷新。
- [旧 undo 记录与新类型共存] → 保持旧 JSON 分派路径不变，并为旧记录、联合记录和过期记录分别测试。
- [页脚清理可能违反许可] → 仅删除 footer 布局，保留顶部产品名及关于 Modal 中的原版权/归属，完整保留 LICENSE/NOTICE；无 waiver 不做全量 UI 归属移除。
- [视觉脚本默认 CLI 可能在有 failures 时仍输出 `ok: true`] → 验收调用 `runVisualCheck({ requireMatrixPass: true })` 并以返回 failures 决定退出，不只看截图或默认报告。
- [共享组件调整波及其他两页] → 保持 props 向后兼容，运行 shared-ui、shell-navigation、inbox-ui、issue 与 team UI 测试，再跑真实 DSH 矩阵。

## Migration Plan

1. 先加入共享组件与样式兼容扩展、关于 Modal 和页脚清理，运行 shared/shell 测试。
2. 接入无限查询和选择上下文，使用 51+ 聚合通知及失败注入验收。
3. 增加 Host 组合 action 与 undo 类型，保留旧客户端普通 triage 路径直到联合测试通过，再切换“完成并归档”按钮。
4. 更新 locale、manifest、README、版本与 lockfile，重建 `lib/`，执行完整发布门禁和真实 DSH 分阶段验收。
5. 回滚时恢复 Client/Host 与构建产物；新 undo 记录不改变表结构，普通通知数据无需回滚迁移。若回滚后存在未消费的联合 undo，只允许其过期，不手工修改用户数据库。

## Phased Verification

- **组件阶段**：`node --test test/shared-ui.test.ts test/shell-navigation.test.ts test/inbox-ui.test.ts`，检查 Select、Modal、焦点、footer 和 about。
- **Host 阶段**：运行 inbox、issue、undo 相关 Node 测试，注入归档失败、revision 冲突、旧 undo 和过期 undo，确认事务回滚与 outbox 一致。
- **页面阶段**：覆盖 51+ 通知、跨页 `J/K/E/H/U/Z`、偏好读写失败和中英文。
- **真实 DSH 阶段**：以严格模式调用视觉矩阵，覆盖 inbox/issues/team/run × light/dark × zh-CN/en × 375/520/640/900/1280；检查页面无横向溢出、Modal 几何、footer 消失与 about 内容。
- **发布阶段**：`npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check` 和必要的真实 DSH Web smoke；测试生成物只写入既有 `.cache` / 临时目录。
