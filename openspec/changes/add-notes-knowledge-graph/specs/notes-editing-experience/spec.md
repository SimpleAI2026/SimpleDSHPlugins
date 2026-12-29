# Spec Delta

## Purpose

规定笔记的编辑、阅读、导航与同步体验。

## ADDED Requirements

### Requirement: 输入补全与快捷键
编辑器输入 `[[` 或 `#` 时 SHALL 给出可用键盘选择的笔记或标签候选；SHALL 支持加粗、斜体、链接快捷键；输入法组合期间 MUST NOT 误触发。

#### Scenario: 补全双链
- **WHEN** 用户输入 `[[` 加部分标题后按回车
- **THEN** 插入完整双链，光标位于 `]]` 之后

### Requirement: Markdown 阅读
预览 SHALL 渲染有序/嵌套列表、表格、任务列表、斜体、删除线、高亮、分隔线、标注块、front matter 属性、库内图片与 Mermaid；MUST NOT 执行原始 HTML，MUST NOT 加载库外资源。

#### Scenario: 勾选任务
- **WHEN** 用户在预览中点击任务框
- **THEN** 源文件对应行的 `[ ]` 与 `[x]` 切换并按版本校验保存

#### Scenario: 不安全内容
- **WHEN** 笔记含 `<script>`、`javascript:` 链接或指向库外的图片
- **THEN** 按文本或占位显示

### Requirement: 布局与导航
面板 SHALL 提供功能条、可拖动宽度的侧栏、可开关的右栏、状态栏、前进后退与命令面板；窄面板下 SHALL 仍能到达全部功能。

#### Scenario: 后退
- **WHEN** 用户经链接从 A 打开 B 后点后退
- **THEN** 回到 A

### Requirement: 外部修改同步
窗口重新获得焦点时面板 SHALL 对账磁盘变化；当前笔记无未保存修改时载入新内容，有修改时进入冲突处理。

#### Scenario: 外部编辑器新增笔记
- **WHEN** 用户在其他程序中新增笔记后回到面板
- **THEN** 目录、链接与图谱包含它

### Requirement: 保存后链接状态
保存后预览、出链和图谱 SHALL 反映新内容的链接解析结果。

#### Scenario: 新增指向缺失笔记的链接
- **WHEN** 用户写入 `[[不存在]]` 并完成保存
- **THEN** 该链接显示为未创建
