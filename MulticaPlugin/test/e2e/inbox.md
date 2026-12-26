# Inbox Client 验收

运行 `npm run test:e2e:inbox`，需要 `DSH_WEB_URL` 指向隔离 DSH 实例。Playwright 仅拦截 `/api/multica`，提供有状态的合成 Agent 通知；不会执行真实 CLI。

覆盖：按 Issue 聚合、打开即读、评论定位、下一条、归档/撤销、Snooze/恢复、E/H/U/Z 快捷键、Done & archive 的状态恢复、批量确认、通知偏好乐观更新和 375px 布局。

Host 的真实通知、Snooze、权限与持久化由 `test/inbox-notifications.test.ts`、`test/inbox-actions.test.ts`、`test/inbox-agent.test.ts` 覆盖。真实 Host 的 Agent 回写闭环在 fake CLI Run 接入后另行验收。
