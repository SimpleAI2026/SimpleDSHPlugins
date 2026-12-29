# Spec Delta

## Purpose

在 `libs/graph/` 提供一个可选的知识图谱组件，由使用方插件传入自己安装的 `force-graph` 引擎，同时保持公共源码不依赖第三方图谱库，并保持现有零依赖 `GraphView` 不变。

## ADDED Requirements

### Requirement: 依赖注入与零第三方依赖

`libs/graph/` 的适配层 SHALL 通过 `createForceGraph` 属性接收使用方提供的 `force-graph` 工厂。`libs/graph/` MUST 遵守 `libs/README.md`：除 react、react-dom 和 `libs/` 内部相对导入外，MUST NOT 导入 `force-graph`、`react-force-graph` 或其他 npm 包、`node:` 内置模块、插件代码或 DSH 运行时模块。适配层 SHALL 使用自行声明的最小结构化类型描述引擎接口。

#### Scenario: 使用方传入引擎

- **WHEN** 使用方插件安装 `force-graph`，并以 `(element) => new ForceGraph(element)` 作为 `createForceGraph` 传给 `ForceGraphView`
- **THEN** 适配层用该工厂在自己的容器中创建图谱实例并渲染传入的节点和边

#### Scenario: 未安装 force-graph 时类型检查

- **WHEN** 在没有安装 `force-graph` 的环境中对 `libs/graph/` 运行类型检查
- **THEN** 类型检查通过，且 `libs/graph/` 中不存在对 `force-graph` 的导入

#### Scenario: 打包产物

- **WHEN** 打包 `libs/graph/index.ts`
- **THEN** 外部依赖只有 `react` 和 `react/jsx-runtime`，产物中不包含 `force-graph` 的代码

### Requirement: 数据兼容且不修改调用方数据

`ForceGraphView` SHALL 接受与现有 `GraphView` 相同的 `nodes`（`GraphViewNode`）和 `edges`（`GraphViewEdge`）。适配层 MUST NOT 修改调用方传入的节点和边对象，SHALL 在交给引擎前克隆数据。适配层 SHALL 忽略端点不存在的边和自环。数据增量更新时，适配层 SHALL 按节点 id 保留已有节点的位置，并保留已固定节点的固定状态。

#### Scenario: 引擎修改数据对象

- **WHEN** `force-graph` 在布局过程中向节点写入坐标和内部字段，并把连线的 `source`、`target` 替换为节点对象
- **THEN** 调用方传入的 `nodes` 和 `edges` 保持原样，连线的 `source`、`target` 仍是原来的 id 字符串

#### Scenario: 增量更新保留位置

- **WHEN** 图谱已经完成布局，调用方随后传入新增了一个节点的数据，其余节点 id 不变
- **THEN** 原有节点从原来的位置继续布局，不会整图重新随机排布

#### Scenario: 只修改标题或颜色

- **WHEN** 调用方传入的节点 id 集合和边集合不变，只修改了节点标题或颜色
- **THEN** 适配层更新显示内容，但不重新加热布局

#### Scenario: 无效边

- **WHEN** 某条边的端点不在节点列表中，或边的两端是同一个节点
- **THEN** 该边不参与渲染和连接数计算，组件不报错

### Requirement: 与现有图谱一致的渲染和交互

`ForceGraphView` SHALL 支持 `GraphView` 的 `activeId`、`onSelect`、`ariaLabel`、`compact` 和 `insetLeft` 属性，含义与 `GraphView` 相同。组件 SHALL 支持缩放、平移和拖动节点。悬停节点时，组件 SHALL 高亮该节点、其直接邻居和相连的边，并淡化其他节点和边。点击节点 SHALL 调用 `onSelect` 并传入该节点 id。非 `compact` 模式 SHALL 提供放大、缩小和适应窗口按钮；适应窗口 SHALL 遵守 `insetLeft` 的让位规则。容器获得焦点时，方向键 SHALL 平移，`+` 和 `-` SHALL 缩放，`0` SHALL 适应窗口。系统启用减少动态效果时，组件 SHALL 直接完成布局，且视图切换不使用动画。

#### Scenario: 点击节点

- **WHEN** 用户点击图谱中的一个节点
- **THEN** 组件调用 `onSelect`，参数为该节点的 id

#### Scenario: 悬停高亮邻居

- **WHEN** 用户把指针移到一个节点上
- **THEN** 该节点、直接相连的节点和相连的边保持清晰，其他节点和边变淡；指针移开后恢复

#### Scenario: 左侧浮层让位

- **WHEN** 非 `compact` 模式下传入 `insetLeft`，且容器宽度减去 `insetLeft` 大于 360
- **THEN** 适应窗口后，图谱显示在左侧浮层右侧的区域中

#### Scenario: 局部图谱

- **WHEN** 传入 `compact`
- **THEN** 组件始终显示标签，不显示缩放按钮

#### Scenario: 键盘操作

- **WHEN** 图谱容器获得焦点，用户按下方向键、`+`、`-` 或 `0`
- **THEN** 视图相应平移、放大、缩小或适应窗口

### Requirement: 可选的方向箭头与节点固定

`ForceGraphView` SHALL 提供可选属性 `directed`。`directed` 为 `true` 时，组件 SHALL 按边的方向绘制箭头；未传入或为 `false` 时，MUST NOT 绘制箭头。组件 SHALL 提供可选属性 `pinOnDrag`。`pinOnDrag` 为 `true` 时，节点在拖动结束后 SHALL 保持固定；用户双击已固定的节点，或使用「取消固定」操作时，组件 SHALL 解除固定。未传入或为 `false` 时，节点在拖动结束后 SHALL 被释放。

#### Scenario: 显示方向箭头

- **WHEN** 使用方传入 `directed` 为 `true`
- **THEN** 每条边在目标节点一端显示方向箭头

#### Scenario: 拖动后固定节点

- **WHEN** 使用方传入 `pinOnDrag` 为 `true`，用户拖动一个节点后松开
- **THEN** 该节点停留在松开的位置，布局继续运行时也不移动

#### Scenario: 取消固定

- **WHEN** 存在已固定的节点，用户双击该节点或点击「取消固定」
- **THEN** 相应节点解除固定，重新参与布局

### Requirement: 深浅主题与样式作用域

`ForceGraphView` SHALL 跟随 DSH 的深色主题开关，并使用与 `GraphView` 相同的设计令牌读取文字色、次要文字色、强调色和背景色。主题切换后，组件 SHALL 更新节点、连线、标签和高亮的颜色，MUST NOT 因此重置布局。适配层新增的 CSS SHALL 通过 `libs/graph/styles.ts` 的独立导出 `forceGraphCss(scope)` 提供，所有规则 SHALL 位于 `:where([data-dshx="__SCOPE__"])` 内。组件 MUST NOT import CSS。现有 `graphCss(scope)` 的输出 MUST NOT 改变。

#### Scenario: 切换深色主题

- **WHEN** DSH 切换到深色主题
- **THEN** 图谱的节点、连线、标签和高亮颜色随之更新，节点位置保持不变

#### Scenario: 样式隔离

- **WHEN** 使用方注入 `forceGraphCss(scope)`
- **THEN** 适配层样式只作用于带有该插件 `data-dshx` 作用域的区域

#### Scenario: 未引入适配层的插件

- **WHEN** 只引入 `graphCss` 的插件重新构建
- **THEN** 其产物中的图谱样式与本变更前相同，且不包含适配层代码和 `forceGraphCss`

### Requirement: 生命周期清理与错误兜底

容器尺寸变化时，`ForceGraphView` SHALL 更新引擎画布尺寸。组件卸载时 SHALL 暂停引擎动画，调用引擎的销毁方法（如果存在），并移除引擎创建的 DOM 和事件监听。`createForceGraph` 缺失、不是函数、调用时抛出异常，或返回的对象不能作为图谱实例使用时，组件 SHALL 显示纯文本错误提示，MUST NOT 抛出异常导致插件面板崩溃。没有节点时，组件 SHALL 显示空状态文字。

#### Scenario: 卸载组件

- **WHEN** `ForceGraphView` 被卸载
- **THEN** 引擎动画停止，容器中不再保留引擎创建的元素，之后不再有该实例的动画帧回调

#### Scenario: 引擎创建失败

- **WHEN** `createForceGraph` 调用时抛出异常
- **THEN** 组件在图谱区域显示错误提示，插件面板的其他部分仍可使用

#### Scenario: 空数据

- **WHEN** 传入的 `nodes` 为空
- **THEN** 组件显示空状态文字，不报错

### Requirement: 文档

`libs/graph/README.md` SHALL 说明如何安装 `force-graph` 并传入 `createForceGraph`、如何注入 `forceGraphCss(scope)`、各属性的含义、与 `GraphView` 的差异、`force-graph` 注入全局样式的注意事项，以及参考项目。`libs/README.md` SHALL 登记新增的适配层和文档。

#### Scenario: 使用方查阅手册

- **WHEN** 使用方阅读 `libs/graph/README.md`
- **THEN** 可以找到传入引擎的示例代码、属性说明和样式注入方式

### Requirement: 本期不影响现有图谱和插件

本期 SHALL 保留现有 `GraphView`、`layout.ts` 和 `graph.css`，其行为 MUST NOT 改变。KnowledgeNotesPlugin 和其他插件的源码、测试、文档、构建产物、依赖和版本 MUST NOT 因本期变更而修改。

#### Scenario: 本期完成后检查工作区

- **WHEN** 本期适配层完成并检查工作区
- **THEN** 现有 `GraphView` 相关文件未被修改，各插件未被修改，`KnowledgeNotesPlugin` 仍使用现有 `GraphView`
