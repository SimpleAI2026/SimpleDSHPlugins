# Tasks

> 用户已于 2026-12-24 批准实施；按本清单执行，完成一项勾选一项。

## 1. Host：配置与保存状态（D1 / D3）

- [x] 1.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加配置契约用例：`autoSaveEnabled` 在全新与历史配置下默认为 `true`、随 `state` 下发、保存布尔值后回显、状态同时下发 `outputDirConfigured`、非绝对路径的 `outputDir` 被拒绝且原配置不变；运行该组用例确认当前实现失败
- [x] 1.2 在 `src/host/types.ts`、`src/host/config/schema.ts`、`src/host/config/store.ts`、`src/host/channels/registry.ts` 实现 `autoSaveEnabled`、`outputDirConfigured` 下发与 `outputDir` 绝对路径校验；运行 1.1 用例与既有配置用例通过
- [x] 1.3 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加保存状态用例：提交视图对控制台与对话来源提交都返回 `save`（未保存 / 正在保存 / 已保存含目录与文件 / 失败含原因），`submissions.save` 成功后对所有来源记账；运行该组用例确认当前实现失败
- [x] 1.4 在 `src/host/media/submissions.ts` 实现 `autoSave` 记账、统一 `save` 视图字段与进行中提交列表；运行 1.3 用例与既有提交用例通过

## 2. Host：后台等待与自动保存（D2）

- [x] 2.1 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加后台自动保存用例：受理后启动等待、任务成功且开关开启时保存到生效目录并标记已保存、控制台关闭（无后续请求）仍保存、任务失败或取消不保存、开关关闭不保存、同一提交只等待与保存一次、目录不可写记为失败且任务状态不变、部分产物失败保留已写入文件、连续查询失败达上限后停止；运行该组用例确认当前实现失败
- [x] 2.2 新增 `src/host/media/auto-save.ts` 并在 `src/host/routes/api.ts` 的 `generate` 与 `src/host/index.ts` 接线（`ctx.jobs` 优先、插件内降级、卸载中止）；运行 2.1 用例通过
- [x] 2.3 在 `MyCreatorPlugin/test/host-contract.test.mjs` 增加重启恢复用例：插件启动时为仍在进行中的控制台提交恢复等待并按当时的开关保存，对话来源提交不恢复；运行该组用例确认当前实现失败
- [x] 2.4 在 `src/host/media/auto-save.ts` 实现 `resumePending()` 并在插件 `apply` 时调用；运行 2.3 用例与既有 Host 用例通过

## 3. Client：设置「作品保存」区域（D5）

- [x] 3.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加设置区域用例：展示开关与生效目录（未配置时显示默认解析路径并标明默认）、选择目录与恢复默认、未改动时不提交 `autoSaveEnabled` / `outputDir`、Host 拒绝时区域内显示原因、区域沿用现有栅格与对齐；运行该组用例确认当前实现失败
- [x] 3.2 在 `src/client/features/channels/SettingsDialog.tsx`、`src/client/styles/style.css`、`src/client/i18n.ts` 实现「作品保存」区域（复用 `pick_output_directory` 与 `DirectoryPickerDialog`、`chosen` 模式提交）；运行 3.1 用例与既有设置用例通过

## 4. Client：作品按钮与保存状态（D4）

- [x] 4.1 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增加作品用例：已保存的作品（自动或手动）不显示「保存到本地」、未保存的作品仍显示、开关关闭时全部显示、正在保存时按钮禁用并显示保存中、已保存显示目录、失败显示原因且按钮可用、详情弹窗同样规则、`save.status === 'saving'` 的作品继续轮询；运行该组用例确认当前实现失败
- [x] 4.2 在 `src/client/features/media/MediaStudio.tsx`、`src/client/domain/works.ts`、`src/client/i18n.ts` 实现按钮规则、保存状态展示与轮询扩展；运行 4.1 用例与既有作品用例通过

## 5. 文档、构建、版本与验收

- [x] 5.1 更新 `MyCreatorPlugin/README.md`（设置、我的作品、运行时行为说明）与 `docs/dsh-market-submission.md` 的版本说明；对照 1.2 / 2.2 / 3.2 / 4.2 的实现核对文档描述
- [x] 5.2 运行 `npm --prefix MyCreatorPlugin run build` 与 `npm --prefix MyCreatorPlugin run verify`，确认类型检查、产物检查与全部契约测试通过，既有密钥沿用、探测、默认模型校验、互斥与回填用例没有被删除或弱化
- [x] 5.3 按 AGENTS 4.1 递增 `MyCreatorPlugin` 的 MINOR 版本，同步 `package.json`、`package-lock.json` 顶层与 `packages[""].version`；确认 `Star500Plugin` 无发布物变化且不 bump
- [ ] 5.4 在 DSH 实际界面完成人工验收并记录结果：真实生成一张图片与一段视频确认落盘、关闭控制台后完成的作品仍落盘、目录不可写时卡片显示原因且按钮可用、开关关闭时按钮全部显示、默认目录与自选目录的展示；发现问题回到对应任务修正后重新验收
- [x] 5.5 运行 `openspec validate add-mycreator-auto-download --strict` 与 `openspec validate --all --strict`，确认全部通过

## Workflow follow-up

- 用户明确批准本 change 后再开始实施；批准前不改 `MyCreatorPlugin/` 业务源码、不安装依赖、不提交。
- 实施期间不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`；不提交、不推送，由用户决定提交时机。
- 人工验收（5.4）未完成前不归档；归档前先归档 `mycreator-settings-panel` 的基线 change，或归档时补写 Purpose。
