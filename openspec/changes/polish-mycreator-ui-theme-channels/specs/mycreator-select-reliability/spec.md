# Spec Delta

## Purpose

规定 `JimengSelect` 悬浮选择组件的值域与键唯一性、未知值语义、弹窗内定位与滚动行为、键盘与 ARIA 契约，以及 `MediaStudio` 参数枚举、模型复合键归一化与空目录入口，消除「选择框选不中、选错渠道、值不在列表里」一类缺陷。

## ADDED Requirements

### Requirement: 选项值唯一性与重复值防御

`SelectOption` 的 `value` MUST 在同一实例内唯一；组件 MUST 在渲染前对 `options` 做确定性去重（保留首个出现项），MUST NOT 产生重复的 React `key`，并在开发/测试环境对重复值输出一次可定位的告警。跨渠道同名模型的展示 MUST 使用 `channelId::modelId` 复合值，不得复用裸模型 id。

#### Scenario: 跨渠道同名模型可分别选中

- **WHEN** 用户同时配置 MiniMax 国内与国际渠道，两个渠道都提供 `image-01`
- **THEN** 模型下拉出现两个可区分条目，选中任何一个都解析到其所属渠道，生成请求使用该渠道的 `baseUrl` 与密钥

#### Scenario: 重复值不产生 React 键冲突

- **WHEN** 传入的 `options` 含两个相同 `value`
- **THEN** 弹层只渲染首项、无重复 `key` 警告，选中结果与触发器显示保持一致

### Requirement: 未知值语义与草稿归一化

当 `value` 非空但不在 `options` 内时，`JimengSelect` MUST 以「未知值」态显示原始值（弱化样式 + `title` 提示），MUST NOT 标记任何选项为已选中（`aria-checked` 不得为 `true`），且 MUST NOT 静默替换用户草稿。模型目录变化时 `MediaStudio` MUST 重新归一化草稿：当前 `modelId` 仍存在则保留；否则回落到 `state.imageModel` / `state.videoModel`，再回落首个可用模型，并按新模型重置参数。

#### Scenario: 模型在保存设置后消失

- **WHEN** 用户删除了草稿正在使用的渠道或模型并保存
- **THEN** 草稿切换到默认可用模型并重置比例/清晰度/时长，界面不残留不存在的模型名

#### Scenario: 触发器的值与选项必须同源

- **WHEN** 任一参数选择器（比例、清晰度、时长、张数）渲染
- **THEN** 其显示值一定来自本次渲染的 `options`，不得出现「显示 2K 但选项只有 1K」的错位

### Requirement: 参数枚举单一来源与大小写归一

比例、分辨率、时长、张数的可选项 MUST 由同一纯函数从模型能力 `parameters` 派生，MUST NOT 在组件内另写第二套回退枚举。枚举匹配 MUST 大小写不敏感（如 `1080P` 与 `1080p` 视为同项），并在提交时 MUST 回填模型 spec 中的原始枚举字面量。

#### Scenario: 视频分辨率不再错位

- **WHEN** 视频模型 spec 声明 `resolution.enum = ['768P', '1080P']`
- **THEN** 下拉选项为 `768P` / `1080P`，默认值取 spec 默认或首项，选择 `1080P` 后请求体内为 `1080P`，不被静默丢弃

#### Scenario: 兼容小写端点

- **WHEN** 模型 spec 使用 `['720p', '1080p']` 而草稿保存了 `1080P`
- **THEN** 触发器命中 `1080p` 选项并显示为已选中，提交值为 spec 的 `1080p`

### Requirement: 弹层定位、裁剪边界与滚动重算

弹层 MUST 以最近的 `[role="dialog"]`（无则 `.mc-modal`，再退 `.mc-root`）作为裁剪边界计算可用空间，MUST 在下方空间不足时向上翻转，MUST 保证宽度不小于触发器的可见内容且不越过左右边界。滚动（含弹窗内部滚动）、窗口尺寸变化与布局变化时，弹层 MUST 重算位置或随滚动同步移动，MUST NOT 以「直接关闭」作为定位失效的处理方式。

#### Scenario: 设置弹窗内滚动不关闭下拉

- **WHEN** 用户在渠道设置弹窗内展开驱动选择器后滚动弹窗内容
- **THEN** 弹层保持打开并跟随锚点重新定位，不出现「一滚就没」的行为

#### Scenario: 窄屏弹层不越界

- **WHEN** 工作台宽度小于 500px（`data-layout="compact"`）且用户在内容区底部展开选择器
- **THEN** 弹层在上方展开，左右边界不超出可视区与弹窗内边距

### Requirement: 弹层不受祖先包含块影响

弹层 MUST 渲染在与触发器相同主题作用域、但不受 `backdrop-filter` / `filter` / `transform` / `contain` 祖先影响的挂载点（例如 `.mc-root`），MUST NOT 让这些祖先成为 `position: fixed` 的包含块。弹层坐标 MUST 以视口为基准，MUST 位于设置弹窗遮罩之上，且设置弹窗的焦点陷阱 MUST NOT 抢走弹层内的焦点。

#### Scenario: 输入卡内展开不偏移

- **WHEN** 用户在带 `backdrop-filter` 的输入卡内展开模型或清晰度选择器
- **THEN** 弹层的左上角与触发器对齐，不出现整体下移或右移

#### Scenario: 设置弹窗内展开不偏移

- **WHEN** 用户在设置弹窗（遮罩带 `backdrop-filter`）内展开驱动或外观选择器
- **THEN** 弹层贴合触发器并显示在遮罩之上，搜索框可获得焦点且输入不被抢走

### Requirement: 键盘与 ARIA 契约

打开状态下，`JimengSelect` MUST 支持 `ArrowUp` / `ArrowDown`（循环）、`Home` / `End`、`PageUp` / `PageDown`、`Enter`（确认）、`Escape`（关闭并回焦触发器）、`Tab`（关闭并让焦点自然离开）；触发器 MUST 提供 `aria-haspopup`、`aria-expanded`、`aria-controls`，列表 MUST 暴露与当前高亮项对应的 `aria-activedescendant` 或等效可聚焦项语义，可搜索时搜索框 MUST 有可读 `aria-label`。

#### Scenario: 键盘完整走完一次选择

- **WHEN** 用户聚焦触发器按 `Enter` 打开、用 `ArrowDown` 移动、按 `Enter` 确认
- **THEN** 目标项被选中、弹层关闭、焦点回到触发器，屏幕阅读器可读出当前选中项

#### Scenario: Escape 关闭并可重新打开

- **WHEN** 用户按 `Escape` 关闭弹层后再次点击触发器
- **THEN** 弹层以当前选中项为初始高亮重新打开

### Requirement: 设置弹窗对话框契约

设置弹窗 MUST 具备 `role="dialog"`、`aria-modal="true"`、由标题 id 指向的 `aria-labelledby`；`Escape` MUST 通过窗口级监听关闭（不依赖 backdrop 可聚焦）；`Tab` / `Shift+Tab` MUST 在弹窗内循环（焦点陷阱）；关闭后 MUST 将焦点还给打开按钮。保存进行中 MUST 允许关闭但不重复提交。

#### Scenario: Escape 在任意焦点位置都能关闭

- **WHEN** 焦点位于弹窗输入框或滚动区空白处时按下 `Escape`
- **THEN** 弹窗关闭，且未保存的改动不写入配置

### Requirement: 空模型目录给出去配置入口

当当前模式的模型列表为空（未配置渠道或全部禁用）时，模型选择器 MUST 呈现「未配置渠道」状态，并 MUST 提供直接打开渠道设置的入口，MUST NOT 展开一个只有「无匹配项」的空弹层。

#### Scenario: 未配置渠道时的引导

- **WHEN** 用户进入图片模式且没有任何可用渠道密钥
- **THEN** 模型胶囊显示未配置状态，点击后打开渠道设置弹窗并聚焦到添加默认渠道的操作

### Requirement: 文本与标签的可读性回归

工作台 MUST NOT 出现「同一元素既设渐变背景裁切又设不透明前景色」导致渐变失效的写法；模式切换按钮 MUST 使用可被辅助技术识别的选中语义（`aria-selected` 的 `tab` 语义或 `aria-pressed` 的 `toggle` 语义，二选一并保持一致），MUST NOT 混用。

#### Scenario: 模式切换语义一致

- **WHEN** 用户在图片/视频/游戏/小说之间切换
- **THEN** 当前模式在 DOM 上只有一处被标记为选中，读屏播报与视觉高亮一致
