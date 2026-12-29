# Spec Delta

## Purpose

规定笔记插件知识图谱在迁移到 `libs/graph` 的 `ForceGraphView` 与纯模型之后的统一读取契约、全部数据消费点行为、全库与局部画布交互、稳定性、降级和样式共存边界。

## ADDED Requirements

### Requirement: 规范图谱读取契约与版本

`KnowledgeNotesPlugin` 的 `graph.get` SHALL 返回由 `libs/graph` 纯模型构建的规范图数据：节点含唯一 `id`（笔记为库内相对路径，未创建占位为 `missing:` 前缀 ID）、`label`（标题）、`group`（顶层文件夹名或空串）、`tags`（字符串数组）、`missing` 布尔值，占位节点另含用于新建的库内相对 `path`；边为去重后的 `{source, target}`。链接解析、歧义排除与越界路径拒绝仍由 Host 按现有 Foam 规则完成。该 action 的 `result` 直接为该模型，响应外层 `revision` 与索引一致；`CONTRACT_VERSION` SHALL 为 `2`，版本为 `1` 的请求 MUST 以 `INVALID_INPUT` 拒绝。智能体工具面 MUST 保持不变。

#### Scenario: 读取规范图数据与安全边界

- **WHEN** 知识库含互相链接、重复链接、失效链接、歧义同名链接、越界相对 `.md` 链接与 Markdown 图片语法 `![图](./pic.png)` 及外链 `https://…`，并发送合法 `graph.get`
- **THEN** `result.nodes` 每项只按规范字段表达且笔记字段为 `missing: false`、占位为 `missing: true` 并带合法 `path`（不含 `title`/`kind`/`folder`/`createPath` 旧字段），重复边去重、自环不生成边、歧义链接不连到任一候选、越界目标不成占位节点，Markdown 图片语法与外链不产生知识图谱节点或边

#### Scenario: 契约版本升级与旧版本拒绝

- **WHEN** 分别向 `/api/knowledge-notes` 发送 `contractVersion: 2` 与 `contractVersion: 1` 的合法 `graph.get` 请求
- **THEN** 前者返回 `ok: true` 且 `result` 为规范模型、外层带索引 `revision`；后者返回 `ok: false` 且 `error.code` 为 `INVALID_INPUT`，不返回 `result`

#### Scenario: Host 构建缓存与索引版本失效

- **WHEN** 在同一索引 `revision` 下连续两次请求 `graph.get`，随后外部新增或修改一篇笔记的链接并经 `index.refresh` 使 `revision` 增加，再请求 `graph.get`
- **THEN** 前两次返回内容完全一致的规范模型（Host 内复用同一模型实例），后一次返回与更新后链接和标签一致的新模型且响应 `revision` 为新值

#### Scenario: 路由、工具与存储配置不扩张

- **WHEN** 在真实 Cordis 上下文加载 Host 插件并检查路由、工具注册表与 `cordis.patch.yml`
- **THEN** 只注册原 HTTP 路径 `/api/knowledge-notes`，仍只注册原 7 个 `kb_*` 工具且名称、参数和写工具审批规则不变，`cordis.patch.yml` 配置项不变

### Requirement: 客户端图谱读取一致性与全部消费点

Client 拉取 `graph.get` 后 SHALL 让全库图谱、右栏局部图谱、节点打开逻辑、快速打开、`[[` 补全与预览路径匹配、侧栏标签树及上次打开笔记恢复共用同一份规范图模型。内容未变化的重复拉取 MUST 复用原 `graph` 对象引用；迟到或已切换知识库的响应 MUST 丢弃。打开节点时：`tag:` 前缀节点 SHALL 搜索对应标签；`missing` 占位节点 SHALL 经应用内确认后按 `path` 新建；其余节点 SHALL 打开对应库内笔记。快速打开与补全候选 MUST 只含非占位节点。

#### Scenario: 快速打开与补全排除占位节点

- **WHEN** 图中同时存在普通笔记与 `missing: true` 占位节点，用户打开快速打开并输入标题或路径片段，或在编辑器输入 `[[`
- **THEN** 快速打开与补全候选只包含非占位笔记的 `id` 与 `label`（快速打开的前缀优先排序、前 30 条上限以及补全原有交互规则保持），预览中未保存双链匹配的路径候选同样只含非占位笔记路径

#### Scenario: 标签树与三类节点点击结果

- **WHEN** 图模型加载后用户查看侧栏标签树，并分别在图谱点击标签节点、未创建占位节点（确认与不确认各一次）和普通笔记节点
- **THEN** 标签树层级与计数和迁移前对同内容笔记的计算结果一致，点击标签节点进入该标签搜索、点击占位节点弹出应用内确认且仅在确认后按节点 `path` 创建并打开、点击普通笔记直接打开该笔记

#### Scenario: 内容不变复用引用

- **WHEN** 首次加载完成后再次执行 `loadData`，两次拉回的图模型节点与边逐项内容相同（例如期间只新建了不含笔记的空文件夹或重复保存后图未变化）
- **THEN** 第二次状态更新后的 `data.graph` 与第一次是同一对象引用，不触发以 `data.graph` 为依赖的 `note.search` 重查，也不触发全库或局部可见图重新计算

#### Scenario: 切换知识库丢弃迟到响应

- **WHEN** 知识库 A 的 `loadData` 尚在等待响应时用户切换到知识库 B，随后 A 的慢响应才返回
- **THEN** A 的节点、标签与边不写入当前 `data.graph`，快速打开、补全和两块图谱画布只看到知识库 B 的数据

### Requirement: 全库与局部画布统一迁移到 ForceGraphView

`KnowledgeNotesPlugin` 的全库图谱与右栏局部图谱 SHALL 统一渲染 `libs/graph` 的 `ForceGraphView`，由插件在浏览器端注入基于 `force-graph`（`1.52.1`）的稳定工厂函数并注入 `forceGraphCss` 作用域样式；插件 Client 源码 MUST NOT 再渲染 `GraphView`。全库图谱 SHALL 显示链接方向箭头、支持拖动后固定与「取消固定」、避开左侧浮层并保留缩放/适应窗口控件；局部图谱 SHALL 使用紧凑模式显示标签且不显示缩放工具栏，绘制方向箭头且不启用拖动固定。

#### Scenario: 全库 ForceGraphView 渲染与方向箭头

- **WHEN** 打开知识库全库图谱且模型含 `a → b` 链接
- **THEN** 画布由注入了 `force-graph` 实例的 `ForceGraphView` 呈现，连线目标端绘制箭头，非紧凑区域显示放大、缩小和适应窗口按钮，适应窗口遵守左侧浮层 `insetLeft` 让位规则，节点颜色来自与图例一致的顶层分组色映射

#### Scenario: 局部紧凑画布与方向

- **WHEN** 打开一篇存在出链或反向链接笔记的右栏局部图谱
- **THEN** 以 `compact` 模式渲染 `ForceGraphView`，持续显示节点标签、不显示缩放按钮、不显示「取消固定」按钮，连线带目标方向箭头且初始中心 `activeId` 高亮

#### Scenario: 拖动固定与取消固定按钮

- **WHEN** 用户在全库图谱拖动一个节点使其在松开处固定，随后点击出现的「取消固定」按钮
- **THEN** 拖动结束后该节点保持固定位置（带固定标记），非紧凑工具区在存在固定节点时出现「取消固定」按钮，点击后所有固定解除且引擎实例未销毁重建

#### Scenario: 插件源码不再使用 GraphView

- **WHEN** 静态检查 `KnowledgeNotesPlugin/src` 下的导入与 JSX
- **THEN** 不存在任何对 `libs/graph/GraphView.tsx` 的导入或 `<GraphView` 渲染，也不存在从 `src/host` 或 `src/shared` 对 `force-graph` 的导入

### Requirement: 图谱视图切换、空态与引擎降级

用户单击图谱节点后的打开与导航行为 SHALL 与既有知识图谱一致；图谱保持打开且数据未变化时 MUST NOT 重置节点位置或用户调整后的视角。全库过滤无匹配或知识库无可显示节点时 SHALL 只显示一条上下文相关的空态文字；局部图结果为空时 SHALL 显示局部空态提示。引擎工厂抛错或返回无效实例时 SHALL 只在对应图谱区域内显示纯文本错误提示，笔记编辑、阅读与其他右栏信息 MUST 仍可正常使用。

#### Scenario: 点击节点导航与键盘候选打开

- **WHEN** 在全库图谱点击普通笔记节点，或在过滤框输入关键词后按 Enter（输入法组合输入期间除外），或点击/键盘激活前 8 条匹配候选按钮
- **THEN** 均打开目标笔记并把主视图切回笔记视图，当前未保存笔记内容按既有自动保存/离开保护规则处理而不静默丢失

#### Scenario: 局部中心切换后重新居中

- **WHEN** 用户先在右栏局部图谱手动平移或缩放视图，再切换到另一篇中心笔记
- **THEN** 旧局部图谱实例被清理（暂停动画、析构并移除挂载节点与监听），新实例围绕新中心笔记初始化并适应窗口，新中心节点出现在可视区域内

#### Scenario: 后台轮询与减少动态效果不重排

- **WHEN** 全库图谱保持打开且用户手动平移过视角后，后台轮询发生但索引 `revision` 未变，或收到内容完全相同的图模型更新；另在系统开启「减少动态效果」时重复打开与切换
- **THEN** 节点位置、已固定状态与缩放/平移视角保持不变且不重建引擎；减少动态效果时布局直接完成且视图调整不使用过渡动画

#### Scenario: 单一空态文案

- **WHEN** 分别处于空知识库全库图谱、输入无匹配词的过滤状态，以及局部邻域返回零节点的情况
- **THEN** 对应图谱区域只出现一条与该状态对应的空态文字（全库无匹配为「没有匹配的节点」，全库无数据为含 `[[` 引导的提示），DOM 中不存在第二个覆盖同区域的 `.kb-graph-empty` 文案层

#### Scenario: 引擎异常局部降级

- **WHEN** `createForceGraph` 抛出异常或返回不具备 `graphData` 方法的对象
- **THEN** 对应画布区域显示纯文本错误提示且不向上抛出导致 React 面板卸载，笔记编辑器、正文阅读、右栏大纲与出链/反链区域仍可正常操作

### Requirement: 图谱主题、键盘可达与样式共存

图谱界面与节点/连线/高亮颜色 SHALL 跟随 DSH 浅色或深色主题变化，主题切换 MUST 只更新颜色而不重置布局。键盘用户 SHALL 能通过过滤框、候选列表、复选开关及画布方向键/加减号/`0` 完成节点查找、打开与视图控制。`force-graph` 注入宿主 `document.head` 的无作用域类样式 MUST NOT 改变本插件其他区域或其他已安装插件面板的可见布局与样式，且未引用新纯模型的其他插件产物 MUST 保持不变。

#### Scenario: 深浅主题切换只改颜色

- **WHEN** 图谱布局稳定后切换文档根节点的 `data-ds-dark-theme` 属性
- **THEN** 画布读取新的文字、次要文字、强调与背景令牌色并重新绘制，节点坐标、缩放/平移视角不变且 `createForceGraph` 未再次调用

#### Scenario: 画布键盘控制与可达性说明

- **WHEN** 键盘焦点位于图谱画布可聚焦容器，依次按方向键、`+`、`-`、`0`
- **THEN** 视图分别平移、放大、缩小并适应窗口；容器无障碍名称包含节点数量与键盘操作提示；Tab 焦点顺序可达过滤输入框、三个过滤开关、匹配候选按钮以及画布右下角的缩放按钮

#### Scenario: 全局样式与其他插件互不污染

- **WHEN** 加载本插件 Client 产物后打开全库图谱，再切换到其他插件面板并返回
- **THEN** `force-graph` 向 `document.head` 注入的样式仅涉及 `.force-graph-container` 与 `.float-tooltip-kap` 类名（后者本组件已关闭使用），本插件编辑器、弹窗与其他插件面板的外观不因这些规则改变

#### Scenario: 未接入插件产物不受影响

- **WHEN** 在记录实施前基线后，对 `WechatArticlePlugin`、`MyCreatorPlugin`、`Star500Plugin`、`MulticaPlugin` 分别执行只读 `npm run check:build` 并比对文件哈希
- **THEN** 本变更未改写这四个插件的源码、`package.json`、`package-lock.json` 或 `lib/`（`lib/` 文件哈希与实施前一致），且它们的 `check:build` 结果与实施前基线一致
