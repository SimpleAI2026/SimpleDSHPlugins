# Spec Delta

## Purpose

规范 Multica 工作台的间距、布局、边框与状态视觉基线，定义可跨页面复用的通用 Modal、确认弹窗、浮层、表单与布局组件以及通用对话展示组件的可观察行为契约，保证深浅主题、双语与多档宽度下的可读性、可访问性和一致性。

## ADDED Requirements

### Requirement: 间距刻度与弹窗内边距统一
界面间距 SHALL 取自统一间距刻度令牌，同类容器不叠加重复外边距；弹窗标题区、正文、页脚与内部提示条 MUST 共享同一水平内边距，使文本左边界对齐。详情页操作栏与上方分隔线之间 MUST 保留标准垂直间距，通知提示在带 `gap` 的布局中 MUST NOT 再叠加额外外边距。

#### Scenario: 弹窗内各区域左边界一致
- **WHEN** 打开包含表单分组、提示条、属性网格与页脚的任意弹窗
- **THEN** 标题、正文表单字段容器、Notice 内容容器与 footer 内容区相对弹窗左边缘的距离均等于统一水平 inset
- **AND** 页脚按钮可右对齐且不参与文字左边缘比较，弹窗正文不出现由内部容器额外水平 margin 造成的错位

#### Scenario: 提示条在网格中不叠加外边距
- **WHEN** 表单网格或操作区通过 `gap` 控制子项间距且内部渲染提示条
- **THEN** 提示条与相邻元素的视觉间距等于该网格的 `gap`，不额外多出垂直或水平 margin

#### Scenario: 详情操作栏与标题分隔线留白
- **WHEN** 查看智能体、运行时、小队或任务详情页的操作按钮行
- **THEN** 按钮行顶边与标题区底线之间存在标准间距刻度内的留白（非 0px）

### Requirement: 控件尺寸档位与字号层级一致
交互控件高度 MUST 收敛到统一尺寸档位（紧凑 28px、默认 32px、大号 36px、粗指针触控 44px）；正文与普通按钮字号默认为 14px，12px 仅用于元数据、辅助说明、计数、徽标和紧凑表格；组件样式 MUST NOT 依赖文件末尾高特异性覆盖把一批 12px 控件改成 14px 却保留 26px 最小高度，也不得产生 10/11/13/15px 正文字号。

#### Scenario: 工具栏与表单控件高度一致
- **WHEN** 在同一工具栏或同一表单行中并排放置按钮、下拉选择、文本输入与搜索框
- **THEN** 同一档位控件的计算高度一致（默认 32px），且文本在控件内垂直居中

#### Scenario: 紧凑字号控件高度匹配
- **WHEN** 检查使用 12px 元数据字号的紧凑控件或徽标旁操作项
- **THEN** 其字号与最小高度档位匹配，不出现 14px 文字挤压在 26px 高度内的情况

#### Scenario: 粗指针设备触控尺寸
- **WHEN** 在 `pointer: coarse` 环境下查看图标按钮与主要触控控件
- **THEN** 可点击控件命中尺寸不小于 44px 或既有触控令牌规定尺寸

### Requirement: 样式表死规则与重复定义清理
样式表 MUST NOT 保留没有任何渲染节点使用的按钮变体、布局容器或模式切换类名；同一选择器的重复布局规则 MUST 合并为单处声明。主题令牌、组件令牌与宿主别名令牌的层级 MUST 保持可静态校验：组件规则颜色只引用 `--multica-*` 令牌，且暗色主题显式覆盖软状态背景色。

#### Scenario: 死样式选择器零残留
- **WHEN** 检索样式表中的历史遗留按钮变体、表单页脚、模式胶囊与重复分栏规则
- **THEN** 未被任何组件引用的选择器已从样式表移除，重复的分栏网格规则只剩单处定义

#### Scenario: 暗色软状态色可见且对比达标
- **WHEN** 在 `body[data-ds-dark-theme]` 下查看危险、警告与信息类徽标或浅底提示
- **THEN** 背景色使用暗色下定义的 `--multica-*` 软色令牌，文字与背景对比度不低于 4.5:1

### Requirement: 通用弹窗滚动与固定正文布局契约
通用 `Modal` 组件 SHALL 在向后兼容既有 `title`、`children`、`footer`、`onClose`、`busy`、`size`、`closeLabel` 等用法（含条件挂载与既有导出）的前提下提供固定正文布局模式与更完整的尺寸档位。默认滚动模式下正文独立滚动且页脚固定可见；固定正文模式下正文不滚动、无默认内边距，由内部面板独占滚动区；`confirm` 尺寸保持紧凑浮层宽度，`wide` 与 `full` 提供大内容空间而不依赖 `:has()` 选择器改尺寸。

#### Scenario: 长表单正文滚动页脚可达
- **WHEN** 在 `default` 或 `wide` 尺寸且默认滚动模式下打开内容超出视口的表单弹窗
- **THEN** 标题与底部操作按钮始终可见，只有正文区域滚动，底部提交按钮不被推出视口

#### Scenario: 固定正文模式由内部列表独占滚动
- **WHEN** 以 `full` 尺寸与固定正文布局打开执行记录（转录）或对话弹窗
- **THEN** 弹窗自身不出现正文滚动条，内部虚拟列表或消息流容器具有确定高度并可独立滚动
- **AND** 底部只存在一组页脚操作按钮，不出现重复页脚

#### Scenario: 紧凑确认弹窗保持浮层留白
- **WHEN** 在 375px 宽移动视口打开确认尺寸弹窗
- **THEN** 弹窗宽度小于视口宽度且左右留白各不小于 16px，高度不超过视口可用高度，正文可滚动

### Requirement: 通用弹窗语义描述与初始焦点扩展
通用 `Modal` SHALL 支持 ReactNode 标题、可选 `description`（通过 `aria-describedby` 关联到对话框）、标题区右侧附加内容与 `initialFocusRef`。弹窗打开时 MUST 优先聚焦 `initialFocusRef` 指定的元素；未指定时保持既有可聚焦元素策略。弹窗宽度布局推断 MUST 读取工作台根节点的布局属性，MUST NOT 把弹窗背板自身误识别为工作台根节点。

#### Scenario: 描述与标题读屏关联
- **WHEN** 以带 `description` 和自定义节点标题打开弹窗
- **THEN** `role="dialog"` 元素的 `aria-labelledby` 指向标题、`aria-describedby` 指向描述文本节点

#### Scenario: 指定初始焦点生效
- **WHEN** 传入 `initialFocusRef` 指向底部「取消」按钮并打开确认弹窗
- **THEN** 弹窗完成挂载后 `document.activeElement` 为该取消按钮

#### Scenario: 嵌套弹层 Escape 与焦点归属不回归
- **WHEN** 在弹窗内打开下拉浮层或二级确认弹窗后按 Escape 并连续 Tab
- **THEN** Escape 只关闭最顶层浮层或弹窗，Tab 焦点只在当前弹窗及同 owner 的可见浮层内循环，不逃逸到宿主 DSH 页面

### Requirement: 通用确认弹窗失败可见且不误关
系统 SHALL 提供通用 `ConfirmDialog` 组件统一承载危险与需确认操作，并替换各页面重复手写的确认弹窗模板与行内二次确认条。确认回调抛错或 reject 时 MUST 保持弹窗打开、解除 busy 并在弹窗内显示本地化错误提示；回调 resolve 返回 `false` 时 MUST 保持弹窗打开；仅当回调成功完成且未返回 `false` 时才调用关闭回调。确认进行中 MUST 禁止重复提交和通过 Escape/背板误关。

#### Scenario: 智能体归档接口失败保持确认窗
- **WHEN** 用户在归档确认弹窗点击确认且后端归档请求失败返回错误
- **THEN** 确认弹窗保持打开，busy 状态解除，弹窗内出现本地化错误说明，用户可重试或取消

#### Scenario: 删除任务或关联项失败保持确认窗
- **WHEN** 删除任务、移除小队成员或删除运行时等确认操作返回失败
- **THEN** 对应确认弹窗不自动关闭，错误信息在弹窗内可见

#### Scenario: 确认成功才关闭并归还焦点
- **WHEN** 确认回调成功 resolve
- **THEN** 弹窗调用关闭回调并在关闭后把焦点归还触发按钮（若触发元素仍在文档中）

#### Scenario: 提交中阻止重复触发与误关
- **WHEN** 确认回调处于 pending 状态时用户双击确认按钮或按 Escape、点击背板
- **THEN** 不重复发起请求且不关闭弹窗

### Requirement: 通用浮层定位与菜单键盘契约
系统 SHALL 提供通用浮层定位/挂载原语，统一管理 portal 挂载、owner 标识、锚定触发器的位置与最大高度、外点关闭与 Escape 关闭并归还焦点；`position` 与 `z-index` MUST 由 CSS 类控制，inline 样式仅承载计算后的像素位置与尺寸约束。下拉选择、模型选择与收件箱稍后处理菜单 MUST 复用该原语：下拉箭头图标方向向下，`role="menu"` 菜单支持 ArrowUp/ArrowDown/Home/End/Escape 与焦点归还。

#### Scenario: 下拉箭头方向正确
- **WHEN** 查看多选下拉、模型选择触发器上的展开指示图标
- **THEN** 图标为向下箭头（chevron-down），展开态按样式规则旋转或保持向下语义，不显示为右箭头 `>`

#### Scenario: 稍后处理菜单支持键盘与外点关闭
- **WHEN** 在收件箱聚焦「稍后处理」触发按钮并按 Enter/Space 打开菜单，随后按 ArrowDown、Escape 或点击菜单外区域
- **THEN** 菜单以 `role="menu"` 展示且锚定在触发按钮附近不超出视口；ArrowDown 在 `menuitem` 间移动焦点；Escape 或外点点击关闭菜单且 Escape 后焦点回到触发按钮

#### Scenario: 浮层在弹窗内不劫持弹窗 Escape
- **WHEN** 在 Modal 内打开基于该原语的浮层并按一次 Escape
- **THEN** 浮层关闭且 `stopPropagation`/`preventDefault` 生效，底层 Modal 保持打开，焦点回到浮层触发控件

### Requirement: 表单字段关联与文件上传键盘可达
文本输入、多行输入、下拉选择与搜索框 SHALL 通过统一字段包装组件关联 `label`、`htmlFor`/`id`、`aria-describedby`（提示与错误）及 `aria-invalid`。标签文本 MUST 通过 `htmlFor` 指向控件 id，MUST NOT 依赖包裹整个网格或容器的 `<label>` 隐式关联。文件上传入口 MUST 使用可聚焦的原生 `button`（或 `Button` 组件）触发隐藏 `<input type="file">`，MUST NOT 用不可聚焦的 `<label>` 伪装按钮作为唯一入口；隐藏文件输入仍保留可被测试定位的选择器与原生 change 处理。

#### Scenario: 标签点击聚焦对应输入控件
- **WHEN** 点击表单字段可见标签文本
- **THEN** 焦点落在该字段对应的输入框、文本域或下拉触发器上，而不是容器内第一个无关输入框

#### Scenario: 校验错误与输入控件关联
- **WHEN** 字段展示错误说明时检查输入控件可访问属性
- **THEN** 控件具有 `aria-invalid="true"` 且 `aria-describedby` 包含错误节点 id

#### Scenario: 键盘触发附件上传
- **WHEN** 在评论或运行附件上传入口使用 Tab 聚焦并按 Enter/Space
- **THEN** 触发上传按钮的 click 并打开文件选择（通过触发隐藏 file input 的 click），全程无需鼠标

### Requirement: 页面标题层级与工作表面边框边界
页面主标题、详情标题与区块标题 MUST 具有可区分的字号/字重层级，同一视图 header 区 MUST NOT 出现两个同字号 `h1` 叠加双底线。页头副标题 MUST 使用真实描述文案，MUST NOT 把「暂无智能体」等空态提示当作常驻页头说明。边框使用遵循视觉减法：输入控件、次要按钮、浮层与非全屏 Modal 保留 1px 弱边框；chrome 区域只用 1px 分隔线；分组 Section、列表选中项、子任务/关联链接行 MUST NOT 加包围边框盒，相邻链接行不得出现叠加的 2px 双边框。

#### Scenario: 团队页头与详情头层级区分
- **WHEN** 打开团队页并选中一个智能体查看右侧详情
- **THEN** 页头只有一个 `h1`，详情标题使用较低一级标题语义与字号，页头副标题不是空列表提示文案

#### Scenario: 关联链接行无边框叠加
- **WHEN** 在任务详情查看子任务或关联项链接列表（`.multica-related-link`）
- **THEN** 链接行计算边框为 0 或仅保留行间分隔线，相邻行之间不出现 2px 双线，且宽度不被强制撑成带外框的全宽按钮盒

#### Scenario: 列表选中态不加外框
- **WHEN** 选中团队主从列表、收件箱列表中的任意一行
- **THEN** 选中行通过浅底色与字重表达，不新增 1px 外包围边框导致行高跳动或双线

### Requirement: 收件箱空选择与成员列表滚动布局
收件箱在未选中会话项时 MUST 只渲染单列列表或让空态占满整个内容区，MUST NOT 在窄列网格中把空态详情块堆叠到列表下方形成上下两行。成员管理页的内容区 MUST 具备自身垂直滚动能力，在成员较多或视口较矮时所有成员行与操作入口均可滚动到达，不被页面根容器的 `overflow: hidden` 裁切。

#### Scenario: 收件箱未选中项不出现双行堆叠
- **WHEN** 在收件箱取消选择或初始无选中项时测量列表与右侧空态的位置
- **THEN** 桌面宽屏下空态位于列表右侧详情区，窄屏单列下只显示列表或互斥的空态视图，二者垂直重叠堆叠行数为 0

#### Scenario: 成员页底部成员可滚动到达
- **WHEN** 构造超出视口高度的成员列表并滚动成员内容容器到底部
- **THEN** 最后一名成员的操作按钮完整可见且未被裁剪，`scrollHeight > clientHeight` 时容器可正常滚动

### Requirement: 团队窄屏主从导航一致
团队下智能体、运行时、小队、成员等主从结构在窄屏（低于既定断点）SHALL 与任务/收件箱一致采用前进式主从视图切换：列表态只显示列表，进入详情态只显示详情并提供明确「返回列表」按钮；MUST NOT 把固定 240px 列表简单堆叠在详情上方迫使用户长距离滚动。

#### Scenario: 窄屏从列表进入详情再返回
- **WHEN** 在 375px 宽度下打开团队智能体列表并点击某一智能体
- **THEN** 详情视图占据内容区且列表不再占上方空间，点击「返回列表」后回到列表且保留原选中与滚动上下文

#### Scenario: 宽屏保持主从并排
- **WHEN** 在 1280px 宽度下查看团队智能体或运行时主从页
- **THEN** 列表与详情左右并排展示，详情内嵌对话面板高度有界且详情其余分区仍可正常滚动查看

### Requirement: 状态徽标语义与优先级表达收敛
胶囊形 Badge MUST 仅用于状态与计数，并统一 `neutral`/`info`/`success`/`warning`/`danger` 等 tone 的视觉映射（补齐 info tone 与 warning 的浅底/边框/字色完整组合）；优先级 MUST 使用「图标 + 文字」表达而非状态胶囊。系统 MUST 收敛重复的状态胶囊样式类，同一状态语义在列表、详情与运行记录中呈现一致的颜色与文案。

#### Scenario: 优先级不使用胶囊背景
- **WHEN** 在任务列表、详情属性栏查看优先级标识
- **THEN** 优先级以图标加本地化文字展示，无胶囊背景色块与圆角边框

#### Scenario: info 与 warning 徽标样式完整
- **WHEN** 分别渲染 `tone="info"` 与 `tone="warning"` 的 Badge
- **THEN** 两者均具有匹配的软背景、文字色与必要边框色令牌，而非仅改变文字颜色

### Requirement: 跨页面公共组件复用与裸控件收口
系统 SHALL 提供并实际复用统一公共组件族：`Modal`（增强）、`ConfirmDialog`、`Popover`、字段包装与 `TextField`/`TextAreaField`/`SearchInput`、`SegmentedControl`、`PageHeader`/`Section`/`PropertyGrid`、`SelectableList` 与主从分栏布局、统一 `Badge`/`Notice` 及单源 `Icons`。任务、收件箱、团队四分区、工作区弹窗与转录弹窗中的重复结构 MUST 迁移到上述组件，不再保留裸 `<button className="...">` 绕过 Button 变体体系或各页私有复制的确认/表单模板；既有测试与 e2e 依赖的 DOM 锚点类名与导出签名 MUST 保持兼容或同步更新对应测试。

#### Scenario: 公共组件在各业务页面真实消费
- **WHEN** 静态检查 Inbox、Issues、Agents、Runtimes、Squads、Members、Modals 与 task-transcript 对应 overlay 源码
- **THEN** 确认弹窗均经由 `ConfirmDialog` 渲染、页面操作按钮均经由 `Button` 变体渲染、字段标签均经由统一字段组件关联，不再存在 `.multica-delete-confirm` 等页面私有重复模板

#### Scenario: 既有导出与 DOM 锚点兼容
- **WHEN** 运行既有 `shared-ui`、`team-ui`、`issue-execution-ui` 测试与静态 DOM 契约测试
- **THEN** `Modal`、`useModalOwner`、`focusNextModalControl`、`Button` 等既有导出保持可用，列表行、属性网格、页脚按钮与隐藏文件输入的约定选择器仍可命中

#### Scenario: 多选与模型选择重构后行为不回归
- **WHEN** `MultiSelect` 与 `ModelPicker` 改为基于公共浮层原语渲染后执行搜索、多选、模型/推理档位选择、Tab 与 Escape 操作
- **THEN** 选中值、回调参数与弹窗内焦点约束与重构前一致

### Requirement: 通用对话消息流投影与工具过程展示
通用对话展示组件 SHALL 接收结构化消息项与运行状态渲染只读或可交互对话流：用户消息右对齐气泡，助手文本以 Markdown 渲染；连续流式增量文本 MUST 合并为同一文本块，完成后到达的非增量完整消息若与已累积增量重复或为其超集时 MUST 去重替换而非重复显示；工具调用与工具结果按调用标识配对成可折叠卡片，思考内容折叠展示。终态完成但无文本块时 MUST 以该轮最终输出兜底；错误事件与运行错误字段 MUST 去重展示，展示文本 MUST 经密钥脱敏处理。

#### Scenario: 流式增量与最终消息不重复显示
- **WHEN** 同一轮运行先产生多条 `delta: true` 文本事件，随后产生一条内容等于（或涵盖）已累积文本的 `delta: false` 消息事件
- **THEN** 对话流中该段助手回复只渲染一次且内容完整，不翻倍也不截断

#### Scenario: 工具调用与结果配对折叠
- **WHEN** 一轮运行包含两次工具调用及其结果事件（含乱序到达的结果）
- **THEN** 每个工具调用渲染为一张可折叠卡片，标题含工具名与参数摘要，展开后可见对应结果输出；无匹配调用的结果有独立兜底展示

#### Scenario: 空文本块时用最终输出兜底
- **WHEN** 某轮运行状态为 `completed` 且事件流未产生可见助手文本块，但 `run.output` 非空
- **THEN** 助手气泡渲染 `run.output` 内容

#### Scenario: 思考与降级状态可见
- **WHEN** 运行包含思考事件或运行 `continuity` 为 `fresh-fallback`
- **THEN** 思考内容收进默认折叠的「思考过程」区块；`fresh-fallback` 时在该轮上方显示本地化的上下文连续性降级提示

### Requirement: 通用对话输入与滚动跟随交互
通用对话输入区 SHALL 支持 Enter 发送、Shift+Enter 换行，且在输入法组合输入（composition）期间按 Enter MUST NOT 触发发送；空白文本 MUST 禁止发送。对话流仅当用户本就停留在底部附近时才随新内容自动滚动，用户向上翻阅时新内容到达 MUST NOT 强行拉到底部，并显示「回到底部」按钮。输入区与状态条 MUST 明确区分空闲、排队中、运行中、失败可重发与已取消状态；运行中提供停止入口（取消当前活跃运行），失败轮提供「重新发送」入口且不清空输入框草稿；动效遵循 `prefers-reduced-motion`。

#### Scenario: 输入法组合期间 Enter 不发送
- **WHEN** 用户在输入框进行中文输入法组合（`isComposing` 为 true 或 keyCode 229）并按 Enter
- **THEN** 不触发发送回调，输入框文本保持不变

#### Scenario: Enter 发送与 Shift+Enter 换行
- **WHEN** 输入非空白文本后按 Enter，或另一次按 Shift+Enter
- **THEN** Enter 调用一次发送回调并在受理后清空草稿；Shift+Enter 只在文本中插入换行不发送；纯空白文本按 Enter 不发送

#### Scenario: 上翻阅读不被新流式文本打断
- **WHEN** 用户向上滚动使视口距底部超过跟随阈值，此时新流式事件到达
- **THEN** 滚动位置不被强制拉回底部，界面显示「回到底部」按钮；点击后恢复底部跟随并隐藏该按钮

#### Scenario: 运行中停止与失败后重发保留草稿
- **WHEN** 运行处于 `running` 时点击停止按钮，或某轮失败后点击「重新发送」且输入框另有未发送草稿
- **THEN** 停止调用对应运行的取消接口并显示取消中状态；重新发送以该轮用户原文重新发起对话，且不覆盖输入框内现有草稿

### Requirement: 响应式深浅主题与视觉验收矩阵
界面改动 SHALL 在真实 Chromium 浏览器中通过扩展后的视觉与交互验收：覆盖浅色/深色主题 × 中文/英文语言 × 375/520/640/900/1280px 代表宽度，包含收件箱、成员页、团队详情（含内嵌对话与对话 Modal）、表单弹窗、确认失败态与转录弹窗；普通文本对比度不低于 4.5:1、非文本控件与焦点指示不低于 3:1，各宽度下无页面级横向溢出，可点击控件可访问名称非空。

#### Scenario: 多宽度无横向溢出与无裁切
- **WHEN** 在 375/520/640/900/1280px 视口宽度下依次打开上述核心页面与弹窗
- **THEN** 每个场景 `document.documentElement.scrollWidth <= window.innerWidth + 1` 且关键操作按钮在视口内可达

#### Scenario: 深浅主题对比度抽样达标
- **WHEN** 在浅色与深色主题下用浏览器计算样式抽样正文、辅助文字、按钮、徽标、链接与对话气泡文本
- **THEN** 普通文本对比度均 ≥ 4.5:1，大字号文本与非文本边界/焦点环 ≥ 3:1

#### Scenario: 既有视觉验收脚本扩展场景通过
- **WHEN** 在 `MulticaPlugin` 目录执行扩充后的 `npm run test:e2e:workbench` 与团队相关 e2e 脚本
- **THEN** 原有已通过场景不回归，新增的收件箱未选中、成员滚动、确认失败留窗、归档失败提示与内嵌对话场景断言全部通过
