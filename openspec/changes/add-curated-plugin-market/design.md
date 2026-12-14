# Design

## Context

- 数据源：`docs/dsh-star-top500-2026-12-14.csv`（UTF-8 BOM、CRLF，500 行数据）。列为：`Stars排名,插件,条目ID,简介,市场分类,GitHub Stars,近30天npm下载,收录日期,市场页面,GitHub 仓库`。其中 `GitHub Stars` > 500 的有 141 条，排名 1–141 连续，最低 502 star；共 21 个「市场分类」。
- 目标插件目录：用户新建的空目录 `Star500Plugin/`。
- 本机桌面版 DSH 为 0.3.0-rc.1；插件形态依据 `docs/how-to-build-a-dsh-plugin.md` 第 8 节与 `docs/dsh-plugin-dev` 官方文档的 Bundle 约定（`dsh.bundle.patch` → `cordis.patch.yml`，`engines.dsh`）。
- 前端入口参考本仓库已有的 `MyCreatorPlugin` Client 写法：向 `main`（keyed，`root` 作用域）注册面板，向 `sidebar.panellist`（list）注册侧栏入口，`layout.selectPanel(panelId)` 切换主面板、`selectPanel(null)` 回到对话。官方 `docs/dsh-plugin-dev/official/reference/docs/subsystems/slots.zh.md` 记录了 `main[key=conversation]` 与 `sidebar.panellist`。
- 参考界面是用户截图中的「插件市场」（dshmarket）：顶部搜索框、分类按钮行、卡片网格（名称、作者、star、描述、分类标签）。用户明确不需要图片、评论、最近收录。

## Goals / Non-Goals

**Goals:**

- 以 Bundle 形式交付 `Star500Plugin/`，安装后侧栏出现「精选插件」入口，点击后在主区域展示精选插件卡片。
- 数据完全来自 CSV 的离线快照，可重复生成、可校验。
- 卡片展示 star 排名、名称、市场分类、描述（不带标签）；底部左侧显示 GitHub Stars，右侧显示 GitHub 仓库链接。不展示市场页面链接。
- 每张卡片头部右侧提供与名称并排的「安装」按钮。
- 副标题显示数据更新时间。
- 支持分类筛选与名称/描述搜索。

**Non-Goals:**

- 不实现更新、卸载插件；不接入官方插件索引（pluginMarket）的查询接口。安装只通过 DSH 插件管理已有的 `pluginManager.installBundle`，不自行运行 pnpm 或修改 profile 文件。
- 不做图片、评论、最近收录、收藏、AI 搜索、排序切换。
- 不注册 Host 工具，不提供配置项，不调用外部服务。

## Decisions

### D1. 插件目录与 Bundle 形态

```text
Star500Plugin/
├── package.json              # dsh.bundle.patch + dsh.client（platform: web）
├── cordis.patch.yml          # insert: id star500, name dsh-star500-plugin
├── scripts/
│   ├── generate-data.mjs     # CSV → src/data/curated.json（--check 只校验）
│   ├── build.mjs             # esbuild：Host ESM + Client __ModuleLoader__ 包装（--check 校验产物）
│   └── check-bundle.mjs      # manifest / patch / 产物 / 导出契约检查
├── src/
│   ├── host/index.ts         # Host 半：只导出 name 与空 apply
│   ├── data/curated.json     # 由 generate-data 生成，勿手改
│   └── client/
│       ├── index.tsx         # 注册 main 面板与 sidebar.panellist 入口
│       ├── CuratedMarket.tsx # 面板 UI
│       ├── filter.ts         # 分类统计、筛选、搜索纯函数
│       └── styles.ts         # 作用域样式（.s500-*）
├── test/
│   ├── data.test.mjs
│   ├── filter.test.mjs
│   └── bundle.test.mjs
├── lib/                      # 构建产物（index.js / client.js）
└── README.md
```

- 包名 `dsh-star500-plugin`，ESM，`main: ./lib/index.js`，`exports["./client"]: ./lib/client.js`。
- Host 半必须存在并导出 `apply`（Client 插件扫描依赖插件树中的行），这里为空实现，不注册工具、路由或服务。
- Client 构建沿用 `MyCreatorPlugin/scripts/build.mjs` 的方式：esbuild 输出 CJS，外置 `react`、`react/jsx-runtime`、`react-dom`，再用 `window.__ModuleLoader__.load({ id, factory })` 包装。
- `engines.dsh`：写 `">=0.2.0-0 <0.4.0-0"`。semver 规则下预发布版本只会被同一 `[major, minor, patch]` 上带预发布标记的比较符接纳，因此上下界都带 `-0`，使 0.3.0-rc.1 与 0.2.x 的 rc 都能通过；这一点以实际 `--dump-config` 结果为准。

### D2. 数据生成与描述字段

- `scripts/generate-data.mjs` 用自带的 RFC 4180 CSV 解析器读取 CSV（处理 BOM、CRLF、引号内逗号与换行），筛选 `Number(GitHub Stars) > 500`，按 `Stars排名` 升序输出。
- 每条记录字段：`rank`（Stars排名）、`name`（插件）、`id`（条目ID）、`description`（简介）、`feature`（简介）、`category`（市场分类）、`stars`（GitHub Stars）、`marketUrl`（市场页面）、`repoUrl`（GitHub 仓库）。
- **描述取值说明**：CSV 没有独立的「功能」字段，只有「简介」。数据中仍保留 `feature`（= 「简介」）以兼容已生成的数据，但卡片不再展示「功能」。卡片只展示 `description`（「简介」原文），不带「描述」标签，最多三行，悬停显示全文。
- **更新时间**：CSV 与 curated.json 原先都没有记录快照时间。`generate-data.mjs` 为 `docs/dsh-star-top500-2026-12-14.csv` 写入 `updatedAt: "2026-12-14 10:19"`，取该文件的修改时间 2026-12-14 10:19:07（Asia/Shanghai），精确到分钟；固定写在脚本中，避免复制文件后 mtime 变化。CSV 各行的「收录日期」是插件被市场收录的日期（最晚 2026-12-10），不是榜单快照时间，因此不采用。
- 不纳入 `近30天npm下载` 与 `收录日期`：前者不在需求展示项中，后者属于「最近收录」相关信息。
- 数据内置在 Client bundle 中，运行时不读文件、不联网。

### D3. 入口与面板

- Client `inject = ['slots']`。
- `slots.inject('main', () => slots.register({ name: 'main', key: 'star500-curated' }, Panel))`
- `slots.inject('sidebar.panellist', () => slots.register({ name: 'sidebar.panellist', id: 'star500-curated', order: 31, label: () => '精选插件' }, Icon))`
- 面板顶部有「返回对话」按钮，调用 `ctx.get('layout').selectPanel(null)`；若 `layout` 不可用则隐藏该按钮。
- 备选：注册到 `plugins.tab`，作为插件页的一个标签（dshmarket 的「插件市场」标签用的是它）。但它未出现在本仓库收录的文档中，且与 dshmarket 共用同一标签区，故不采用，改用仓库内已有先例的 `main` + `sidebar.panellist`。

### D4. 界面

- 标题「精选插件」，副标题说明「GitHub Stars > 500 的 DSH 插件，按 Star 排名」，并在数据来源后追加「，更新时间：2026-12-14 10:19」。
- 搜索框（按名称/描述搜索）→ 分类按钮行（「全部」+ 各分类及数量，按数量降序、同数量按名称）→ 结果计数 → 卡片网格（自适应列数）。
- 卡片：头部同一行依次为「#排名」徽标、名称、「安装」按钮（最右侧），头部不显示 GitHub Stars；其下为分类标签、描述（无标签）；底部左侧为 ★ GitHub Stars（≥1000 显示为 `x.xk`，`title` 显示精确值），右侧为「GitHub 仓库」链接。不展示「市场页面」链接；`marketUrl` 仍保留在数据中，仅作为安装命令快照的来源记录，不在界面展示。
- 不渲染 `<img>`，不渲染评论、最近收录。

### D7. 安装按钮

- 调查结果：本机 DSH 0.3.0-rc.1（`/Applications/DeepSeek Harness.app`）的 `dsh-plugin-manager` 把 `installBundle(spec, options)` 暴露为 Remote 方法；Web Client 的 `dsh-api-remotes` 挂载了 `pluginManager`，官方插件页通过 `ctx.remote.pluginManager.installBundle` 安装，Client 插件以 `remote.pluginManager` 作为服务注入。CLI 的 `dsh plugin --profile <name> add <spec>` 是命令行方式。没有发现第三方 Client 插件专用的其他安装接口。
- 安装来源：CSV 只有仓库地址，没有 npm 包名，55 条是仓库子目录插件，且名称中 `#` 后的部分不一定是目录路径（如 `mole#mole` 实际路径是 `plugins/mole`）。因此从各插件「市场页面」的「安装」区块抓取其列出的命令（2026-12-14），存为 `src/data/install-commands.json`，按条目 ID 对应。实际安装 spec 优先 npm 预构建包（108），其次 Release 预构建包（6），否则 GitHub 源码（27）。
- 调用方式：Client 不把 `remote.pluginManager` 写进 `inject`，而是在点击时用 `ctx.get('remote.pluginManager')`（或 `ctx.remote.pluginManager`）读取，缺失时面板仍能正常显示。
- 交互：点击「安装」在卡片内展开安装区。服务可用时先显示确认区（显示 spec 与第三方代码提示），「确认安装」后调用 `installBundle(spec, { enabled: true, requestId })`；`application` 为 `applied` / `restart-required` / `overridden` 视为成功，显示「已安装」；`failed` / `cancelled`、`ok: false` 或抛错都显示失败原因与诊断，并列出安装命令。服务不可用时不调用任何安装，提示未执行安装并列出安装命令，可复制。
- Host 半保持为空，不新增 Host 路由。
- 样式限定在 `.s500-root` 下，颜色优先使用 DSH 的 `--dsw-alias-*` 变量并给出浅色兜底，兼顾深浅色。

### D5. 外部/本地服务边界、工具面、长任务、配置

- 外部/本地服务：无。插件不访问网络或本地服务。
- 工具面：无 Host 工具。
- 长任务/取消：无异步任务。
- 配置项：无；`cordis.patch.yml` 只插入插件行。

### D6. 分阶段验收

1. `openspec validate add-curated-plugin-market --strict` 通过。
2. `npm run data:check`：内置数据与 CSV 筛选结果一致，141 条、排名 1–141、全部 > 500。
3. `npm run verify`：类型检查、构建产物一致、Bundle 契约检查、单元测试通过。
4. 在隔离的临时 `DSH_HOME` 中用 `dsh plugin --profile <tmp> add ./Star500Plugin` 安装并 `--dump-config`，确认出现本插件的配置层；不触碰用户已有 profile。
5. 桌面 App 中的人工 UI 验收（侧栏「精选插件」入口与面板展示）由用户完成。

## Risks / Trade-offs

- [桌面端是否声明 `main` / `sidebar.panellist` 未实测] → 使用 `slots.inject` 等待声明，未声明时不注册、不抛错；README 标注需人工验收。
- [`engines.dsh` 范围与 0.3.0-rc.1 不兼容导致安装被拒] → 上下界带 `-0`，并用隔离 profile 安装验证。
- [第三方 Client 插件能否取到 `remote.pluginManager` 未实测] → 取不到时退回显示安装命令，不假装安装成功；需在桌面 App 中人工确认。
- [市场页面的安装命令会随时间变化] → `install-commands.json` 是 2026-12-14 的快照，更新榜单时应一并重新抓取。
- [CSV 更新后内置数据过期] → 提供 `npm run data` 重新生成与 `npm run data:check` 校验。
- [CSV 中带引号/逗号的简介被错误切分] → 使用 RFC 4180 解析器，并用测试比对记录数与字段。

## Migration Plan

- 新增目录与 OpenSpec change，不迁移已有插件。回滚：从 profile 移除 `dsh-star500-plugin` 并删除 `Star500Plugin/` 即可。

## Open Questions

- 无。
