# Tasks

> 用户已明确要求「基于如上需求写 openspec 和代码」，本 change 在 `openspec validate --strict` 通过后直接实施。不执行 `git commit` / `git push`，不归档。

## 1. 数据

- [x] 1.1 编写 `Star500Plugin/scripts/generate-data.mjs`：解析 `docs/dsh-star-top500-2026-12-14.csv`，筛选 `GitHub Stars` > 500，按 `Stars排名` 输出 `src/data/curated.json`；`--check` 只比对不写入
- [x] 1.2 生成 `src/data/curated.json` 并确认 141 条、排名 1–141、最低 502 star、21 个分类

## 2. Bundle 骨架

- [x] 2.1 编写 `package.json`（`dsh.bundle.patch`、`dsh.client.platform: web`、`engines.dsh`）、`cordis.patch.yml`、`tsconfig.json`、`.gitignore`
- [x] 2.2 编写 Host 半 `src/host/index.ts`（导出 `name` 与空 `apply`）
- [x] 2.3 编写 `scripts/build.mjs`（Host ESM + Client `__ModuleLoader__` 包装，支持 `--check`）与 `scripts/check-bundle.mjs`

## 3. Client 界面「精选插件」

- [x] 3.1 `src/client/filter.ts`：分类统计、分类筛选、名称/描述搜索纯函数
- [x] 3.2 `src/client/CuratedMarket.tsx`：标题、搜索框、分类按钮、卡片网格；卡片展示 star 排名、名称、GitHub Stars、市场分类、描述、市场页面与 GitHub 仓库链接；空状态
- [x] 3.3 `src/client/styles.ts`：`.s500-root` 作用域样式，兼容深浅色
- [x] 3.4 `src/client/index.tsx`：注册 `main` 面板与 `sidebar.panellist` 入口（标签「精选插件」），返回对话
- [x] 3.5 确认界面不含图片、评论、最近收录、收录日期

## 4. 测试与验证

- [x] 4.1 数据测试：筛选规则、排名、字段映射（描述 = 简介）、与 CSV 一致
- [x] 4.2 筛选/搜索纯函数测试
- [x] 4.3 Bundle 契约与 Client 注册测试（jsdom 渲染面板，检查展示字段与排除项）
- [x] 4.4 运行 `npm run verify`
- [x] 4.5 在隔离的临时 `DSH_HOME` 中安装到临时 profile 并 `--dump-config`，不改动用户已有 profile
- [x] 4.6 编写 `Star500Plugin/README.md`（安装方式、如何打开「精选插件」、数据来源与「功能」取值说明）

## 6. 2026-12-14 追加调整

- [x] 6.1 卡片去掉「功能」区块，描述去掉「描述」标签，直接显示简介原文
- [x] 6.2 卡片头部右侧增加与名称并排的「安装」按钮；调查 DSH 安装接口，接入 `remote.pluginManager.installBundle`，不可用或失败时显示安装命令与原因
- [x] 6.3 从各插件市场页面「安装」区块记录安装命令，保存为 `src/data/install-commands.json`
- [x] 6.4 副标题增加「更新时间：2026-12-14 10:19」（CSV 文件修改时间）
- [x] 6.5 更新测试（去掉功能标签要求、安装按钮与安装结果），`npm run verify` 通过
- [x] 6.6 更新 proposal、design、spec 与 README；`openspec validate add-curated-plugin-market --strict` 通过；不归档

## 7. 2026-12-14 卡片底部调整

- [x] 7.1 去掉卡片上的「市场页面」链接；卡片底部左侧显示 GitHub Stars，右侧显示「GitHub 仓库」跳转
- [x] 7.2 去掉卡片头部右上角的 GitHub Stars，保留左侧「#排名」和右侧「安装」按钮
- [x] 7.3 更新测试、README 与 OpenSpec；`npm run verify` 与 `openspec validate add-curated-plugin-market --strict` 通过；不归档

## 5. 收尾

- [x] 5.1 `openspec validate add-curated-plugin-market --strict` 通过；不归档
- [x] 5.2 确认未修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有内容、`MyCreatorPlugin/`，未新建 `plan/`
