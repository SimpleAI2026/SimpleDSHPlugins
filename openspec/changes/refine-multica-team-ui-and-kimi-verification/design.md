# Design

## Context

动机见 `proposal.md`。相关现状(来自源码与既有截图):

- `styles.css` 只有 `--multica-radius-1: 8px` 和 `--multica-radius-pill`,几乎所有元素共用 8px;`.multica-team-list-row`、`.multica-chat-panel` 贴边仍带圆角。
- `supervisor.ts` 给模型的指令只有 Agent 自身 `instructions`;全仓没有任何地方把小队名单或委派用法告诉模型。
- `dsh-multica-bridge` 是包的 `bin`,本机 PATH 中不存在;运行环境只注入 socket、token 和各类 ID。
- Kimi 在 `default` 权限模式下对 `session/request_permission` 一律拒绝。
- 本机 Kimi CLI 2.11.0,配置中有 `kimi-code/k3.2-flash`。`.cache/smoke` 下没有 Kimi 结果,真实 Kimi 链路视为未验证。

## Goals / Non-Goals

**Goals:** 用少量令牌固化圆角规则;让真实模型能完成一次小队委派;得到可复跑、可核对的真实测试证据。

**Non-Goals:** 不重做设计令牌体系,不改权限模型,不改 bridge 协议,不做多轮小队编排(成员完成后不自动唤醒负责人)。

## Decisions

### D-1 圆角:三档加胶囊

新增 `--multica-radius-sm: 4px`,保留 `--multica-radius-1: 8px`,直角直接写 `0`。

| 档位 | 适用 | 代表选择器 |
| --- | --- | --- |
| 8px | 控件、浮层、独立卡片、气泡、提示条 | `.multica-btn`、输入与 select、`.multica-modal`、`.multica-popover`、`.multica-member-card`、`.multica-chat-bubble-*`、`.multica-chat-composer`、`.multica-status-pill` |
| 4px | 容器内嵌套项 | `.multica-segmented-item`、`.multica-menu-item`、`.multica-multi-option`、`.multica-model-option`、`.multica-multi-chip`、`.multica-model-chips code`、`.multica-issue-card`、`.multica-chat-thread-item` |
| 0 | 贴边结构 | `.multica-team-list-row`、收件箱与任务列表整行、`.multica-chat-panel`、`.multica-runtime-agent-row`、紧凑布局全屏弹窗 |
| 胶囊/圆 | 状态与计数 | `.multica-badge`、`.multica-status-badge`、`.multica-latest-run`、计数角标、状态点、spinner |

实施时用 `grep border-radius` 逐条归类,未列出的按“是否贴边 → 是否嵌套 → 是否状态”顺序判定。看板列保持 8px,列内卡片 4px(同心圆角)。

放弃的方案:全部直角(与宿主 DSH 控件风格不一致);容器用 12px(现有视觉契约测试禁止)。

门禁:在 `visual-contract.test.ts` 增加断言(组件区 `border-radius` 只允许上述令牌、`0`、`50%`、`inherit`、`initial`)。

### D-2 移除关于入口,归属行移到成员页

删除按钮、`showAbout` 状态、弹窗、`.multica-about` 样式和 `shell.about.action/title` 词条;保留 `shell.about.copyright`,在 `member-detail-page.tsx` 底部渲染一行弱化文字。`shell-navigation.test.ts`、`visual-check.mjs`、`visual-interactions.mjs` 中依赖该按钮的场景改为断言“按钮不存在、成员页有归属行”;原用关于弹窗覆盖的 `confirm` 弹窗场景改用删除确认弹窗。

备选:放在每页底部(违背此前移除全局 footer 的决定);完全删除(与 LICENSE 1(b) 冲突)。

### D-3 详情页布局

只调整区块顺序和样式,不引入页签。内嵌面板去掉外框圆角,改为上下分隔线。`.multica-team-list-tools` 改为上下两行,避免固定 112px 的下拉挤压搜索框。

运行来源:`run.list` 结果增加可选字段 `issueIdentifier`(只读投影,SQL 左连接 issues),客户端按 `triggerType === 'chat'` 或编号显示。旧字段不变,不需迁移。

### D-4 负责人上下文由 Host 在启动时拼接

在 `supervisor.ts` 构造 `instructions` 时,当 `run.squadId` 非空、`run.issueId` 非空且 `run.agentId` 等于小队当前负责人,追加一段由纯函数生成的文本:小队名、未归档的其他成员(名称、id、description 截断)、issue id、委派命令及 JSON 示例。

- 不写入 `runs.prompt`,任务内容与转录中的提示不变。
- 成员名称和说明是用户数据,放在明确标注的数据块中并限制长度。
- 续跑会话会再次带上最新名单,可接受。
- 备选:要求用户手写进 Agent instructions(需要手抄 UUID,且命令路径随安装位置变化);新增 DSH 模型工具(外部 CLI 拿不到 DSH 工具)。

### D-5 委派命令入口

插件启动时在 `stateDir/bin/` 生成一个小脚本(POSIX shell;Windows 为 `.cmd`),内容为以宿主 `process.execPath` 执行包内 `lib/bridge-cli.js`,并设置 `ELECTRON_RUN_AS_NODE=1`。上下文里给出该脚本的带引号绝对路径。

- 不改子进程 PATH:CLI 的 shell 可能重置 PATH,且 `env` 的值会被当作秘密做日志脱敏。
- 桌面版 `process.execPath` 指向 Electron 是推断,须在 Desktop profile 实测;未实测则在报告中记为未测。
- bridge 服务端的 token、成员、归档、同任务校验全部沿用。

### D-6 默认权限只提示,不放行

小队详情根据负责人 `permissionMode` 渲染 `Notice`。自动放行某条命令需要解析各 CLI 的授权请求,属于权限面扩大,不做。

### D-7 真实测试脚本

新增 `scripts/real-kimi-team-e2e.mjs`(`npm run smoke:kimi:team`),沿用 `smoke-guard.mjs` 的双重授权。隔离 `DSH_HOME` 启动真实 DSH Host,`enabledProviders: [kimi]`,`isolatedAutonomy: true`,工作目录为 `.cache/smoke/` 下的合成 git 仓库;经 `/api/multica` 驱动,关键页面用 Playwright 截图。所有智能体显式设置 `model: kimi-code/k3.2-flash`、`reasoningEffort: low`。`HOME` 保持不变以复用本机登录。

| 编号 | 用例 | 通过条件 |
| --- | --- | --- |
| R1 | 运行时检测 | Kimi 在线,有版本号 |
| R2 | 模型目录 | 含 `kimi-code/k3.2-flash`,effort 含 `low` |
| R3 | 运行时绑定对话 | 绑定智能体出现在该运行时下并完成一轮对话 |
| A1 | 创建与编辑智能体 | 模型与推理等级持久化 |
| A2 | 直接对话首轮 | 回复含随机标记,`effectiveModel` 一致 |
| A3 | 续跑 | 第二轮复述首轮标记,`continuity=resumed` |
| A4 | 排队 | 连发两轮按序完成 |
| A5 | 取消 | 运行中取消后为 `cancelled`,进程清理确认 |
| A6 | 分派任务写文件 | worktree 中文件内容正确,任务出现结果评论 |
| A7 | 复制、归档、恢复 | 归档后不可发送,恢复后可对话 |
| S1 | 创建小队 | 负责人与成员持久化 |
| S2 | 分派任务给小队 | 负责人运行启动且收到名单 |
| S3 | 真实委派 | 负责人调用命令,成员运行创建并完成 |
| S4 | 结果回写 | 成员产出出现在原任务的评论中 |
| S5 | 负责人归档 | 分派被阻止,不换负责人 |

模型行为有不确定性:S3 允许重试一次,两次结果都记录。非成员委派拒绝、归档成员过滤等确定性规则由单元测试覆盖,不靠模型。

报告 `docs/multica-kimi-team-test-report.md` 含:环境与版本、用例表(状态、耗时、runId、依据)、发现的问题与处理、未测项、结论。写入前做脱敏。

### D-8 全站对齐审计(实测基线)

**测量方法**:用临时脚本在隔离 `DSH_HOME` 启动真实 DSH Web(`dsh 0.3.0-rc.5`),Chrome 无头,拦截 `/api/multica` 返回固定 fixture,在 1280×900、640×900、375×900 打开智能体、运行时、小队、成员、任务列表、任务详情、收件箱及 16 个弹窗/浮层,读取 `getBoundingClientRect` 与计算样式。脚本与原始数据在 `MulticaPlugin/.cache/align/`(已忽略)。以下为实测值,实施前先复核。

**统一规则**

- 页面内边距令牌 `--multica-page-inset`:宽/中 20px,窄/紧凑 12px。团队页标题、首个标签外框、页头操作右缘、详情头、分区、对话面板内文与输入框外框都按它对齐;成员页去掉居中列的 `margin: auto`。任务列表与收件箱列表列内部按 12px(窄屏 12px)统一工具条控件与行文字。
- 控件高度:桌面同一行内可交互控件统一 32px(`--multica-control-h`),紧凑档 28px 仅用于整行均为紧凑控件的场景;窄/紧凑布局 40px;粗指针 44px。共享 `Button` 按尺寸设固定 `height` 而非只设 `min-height`,遗留的手写 `min-height: 30px` 工具栏按钮改用共享 `Button` 或同一令牌。
- 复选框与单选:16×16px,`min-height: 0; width: 16px; height: 16px`,与文字中线对齐,命中区域靠整行 `label`。全局 `input` 尺寸规则排除 `checkbox`/`radio`。
- 表单字段:标签行固定为单行 18px 高;控件行 32px;字段间距 4px;并排网格 `align-items: start`,每格只放一个主控件,附加说明放在控件下方或该格内、不得改变标签行高度。
- 弹窗:`--multica-modal-inset-x` 同时用于头部、正文与页脚;`.multica-modal-backdrop { box-sizing: border-box }`;`.multica-modal-body .multica-team-section { margin: 0; padding: 0; border: 0 }` 需在窄/紧凑布局下同样生效。

**发现清单**(编号供任务与报告引用)

| 编号 | 位置 | 实测 | 根因 | 处理 |
| --- | --- | --- | --- | --- |
| F-01 | 所有弹窗遮罩 | 900px 视口下遮罩高 932px,`box-sizing: content-box` | `.multica-modal-backdrop` 设 `inset: 0` 又加 16px 内边距 | 遮罩改 `border-box` 或去掉叠加高度 |
| F-02 | 640px 智能体/小队弹窗 | 标题 x33,字段标签 x45(差 12px) | 窄布局 `.multica-team-section { margin-inline: 12px }` 特异性高于 `.multica-modal-body .multica-team-section { margin: 0 }` | 窄布局规则排除弹窗内分区,或提高弹窗内重置特异性 |
| F-03 | 新建/编辑智能体“运行时与模型” | 运行时下拉 y481,模型下拉 y495(差 14px) | 模型列标签行含 28px 刷新按钮,左列标签行 18px | 标签行只放标签;刷新改为与模型下拉同行的 32×32 图标按钮;推理等级移到下一行左列,说明放其右列 |
| F-04 | 新建任务“父任务/阻塞于” | 搜索框 y526、标签 y562、下拉 y584,标签夹在两控件之间;两列网格行高 90px | `IssueRelationSelect` 先渲染搜索框再渲染带标签的 `Select` | 改为标签在最上、下拉在其下、搜索框作为无标签筛选行置于下拉下方(或上方且标签仍在下拉上方),两列顶对齐 |
| F-05 | 通知偏好弹窗 | 复选框 13×32,行高 38px | 全局 `.multica-plugin input { min-height: 32px }` 作用于复选框 | 全局规则排除复选框/单选;复选框 16px;行高 32–36px 一致 |
| F-06 | 编辑智能体环境变量删除项 | 复选框 13×32,标签高 40px | 同上,且该 `label` 不在 `.multica-form` 规则内 | 同上;删除项行高与普通行一致 |
| F-07 | 新建任务“标签/继续创建下一个” | 复选框 13×13,标签行高 19px | 同上,命中区域过小 | 16px 复选框,标签行 `min-height: 24px` 并垂直居中 |
| F-08 | 顶栏 | 导航项高 31px,下拉与按钮 32px | 导航项只设 `min-height` 且行高取默认值 | 行内控件统一 32px |
| F-09 | 转录弹窗工具栏与头部 | 搜索框 32px,“最新优先” 30px,头部“停止” 31px,状态徽标 28px,耗时文字行高 21px | 手写 `min-height: 30px`、`Button size="sm"` 与徽标混排 | 工具栏与头部操作统一 32px(窄屏 40px);徽标与耗时按中线居中 |
| F-10 | 对话面板工具栏与输入区 | “新对话”“最近会话”“发送”按钮高 31px;375px 对话弹窗输入框 x9,标题 x16 | 同上;`.multica-chat-composer` 外边距 8px 与弹窗内边距 16px 不同 | 按钮统一高度;输入框外框与标题共用 `--multica-modal-inset-x`(内嵌面板用详情内边距) |
| F-11 | 375px 转录弹窗 | 标题宽 151px 折成三行高 90px,右侧操作区宽 132px | 头部单行 `justify-content: space-between`,操作区不换行 | 紧凑布局头部改为两行:标题 + 关闭按钮,操作区另起一行右对齐 |
| F-12 | 智能体与运行时详情的对话面板 | 智能体页面板 x336–1280、内文 x349;运行时页面板 x356–1260、内文 x369 | 两页分别用全宽与分区内边距 | 两页统一为详情列全宽、上下分隔线、内边距 `--multica-page-inset` |
| F-13 | 团队页 | 页标题 x72、首个标签外框 x76、侧栏搜索 x64、行文字 x68、页头按钮右缘 x1264、分区右缘 x1260 | 各处自定 12/16/20px 与 4px 偏移 | 页面级统一 20px(窄屏 12px),侧栏工具与行文字统一 12px;逐项按 D-8 规则收口 |
| F-14 | 成员页 | 页标题 x72,成员卡片与指引 x138 | `.multica-member-list { max-width: 1100px; margin: 0 auto }` | 去掉居中,卡片与标题同左缘 |
| F-15 | 收件箱列表列 | 标签外框 x72、筛选控件 x68、整行按钮 x56–471(列宽约 471),筛选右缘 x521 | 标签、筛选、行按钮各自内边距,行未铺满列宽 | 标签与筛选左缘对齐,整行背景铺满列宽,行文字与筛选控件左缘对齐 |
| F-16 | 任务详情执行日志 | “执行日志”标题 y584 高 23,右侧按钮 y579 高 32 | 标题行与按钮未按中线对齐 | 分区标题行 `align-items: center`,标题行高与按钮匹配 |
| F-17 | 任务列表筛选与行 | 筛选控件 x72,行首文字 x68 | 筛选条与表格单元格内边距不同 | 统一到同一左缘 |

**不做**:不重做视觉令牌体系;不改变任何页面的信息架构(除 D-3 的详情区块顺序);不为对齐改动既有测试断言强度,只迁移依赖旧像素值的断言。

**可复跑检查**:新增 `scripts/alignment-check.mjs`(`npm run test:e2e:alignment`),复用 `visual-check.mjs` 的 fixture、`openMockedContextPage` 与隔离 harness,在 1280、640、375 三档打开 D-8 发现清单覆盖的页面、弹窗与浮层,断言:D-8 左右基线容差 1px;同一行控件高度差与中线差 ≤1px;并排字段标签与控件顶缘差 ≤1px;复选框 16×16;遮罩外框等于视口;弹窗正文无横向溢出;窄屏转录标题行数 ≤2。结果写 `.cache/e2e/alignment/alignment.json` 并附截图,失败即非零退出。

### 平台约束核对

- **目录与 bundle**:仍在 `MulticaPlugin/`,`cordis.patch.yml`、`dsh.bundle`、`dsh.client` 不变。
- **外部服务边界**:Kimi 仍是本机 CLI 子进程(ACP),不内嵌任何运行时。
- **工具面**:`multica_*` 模型工具与 bridge 协议不变;`run.list` 仅加可选只读字段。
- **长任务与取消**:沿用调度器与 `run.cancel`;测试脚本对每个运行设超时,退出时取消残留运行并停止 Host。
- **配置项**:不新增。
- **分阶段验收**:(1) 圆角与关于入口 → 单测和视觉矩阵;(2) 团队页 → 单测与截图;(3) 委派 → fake CLI 集成测试;(4) 真实 Kimi → 报告;(5) `npm run verify` 与版本核对。

## Risks / Trade-offs

- [真实模型不按提示执行委派] → 命令与示例写全;记录转录;失败如实入报告,不靠改用例凑通过。
- [Kimi 的 shell 工具拿不到 bridge 环境变量] → S3 即验证点;若确认不传递,停下来向用户说明并更新本设计,不自行扩大凭据传递方式。
- [额度不足、登录过期或模型不可用] → 对应用例记为未测并附错误,不更换模型。
- [自主写入模式允许模型执行命令] → 仅在隔离 `DSH_HOME` 与合成仓库中使用;提示词只要求读写指定文件;这不是系统级沙箱,报告中注明。
- [负责人与成员各用独立 worktree,互相看不到改动] → 既有行为,本期不改,报告中记录。
- [叠加在未提交的 0.9.0 之上] → 实施前记录基线测试结果。

## Migration Plan

无数据库与配置迁移。回滚即退回 `0.9.0` 代码;`stateDir/bin/` 下的脚本可直接删除。
