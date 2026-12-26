# 实施与验收记录

## 1.1 实施前基线

- `dsh-multica-plugin` 0.7.0；Node v25.8.0。OpenSpec 显示硬化 58/58、顶栏 15/15、任务执行 24/24、Team 24/24、Inbox 20/20；集成主变更 120/126，不归档或代做其余项。
- 重新定位：`issue-detail.tsx:90` 仍按 revision 写回 textarea，`list-view.tsx:40` 仍固定渲染表格容器，`MulticaShell.tsx:198` 的 Team 页签未关联 panel，`ModelPicker.tsx:115` 在 Tab 时直接关闭；`visual-check.mjs:92–95` mock 返回裸 issue。
- `npm run typecheck` 退出 0；`node --test test/shared-ui.test.ts test/shell-navigation.test.ts test/issue-execution-ui.test.ts test/team-ui.test.ts` 29 通过、0 失败。React/jsdom 的 `attachEvent`/`detachEvent` 控制台报错为实施前既有噪音，不作为真实浏览器焦点证据。
- Git 中整个 `MulticaPlugin/` 起初为未跟踪；最终不能仅用 `git diff` 判断文件范围，按实施时的修改清单和文件证据复核。

## 浏览器与组件证据

- 工作台 seam：真实 DSH Web + Chrome，Host HTTP 边界使用隔离 fixture。先对 0.7.0 产物执行 `node scripts/visual-check.mjs --interactions --prebuilt`，确认宽度、草稿、焦点、字号、确认框、Team 键盘及 Runtime 未知态的断言失败；修复 mock 后，属性更新的 revision 3 → 4 → 5 成功，无页面异常。宽表格、嵌套 Escape 和成功计数为原本正确的对照，不要求它们在旧版本变红。
- 组件 RED → GREEN：719px 旧输出为 TABLE，现为 UL；改优先级后旧草稿恢复为服务端内容，修复后保留；组件测试也验证了保存与换任务隔离。
- 实测紧凑列表在视口 375/900/1280 时宽度分别为 375/359/490px，均等于自身可滚动宽度。关于、删除、放弃确认横向均保留 16px，复杂智能体表单仍可全屏。两个选择器真实 Tab/Shift+Tab 没有进入宿主；冲突保留草稿且收到预期 409。
- 独立 UX 复核读取代表截图，发现通用 CSS 覆盖了 Run now、New agent 的实心背景以及关联任务切换绕过草稿门禁；随后收窄样式选择器、将浏览器断言从只数 class 改成同时比对稳定的计算背景，并将关联任务、新建任务入口纳入离开检查。成功 Runtime 状态在 375px 保持可见。
- `npm run test:e2e:workspace` 与 `npm run test:e2e:issue-execution` 均退出 0，后者检查实际 Host 流程、紧凑行与详情关闭后的宽表格。未调用真实外部模型。
- 最终 `runVisualCheck({ requireMatrixPass: true, reportName: 'workbench-usability' })` 退出 0，280 组布局 + 31 项真实 Chrome 交互，`failures=[]`。抽查 375px 关于确认、900px 任务并排、1280px Team 的截图，核对弹窗、任务字段、实心按钮和页签。相关 UI/locale 组件套件 28 通过、0 失败。

## 发布检查与剩余风险

- 版本三处一致：0.8.0。`npm run build`、`check:build`、`check:bundle`、`upstream:check` 均退出 0。为本次 6 个 overlay 保存独立哈希，未改动上游源或镜像的哈希或内容。
- `npm run verify` 首次失败包含沙箱的 `ps EPERM`；不受该沙箱约束的针对性复测中，Provider integration 与 supervisor 成功，但两个与本 change 无关的 DSH Host adapter 用例仍失败：协议错误或错误 runtime 帧被归类为启动前退出。这些测试只运行既有 Host 模块和模拟进程；本 change 不修改 Host/调度或协议，不放宽断言。
- 早期完整门禁曾为 307 通过、3 失败：上述两项加上 Codex 初始化超时，后者在隔离复测通过。续跑确认两个 DSH 测试会在固定 150/200ms 后停止模拟进程，未确认协议帧已到达；仅在测试中改为等待 adapter 原始日志出现目标帧再停止，保留原有全部诊断断言，不修改 Host。目标复测 2/2 通过，随后完整 `npm run verify` 退出 0，310 通过、0 失败。7.2 已完成，未归档。历史 `test:e2e` / `test:e2e:issues` / `test:e2e:inbox` / `test:e2e:runs` 需要外部 DSH Web URL，本轮未执行。
- 最终复核范围：客户端 Shell、共享 Modal/两个选择器、样式；五个 Issue 适配和一个 Runtime 详情适配；双语资源、测试与视觉脚本、发布清单、版本与生成物。禁止编辑范围没有 Git 变更；此前的两个自建 `/tmp` 审计脚本已清理。插件目录原已未跟踪，不把 `git diff` 空输出当成发布内容审查。
