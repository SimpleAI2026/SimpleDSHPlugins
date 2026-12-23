# SimpleDSHPlugins

DeepSeek Harness（DSH）插件集合。每个插件放在仓库根目录下的一个子目录里，子目录自己就是一个可安装的 DSH bundle。

仓库根目录没有 `package.json`，也没有 `dsh.bundle` 声明。直接安装仓库地址只会把根目录当成普通依赖，不会加载其中的插件。安装时需要指定插件所在的子目录。

## 插件

| 目录 | 包名 | 说明 | `dsh.bundle` |
| --- | --- | --- | --- |
| [`MyCreatorPlugin/`](./MyCreatorPlugin/) | `dsh-mycreator-plugin` | 创作工作台，覆盖图片、视频、灵感、游戏和小说 | 已声明，指向 `cordis.patch.yml` |
| [`Star500Plugin/`](./Star500Plugin/) | `dsh-star500-plugin` | 「精选插件」列出 GitHub Stars > 500 的 DSH 插件；「Skill 市场」和「MCP 市场」提供 GitHub Stars > 1,000 的只读仓库榜单 | 已声明，指向 `cordis.patch.yml` |

其他目录不是插件：

| 目录 | 说明 |
| --- | --- |
| [`docs/`](./docs/) | 插件开发文档、接口文档和调研材料 |
| [`openspec/`](./openspec/) | OpenSpec 变更与规格 |
| [`thirdparty/`](./thirdparty/) | 第三方项目留档。默认不纳入 Git，只保留 [`thirdparty/README.md`](./thirdparty/README.md) |

## 界面预览

### MyCreatorPlugin

图片模式（创作输入、模型与作品列表）：

![MyCreatorPlugin 图片模式：创作输入区、模型与参数选择、作品卡片列表](./docs/assets/mycreator-image-mode.webp)

灵感模式（案例库与 Prompt 详情）：

![MyCreatorPlugin 灵感模式：内置案例库、分类筛选与 Prompt 详情](./docs/assets/mycreator-inspiration-mode.webp)

渠道与控制台设置（服务商预设与 API Key）：

![MyCreatorPlugin 渠道与控制台设置：服务商预设列表与 API Key 配置](./docs/assets/mycreator-channel-settings.webp)

### Star500Plugin

「精选插件」面板：

![精选插件界面：按 GitHub Stars 排序的插件卡片网格，包含分类筛选、搜索与安装按钮](./docs/assets/star500-plugin-preview.webp)

## 从 GitHub 安装

不要使用 SSH 简写 `git@github.com:SimpleAI2026/SimpleDSHPlugins.git`。pnpm 会把它识别成不支持的协议 `github.com:`。

使用 `github:` 简写，并在后面加上子目录：

```sh
dsh plugin --profile <profile> add github:SimpleAI2026/SimpleDSHPlugins#path:/Star500Plugin
dsh plugin --profile <profile> add github:SimpleAI2026/SimpleDSHPlugins#path:/MyCreatorPlugin
```

SSH 地址需要写成 `git+ssh://` 形式，并同样指定子目录：

```sh
dsh plugin --profile <profile> add git+ssh://git@github.com/SimpleAI2026/SimpleDSHPlugins.git#path:/Star500Plugin
dsh plugin --profile <profile> add git+ssh://git@github.com/SimpleAI2026/SimpleDSHPlugins.git#path:/MyCreatorPlugin
```

`Star500Plugin` 的 `lib/` 已随仓库提供，且没有 `prepare` 脚本，按上面的命令即可安装。

`MyCreatorPlugin` 有 `prepare` 构建脚本。pnpm 默认不允许 Git 依赖运行构建脚本，第一次安装会失败。把失败信息里给出的包键加入该 profile 的 `pnpm-workspace.yaml`：

```yaml
allowBuilds:
  dsh-mycreator-plugin: true
```

如果 pnpm 打印的是带提交和路径的完整键，就使用它打印的那一项。然后重新执行安装命令。这项授权会在安装时于本机运行该包的构建脚本，只应对可信来源开放。

安装后可以用下面的命令确认插件进入了配置层：

```sh
dsh --profile <profile> --dump-config
```

`Star500Plugin` 应出现 `dsh-star500-plugin`，`MyCreatorPlugin` 应出现 `dsh-mycreator-plugin`。

## 从本地目录安装

先克隆仓库，再在仓库根目录使用相对目录安装：

```sh
git clone https://github.com/SimpleAI2026/SimpleDSHPlugins.git
cd SimpleDSHPlugins

dsh plugin --profile <profile> add ./Star500Plugin
dsh plugin --profile <profile> add ./MyCreatorPlugin
```

桌面 App 的插件由设置中的插件页管理。各插件自己的说明见对应目录下的 README。
