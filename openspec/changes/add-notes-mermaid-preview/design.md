# Design

## Context

见 proposal.md。`libs/diagram` 不含渲染引擎，要求使用方注入 `render` 与 `sanitize`。

## Decisions

- 渲染器用官方 Mermaid 11.14.0（与文章插件实际使用的版本一致，`libs/diagram` 的配置面向它）。备选 pele、beautiful-mermaid 未在本仓库验证过。
- 笔记的清洗用 DOMPurify 的 SVG 配置，并禁止 `style`、`script`、`foreignObject`、`image`、`a`。
- 笔记主题：浅色用 `clean-light`，深色用 `dark`，背景与面板一致。
- 输入中的图表源码防抖 300 ms。
- 文章插件只在第一次清洗前调用 `inlineDiagramSvg`，保留现有 Mermaid 主题；同时设 `htmlLabels: false`，避免文字落在会被删除的 `foreignObject` 中。
- 插件目录、bundle、服务、工具面、配置项不变；渲染在浏览器内完成，切换笔记时丢弃过期结果。

## Risks / Trade-offs

- [客户端产物变大，启动时解析变慢] → 压缩笔记的客户端产物。
- [部分图类型的样式内联不完整] → 用真实渲染逐类检查。

## Migration Plan

重建两个插件，重启 DSH。回滚为还原提交。
