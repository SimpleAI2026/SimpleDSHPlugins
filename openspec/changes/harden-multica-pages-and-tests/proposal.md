# Proposal

## Why

MulticaPlugin 的发布门禁全绿（`npm run typecheck` 通过、`npm test` 243 项全过、`upstream:check` / `check:build` / `check:bundle` 通过），但门禁只覆盖已写下的断言。本次三层代码审计（页面 overlays、`src/client`、`src/host`）在**未被断言覆盖的路径**上找到 60 余条可由当前代码直接证明的缺陷，其中包含：任务删除被外键永久阻断、Claude 自定义参数可绕过权限闸门、子进程 stdin 无 `error` 监听可拖垮 Host、dsh Runtime 探测与执行使用不同可执行路径、UI 意图在客户端就绪前必然丢失、事件失效表与 Host 实际事件类型不匹配、以及一条**假绿测试**（`create another … opens a run` 点错按钮且断言在点击前已满足）。同时 `openspec/changes/refine-multica-header-workspace` 正在并行实施并已改动同一批文件，需要一个明确的收口 change 记录这些缺陷、样式一致性欠账与回归测试清单，避免在未批准的情况下继续堆叠实现。

同一轮静态设计评审还确认了界面存在明显的模板化观感（主操作使用绿→蓝装饰渐变、几乎所有控件都是胶囊、分组普遍依赖带边框的圆角盒、次要信息一律 11px 灰字、选中态使用彩色侧边条、阴影零偏移大模糊），需要在现有令牌体系内做减法而不是重设计；指标与逐条清单见 `de-ai-checklist.md`。

审计快照时间为 2026-12-25 09:17–09:30（CST）。审计期间工作区被并发修改（`MulticaPlugin` 版本升到 `0.6.0`、`README.md`/`styles.css`/`MulticaShell.tsx`/`locale/*.json` 等 24 个文件被改写），因此所有 `path:line` 证据在实施前必须重新核对；审计发现、复核结论与待复核项见同目录 `audit-findings.md`。

## What Changes

- **Host 数据与生命周期正确性**：修复 `issue.delete` 不清理 `run_workdirs` 导致外键失败（任务永久删不掉）与盘上附件/worktree 残留；为子进程 `stdin` 增加 `error` 监听使单个 Run 失败而非 Host 崩溃；让 DSH Runtime 执行使用已解析的 `executable_path`；桥接 `issue.status` 幂等结果改为存真实响应；接通 `pruneOutbox` 保留策略；修正 dispose 顺序与 `try/finally`；修正 `secrets` 中 volatile 覆盖被持久化记录永久遮蔽；`RuntimeService.models()` 改为事务内字段级合并避免 lost update；HTTP API 按 `DomainError` 映射 4xx 并停止回显内部消息；`finalize` 修订在事务内条件更新、retry/claim 增加 Issue 终态门；`activeForIssue` 改为按状态查询而非截断后过滤。
- **Host 安全**：`filterClaudeArgs` 屏蔽 `--dangerously-skip-permissions` 等提权标志（与 antigravity 保持一致）；`run.retry` 工具不再直通模型自证的 `recoveryConfirmed`，统一走 `RunRecoveryService` 的进程检查；客户端 `Markdown` 限制外链导航与远程图片自动加载。
- **客户端数据层与意图**：把 `EVENT_QUERY_ROOTS` 改为与 Host 实际事件类型一致的映射（`issue.commented`/`issue.mentioned` → `activity`、`attachment.*`/`project.*`/`label.*` → 对应查询、`issue.*` → `inbox`，删除死键 `comment`）；事件源与 `useRunEvents` 的主动 abort 不再上报为错误、旧请求不得改写新 Run 的 `error`/`pending`；乐观更新在无缓存快照时正确回滚；隐藏页轮询真正接线；UI 意图在 `Workbench` 挂载前缓存不丢失、ack 失败可重发、`stop()` 后在途心跳不再投递；Workspace 切换失败可见且状态一致，意图在 Workspace 列表就绪后再解析，不再写出 `undefined` 键。
- **页面行为**：`openRun` 不再依赖 `localStorage` 副作用，详情已挂载时也能打开转录；创建任务在 blocker 关联失败后不得重复创建任务；父任务选择器与受控值一致；`IssueDetail` 跨任务切换重置 `replyTo`/`blockerId`；Inbox 撤销恢复选中与详情；通知偏好、通知类型与通知正文完整本地化；看板与评论作者显示负责人姓名；任务列表超过上限时可见截断或提供分页；详情写操作失败可见、同一附件可重复上传；查询失效键与实际查询键一致；Team 的编辑会话状态按对象隔离、危险确认失败在弹窗内可见、`persist` 初值尊重已有配置、归档 leader 不可提交、列表加载失败可见、leader 不可用原因本地化。
- **样式一致性（按用户选择只做一致性修复，不做视觉重设计）**：`--multica-text-muted` 与暗色 `danger`/`warning` 回到 `--dsw-alias-*` 链并保留 fallback；消除离刻度字号/间距与裸 `z-index`；合并双按钮类族与重复/死声明；窄布局规则改为容器 `data-layout`（或容器查询）而非视口 `@media`；`pointer: coarse` 下图标按钮保持方形触控尺寸；图标收敛为单一来源；`Notice`/`Modal` 默认无障碍标签本地化；`visual-contract` 断言覆盖令牌区而不仅是 `/* Components */` 之后；补齐 `.multica-activity-kind`；修正 MultiSelect portal 复用 `.multica-plugin` 造成的固定高度。
- **视觉减法（去 AI 味，按用户选择在现有令牌体系内做减法）**：主操作改纯色强调色并删除仅供渐变使用的色相；控件统一一个圆角族、胶囊只保留给状态与计数；分组改用间距/分隔线/表面色，去掉卡片套卡片；选中态不再使用彩色侧边条；次要信息字号不低于 12px，层级由字号、字重与间距建立；强调色收敛为一个，状态色只在状态语义使用；阴影加偏移并降低不透明度或改用边框与表面色；Unicode 字符不再冒充图标。逐条清单与指标见 `de-ai-checklist.md`（DAI-01 … DAI-14）。
- **测试**：为每条已确认缺陷补回归测试，修正 `test/issue-execution-ui.test.ts` 的假绿用例，把 `visual-contract`、`i18n-contract`、`event-source`、`multi-select`、`shared-ui` 等薄弱断言改为能捕获对应缺陷的断言；完整清单见 `test-checklist.md`。
- **BREAKING（错误契约）**：HTTP API 对 `DomainError` 的响应由 500 `internal_error` 改为按 code 映射的 4xx，且不再回显内部异常文本；桥接 `issue.status` 幂等重放由 `{}` 改为真实 `IssueView`。仅影响依赖旧错误形状的调用方（本插件自身 UI 与工具）。

## Non-Goals（明确不做）

- 不做视觉重设计、不改信息架构与交互、不引入新的设计语言或新依赖；样式只在现有令牌体系内做一致性修复与减法（去掉装饰性渐变、胶囊滥用、处处盒子、彩色侧边条、微字层级与零偏移阴影），不叠加任何新的装饰效果。
- 不新增 DSH API、前端框架、CSS 运行时或第三方依赖；不修改 `docs/how-to-build-a-dsh-plugin.md`，不修改 `thirdparty/` 既有样例与留档工作树。
- 不改变 Run 调度语义、并发额度、Provider 协议集合、权限模式定义、worktree 策略与跨机协作边界；不新增 Provider、通知类型或远程成员能力。
- 不在本 change 内执行真实外部模型 smoke（`integrate-multica-plugin` 仍未完成的 7.9 / 7.11 / 7.12 / 9.6 / 10.8 / 17.3 保持原状），不以 fake 闭环替代真实 smoke 结论。
- 不重写 `refine-multica-header-workspace` 的未完成验收项；两者的实施顺序与冲突规避在 `design.md` 与 `tasks.md` 中约束。
- 未获用户批准前不写任何插件业务实现源码、不安装依赖、不 `git commit` / `push`。

## Capabilities

### New Capabilities

- `multica-dsh-workbench`：补充客户端意图生命周期、事件失效映射、事件源取消语义、共享控件键盘/焦点契约、错误信息本地化与可操作性、Markdown 外链限制、样式注入所有权、Host 错误契约与生命周期（dispose/outbox 保留/秘密单一真源）要求。
- `multica-inbox`：补充撤销恢复选中、通知偏好与通知类型/正文本地化、键盘 triage 焦点连续性与未读语义、标签页 ARIA 语义要求。
- `multica-issue-tracking`：补充运行打开意图显式传递、创建部分成功不重复创建、父任务选择器一致性、详情跨任务状态隔离、负责人/作者名称解析、列表截断可见性、写操作错误可见性与附件重传、查询失效键一致性、任务删除的完整清理要求。
- `multica-team-management`：补充编辑会话状态隔离、危险确认失败可见性、持久化开关语义、列表语义与归档 leader 可提交性、列表加载失败可见性、leader 不可用原因本地化、Runtime 模型目录并发写回要求。
- `multica-agent-execution`：补充转录虚拟列表行高一致性、重试防重复与进程清理验证、托管参数提权屏蔽、子进程 stdin 错误隔离、DSH 可执行路径一致性、终态与修订一致性、活跃运行查询完整性、桥接幂等响应要求。
- `multica-workspace-management`：补充 Workspace 切换失败可见性与状态一致、意图 Workspace 延迟解析、slug 冲突结构化错误码要求。

### Modified Capabilities

- （无；`openspec list --specs` 当前没有已归档 capability，`openspec/specs/` 为空，相关行为以 ADDED delta 补充，路径沿用既有活动 change 的同名能力。）

## Impact

- Client：`src/client/index.tsx`、`app/*`、`ui/*`、`api/*`、`styles.css`、`locale/{zh-CN,en}.json`，以及 `overlays/packages/views/{inbox,issues,agents,squads,runtimes,members,modals,common}` 与 `overlays/packages/core/{inbox,issues}`。
- Host：`src/host/{index,secrets,config}.ts`、`db/*`、`routes/api.ts`、`modules/{issue,inbox,run,team,workspace}/*`、`agent/{process,command,supervisor,workdir,providers}/*`、`tools/{run,ui-intents}.ts`、`migrations/*`（如需 `ON DELETE CASCADE` 则新增迁移，不改历史迁移）。
- 测试：`test/*` 中与上述路径对应的套件，以及 `scripts/visual-check.mjs` 的场景/断言；新增回归用例与假绿修正见 `test-checklist.md`。
- 发布与留档：`upstream/manifest.json` 哈希与测试映射、`lib/` 构建产物、README、包版本与 lockfile 必须同步；overlay 修改必须保留上游来源声明并可重放，不修改 `upstream/` 镜像。
- 冲突风险：本 change 与正在实施的 `refine-multica-header-workspace` 触及同一批文件（`MulticaShell.tsx`、`styles.css`、`locale/*.json`、`package.json`、`README.md`、`scripts/visual-check.mjs`），实施前必须先确认该 change 的 3.3 / 4.1–4.4 状态并按 `tasks.md` 的顺序合并，避免版本号与门禁结果互相覆盖。
- 验证：`npm run typecheck`、`npm test`、`npm run verify`、`npm run upstream:check`、`npm run check:build`、`npm run check:bundle`；UI 几何与主题需在真实 DSH Web 以 `runVisualCheck({ requireMatrixPass: true })` 复跑，不以单测替代。
