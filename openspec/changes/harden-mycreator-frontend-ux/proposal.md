# Proposal: 修复 MyCreator 前端缺陷并改进界面使用体验

## Why

对 `dsh-mycreator-plugin` 0.11.0（工作区未提交版本）做前端审查后发现：离开面板或切换页签会丢掉正在进行的工作（批量生图只提交了一张、AI 润色结果丢失、草稿清空），游戏页切换项目时会把旧项目内容当成新项目预览和导出，保存设置会改掉没动过的渠道配置。现有 405 项测试全部通过，这些问题都没有用例覆盖。清单、位置与证据强度见 `design.md`。

## What Changes

按优先级分三层，可分批实施。

### P0 不丢工作、不做错事

- 图片/视频草稿、进行中的 AI 等待和批量提交，在切换页签或离开工作台后继续有效，回来可见结果。
- AI 等待可以由用户停止。
- 游戏页的预览、导出、构建信息始终对应当前选中的项目。
- 点当前页签不再触发“未保存”确认；手动发起小说运行前先处理未保存修改。
- 设置只写回用户改过的内容；状态未读到时禁止保存。
- 有副作用的请求不因网络失败自动重发。
- `mycreator_open` 指令只执行一次且不丢参数；“返回对话”切到当前工作区的会话，交接快照只用一次。

### P1 操作有反馈

- 错误显示在操作发生处（作品卡片、详情弹窗）。
- 搜索或筛选无结果时说明是条件不匹配，可一键清除。
- 灵感词、“做同款”覆盖已输入的提示词时可撤销；“作为参考图”遵守当前模型能力。
- 打开章节、细纲、运行产物后滚动到内容处；小说运行操作显示进行中，取消需确认。
- 新建游戏在 AI 等待期间可关闭弹窗；切换模板不覆盖手写的玩法需求。
- 输入法上屏回车不再选中下拉项；项目工具失败时卡片不再显示“完成”。

### P2 显示与代码整理

- 窄屏顶栏压到两行、灵感词单行横滑、去掉重复的分类下拉、灵感页保留浏览位置。
- Markdown 有序列表、四级标题、表格正确显示；补齐缺失的主题变量与深浅色一致性。
- 弹窗行为统一；与上述修复直接相关的状态移出超大组件。

## 已确认的决策（2026-12-22）

1. “返回对话”自动切到当前工作区的会话。当前代码没有做这一步，只设置了三条因组件已卸载而永远看不到的提示。
2. 实施前先提交现有的 0.11.0 改动（已提交：`2449087`）。
3. P0/P1/P2 全部按 `tasks.md` 实施。

## Capabilities

### New Capabilities

- `mycreator-workbench-continuity`: 离开和返回工作台时，草稿、AI 等待、批量提交与浏览位置的延续。
- `mycreator-console-entry-and-settings`: Agent 打开指令、返回对话交接、设置保存与请求重发的行为。
- `mycreator-workbench-state-integrity`: 当前项目隔离、未保存保护与操作反馈（在途变更 `unify-mycreator-novel-templates-and-fix-ui-bugs` 引入的同名能力，本变更追加要求）。
- `mycreator-workbench-display`: 布局、文本渲染、主题与键盘输入（同上，追加要求）。

### Modified Capabilities

无。`openspec/specs/` 尚无归档基线。本变更对在途变更的影响：

- `polish-mycreator-workbench-runtime`：本变更落实其“切到与当前工作区绑定的会话”，并细化选择顺序；无匹配时保留用户当前会话（原文写的是“默认会话”）。“工具打开复用交接快照”的结果不变。
- `replace-mycreator-drawer-with-session-dispatch` 中“游戏新建弹窗保持打开直到 AI 等待结束”放宽为用户可以关闭。
- `expand-mycreator-inspiration-libraries`、`add-mycreator-video-inspiration-libraries`、`polish-mycreator-brand-and-work-tags` 的“工具栏保留分类下拉”由本变更移除（实施时发现）。
- `fix-mycreator-media-input-reliability` 的“本地候选不跨工作台关闭保留”放宽为：草稿正在引用的图片保留。
- 归档顺序：`unify-mycreator-novel-templates-and-fix-ui-bugs` 在前。

## Impact

- 代码：`MyCreatorPlugin/src/client` 的 `app/`、`features/`、`ui/`、`api/`、`domain/`、`storage/`、`styles/`、`i18n.ts`；`src/host/ui/bridge.ts`、`src/host/tools/register.ts`（项目工具结果元数据）；`lib/`。
- 测试与文档：相关 `test/*.test.mjs`、`README.md`、`docs/dsh-market-submission.md`。
- 版本：`dsh-mycreator-plugin` `0.11.0` → `0.12.0`。`Star500Plugin` 不变。
- 依赖与数据格式：不新增依赖，不改本地存储键和磁盘数据。

## 范围外

- 游戏模板标题、分类与玩法说明的英文翻译。
- 重写设计语言、整体拆分 `NovelWorkbench`/`MediaStudio`、虚拟列表。
- 调整 AI 等待时限、媒体轮询协议、小说七阶段流水线。
- 灵感案例库的内容审核。
