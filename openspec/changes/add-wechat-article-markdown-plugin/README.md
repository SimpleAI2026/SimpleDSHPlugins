# add-wechat-article-markdown-plugin

Markdown 转微信公众号文章的 DSH 插件（调研与审批稿，尚未实施）。

当前方案：文章面板在浏览器内用 Wenyan Core 渲染主题、公式、高亮和逐块 Mermaid，并负责交互式复制/导出；Host 工具只生成不含 Mermaid 成图的 HTML 并保留源码，明确标记待面板渲染。公众号平台兼容性仍以真实编辑器验收为准。

- 完整设计与实现边界：[design.md](./design.md)（本轮校正见 D16）
- 行为契约：[specs/](./specs/)
- 实施步骤与审批点：[tasks.md](./tasks.md)
- 设计审查结论与剩余验证：[review.md](./review.md)
- 开源内核选型和发布包复核：[research.md 第 7 节](./research.md)
