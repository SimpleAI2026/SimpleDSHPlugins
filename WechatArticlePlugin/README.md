# WechatArticlePlugin (`dsh-wechat-article-plugin`)

DeepSeek Harness（DSH）微信公众号 Markdown 排版与转换插件（初版）。

## 首期能力

- Markdown 转公众号兼容富文本 HTML：复用 `@wenyan-md/core@3.0.14` 主入口（不导入 `./wrapper` 或发布模块），内置三套经核验主题（`default`、`orangeheart`、`lapis`），使用 `css-tree` 静态展开 `:root` CSS 变量并应用主色/字号覆盖。
- 安全边界：双重 DOMPurify 白名单消毒 + 行内 CSS 属性白名单 + 导出文档严格 CSP；移除 `javascript:` / `file:` 等不安全协议，本地相对链接保留文本并移出脚注编号；Host 不抓取远程图片（零 SSRF）。
- 图表与公式：Web 面板端通过 `createBrowserMermaidRenderer` 逐块隔离渲染 Mermaid（单个图表语法错误不影响其余图表），并提供「复制 PNG」兜底；Host 批处理显式关闭 Mermaid 并返回 `diagramStatus: 'requires_client_render'`。数学公式与代码高亮由 `@wenyan-md/core` 统一内联。
- 智能体工具面：只读工具 `wechat_article_themes` / `wechat_article_check`；写入工具 `wechat_article_convert`（总是新建 HTML 文件、永不覆盖已有文件、每次经 DSH `tools/pre-execute` 触发 `ask` 逐次审批）。

## 本地安装

```bash
dsh plugin --profile <your-profile> add ./WechatArticlePlugin
```

或在 DeepSeek Harness 桌面 App 的「设置 → 插件」页面选择本地目录 `WechatArticlePlugin` 安装。
