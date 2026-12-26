# Tasks

> 待用户批准后实施。所有业务实现、测试调整、构建和版本更新均在本 change 获批后执行。

## 1. 共享控件、样式与 Shell

- [x] 1.1 向后兼容地扩展 `src/client/ui/Select.tsx` 与 `Modal.tsx` 的密度、footer、busy 关闭门禁和可访问状态，并在 `test/shared-ui.test.ts` 覆盖键盘、错误关联、忙碌防重复和焦点归还；运行该测试文件通过。
- [x] 1.2 整理 `src/client/styles.css` 为 tokens、共享控件、Shell、各工作区和响应式分区，保持单次注入与语义色令牌；运行 `test/visual-contract.test.ts` 并确认未新增页面私有 CSS 文件。
- [x] 1.3 在 `MulticaShell.tsx` 移除全局 footer，增加“关于 Multica”统一 Modal 并保留顶部品牌和原版权/归属文案；更新中英文 locale 与 `shell-navigation` 测试，验证三个工作区域均无 footer 且 about 可键盘打开/关闭。
- [x] 1.4 将收件箱及共用创建任务弹窗的底部操作迁移到统一 Modal footer，检查紧凑视口滚动和提交中关闭行为；以相关 UI 测试验证 375px 几何与无重复提交。

## 2. 收件箱布局、偏好与分页

- [x] 2.1 重构 `overlays/packages/views/inbox/components/inbox-page.tsx` 的工具栏、筛选和批量归档分区，统一 Select 密度和 triage 操作布局；扩展 `test/inbox-ui.test.ts` 验证宽屏单行、筛选值与批量动作不变。
- [x] 2.2 在收件箱 query 层引入 `useInfiniteQuery` 和 `nextCursor`，按 id 展平并去重，区分首页与后续页错误；增加 51+ 项、过滤重置、后续页失败重试及新事件刷新测试并全部通过。
- [x] 2.3 将选择、归档、Snooze、撤销和 `J/K` 导航接到跨页有序 rows；在 UI 测试中覆盖第二页连续选择、归档中间项选择下一条及保留剩余游标。
- [x] 2.4 为通知偏好 Modal 增加加载、重试、逐项 busy、失败回滚和 Modal 内错误；用读取失败与单项写入失败的 UI 测试验证其他偏好不受影响。
- [x] 2.5 更新收件箱相关中英文文案并运行 `test/i18n-contract.test.ts`、`test/locale.test.ts` 与 `test/inbox-ui.test.ts`，确认无键缺失、技术 ID 和用户标题不被翻译。

## 3. 完成归档 Host 组合操作

- [x] 3.1 增加 inbox triage 协调器及内部 `inbox.done_archive` action，在同一 `HostDatabase.write` 中完成任务状态更新、通知归档、activity/outbox 与联合 undo 记录；以成功和归档失败注入测试验证原子性。
- [x] 3.2 扩展 undo 类型分派，保存原任务状态、完成后 revision 和通知快照；测试普通旧 undo、联合 undo、过期 undo 与 revision 冲突，确认冲突时两侧均不改变。
- [x] 3.3 将 `use-leave-inbox-row.ts` 的“完成并归档”和撤销切换到组合 action，成功后失效 issues/issue/activity/inbox/runs；运行 inbox UI 与 Host 测试，确认不再由浏览器依次发送两个业务写请求。
- [x] 3.4 为组合 action 补充 API envelope、requestId 幂等和错误映射测试，确认既有六个 DSH 工具 schema、普通 inbox actions 与 Run 取消行为不变。

## 4. 留档映射与发布同步

- [x] 4.1 更新本次修改 overlays 对应的 `upstream/manifest.json` 哈希和测试映射，运行 `npm run upstream:check`；确认未修改 `upstream/` 镜像、`thirdparty/` 或 `docs/how-to-build-a-dsh-plugin.md`。
- [x] 4.2 更新 README 的收件箱分页、组合 triage、共享 Modal 和页脚/about 行为说明，保持 LICENSE/NOTICE 完整，并核对文档与界面一致。
- [x] 4.3 按 0.x MINOR 递增 MulticaPlugin 版本，在插件目录同步 package-lock 顶层及 `packages[""].version`，运行 `npm run build` 重建 `lib/` 并检查相关发布文档版本引用。

## 5. 集成与真实 DSH 验收

- [x] 5.1 运行 `node --test test/shared-ui.test.ts test/shell-navigation.test.ts test/inbox-ui.test.ts test/inbox-actions.test.ts test/inbox-notifications.test.ts test/issue-service.test.ts` 及新增测试，修复本变更引入的失败并记录任何独立既有失败。
- [x] 5.2 在真实 DSH Web 中以 `runVisualCheck({ requireMatrixPass: true })` 跑 inbox/issues/team/run × 深浅主题 × 中英文 × 375/520/640/900/1280，断言 failures 为空，并检查 footer 消失、about、Modal 几何和页面无横向溢出。
- [x] 5.3 在真实 DSH Web 执行 51+ 通知分页、跨页键盘 triage、偏好失败恢复、完成归档与联合撤销的端到端 smoke，核对 Host SQLite/事件结果与界面一致，不只检查截图。
- [x] 5.4 在 `MulticaPlugin/` 运行 `npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`，检查 `git status`，删除本次产生且不需交付的临时报告，保留既有用户改动。

## Workflow follow-up

- 全部验收通过且用户确认实施后，执行 `openspec archive polish-multica-inbox-page`。
- 归档后核对 delta 正确合入 `openspec/specs/`，并再次运行严格校验。
