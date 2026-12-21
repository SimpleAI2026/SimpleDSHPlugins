# curated-plugin-market Spec Delta

## ADDED Requirements

### Requirement: Card And List Layouts

精选插件面板 SHALL 默认采用卡片布局，在搜索工具栏用仅显示图标的网格／列表按钮切换。按钮 SHALL 支持键盘操作，并提供可访问名称、悬停提示、可辨识的选中态和焦点样式。列表 SHALL 以紧凑单列显示排名、名称、市场分类、用途、简介、GitHub Stars 及现有操作。两种布局 SHALL 共用排序、筛选、详情和安装确认结果。布局切换 MUST NOT 清空搜索和筛选状态。

#### Scenario: Switch between two layouts

- **WHEN** 用户筛选出若干条目并从卡片切换到列表，再切回卡片
- **THEN** 两种布局的条目 ID、排名与顺序一致，筛选条件不变，仍可打开详情、安装及访问有效的 GitHub 仓库链接

#### Scenario: Use the icon-only view switch with a keyboard

- **WHEN** 用户用键盘聚焦并操作「列表视图」图标按钮
- **THEN** 可辨识当前焦点，辅助技术可读出按钮名称与选中状态，面板切换到列表而不显示按钮文字

### Requirement: Masonry Cards Show Full Descriptions

卡片模式 SHALL 使用响应式瀑布流，卡片按内容自然增高，MUST NOT 为等高或固定行数而截断、隐藏简介或要求打开详情才能读完。宽度不足以放置多列时 SHALL 使用单列。卡片 MUST NOT 重叠或造成面板横向溢出；视觉排布与键盘浏览 SHALL 保持 Star 排名顺序。该全文展示要求不改变列表的紧凑定位。

#### Scenario: Long descriptions remain fully visible

- **WHEN** 在卡片模式浏览含有超过三行简介及长连续字符串的条目，并将面板从多列缩窄到单列
- **THEN** 简介直接在卡片内完整换行可见，无省略号截断、卡片重叠或横向滚动，条目的视觉和键盘顺序与 Star 排名一致

### Requirement: Filter By User Purpose

面板 SHALL 提供独立于「市场分类」的「按用途」筛选，基于内置的策划标签。每个条目 SHALL 至少有一个有效用途且可拥有多个用途。一次选择一个用途或「全部用途」，与市场分类和名称／简介搜索按交集匹配，结果 SHALL 保持 Star 排名并反馈匹配数及空状态。

#### Scenario: An item is discoverable by more than one purpose

- **WHEN** 同一条目被标注为「写作与知识整理」和「自动化与集成」，用户分别选择这两种用途
- **THEN** 该条目出现在两次筛选结果中，不因市场分类只有一个而被排除

#### Scenario: Combine filters and clear a purpose

- **WHEN** 用户叠加用途、市场分类和关键词，再切回「全部用途」
- **THEN** 面板先显示三项条件的交集（零条时提示无匹配），然后仅解除用途条件

### Requirement: Filter Tabs And Active Criteria

面板 SHALL 在原市场分类区域提供可用键盘切换的「用途｜市场分类」标签页，默认「用途」，每次仅展示当前标签页的筛选项。切换标签页 MUST NOT 改变现有筛选、结果或排名；两组筛选项 SHALL 在窄面板自然换行，不造成横向溢出。匹配数旁 SHALL 独立于标签页显示已选用途和市场分类，并允许分别移除；空状态 SHALL 提供「清除搜索与筛选」。

#### Scenario: Switch tabs without hiding active criteria

- **WHEN** 用户选定用途，用键盘切到市场分类并选定分类，再切回用途
- **THEN** 只显示当前标签页的选项，结果继续按交集和 Star 排名展示，结果数旁仍可见两项已选条件；移除其中一项不影响另一项或关键词

#### Scenario: Recover from no matches

- **WHEN** 已选条件没有匹配项，用户点击「清除搜索与筛选」
- **THEN** 关键词、用途和市场分类均被清除，保留当前标签页和卡片／列表视图，恢复完整结果

### Requirement: Render Only Without Data Requests

面板打开、重绘、滚动、搜索、筛选、切换筛选标签页或切换布局 SHALL 只使用本地快照，MUST NOT 发起榜单、安装状态或模型请求，也不得因安装回调完成而进入重新取数循环。

#### Scenario: Repeated UI updates do not send requests

- **WHEN** 面板连续五秒滚动、筛选和切换布局，并经历普通父级重绘
- **THEN** 归因于精选面板的榜单、安装状态和模型请求均为零，面板仍可滚动

### Requirement: Preserve Panel Scroll Position

仅重绘 SHALL 保留面板本身的滚动位置。切换布局或切换筛选标签页时 SHALL 尽量保留当前可见条目的阅读位置；筛选改变结果时 SHALL 使用有效位置，不留下滚动到空白处的面板。

#### Scenario: Rerender or switch after scrolling

- **WHEN** 用户滚到结果中部，无数据变化时重绘面板，再从卡片切换到列表
- **THEN** 同布局不无故跳回顶部，切换后原可见的阅读条目仍可见（受列表末端边界限制）

#### Scenario: Switch between filter groups of different heights

- **WHEN** 用户已滚入结果且切换到选项区高度不同的标签页
- **THEN** 结果不变，原可见的阅读条目仍可见（受面板滚动边界限制）

### Requirement: Prevent Duplicate Installation Confirmation

同一插件的一次显式安装确认进行中，面板 MUST NOT 重复发送安装请求，即使用户快速确认、切换布局或先筛掉再显示该条目。失败或取消结束后，用户 SHALL 能显式重试，MUST NOT 自动重试或将未成功操作显示为「已安装」。

#### Scenario: Confirm repeatedly during an in-flight installation

- **WHEN** 用户连续确认同一个插件，并在首个安装请求完成前切换布局或筛选后找回该条目
- **THEN** 仅有一次安装请求，安装进行中状态和最终结果均跟随该条目

### Requirement: Isolate Plugin Model Traffic From Conversations

精选面板的浏览、搜索与用途分类 MUST NOT 调用模型。若后续增加插件内部模型操作，该操作 SHALL 使用插件专用模型渠道和独立凭据，MUST NOT 读取、借用或回退到活动会话的模型或认证信息。

#### Scenario: Browse while a conversation is generating

- **WHEN** 会话模型正在生成且用户打开精选面板、搜索或按用途筛选
- **THEN** 面板依旧从本地数据正常工作，不发起会话或独立模型请求
