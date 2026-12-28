# KnowledgeNotesPlugin (`dsh-knowledge-notes-plugin`)

DeepSeek Harness（DSH）本地 Markdown 知识库与笔记插件（初版）。

## 首期能力

- 本地 Markdown 知识库（Vault）管理：支持添加/切换/移除多个本地文件夹，兼容 Obsidian 常见语法（`[[双链]]`、`#标签`、YAML front matter、相对链接），无私有数据库权威格式。
- 笔记编辑与预览：目录树浏览、新建、重命名（含 wikilink 与相对 Markdown 链接联动更新计划）、删除至 `.foam/trash/<id>/`（带 `manifest.json` 可恢复）、800ms 自动保存、基于文件版本的并发冲突检测与三选一处理。
- 链接与检索：Host 侧复用 `foam-core@0.55.0`（链接图、标签、快速打开、纯重命名规划）与 `minisearch@7.3.0`（中英文全文检索）；显式处理同名 wikilink 歧义；知识库概览（笔记数、链接数、标签数、孤立笔记、失效链接）。
- 智能体工具面：只读工具 `kb_list` / `kb_search` / `kb_read` / `kb_backlinks`；写工具 `kb_create` / `kb_append` / `kb_update`（默认开启，每次经 DSH `tools/pre-execute` 触发 `ask` 逐次审批，带 `expectedVersion` 防覆盖）。

## 本地安装

```bash
dsh plugin --profile <your-profile> add ./KnowledgeNotesPlugin
```

或在 DeepSeek Harness 桌面 App 的「设置 → 插件」页面选择本地目录 `KnowledgeNotesPlugin` 安装。
