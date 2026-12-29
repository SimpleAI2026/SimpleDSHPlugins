# Tasks

> 全部任务待用户批准后实施。

## 1. Host 启动修复

- [x] 1.1 在笔记与文章插件中增加用真实 Cordis `Context` 加载构建产物的测试；验证：修复前以 `without inject` 失败
- [x] 1.2 按 design D1 声明 `inject`，可选服务改为 `ctx.get` 惰性获取；验证：1.1 通过，且缺少 `fs`/`directoryPicker` 时仍启动
- [x] 1.3 按 D2 改写两个存储层并更新依赖与 lockfile；验证：单测覆盖写入后重开仍在、打开前请求会等待、打开失败返回 `STORAGE_UNAVAILABLE`
- [x] 1.4 按 D3 改写笔记插件目录选择；验证：单测覆盖选定、取消、非 native 三种结果
- [ ] 1.5 重建并重启桌面 App；验证：启动日志无报错，两个面板加载无 404，添加知识库与保存草稿在重启后仍在
  - 未完成：仅在隔离 `DSH_HOME` 的 Web 宿主验证通过（启动无报错、接口 200、重启后数据仍在）；桌面 App 需用户重启后确认

## 2. 改名

- [x] 2.1 更新两个插件的侧栏标签、面板标题、locale（中英）、工具卡片文案和 README；验证：源码与 locale 搜索不到「知识库笔记」「公众号排版」，包名/key/路径/工具名无 diff

## 3. 建立 `libs/`

- [x] 3.1 建立 `libs/` 并接通笔记与文章插件的类型检查与构建；验证：一个示例组件被两个插件导入后 `typecheck`、`build`、`check:bundle` 通过
- [x] 3.2 按 D4、D5 实现弹窗焦点行为、控件（支持类名前缀）、图标、面板注册与 API 调用；验证：单测覆盖焦点循环与还原、层叠时只关最上层、输入法组合中 Escape、API 错误映射
- [x] 3.3 按 D6 实现公共样式与作用域限定，品牌色按 D7；验证：单测断言公共样式选择器均带插件作用域
- [x] 3.4 笔记与文章插件改用 `libs/` 的面板注册与 API 调用并删除重复实现；验证：两个插件 `npm run verify` 通过
- [x] 3.5 编写 `libs/README.md`，在 `AGENTS.md` 目录表与 4.1 发版规则登记 `libs/`；验证：两处均有条目且写明改后须重建与 bump

## 4. 笔记与文章面板重做

- [x] 4.1 按 D7 重做「笔记」面板，替换 emoji 与原生弹窗；验证：按 workbench-experience 场景人工过一遍新建、重命名、删除、冲突处理、快速打开
- [x] 4.2 按 D7 重做「文章排版」面板，替换原生弹窗；验证：打开、另存、导出、复制到公众号可用，导出 HTML 与改动前一致
- [x] 4.3 验收深浅主题、宽度小于 900px、键盘焦点、减少动态效果；验证：两个面板各留浅色与深色截图
- [x] 4.4 两个插件升至 0.2.0 并同步 lockfile；验证：版本三处一致，`npm run verify` 通过

## 5. 迁移 Star500

- [x] 5.1 核对 Star500 未完成 change 与工作区改动，截取迁移前界面基线；验证：记录重叠文件（或无重叠）与截图
  - 记录：迁移前工作区无 Star500 改动；`revise-star500-composite-model-leaderboard`、`add-star500-model-leaderboard-charts` 的后续任务会改 `ModelLeaderboards.tsx`；其余未完成项为界面验收。7 张基线与迁移后比对，6 张逐像素一致，1 张仅 ECharts 画布抗锯齿差异
- [x] 5.2 接入类型配置（不引入公共样式，无需 `.css` loader），按 D4 表替换弹窗焦点、分段控件、空状态与样式注入；验证：`npm run verify` 通过，界面与基线一致
- [x] 5.3 升 PATCH 版本并同步 lockfile 与 `docs/dsh-market-submission.md`；验证：版本引用一致

## 6. 迁移 MyCreator

- [x] 6.1 核对 MyCreator 未完成 change 与工作区改动，截取迁移前弹窗基线；验证：记录重叠文件与截图
  - 记录：迁移前工作区无 MyCreator 改动；未完成 change 剩余项为人工验收与媒体输入相关实现，与 `ui/useDialogFocus.ts` 无重叠。设置、灯箱的迁移前后截图逐像素一致
- [x] 6.2 `Modal` 与 `useDialogFocus` 改为 `libs/` 的薄适配层；验证：`npm run verify` 通过；设置、会话选择、图片选择、灯箱弹窗的焦点与 Escape 行为人工核对
- [x] 6.3 升 PATCH 版本并同步 lockfile 与 `docs/dsh-market-submission.md`；验证：版本引用一致

## 7. 迁移 Multica

- [x] 7.1 核对 Multica 未完成 change 与工作区改动，截取迁移前界面基线；验证：记录重叠文件与截图
  - 记录：迁移前工作区无 Multica 改动；`refine-multica-team-ui-and-kimi-verification` 改 `styles.css` 与团队视图，与本次文件无重叠。7 张界面截图迁移前后逐像素一致，3 个弹窗焦点轨迹一致
- [x] 7.2 按 D4 表将 `Modal`、`Button`、`Select`、`SegmentedControl`、`Notice`、`EmptyState` 与样式注入改为薄适配层；验证：现有测试不改断言通过，`npm run verify` 通过，界面与基线一致
  - 记录：374 项中 369 通过；5 项 Host 进程类用例在改动前即失败（沙箱拒绝 `ps`/子进程），失败集合未变
- [x] 7.3 升 PATCH 版本并同步 lockfile；验证：版本三处一致

## 8. 整体验证

- [x] 8.1 五个插件重建并校验；验证：各自 `npm run verify` 通过，AGENTS.md 4.1 扫描脚本版本一致，`openspec validate fix-and-polish-notes-article-plugins --strict` 通过
  - 记录：笔记 9/9、文章 15/15、MyCreator 534/534、Star500 139/139；Multica 沙箱内 369/374（沙箱拒绝子进程），沙箱外 374/374
- [ ] 8.2 桌面 App 同时启用五个插件人工走查；验证：面板与弹窗样式互不影响，启动日志无报错
  - 未完成：已在隔离 Web 宿主同时启用五个插件自动化走查通过；桌面 App 人工走查待用户

## Workflow follow-up

- 推送后按根 README 的 `github:…#path:` 命令在临时 profile 实测安装带 `prepare` 的插件；失败按 design D8 处理。
