# Tasks

> 已批准实施；6.2 需在真实 DSH 中人工验收。

## 1. 浮层能力

- [x] 1.1 扩展 `libs/ui/popover.tsx`（portal、固定定位与翻转、限高、外部点击与滚动关闭、方向键）。验证：`test/libs-ui.test.mjs` 覆盖位置纯函数的上下翻转与贴边、点击浮层内部不关闭、方向键与 Escape 归还焦点。

## 2. Host：源文件版本与最近样式

- [x] 2.1 在契约、`storage.ts`、`routes.ts` 增加 `sourceVersion` 与 `file.save` 的 `draftId`。验证：`test/boot.test.mjs` 覆盖打开后重启仍可写回、外部修改返回 `STALE_VERSION` 且磁盘不变、「继续编辑草稿」后仍能识别外部修改、无版本的旧草稿。
- [x] 2.2 增加 `lastStyle` 及 `createDraft` 取值顺序。验证：删空草稿库并重启后新建沿用最近样式；0.3.0 写出的 v2 文件与 v1 迁移用例仍通过。

## 3. 样式弹窗

- [x] 3.1 新建 `StyleDialog.tsx` 并移除内联样式横条。验证：`test/workbench-ui.test.mjs` 断言弹窗打开与关闭、焦点归还、改主题后弹窗不关且预览更新、保存失败时弹窗内可重试。

## 4. 草稿项菜单与移除文件下拉

- [x] 4.1 `DraftSession.resolveDraft` 与渲染队列；复制、另存、导出改为按草稿执行。验证：单测断言操作非当前草稿时不调用 `draft.setActive` 与 `draft.save`，当前草稿取未保存的内存内容。
- [x] 4.2 抽出 `DraftList.tsx`，加「⋯」菜单与「打开文件」，删除「文件」下拉和行内图标。验证：UI 测试覆盖八个菜单项、无本地文件时隐藏「保存到原文件」、导出非当前草稿的内容正确且编辑器不变、删除仍需确认、空状态含两个入口。

## 5. 设备预览与选择器

- [x] 5.1 更新 `devices.ts`、`PreviewStage.tsx` 与样式：安全区、各类外壳、深色下描边、缩放百分比。验证：`test/devices.test.mjs` 覆盖各类型外接尺寸与屏幕分段高度之和；UI 测试断言三类手机的开孔结构不同。
- [x] 5.2 新建 `DevicePicker.tsx`：图标、尺寸、勾选列、分组、键盘与当前项滚动可见。验证：UI 测试覆盖分组、勾选、键盘选择，且切换设备不触发 `draft.save`。

## 6. 发布与验收

- [x] 6.1 `WechatArticlePlugin` 升至 0.4.0（`package.json` 与 lockfile 两处），更新 README，重建 `lib/`。验证：`npm run verify` 通过；`KnowledgeNotesPlugin` 的 `npm run check:build` 结果与实施前一致。
- [ ] 6.2 在真实 DSH 中手工验收：样式弹窗居中且重开后样式保留；各草稿项菜单操作（含复制非当前草稿到公众号）；各类设备外观在浅色与深色下正常、正文不被遮挡。同时覆盖上一变更未完成的 7.3。验证：逐项记录观察结果。

## 7. 文件夹选择（验收反馈）

- [x] 7.1 Host 增加 `folder.pick/browse/files`。验证：`test/boot.test.mjs` 覆盖系统对话框与取消、应用内浏览、无选择器、只列一层 Markdown。
- [x] 7.2 「打开文件夹」列表弹窗，「另存为」「导出 HTML」改为选择文件夹加文件名。验证：`test/workbench-ui.test.mjs` 覆盖打开、空文件夹换目录、应用内浏览、取消与默认文件名。

## Workflow follow-up

- 先归档 `improve-wechat-article-preview-and-drafts`，再归档本变更。
