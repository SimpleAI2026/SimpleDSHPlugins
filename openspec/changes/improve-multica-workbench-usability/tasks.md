# Tasks

> 用户已批准实施。以下仅在对应验收通过后勾选；实施证据见同目录 `implementation-log.md`。本 change 不修改 Host API、数据库、工具 schema 或 `thirdparty/`。

## 1. 基线与视觉夹具

- [x] 1.1 重新确认 `MulticaPlugin` 当前版本、相关 change 的完成状态与 `audit-findings.md` 中行号；记录实施前 `npm run typecheck` 与相关 UI 测试结果，若已有失败先区分基线失败。验证：基线命令输出与文件快照记录在实施日志中。
- [x] 1.2 修正 `scripts/visual-check.mjs` 中 `issue.update` mock，使其返回真实 Host 形状 `{ issue, runOutcome }`；在隔离 harness 中修改一次优先级不再抛错。验证：新增交互 smoke 连续完成 `issue.update` 且无页面异常。
- [x] 1.3 为 `multica-dsh-workbench` 与 `multica-issue-tracking` 的每个新增 Scenario 建立真实 Chrome 断言：面板宽度与列可见性、草稿保留、主按钮数量、confirm 弹窗留白、Team 页签键盘、Runtime 三态、弹层 Tab 焦点范围。验证：在未改业务源码时运行这些断言，均因对应缺陷失败而不是测试代码或 fixture 崩溃。

## 2. 响应式任务列表

- [x] 2.1 在 `IssueListView` 中测量列表面板宽度并按 720px 阈值只渲染一种形态：不足时渲染无嵌套交互的 `<ul>` 紧凑任务行，至少显示标题、状态、优先级、负责人和最新运行；宽时保留现有五列表格。验证：719/720/721px 单测与浏览器断言分别得到紧凑行/表格/表格。
- [x] 2.2 给紧凑任务行接入现有打开任务、修改状态和打开最新运行回调，复用同一份 `issues` 与 `assignees`，不改变 Host 调用。验证：真实 Chrome 在 375px 列表、900px 详情并存、1280px 详情并存三种情况下 `wrap.scrollWidth <= wrap.clientWidth + 1` 且五个字段可见；宽列表仍为五列表格且标题最宽。
- [x] 2.3 在 README 记录任务的表格/紧凑行切换规则与窄屏行为，并更新对应视觉截图基线。验证：文档命令与截图文件名一致，`runVisualCheck` 的相关场景无新增失败。

## 3. 任务描述草稿保护

- [x] 3.1 将 `IssueDetail` 的描述状态改为按 `issueId` 隔离的“服务端基线 + 用户草稿”，dirty 由二者差异得出；同一任务无关 revision/后台刷新不覆盖草稿，切换任务时重建状态，保存成功以返回的 issue 重置基线。验证：组件测试覆盖无关更新、切换任务、保存成功三条路径，旧实现上的草稿覆盖用例先失败。
- [x] 3.2 增加显式“放弃草稿”提交与未保存离开提示；服务端描述在 dirty 期间变化时给出可见提示，保存保留本地文本并沿用现有 revision 冲突错误展示。验证：真实 Chrome 中输入草稿后改优先级，输入值与草稿一致；放弃后回到服务端值；保存冲突后草稿仍在且错误可见。
- [x] 3.3 更新中英文 locale 与 README 的草稿/放弃/冲突说明。验证：`npm test` 的 locale 键一致性测试通过，两种语言无硬编码回退。

## 4. 弹层焦点与紧凑确认框

- [x] 4.1 为 `Modal` 增加可传递给 MultiSelect/ModelPicker 的 owner token，并让 portal 携带 owner 标识；`Modal.focusable()` 与 Tab 首尾循环同时考虑当前 dialog 和同 owner 的可见弹层。验证：真实 Chrome 中模型选择器和成员多选从搜索框连续 Tab/Shift+Tab，焦点始终位于 dialog 或其 owner portal，不进入宿主按钮或 `body`。
- [x] 4.2 调整 ModelPicker 与 MultiSelect 的 Tab 路径：ModelPicker 关闭后把焦点送回弹窗内相邻控件，MultiSelect 在批量按钮之后回到弹窗控件；Escape 仅关最上层弹层。验证：模型选择器 Tab 后 `activeElement.closest('[role=dialog]')` 为真（允许在 owner portal 内）；嵌套表单确认中两次 Escape 依次关闭确认与表单。
- [x] 4.3 拆分 compact 弹窗 CSS：`confirm` 保持约 460px 上限、视口至少 16px 留白、内容区可滚动、footer 可达；只有 `default`/`wide` 全屏。验证：375px 下“关于 Multica”、删除确认和放弃修改确认的宽高均小于 375×800，宽高留白 ≥16px；智能体表单仍可全屏且无页面横向溢出。

## 5. 主操作层级与可读性

- [x] 5.1 按设计中的上下文矩阵调整 `variant="primary"` 的分配：顶栏“返回 DSH 对话”改次要；任务无详情时由新建任务承担主操作，详情打开时由可执行动作或评论提交承担唯一主操作；空状态不重复渲染两个 primary。验证：真实 Chrome 在任务空列表、有详情可执行、有详情不可执行三种状态中，可见主按钮均 ≤1，且返回 DSH 不为 primary。
- [x] 5.2 在 `styles.css` 中落实字号语义：普通正文、按钮与可编辑控件默认 14px，12px 仅用于元数据、辅助说明、计数、徽标和紧凑表格；不在令牌中加入 13/15px。验证：真实浏览器计算样式抽查按钮、筛选、表单和帮助文字，最小为 12px 且普通控件为 14px。
- [x] 5.3 为 compact 布局的文本输入、搜索框和多行文本框设置至少 16px，并处理字号增加后的宽度约束。验证：375px 聚焦任务搜索、收件箱筛选和评论框前后 `documentElement.scrollWidth <= innerWidth + 1`，输入计算字号 ≥16px。

## 6. Team 页签与 Runtime 状态

- [x] 6.1 将 Team 二级导航改为标准 roving tab 模式：选中项 `tabIndex=0`、其余 -1，ArrowLeft/Right/Home/End 更新焦点和选中，tab 通过 `aria-controls` 关联唯一的 `role=tabpanel`，保留 `multica.team-section.v1` 持久化。验证：真实 Chrome 方向键、Home/End 与 Tab 顺序断言通过，读屏名称和 tabpanel 的 `aria-labelledby` 正确。
- [x] 6.2 将顶栏 Runtime pill 改为加载/成功/失败三态：加载不显示 0/0，失败显示不可用并可进入 Team → Runtimes，仅成功显示在线数/总数；复用现有 `runtime.list` 查询而不改变探测周期。验证：浏览器分别 stub pending、reject、online 响应并断言文本、`role=status` 与失败入口；点击失败入口后 Team 的运行时页签可见。
- [x] 6.3 补齐相关中英文 locale 键，并确认这些状态在深浅主题与 375/900/1280px 下不溢出。验证：locale 键一致性测试与视觉矩阵对应场景通过。

## 7. 集成验收与发布同步

- [x] 7.1 在真实 DSH Web 运行 `runVisualCheck({ requireMatrixPass: true })`，覆盖原 14 个场景、2 主题、2 语言、5 宽度与新增交互断言；确保 failures 为空，抽查 confirm 弹窗、紧凑列表、主按钮与 tabpanel 的截图和测量输出。验证：报告 `failures=[]`，并人工复核 375/900/1280 三组关键场景。
- [x] 7.2 在 `MulticaPlugin/` 运行 `npm run verify`、`npm run test:e2e:workspace`、`npm run test:e2e:issue-execution` 及适用的共享 UI 测试；核对新增真实浏览器行为与 Host 返回数据一致，不调用外部模型。验证：命令退出码为 0；若旧历史 smoke 仍需外部 URL，记录未运行原因而不冒充通过。
- [x] 7.3 更新 README 的任务列表、草稿保护、弹窗焦点、字号层级、Team 页签和 Runtime 三态说明；同步本次 overlay 的 `upstream/manifest.json` 哈希并运行 `npm run upstream:check`。验证：文档与实际行为一致，`upstream:check` 通过且未修改 `upstream/` 镜像、`thirdparty/` 或 `docs/how-to-build-a-dsh-plugin.md`。
- [x] 7.4 按 AGENTS.md 4.1 在最后一个进入发布的 Multica change 中仅递增一次 0.x MINOR 版本，同步 `package.json`、`package-lock.json` 两处版本与发布文档引用；运行 `npm run build` 生成 `lib/` 后执行 `npm run check:build` 与 `npm run check:bundle`。验证：版本扫描输出三处一致，构建产物检查通过。
- [x] 7.5 检查最终 `git diff`，确认只包含已批准的客户端、测试、overlay 来源记录、文档与版本同步，无临时审计脚本、无密钥、无无关插件改动；清除本次临时文件。验证：维护者逐文件复核 diff 后记录结果。

## Workflow follow-up

- 用户批准并全部实现、验证通过后，才运行 `openspec archive improve-multica-workbench-usability`。
