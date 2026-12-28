## ADDED Requirements

### Requirement: 模型排行筛选下拉的统一定制外观与原生语义

「模型排行」筛选条中的所有单选 `<select>`（当前为「厂商」「展示数量」）SHALL 保留原生 `<select>` 元素及其键盘方向键、Home/End、首字母检索、原生弹出列表与屏幕阅读器语义，MUST NOT 替换为自制 `role="listbox"` 弹层。下拉触发器 SHALL 呈现统一美化外观：`appearance: none` 去除原生箭头、右侧绘制统一样式的向下 chevron（`aria-hidden="true"`、`pointer-events: none`）、1px `--s500-*` 令牌边框、统一圆角与背景色、清晰可读的文本颜色；文本绘制区域 MUST 与右侧 chevron 保持安全间距不重叠。两个下拉 MUST 继续位于原 `<label className="s500-ml-field">` 内并保留各自 `aria-label`（`按厂商筛选`、`主图展示数量`）及 `.s500-model-select` 类名，不得产生嵌套 `<label>`。

#### Scenario: 触发器定制外观与 chevron 安全间距

- **WHEN** 用户打开「模型排行」页签查看筛选条中的两个下拉框
- **THEN** 两个 `<select>` 的计算样式 `appearance` 为 `none`，各自外层为 `.s500-select-control` 且内部含 `svg.s500-select-chevron`（`pointer-events: none`），chevron 左边界位于 `<select>` 文本右内边距安全区之后、右边界与 `<select>` 右边界保留合理间距，chevron 垂直居中偏差不超过 1px，与文字不重叠

#### Scenario: 原生交互与筛选契约保持不变

- **WHEN** 用户通过鼠标点击、键盘方向键或自动化 `value`/`onChange` 切换「厂商」或「展示数量」下拉
- **THEN** 下拉仍按可访问名称 `按厂商筛选` 与 `主图展示数量` 定位，选项值与顺序不变，选择后仍触发原有筛选或 Top N 数量更新逻辑，且页面不存在 `role="listbox"` 自制弹层或嵌套 `<label>`

### Requirement: 下拉尺寸档位、状态反馈与深浅主题对比度

下拉触发器 SHALL 使用明确的固定高度档位（桌面 32–36px 区间内的单一档位，由 `height` 与 `min-height` 同时约束，MUST NOT 依赖文本行高与内边距叠加），粗指针触控环境下 SHALL 不小于 44px。下拉 SHALL 具备统一的 hover、focus-visible、disabled（若禁用，文字/边框/chevron 同步变淡并显示禁用光标）与 `:open` 渐进增强状态样式；键盘 `:focus-visible` 焦点环 MUST 清晰可见且不被包装容器 `overflow: hidden` 裁剪。触发器文字与背景对比度 MUST 不低于 4.5:1，chevron 与背景对比度 MUST 不低于 3:1，原生 `<option>` 前景与背景配色 MUST 跟随当前浅色/深色方案可读。

#### Scenario: 与筛选行相邻控件对齐且焦点环完整

- **WHEN** 在 1280px 或 1440px 宽度下查看筛选行，并用键盘 Tab 将焦点移入下拉框
- **THEN** 下拉高度由固定档位决定、垂直中心与同排分段按钮组和搜索框对齐（中心偏差不超过 2px），`<select>` 匹配 `:focus-visible` 且计算 `outline-width` 不小于 2px，`.s500-select-control` 无 `overflow: hidden`，焦点环完整可见

#### Scenario: 浅色、深色与窄屏触控环境可读且无横向溢出

- **WHEN** 分别在浅色主题、深色主题以及 375px 宽度（含 `pointer: coarse` 触控环境）下查看模型排行筛选条
- **THEN** 下拉文字对比度不低于 4.5:1、chevron 对比度不低于 3:1、`<option>` 文字对比度不低于 4.5:1；粗指针下下拉高度不小于 44px；375px 宽度下 `.s500-ml-toolbar` 不产生横向溢出（`scrollWidth <= clientWidth + 1`），样式表中不再保留 `.s500-model-select-wrap` 死规则
