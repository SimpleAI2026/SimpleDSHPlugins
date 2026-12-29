# Design

## Context

动机见 `proposal.md`。对话面板 `AgentChatPanel` 由 `overlays/` 中的智能体详情页与运行时详情页挂载。数据流为 React Query 拉取 `chat.history`，`chat-model.ts` 把运行事件归并为回合，Shell 级事件订阅触发刷新。前置依赖：SimpleChat `add-external-backend-mode`。

## Goals / Non-Goals

**Goals:** 只替换视图层，`AgentChatPanel` 对外属性不变。

**Non-Goals:** 见 `proposal.md`。

## Decisions

### 1. 插件目录与 bundle 形态
产物放 `libs/simplechat/`，相对路径导入，由 esbuild 内联进 `lib/client.js`；`package.json`、`cordis.patch.yml` 的 bundle 形态不变。不用 npm 依赖或运行时远程加载。

### 2. 单一适配文件
新增 `SimpleChatSurface.tsx`：导入 min.js（仅此一处，避免 Node 测试环境意外求值 DOM 代码）、以 `multica-agent-chat` 标签注册子类、把回合与状态映射为快照、把回调接回现有逻辑。

| 现有 | 映射 |
| --- | --- |
| `ChatTurnView.blocks` | 内容块 |
| queued / dispatched | 等待状态 +「取消」 |
| running | 运行状态 +「停止」 |
| failed | 错误摘要/详情 +「重新发送」 |
| fresh-fallback | 行内提示块 |
| 省略事件、加载更早 | 回合操作、顶部操作 |
| statusStack | 会话级提示 |
| zustand 草稿 | `composer.draft` |
| 最近会话 Popover | 组件会话列表（不提供删除回调） |

权限 `ConfirmDialog` 与弹窗仍由 React 渲染；「在弹窗中打开」用 `header-actions` 插槽。

### 3. 服务客户端边界与工具面
浏览器只调用既有 Host action；不新增服务、模型工具或配置项。长任务与取消沿用运行队列和 `run.cancel`。SimpleChat 的 `registerTool` 不使用。

### 4. 焦点管理改在公共库
`focusableIn` 遍历开放 Shadow Root 与插槽内容，当前焦点取最深层 `activeElement`。备选「插件内拦截 Tab」无法处理首尾循环，不采用。代价是其他使用方插件需重建。

### 5. 主题
在插件样式中把 `--sc-*` 指向 `--multica-*`，不使用 SimpleChat 内置主题切换。

### 6. 远程图片在适配层过滤
SimpleChat 默认渲染远程图片。适配层在回复文本的 `![` 与 `<img`、`<image` 处插入不可见分隔符，使解析器无法生成图片元素，渲染后再从 DOM 文本移除。备选「改 SimpleChat 外部后端模式」由用户决定不采用。代价是升级 SimpleChat 时须保留 `test/chat-ui.test.ts` 中的图片用例。

### 7. 适配层绕过的 SimpleChat 行为
切换会话时组件沿用滚动跟随状态，且只在草稿值变化时回填输入框；适配层在切换时复位滚动并对齐输入框。会话选择须同步提交，避免随后的输入记到旧会话。前两项宜在 SimpleChat 修复后移除。

### 8. 分阶段验收
① 产物与焦点库 → ② 适配层与行为测试 → ③ 删除旧视图、视觉与真机验收。

## Risks / Trade-offs

- [净删代码少于预期：约删除视图与样式数百行，新增适配层与 SimpleChat 模式] → 收益主要是跨项目复用同一套对话界面。
- [包体积增加；`marked` 与 `react-markdown` 并存] → 记录增量；其他页面仍用现有 Markdown 组件。
- [热更新时自定义元素无法重定义] → 更新后需刷新页面。
- [现有测试依赖 `.multica-chat-*`] → 改为行为断言并穿透影子树。
- [MulticaPlugin 有未提交改动] → 实施前先处理，避免混在同一提交。

## Migration Plan

单次提交切换，不保留双实现；回滚即还原该提交。Host 数据未变，历史会话无需迁移。
