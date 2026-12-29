# Proposal

## Why

`KnowledgeNotesPlugin` 与 `WechatArticlePlugin` 在桌面端当前完全不可用：启动时抛 `cannot get property "storageDomain" without inject`，HTTP 路由未注册，面板操作全部返回 `Host returned HTTP 404`。修好启动后仍有后续故障（存储接口用错），两个面板的命名、视觉与交互也需要重做。

同时，仓库内 5 个插件各自实现弹窗焦点、分段控件、下拉、空状态和样式注入，同一处行为要改多遍。

### 已证实（本仓库复现与临时目录实测，DSH 0.4.0-rc.1）

- 两个插件只声明 `inject: ['tools']`，却在 `apply` 中直接读取 `ctx.storageDomain`（笔记插件还读取 `ctx.fs`、`ctx.directoryPicker`）；用插件自带 Cordis 加载即复现上述报错。404 是其直接后果。
- 宿主 `storageDomain.open()` 接收 `defineDomain` 声明的 spec，读写走 `global`/`table`；插件调用的是 `open(name, {version})` 与 `get(key)`/`set(key)`，数据无法持久化。
- 领域名必须匹配 `^[a-z][a-z0-9_]*$`；现用的 `dsh-knowledge-notes-plugin`、`dsh-wechat-article-plugin` 不合法。
- 宿主目录选择服务提供 `capability()`，没有插件调用的 `pickDirectory()`。
- 插件目录外的源码可被 esbuild 打进插件产物；`tsc` 需额外配置 `paths` 才能解析 React 类型。
- 用 pnpm 12.16.1 从 `git+file://…#path:/子目录` 安装时，`prepare` 能读到子目录外的文件。

### 推断（待实施时实测）

- Electron 不支持 `window.prompt`，面板中新建/重命名笔记、打开/另存/导出文章在桌面端预计无响应。
- README 使用的 `github:…#path:` 安装方式与 `git+file` 行为一致（需推送后才能验证）。

## What Changes

- 修复两个插件的 Host 启动：正确声明服务依赖，按宿主真实接口读写持久化数据与选择目录。
- 显示名称：「知识库笔记」→「笔记」，「公众号排版」→「文章排版」（侧栏、面板标题、locale、工具卡片文案、README）。
- 两个面板按 Apple 风格重做视觉与交互，强调色沿用 DSH 品牌色；用应用内对话框替换浏览器原生弹窗。
- 新增根目录 `libs/` 存放公共界面源码，5 个插件直接引入，构建时打进各自产物。
- MyCreator、Multica、Star500 改用 `libs/` 中的公共行为与组件结构，**外观和功能保持不变**。
- 版本：笔记与文章插件 0.1.0 → 0.2.0；MyCreator、Multica、Star500 各升一个 PATCH。

## 不做

- 不改包名、插件 id、面板 key、HTTP 路径、工具名。
- 面板内「知识库」（vault）概念与「复制到公众号」按钮文案保留。
- 不改文章 HTML 的主题与排版输出；不新增编辑功能。
- 不给 MyCreator、Multica、Star500 做 Apple 风格改版。
- 不抽公共 Host 代码与构建脚本；不引入第三方 UI 组件库；`libs/` 不发布为 npm 包。

## Capabilities

### New Capabilities

- `notes-article-host-availability`: 笔记与文章排版插件能启动、接口可达、数据跨重启保留、目录选择可用。
- `notes-article-panel-naming`: 两个面板对用户展示的名称。
- `notes-article-workbench-experience`: 两个面板的 Apple 风格视觉、一致的交互反馈与应用内对话框。
- `shared-plugin-ui`: 各插件复用公共界面代码时对用户保证的行为：独立安装、对话框行为一致、样式互不影响、既有体验不变。

### Modified Capabilities

无。`openspec/specs/` 中尚无相关基线。

## Impact

- 代码：新增 `libs/`；5 个插件的 `src/client/`、`lib/`、`package.json`、lockfile、类型与构建配置；笔记与文章插件另含 `src/host/`、`locale/`、README。
- 依赖：笔记与文章插件新增 `@deepseek-ai/dsh-storage-domain`（peer + dev）与 `zod`。
- 安装：各插件的构建开始依赖仓库根的 `libs/`，单独拷走某个插件目录后无法重新构建（已提交的 `lib/` 仍可运行）。
- 数据：笔记与文章插件旧实现从未成功写入宿主存储，无需迁移。
- 文档：`AGENTS.md` 目录表与发版规则登记 `libs/`；`docs/dsh-market-submission.md` 版本引用同步。
