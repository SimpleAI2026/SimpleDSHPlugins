# Spec Delta

## Purpose

规定 MyCreator 图片/视频 tab 中模型选择器的服务商分组展示、默认展开与折叠交互、搜索联动和键盘可访问性，并保留跨渠道同名模型的复合值语义。

## ADDED Requirements

### Requirement: 模型选择器按已配置服务商分组

图片/视频 tab 的模型选择器 MUST 按已配置服务商分组展示当前类型的可用模型。组标题 MUST 展示服务商显示名，无名称时 MUST 使用本地化兜底；MUST NOT 渲染没有当前类型模型的服务商空组。所有已配置服务商的当前类型模型 MUST 可被选择，跨渠道同名模型 MUST 继续以 `channelId::modelId` 区分。

#### Scenario: 图片 tab 展示多个已配置服务商及其模型

- **WHEN** 用户已配置 MiniMax 与火山方舟并切换到图片创作 tab，打开模型选择器
- **THEN** 选择器按服务商分组展示两家的图片模型，组标题为服务商显示名，所有图片模型都可选中

#### Scenario: 视频 tab 隐藏无视频模型的服务商

- **WHEN** OpenAI Images 只配置了图片模型且 MiniMax 同时有图片与视频模型，用户打开视频 tab 的模型选择器
- **THEN** 只显示 MiniMax 视频组，不出现 OpenAI Images 的空组；两个渠道存在同名模型时仍能分别选中并生成各自的复合值

### Requirement: 服务商组默认展开并可折叠

模型选择器打开时所有服务商组 MUST 默认展开；每个组标题 MUST 提供 `>` chevron 折叠控件并与该组模型关联。点击或键盘激活控件 MUST 切换该组展开/折叠；折叠后组标题 MUST 保留、该组模型 MUST 隐藏，折叠 MUST NOT 改变当前选中值、关闭弹层或触发变更。每次重新打开 MUST 恢复全部组展开。

#### Scenario: 打开模型选择器时所有组默认展开

- **WHEN** 用户打开图片 tab 的模型选择器
- **THEN** 每个服务商组标题显示已展开的 chevron 与 `aria-expanded="true"`，组内模型全部可见

#### Scenario: 折叠只隐藏该组模型

- **WHEN** 用户点击 MiniMax 组标题的 `>` 折叠控件
- **THEN** MiniMax 组标题仍在列表中且 `aria-expanded="false"`，其模型隐藏；当前模型选中值、弹层开关和其他组状态不变

#### Scenario: 重新打开恢复默认展开

- **WHEN** 用户折叠某组后关闭模型选择器，再重新打开
- **THEN** 所有服务商组重新处于展开状态

### Requirement: 模型搜索匹配服务商与折叠联动

模型搜索 MUST 匹配模型 ID、服务商显示名与模型描述，并 MUST 只展示包含匹配模型的组。查询非空时 MUST 自动展开有匹配的组，清空查询后 MUST 恢复全部组展开；搜索命中 MUST 保留复合值选择与所属服务商。

#### Scenario: 按服务商名搜索

- **WHEN** 用户在视频 tab 的模型选择器输入「火山」或「Volcengine」
- **THEN** 只保留火山方舟组并展示其视频模型，其他服务商组不出现

#### Scenario: 搜索自动展开之前折叠的组

- **WHEN** 用户先折叠火山方舟组，再在搜索框输入该组某个模型 ID
- **THEN** 火山方舟组自动展开并显示匹配模型，清空搜索后所有组恢复展开

### Requirement: 分组折叠支持键盘与 ARIA

服务商组折叠控件 MUST 具备键盘操作路径：可通过方向键导航到组标题并以 Enter 或等效确认键切换，MUST 暴露 `aria-expanded` 并关联受控组内容。折叠组的模型 MUST 从方向键、Home/End/PageUp/PageDown 与 `aria-activedescendant` 的可选集合中移除；组标题 MUST NOT 被当作模型选项提交或触发变更回调，`Tab` MUST 维持既有「关闭弹层并让焦点自然离开」的契约。

#### Scenario: 键盘导航到组标题只切换折叠

- **WHEN** 用户在打开的模型选择器中用方向键移动到某个服务商组标题并按 Enter
- **THEN** 该组在展开与折叠间切换，组标题 `aria-expanded` 同步变化，当前模型选择不变且不触发模型变更

#### Scenario: 折叠组的模型不被键盘选中

- **WHEN** 某服务商组已折叠，用户用方向键或 End 在模型选择器中导航并回车
- **THEN** 折叠组的模型不进入高亮序列，不会被选中或提交

### Requirement: 模型选择保留复合值与供应商上下文

模型选项的选中值 MUST 继续使用 `channelId::modelId` 复合值；同一模型 ID 出现在多个服务商时 MUST 能分别选中，触发器和后续生成请求 MUST 解析到所选服务商。分组折叠、搜索与键盘操作 MUST NOT 改写选项值、模型 ID 或生成参数。

#### Scenario: 同名模型在两个服务商下分别选择

- **WHEN** MiniMax 与火山方舟都提供同名模型，用户分别在两个服务商组中选择同名项
- **THEN** 两次生成请求分别使用对应服务商的 `channelId`、端点与密钥，不被合并成同一个选项

#### Scenario: 折叠与搜索不改变提交值

- **WHEN** 用户先折叠再展开服务商组或用搜索找到模型并回车
- **THEN** 实际提交的模型 ID、服务商和参数与直接点击该模型时一致
