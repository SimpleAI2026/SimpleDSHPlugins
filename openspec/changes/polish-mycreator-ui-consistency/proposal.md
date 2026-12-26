# Proposal

## Why

对 MyCreator 控制台除设置弹窗外的全部界面做了一次视觉审计（无头浏览器加载构建产物并注入已安装 DSH 的真实主题令牌，覆盖顶栏、媒体、对话框、灵感、游戏、小说、工具卡片，深浅主题与 520px 窄宽），共发现 58 项问题：7 项高、25 项中、26 项低，报告见同目录 `audit-report.md`（截图与测量数据在审计时的本地目录，未入库）。

最影响使用的是：

- 浅色主题下 `.mc-btn.active` 与未选中、悬停按钮完全相同，筛选、视图切换、小说"采用哪份稿件"看不出选中。
- 主按钮白字在渐变上对比度 2.5–4.4:1；成功色文字在白底 2.28:1。
- 警告色引用了 DSH 主题中不存在的 `--dsw-alias-state-warning-primary` 且没有 fallback，"等待作者裁决"、重要级审稿发现渲染成黑色。
- 作品瀑布流固定 260px 列，右侧留白 118px（窄宽 47%）。
- 游戏新建弹窗的素材勾选框被缩略图盖住。

这些不是新功能，而是现有界面在真实主题下不可辨或不对齐。

## What Changes

- **主题令牌与状态可辨性（跨界面）**
  - `.mc-btn.active` 在深浅主题下都与未选中和悬停可区分，并有非颜色线索。
  - 主按钮文字对比度不低于 4.5:1；成功色拆分为填充色与文字色，文字在浅色表面不低于 4.5:1。
  - 警告色统一走带 fallback 的 `--mc-warning`；样式表中所有 `--dsw-alias-*` 引用都带 fallback。
  - 移除设置里的外观「浅色 / 深色」控件与相关逻辑（偏好存储、主题切换、按 `data-mc-scheme` 区分的样式块）；工作台始终跟随 DSH 外壳主题。
  - 浅色外壳下嵌套表面与媒体井可区分；深色外壳下次要文字与主文字保持层级；普通按钮悬停有反馈；叠在媒体上的徽标用遮罩底色。

- **布局与控件一致性**
  - 统一控件高度令牌，同一工具条内不再出现 28 / 31 / 32 / 36px 混用。
  - 作品瀑布流填满容器；卡片操作不再出现"删除"孤行；失败、结果未知、已取消的卡片有可辨状态；提示条内按钮不换行；AI 等待遮罩覆盖整个输入框。
  - 「灵感提示词」（及共用 `.mc-ideas` 的小说快捷指令行）自动换行展示，不再横向滚动或裁切条目（覆盖审计 MS-8）。
  - 对话框契约：宽度变体生效（目录选择器 680px）、确认类对话框用窄宽度、底栏统一为弹窗直接子元素并右对齐、目录选择器底栏移出滚动区、详情灯箱不再固定高度留白。
  - 游戏：素材勾选框可见可点、玩法需求输入框有边框、工作区栏宽度受控、同一工具条只保留一个主按钮。
  - 小说：阅读器不重复显示章节标题、创建对话框书名输入框铺满、封面设置并排布局并用按钮触发文件选择、详情标题的键盘焦点环使用插件样式。
  - 灵感：检查器操作区无空单元格、检查器按钮使用共享按钮样式；搜索工具栏去除外层边框、背景与内边距包裹框，保留搜索框自身边框并与收藏筛选同行；工具卡片：失败调用有错误样式；顶栏窄宽度两行布局。

- **顺手修复的文案与状态问题**
  - 错误提示不再暴露内部端点路径；目录读取失败显示空态；模型目录读取失败时选择器标签与提示一致；快捷生成空态不引用不存在的按钮名；缺失槽位不混用英文占位词。

## Capabilities

### New Capabilities

- 无。

### Modified Capabilities

- `mycreator-theme-appearance`（基线在进行中 change `polish-mycreator-ui-theme-channels`，尚未归档到 `openspec/specs/`）：追加状态可辨性、对比度、警告色、外观控件移除与表面层级要求。
- `mycreator-workbench-display`（基线在进行中 change `harden-mycreator-frontend-ux` 与 `unify-mycreator-novel-templates-and-fix-ui-bugs`）：追加布局、控件尺寸、对话框契约与状态呈现要求。
- 本 change 只追加 `ADDED Requirements`，不改写进行中 change 的 Requirement 文本。

## Non-Goals（明确不做）

- 不改设置弹窗（已在 `add-mycreator-ai-model-settings` 完成分区与对齐）。
- 不保留外观的浅色 / 深色覆盖能力（用户 2026-12-24 确认移除控件与相关逻辑）。
- 不做低严重度中的其余纯风格项：圆角标尺收敛、半像素字号、标题字号标尺、图标体系统一、灵感视频卡片角标、窄屏书架列数等；这些留在 `audit-report.md` 里作为后续（MS-8 灵感提示词换行已由用户 2026-12-25 明确要求并纳入本 change）。
- 不改变任何功能行为、交互流程或数据结构；不新增依赖或 UI 组件库。
- 不修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`。

## Impact

- **Client**：`src/client/styles/style.css`、`src/client/features/narrative/novel-library.css`、`src/client/features/chat/tool-views.css`、`src/client/features/media/MediaStudio.tsx`、`src/client/features/media/DirectoryPickerDialog.tsx`、`src/client/features/game/GameWorkbench.tsx`、`src/client/features/narrative/NovelLibraryReader.tsx`、`NovelCreateForm.tsx`、`NovelCoverSettings.tsx`、`NovelRunPanel.tsx`、`src/client/features/inspiration/InspirationView.tsx`、`src/client/features/chat/ToolViews.tsx`、`src/client/app/ConsoleShell.tsx`、`src/client/app/useConsoleTheme.ts`（删除）、`src/client/storage/works-storage.ts`、`src/client/features/channels/SettingsDialog.tsx`、`src/client/domain/works.ts`、`src/client/api/host-client.ts`、`src/client/i18n.ts`。
- **进行中 change 的冲突条款**：实施时修订仍要求外观三态控件或"用户切换外观"的条款（`polish-mycreator-ui-theme-channels`、`polish-mycreator-brand-and-work-tags`、`polish-mycreator-workbench-runtime`、`harden-mycreator-frontend-ux`、`polish-mycreator-settings-model-picker`），并在 `add-mycreator-ai-model-settings` 中把「外观与模式」区域改为「模式显示」。
- **测试**：`test/client-contract.test.mjs` 增加 CSS 与 DOM 契约用例；对比度与几何用无头浏览器测量（临时脚本，不入库），结果记入 `verification-notes.md`。
- **构建与发布**：实施阶段重新生成 `MyCreatorPlugin/lib/` 产物并运行 `npm --prefix MyCreatorPlugin run verify`；按 AGENTS 4.1 递增 `MyCreatorPlugin` 版本并同步 lockfile、README 与 `docs/dsh-market-submission.md`；`Star500Plugin` 不受影响。
- **已证实**：审计在已安装 DSH 0.3.0-rc.5 的真实主题令牌下测量；`--dsw-alias-state-warning-primary`、`--dsw-alias-interactive-border-focus`、`--dsw-alias-label-on-accent` 在该主题中未定义（后两者在插件中都有 fallback）。
- **待核实**：其它 DSH 版本的主题令牌是否有差异；规则要求所有别名引用带 fallback，不依赖具体版本。
- **用户已确认（2026-12-24）**：外观「浅色 / 深色」当前不生效，直接移除控件与相关逻辑，不做覆盖生效。
