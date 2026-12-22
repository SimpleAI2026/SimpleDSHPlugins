# Star500Plugin — 精选插件

「精选插件」是一个 DeepSeek Harness（DSH）插件，提供一个精选插件市场：只收录 `docs/dsh-star-top500-2026-12-21.csv` 中 **GitHub Stars > 500** 的 DSH 插件（当前 204 个），支持按用途查找及卡片／列表视图。

- 包名：`dsh-star500-plugin`
- 界面名称：精选插件
- OpenSpec change：`openspec/changes/add-curated-plugin-market/`、`openspec/changes/improve-curated-plugin-market/`

## 展示内容

每张卡片展示：

| 展示项 | 来源 |
| --- | --- |
| star 排名 | CSV「Stars排名」 |
| 插件名称 | CSV「插件」 |
| GitHub Stars | CSV「GitHub Stars」（≥1000 显示为 `x.xk`，悬停显示精确值） |
| 分类 | CSV「市场分类」 |
| 用途 | 策划标签，例如「写作与知识整理」或「自动化与集成」；一个插件可有多个用途 |
| 描述 | CSV「简介」原文；卡片内完整换行，无需打开详情 |
| 安装按钮 | 位于卡片头部右侧，与插件名称同一行 |
| 底部 | 左侧显示 GitHub Stars，右侧显示 CSV「GitHub 仓库」跳转链接，在新窗口打开。不展示「市场页面」链接；卡片头部也不再显示 GitHub Stars |

默认卡片按内容高度排成瀑布流，窄面板自动使用单列。搜索框旁的网格／列表图标可切换视图；列表里的摘要可能缩略，打开详情可读全文。切换保留筛选条件和当前阅读条目。

面板还提供：

- 「用途｜市场分类」标签页：默认展示用途，选一个想完成的任务或选「全部用途」；市场分类页签中括号为各分类的榜单总数。切换标签页只改变可见选项，不改变筛选结果；可用左右方向键切换。
- 搜索：按插件名称或简介匹配，不区分大小写，可与用途和市场分类叠加；
- 匹配数旁可分别移除已选用途和分类；没有匹配时可清除搜索与筛选，不重置当前标签页或视图。
- 「返回对话」按钮；
- 副标题末尾的「更新时间：2026-12-21 17:03」。CSV 与内置数据都没有记录快照时间，这里取 `docs/dsh-star-top500-2026-12-21.csv` 的文件修改时间 2026-12-21 17:03:06（北京时间），精确到分钟，写入 `src/data/curated.json` 的 `updatedAt`。

按需求不做：插件图片/截图、评论、最近收录（也不显示收录日期）。

## 安装按钮

安装来源取自各插件「市场页面」（awesome-dsh-plugin.com）「安装」区块列出的命令，于 2026-12-14 抓取并存为 `src/data/install-commands.json`。2026-12-21 榜单新增的 63 个条目多数没有 awesome-dsh-plugin 市场页面：GitHub 源码命令按 CSV「GitHub 仓库」链接（含子目录）生成；插件目录 `package.json` 中的包名若已发布到 npm，且 npm 上该包的仓库指向同一 GitHub 仓库（含已改名并重定向的仓库），则优先用 npm 包。目前共 204 条，与精选数据一一对应。实际安装优先用 npm 预构建包（147 个），其次 Release 预构建包（6 个），否则用 GitHub 源码地址（51 个，含子目录 `#path:/…`）。CSV 本身没有 npm 包名或子目录路径，单靠仓库地址无法区分同一仓库里的多个插件。

点击卡片上的「安装」：

- 能取到 DSH Web Client 的 `remote.pluginManager`（DSH 插件管理的 Remote 服务，提供 `installBundle`）时：卡片内展开确认区，显示将要安装的 spec；点击「确认安装」后调用 `installBundle(spec, { enabled: true })`，安装到当前 profile。成功时显示「已安装 …」，需要重启时提示重启；失败时以错误样式显示原因和诊断信息（包括需要放行的构建脚本），并列出市场页面的安装命令供手动安装。
- 取不到该服务时：不执行任何安装，卡片内提示「当前环境没有可用的插件安装接口，未执行安装」，并列出市场页面的安装命令，可复制后手动执行。

只有 `installBundle` 返回成功结果时，按钮才会变成「已安装」。同一插件的安装尚未结束时，重复点击确认或切换、筛选视图不会再次安装。该 Remote 调用在桌面 App 中是否对第三方插件开放，尚未实测。

## 安装

在本目录先安装开发依赖并构建（`lib/` 已随目录提供时可跳过）：

```sh
cd /Volumes/my/github/SimpleDSHPlugins/Star500Plugin
npm install
npm run build
```

安装到自定义 profile（CLI 实验用）：

```sh
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" plugin --profile <profile> add /Volumes/my/github/SimpleDSHPlugins/Star500Plugin
"$DSH" --profile <profile> --dump-config   # 应出现 "# == dsh-star500-plugin" 配置层
```

桌面 App 的 `desktop` profile 由 Electron 管理；装进桌面 App 可在 设置 → 插件 页添加本地插件目录 `/Volumes/my/github/SimpleDSHPlugins/Star500Plugin`（与本仓库其他插件相同）。安装后需重启桌面 App 使 Client bundle 生效。

## 打开「精选插件」

安装并重启后，左侧边栏会出现「精选插件」入口（星形图标）。点击后主区域切换为精选插件面板；点击面板右上角「返回对话」回到对话。

## 数据更新

榜单在构建时从 CSV 生成，关联 `src/data/purposes.json` 中的人工策划标签，再内置到 Client bundle。更新榜单时需同步核对 `purposes` 词表和 `byPlugin` 条目映射：只为入选条目登记用途，每个 ID 至少一个已声明且不重复的标签。浏览、搜索、筛选及视图重绘不会取数、调用模型或查询安装状态。

```sh
npm run data         # 重新从 ../docs/dsh-star-top500-<最新日期>.csv 生成 src/data/curated.json
npm run data:check   # 校验内置数据与 CSV 一致
npm run build
```

## 开发与验证

```sh
npm run verify   # data:check + typecheck + check:build + check:bundle + test
```
