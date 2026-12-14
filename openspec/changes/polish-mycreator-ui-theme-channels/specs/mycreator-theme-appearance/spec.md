# Spec Delta

## Purpose

规定 MyCreator 工作台的主题取值链、即梦暗色与浅色双皮肤、`auto|light|dark` 三态外观偏好、DSH 主题令牌继承与卸载清理，使工作台在 DSH 深色与浅色外壳下都保持可读、可比对的一致外观。

## ADDED Requirements

### Requirement: 主题取值链与令牌优先级

工作台 MUST 按固定优先级取色：`1) --dsw-alias-*` 主题令牌 → `2) .mc-root` 下由 `body[data-ds-dark-theme]` / `body:not([data-ds-dark-theme])` 选择的双套品牌变量 → `3) 深色兜底字面量`。`--mc-*` 变量的定义 MUST 全部引用 `--dsw-alias-*`（可带兜底），且 `color`、`background`、`background-color`、`border-color`、`box-shadow`、`fill`、`stroke` 等主题相关属性 MUST NOT 直接使用硬编码浅色/深色字面量（媒体占位与渐变端点除外，见「媒体与浮层底色」要求）。

#### Scenario: 缺失令牌时仍可读

- **WHEN** 运行环境的 `body` 上没有定义某个 `--dsw-alias-*` 令牌，`var()` 引用静默失效
- **THEN** 工作台仍以兜底值渲染出可读的文本与容器，不出现透明字、无边框或空白卡片

#### Scenario: 暗色外壳下不被品牌变量覆盖错位

- **WHEN** DSH 外壳处于深色模式（`body[data-ds-dark-theme]` 存在）
- **THEN** `.mc-root` 命中深色品牌变量块，玻璃层、阴影与极光渐变取暗色端点

### Requirement: 即梦暗色视觉基准与等价浅色皮肤

工作台 MUST 保留即梦 AI 风格的暗色视觉基准（极光渐变背景、毛玻璃顶栏与输入卡、薄荷青 `#5ef2c0` 与天青 `#38bdf8` 品牌渐变、胶囊按钮与浮层卡片圆角体系），并提供等价浅色皮肤：浅色下 MUST 使用浅底（`#f6f7fb` 级）与同色相但更深的可读前景，MUST NOT 沿用暗色玻璃 alpha（`rgba(255,255,255,0.04~0.1)`）或暗色媒体底（`#080b12`、`#060910`）。

#### Scenario: 浅色皮肤下正文与控件对比度达标

- **WHEN** 工作台在浅色外壳或用户手动选择浅色时渲染
- **THEN** 正文与次要文本对底色的对比度不低于 4.5:1，用于辨识按钮、输入框和选择器的边框及键盘焦点轮廓对相邻配色不低于 3:1，且不出现浅灰底配浅灰字；不承担交互辨识的卡片边框和分隔线 MAY 保留较低对比度

#### Scenario: 暗色皮肤保持即梦观感

- **WHEN** 工作台在深色外壳或用户手动选择深色时渲染
- **THEN** 顶栏、输入卡、作品瀑布流与灯箱呈现毛玻璃与极光渐变观感，且所有文本仍满足对比度要求

### Requirement: 媒体与浮层底色随主题切换

媒体占位、视频舞台、编辑区、弹层遮罩、灯箱、标签徽标与槽位棋盘格等「看起来像固定底色」的区域 MUST 通过 `--mc-*` 变量随主题切换；品牌渐变端点与按钮前景色 MAY 在两色下保持一致。`.mc-hero h1` 的渐变标题 MUST 使用 `-webkit-text-fill-color: transparent`（或等价手段）保证渐变可见，MUST NOT 同时设置不透明 `color` 覆盖渐变。

#### Scenario: 灯箱与媒体占位在浅色下不发黑

- **WHEN** 用户在浅色主题下打开作品灯箱或视频工作台舞台
- **THEN** 媒体占位与遮罩呈浅色系，图片/视频边缘与容器边框可辨，不出现大块近黑背景

#### Scenario: 渐变标题正常显示

- **WHEN** 图片/视频模式渲染问候标题
- **THEN** 标题呈现「前景渐变到品牌薄荷青」的渐变文字，而非单一纯色

### Requirement: 三态外观偏好与持久化

控制台设置 MUST 提供「外观」选择器，取值为 `auto`（跟随系统/DSH 外壳，默认）、`light`、`dark`；选择结果 MUST 持久化到 `localStorage` 键 `mycreator.appearance.v1`，并在工作台挂载时恢复。手动选择时 `.mc-root` MUST 暴露 `data-mc-scheme="light"|"dark"`；`auto` MUST NOT 写该属性（交由外壳令牌与 `matchMedia` 决定）。

#### Scenario: 手动切换立即生效并跨会话保留

- **WHEN** 用户在设置里把外观从「跟随系统」改为「深色」后关闭弹窗并重新进入工作台
- **THEN** 当次即切换为深色，重新挂载后仍为深色，且设置选择器回显「深色」

#### Scenario: 跟随系统响应系统变化

- **WHEN** 外观为 `auto` 且操作系统在会话中从浅色切到深色
- **THEN** 工作台在无需刷新页面的情况下切换为深色皮肤

#### Scenario: 非法存储值不导致崩溃

- **WHEN** `mycreator.appearance.v1` 中存放了 `auto|light|dark` 之外的值或非字符串
- **THEN** 工作台回退为 `auto` 并正常渲染

### Requirement: DSH 主题订阅、回退与清理

工作台 MUST 在不新增强依赖的前提下感知 DSH 主题：`ctx.get('theme')` 可用时 MUST 订阅 `theme/change` 并读取当前配色方案；不可用时 MUST 回退到 `window.matchMedia('(prefers-color-scheme: dark)')` 与 `body[data-ds-dark-theme]` 观察。所有监听器、`MediaQueryList` 订阅与计时器 MUST 在组件卸载或插件 dispose 时释放，MUST NOT 遗留全局监听。

#### Scenario: 无 theme 服务时不报错

- **WHEN** 运行环境没有 `ctx.theme` 服务（重载或精简组合）
- **THEN** 工作台正常渲染并靠 `matchMedia` / 外壳属性决定配色，控制台无异常日志

#### Scenario: 卸载后不残留监听

- **WHEN** 工作台被卸载或插件被禁用
- **THEN** 主题与媒体查询监听被移除，后续主题变化不再触发已卸载组件的状态更新

### Requirement: 原生控件与 `color-scheme`

`.mc-root` MUST 声明 `color-scheme: light dark`（手动模式时与 `data-mc-scheme` 一致），使原生滚动条、`<input type="password">`、`<input type="search">`、焦点环与文本选择色跟随主题；弹窗、灯箱与弹层 MUST 继承同一 `color-scheme`，MUST NOT 出现深色遮罩下的浅色原生控件或反之。

#### Scenario: 密码框与搜索框跟随主题

- **WHEN** 用户在浅色主题打开渠道设置并聚焦 API Key 输入框或模型搜索框
- **THEN** 输入框背景、文本、placeholder 与光标呈浅色系，不出现深色填充或不可读文本
