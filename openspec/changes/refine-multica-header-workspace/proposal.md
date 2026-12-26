# Proposal

## Why

Multica 顶栏左上角的品牌标题重复了 DSH 侧栏与“关于 Multica”中的产品信息，占用工作区导航空间；其专用样式和视觉断言也随布局演进成为残留逻辑。Workspace 下拉虽可切换，但客户端没有新建入口，Host 已具备的 `workspace.create` 能力无法从界面使用。默认 Workspace 当前命名为 `Multica`，与本次明确要求的 `default` 不一致。

## What Changes

- **BREAKING（可见界面）**：移除顶栏品牌 `Multica` 标题、图标及仅服务该标题的 import、CSS 和几何断言；保留 DSH 侧栏产品入口、根节点可访问名称以及“关于 Multica”中的产品与版权信息。
- 保留 Workspace 下拉、当前 Workspace 上下文和既有手动/深链接切换行为，使收件箱、任务和团队继续读取同一 Host 权威状态。
- 在 Workspace 控件旁提供新建入口，通过共享 Modal 提交名称；调用现有 `workspace.create` 后切换到 Host 返回的真实 Workspace，并刷新关联查询。保存中防重复提交，失败保留输入并显示真实脱敏错误。
- **BREAKING（默认命名）**：新初始化环境的默认 Workspace 改为小写 `default`；升级时仅规范化可识别的内置 `Multica` 默认 Workspace 名称，不修改用户自定义 Workspace、Workspace ID、slug、任务或偏好数据。
- 补齐新建 Workspace 的本地 owner、任务计数器和默认通知偏好初始化，复用默认初始化逻辑，避免界面新建后得到不完整配置。
- 更新中英文文案、Shell/Workspace 测试、真实 DSH smoke、完整视觉矩阵、README、manifest、lockfile 与 `lib/` 构建产物；按 0.x MINOR 递增版本。

## Non-Goals

- 不删除 Workspace 下拉，不禁止手动或 UI intent 的 Workspace 切换，不修改六个 DSH 工具的名称/schema 或 Host action 边界。
- 不重命名用户自行创建或改名的 Workspace，不重写 Workspace ID、slug、Issue 标识、草稿或通知数据。
- 不删除 DSH 侧栏 Multica 入口、“关于 Multica”中的产品/版权归属、LICENSE 或 NOTICE。
- 不引入新前端依赖、独立样式文件、DSH API、Provider/Run 调度或跨机协作能力。

## Capabilities

### New Capabilities

- `multica-dsh-workbench`：补充顶栏品牌移除后导航、Workspace 控件与操作区的响应式和可访问性要求；沿用活动 change 的同名能力路径。
- `multica-workspace-management`：定义默认 Workspace 命名、内置默认名称升级、新建 Workspace 的初始化与客户端创建/切换闭环。

### Modified Capabilities

- （无；`openspec/specs/` 当前没有已归档 capability。与既有活动 delta 的差异在本 change 中显式记录：最新用户要求以移除顶栏品牌为准，不再要求顶部保留产品名。）

## Impact

- Client：`MulticaShell`、Workspace 新建 Modal、现有 Select/Button/Modal 状态、locale、`src/client/styles.css`、Shell 与视觉测试。
- Host：默认配置、`cordis.patch.yml`、`WorkspaceService` 的初始化/新建辅助逻辑；继续复用现有 `workspace.list/create/switch` 和认证 `POST /api/multica`，不新增网络协议或数据库表。
- 数据：仅新初始化及可识别内置默认 Workspace 的显示名称变化；无 schema migration，不重写业务实体或用户自定义名称。
- 测试与发布：Shell/Workspace 单测、真实 DSH 新建与切换 smoke、双语深浅主题响应式矩阵、manifest、README、版本、lockfile 和 `lib/`。
