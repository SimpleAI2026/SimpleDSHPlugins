# Spec Delta

## Purpose

规定 MyCreator 工作台的视觉契约：语义边框、抬升层级、间距与圆角尺度、响应式头部与分栏、通栏与卡内提示的区分、作品瀑布流的阅读顺序与媒体呈现、内联样式收敛、抽屉与灯箱的关闭与焦点行为，以及可见文案的本地化，使界面在深浅两色与 `compact`/`narrow`/`medium`/`wide` 四种宽度下都保持同一套可核对的视觉规则。

## ADDED Requirements

### Requirement: 语义边框尺度

界面 MUST 只使用五类语义边框：分隔线（`--mc-divider`，1px 实线，低对比度）、卡片边框（`--mc-border`，1px 实线）、控件边框（`--mc-control-border`，1px 实线，对相邻底色对比度不低于 3:1）、焦点轮廓（`--mc-control-focus`，`focus-visible` 时 2px outline）、危险边框（`--mc-danger`）。`--mc-control-border` 与 `--mc-control-focus` MUST 在深色与浅色块中都显式定义。

#### Scenario: 深色下控件仍有可见边框

- **WHEN** 工作台处于深色外观并渲染按钮、输入框、选择器与搜索框
- **THEN** 每个控件都有实际生效的 1px 实体边框，不出现 `border-width` 有值而 `border-color` 为空导致的边框消失

#### Scenario: 键盘焦点可见

- **WHEN** 用户用 Tab 键移动焦点到任意按钮、输入框、选择器触发器或可点击卡片
- **THEN** 该元素显示 2px 焦点轮廓且不被容器裁切，失焦后轮廓消失

### Requirement: 抬升层级尺度

界面 MUST 使用固定的抬升层级：基础内容 0、粘性头部 20、抽屉 40、模态遮罩 60、模态 61、浮层菜单 90、toast 100。浮层菜单 MUST 高于模态，toast MUST 高于所有浮层。任何组件 MUST NOT 使用未列入该尺度的 `z-index` 数值。

#### Scenario: 设置弹窗内的下拉浮层不被遮挡

- **WHEN** 用户在设置弹窗中展开模型或渠道选择器
- **THEN** 浮层渲染在弹窗之上且可点击，关闭后弹窗仍可操作

#### Scenario: toast 不被浮层压住

- **WHEN** 浮层菜单处于展开状态时用户触发一次操作反馈
- **THEN** toast 显示在浮层之上，文字完整可读

### Requirement: 间距与圆角尺度

间距 MUST 取 4 的倍数（4/8/12/16/20/24/32），圆角 MUST 取已声明的 `--mc-radius-sm|md|lg|xl` 或 `999px` 胶囊值。同一语义层级在图片、游戏、小说、设置四个界面中 MUST 使用相同的圆角与内边距。

#### Scenario: 同层级容器圆角一致

- **WHEN** 用户依次进入图片、视频、游戏、小说模式并比较卡片、面板与输入卡
- **THEN** 同层级容器的圆角与内边距数值一致，不出现同一位置两种圆角

#### Scenario: 紧凑宽度下内边距收窄

- **WHEN** 工作台宽度进入 `compact` 档
- **THEN** 主滚动区内边距按档位收窄，内容不被横向裁切

### Requirement: 头部与分栏响应式

顶栏 MUST 在空间不足时换行或把模式切换收进可横向滚动的分段控件，MUST NOT 让模式胶囊、状态胶囊或「返回对话」按钮被根容器 `overflow: hidden` 裁掉；游戏与小说的分栏 MUST 在 `compact`/`narrow` 下退化为单列且保持可滚动。

#### Scenario: 窄宽度下所有顶栏操作可点

- **WHEN** 工作台可用宽度小于 500px
- **THEN** 四个模式入口、设置、「返回对话」均可见或可通过横向滚动到达，且都能点击

#### Scenario: 窄宽度下分栏退化为单列

- **WHEN** 在 `compact` 或 `narrow` 宽度进入游戏或小说模式
- **THEN** 目录/预览区与详情区上下排列，两区都可独立滚动

### Requirement: 通栏提示与卡内提示分离

工作台 MUST 区分两种提示：通栏提示（`mc-banner`，贴边、带下边框，用于布局级警告）与卡内提示（`mc-notice`，圆角、带 `error`/`warning`/`info` 变体，用于输入卡、面板与弹窗内部）。组件 MUST NOT 通过内联 `borderRadius` 把通栏提示伪装成卡内提示。

#### Scenario: 输入区错误只在卡片内部

- **WHEN** 图片或视频输入卡内发生提交错误
- **THEN** 错误以圆角卡内提示呈现，边界与卡片内边距对齐，不出现贴边单边线与圆角叠加

#### Scenario: 布局级警告占满一行

- **WHEN** 布局服务不可用导致无法返回对话
- **THEN** 警告以通栏提示出现在顶栏下方并占满整行，可关闭

### Requirement: 作品瀑布流阅读顺序与媒体呈现

作品列表 MUST 按创建时间倒序，以从左到右、从上到下的阅读顺序呈现（不得因多列流式布局把最新作品排到最左下）；媒体缩略图 MUST 使用固定宽高比容器，图片以 `object-fit: contain` 呈现完整画面，视频封面同样保留完整构图，灯箱 MUST 展示未裁切原始比例。

#### Scenario: 最新作品出现在首行首位

- **WHEN** 用户连续生成 5 个作品后刷新工作台
- **THEN** 最新的作品位于第一行第一个位置，其余按时间倒序依次排布

#### Scenario: 竖图不被裁切

- **WHEN** 列表中出现比例为 9:16 的作品
- **THEN** 缩略图完整显示画面内容，不出现左右被裁掉的构图

### Requirement: 内联样式收敛

客户端组件 MUST 通过 `.mc-*` 类表达静态样式；`style` 属性只允许承载运行时计算值（宽高、位移、进度、用户内容相关值、`colorScheme`）。背景、边框、颜色、字号、圆角、内边距、定位层级 MUST NOT 以静态内联字面量出现在组件中。

#### Scenario: 静态样式扫描为零

- **WHEN** 对客户端源码执行静态扫描，检索 `style={{` 后的 `background`、`border`、`color`、`fontSize`、`padding`、`margin`、`zIndex` 字面量
- **THEN** 命中数为零，白名单仅包含动态值与 `colorScheme`

#### Scenario: 主题切换不需要逐组件补丁

- **WHEN** 用户在浅色与深色之间切换外观
- **THEN** 所有容器与控件随 `--mc-*` 变量整体切换，无组件因内联色值停留在旧配色

### Requirement: 抽屉与灯箱的关闭与焦点

协作抽屉与作品灯箱 MUST 可通过 `Escape` 关闭，抽屉 MUST 可通过点击主区关闭，灯箱 MUST 可通过点击遮罩关闭；两者 MUST 声明 `role="dialog"` 与 `aria-modal="true"`，打开时把焦点移入、`Tab` 在内部循环、关闭后把焦点还给触发元素。

#### Scenario: Escape 关闭抽屉并回焦

- **WHEN** 用户打开协作抽屉后按下 `Escape`
- **THEN** 抽屉关闭且焦点回到顶栏「DeepSeek 协作」按钮

#### Scenario: 点击遮罩关闭灯箱

- **WHEN** 用户打开作品灯箱并点击媒体区域以外的遮罩
- **THEN** 灯箱关闭且列表滚动位置保持不变

### Requirement: 可见文案本地化

工作台所有可见文案（含抽屉、小说、游戏、灯箱、设置与工具卡片）MUST 通过 `ctx.locale` 词典取值，`zh` 与 `en` 两份词典 MUST 覆盖同一批键；组件 MUST NOT 直接写入面向用户的中文或英文字面量（专有名词与技术标识除外）。

#### Scenario: 英文环境下无中文残留

- **WHEN** 客户端语言为 `en` 并依次进入图片、视频、游戏、小说模式与协作抽屉
- **THEN** 界面文案为英文，不出现中文句子（专有名词如 MiniMax、DeepSeek、大纲/正文目录名除外）

#### Scenario: 缺失键不显示原始键名

- **WHEN** 某个词典键在中英文档中缺失
- **THEN** 界面显示可读兜底文案或开发期告警，不直接把键名渲染给用户
