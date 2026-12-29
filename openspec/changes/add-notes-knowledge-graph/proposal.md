# Proposal

## Why

用户反馈：`KnowledgeNotesPlugin` 的目标是做成 Obsidian 式的知识库，但现在没有知识图谱，知识整理能力薄弱，界面与功能需要美化；可复用或可抽象的部分放到 `libs/`。

现状（读源码确认）：

- 没有任何图谱代码；`add-knowledge-base-notes-plugin` 把关系图谱列为后续阶段。
- 目录树不能折叠，不能在界面里建文件夹或移动笔记到某个文件夹；标签是平铺列表；没有大纲和出链。
- 预览不支持有序列表、表格、任务列表、斜体、图片、分隔线、标注块、front matter；编辑器没有 `[[` 补全。
- 缺陷：插件外修改的文件不手动刷新就看不到；保存后新增双链的状态不更新；`styles.css` 里 `var(#7c3aed)` 无效，歧义链接没有颜色。

## What Changes

- **知识图谱**：全库图谱与当前笔记的局部图谱；缩放、平移、拖动节点、悬停高亮邻居、点击打开；按标题过滤，可开关未创建笔记、标签、孤立笔记；节点大小随连接数，颜色随顶层文件夹。
- **知识整理**：可折叠目录树、新建文件夹、移动笔记；层级标签树；大纲、出链、反向链接；每日笔记；收藏。
- **编辑与阅读**：`[[` 与 `#` 补全、常用格式快捷键、前进/后退；预览补齐上述 Markdown 语法，任务框可点击勾选。
- **界面**：Obsidian 式布局（左侧功能条 + 侧栏 + 正文 + 可开关右栏），侧栏宽度可拖动，底部状态栏，命令面板。
- **缺陷修复**：上列三项。
- **libs**：新增图谱（力导布局 + 画布组件）、安全 Markdown 渲染、树组件、深浅主题判断；只新增文件，不改其他插件已使用的文件。
- 版本 0.2.0 → 0.3.0。

## 不做

- 不做 Canvas 白板、数据库视图、模板、多标签页/分屏多笔记、所见即所得编辑、Obsidian 插件兼容、同步、向量检索。
- 不迁移 MyCreator、Multica 现有的 Markdown 渲染器。
- 不引入图谱或编辑器类第三方依赖。

## Capabilities

### New Capabilities

- `notes-knowledge-graph`: 全库与局部知识图谱。
- `notes-organization`: 目录、标签、大纲、链接、每日笔记与收藏。
- `notes-editing-experience`: 补全、渲染、导航、布局与外部修改同步。

### Modified Capabilities

无。`openspec/specs/` 中尚无相关基线。

## Impact

- `KnowledgeNotesPlugin`：`src/`、`lib/`、测试、版本、lockfile、README、locale。
- 新增 `libs/graph/`、`libs/markdown/`、`libs/ui/` 新文件；`libs/README.md` 登记。其他插件产物不变。
- Host 路由新增 `graph.get`、`folder.create`；不改包名、面板 key、HTTP 路径、智能体工具名。
- 在当前工作区未提交的 0.2.0 改动之上继续。
