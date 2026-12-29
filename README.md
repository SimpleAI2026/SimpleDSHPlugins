# SimpleDSHPlugins

DeepSeek Harness（DSH）插件集合。每个插件放在仓库根目录下的一个子目录里，子目录自己就是一个可安装的 DSH bundle。

仓库根目录没有 `package.json`，也没有 `dsh.bundle` 声明。直接安装仓库地址只会把根目录当成普通依赖，不会加载其中的插件。安装时需要指定插件所在的子目录。

## 插件

当前暂时收录以下四个插件：

| 目录 | 包名 | 说明 | `dsh.bundle` |
| --- | --- | --- | --- |
| [`MyCreatorPlugin/`](./MyCreatorPlugin/) | `dsh-mycreator-plugin` | 统一创作控制台：默认提供灵感（六库案例）、图片、视频模式，可在设置中开启小说与游戏模式；内置多服务商渠道预设与独立 `creator_api_sdk` | 已声明，指向 `cordis.patch.yml` |
| [`Star500Plugin/`](./Star500Plugin/) | `dsh-star500-plugin` | 「精选插件」列出 GitHub Stars > 500 的 DSH 插件；「Skill 市场」和「MCP 市场」提供 GitHub Stars > 1,000 的只读仓库榜单；「模型排行」离线展示多来源模型排行图表 | 已声明，指向 `cordis.patch.yml` |
| [`WechatArticlePlugin/`](./WechatArticlePlugin/) | `dsh-wechat-article-plugin` | 「文章排版」工作台：Markdown 转公众号富文本，支持主题、字号与主色调整、Mermaid 与数学公式渲染、多设备外观预览、多草稿管理与 Agent 排版工具 | 已声明，指向 `cordis.patch.yml` |
| [`KnowledgeNotesPlugin/`](./KnowledgeNotesPlugin/) | `dsh-knowledge-notes-plugin` | 「笔记」本地 Markdown 知识库：兼容 Obsidian 文件夹与双向链接、全库与局部知识图谱、目录/标签/反链/回收站管理与增量索引，并提供 Agent 知识库工具 | 已声明，指向 `cordis.patch.yml` |

仓库中的其他目录：

| 目录 | 说明 |
| --- | --- |
| [`docs/`](./docs/) | 插件开发文档、接口文档和调研材料；README 预览图位于 [`docs/assets/`](./docs/assets/) |
| [`openspec/`](./openspec/) | OpenSpec 变更与规格 |
| [`libs/`](./libs/) | 各插件构建时内联的公共界面源码 |
| [`thirdparty/`](./thirdparty/) | 第三方项目留档。默认不纳入 Git，只保留 [`thirdparty/README.md`](./thirdparty/README.md) |

## 界面预览

### MyCreatorPlugin

灵感模式（六个案例库标签、分类筛选、案例卡片与右侧 Prompt 详情）：

![MyCreatorPlugin 灵感模式：案例库标签、分类筛选、案例卡片网格与右侧 Prompt 详情](./docs/assets/mycreator-inspiration-mode.webp)

图片模式（提示词输入卡、快捷创作入口与作品列表）：

![MyCreatorPlugin 图片模式：创作提示词输入、模型与数量选择、快捷创作卡片与作品列表](./docs/assets/mycreator-image-mode.webp)

### Star500Plugin

「精选插件」面板（用途与市场分类筛选、提示词复制与安装）：

![精选插件界面：按用途或市场分类筛选的插件卡片网格，包含使用提示词与安装按钮](./docs/assets/star500-plugin-preview.webp)

「Skill 市场」（主题标签筛选与 Skill 仓库卡片）：

![Skill 市场界面：主题标签筛选与按 GitHub Stars 排序的 Skill 仓库卡片](./docs/assets/star500-skill-market.webp)

### WechatArticlePlugin

分栏编辑与多设备预览（iPhone 16 外观、暖橙之心主题与 Mermaid 图渲染）：

![WechatArticlePlugin 分栏预览：草稿列表、Markdown 编辑区与 iPhone 16 外壳内的暖橙主题富文本预览](./docs/assets/wechat-article-preview.webp)

样式弹窗（三套内置主题、正文字号、主色与外链脚注）：

![WechatArticlePlugin 排版样式弹窗：主题卡片、字号选择、主色与外链脚注开关](./docs/assets/wechat-article-themes.webp)

### KnowledgeNotesPlugin

分栏编辑与阅读（目录树、Markdown 源码与双链预览）：

![KnowledgeNotesPlugin 分栏视图：目录树、Markdown 源码编辑与右侧渲染预览](./docs/assets/knowledge-notes-split.webp)

全库知识图谱（按顶层文件夹着色、有向链接与过滤控制）：

![KnowledgeNotesPlugin 全库知识图谱：按目录着色的节点、链接箭头与过滤布局面板](./docs/assets/knowledge-notes-graph.webp)

## 从 GitHub 安装

不要使用 SSH 简写 `git@github.com:SimpleAI2026/SimpleDSHPlugins.git`。pnpm 会把它识别成不支持的协议 `github.com:`。

使用 `github:` 简写，并在后面加上子目录：

```sh
dsh plugin --profile <profile> add github:SimpleAI2026/SimpleDSHPlugins#path:/MyCreatorPlugin
dsh plugin --profile <profile> add github:SimpleAI2026/SimpleDSHPlugins#path:/Star500Plugin
dsh plugin --profile <profile> add github:SimpleAI2026/SimpleDSHPlugins#path:/WechatArticlePlugin
dsh plugin --profile <profile> add github:SimpleAI2026/SimpleDSHPlugins#path:/KnowledgeNotesPlugin
```

SSH 地址需要写成 `git+ssh://` 形式，并同样指定子目录：

```sh
dsh plugin --profile <profile> add git+ssh://git@github.com/SimpleAI2026/SimpleDSHPlugins.git#path:/MyCreatorPlugin
dsh plugin --profile <profile> add git+ssh://git@github.com/SimpleAI2026/SimpleDSHPlugins.git#path:/Star500Plugin
dsh plugin --profile <profile> add git+ssh://git@github.com/SimpleAI2026/SimpleDSHPlugins.git#path:/WechatArticlePlugin
dsh plugin --profile <profile> add git+ssh://git@github.com/SimpleAI2026/SimpleDSHPlugins.git#path:/KnowledgeNotesPlugin
```

四个插件的 `lib/` 都已随仓库提供，其中 `Star500Plugin` 没有 `prepare` 脚本，按上面的命令即可安装。

`MyCreatorPlugin`、`WechatArticlePlugin` 和 `KnowledgeNotesPlugin` 有 `prepare` 构建脚本。pnpm 默认不允许 Git 依赖运行构建脚本，第一次安装会失败。把失败信息里给出的包键加入该 profile 的 `pnpm-workspace.yaml`：

```yaml
allowBuilds:
  dsh-mycreator-plugin: true
  dsh-wechat-article-plugin: true
  dsh-knowledge-notes-plugin: true
```

如果 pnpm 打印的是带提交和路径的完整键，就使用它打印的那一项。然后重新执行安装命令。这项授权会在安装时于本机运行该包的构建脚本，只应对可信来源开放。

安装后可以用下面的命令确认插件进入了配置层：

```sh
dsh --profile <profile> --dump-config
```

配置树中应分别出现 `dsh-mycreator-plugin`、`dsh-star500-plugin`、`dsh-wechat-article-plugin`、`dsh-knowledge-notes-plugin`。

## 从本地目录安装

先克隆仓库，再在仓库根目录使用相对目录安装：

```sh
git clone https://github.com/SimpleAI2026/SimpleDSHPlugins.git
cd SimpleDSHPlugins

dsh plugin --profile <profile> add ./MyCreatorPlugin
dsh plugin --profile <profile> add ./Star500Plugin
dsh plugin --profile <profile> add ./WechatArticlePlugin
dsh plugin --profile <profile> add ./KnowledgeNotesPlugin
```

桌面 App 的插件由设置中的插件页管理。各插件自己的说明见对应目录下的 README。
