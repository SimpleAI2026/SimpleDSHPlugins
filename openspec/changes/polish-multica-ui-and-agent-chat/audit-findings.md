# MulticaPlugin 界面美化与通用组件 / 直接对话审计报告

> 性质：OpenSpec 提案阶段的**只读源码与契约审计**。本轮未修改任何插件业务源码、未改 `thirdparty/` 或 `upstream/` 镜像、未执行浏览器实测。
> 下文区分「源码已证实事实」（给出文件与行号）与「需在浏览器实测中复核的表现」（在 `design.md` 分阶段验收中安排）。除特别说明外，文件路径均相对 `MulticaPlugin/`。

## 0. 结论摘要

1. **视觉基础已有但未收口**：已有三层令牌（`--dsw-alias-*` → `--multica-*` → 组件令牌）与 Button/Select/Badge/Notice/EmptyState/Modal/MultiSelect/ModelPicker 等组件；但 `styles.css`（697 行）存在文件尾部高特异性批量覆盖、重复声明和死规则，导致间距刻度、控件高度、字号与边框在实际渲染中互相打架。
2. **间距与对齐存在结构性根因，而非个别像素问题**：Modal body 不设内边距、由各子元素自带 padding/margin；Notice 自带外边距叠进 grid `gap`；同一个 `Select` 在表单、属性栏、列表工具栏里呈现三种 label 排布；模态框内同时存在 0px / 16px / 20px 三种左边界。
3. **页面布局有三处可证实的容器/滚动缺陷**：Inbox 未选中项时仍渲染右侧空态块导致单列网格上下叠成两行；Members 页 `.multica-member-list` 无滚动容器，超高内容被 `.multica-team-page` 的 `overflow: hidden` 裁切；转录 Modal 的 `.multica-modal-body` 不是 flex 容器，内层虚拟滚动 `height: 100%` 链断裂风险高，且 `:has()` 改写尺寸与自绘页脚绕过 Modal 契约。
4. **边框使用与自身规格冲突**：现有规格《视觉减法与反模板化》明确「胶囊只用于状态与计数」「MUST NOT 为分组而堆叠边框圆角盒」「MUST NOT 卡片套卡片」，但现状子任务链接被后代选择器强行套上全宽边框且零间距、优先级用胶囊 Badge、状态胶囊多达 5 套样式族、Notice/危险按钮在暗色下整圈高饱和实线框。同时附件上传用 `<label class="multica-btn"><input hidden>`，键盘不可聚焦。
5. **直接对话的 Host 基础在，但无 Issue Run 今天跑不通**：数据库 `runs.issue_id` 可空、`RunService` 多处已有 `issueId` 判空、`run.steer`/`run.retry`/`run.cancel` 与 `providerSessionId` 续跑机制齐备；但 `RunService.finalize` 在 `completed` 时无条件以 `initial.issueId!` 写 Issue 评论，`issueId` 为 `null` 时抛 `issue_not_found` 回滚事务，正常完成的直接对话会被吞成失败/卡住。此外还有用户消息不落库、排队轮 sessionId 提前快照丢失上下文、同会话并发/自动重试串线、worktree 逐轮换目录丢未提交修改等链路断点（详见 §6）。

---

## 1. 改动落点的工程硬约束（决定公共组件放在哪里）

在动手抽象组件前，必须遵守以下已核实的构建、manifest、样式与 i18n 门禁：

### 1.1 源码合并与解析（`scripts/build.mjs`、`tsconfig.json`）

- 构建时 `mergeClientSources()`（`scripts/build.mjs:64-72`）先把 `upstream/packages` 拷入临时缓存，再用 `overlays/packages` 同名覆盖；`@multica/(core|ui|views)/*` 全部从合并缓存解析（`build.mjs:33-38`）。
- `@multica/dsh/*` 映射到 `src/client/*`（`tsconfig.json` `paths` 与 `build.mjs:30-32`）。Client bundle 通过 `clientPurityPlugin` 禁止 `node:*`、未声明的 `@deepseek-ai/*` 和任何 `thirdparty/` 引用（`build.mjs:39-51`）；`react`/`react-dom`/`react/jsx-runtime` 作为 external 由宿主提供（不重复打包 React）。

### 1.2 `upstream/manifest.json` 与 `upstream:check`（`scripts/upstream-core.mjs`、`scripts/upstream-imports.mjs`）

- **`overlays/` 下的每个文件都必须是 `manifest.files` 中 `status: 'active'` 且带 `overlay` 字段的映射**，否则报 `extra`（`upstream-core.mjs:228,233-235`）。`files[].source` 必须在 `thirdparty/multica` 真实存在且 `sourceSha256` 与上游一致（`upstream-core.mjs:127-158`），所以**不能**为了放新组件在 `overlays/` 新建无上游对应文件的目录。
- overlay 中的 `@multica/views/*`、`@multica/core/*`、`@multica/ui/*` 和相对路径导入，必须在 `thirdparty/multica` 解析到真实存在的上游源文件，且该源文件已注册在 `manifest.files`（BFS 检查 `unregistered-import` / `unresolved-import`，`upstream-imports.mjs:31-46,68-117`）。因此 **overlay 之间不要通过相对路径互相引用新建的私有辅助文件**。
- `@multica/dsh/*` 与 `@multica/shared/*` 在 `manifest.externalDependencies` 中，overlay 里用 `@multica/dsh/ui/...` 引入共享组件合法（`upstream-imports.mjs:12-17,36`），构建期解析到 `src/client/ui/...`。
- **`src/client/` 下所有新增 `.ts`/`.tsx` 文件**必须登记进 `manifest.clientSupportFiles` 或 `manifest.features[].pluginEntries`，否则报 `unregistered-client-file`（`upstream-imports.mjs:119-128`）。推荐新共享原语与容器统一登记到 `clientSupportFiles`（与 `Modal.tsx`、`Button.tsx`、`ModelPicker.tsx` 现状一致，`pluginEntries` 若指向新文件还要求 `feature.tests` 与路径检查一并维护）。
- 修改现有 overlay 后必须重算并写回该条目的 `overlaySha256`（`upstream-core.mjs:185-192`；注意 `scripts/upstream-register.mjs` 只写 `mirrorSha256` 不写 `overlaySha256`，需单独更新）；`upstream/` 镜像与 `thirdparty/multica` 哈希与字节保持不变。

### 1.3 样式与 i18n 契约测试锚点（重构 CSS/组件时不可误伤）

- `test/visual-contract.test.ts` 硬依赖：
  - 以字面注释 `/* Components */` 切分组件 CSS（`css.split('/* Components */')[1]`），组件区不得出现 `#hex` / `rgba(` / `hsl(` 或 `var(--dsw-alias-`（颜色只能写 `--multica-*` 令牌，新状态浅边框色也须在令牌区用带 fallback 的 `var(--dsw-alias-*, ...)` 定义）。
  - 必须保留 `--multica-control-h-lg: 36px` 字面声明（第 23 行断言，即便引入 `size` 变体使用它也不能删改字面格式）。
  - 组件区禁止 `font-size: 10|11|13|15px`、非令牌 `z-index`、`gap|padding: 5|7|9|14px`、`border-radius: 12px`，禁止新增 `.multica-(primary|danger|quiet|icon|upload)-button` 类族和 `.multica-model-trigger code`。
  - 必须保留以下选择器正则命中（可保留规则但去掉其中的重复/冲突属性，或同步更新测试并保证覆盖意图）：
    - `\.multica-plugin\[data-layout="narrow"\] \.multica-team-split`
    - `\.multica-plugin\[data-layout="narrow"\] \.multica-form-grid`
    - `\.multica-modal-backdrop\[data-layout="compact"\] > \.multica-modal\[data-size="confirm"\]`
    - `\.multica-activity-kind\s*\{`（注意正则要求紧跟 `{`，选择器若写成逗号列表中间项会不匹配，须保持 `.multica-activity-kind {` 或更新该断言）
  - 暗色块必须含 `--multica-text-muted: var(--dsw-alias-label-secondary,...)`、`--multica-danger` 与 `--multica-warning` 走 `var(--dsw-alias-...)` 且暗色覆盖值不得是 `#xxxxxx` 字面量。
- `test/i18n-contract.test.ts`：
  - `locale/zh-CN.json` 与 `en.json` key 集合完全一致、`placeholdersOf` 占位符一致、无空值、`_one` 有 `_other`。
  - `src/client` 与 `overlays` 不得出现 `locale === 'zh'|'zh-CN'` 三元文案；JSX 文本、`aria-label`/`placeholder`/`title`/`alt` 字符串字面量、`{'...'}` 字符串表达式，以及默认参数 `closeLabel`/`dismissLabel`/`defaultLabel`/`ariaLabel` 中的英文（≥2 个字母且不在白名单 `Multica/English/中文/· Multica/MUL-123/Markdown` 内）均判违规。所有新文案（含 `UiIcon` 无字文本、空态、确认按钮、工具摘要 labels）必须走 `locale.t()` 字典。
- 测试与 E2E 脚本依赖的 DOM 钩子（抽象组件时应保留或通过同步改测试迁移）：
  - `.multica-team-list-row`（`test/team-ui.test.ts:268-270,485`、`scripts/visual-check.mjs:217`、`scripts/e2e-team*.mjs`）
  - `.multica-property-grid dt`（`scripts/visual-check.mjs:341` 对比度抽样）
  - `.multica-modal-footer`、`.multica-modal-footer .multica-btn-danger`（`test/inbox-ui.test.ts:140-141`）
  - `.multica-modal-footer button[type="submit"]`（`test/issue-execution-ui.test.ts:262`、`test/issue-i18n.test.ts:73`）
  - `.multica-modal-backdrop` mousedown 关闭与嵌套焦点（`test/shared-ui.test.ts:148-154`）
  - `.multica-upload input[type="file"]`（`test/issue-execution-ui.test.ts:342-343`：若把上传改为真 `<Button>` 触发隐藏 `<input>`，应保留 `.multica-upload` 包裹类名与隐藏 input 查询能力）

---

## 2. 问题 1：控件上下间距、左右间距审计

以下均为源码规则与 JSX 结构直接推导的结论。

| 编号 | 位置与证据 | 现状与根因 | 审美/使用影响 | 修正方向 |
| --- | --- | --- | --- | --- |
| S-01 | `styles.css:412,415`（header/footer `padding: 12px 16px` / `8px 16px`）；`styles.css:539`（`.multica-team-section` `margin: 0 20px`）；`styles.css:218-231`（Notice `margin: 8px 0`） | Agent/Squad 表单 Modal 内左边界同时有 **20px**（字段）、**16px**（标题、关闭钮、页脚按钮）、**0px**（表单级错误/警告 Notice）三种；见 `manual-create-agent-page.tsx:119`、`squad-detail-page.tsx:87-88` | 同一张表单里标题、输入框、错误提示三条左线互不对齐，视觉上像拼贴 | Modal 统一水平内边距令牌（如 `--multica-modal-pad-x`），header/body/footer/Notice 共用一个 inset |
| S-02 | `src/client/app/WorkspaceCreateDialog.tsx:52` 使用 `className="multica-workspace-create-form"`；`styles.css` 全文 grep **0 命中** | 该类没有任何 CSS 规则；`.multica-modal-body` 本身无 padding（`styles.css:414`） | 新建 Workspace 弹窗内容左右贴边、上沿贴 header 底线，`label`（grid gap 4px）与 `<p>`（浏览器默认 margin）节奏不一致 | 复用统一表单容器/字段原语（FormLayout / FormField），去掉孤儿类名 |
| S-03 | `styles.css:521` `.multica-agent-detail-header` 有 `border-bottom` 与 `padding: 16px 20px 12px`；`styles.css:536` `.multica-detail-actions { padding: 0 20px 8px }` | `agent-detail-page.tsx:48-55`、`squad-detail-page.tsx:108-111` 中详情 header 后紧跟 `.multica-detail-actions`，上 padding 为 **0** | 编辑/复制/归档按钮直接压在 header 分隔线上（上方 0px、下方 8px），拥挤且像 header 的残余部分 | 操作条并入 `PageHeader` 右侧或放入 header 下方独立 `ActionBar`（统一上下 `8px/12px` 间距或放进 header 行内） |
| S-04 | `styles.css:415` `.multica-modal-footer` `padding: 8px 16px`；`styles.css:539` `.multica-team-section` `padding: 16px 0; border-bottom` | Agent/Squad 表单 Modal 最后一节 `.multica-team-section` 自带 `border-bottom`，紧贴 Modal footer 的 `border-top`，中间无空白；footer 纵向 padding 只有 8px | 底部双横线夹 0px，页脚按钮比页头更挤 | 弹窗 body 末区块去底线（`:last-child` 或统一 Section 不带底边），footer 用统一 `12px` 纵向内边距与单条顶分隔线 |
| S-05 | `styles.css:223` `.multica-notice` `margin: 8px 0`；`styles.css:416` `.multica-form` `display: grid; gap: 16px`；`styles.css:539` `.multica-team-section` `display: grid; gap: 8px` | Notice 放进 grid 容器时 `margin` 与 `gap` **叠加**：在 `.multica-form` 里上下各变成 `16+8=24px`，在 `.multica-team-section` 里变成 `8+8=16px`，在 block 容器里又只有 8px | 同一个提示条在不同位置上下呼吸感完全不同，节奏不可预期 | 提示条外边距归零（`margin: 0`），纵向节奏完全交给父级 stack/grid `gap` |
| S-06 | `styles.css:380` `.multica-property-bar` `margin-bottom: 16px; padding-bottom: 12px; border-bottom`；`styles.css:382` `.multica-description, ...` `padding: 16px 0; border-top`；`issue-detail.tsx:222-229` | `property-bar` 下方 16px 空白夹着它自己的底线，紧接着 description 顶线又来一条 | 两条平行 1px 线相隔 16px，形成「夹心空白带」，界面显得碎、线多 | 详情区块统一只用一种分隔（间距或单线），去掉 property-bar 底线或 description 顶线之一 |
| S-07 | `styles.css:404-407` `.multica-comment-composer`（`border-top; padding: 12px 0`）内嵌 `.multica-form-actions`（`styles.css:415`：`border-top; padding: 8px 16px; background: popover`）；`.multica-composer-tools` `space-between` 无 `gap`（`overlays/packages/views/issues/components/comment-input.tsx:45-53`） | 评论区内部再套一个弹窗底栏 `.multica-form-actions`，带来额外线、左右 16px 偏移和 `popover` 底色补丁；mention 下拉与预览按钮被顶到两端且可能贴近 | 评论输入框、工具行、底部按钮三套左右边界不齐；底部出现一条突兀色带 | 评论 composer 复用 `ChatComposer` 或统一表单操作行（无独立边框/背景，右对齐按钮、统一 `gap: 8px`） |
| S-08 | `styles.css:446` `.multica-inbox-filters` `padding: 8px 12px` vs `styles.css:449` `.multica-inbox-bulk-actions` `padding: 0 12px 8px` | 同一 `filterbar` flex 行内，左侧筛选控件有 8px 上 padding，右侧批量按钮 0 上 padding | 同行显示时批量按钮比筛选下拉整体偏低（垂直不对齐），换行时与上一行 0 间距 | 统一工具栏行容器 `align-items: center`、统一 `padding: 8px 12px`、`gap: 8px`，左组/右组只留 `margin-left: auto` 不私自改 padding |
| S-09 | `styles.css:40-42`（32/36/44）、`:178`（compact select 28）、`:276`（top nav 26）、`:299`（team tab 28）、`:443`（inbox tab 26）、`:466,498,501`（30）、`:478`（38）；以及 `styles.css:687` 批量字号覆盖 | 控件高度从 26/28/30/32/34/38px 多档散落；末尾 `:687` 又把十余处 12px 字号统一覆盖成 14px，却不改 26px `min-height`；14px 字号 + 1.25 行高 + 8px 纵向 padding + 2px 边框 ≈ 27.5px > 26px | `min-height: 26px` 失效成死声明，部分按钮/页签高度被内容撑到 28px 有的停在 26px，一排按钮高低不齐；`--multica-control-h-lg`（36px）声明了却无任何组件使用 | 控件尺寸收敛为少数语义尺寸（如 sm 28 / md 32 / lg 36 / touch 44），字号与高度在同一主规则定义，删除 `:687` 末尾补丁 |
| S-10 | `Select.tsx:34-40`（`label` 渲染 `<label class="multica-select-field">`）与 `styles.css:176`（gap 4px）、`:418`（`.multica-form label` gap 8px，特异性更高）、`:422`（`.multica-agent-form ... label` flex column gap 8px）、`:381`（`.multica-property-bar > label` inline-flex 横排）；`issue-detail.tsx:223-226` 使用 `<Select label="优先级"...>` 未隐藏 label | 同一个 `Select` 的 label 在普通区域是块级上标（gap 4px）、在 `.multica-form` 里 gap 变 8px、在 `.multica-agent-form` 里变 flex 列、在属性栏里变成 label 文字横排在下拉框左侧 | 属性栏里「优先级」「负责人」「项目」文字直接挤在下拉框左边，窄栏中挤压换行；表单 label 与控件距离在不同表单不一致 | `Select` 标签布局由组件自身类名唯一决定（支持 `labelLayout="stack"` 默认上标与 `"inline"` 显式横排），不被 `.multica-form label` 等标签选择器劫持；属性栏统一紧凑上标或固定标签宽 |
| S-11 | `styles.css:382-393` `.multica-detail-section` 为 block 布局，非 grid；`issue-detail.tsx:241` 在 `<h2>` 后直接放 `<Button>` 再接若干 block 子任务按钮 | 子任务区标题、添加按钮、子任务链接之间没有统一 stack 间距（`h2` 下 8px，按钮 inline-flex，下面 block 链接紧贴按钮下沿） | 标题、按钮、列表挤成一团；与相邻 blocker 区 `.multica-relation-row`（min-height 34px）排列节奏不一致 | 详情 section 统一 `display: grid; gap`（标题行 + 操作行 + 内容列表分槽），不混排裸 block 与 inline 元素 |
| S-12 | `MultiSelect.tsx:44-50` 与 `ModelPicker.tsx:60-66` 各自实现浮层定位 | MultiSelect 宽度写死 `min(360px, vw-16)` 不随触发器宽度；ModelPicker 用 `min(max(280, rect.width), vw-16)`；ModelPicker 把 `zIndex: 'var(--multica-z-popover)'` 写进 inline style，MultiSelect 走 CSS 类 | 同一页面两个下拉浮层宽度策略与 z 层来源不一致；trigger 很窄时 MultiSelect 浮层突兀伸出 360px | 抽出统一 Popover 定位与尺寸策略（默认匹配 trigger 宽或设 min/max 宽），z-index 统一走 CSS 类令牌 |

---

## 3. 问题 2：页面布局、层级与滚动审计

| 编号 | 位置与证据 | 现状与根因 | 影响 | 修正方向 |
| --- | --- | --- | --- | --- |
| L-01 | `overlays/.../inbox/components/inbox-page.tsx:280-290` 与 `styles.css:439-441`（`.multica-main > .multica-inbox-page { display: grid }`、`.has-detail` 才给双列 `grid-template-columns`） | 未选中通知时 `.has-detail` 不存在（单列 grid），但 JSX 仍渲染第二个网格子项 `.multica-inbox-detail-empty`（`:290`） | 收件箱默认（未选中）状态下，列表面板和「选择一条通知」空态块在单列网格里**上下叠成两行**，而不是列表占满全宽；列表内 `flex: 1` 的滚动区高度也被压缩 | 仅在宽/中布局有选中项时渲染详情列（或空态列始终占第 2 列且容器始终定义列模板），未选中且单列布局时右侧不占网格行；保持既有 triage 行为与测试锚点 |
| L-02 | `overlays/packages/views/members/member-detail-page.tsx:20-22`（`.multica-team-page > .multica-member-list`）；`styles.css:520` `.multica-team-page { ... overflow: hidden }`；`styles.css:557` `.multica-member-list` 无 `flex/min-height/overflow` | `.multica-team-page` 固定 `flex: 1; overflow: hidden`，内部 `.multica-member-list` 默认 `min-height: auto`、无 `overflow-y: auto` | 375px 窄屏或矮窗口下，成员卡、使用指南、Runtime 状态、远程边界四块高度之和超出视口后被**直接裁掉且无滚动条可达** | `.multica-member-list`（或页面滚动包装）设 `flex: 1; min-height: 0; overflow-y: auto`，`max-width` 居中规则不破坏滚动区铺满 |
| L-03 | `agent-transcript-dialog.tsx:161-210` 与 `styles.css:486-488,504-505` | `.multica-modal-body`（`styles.css:414`）是 `display: block; overflow: auto`；`styles.css:487` 只给它和 `.multica-transcript` 设 `flex: 1; min-height: 0` 却**未给 body 设 `display: flex; flex-direction: column`**。`.multica-transcript` 高度 auto，内部 `.multica-transcript-scroll { height: 100% }` 在不确定父高下退化为内容高度 | 内层 `onScroll`/`scrollRef` 挂在 `.multica-transcript-scroll` 上，但它自身不滚动而是整个 modal-body 在滚，导致虚拟窗口 `scrollWindow.top` 与 `following` 跟随逻辑失真（源码级风险，需浏览器实测确认表现）；事实栏与工具栏也被卷走 | Modal 增加 `bodyLayout="fixed"`（或等价 API），让 body 成为 `display: flex; flex-direction: column; overflow: hidden` 的定高容器；转录与 Chat 的滚动区独占剩余高度（`flex: 1; min-height: 0; overflow: auto`），固定头部与 footer 不滚动 |
| L-04 | `agent-transcript-dialog.tsx:161-209`；`styles.css:486` `.multica-modal:has(.multica-transcript)`（`width: min(1120px,100%); height: min(90vh,920px)`），`styles.css:684` `.multica-modal-wide`（960px） | 传了 `size="wide"` 却靠 `:has()` 偷改成 1120px 宽 + 固定高；在 Modal 自带 header/footer 之外又自绘 run-header、facts、toolbar、inline-confirm 和 `.multica-transcript-footer`（`:209`） | 到达第一条日志前最多叠 5 条横向分隔线；Modal 尺寸由 `:has()` 黑盒决定，`size` 属性不再可信；footer 不在 Modal footer 内影响焦点边界与 `data-size` 规则 | 用 Modal 正式 `size`（新增大尺寸如 `'full'`）+ `bodyLayout="fixed"` + `footer` 槽替代 `:has()` 与私造 footer；合并 run facts 为可折叠信息行或紧凑摘要条，减少堆叠横线 |
| L-05 | `styles.css:521-523` 把 `.multica-team-page-header` 与 `.multica-agent-detail-header` 设成完全相同样式（同 `h1` 20px、同 padding、同底线）；`agents-page.tsx:40,47` 把 `t.noAgentsBody` 同时用作页头副标题和空态描述 | Team 页结构为：Shell 顶栏（54px）→ Team tabs（上 margin 12px + 28px 页签）→ 页头 `h1`（如「智能体」）→ 详情头 `h1`（Agent 名） | 连续两条几乎一样的标题栏、两个同字号 `h1`、三条横线（tabs 下方页头底线、详情头底线等）；页头副标题在有数据时也显示「空列表引导语」语义错配 | 区分页面标题与详情标题层级（页头紧凑化或列表/详情分栏统一 `PageHeader`，详情主标题 `h1` 一级、分区标题降级为描述列表卡头，副标题用真正的 `agentsBody` 描述文案）；操作按钮放进页头右侧 actions 槽，去掉 S-03 的孤立操作条 |
| L-06 | `styles.css:524,608,623` `.multica-team-split` 四处声明（608 与 623 同为 medium/narrow/compact，后者覆盖前者使前者死声明）；`styles.css:632-634` narrow/compact 下 `.multica-team-split` 改单列 `overflow: auto`、侧栏 `max-height: 240px` | Team 三个子页（Agents/Runtimes/Squads）窄屏时把最多 240px 的列表铺在详情上方；而 Issue/Inbox 在 narrow/compact `has-detail` 时隐藏列表列并提供返回按钮（`styles.css:618-621`） | 同一工作台在 375px 下「任务/收件箱」是前进-返回导航，「团队」却是上下两截长页；用户点选一个智能体后，详情首屏被压在页头+tabs+240px 列表之下，且无返回列表概念 | Team 窄屏统一 master-detail 前进/后退模式（选中后显示详情与明确返回列表按钮，未选中显示列表）；保持 `.multica-plugin[data-layout="narrow"] .multica-team-split` 选择器可被契约测试命中并更新对应测试预期 |
| L-07 | `styles.css:364-373` `.multica-board-column` 用 `surface-2` 底、`border: 0` 但 header 有 `border-bottom`；`.multica-issue-card` `background: transparent; border: 0`；`board-view.tsx:19-31` | 卡片与列头都透明，卡片只比列底色略深/亮的变化发生在 hover；卡片之间只靠 8px 间距分隔 | 卡片边界不可辨、拖拽源不清晰，像 tinted 背景上的纯文本列表，违背「工作表面有层级（基础表面/次级表面/浮层可区分）」 | 二选一并写进令牌/表面契约：列用 `bg/surface` 底 + 1px 弱边框、卡片用 `surface` 实底无边框（或卡片实底 + 极弱边框、列无框），拖拽态加 focus/active 表面令牌 |
| L-08 | `layoutForWidth`（`MulticaShell.tsx:49-51`：`<500 compact, <780 narrow, <1140 medium`）与 `styles.css:605` medium 下 `.multica-issue-surface.has-detail` 两列最小宽 `300 + 420 = 720px` | 780–1139px 仍双栏并排（这是 `improve-multica-workbench-usability` 已验收的 900px 并排基线，**不应推翻**），但列表栏在 780–900px 仅约 300–380px | 已靠 `<720px` 紧凑行解决列表可读性；真正的问题是属性栏 4 个 `Select` 与 label 横排（S-10）在窄详情栏挤压换行 | 保留 900px 并排基线不动；通过修复属性栏栅格（自动换行网格、label 上标/紧凑宽度）解决窄详情可读性 |

---

## 4. 问题 3：哪些控件该有边框、哪些不该有

### 4.1 判断基线（与已批准规格对齐，不另起炉灶）

现有 delta spec 已明确两条硬约束，本变更必须承接：

- 《视觉减法与反模板化》（`harden-multica-pages-and-tests/specs/multica-dsh-workbench/spec.md:167`）：
  - 胶囊形状只用于状态与计数；
  - 分组由间距、分隔线或表面色表达，**MUST NOT** 为分组堆叠边框圆角盒、MUST NOT 卡片套卡片；
  - 选中态 MUST NOT 依赖彩色侧边条；强调色只有一个，状态色只用于状态语义；图标统一 SVG 不用 Unicode/emoji。
- 《MyCreator 风格主题与信息层级》（`integrate-multica-plugin/specs/multica-dsh-workbench/spec.md:50`）与《设计令牌与样式一致性契约》：工作表面层级可区分、令牌取色、无死声明。

### 4.2 边框决策表（本提案建议规范）

| 类别 | 是否加边框 | 推荐视觉表达 | 当前问题与证据 |
| --- | --- | --- | --- |
| 文本输入 / 搜索框 / Select / Textarea / Chat 输入框 | **要（1px 控件边框）** | `border: 1px solid var(--multica-input-border)`，hover 略深、focus-visible 2px 焦点环；背景 `input-bg` | 基本符合，但 `.multica-select-compact` 与 `.multica-status-select select`（`styles.css:178,346`）与末尾 `:687` 字号互相覆盖，需统一由 `Select` 主规则输出 |
| Secondary（默认次要）按钮 | **要（1px 弱边框）** | `--multica-button-border` + `--multica-button-bg` | 符合；但大量页面**没用** `<Button>` 而裸写 `<button>` 再用父类后代补边框（`styles.css:393,448,462,466,498,501,538`），样式与状态不一 |
| Primary（主）按钮 | **不需要独立描边色（与底色同色）** | 纯色 `accent` 背景 + `on-accent` 文字；同一工作上下文最多 1 个实心主操作 | `styles.css:170` 设 `border-color: var(--multica-accent)` 合理；需在页面层级清理多余的实心/重复主按钮（如 Runtime 详情内安装按钮与页头 Probe 同页并存时的层级） |
| Quiet / 链接文字按钮 | **不要边框** | 透明底、文字色（默认 `--multica-text` 或 muted，hover 浅底）；强调色链接只用于真正跳转/内联链接 | `styles.css:401`（`.multica-comment footer button` 等）与 `:472`（`.multica-section-heading > button`）把区块标题「执行记录」做成绿色 accent 文字按钮，滥用强调色 |
| 浮层（非全屏 Modal、Popover、下拉菜单、Snooze 菜单） | **要（1px 弱边框）+ 轻偏移阴影** | `border-color: var(--multica-border)` + `box-shadow: var(--multica-shadow-pop/modal)`（已有纵向偏移）；compact 全屏 Modal 边框为 0 | `InboxSnoozeMenu` 用了边框+阴影却是**文档流内嵌块**（`inbox-snooze-menu.tsx` 根节点 `<div className="multica-snooze-menu" role="menu">`，`inbox-page.tsx:288` 插在详情里），既不浮在触发按钮旁，也无 Escape/点击外部关闭 |
| 结构性 chrome 分隔（Shell header 底、侧栏右界、表头/表行底线） | **要（1px 分隔线，非包围盒）** | 单线 `--multica-border`，不套圆角外框 | 保留；但要清除 S-06（双线夹空白）、S-04（末区块底线+footer 线紧贴）、L-04（5 条横线叠罗汉） |
| 列表行 / 选中列表项 / 页签 | **不要边框盒；选中用背景+字重** | 列表行之间可用 1px 分隔线或 4–8px 间距（二选一）；选中态 `--multica-active` 背景 + `font-weight: 600` + `aria-pressed/aria-selected`，尺寸不靠边框增减跳动 | `.multica-team-list-row` 保留 1px transparent border + 外 margin 4px 造成相邻项有效间距 8px+4px=12px 偏大（`styles.css:529`：`margin: 4px` + 项内 `gap` 与容器 `grid` 叠加） |
| 子任务 / 关联任务链接行 | **不要边框盒（当前误加）** | 无边框链接行（可带 `UiIcon` 状态点与 hover 浅底，`display: flex` 行容器） | **实证 bug**：`styles.css:386` `.multica-related-link` 设 `border: 0`，但 `:393` `.multica-detail-section > button` 特异性 `(0,1,1)` 更高，给 `issue-detail.tsx:241` 的子任务 `<button class="multica-related-link">` 加上 1px 边框 + 白/层底色，多个块级按钮 `display: block` 紧贴排列 → **相邻双边框 2px 堆叠的一叠全宽按钮**；而 blocker 区 `:242` 因 `.multica-relation-row > button:last-child`（`:388`）又无边框，同详情页两种样式 |
| 页面/详情/弹窗内的分组 Section | **不要新增圆角边框卡片** | 标题（14px/600）+ 间距（16/20px）+ 至多一条细分隔线；弹窗 body 内表单分区靠间距与标题 | 成员页 `.multica-member-card`（`:558`）是带边框圆角卡，内部再放 `.multica-property-grid`；避免后续聊天面板再套一层边框卡片（Chat 直接作为详情分区或全屏 Modal 内容，不在卡片里再画消息卡片盒） |
| 状态徽标 / 计数 Badge | **弱化或取消硬边框；胶囊仅限状态/计数** | 状态胶囊：浅状态底 + 状态色文字（或中性 `surface-2` 底），边框用极弱同色令牌或不描边；优先级/属性标签改为「图标 + 文字」非胶囊 | 现状 `styles.css:200-216`：所有 Badge 带 1px 边框+胶囊；优先级这种非状态/非计数属性在表格里用 `<Badge>` 胶囊（`overlays/packages/views/issues/components/list-view.tsx:64`），违反「胶囊只用于状态与计数」；`.multica-latest-run`（`:336`）也是带框胶囊按钮 |
| Notice / 危险操作提示 | **弱边框或状态浅底，不整圈高饱和亮框** | 状态浅底 + 左侧状态 SVG 图标（非色条）+ 标题/正文色，或 1px 低饱和同色边框令牌 | 当前 `.multica-banner-error/warning`（`:233-234`）和 `.multica-btn-danger`（`:171`）整圈实线 `danger/warning` 边框；暗色块（`:112-127`）覆盖了 `--multica-green-soft` 为 `dark-100`，却**漏改 `--multica-red-soft` 和 `--multica-amber-soft`**，导致暗色下出现亮色实线框配浅色底调的失衡组合 |

### 4.3 Badge / Notice / 图标 / 死样式补充发现

- **Badge tone 实现残缺**：`Badge.tsx` 声明 `tone?: 'neutral'|'success'|'warning'|'danger'|'info'`，但 `styles.css` 只有 `.multica-badge-success`、`-danger`、`-warning`（`:214-216`），**没有 `.multica-badge-info` 规则**；`-warning` 只改文字色不改背景与边框色，而 success/danger 连边框一起改；success 边框硬编码 `var(--multica-green-600)`（`#0b7a5c`），暗色下文字是 `--multica-mint-400` 而边框仍是深绿 `#0b7a5c`。
- **状态样式 5 套并存**：`.multica-badge`（`Badge.tsx`）、`.multica-status-badge[data-status]` 与 `[data-run-status]`（`agent-detail-page.tsx:74`、`squad-detail-page.tsx:108`）、`.multica-mode-badge`（`member-detail-page.tsx`）、`.multica-latest-run`（`list-view.tsx`）、`.multica-run-status[data-status]`（`execution-log-section.tsx`、`issue-runs-dialog.tsx`）各画一套胶囊/文字。应收口到统一 `Badge` / `StatusBadge` 渲染（保留测试与脚本需要的 class/data 属性兼容或同步迁移）。
- **下拉箭头方向画错**：`Icons.tsx` 的 `chevron` 路径为 `m7 5 5 5-5 5`（向右的 `>`），被 `MultiSelect.tsx:118` 与 `ModelPicker.tsx:133` 用作下拉展开箭头；`styles.css` 没有任何针对它的旋转样式（唯一 `rotate` 是 `multica-spin` 加载动画）。结果所有下拉框右侧显示的是「前往 >」而不是「展开 ⌄」。
- **死 CSS / 重复 CSS 清单**（违反既有《设计令牌与样式一致性契约》「MUST NOT 存在重复或被覆盖的死声明」）：
  - `.multica-team-split` 在 `:608` 与 `:623` 重复定义 medium/narrow/compact 列宽，前者被后者覆盖成死规则；
  - `.multica-property-grid` 单列规则在 `:624` 与 `:669` 重复；`.multica-issue-filters` 两列规则在 `:607` 与 `:629` 重复；`.multica-header-actions` 在 `:289,614-615,660` 分散三次声明；
  - 末尾 `:687` 用高特异性 `:is(...)` 覆盖前文 11 处 `font-size: 12px`（top-nav-item、team-tab、inbox tabs、filters button/select 等），使前文声明变死代码；
  - `.multica-form-footer`（`:538,555-556,687`）在 `src/` 与 `overlays/` 的 TSX 中**0 处渲染**；
  - `.multica-modes`、`.multica-mode-pill`（`:268-286`）在 TSX 中 **0 处使用**；
  - `Select.tsx:38` 输出 `multica-select-field-hidden` 类但 CSS 无此规则（文字靠内部 `multica-sr-only` 隐藏）；
  - `overlays/packages/views/layout/panel-nav.tsx` 输出的 `.multica-nav`/`.multica-nav-item` 等类无样式且该组件不被 `MulticaShell` 引用（历史一级侧栏残留；它仍在 manifest 中映射上游文件，清理死 CSS 时不要删 manifest 要求存在的映射文件）。
- **附件上传键盘不可达**：`issue-detail.tsx:243` 用 `<label className="multica-btn multica-upload">...<input type="file" hidden></label>`。`hidden` input 不可 Tab 聚焦，外层 `<label>` 无 `tabIndex`、非原生 button → 键盘用户完全无法触发文件选择。应改为真 `<Button>` 点击 `inputRef.current?.click()`（保留 `.multica-upload` 容器类与隐藏 input 供 `issue-execution-ui.test.ts:342` 查询）。
- **确认失败误关弹窗（源码已证实）**：
  - `agent-detail-page.tsx:68`：归档确认按钮执行 `action('agent.archive', ...).then(() => setConfirmArchive(false))`，而 `action`（`:33-38`）内部 `catch` 已吞掉异常只 `setError(...)`，所以 **Promise 永远 resolve，归档失败也会关闭确认 Modal**；错误 Notice 留在底层详情页。既有测试 `TEST-33b`（`test/team-ui.test.ts:419`）只覆盖了 Squad 归档失败留在弹窗内，**没有覆盖 Agent 归档失败**。
  - `issue-detail.tsx:248`：删除失败 `catch` 中执行 `setConfirmDelete(false)` 主动关闭确认 Modal，把错误放到弹窗外的详情页。
  - `squad-detail-page.tsx:110,113`：同一个 `error` state 在 Modal 打开时同时渲染在弹窗外（`:110`）和弹窗内（`:113`）两处。
  - 另有 `.multica-inline-confirm` 内联确认条散见于 `execution-log-section.tsx:139`（停止取消确认）与 `agent-transcript-dialog.tsx:177-178`（停止、权限重试确认），按钮靠 `.multica-inline-confirm button`（`styles.css:498`）补边框，不走统一 Modal/ConfirmDialog 契约。

---

## 5. 问题 4 & 5：通用 Chat、Modal 与公共组件抽象盘点

### 5.1 现有共享组件（`src/client/ui/`）评估

| 组件 | 现状优点 | 主要短板 / 复用障碍 |
| --- | --- | --- |
| `Button.tsx` | variant（primary/secondary/quiet/danger/icon）、`busy` spinner、`forwardRef`、`type` 默认 button | 无尺寸档位（sm/md/lg）；danger 视觉过重；不能承接「图标+文字」紧凑工具栏按钮的 size 差异；`Button` 的 quiet 链接按钮与裸文字按钮并存 |
| `Select.tsx` | label/hideLabel/options/error/density、error `aria-describedby` | label 被 `.multica-form label` 等后代选择器改布局（S-10）；`hideLabel` 输出无 CSS 的 `multica-select-field-hidden`；`compact` 字号被 `:687` 覆盖；无 helper text 槽 |
| `Badge.tsx` | tone API 简单 | `info` tone 无 CSS；warning 与其他 tone 规则不一致；胶囊带边框；未承接 `status-badge`/`mode-badge`/`latest-run`/`run-status` 的重复职责 |
| `Notice.tsx` | tone、title、actions、onDismiss、role alert/status | 自带 `margin: 8px 0` 与 grid gap 叠加；字号固定 12px（错误与权限说明应 14px 可读正文）；边框过重且暗色浅底色令牌未覆盖 |
| `EmptyState.tsx` | icon、title、description、action、loading | `min-height: 180px` 写死在所有场景共用类（`:242`），侧栏/小面板空态过高；许多页面仍绕开它用裸 `<p className="multica-team-empty">` 或 `<div className="multica-detail-state">`（如 `overlays/packages/views/runtimes/components/runtimes-page.tsx:36` loading、`overlays/packages/views/squads/components/squads-page.tsx:28` loading、`overlays/packages/views/members/member-detail-page.tsx` loading/error、`overlays/packages/views/agents/components/agents-page.tsx:47` 空详情） |
| `Modal.tsx` | portal、嵌套 modalStack 只顶层层响应 Escape、焦点循环含 owner portals、busy 关闭门禁、关闭后焦点归还、`data-layout` 同步 | `title` 仅限 `string`（不能带图标/徽标）、无 `description`/副标题、无 `headerExtra`；`size` 只有 confirm/default/wide 三档且无固定正文布局模式（body 恒 `overflow: auto`），逼出 `:has()` 与私造 footer；`data-layout` 靠 `document.querySelector('.multica-plugin[data-layout]')` + MutationObserver 在每个 Modal 实例里查 DOM 拷贝（`Modal.tsx:49-57`）；`focusNextModalControl` 被 MultiSelect/ModelPicker 直接耦合到 Modal 内部函数 |
| `MultiSelect.tsx` / `ModelPicker.tsx` | 已有搜索、键盘上下/Home/End/Enter、Escape stopPropagation、`data-multica-owner` | 各自重复约 40 行 fixed 定位翻转/夹紧 + resize/scroll 监听 + 外部 pointerdown 关闭 + portal owner + Tab 归还逻辑（`MultiSelect.tsx:41-73,84-99` vs `ModelPicker.tsx:54-84,104-124`），细节还互不相同（S-12）；下拉图标用错 `>` 方向 |

### 5.2 建议抽离的公共组件与复用矩阵

原则：**凡 ≥2 处使用且结构/行为同源就抽离**；差异大的业务行不强行合并；所有新文件放 `src/client/`（`ui/` 放纯展示与交互原语，`app/` 放绑定 Host/业务状态的容器，`api/` 放查询与 mutation），在 overlay 中以 `@multica/dsh/ui/...`、`@multica/dsh/app/...` 引用，并登记 `clientSupportFiles`。

| 公共组件（建议名） | 分层与职责 | 复用来源（源码实证 ≥2 处） | 关键设计要点 |
| --- | --- | --- | --- |
| **Modal（增强，非另造）** | `ui/`：统一对话框骨架、焦点陷阱、owner portal、busy/Escape/backdrop 策略 | 现有全部 12+ 处 Modal + 转录弹窗 + 对话弹窗 | 新增：`title: ReactNode`、`description?`（接 `aria-describedby`）、`headerExtra?`、`size` 增加大尺寸档（承接转录 1120px）、`bodyLayout: 'scroll' | 'fixed'`（fixed 时 body `display:flex; flex-direction: column; overflow: hidden; padding:0`，子内容自己滚动）、`initialFocusRef?`、`bodyClassName?`；统一水平 inset 令牌；`data-layout` 改由 `Modal` 从 portal 上下文/属性显式获取而非每实例全局 querySelector；**保留** `multica-modal-backdrop`、`multica-modal-${size}`、`data-size`、`data-busy`、`role="dialog"`、`.multica-modal-header/.multica-modal-body/.multica-modal-footer` 与 `useModalOwner` 兼容既有测试与 MultiSelect/ModelPicker |
| **ConfirmDialog（新建）** | `ui/`：基于 Modal `size="confirm"` 的标准确认框（title、description/children、confirmLabel/cancelLabel、tone danger/primary、busy、error、onConfirm、onClose） | IssueDetail 删除/放弃描述（247-248）、ExecutionLog 权限确认与停止确认、AgentTranscript 停止与权限重试（177-178 替代 inline-confirm）、AgentDetail 归档、SquadDetail 归档/放弃、ManualCreateAgent 放弃、Inbox 全部归档 | 内部状态或受控 `error` 支持：请求抛错/返回失败时**在弹窗内显示错误 Notice 且保持打开**；busy 时禁重复提交与关闭；默认初始焦点落在「取消」按钮（防误删）；替代自绘 `.multica-delete-confirm` 包裹 div 与 `.multica-inline-confirm` 条。不接管纯业务撤销 toast（Undo Toast 保留） |
| **Popover / FloatingLayer + 定位 hook（新建底层）** | `ui/`：anchor 相对 fixed 定位（上下翻转、视口 8px 夹紧、宽度匹配或自定义）、portal、owner 标记、外部 pointerdown 关闭、Escape 只关最上层并归还焦点 | MultiSelect、ModelPicker、InboxSnoozeMenu（改为真正锚定 Popover/菜单）、后续行内更多菜单 | z-index 走 CSS 类令牌（`--multica-z-popover`），尺寸宽度策略显式 prop；Tab 行为沿用与 Modal 协调的 `focusNextModalControl`；菜单项支持方向键导航（Snooze 当前 `role="menuitem"` 但无方向键处理） |
| **FormField / TextField / TextAreaField / SearchInput（新建）+ Select 标签契约修正** | `ui/`：统一 label、hint、error（`role="alert"`、`aria-describedby`、`aria-invalid`）与控件排布、尺寸 density、compact 字号防缩放 | ManualCreateAgent 表单 label、RuntimeDetail bundle 输入（`:80`）、Agents 搜索 input（`agents-page.tsx:43`）、IssueSurface 搜索（`issue-surface.tsx:137`）、IssueRelationSelect 搜索（`issue-detail.tsx:50`）、Transcript 工具栏搜索 input（`agent-transcript-dialog.tsx:181`）、Snooze datetime input、CommentInput textarea、WorkspaceCreate 输入 | 用 `display: grid; gap` 的组件专属类（如 `multica-field`）取代 `.multica-form label` 元素选择器，避免 Select 的 label 被容器规则劫持；默认字号 14px、compact 16px；错误提示不进外边距叠加 |
| **SegmentedControl（分段选择器，新建）** | `ui/`：互斥选项切换（role group + `aria-pressed` 用于视图模式切换；或 tab 语义用于面板切换，二者 API 分开不混用） | IssueSurface 列表/看板切换（`:130-133` 裸按钮 + `:318` 特殊 CSS）、聊天面板「概览/对话」或「正序/最新在前」切换（可替代 Transcript `aria-pressed` 单按钮文案切换） | 保留 `multica-btn` 视觉族或独立 `.multica-segmented` 表面槽（浅底容器 + 激活实底块，非胶囊），支持方向键或明确 group 语义、focus-visible |
| **PageHeader / ActionBar / Section / PropertyGrid（新建布局原语）** | `ui/`：`PageHeader`（标题级别可配、副标题、badges、右侧 actions 槽）；`Section`（标题/计数/右侧操作 + 统一 stack 间距 + 分隔线开关）；`PropertyGrid`（dl/dt/dd 属性网格） | PageHeader：Agents/Runtimes/Squads/Members 四个 `multica-team-page-header` + Agent/Runtime/Squad 的 `multica-agent-detail-header`；Section：IssueDetail 的 `multica-detail-section`/`multica-description` 与 Team 的 `multica-team-section`；PropertyGrid：AgentDetail、RuntimeDetail、MemberProfileCard 三处 `.multica-property-grid` | 标题层级可传 `headingLevel`（`h1`/`h2`/`h3`）避免双 `h1`；Section 统一 `display: grid; gap` 与「无卡片边框」样式；`PropertyGrid` 保留 `multica-property-grid` 类名以兼容视觉对比度脚本 |
| **SelectableList / MasterDetailSplit（新建团队侧栏列表与分栏容器）** | `ui/`：可选中列表（保留 `.multica-team-list-row` 类与 `aria-pressed`）与主从分栏布局（宽屏侧栏+内容，窄屏前进/后退切换） | AgentsPage 侧栏、RuntimeList（`runtime-list.tsx`）、SquadsPage 侧栏三处完全同构的 `<aside className="multica-team-sidebar">...<div className="multica-team-list">...<button className="multica-team-list-row" aria-pressed>` + `.multica-team-split` | 统一选中态（浅底+字重，不靠边框）、空/加载态用 `EmptyState size="compact"`；窄屏选中后展示详情与「返回列表」按钮；保留 `.multica-team-list-row` 类兼容 e2e 脚本 |
| **Badge / StatusBadge 收敛** | `ui/`：扩展 `Badge` 或新增 `StatusBadge` 作为唯一状态胶囊渲染，配 tone 映射函数（runStatus/runtimeStatus → tone） | AgentDetail RunRows 的 `multica-status-badge[data-run-status]`（`agent-detail-page.tsx:74`）、SquadDetail 成员与负责人状态（`squad-detail-page.tsx:108,112`）、列表最新运行 `.multica-latest-run`、ExecutionLog `.multica-run-status` | 补齐/收敛 tone（neutral/success/warning/danger/info 每个都有完整背景+文字+可选弱边框令牌）；状态胶囊无框浅底、状态点可用；优先级改非胶囊标签；`data-status`/`data-run-status` 属性保留便于查询 |
| **ChatView + ChatComposer + 工具调用折叠卡（新建通用 Chat 展示组件）** | `ui/` 纯展示：接收标准化消息/轮次视图模型、运行状态、回调（onSend/onStop/onRetry/onCancelQueued 等），不直接发 Host 请求 | AgentDetail 内嵌对话区、AgentDetail「弹出对话」Modal、RuntimeDetail 内嵌对话区（绑定所选 Agent），后续可复用于其他 Agent 运行场景 | 详见 §5.3 通用 Chat 契约 |
| **AgentChatPanel（新建容器）+ chat 数据 hooks（`api/`）+ 消息投影纯函数** | `app/` + `api/`：连接 `AgentChatPanel`（选会话、加载历史、发送、权限确认弹窗、重试、取消排队、新对话）与纯展示 `ChatView`；消息投影纯函数把 runs + events 投影成气泡/工具卡模型 | 被 AgentDetail 内嵌、AgentChatDialog（Modal 版）、RuntimeDetail 内嵌三处复用 | 单一 `AgentChatPanel` 容器多处挂载，避免三份请求/权限/重试逻辑；通过 `key`（agentId+conversationId）或显式 props 隔离切换上下文 |
| **Icons.tsx 单源扩充** | `ui/`：补 `chevron-down`、`chevron-right`、`send`、`stop`、`chat`、`tool`/`terminal`、`thinking`/`brain`、`copy`、`expand`、`alert` 等 | MultiSelect/ModelPicker 下拉箭头（改用 `chevron-down`）、Chat 发送/停止/复制/展开工具输出/思考折叠、Notice 状态图标、转录展开 | 统一 20×20 viewBox、stroke 1.5、round cap/join；禁止 emoji/Unicode 充当图标；`chevron` 旧名保留别名以免破坏引用（或一次性全量替换引用并 grep 清零） |

**明确不做过度抽象的内容**：Inbox 的键盘 triage / undo 状态机、Issue 的 `StatusSelect` 业务流转与 `PriorityIcon` 业务映射、Run 时间线 SQL/计算、权限审计规则保持领域归属；它们只消费上面的视觉与容器原语。

### 5.3 通用 Chat 展示组件应具备的形态（美观且可复用）

- **视觉结构（无卡片套卡片）**：
  - 外层是一个干净的纵向 flex 容器（自身不画厚边框卡片；作为详情分区时只用一条顶分隔线或 Section 间距，作为 Modal body 时占满 `fixed` body）。
  - 顶部轻量状态栏（可选）：显示目标 Agent 名/头像缩写、Runtime/模型徽标、会话操作（新对话、最近会话 `Select`、打开弹窗/展开按钮），复用 `Badge`、`Button variant="quiet"`。
  - 消息滚动区（`flex: 1; min-height: 0; overflow-y: auto`，`role="log"` `aria-label` 本地化，活跃生成时 `aria-live` 谨慎使用避免刷屏）：内边距 `16px`（窄屏 `12px`），消息轮次纵向 `gap: 16px`。
  - 用户气泡：右对齐（或左对齐带清晰「你」标签，推荐桌面端右对齐浅 accent/active 浅底气泡、最大宽 `min(78%, 680px)`、圆角 `--multica-radius-1` 加一角 4px 可选——若坚持单一圆角族则不另造特殊圆角，统一 8px 圆角即可），正文 14px、白space pre-wrap/overflow-wrap anywhere；排队中/已取消状态在气泡下方用小字（12px muted）如实标注，不伪造已发送成功。
  - Agent 回复：左对齐无重边框块（弱底色或纯底 + 左侧 Agent 名/小图标行），Markdown 用现有 `Markdown.tsx`（外链 `noopener noreferrer`、远程图片不自动加载）；工具调用与思考过程不混进正文气泡，而是作为相邻的**紧凑折叠行/卡片**（`thinking` 默认折叠为「思考过程 · 摘要」一行，运行中显示轻量动画；`tool_use`+`tool_result` 配对成一张折叠卡，标题为工具名 + 单行脱敏摘要（复用 `traceEventSummary` 但传入本地化 `labels`），展开显示参数/结果 `<pre>` 限高内滚动与截断提示 `truncated`/`omittedBytes`）。
  - 流式与光标：生成中的文本段末尾显示小圆点/spinner（CSS 动画，尊重 `prefers-reduced-motion`），不用闪烁光标字符。
  - 轮次状态与操作：运行中显示「停止」危险/安静按钮；失败显示内联错误 Notice（脱敏 `locale.errorMessage`）+「重试」与「新会话重试（fresh）」入口；`continuity === 'fresh-fallback'` 时在该轮显示弱提示「上下文未能恢复，已开启新会话」；`providerSessionId` 或模型信息放可折叠详情而非占主视觉。
  - 自动滚动与「回到底部」：参考转录的 `following` 模式但更简洁——用户在底部阈值（如 ≤48px）内时新内容自动跟随滚到底；用户上翻后暂停跟随并浮现「回到底部」浮动按钮（`border` + `shadow-pop` 浮层样式）；切换会话时重置滚动到底部。无需对气泡做复杂绝对定位虚拟滚动（气泡高度差异大），改为限制默认加载最近 N 轮（分页「加载更早」）更稳妥。
  - Composer（底部固定输入区，不随消息滚动）：
    - 外框 1px 控件边框、圆角 `--multica-radius-1`、`background: var(--multica-input-bg)`，内部 textarea **去自身边框**（避免框套框）或单独浅底；提示文字走 placeholder。
    - 底部工具行左侧放上下文提示（如目标模型/权限模式简写或自定义 slot），右侧放发送按钮（主操作 `variant="primary"` + 发送 SVG 图标，或运行中变为「排队发送」次按钮 + 独立「停止」按钮）。
    - 键盘：`Enter` 发送、`Shift+Enter` 换行，`event.nativeEvent.isComposing`（中文/日文输入法组词中）时 Enter 绝不发送；`busy` 提交中防重复点击但允许排队时给明确状态；空文本/纯空白禁用发送。
    - 字号：默认 14px，`data-layout="compact"`（窄容器）下 textarea 与输入框 ≥16px 防移动浏览器聚焦缩放（承接既有《紧凑布局的文本输入避免聚焦缩放》）。
  - 主题与对比度：全部使用 `--multica-*` 令牌（需要用户气泡底色时新增 `--multica-chat-user-bg` 等组件令牌映射到宿主 alias/既有 soft 令牌），深浅主题即时切换不刷新，文本与气泡底对比度 ≥ 4.5:1。

---

## 6. 问题 6：团队 → 智能体与运行时详情直接对话的现状与链路断点

### 6.1 界面现状（已核实）

- **智能体详情**（`overlays/packages/views/agents/components/agent-detail-page.tsx`）：展示名称/状态、编辑/复制/归档操作、Runtime/模型/权限属性、环境变量键、当前工作与最近运行列表（`RunRows` 只是纯文本 `<li>`，连点击打开转录的按钮都没有，`:72-75`），**没有任何对话输入或发起对话入口**。
- **运行时详情**（`overlays/packages/views/runtimes/components/runtime-detail-page.tsx`）：展示可用性、协议能力、模型目录 chips、离线时的 DSH profile 安装表单与安装帮助；**不列出该 Runtime 上绑定了哪些 Agent**，也没有对话能力。
- **既有「转录」**（`agent-transcript-dialog.tsx`）：只读 trace 步骤流（搜索、正倒序、展开单步、停止、失败/取消重试），不是对话气泡界面，也没有输入框。

### 6.2 可以安全复用的既有 Host 能力（已核实）

- `runs.issue_id` 数据库列本身可空（`migrations/0001_initial.sql:247` `issue_id TEXT REFERENCES issues(id)`）；`agent_id` 为 **`TEXT NOT NULL REFERENCES agents(id)`**（`:248`）→ **每次 Run 必须绑定一个真实 Agent，Runtime 本身不能直接作为 Run 的执行主体**。
- `RunService.dispatchNow` 的 `agentId` 解析来自 `assigneeId`（`service.ts:101-123`），只在 `input.issueId && input.triggerType === 'manual'` 时校验 Issue 负责人匹配（`:95-100`），`issueId` 为 null 时跳过 Issue 检查；workdir 回退链 `agent.workdir_path ?? defaultWorkdir(...)` 在 `issueId` null 时走 `defaultWorkdir(workspaceId, null, null)`（`src/host/index.ts:77-80` 返回 DSH `workingDirectory.path` 或 null）；`assertIssueCanRun` 在 `!run.issueId` 时直接 return（`service.ts:424`）；`insertRun` 写 `issue_activities` 有 `if (input.issueId)` 守卫（`:190`）。
- `workdir.ts:165-170` 对 `issueId` null 已有分支（分支名 `multica/run/<runId>`）；`supervisor.ts:126` 对 `DSH_MULTICA_ISSUE_ID` 有 `if (current.issueId)` 守卫；五个 Provider 的 prompt 均为 `instructions + '\n\n' + input.prompt`（不强制要求 Issue）；`steer`（`service.ts:499-525`）已展示了「以前一个 Run 的 `providerSessionId` + `continuity: 'resumed'` + `retryOf` 创建后续 Run」的续跑模式；`run.cancel` 支持取消 `queued`（不调用 interrupt 直接 finalize）和活跃 Run（interrupt + 进程树清理确认）。
- `RunScheduler.claimNext` 已限制 Runtime 在线（`scheduler.ts:56-57`）、Agent 未归档（`:58-59`）、全局/Runtime/Agent 三级并发额度（`:60-63`）与 `in_place` 同目录串行锁（`:68`）。
- `withIdempotency`（`src/host/db/transaction.ts:73-87`）基于 `idempotency_keys` 表缓存成功返回值，抛出异常则随事务回滚不写入；Client `HostClientError` 暴露 `code`（`src/client/api/host-client.ts`），`AgentTranscriptDialog` 已用它处理 `in_place_confirmation_required` 确认重发（`agent-transcript-dialog.tsx:154-156`）。

### 6.3 直接对话链路的断点与陷阱（必须在本变更解决）

| 编号 | 断点与源码证据 | 后果 | 解决方向（详见 `design.md`） |
| --- | --- | --- | --- |
| D-01 | `RunService.finalize`（`service.ts:390-399`）在 `status === 'completed'` 时无条件调用 `comments.addInTransaction({ issueId: initial.issueId!, ... })`；`comment-service.ts:79-80` 查不到 issue 立即抛 `DomainError('issue_not_found')` | 无 Issue 的直接对话 Run 正常结束后，finalize 事务回滚（`status` 更新也被撤销），被 supervisor 外层 catch 当作异常再次 finalize 成 failed → **直接对话成功结果被吞成失败或卡在运行中** | `finalize` 中所有 Issue 评论回写、Issue 状态迁移与失败 Inbox 通知统一包在 `if (initial.issueId)` 内；`issueId` 非空的 Issue Run 回写行为逐字节保持不变；无 Issue Run 的结果保留在 `runs.output` 与 `run_events` |
| D-02 | `service.ts:402-409` 失败分支对 `notifyRunFailure({ issueId: initial.issueId!, ... })` 使用非空断言；`inbox/service.ts:55-56` 靠查不到 issue 返回 0 才不写脏数据 | 类型上撒谎（把 `string \| null` 强断言为 `string`）；一旦 Inbox 未来支持无 Issue 通知就会把聊天失败塞进任务收件箱 | 显式 `if (initial.issueId)` 守卫；无 Issue 对话的失败只在对话 UI 内呈现 |
| D-03 | `run.dispatch`（`run/actions.ts:25-38`）`issueId` 必填 `idSchema`、`triggerType` 写死 `'manual'`；`DispatchHookInput.issueId` 类型为 `string`（`issue/service.ts:33`）；`run.list`/`RunRepository.list`（`repository.ts:134-144`）不支持 `triggerType`/`triggerId` 过滤 | 现有 `run.dispatch` 无法发起无 Issue 对话，也无法按会话 ID 精确拉取一个对话的 Run 列表 | 不改 `run.dispatch` 的 Issue 语义以免回归；新增专用 Host action（建议 `chat.send` / `chat.history` / `chat.threads`），Run 记录 `issue_id = NULL`、`trigger_type = 'chat'`、`trigger_id = conversationId`（UUID），复用现有列**无需数据库迁移**；同步在词典补 `enum.trigger.chat`（直接对话 / Chat），否则 `enumLabel` 回退显示原始英文 `chat` |
| D-04 | `run.steer`（`service.ts:483-525`）不适合直接当聊天发送接口：<br>① 运行中 steering 被接收时只 append `{ type:'status', status:'steering_accepted' }`（`:490-493`），**用户输入的 `guidance` 文本没有写进任何 `run_events` 内容或新 Run 行**；<br>② 降级建后续 Run 时硬编码 `triggerType: 'comment'`（`:505`）；<br>③ `run.steer` action（`actions.ts:61-68`）不传 `context.requestId`，`steer()` 不用 `withIdempotency`；<br>④ 权限拦截返回 `{ accepted:false, permissionRequired }` 普通对象（`:496-498`）而非抛码 | ① 用户气泡刷新后消失、无法做稳定的用户/助手轮次对应；② 对话会话无法按类型过滤；③ 双击/网络重试产生重复对话轮次；④ 与权限确认处理模式不一致 | 直接对话采用**轮次制（每次发送 = 一个独立 Run，`prompt` 原文持久化在 `runs.prompt`）**，不把中途 steering 当默认发送方式（避免跨轮次边界混乱和文本不落库）；新 `chat.send` 用 envelope `context.requestId` 做 `withIdempotency`，权限预检在 `withIdempotency` **之前**执行并返回结构化 `{ status:'blocked', reason }`（同时落审计、不占幂等键），确认后携带授权标志重发可成功入队 |
| D-05 | 排队后续 Run 在**入队时**快照 `providerSessionId`（`service.ts:511` `providerSessionId: current.providerSessionId`、`continuity` 同步定死） | 若上一轮还在 running 时用户排入下一条消息，此时上一轮的最终 `provider_session_id` 尚未写回（或还是初始 null），下一轮入库就是 `provider_session_id = null, continuity = 'new'`，轮到它执行时**丢失全部对话上下文开新会话** | 对 `trigger_type = 'chat'` 的 Run 延迟到**调度认领时刻**（前序轮已终态）在 `claimNext` 事务内解析该会话最近一次非空 `provider_session_id`，且运行时 `capabilities.resume` 为 true 时才写入 `provider_session_id` 与 `continuity = 'resumed'`，否则记 `'new'`；续跑被拒产生 `fresh-fallback` 时 UI 明确提示 |
| D-06 | 调度器目前只检查 `retryOf` 父 Run 是否活跃（`scheduler.ts:64-66`）；而 `finalize` 的自动重试 `insertRetry`（`service.ts:416`）同样创建 `retry_of = failed.id` 的新 Run，且 `steer` 后续轮也指向同一 `retryOf` | 若用户在上轮失败后（或进行中）排了下一轮，自动重试 Run 与用户下一轮 Run 的 `retryOf` 指向同一个已终态父 Run，**两个子 Run 都会被认领并发执行、同时恢复同一 sessionId**，回复顺序与上下文错乱 | ① 对 `trigger_type = 'chat'` 关闭 `automaticRetry`（保留用户手动 `run.retry`，其 `insertRetry` 已支持 `issueId` null 与 session 续跑）；② `claimNext` 对同 `(workspace_id, trigger_type='chat', trigger_id)` 增加串行门禁：同会话存在 `dispatched/running` Run 时跳过，且只认领 `(created_at, id)` 最早的 `queued` Run |
| D-07 | `WorkdirService.record`（`workdir.ts:208`）把 `runs.workdir_path` 更新成 worktree 的 `actualPath`；`prepare`（`:132,157`）从 `run.workdirPath` 解析 `--show-toplevel`；`steer` 后续轮传 `workdirPath: current.workdirPath` | 第 1 轮 worktree 在 `stateDir/worktrees/...`；第 2 轮若照旧复制 `current.workdirPath`，会把**第 1 轮的 worktree 目录当成原仓库根**再 `git worktree add` 新分支目录，且只取 `HEAD` commit —— **第 1 轮未提交的文件修改在第 2 轮目录里全部消失**，session resume 的 `cwd` 也变了（Claude 等按 cwd 存 session 易触发 resume 拒绝） | 同一 `conversationId` 的后续轮复用会话首个 `run_workdirs` 记录的 `actual_path` 与 `branch`（校验目录仍存在且 canonical 路径合法），为当前 Run 插入自己的 `run_workdirs` 行（主键 `run_id` 不冲突，`base_commit`/`original_path` 沿用首轮基准），`workdirs.release` 只清 in-place 锁不删 worktree 所以安全；原目录被外部删除时给出明确错误与「在原目录/新工作目录重新开始」恢复指引，不静默丢修改 |
| D-08 | Bridge、拉取放大与投影重复：<br>① `supervisor.ts:119-127` 对所有 Run（包括无 Issue）都启动 bridge 并注入 socket/token（仅省略 `ISSUE_ID`），而 `bridge/service.ts:32` 对 `!run.issueId` 一律抛 `issue_scope_mismatch`；<br>② `useRunEvents` 每个调用实例各起一个 `createEventSource` outbox 轮询（`run-data.ts:80-104`）；Shell 全局已有一个 `useMulticaEvents`（`MulticaShell.tsx:85`），其 `applyEventToQueryCache` 对 `run.*` 只失效 `['runs','issues','issue','activity','team']`（`event-source.ts:103-113`）；<br>③ Provider 同时发 `message` `delta:true`（`claude-protocol.ts:241`）与 `delta:false` 完整块（`:185`），`buildSteps` 原样逐事件出步骤不合并（`build-steps.ts:67-72`） | ① 无 Issue 对话里 Agent 若尝试 bridge 评论只会报错，bridge 进程/句柄白开；② 若聊天每个气泡/轮次都调 `useRunEvents`，20 轮就是 20 个 1s outbox 轮询器 + N 个 HTTP 请求；③ 直接按事件渲染会把一句话拆成几十条气泡，或与完整块重复两遍文本 | ① `trigger_type = 'chat'` 的 Run 不启动 bridge、不注入 bridge 环境变量（回复走 Run 结果与流式事件；Issue Run bridge 完全不变）；② Chat 数据查询统一走 `['runs', workspaceId, 'chat', ...]` 前缀 queryKey 复用 Shell 全局事件源失效，配合一个批量历史 action 一次返回会话 runs 与各轮 events（有界窗口），**不新增任何 per-run 轮询器**；③ 用纯函数消息投影合并连续 `delta:true`、对 `delta:false` 做尾部去重/快照替换、按 `callId` 配对工具卡、完成时以 `run.output` 兜底空文本段 |

### 6.4 权限、确认与配置的边界（与既有规格对齐）

- 既有《权限模式与高风险启动确认》（`integrate-multica-plugin/specs/multica-agent-execution/spec.md:77`）要求：`isolated-autonomous` 需显式授权，`in_place` **每次另行确认**，授权进入 Run 审计。因此直接对话 `chat.send` 必须沿用同一规则：每次 `in_place` 轮次都需 `inPlaceAuthorized`（由 `ConfirmDialog` 确认后传入，不能「勾一次管一辈子」），`isolated-autonomous` 在未开全局 `isolatedAutonomy` 时每轮携带 `authorized` 或复用既有确认授权语义，并写 `agent_audit`。
- Runtime 离线时：建议与现有 Issue `run.dispatch` 行为一致允许入队 `queued`（调度器在 Runtime 上线前不会启动），但 Chat UI 必须显示醒目的 `runtime_unavailable` 警告 Notice 和排队气泡「Runtime 离线，等待恢复」提示，并允许用 `run.cancel` 取消排队轮；若用户希望离线直接禁发，也属于 UI 策略微调，不影响上述 Host 契约。
- Runtime 详情页对话的 Agent 目标：因 `runs.agent_id NOT NULL`，Runtime 对话必须落到一个具体 Agent：
  - Runtime 上有 ≥1 个未归档 Agent：详情页展示「该运行时上的智能体」列表（点击行可选为对话目标，提供「查看详情」跳转或选中即切换对话目标），对话区绑定当前选中的 Agent（切换时清理/隔离草稿与历史，不串会话）；默认选中第一个未归档 Agent（或本机记忆的该 Runtime 上次选择）。
  - Runtime 上没有未归档 Agent：不偷偷自动创建幽灵 Agent；显示 `EmptyState` 说明并提供「为该运行时新建智能体」按钮，打开 `ManualCreateAgentPage`（给它增加可选 `defaultRuntimeId` 预填属性）创建完成后自动选中并开启对话。
- 归档 Agent：详情页仍可查看对话历史（只读），Composer 禁用并提示已归档、提供「恢复」入口（复用 `agent.restore`），禁止向归档 Agent 发送新对话（Host `chat.send` 也需校验 `archived_at IS NULL` 拒绝）。

---

## 7. 明确不纳入本变更的事项（Non-Goals）

- 不修改 `thirdparty/multica`、不改动 `upstream/` 下任何上游镜像字节、不修改 `docs/how-to-build-a-dsh-plugin.md`。
- 不推翻已验收的「1280px 五列任务表 / ≥720px 面板五列 / 900px 任务列表与详情并排」行为基线。
- 不把 Issue 的评论/活动流替换成 Chat Run 会话（Issue 评论仍走 `issue.comment` 与 `@mention` 分派，避免破坏《Issue 结果回写与人工复核》闭环）；通用 `ChatComposer` 等原子原语可被评论输入框复用以统一视觉，但不改变评论数据协议。
- 不新增 DSH 模型工具（`multica_*` tool action enum 不加 `chat.*`），不让模型自主发起无审计对话；直接对话只通过本插件 UI → Host `/api/multica` action 触发，并在 Host 侧做权限/归属/审计校验。
- 不新增远程多机 Runtime、多人 presence、邀请成员或跨机器对话；不内嵌任何第三方重型运行时进 Electron。
- 不为对话引入新的 SQLite 表或重写迁移链（会话用既有 `runs.trigger_type`/`trigger_id` 与 `run_workdirs` 表达）；不做对话历史跨设备云同步（本地 localStorage 只记当前选中会话 ID 等非权威 UI 偏好）。
