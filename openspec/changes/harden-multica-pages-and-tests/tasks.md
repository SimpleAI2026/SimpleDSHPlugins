# Tasks

> 待用户批准后实施。所有业务实现、测试调整、构建与版本更新均在本 change 获批后执行；未批准前不写插件业务源码、不安装依赖、不 `git commit` / `push`。
>
> 实施前必须先完成 0 组：审计快照为 2026-12-25 09:17–09:30，期间工作区被并发修改，所有 `path:line` 需重新定位。

## 0. 前置与基线

- [x] 0.1 确认 `refine-multica-header-workspace` 的 3.3 与 4.1–4.4 状态，记录其已改动的文件清单；确定本 change 与它的合并顺序（本 change 不回退其行为、不重复其视觉场景、不预先 bump 版本）。
- [x] 0.2 逐条重新定位 `audit-findings.md` / `style-checklist.md` / `de-ai-checklist.md` / `test-checklist.md` 中的 `path:line`，把已漂移或已被并发修改解决的条目标记为「已消失」并从任务中移除。
- [x] 0.3 记录实施前基线：`npm run typecheck`、`npm test`（用例数与结果）、`npm run upstream:check`、`npm run check:build`、`npm run check:bundle`。
- [x] 0.4 在真实环境确认三项静态不可证的前提并记录结论：Claude CLI 对后置 `--dangerously-skip-permissions` 与前置 `--permission-mode` 的优先级（HOST-02）；DSH 宿主是否注册 `unhandledRejection`/`uncaughtException`（HOST-03、HOST-13）；宿主连接层是否在缓冲前限制请求体（HOST-11）。

## 1. 断言先行（含假绿修正）

- [x] 1.1 修正 `test/issue-execution-ui.test.ts` 的假绿用例（TEST-01）：断言转录弹窗的可访问名称或关闭按钮，并确认创建对话框已关闭；确认该用例在修复前失败。
- [x] 1.2 按 `test-checklist.md` 为 Host 缺陷补会失败的断言（TEST-02 … TEST-17），先只加断言不改实现，记录失败清单。
- [x] 1.3 按 `test-checklist.md` 为客户端与页面缺陷补会失败的断言（TEST-18 … TEST-33），包括新增 `test/run-events.test.ts` 与 Markdown 用例。
- [x] 1.4 增强薄弱契约测试：`visual-contract`（令牌区与暗色块、容器断点、裸 `z-index` 与离刻度值）、`i18n-contract`（`.ts` 与默认参数文案、动态键存在性、两种占位符）、`event-source`（完整事件类型映射与无死键）。

## 2. Host 数据、生命周期与安全

- [x] 2.1 修复任务删除：在 `issue.delete` 同一事务内删除 `run_workdirs`，提交后清理附件文件与 worktree 目录，失败只记录提示（HOST-01、TEST-02）。
- [x] 2.2 屏蔽提权标志：扩展 `filterClaudeArgs` 与各 Provider 的屏蔽集合使其覆盖同类提权能力，并在保存与启动两条路径都生效（HOST-02、TEST-03）。
- [x] 2.3 隔离标准输入错误：spawn 后为 `child.stdin` 挂 `error` 监听，写入与等待 drain 同时竞速 error/close，使单个运行失败而 Host 不受影响（HOST-03、TEST-04）。
- [x] 2.4 统一 DSH 可执行路径：`ProviderExecutionInput` 增加 `executablePath`，supervisor 从 runtime 行传入，探测/模型发现/安装/执行一致（HOST-04、TEST-05）。
- [x] 2.5 桥接幂等记录真实响应：`issue.status` 在单个 `host.write` 事务内完成更新并记录幂等（HOST-05、TEST-06）。
- [x] 2.6 接通事件保留：在清理 effect 中按保留阈值调用 `pruneOutbox` 并覆盖 `run_events`（HOST-06、TEST-07）。
- [x] 2.7 收紧释放流程：先原子停止调度认领、`execute` 增加 stopping 守卫、dispose 用 `try/finally` 保证后续清理（HOST-07、TEST-08）。
- [x] 2.8 秘密单一真源：持久化与临时覆盖的读写优先级一致，删除键在读取、展示与运行注入中生效（HOST-08、TEST-09）。
- [x] 2.9 重试必须经过进程清理验证：移除工具对 `recoveryConfirmed` 的直通，API 与工具统一走 `RunRecoveryService`（HOST-09、TEST-10）。
- [x] 2.10 模型目录字段级合并：`models()` 在事务内重读并只写自己负责的字段，超时传递取消信号（HOST-10、TEST-11）。
- [x] 2.11 Host 错误契约（BREAKING）：按 `DomainError` code 映射 4xx 并保留 `retryable`，内部细节只写日志，请求体上限前置；同步更新 README 的错误契约说明（HOST-11、TEST-12）。
- [x] 2.12 运行终态与修订一致：`finalize` 在事务内条件更新 revision；`retry` 与 `claimNext` 增加 Issue 终态与阻塞门（HOST-12、TEST-13）。
- [x] 2.13 收口低危项：`recoverDue` 捕获记录、job 投影终态清理、`activeForIssue` 改为按状态查询、kimi 临时目录与迁移外键校验与 `ROLLBACK` 掩盖原始异常（HOST-13 … HOST-16、TEST-14 … TEST-17）。

## 3. 客户端数据层、意图与错误信息

- [x] 3.1 事件失效映射改为按完整事件类型，覆盖 `activity`/`attachments`/`projects`/`labels`/`inbox` 并删除死键（CLI-05、TEST-18）。
- [x] 3.2 事件源与运行事件取消语义：主动中止不上报错误、旧请求不改写新目标状态、无快照时正确回滚、隐藏轮询接线（CLI-06、CLI-08、CLI-18、TEST-18、TEST-19）。
- [x] 3.3 意图生命周期：pending 队列在导航就绪后 flush、应用去重与确认重试分离、停止后丢弃在途响应（CLI-01、CLI-04、CLI-12、TEST-20）。
- [x] 3.4 工作区切换与意图解析：切换失败可见且状态一致、意图在工作区列表就绪后解析、存储写入只用已解析 id 并加保护（CLI-02、CLI-07、TEST-21）。
- [x] 3.5 错误信息可操作：`host-client` 包裹网络与非 JSON 失败并映射为可重试错误；`errorMessage` 补齐高频 code 并回退脱敏 Host 消息；slug 冲突改为结构化错误码（CLI-11、CLI-15、CLI-16、TEST-27、TEST-28）。
- [x] 3.6 限制 Markdown 外链导航与远程图片自动加载（CLI-17、TEST-29）。
- [x] 3.7 样式注入所有权：重复 apply 更新内容、按所有权移除（CLI-19、TEST-30）。
- [x] 3.8 修正 locale 死三元与 `has` 原型键；保留现有 zh 缺键告警的回归断言（CLI-20、TEST-27）。

## 4. 页面行为

- [x] 4.1 运行打开意图改为显式状态，详情已挂载时也能打开转录，Shell 的 `intent.runId` 走同一通道（ISS-01、TEST-01、TEST-32）。
- [x] 4.2 创建任务部分成功不重复创建：进入只读「已创建」状态并只允许重试关联（ISS-02、TEST-32）。
- [x] 4.3 任务详情：父任务受控值一致、跨任务重置 `replyTo`/`blockerId`、写操作失败可见、附件可重复上传、失效键与实际查询键一致（ISS-03、ISS-04、ISS-07、ISS-08、TEST-32）。
- [x] 4.4 名称解析一致：看板卡片与评论作者显示负责人姓名（ISS-05、ISS-09、TEST-32）。
- [x] 4.5 任务列表截断可见或提供分页，关联候选改服务端查询（ISS-06、TEST-32）。
- [x] 4.6 收件箱：撤销恢复选中与详情、偏好标签完整本地化、通知类型与正文本地化、键盘焦点连续性与未读语义、标签页 ARIA（INB-01 … INB-05、TEST-31）。
- [x] 4.7 团队编辑会话按对象隔离：Squad 取消/丢弃重置、Runtime 详情按 id 重置、推理等级按当前模型校验（TEAM-02、TEAM-03、TEAM-14、TEST-33）。
- [x] 4.8 危险确认与列表：归档/安装失败在弹窗内可见并要求重新确认、负责人已归档不可提交、`agents.isError` 可见、列表行保留按钮语义、负责人不可用原因本地化（TEAM-07、TEAM-08、TEAM-10 … TEAM-12、TEAM-15、TEST-33）。
- [x] 4.9 持久化开关语义：初值取已有配置、仅切换开关也提交环境变量设置（TEAM-05、TEST-33）。
- [x] 4.10 转录列表行高与虚拟窗口一致，展开行不错位（TEAM-01、TEST-33）。
- [x] 4.11 重试防重复：所有重试入口绑定 busy，重试请求携带幂等标识（TEAM-04、TEST-33）。
- [x] 4.12 共享控件键盘与焦点：多选不拦截可输入字符且 Tab 可达批量按钮、点击选项后键盘仍有效、弹窗初始焦点在正文、模型选择器在弹窗内不被裁剪且关闭时清空查询（CLI-09、CLI-10、CLI-13、CLI-14、TEAM-09、TEST-22 … TEST-24）。

## 5. 样式一致性（不做重设计）

- [x] 5.1 令牌分层：暗色语义色与 `--multica-text-muted` 回到 `--dsw-alias-*` 并保留 fallback；组件规则不再直接引用 `--dsw-alias-*`（STY-01 … STY-03、TEST-25）。
- [x] 5.2 刻度与层级：收敛字号、间距、圆角到既有令牌，替换裸 `z-index`，删除无效声明（STY-04 … STY-06、TEST-25）。
- [x] 5.3 合并双按钮类族与重复/死声明，移除 `Button.tsx` 的 legacy 映射（STY-07、STY-08）。
- [x] 5.4 响应式改为容器驱动：窄布局规则改用 `[data-layout]` 或容器查询，粗指针下图标按钮保持方形（STY-09、STY-10、TEAM-13、TEST-25）。
- [x] 5.5 收敛图标到单一来源、补齐 `.multica-activity-kind`、默认无障碍标签本地化、修正 MultiSelect portal 高度（STY-11 … STY-13、STY-16、CLI-03）。
- [x] 5.6 样式契约测试覆盖令牌区与暗色块，并保留宿主 `body[data-ds-dark-theme]` 主题选择器覆盖断言（STY-14、TEST-25）。
- [x] 5.7 视觉减法第一批（令牌与控件基础）：主操作去渐变并删除仅供渐变的色相、控件圆角并入单一族且胶囊只留给状态与计数、字号并入模数且不低于 12px、强调色收敛为一个（DAI-01、DAI-02、DAI-05、DAI-06、DAI-13、DAI-14）。
- [x] 5.8 视觉减法第二批（容器与层次）：分组改用间距/分隔线/表面色并去掉卡片套卡片、选中态去彩色侧边条、阴影加偏移降不透明度或扁平化、悬停与选中只保留一个信号、分段胶囊容器收敛为一个模式（DAI-03、DAI-04、DAI-07、DAI-08、DAI-11）。
- [x] 5.9 视觉减法第三批（打磨）：Unicode 勾选与移除字符改用 `UiIcon`、空状态图标去盒并改中性色、列表行徽标与微字密度收敛（DAI-09、DAI-10、DAI-12）。
- [x] 5.10 减法后复跑 `audit_counts.py` 与 `contrast.py`，确认 hex ≤ ~12、字号 ≤ 6–8 档且无低于 12px、圆角 ≤ 3 族、阴影 ≤ 3 档且有偏移、关键组合对比度仍全部 AA；同一项两轮不过则停下如实报告。

## 6. 留档映射与发布同步

- [x] 6.1 更新本次修改 overlays 对应的 `upstream/manifest.json` 哈希与测试映射，运行 `npm run upstream:check`；确认未修改 `upstream/` 镜像、`thirdparty/` 与 `docs/how-to-build-a-dsh-plugin.md`。
- [x] 6.2 更新 README：已修复缺陷的行为边界、Host 错误契约的破坏性变更、样式一致性结论与新的视觉矩阵场景数；保持 LICENSE/NOTICE 完整。
- [x] 6.3 按 `AGENTS.md` 4.1 处理版本：与 `refine-multica-header-workspace` 协调，**只由最后一个进入发布的 change 递增一次**，同步 `package.json`、`package-lock.json` 顶层与 `packages[""].version`、发布文档版本引用，并运行 `npm run build` 重建 `lib/` 后通过 `check:build`。

## 7. 集成与真实 DSH 验收

- [x] 7.1 联合运行本 change 涉及的全部 Node 测试与新增用例，再运行完整 `npm test`；修复本变更引入的失败，并单独记录任何独立既有失败。
- [x] 7.2 在真实 DSH Web 以 `runVisualCheck({ requireMatrixPass: true })` 跑合并后的全部场景 × 深浅主题 × 中英文 × 375/520/640/900/1280px，断言 failures 为空；抽查令牌一致性修复后的明暗对比度、粗指针按钮、窄面板折叠与无横向溢出。
- [x] 7.3 在真实 DSH Web 端到端验证：意图早到与确认重试、工作区切换失败、已挂载详情打开转录、创建部分成功不重复创建、收件箱撤销恢复选中、团队编辑会话与危险确认；核对 Host SQLite/事件结果与界面一致，不只检查截图。
- [x] 7.4 在 `MulticaPlugin/` 运行 `npm run verify`、独立 `npm run check:build`、`npm run check:bundle`、`npm run upstream:check`、`npm pack --dry-run`；检查 `git status`，清理本次产生且不需交付的临时报告，保留既有用户改动。

## Workflow follow-up

- 全部验收通过且用户确认实施后，执行 `openspec archive harden-multica-pages-and-tests`。
- 归档前确认 `refine-multica-header-workspace` 的状态，避免两个 change 在同一 capability 上留下互相冲突的 delta。
- 归档后核对 delta 正确合入 `openspec/specs/`，并再次运行严格校验。
