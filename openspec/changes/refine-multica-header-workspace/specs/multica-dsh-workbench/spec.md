# Spec Delta

## Purpose

让 Multica 顶栏以工作区上下文和核心导航为主，移除重复的品牌展示及其残留逻辑，同时保持 Workspace 操作、产品归属和各宽度下的可访问性。

## ADDED Requirements

### Requirement: 顶栏品牌标题清理
工作台顶栏 SHALL 移除可见的 Multica 品牌标题与品牌图标，并清理仅服务该展示的客户端逻辑和样式；产品入口与归属信息 MUST 保留在既有 DSH 侧栏和“关于 Multica”中。

#### Scenario: 打开三个工作区域
- **WHEN** 用户分别以中英文打开收件箱、任务或团队页面
- **THEN** 左上角不渲染品牌标题或品牌图标，Workspace 控件与当前区域导航仍可见，DSH 侧栏 Multica 入口保持可用

#### Scenario: 查看产品归属
- **WHEN** 用户打开“关于 Multica”
- **THEN** 统一 Modal 仍展示 Multica 产品名和原有版权/归属信息，LICENSE 与 NOTICE 内容保持完整

### Requirement: 顶栏 Workspace 控件与导航布局
顶栏 SHALL 保留 Workspace 下拉并提供可发现的新建入口；导航、语言、Runtime 状态和返回操作 SHALL 在宽屏高效排列，在窄屏保持可达且页面无横向溢出。

#### Scenario: 宽屏使用顶栏
- **WHEN** 用户在 1280px 视口查看工作台
- **THEN** Workspace、新建入口、三区域导航及主要操作形成紧凑布局，不为已删除的品牌标题保留空白占位

#### Scenario: 窄屏使用顶栏
- **WHEN** 用户在 375px 或 520px 视口切换 Workspace、打开新建弹窗或使用键盘切换区域
- **THEN** 所有控件可聚焦、可选择，弹窗与底部操作位于视口内，页面本身无横向溢出

### Requirement: 既有 Shell 行为连续
移除品牌标题 SHALL 保持区域偏好、键盘导航、UI intent、语言切换和返回 DSH 对话的既有行为，不得改变技术 ID 或用户内容的翻译边界。

#### Scenario: 区域与深链接导航
- **WHEN** 用户使用左右方向键或打开带目标 Workspace 的 UI intent
- **THEN** 系统按既有规则切换区域及 Workspace，选中真实目标数据，不因品牌标题移除而停留或误选其他工作区
