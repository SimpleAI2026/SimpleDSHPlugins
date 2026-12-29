# 后续阶段：接入 WechatArticlePlugin（不属于本期）

本期只新增 `libs/` 中的公共图表能力，不接入、不修改 WechatArticlePlugin 或其他插件。本文件保存初版提案中的文章插件接入设计，供后续参考。它不是本期的 delta spec，不参与本期验收。

开始任何插件接入前，用户需要另行决定接入哪个插件、使用什么渲染器，并另行编写或修订 OpenSpec。

## 接入 WechatArticlePlugin 时待用户决定

1. 文章面板默认使用美化主题还是原始样式。初版建议：默认简洁浅色，可切回原始样式。
2. 图表样式仅在当前面板会话内有效，还是随草稿保存。初版建议：仅当前会话有效，不改草稿存储。

以上两项用户均未决定。下文保留的初版内容按当时的建议描述，届时须按用户决定调整。

## 后续设计

### 文章插件的 SVG 消毒与导出

WechatArticlePlugin 的最终 `applyLinkAndStyleAllowlist` 只对美化图表 SVG 内的元素额外允许 design.md D5 列出的 SVG 视觉属性，正文字段的白名单不变。需要一种不会被用户伪造而扩大权限的识别方式：例如在消毒时仅依据元素是否位于 SVG 命名空间内，并限定 SVG 元素可接受的属性；不得因为文章正文中的某个 class 或属性就放宽普通 HTML 元素。

`diagramSvgs` 当前保存的是第一次消毒后的 SVG。美化模式下改为从最终消毒结果中提取对应 SVG，使 PNG、预览和导出一致。

### 文章插件接入与并发

- `renderArticleInClient` 的 options 增加可选 `diagramStyle`。未传入或为 `original` 时使用现有缓存渲染器和原流程。
- 美化模式按配置创建或复用 `createBrowserMermaidRenderer({ mermaidConfig })`，缓存只保留最近若干个配置。
- 所有客户端 Mermaid 渲染（包括原始样式）进入同一个串行队列。每次渲染前检查 AbortSignal；Mermaid 单次渲染无法强制中断，完成后丢弃已取消的结果。
- WechatWorkbench 保存当前会话的图表样式，加入现有约 200 ms 防抖和 generation 检查。现有复制、导出在 rendering 时禁用，继续沿用。
- 样式设置不写入草稿，界面显示「图表样式仅在当前面板内有效」。

### 版本

接入 WechatArticlePlugin 属于新增用户可见能力，届时按根 `AGENTS.md` 4.1 升 MINOR，并同步 lockfile 和版本文档。不升级 @wenyan-md/core 或 Mermaid。

## 后续任务（待用户另行决定后实施）

- 在 `WechatArticlePlugin/src/client/renderer-client.ts` 接入可选图表样式、串行队列和消毒前的 SVG 内联；测试美化输出、原始样式、未传参兼容、源码全局指令警告和单块失败降级。
- 调整 `WechatArticlePlugin/src/shared/sanitizer.ts`，仅为图表 SVG 保留必要的视觉属性，并使 `diagramSvgs` 使用最终消毒结果；测试正文普通元素不获得扩展属性、恶意 SVG 被清理、预览与导出一致。
- 在 `WechatArticlePlugin/src/client/WechatWorkbench.tsx` 添加「图表样式」设置和对应中英文 locale；测试修改设置会重新渲染、渲染期间不能复制或导出、Markdown 不变。
- 更新 WechatArticlePlugin README 的图表说明；确认 Host 仍不渲染 Mermaid。
- 将公共图表样式纳入插件内的持久测试，重建并验证插件，按规则升级版本。
- 在 DSH 桌面端验收多种图表、中文标签、预设、自定义参数、复制 PNG 和导出 HTML。

## 初版行为规格（原文保留）

以下是从 `specs/wechat-article-diagram-styling/spec.md` 移出的初版内容。其中默认主题和会话内保存均为初版建议。

### 初版 wechat-article-diagram-styling

## Purpose

让文章排版插件的用户能够调整文章内 Mermaid 图表的样式，并在预览、复制和导出中得到一致且安全的结果。

## ADDED Requirements

### Requirement: 文章面板图表样式设置

WechatArticlePlugin 面板 SHALL 提供「图表样式」设置，使用公共图表主题和调整面板。设置 SHALL 作用于当前文章中的全部 Mermaid 图表。面板默认 SHALL 使用简洁浅色预设，并提供「跟随文章主色」选项。

#### Scenario: 打开含图表的文章

- **WHEN** 用户首次打开文章面板并预览含 Mermaid 的文章
- **THEN** 图表以简洁浅色预设显示

#### Scenario: 修改图表样式

- **WHEN** 用户在「图表样式」中选择深色预设或修改自定义参数
- **THEN** 文章预览中的全部图表按新设置重新渲染，Markdown 源码不变

#### Scenario: 跟随文章主色

- **WHEN** 用户选择「跟随文章主色」，随后修改文章主题或文章主色
- **THEN** 图表按新的文章主色重新渲染

### Requirement: 原始样式与兼容调用

文章面板 SHALL 提供「原始样式」选项，用于恢复本变更之前的 Mermaid 渲染配置和输出流程。以代码调用文章渲染且未传入图表样式时，插件 SHALL 保持本变更之前的行为。

#### Scenario: 切回原始样式

- **WHEN** 用户选择「原始样式」
- **THEN** 图表按本变更之前的配置渲染，自定义样式控件不可用或隐藏

#### Scenario: 调用方未指定图表样式

- **WHEN** 现有调用方调用文章客户端渲染函数且未传入图表样式
- **THEN** 输出与本变更之前一致

### Requirement: 预览复制与导出一致

美化模式下，文章预览、复制富文本、导出 HTML 和复制 PNG SHALL 使用同一份经过最终消毒的图表 SVG。渲染尚未完成时，插件 MUST 禁止复制或导出过期结果。

#### Scenario: 修改样式后导出

- **WHEN** 用户修改图表样式，等待渲染完成后导出 HTML 或复制 PNG
- **THEN** 导出内容和 PNG 显示修改后的图表样式

#### Scenario: 渲染期间复制

- **WHEN** 图表样式刚被修改且文章仍在渲染
- **THEN** 复制和导出操作保持禁用，直到最新渲染完成

### Requirement: 保留现有渲染限制与安全边界

美化模式 SHALL 保留逐块隔离渲染，以及每篇文章最多 20 个图表、单个源码 64 KiB、单个 SVG 输出 2 MiB 的限制。最终输出 SHALL 继续经过双重消毒和行内样式白名单。为保留图表样式而扩展白名单时，扩展 MUST 只作用于美化后的图表 SVG 内部。

#### Scenario: 单个图表失败

- **WHEN** 美化模式下多个图表中有一个语法错误
- **THEN** 该图表降级为源码并产生诊断，其他图表正常显示

#### Scenario: 内联后超过大小限制

- **WHEN** 图表在样式内联后超过 2 MiB
- **THEN** 该图表按现有规则降级为源码并产生诊断

#### Scenario: 正文中的非图表样式

- **WHEN** 文章正文的普通元素含有只允许用于图表 SVG 的样式属性
- **THEN** 最终消毒移除普通元素上的这些属性

### Requirement: Host 与草稿兼容

WechatArticlePlugin 的 Host 转换 SHALL 继续关闭 Mermaid 并返回待客户端渲染状态。图表样式设置 SHALL 仅在当前面板会话内有效，不改变草稿存储格式；界面 SHALL 说明该设置不会随草稿保存。

#### Scenario: Host 转换含图表文章

- **WHEN** Host 转换包含 Mermaid 的文章
- **THEN** Host 保留图表源码并标记为待客户端渲染

#### Scenario: 重新打开面板

- **WHEN** 用户调整图表样式后关闭并重新打开面板
- **THEN** 已保存的草稿正常加载，图表样式恢复为默认值

