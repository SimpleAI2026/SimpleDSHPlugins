# Proposal

## Why

文章排版面板当前有三处影响日常写作的问题：

1. **样式改了看不到、下次打开又回默认。** 核对 `WechatWorkbench.tsx` 可知：主题、主色、字号、外链脚注只存在于组件内存；只有手动点「文件 → 保存草稿」才会经 `draft.save` 落盘，关掉面板再打开时 `draft.get` 读回的仍是上次手动保存的旧样式。预览虽然会在状态变化后重新渲染，但样式面板没有任何「已应用 / 已保存」反馈，且渲染失败或主题参数未贯穿到所有输出时用户无从判断，实际观感是「改了没生效、重开又变回去」。
2. **预览只有一种形态。** `WechatWorkbench.tsx` 固定渲染一个 `width: min(100%, 420px)` 的 `.wx-phone-frame`，既没有具体手机/平板外观，也不能切到 PC 宽屏或窄屏看文章在桌面阅读器里的样子，更看不到内容在真实屏宽下的换行、图表缩放与留白。
3. **「新建」会弄丢历史草稿。** 存储里只有一份全局 `ArticleDraft`（`storage.ts` 的 `global`）；`newArticle()` 只重置本地 state，历史内容既没有独立记录也没有列表可回。自动保存缺失使问题更严重：没手动保存过的旧稿在新建后直接消失，且无法找回。

## What Changes

- **样式即时预览与自动持久化**
  - 样式控件（主题、主色、字号的受支持参数、外链脚注）的每次有效修改立即驱动预览重渲染，无需点保存；渲染器 MUST 把新参数完整用于正文、标题、引用、表头等目标，迟到结果不得覆盖新样式。
  - 样式修改自动保存到 Host 存储（短防抖），同一草稿的样式与 Markdown 一并持久化；重新打开面板或重启 DSH 后恢复最后使用的样式，而不是配置默认值。
  - 面板显示样式/草稿保存状态（保存中、已保存、保存失败）；保存失败给出可重试提示，不静默丢设置。
  - 样式修改同时成为「新草稿」的初始样式（沿用当前样式），避免新建后又回默认。
- **多设备与 PC 预览**
  - 预览区提供设备选择器，按「自适应 / 移动设备 / 可折叠设备 / 平板电脑和桌面设备 / 智能显示屏 / PC 宽屏、窄屏」分组预置设备（参照用户截图：iPhone SE、iPhone 16、iPhone 16 Pro Max、Pixel 9 / 9 Pro / 10、Samsung Galaxy A55、Pixel 9 Pro Fold、Galaxy Z Fold 6、iPad Mini、iPad Pro 13、Surface Pro 10、Nest Hub Max 等）。
  - 选定具体设备时，用设备外观外壳（手机边框、圆角、刘海/灵动岛，平板与 PC 的对应边框）包住一块按该设备逻辑视口宽高渲染的屏幕；文章按屏幕宽度排版，屏幕内独立滚动，超出预览区的整机等比缩小，不放大。
  - PC 预览支持宽屏与窄屏两种宽度；「自适应」不使用设备外壳，直接铺满可用预览宽度。
  - 设备选择只影响预览外观，不影响复制到公众号与导出 HTML 的结果；设备选择本身跨会话记住。
- **草稿库重新设计**
  - Host 存储从单份全局草稿改为草稿集合：每份草稿有稳定 id、标题、Markdown、可选源文件路径、样式、创建/更新时间与 revision；同时记录当前活动草稿。
  - 「新建」创建一份新的草稿记录并切换过去，之前的草稿（含自动保存的最新内容与样式）保留在草稿列表中，可随时切回、重命名或删除（删除需确认）。
  - Markdown 与样式编辑自动保存（防抖）；切换草稿、新建、离开面板前先落盘未保存内容；界面显示保存状态。
  - 面板内提供草稿列表（标题、更新时间、是否关联本地文件、当前选中项）；首版支持新建、切换、重命名、删除与搜索标题；首屏恢复上次活动草稿。
  - 旧版单草稿数据在升级时无损迁移为草稿库中的第一份草稿；主题与样式一并保留。
  - 多窗口/迟到保存继续以 revision 检测冲突：冲突时不覆盖较新内容，提示用户并保留本地输入。

## Capabilities

### New Capabilities

- `wechat-article-style-settings`: 文章样式（主题、主色、字号、外链脚注）修改后的即时预览、自动持久化、失败恢复与保存状态反馈。
- `wechat-article-device-preview`: 预览设备目录、设备外观外壳与视口、PC 宽/窄屏、自适应模式，以及预览与复制/导出解耦、设备选择记忆。
- `wechat-article-draft-library`: 多草稿存储、列表与切换、新建不覆盖历史、自动保存与保存状态、重命名/删除、旧单草稿迁移、revision 冲突处理。

### Modified Capabilities

无。`openspec/specs/` 尚无已归档基线；既有在途变更 `add-wechat-article-markdown-plugin` 中的 `wechat-article-themes` 等 delta 仍是待实施提案，本变更新增的三项能力在其之上补充行为要求，实施时一并落地。

## Scope 与不做

- 不做：富文本所见即所得编辑器（仍以 Markdown 源码编辑为主）；多人协作与云同步；草稿回收站与版本历史（首版仅确认删除）；手机摄像头实机投屏；任意自定义设备尺寸（仅预留数据表扩展，不在首版 UI 提供自定义尺寸）。
- 不改变：插件包名、面板 key、HTTP 路径、工具名（`wechat_article_convert` 等）与 `cordis.patch.yml` 中现有配置项；不引入新的第三方依赖；不把文章主题与 DSH 外壳主题混在一起。
- 复制到公众号、导出 HTML、图表/公式降级、文件打开与保存冲突检测的既有行为保持不变，只要求它们与新的样式/草稿状态一致。

## Impact

- **Client**：`src/client/WechatWorkbench.tsx`（状态模型改为草稿库 + 自动保存；新增草稿列表与设备选择器）、`src/client/styles.css`、可能新增 `src/client/device-preview.tsx` 之类的视图模块；`src/client/renderer-client.ts` 无需改变渲染算法，只需保证参数每次生效。
- **Host**：`src/host/storage.ts`（存储 schema 从单草稿 global 升级为草稿表 + 活动草稿指针，version 递增并迁移 v1）、`src/host/routes.ts`（新增草稿相关 action）、`src/host/contracts.ts`（`ArticleDraft` 扩展或新增 `DraftSummary`/`DraftLibraryState`、action 联合类型、`CONTRACT_VERSION` 递增）；`src/host/index.ts` 装配不变。
- **数据**：DSH storage domain `wechat_article` 从 version 1 升到 version 2；旧用户唯一一份草稿迁移为库中第一条记录，不得丢失 Markdown、主题、样式与 linkToFootnote。
- **测试**：`test/` 增加自动保存/迁移/冲突/设备预设与视口尺寸映射/样式参数渲染一致性的测试；现有 `boot.test.mjs`、`wechat-article.test.mjs` 中依赖 `draft.get`/`draft.save` 的断言需随契约调整或保留兼容。
- **版本与发布**：按 AGENTS.md 4.1，实施时 `WechatArticlePlugin/package.json` 与 lockfile 升 MINOR（新增用户可见能力）并重建 `lib/`；本次提案阶段不改任何插件源码、锁文件或构建产物。
- **文档**：`WechatArticlePlugin/README.md` 与 `docs/dsh-market-submission.md` 的版本引用在实施时同步。
