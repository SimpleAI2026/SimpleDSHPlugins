# harden-multica-pages-and-tests

修复 MulticaPlugin 页面、客户端与 Host 三层已核实的功能缺陷，统一样式令牌与响应式一致性，并补齐回归测试与假绿测试修正。

## 产物

| 文件 | 内容 |
| --- | --- |
| `proposal.md` | 为什么做、做什么、明确不做、能力归属与影响 |
| `specs/` | 六个能力的 ADDED delta：`multica-dsh-workbench`、`multica-inbox`、`multica-issue-tracking`、`multica-team-management`、`multica-agent-execution`、`multica-workspace-management` |
| `design.md` | 关键决策（断言先行、合并顺序、删除清理方式、幂等与错误契约、事件映射、意图通道、样式一致性）与风险、分阶段验收 |
| `tasks.md` | 可勾选实施清单（0 前置与基线 → 7 集成与真实 DSH 验收） |
| `audit-findings.md` | 审计发现主表：Host 16 条、客户端 20 条、收件箱 5 条、任务 9 条、团队 15 条，含严重度、独立复核结论与修复方向 |
| `style-checklist.md` | 样式一致性清单 STY-01 … STY-16（令牌、刻度、层级、类族、容器断点、粗指针、图标、契约测试） |
| `de-ai-checklist.md` | 去 AI 味清单 DAI-01 … DAI-14：评审摘要与实测指标、P0/P1/P2、令牌体系内的减法修法与验证 |
| `test-checklist.md` | 测试用例清单 TEST-01 … TEST-33，含必须先修正的假绿用例与门禁验收 |

## 审计与复核

- 快照时间 2026-12-25 09:17–09:30（CST）；期间工作区被并发修改（`refine-multica-header-workspace` 实施中，版本升到 `0.6.0`），**实施前必须重新定位所有 `path:line`**。
- 门禁基线：`typecheck` 通过、`npm test` 243 项全过、`upstream:check` / `check:build` / `check:bundle` 通过——缺陷都在未被断言覆盖的路径上。
- 72 条主张经四个独立复核面逐条判定：**0 条 REFUTED**，10 条 PARTIALLY CORRECT（措辞或影响被夸大，已按复核下调），其余 CONFIRMED。
- 未验证的运行时前提已在 `audit-findings.md` 第 0 节与 `tasks.md` 0.4 列出，需在真实环境确认后再定最终严重度。

## 状态

提案阶段，**未获批准**：不得写插件业务实现源码、不得安装依赖、不得 `git commit` / `push`。
