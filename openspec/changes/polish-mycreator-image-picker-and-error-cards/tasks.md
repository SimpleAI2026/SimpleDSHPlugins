# Tasks

> 待用户明确批准本 change 后实施；实施前不得修改插件业务源码。

## 1. 图片候选与本地文件基础

- [x] 1.1 新增图片选择领域辅助模块（如 `src/client/domain/image-picker.ts`），实现从作品产物提取可选图片候选、过滤失败/进行中/纯视频作品、按创建时间倒序，以及本地图片类型与 2 MiB 校验、FileReader 读取和稳定候选 key；验证：领域函数不依赖 React/DOM，主候选每件作品只取第一张可用图片。
- [x] 1.2 新增 `test/image-picker.test.mjs` 覆盖候选过滤、排序、多产物取首图、非法类型、超限、读取失败与成功 data URL，并运行 `node --test test/image-picker.test.mjs` 通过。

## 2. 图片选择弹窗与槽位接入

- [x] 2.1 新增 `ImagePickerDialog` 组件：按参考图/首帧/尾帧角色显示标题与数量，渲染作品候选卡片（缩略图、提示词摘要、模型、已添加/已选/达上限状态）、空状态、选中结果与确认/取消操作；验证：组件不直接改草稿，只通过确认回调返回所选图片。
- [x] 2.2 在弹窗内接入「添加本地图片」：参考图支持多文件、首尾帧单文件，校验并读取后生成本地候选卡片，非法/超限/失败在弹窗内显示可读原因，不自动选中、不修改草稿，关闭即丢弃；验证：本地候选不会写入作品存储或重新打开后的列表。
- [x] 2.3 改造 `MediaStudio` 参考图/首帧/尾帧槽位：添加入口打开选择器，首帧/尾帧已填入缩略图可点击替换，参考图缩略图本体不打开选择器；移除 `.mc-ref-strip` 的直接文件输入，保留删除按钮只移除图片；确认时参考图按选择顺序追加、首尾帧只替换对应槽位，保留「设为参考」快捷操作与现有草稿校验；验证：新增槽位路径不触发系统文件选择器，直到用户在弹窗内点击本地添加。
- [x] 2.4 增加中英文对话框/选择器文案与 `.mc-image-picker*` 样式，使用现有 `useDialogFocus`、模态语义、`aria-pressed` 与窄布局滚动区域；验证：中英文键一一对应，焦点移入/循环/Escape/关闭回焦与按钮可访问名称在测试中可断言。
- [x] 2.5 更新 `test/client-contract.test.mjs`：调整依赖直接文件输入的旧断言，新增弹窗打开来源、作品过滤与空态、本地图片接受/拒绝、参考图多选上限、首尾帧单选替换、已添加禁用、确认/取消/遮罩事务、删除不弹窗、焦点与键盘关闭覆盖；验证：`npm run build && node --test test/client-contract.test.mjs` 通过，且媒体 AI 润色带图路径仍按原协议落盘。
- [x] 2.6 更新 `MyCreatorPlugin/README.md` 的图片输入说明，写明参考图/首尾帧弹窗、本地图片仅本次临时候选、确认后才写入草稿；验证：文档步骤与实际按钮/弹窗行为一致，无过时的直接上传描述。

## 3. 失败与占位作品卡文本排版

- [x] 3.1 修复作品卡样式：移除 `.mc-tile-media` 的容器级零行高，为 `.mc-tile-fallback` 与 `.mc-tile-loading` 显式设置正行高、任意断行与文本内边距，移除空的媒体占位对失败文本的固定 4:3 裁切并为状态徽标预留空间；验证：成功图片/视频仍由 `display: block` 的媒体铺满，无基线空白。
- [x] 3.2 更新/新增 CSS 与 DOM 契约断言：失败多行长文本行距非零、长路径可断行、空态不被固定比例裁切、文本避开徽标；覆盖加载态与成功卡片回归；验证：`npm run build && node --test test/client-contract.test.mjs` 通过，且样例失败卡同时包含长中文与长英文错误时无重叠/横向溢出。

## 4. 发布物与整体验收

- [x] 4.1 按 AGENTS 4.1 将 `MyCreatorPlugin/package.json` 从 `0.3.0` 提升到 `0.4.0`，同步 `MyCreatorPlugin/package-lock.json` 顶层与 `packages[""].version`，并检查更新 `docs/dsh-market-submission.md` 中该插件的版本引用；验证：仓库根版本扫描显示两个正式插件 package 与 lockfile 版本一致，Star500Plugin 未改动，发布说明版本与本包一致。
- [x] 4.2 重新生成发布物并运行完整门禁：在 `MyCreatorPlugin/` 执行 `npm run build`、`npm run verify`，在仓库根执行 `openspec validate polish-mycreator-image-picker-and-error-cards --strict` 与 `openspec validate --all --strict`；验证：TypeScript、构建一致性、bundle 与全部测试通过，构建产物与源码同步。
- [x] 4.3 在已加载本插件的 DSH 中人工验收图片模式与视频模式：检查参考图多选、首尾帧替换、本地图片临时选择、取消无变化、选择器键盘/Escape 与窄布局，以及失败作品卡长错误不重叠；验证：记录 DSH 版本、验证路径与结果，不以单元测试替代 UI 验收。

## Workflow follow-up

- 用户批准并完成实施后，按仓库流程归档本 change。
- 归档前确认两个能力的 spec 与 `openspec/specs/` 同步，且不遗留对直接文件输入或固定 4:3 空态的过时契约。
