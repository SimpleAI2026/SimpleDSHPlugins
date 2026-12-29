# Proposal

## Why

用户反馈 Mermaid 图表显示异常，并要求「笔记」用 `libs/diagram` 显示图表。2026-12-28 在隔离宿主复现：「笔记」预览只显示 Mermaid 源码；「文章排版」预览中的节点是黑色方块。后者的原因是清洗步骤删除了 SVG 内的 `<style>`，白名单还缺少箭头与文字定位属性。

## What Changes

- 「笔记」预览把 ` ```mermaid ` 代码块渲染为图表，使用 `libs/diagram`，跟随 DSH 深浅主题。
- 「文章排版」修复黑色方块与变形箭头：清洗前用 `libs/diagram` 内联样式，白名单补齐几何属性。

## 不做

- 不加图表样式设置面板，不改文章图表的配色主题。
- 不在 Host 渲染 Mermaid，不使用 CDN。

## Capabilities

### New Capabilities

- `mermaid-diagram-display`: 笔记与文章排版面板中 Mermaid 图表的可读显示。

### Modified Capabilities

无。

## Impact

- `KnowledgeNotesPlugin` 新增构建期依赖 `mermaid`、`dompurify`（打进 `lib/client.js`，体积明显增大，客户端产物改为压缩）。
- `libs/diagram/MermaidDiagram.tsx` 重新渲染时保留上一张图。
- `WechatArticlePlugin` 的图表处理与清洗白名单。
- 两个插件尚未提交的 0.2.0 版本内完成，不另升版本号。
