# Design

## Context

`MulticaShell` 当前依次渲染品牌、Workspace 下拉和三区域导航；`PanelIcon` 在 Shell 中仅用于品牌，但同一组件也被 DSH 侧栏注册复用。`switchWorkspace` 已同时服务下拉和 UI intent，必须保留。视觉脚本还以 `.multica-brand` 是否存在及 `navBelowBrand` 判断宽屏/窄屏顶栏，需要同步替换这些几何依据。

Host 已提供 `workspace.list/create/switch`。`WorkspaceService.initialize` 创建默认 Workspace、owner、计数器和通知偏好，但 `create` 目前遗漏默认通知偏好；默认名称同时存在于 `DEFAULT_CONFIG`、Schema default 与 `cordis.patch.yml`。此前活动 delta 要求顶部保留产品名，本次用户明确要求移除顶栏品牌，最新行为以本 change 为准，DSH 侧栏与关于 Modal 继续承担产品归属展示。

本变更保持 `MulticaPlugin/` 的 Host + Web Client Bundle、`dsh.bundle.patch → cordis.patch.yml` 和 ESM 入口。浏览器只使用既有认证 `POST /api/multica`，不新增外部服务、本地第二服务、公网端口或 DSH API。

## Goals / Non-Goals

**Goals:**

- 以工作内容优先的 Operate 布局移除重复品牌，让三区域导航与 Workspace 成为顶栏主要内容；宽屏紧凑单排，窄屏可控换行。
- 用共享 Modal、Button、Select 和 locale 打通新建 Workspace 的创建、切换、刷新与失败恢复。
- 统一默认初始化和用户新建的 seed 逻辑，安全升级内置默认名称而不触碰用户数据。
- 保持 Host 工具、UI intent、数据隔离和 Bundle 发布边界。

**Non-Goals:**

- 不重写 Workspace action/schema、数据库结构、六个 DSH 工具或 QueryClient 体系。
- 不新增前端依赖、页面私有 CSS、配置项、长任务或后台 job。
- 不将品牌清理扩大到 DSH 侧栏、关于 Modal、LICENSE/NOTICE 或 `PanelIcon` 的侧栏用途。

## Decisions

### 1. 顶栏只删除品牌及其专属依赖

- 从 `MulticaShell` 删除 `.multica-brand` DOM 和 `PanelIcon` import，保留根节点 `aria-label="Multica"`、Workspace Select、导航和关于入口。`PanelIcon.tsx` 仍供 `src/client/index.tsx` 的侧栏注册使用，不删除文件。
- 删除 `styles.css` 中 `.multica-brand`、`.multica-brand-mark` 及响应式品牌规则；Workspace 下拉和新建按钮组成一个紧凑控件组，复用现有 token，不新增颜色、字号或阴影体系。
- 视觉方向为“工作区上下文优先、工具后退”，三区域导航成为主要视觉起点。1280px 保持单排；375/520px 通过既有 flex 换行和 Modal body/footer 保证可达，不人为固定一个已删除品牌的高度。
- UI intent 在 `workspace.list` 就绪后评估目标 Workspace，使用 ref 按 intent 对象身份只消费一次；查询完成或当前 Workspace 变化会重新检查未消费 intent，但手动切换不会重放已消费深链接。
- 视觉脚本删除 `brandTop/navBelowBrand`，改为检查 Workspace 控件组、导航和操作的实际 top/right 坐标，以及 `.multica-brand` 不存在、页面/插件根节点无溢出。新增 `workspace-modal` 场景，完整矩阵由 13 种场景扩展为 14 种。

备选方案是隐藏品牌文字但保留图标或 DOM 占位；这会留下无意义的空间与逻辑，不满足用户要求，因此不采用。

### 2. 新建入口使用独立 Client Dialog 与现有 Host action

- 新增轻量 `WorkspaceCreateDialog`，由 `MulticaShell` 条件挂载；每次打开获得全新名称、错误和请求状态。Workspace 下拉旁的新建按钮提供中英文可访问名称，Modal 复用统一滚动主体和 footer。
- Dialog 只暴露名称字段，slug、description 和 issuePrefix 继续使用 Host 既有默认值。提交 `workspace.create { name }`，每次新表单生成独立 requestId；名称 trim 后为空时禁用提交，saving 时禁用重复提交和关闭。
- 创建成功后由父级沿用现有 `switchWorkspace`：调用 `workspace.switch`，并在 `finally` 中执行 `queryClient.invalidateQueries()` 刷新 Workspace、issues、inbox、team、runs 等查询。成功后关闭 Dialog，选中值来自 `workspace.list.currentWorkspaceId`；切换失败时刷新仍能发现 Host 已创建实体，使关闭后可以从下拉选择，不在浏览器伪造实体。
- Host 拒绝创建时以 `localeRuntime.errorMessage` 展示真实脱敏错误并保留名称；成功后再次打开不会带出旧名称或旧错误。中英文文案只翻译界面标签，Workspace 名称、ID 和 slug 保持原值。

备选方案是在下拉中插入“新建”伪选项；它会把导航值与 Workspace ID 混入同一字段并增加意外切换，故不采用。

### 3. 创建与切换的两步调用显式处理部分成功

- Dialog 保存本次已创建的 Workspace 对象及 requestId。只有尚未创建成功时才调用 `workspace.create`；创建成功但切换失败时展示“已创建、切换未完成”的真实状态。
- 此状态下重试只调用父级切换逻辑，不再次创建。名称在已创建状态下锁定，避免用户误以为改名会修改 Host 实体。关闭后重新打开则重置临时状态，但已创建实体仍可通过下拉选择，界面不宣称回滚。
- requestId 用于 Host 幂等；同一表单的首次创建只使用一个 ID，独立的新表单使用新 ID。若客户端在 Host 已提交但响应丢失后重试，沿用同一 requestId 可读取首次结果，避免重复创建。
- 创建和切换都是短 Host 请求，busy 只管理客户端等待和重复操作；组件卸载不声明取消 Host 事务，也不新增 `ctx.jobs` 或长任务。

备选方案是新增 create-and-switch Host action 或改变现有 create 的自动切换语义；这会扩大 API/工具行为范围，因此不采用。

### 4. 默认名称与内置默认升级分离于用户数据

- 将 `DEFAULT_CONFIG.defaultWorkspaceName`、Schema default 和 `cordis.patch.yml` 同步为小写 `default`。新建默认数据时保留既有默认 slug `multica`，避免影响以其为存储锚点的 UI preference。
- `WorkspaceService.initialize` 在返回既有数据前，仅当配置目标为 `default` 且首条记录同时匹配旧内置 `name='Multica'`、`slug='multica'`、`createdAt=updatedAt` 时，将该行名称更新为 `default` 并记录 `workspace.updated` outbox。时间戳条件把升级限定为尚未编辑过的旧内置记录；升级会更新 `updatedAt`，因此用户之后改回 `Multica` 不会再次被重写。ID、slug、issuePrefix、计数器、owner、任务、草稿和偏好不变。
- 用户改过名称后不再匹配旧内置条件，不会被回写；其他自定义 Workspace 不进入该分支。该规范化是幂等的数据兼容步骤，不需要新增 SQL migration 或更换主键。
- 提取内部 seed 辅助逻辑，供默认初始化与 `create` 共用：本地 owner、独立计数器、默认通知偏好一次写入。`create` 继续使用既有 slug 唯一性和 requestId 幂等，不覆盖其他 Workspace 的偏好。

备选方案是只改新安装默认名而保留旧数据为 `Multica`；这会让升级用户仍看到旧默认名，不满足本次要求。全量按名称重写又可能误改用户数据，因此采用精确内置匹配。

### 5. 工具面、配置与发布边界

- 六个 `defineTool` 名称/schema、`workspace.create/switch` action 和 UI intent 深链接保持不变；本 change 只复用现有能力，不让 Agent 自动创建或切换 Workspace。
- 不新增 `cordis.patch.yml` 配置项，只修改既有 `defaultWorkspaceName` 默认值。Host 与 Client 无新增长操作、后台 job 或外部连接。
- 所有新样式继续集中在 `src/client/styles.css`，新 Dialog 复用共享组件。更新 manifest 测试映射、README、版本和 lockfile，重建 `lib/`。
- 当前版本为 0.5.0；移除可见品牌、增加用户可见新建能力及默认命名变化按 0.x MINOR 升至 0.6.0，并检查发布文档引用。

## Risks / Trade-offs

- [误将用户自定义 `Multica` 当作内置默认重命名] → 仅匹配旧内置 name+slug、`createdAt=updatedAt` 且目标配置为 `default` 的首条记录；测试自定义名称、升级后改回 `Multica`、其他 Workspace 和重复初始化均不变。
- [创建成功而切换失败导致重复实体] → Dialog 保存已创建对象，重试仅切换；同一表单 requestId 保持不变，并测试 Host 只有一次 create。
- [移除品牌后与旧视觉/许可断言冲突] → 以最新用户要求为准，保留 DSH 侧栏和关于 Modal 的产品/版权归属，更新旧几何断言而非保留隐藏占位。
- [新按钮加剧窄屏顶栏拥挤] → 复用紧凑控件组与既有换行，新增 workspace-modal 场景并跑双语深浅主题、375–1280px 严格几何与对比度矩阵。
- [Host 已提交但客户端响应丢失] → 同一表单保留 requestId；重试依赖 Host 幂等结果，关闭后不宣称实体未创建。
- [新 Workspace 缺少通知默认配置] → 默认初始化与 create 共用 seed，Host 测试逐项比较偏好、owner 和计数器。

## Migration Plan

1. 先补 Host 默认名、内置默认规范化及 seed 测试，再实现共享 seed，保持现有 ID/slug 和工具行为不变。
2. 移除品牌及其样式/视觉依赖，加入 Workspace 新建 Dialog 和两步调用状态，完成 Shell、错误与国际化测试。
3. 更新 locale、manifest、README、版本与 lockfile，重建 `lib/`。
4. 在真实 DSH Web 验证 fresh `default`、内置旧默认升级、创建/切换/重试、刷新持久化和三页面数据隔离；运行完整 14 场景双语深浅主题矩阵及发布门禁。
5. 回滚恢复代码、配置和构建产物；用户新建 Workspace 及其业务数据保留。内置默认名称已升级后不在回滚时自动改回，避免覆盖用户后续编辑，也无需数据库降版。

## Phased Verification

- **Host 单元**：fresh `default`、旧内置默认幂等升级、自定义名称保护、create 的 owner/计数器/通知偏好、slug 冲突、requestId 幂等与切换隔离。
- **Client 单元**：品牌不存在、下拉和深链接仍切换、创建成功选中真实实体、空名称/busy/错误保留、切换失败仅重试切换、连续打开状态隔离及中英文。
- **真实 DSH Web**：fresh 默认名、旧内置默认升级、UI 新建并切换、返回 default、reload 后恢复；以 Host 查询核对实际 Workspace 和偏好。
- **视觉**：14 场景 × light/dark × zh-CN/en × 375/520/640/900/1280，使用 `runVisualCheck({ requireMatrixPass: true })` 并断言 failures 为空。
- **发布**：`npm run verify`、独立 `check:build`、`check:bundle`、`upstream:check`；临时报告写入既有 `.cache` 并在收尾清理。
