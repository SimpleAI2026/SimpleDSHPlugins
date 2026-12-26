# Tasks

> 用户已于 2026-12-24 批准实施（含移除外观的浅色 / 深色控件与逻辑）；按本清单执行，完成一项勾选一项。

## 1. 移除外观的浅色 / 深色控件与逻辑（D2）

- [x] 1.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加移除契约用例：设置弹窗不含外观选择器、`.mc-root` 不输出 `data-mc-scheme`、注入的样式不含 `data-mc-scheme` 选择器、本地存储中的 `mycreator.appearance.v1` 不被读取、设置区域标题为「模式显示」；运行该组用例确认当前实现失败
- [x] 1.2 删除 `src/client/app/useConsoleTheme.ts` 及其在 `ConsoleShell.tsx` 的使用，删除 `works-storage.ts` 的外观读写、`SettingsDialog.tsx` 的外观选择器与属性、相关 i18n 键与 `style.css` 中的 `[data-mc-scheme]` 规则，把区域标题改为「模式显示」；运行 1.1 用例通过
- [x] 1.3 删除或改写 `test/client-contract.test.mjs` 中依赖外观三态的既有用例（手动外观持久化、自动外观跟随系统、原生控件配色等），保留与外壳主题相关的断言；运行全部 Client 用例通过
- [x] 1.4 修订进行中 change 的冲突条款：`polish-mycreator-ui-theme-channels`（三态外观 Requirement 改为跟随外壳、去掉手动选择场景并加注）、`polish-mycreator-brand-and-work-tags`、`polish-mycreator-workbench-runtime`、`harden-mycreator-frontend-ux`、`polish-mycreator-settings-model-picker` 与 `add-mycreator-ai-model-settings`（区域名与"外观切换"措辞）；逐个运行 `openspec validate <change-id> --strict` 通过

## 2. 主题令牌与状态可辨性（D1）

- [x] 2.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加令牌契约用例：`.mc-btn.active` 使用独立激活令牌并带非颜色线索、样式表中每个 `--dsw-alias-*` 引用都带 fallback、存在 `--mc-warning` / `--mc-success-text` / `--mc-cta-*` / `--mc-media-well` / `--mc-button-bg-active`；运行该组用例确认当前实现失败
- [x] 2.2 按 D1 在 `src/client/styles/style.css`（及 `novel-library.css`、`tool-views.css`）新增与拆分令牌、补齐全部别名 fallback、替换警告色引用；运行 2.1 用例与既有主题令牌用例通过（扩展"令牌引用别名"的断言，不放宽既有断言）
- [x] 2.3 用无头浏览器注入真实 DSH 主题测量主按钮与成功文字对比度、激活态与悬停的计算样式、表面层级与深色次要文字层级；不达标时调整令牌并重测，把数值写入 `verification-notes.md`
- [x] 2.4 媒体徽标改用遮罩底色，媒体井使用 `--mc-media-well`；在无头浏览器确认浅色外壳下白底封面与缩略图可区分

## 3. 共享控件尺寸与作品区（D3 / D4）

- [x] 3.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加布局契约用例：存在 `--mc-control-h` / `--mc-control-h-lg` 且按钮、选择器、输入、状态胶囊、发送按钮引用它们；瀑布流列宽使用 `minmax(0, 1fr)`；提示条内按钮 `white-space: nowrap`；AI 遮罩规则使用 `inset: 0`；卡片删除入口不在主操作行；失败、未知、已取消卡片有状态变体类；运行该组用例确认当前实现失败
- [x] 3.2 按 D3 / D4 在 `src/client/styles/style.css`、`src/client/features/media/MediaStudio.tsx`、`src/client/domain/works.ts` 实现控件高度令牌、瀑布流列宽、卡片操作与状态、提示条按钮与 AI 遮罩；运行 3.1 用例与既有作品用例通过
- [x] 3.3 用无头浏览器测量：同一工具条内控件高度差不超过 1px、瀑布流最后一列右边缘与画廊标题对齐（误差不超过 1px）、520px 单列填满行宽；把数值写入 `verification-notes.md`

## 4. 对话框契约（D5）

- [x] 4.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加对话框契约用例：目录选择器宽度变体声明在 `.mc-modal` 基础规则之后、存在不超过 480px 的 `.mc-confirm-modal`、目录选择器底栏是弹窗直接子元素、详情灯箱使用 `height: auto`；运行该组用例确认当前实现失败
- [x] 4.2 按 D5 在 `src/client/styles/style.css`、`src/client/features/media/DirectoryPickerDialog.tsx`、`src/client/features/media/MediaStudio.tsx` 及各对话框底栏实现宽度变体、确认对话框、底栏与灯箱规则；运行 4.1 用例与既有对话框用例通过
- [x] 4.3 用无头浏览器复核：目录选择器 680px、确认对话框窄宽度、底栏不随正文滚动、灯箱短内容不留白；把数值写入 `verification-notes.md`

## 5. 游戏、灵感、工具卡片与顶栏（D6）

- [x] 5.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加用例：游戏素材勾选框在缩略图之后或带 `z-index`、玩法需求输入框有边框规则、工作区栏有最大宽度与选择器宽度、工具条只有一个主按钮、灵感操作区无空单元格且检查器按钮使用共享按钮样式、工具卡片有错误样式变体、顶栏窄宽度两行规则；运行该组用例确认当前实现失败
- [x] 5.2 按 D6 在 `src/client/features/game/GameWorkbench.tsx`、`src/client/features/inspiration/InspirationView.tsx`、`src/client/features/chat/ToolViews.tsx`、`tool-views.css`、`src/client/styles/style.css` 实现；运行 5.1 用例与既有用例通过
- [x] 5.3 用无头浏览器确认素材勾选框位置命中勾选框而不是缩略图、520px 顶栏为两行；把结果写入 `verification-notes.md`

## 6. 小说工作台（D6）

- [x] 6.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加用例：正文首块为一级标题时阅读器不重复渲染页面标题、书名输入框铺满字段宽度、封面设置为两列布局并用按钮触发文件选择、详情标题有插件焦点环规则；运行该组用例确认当前实现失败
- [x] 6.2 按 D6 在 `src/client/features/narrative/NovelLibraryReader.tsx`、`NovelCreateForm.tsx`、`NovelCoverSettings.tsx`、`novel-library.css`、`src/client/styles/style.css` 实现；运行 6.1 用例与既有小说用例通过

## 7. 文案与状态顺手项（D7）

- [x] 7.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加用例：传输错误文案不含端点路径与动作名、目录读取失败显示空态、模型目录失败时选择器标签与提示一致、快捷生成空态不引用不存在的按钮名、缺失槽位不出现英文占位词；运行该组用例确认当前实现失败
- [x] 7.2 按 D7 在 `src/client/api/host-client.ts`、`DirectoryPickerDialog.tsx`、`MediaStudio.tsx`、`NovelRunPanel.tsx`、`GameWorkbench.tsx`、`src/client/i18n.ts` 实现；运行 7.1 用例与全部既有 Client 用例通过

## 8. 文档、构建、版本与验收

- [x] 8.1 更新 `MyCreatorPlugin/README.md` 的视觉体系与设置说明（令牌、控件高度、对话框契约、移除外观控件）与 `docs/dsh-market-submission.md` 的版本说明；对照各组实现核对文档描述
- [x] 8.2 运行 `npm --prefix MyCreatorPlugin run build` 与 `npm --prefix MyCreatorPlugin run verify`，确认类型检查、产物检查与全部契约测试通过，既有密钥沿用、探测、默认模型校验、互斥与回填用例没有被删除或弱化
- [x] 8.3 按 AGENTS 4.1 递增 `MyCreatorPlugin` 的 MINOR 版本，同步 `package.json`、`package-lock.json` 顶层与 `packages[""].version`；确认 `Star500Plugin` 无发布物变化且不 bump
- [ ] 8.4 在 DSH 实际界面完成人工验收并记录结果：深色与浅色外壳、520px 窄宽、设置中不再有外观控件、激活态与对比度、各对话框与工作台；发现问题回到对应任务修正后重新验收
- [x] 8.5 运行 `openspec validate polish-mycreator-ui-consistency --strict` 与 `openspec validate --all --strict`，确认全部通过

## 9. 灵感搜索外框与提示词换行收尾（用户 2026-12-25 反馈）

- [x] 9.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加契约断言：`.mc-insp-toolbar` 无外层 border / border-radius / background / padding；`.mc-ideas` 允许 `flex-wrap: wrap` 且无 `nowrap` 与 `overflow-x: auto|scroll`
- [x] 9.2 在 `src/client/styles/style.css` 去除 `.mc-insp-toolbar` 外层包裹框样式、将 `.mc-ideas` 改为换行展示；更新 `MyCreatorPlugin/README.md` 中「单行横向滚动」的描述
- [x] 9.3 重新构建 `lib/` 并运行 `npm --prefix MyCreatorPlugin run verify`；按 AGENTS 4.1 将 `MyCreatorPlugin` PATCH 版本升至 `0.15.2` 并同步 lockfile 与 `docs/dsh-market-submission.md`；运行 `openspec validate polish-mycreator-ui-consistency --strict` 通过

## Workflow follow-up

- 实施期间不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`；不提交、不推送，由用户决定提交时机。
- 人工验收（8.4）未完成前不归档；归档前先归档 `mycreator-theme-appearance` 与 `mycreator-workbench-display` 的基线 change，或归档时补写 Purpose。
