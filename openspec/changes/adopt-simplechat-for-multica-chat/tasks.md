# Tasks

> 4.2 需人工验收，未完成。前置：SimpleChat `add-external-backend-mode` 已实施并通过其集成检查。

## 1. 产物与公共库

- [x] 1.1 在 SimpleChat 执行 `yarn build:min --copy-to ../SimpleDSHPlugins/libs/simplechat`；核对 min.js、类型声明、版本/提交/哈希
- [x] 1.2 更新 `libs/README.md` 规则并加入哈希校验；改动产物一个字节时 `npm run verify` 失败
- [x] 1.3 `libs/ui/focus.ts` 支持开放 Shadow DOM；单测覆盖影子树与插槽的 Tab 循环及原有弹窗用例

## 2. 适配层

- [x] 2.1 新增 `SimpleChatSurface.tsx` 与状态映射；单测覆盖各回合状态、内容块顺序、操作回调
- [x] 2.2 `AgentChatPanel` 接入适配层（发送、权限确认、草稿、会话、提示、弹窗）；迁移后的 `agent-chat-panel`、`agent-detail-chat`、`runtime-chat` 测试通过
- [x] 2.3 中英文案与主题令牌映射；测试断言英文下影子树无中文、深浅主题令牌生效

## 3. 清理与发布

- [x] 3.1 删除 `ChatView.tsx` 与无引用样式，更新相关测试和视觉脚本；`typecheck` 与 `npm test` 通过
- [x] 3.2 MulticaPlugin 升 MINOR 版本并同步 lockfile、README、发布文档；`npm run build && npm run verify` 通过
- [x] 3.3 重建其他使用 `libs/ui/focus.ts` 的插件，产物变化的升版本并通过各自 `verify`

## 4. 集成验收

- [x] 4.1 `npm run test:e2e:chat` 通过
- [ ] 4.2 在 DSH 中用真实本地智能体人工验收：流式、停止、排队、权限确认、弹窗键盘、深浅主题与中英文；记录包体积增量
