# Spec Delta

## Purpose

让公众号文章支持 Mermaid 图表，以及数学公式、代码高亮等扩展内容，并明确哪些能力由可复用的开源内核提供。

## ADDED Requirements

### Requirement: Mermaid 图表

文章面板 SHALL 识别 Markdown 中语言标记为 `mermaid` 的代码块，并使用 Wenyan Core 的浏览器 Mermaid 渲染器按块显示为图表；输出中的图表 SHALL 进入资产与诊断管线。渲染失败时 SHALL 在预览中标出出错的代码块和原因，并在输出中保留安全降级的原始代码，MUST NOT 让整篇文章转换失败。逐块隔离 MUST 通过独立的浏览器渲染适配器实现，不能假定上游的整篇 `renderHtml` 会捕获单个代码块的异常。

#### Scenario: 渲染 Mermaid 流程图

- **WHEN** 文章包含一个语法正确的 mermaid 流程图代码块
- **THEN** 预览和导出 HTML 中该位置显示渲染后的图表

#### Scenario: Mermaid 语法错误

- **WHEN** 文章包含一个语法错误的 mermaid 代码块
- **THEN** 预览标出该代码块及错误原因，导出中保留原始代码，文章其余内容和无错图表正常转换

#### Scenario: 多张图表

- **WHEN** 文章包含多个 mermaid 代码块
- **THEN** 浏览器渲染适配器逐块调用上游渲染器，顺序与原文一致；其中一张失败只降级该块，不覆盖或阻塞其他图表

### Requirement: Host 侧的图表可用性

Host 转换 SHALL 使用 Wenyan Core 主入口和 JSDOM 完成 Markdown、主题、代码高亮与公式处理，MUST NOT 在 Host 启用 Mermaid 渲染，也 MUST NOT 在转换时创建或修改用户主目录下的 Wenyan 外部配置、发布模块或凭据状态。Host 输出中的 Mermaid 代码块 SHALL 保留为安全源码并返回明确的“待文章面板渲染”状态；Host MUST NOT 伪造图表或把未渲染结果称为完整成功。

#### Scenario: Host 渲染含 Mermaid 的文章

- **WHEN** 用户在会话工具中转换含 Mermaid 的文章
- **THEN** 工具返回图表未在 Host 渲染及可在文章面板渲染的提示，输出保留源码，其他正文仍可读取

#### Scenario: Host 不假装图表已渲染

- **WHEN** Host 完成含多个 Mermaid 代码块的转换
- **THEN** 工具把这些图表统一标为待客户端渲染，不引用不存在的图像资产，输出保留源码围栏；用户把同一 Markdown 在文章面板打开后可以重新渲染

#### Scenario: Host 转换不产生外部配置副作用

- **WHEN** Host 在干净用户环境中执行一次转换
- **THEN** 插件没有创建或修改 Wenyan 的用户配置，也没有读取或暴露公众号凭据

### Requirement: 数学公式

插件 SHALL 支持 Wenyan Core 约定语法中的行内和块级公式，并 SHALL 将其渲染为经过安全验证的静态 SVG 或栅格化位图。是否可随正文粘贴到公众号 MUST 以真实兼容记录为准，不能由本地渲染成功推导。渲染失败时 SHALL 保留原始公式文本并提示；公式结果 MUST 和图表一样可以被复制或导出，不依赖脚本执行。

#### Scenario: 渲染公式

- **WHEN** 文章包含合法语法的行内和块级公式
- **THEN** 预览和输出中显示渲染后的公式，源文本可定位

#### Scenario: 公式语法错误

- **WHEN** 文章包含无法解析的公式
- **THEN** 输出保留原始公式文本，并提示该公式渲染失败，其他正文不受影响

### Requirement: 图表和公式的表示方式

图表与公式 SHALL 在预览和导出中使用不依赖脚本的静态表示（内联 SVG 或其栅格化位图）。这些表示是否适合直接粘贴到公众号 SHALL 由版本化的兼容记录决定；未验证某表示时，插件 MUST 保留逐张图片复制/手动上传的降级路径，不得承诺含图正文可一键完整粘贴。

#### Scenario: 图表位图被过滤

- **WHEN** 公众号编辑器未保留粘贴 HTML 中的图表表示
- **THEN** 用户仍能单独复制该图表位图或 PNG 手动上传，正文文字和样式保持可用

### Requirement: 代码高亮

插件 SHALL 对标注了语言的代码块进行语法高亮，高亮颜色 SHALL 以内联样式输出且 MUST NOT 依赖外部样式表。未标注语言或语言不支持时 SHALL 按普通代码块输出，代码的缩进、空白和换行必须保持不变。

#### Scenario: 高亮代码块

- **WHEN** 文章包含一个标注为 python 的代码块
- **THEN** 输出中的代码带有内联样式的语法高亮，缩进和换行保持不变

#### Scenario: 未知语言

- **WHEN** 代码块标注了不支持的语言
- **THEN** 代码块按普通代码样式输出，内容不变
