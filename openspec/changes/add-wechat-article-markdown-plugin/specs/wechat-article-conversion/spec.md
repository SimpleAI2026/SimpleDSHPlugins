# Spec Delta

## Purpose

把 Markdown 内容与可复用的开源排版内核转换为公众号富文本 HTML，保留文章结构和排版效果。

## ADDED Requirements

### Requirement: Markdown 基础语法转换

插件 SHALL 将 Markdown 转换为 HTML，至少支持标题、段落、粗体、斜体、删除线、有序列表、无序列表、任务列表、引用、行内代码、代码块、表格、图片、链接和分割线。输出 MUST 是结构完整的 HTML；若整体转换失败，SHALL 返回明确错误和对应的输入片段，MUST NOT 输出损坏结果而不提示。

#### Scenario: 转换常见语法

- **WHEN** 用户转换一篇包含标题、列表、引用、代码块和表格的 Markdown 文章
- **THEN** 输出的 HTML 中这些元素都按对应结构生成，文本内容与原文一致

#### Scenario: 空输入

- **WHEN** 输入的 Markdown 只有空白
- **THEN** 插件提示没有可转换的内容，不生成空文章文件

### Requirement: 富文本样式内联与公众号兼容

输出的 HTML SHALL 把主题排版样式写为内联 `style`，MUST NOT 依赖外部样式表、会丢失的 class 或 `<style>` 才能呈现主题效果。主题 SHALL 覆盖标题、段落、引用、列表、代码、表格、图片说明和链接；对超出宽度或未解析的元素 SHALL 给出诊断。

#### Scenario: 输出不依赖样式表

- **WHEN** 转换完成并查看正文 HTML
- **THEN** 各元素带有完成任务所需的内联样式，正文没有依赖外部 CSS 才能显示的排版

#### Scenario: 兼容性检查

- **WHEN** 输出中包含可能被公众号过滤的写法、过宽的表格或未解析资源
- **THEN** 兼容性检查列出对应内容及原因，不以“检查通过”代替真实公众号验收

### Requirement: 链接与脚注转换

插件 SHALL 支持将正文中的合格外部链接转换为文末参考信息，并 SHALL 允许用户关闭该转换。开启时每个外链出现 SHALL 获得按原文顺序排列的编号与对应地址；关闭时 SHALL 保留外链并提示外链在公众号中的可用性限制。相对链接与内部链接 MUST NOT 进入外链脚注编号，MUST NOT 被改写成伪造的公网地址或宿主绝对路径，SHALL 按内部链接诊断保留文字。

#### Scenario: 链接转为文末引用

- **WHEN** 文章包含外部链接且开启了链接转引用，同一地址出现两次
- **THEN** 两处链接各有一个按出现顺序的编号，文末按顺序列出对应地址，不声称已去重

#### Scenario: 保留原链接

- **WHEN** 用户关闭链接转引用
- **THEN** 输出保留原始链接写法，并对可能不可点击给出提示

#### Scenario: 内部相对链接

- **WHEN** 正文含指向另一篇本地 Markdown 的相对链接
- **THEN** 保留链接文字并显示内部链接诊断，不输出本机绝对路径或伪造的公网地址

### Requirement: Front matter 与标题

当 Markdown 以 YAML front matter 开头时，插件 SHALL 解析其中的 title、author、digest 等字段用于文章信息展示，MUST NOT 把 front matter 原文当作正文输出。标题和作者 SHALL 作为文章元信息使用；复制正文时 MUST NOT 擅自把元信息塞入公众号正文。

#### Scenario: 解析 front matter

- **WHEN** Markdown 开头包含 title 和 author 的 front matter
- **THEN** 预览的文章信息区显示对应标题和作者，正文中不出现 front matter 原文

#### Scenario: front matter 非法

- **WHEN** 开头的 YAML front matter 无法解析
- **THEN** 转换继续处理正文并给出可定位的诊断，不把不完整的 YAML 当作正文悄悄输出

### Requirement: 不可信 HTML 与 URL 的消毒

转换器 SHALL 将源 Markdown 中出现的 HTML 和最终输出按标签、属性、CSS 属性和 URL 协议 allowlist 消毒。`<script>`、事件属性、危险 URI、危险的样式定位或读取本地文件的标记 MUST NOT 进入可执行输出；未通过 allowlist 的结构 SHALL 被移除、限制或降级为文本。安全的语义标签可以保留，MUST NOT 被当作可信代码。

#### Scenario: 恶意 HTML 不进入输出

- **WHEN** 用户转换含 `<script>`、`<img onerror=...>` 或 `javascript:` 链接的 Markdown
- **THEN** 输出不含可执行脚本、事件属性或危险协议，诊断能指出被处理的内容

#### Scenario: 微信公众号不执行脚本

- **WHEN** 导出的 HTML 被浏览器离线打开
- **THEN** 文章中的脚本不运行，正文仍可阅读，所有文章排版样式都能离线呈现

### Requirement: 诊断可定位

当转换、消毒或兼容检查对某个内容失败或降级时，插件 SHALL 让诊断包含可辨认的源片段、围栏或等价定位，并在来源可用时附行号；SHALL 保留未被阻断的其他内容。工具和面板 SHALL 使用同一套诊断结果。

#### Scenario: 单个扩展块失败

- **WHEN** 文章中的一个 Mermaid 块渲染失败而其他 Markdown 合法
- **THEN** 其他内容成功转换，失败图表保留源码并给出可定位的诊断，不把未渲染的图表标为成功

### Requirement: 转换资源有界

转换 SHALL 受配置的源文档大小、输出大小、图表数量与单个图表大小上限约束。超过源文档或输出上限时 MUST 明确失败且不发布不完整文件；超过单个图表或图片上限时 SHALL 仅降级对应内容，其他正文仍可转换。插件 MUST NOT 通过截断 HTML 标签的方式伪装成功。

#### Scenario: 源文档超过上限

- **WHEN** 输入 Markdown 超过配置的源文档字节上限
- **THEN** 转换在渲染前或读取时以明确错误拒绝，不生成输出文件

#### Scenario: 单张图表过大

- **WHEN** 一篇文章中的一个 Mermaid 代码块超过单个图表上限而其他内容在预算内
- **THEN** 该图表保留安全源码并标为降级，其余正文正常转换
