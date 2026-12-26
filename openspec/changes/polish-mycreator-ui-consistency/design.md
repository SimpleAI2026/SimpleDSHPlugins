# Design

## Context

动机见 `proposal.md` 的 Why，证据见同目录 `audit-report.md`（58 项发现，截图与测量数据在审计时的本地目录）。现状与约束：

- 令牌链：`.mc-root` 默认块与浅色块（`body:not([data-ds-dark-theme]) .mc-root`）都用 `var(--dsw-alias-*, fallback)` 跟随 DSH 外壳；样式表另有 `[data-mc-scheme]` 覆盖块与 `useConsoleTheme.ts` 的偏好逻辑，但覆盖不生效（审计 TH-3），用户确认直接移除。
- 已安装 DSH 0.3.0-rc.5 的主题里没有 `--dsw-alias-state-warning-primary`、`--dsw-alias-interactive-border-focus`、`--dsw-alias-label-on-accent`；插件对后两者都带 fallback，对前者有 6 处裸引用（另有 2 处带 fallback）。
- 现有 CSS 契约测试（`test/client-contract.test.mjs`）解析 CSS 文本，断言主题令牌引用 `--dsw-alias-`、控件边框规则、设置弹窗结构等；新增令牌需要同步扩展这些断言。
- jsdom 没有布局与颜色计算：对比度与几何只能在真实浏览器里测量。审计用的无头 harness（注入真实 DSH 主题）可复用于验收，脚本不入库。

## Goals / Non-Goals

**Goals:**

- 让激活态、对比度、警告色与外观覆盖在真实 DSH 主题的深浅两种状态下都可辨可用。
- 统一控件尺寸、布局与对话框契约，消除各区域的对齐与留白差异。

**Non-Goals:**

- 不改功能行为、交互流程与数据结构；不改设置弹窗。
- 不做低严重度的纯风格项（圆角标尺、半像素字号、标题字号标尺、图标体系等）。
- 不新增依赖，不把浏览器测试引入 `npm test`。

## Decisions

### D1 令牌层：新增、拆分与 fallback

- 激活态：新增 `--mc-button-bg-active`；`.mc-btn.active` 使用它，并加 `border-color: var(--mc-control-focus)` 与 `font-weight: 600`，不只靠颜色。
- 主按钮：新增 `--mc-cta-from` / `--mc-cta-to` / `--mc-cta-text`，所有主按钮共用；浅色下把绿色端压暗到白字对比度不低于 4.5:1，深色保持现有观感。
- 成功色拆分：`--mc-mint` 只用于填充与图标，新增 `--mc-success-text` 用于文字（浅色更深、深色保持），阶段完成、字数、构建状态、阅读器标题等改用文字色。
- 警告色：新增 `--mc-warning`（引用主题的 warn 令牌并带 fallback），替换全部 `--dsw-alias-state-warning-primary` 引用；样式表中每个 `--dsw-alias-*` 引用都带 fallback。
- 媒体井：新增 `--mc-media-well`，用于缩略图、封面与章节序号列，浅色下比卡片更深或带边框。
- 现有"令牌必须引用 `--dsw-alias-`"的测试扩展为：令牌要么引用别名（带 fallback），要么在允许的字面清单内。

### D2 移除外观的浅色 / 深色控件与逻辑（用户确认）

- 删除 `src/client/app/useConsoleTheme.ts` 及其在 `ConsoleShell.tsx` 的使用；删除 `works-storage.ts` 的 `loadAppearance` / `saveAppearance` 与 `mycreator.appearance.v1` 读写。
- 删除设置弹窗的外观选择器与 `appearance` / `onAppearanceChange` 属性；「外观与模式」区域改为「模式显示」，只保留「显示小说」「显示游戏」开关。
- 样式表去掉所有 `[data-mc-scheme]` 选择器：浅色块只保留 `body:not([data-ds-dark-theme]) .mc-root`，深色差异块只保留 `body[data-ds-dark-theme] .mc-root`；`.mc-root { color-scheme: light dark }` 保留。
- 删除外观相关 i18n 键与测试用例；历史 `mycreator.appearance.v1` 值留在存储里但不再读取。
- 同步修订进行中 change 中仍要求外观三态控件或"用户切换外观"的条款（见 tasks 第 1 组）。

### D3 控件高度令牌

- 新增 `--mc-control-h`（32px）与 `--mc-control-h-lg`（36px）；按钮、选择器、输入、状态胶囊与发送按钮统一引用，`compact` / `mini` 变体显式保留。

### D4 作品瀑布流、卡片与提示条

- 瀑布流列数沿用 `waterfallColumnCount`，列宽改为 `repeat(n, minmax(0, 1fr))`，让最后一列右边缘与画廊标题对齐。
- 卡片操作：主操作保持一行，删除入口移入卡片角标或更多菜单。
- 状态卡片：失败、结果未知、已取消使用带底色、图标与文字的变体，状态徽标改为带文字的胶囊。
- 提示条内按钮 `flex: 0 0 auto; white-space: nowrap`，文字占剩余宽度。
- AI 等待遮罩移到输入框容器并 `inset: 0`。

### D5 对话框契约

- 宽度变体移到 `.mc-modal` 基础规则之后（或基础规则改用 `:where()`），使目录选择器 680px 生效；新增 `.mc-confirm-modal`（不超过 480px）用于确认类对话框。
- 底栏统一为弹窗直接子元素、右对齐操作，可选左侧说明；目录选择器把底栏移出滚动正文。
- 详情灯箱改为 `height: auto; max-height: 94vh`，正文为唯一滚动区。

### D6 各工作台修法

按 `audit-report.md` 各条的修复方向执行：游戏（勾选框置于缩略图之上、玩法需求输入框边框、工作区栏宽度、单一主按钮）；小说（阅读器标题去重、书名输入框铺满、封面设置并排并用按钮触发文件选择、详情标题焦点环）；灵感（操作区无空单元格、检查器按钮复用共享按钮样式）；工具卡片（失败调用使用错误样式变体）；顶栏（窄宽度两行）。

### D7 文案与状态顺手项

- `host-client.ts` 的传输错误改为用户可读文案，端点与动作名只留在控制台。
- 目录读取失败时列表显示空态文案；模型目录失败时选择器标签由目录状态驱动；快捷生成空态传入实际按钮名；缺失槽位统一用本地化文案。

### D8 验证方式

- 静态：扩展 `test/client-contract.test.mjs` 的 CSS 与 DOM 契约（激活态规则、别名 fallback、宽度变体顺序、底栏结构、瀑布流列宽、控件高度令牌等）。
- 动态：复用审计方式，用无头浏览器注入真实 DSH 主题测量对比度与几何，结果写入 `verification-notes.md`；脚本不入库。
- 人工：DSH 界面走查深浅主题与 520px 窄宽。

### D9 插件目录、bundle 形态、服务边界、工具面与长任务

纯展示层改动：目录与 bundle 形态不变，不新增依赖、插件条目或外部服务；`mycreator_*` 工具面不变；不引入长任务。

## Risks / Trade-offs

- [DSH 主题令牌随版本变化] → 所有别名引用带 fallback；测量在已安装版本上做，规则不依赖具体版本。
- [外观覆盖生效后与外壳主题不一致] → 仅在用户显式选择时；跟随系统不变。
- [令牌变更影响现有 CSS 契约测试] → 扩展断言，不放宽既有断言。
- [对比度与几何无法在 jsdom 验证] → 无头浏览器测量并记录数值。
- [改动面广] → 按区域分组任务，每组可独立验收。
- [状态胶囊统一到 32px 可能影响紧凑布局] → 保留 `compact` 变体并逐区域回归。

## Migration Plan

- 无数据迁移：纯样式与展示层。升级：重新构建 `lib/` 并重载插件。回滚：还原插件版本即可。
- 归档顺序：`mycreator-theme-appearance` 与 `mycreator-workbench-display` 的基线仍在进行中 change，归档本 change 前先归档它们，或归档时补写 Purpose。

## Acceptance

1. **阶段 1（移除外观控件与令牌状态）**：设置中不再有外观选择器、工作台跟随外壳、样式表无 `data-mc-scheme` 规则；激活态、主按钮与成功文字对比度、警告色、表面层级、悬停反馈、媒体徽标 → 静态契约用例通过，无头测量达标。
2. **阶段 2（布局）**：控件高度、瀑布流、卡片操作与状态、提示条按钮、AI 遮罩、对话框契约 → 静态契约用例通过，无头几何测量达标。
3. **阶段 3（各工作台与文案）**：游戏、小说、灵感、工具卡片、顶栏与文案顺手项 → 静态用例通过，人工走查通过。
4. **阶段 4（构建与人工）**：`npm --prefix MyCreatorPlugin run verify` 通过；DSH 界面在深浅主题与 520px 窄宽下验收。

## Open Questions

- 无。外观覆盖的取舍已在 `proposal.md` 标注，等用户确认。
