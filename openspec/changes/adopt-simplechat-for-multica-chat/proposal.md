# Proposal

## Why

MulticaPlugin「团队 → 智能体 / 运行时」详情页的 AI 对话是自研界面（`ChatView.tsx` 与配套样式）。SimpleChat 已有同类的消息流、输入框、会话列表与流式渲染，没有必要维护两套。

现有 `simplechat.min.js` 不能直接接入：它在浏览器内调用模型并自存历史，发送前要求 API 配置。因此本变更**依赖** SimpleChat 仓库的 `add-external-backend-mode` 先实施完成。

## What Changes

- 新增 `libs/simplechat/`，存放 SimpleChat 构建的 `simplechat.min.js`、类型声明与来源说明。
- MulticaPlugin 的对话视图改用 SimpleChat 外部后端模式；删除自研 `ChatView.tsx` 及不再使用的样式。
- 对话能力保持不变，用户无需配置模型、Base URL 或 API Key。
- `libs/ui/focus.ts` 的弹窗焦点管理支持开放 Shadow DOM。
- 更新 `libs/README.md`：允许带来源记录的 vendor 构建产物。

明确不做：

- 不改 Host 端：`chat.send` / `chat.history` / `chat.threads`、运行调度、数据库与模型工具面均不变。
- 不新增会话删除、图片附件。
- 不手工修改 vendor 产物；不影响其他插件的功能。

复用范围：替换的是视图层。`chat-model.ts`（事件归并）、`chat-data.ts`、草稿存储与权限确认逻辑仍保留在插件内。

## Capabilities

### New Capabilities
- `multica-agent-chat`: MulticaPlugin 中与本地智能体对话的界面行为。

### Modified Capabilities

无（`openspec/specs/` 尚无基线）。本变更取代未归档 `polish-multica-ui-and-agent-chat` 中「通用对话展示组件由插件自行实现」的部分；该 change 的行为场景仍须满足。

## Impact

- `libs/simplechat/`（新增）、`libs/ui/focus.ts`、`libs/README.md`
- `MulticaPlugin/src/client/`、相关测试与视觉脚本、`lib/client.js`（当前约 1.76 MB，预计增加 200 KB 以上）
- 使用 `libs/ui/focus.ts` 的其他插件需重建，产物变化的按 AGENTS.md 4.1 升版本
- 已核实：DSH 无新增 API 依赖。待核实：SimpleChat 前置变更实施后的实际接口与体积
