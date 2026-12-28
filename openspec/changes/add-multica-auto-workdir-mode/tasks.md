# Tasks

> 全部待用户批准后实施。

## 1. 存储与策略

- [x] 1.1 新增 `migrations/0006_agent_workdir_auto.sql`；迁移测试验证原目录智能体变 `auto`、worktree 智能体与历史 Run 不变、重开数据库不重复迁移
- [x] 1.2 `agent-service.ts` 支持 `auto` 的创建、读取、更新、复制且默认 `auto`；`multica_team` 枚举与确认条件同步；测试覆盖默认值与固定策略往返

## 2. 执行解析

- [x] 2.1 实现同步目录判断函数；用临时目录测试：仓库根、受跟踪子目录、未跟踪子目录、无提交、非 Git、目录不存在、Git 失败
- [x] 2.2 `chat.send` 与 `dispatchNow` 接入解析（含对话沿用），补 `workdir_detection_failed` 中英文案；测试覆盖确认、无确认派发被拦、重试沿用、对话沿用
- [x] 2.3 `workdir.ts` 复用查询只取 worktree 记录；测试验证原目录对话切到固定 worktree 后不再报 `unsafe_workdir`

## 3. 默认值与界面

- [x] 3.1 `config.ts` 与 `cordis.patch.yml` 默认 `allowInPlace: true`；测试验证未配置为 `true`、显式 `false` 仍返回 `in_place_disabled`
- [x] 3.2 更新智能体编辑页、详情页、对话提示与中英文案，刷新 overlay 哈希；UI 测试验证新建默认“自动”、编辑保存回显

## 4. 文档、发版与联调

- [x] 4.1 更新 README（默认值变化、自动策略、无备份风险）并修订 `integrate-multica-plugin` 中冲突的规格与设计文字；`openspec validate --all --strict` 通过
- [x] 4.2 版本升一个 MINOR（工作区现为 0.10.0 → 0.11.0），同步 `package-lock.json` 与版本引用；`npm run build` 与 `npm run verify` 通过
- [ ] 4.3 在桌面 App 实测：Git 目录发送生成 worktree；非 Git 目录发送弹确认后执行；记录结果
