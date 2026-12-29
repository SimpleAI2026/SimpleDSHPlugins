# Design

## Context

参见 `proposal.md` 的 Why 与三份 delta spec。当前实现的事实（已读源码）：

- `WechatArticlePlugin/src/host/storage.ts` 用 `defineDomain({ name: 'wechat_article', version: 1, tables: {}, global: draftSchema })` 持久化**唯一**一份 `ArticleDraft`；`DraftStore` 在内存缓存它，写入走 `domain.global.set`。
- `@deepseek-ai/dsh-storage-domain` 支持 `tables` + `domainTable(schema)`、`layout`、`compatibleVersions`；`@deepseek-ai/dsh-storage-json` 在同一 `single` 文档里保存 `global` 与各 table 的记录，打开时按 `descriptor.version` 与 `compatibleVersions` 接受旧版本戳，不对读到的旧数据重新盖戳。全局槽不接受 `null` 且必须整体通过 zod 校验。
- `src/client/WechatWorkbench.tsx` 中样式四项是组件 state，只由渲染 effect 读取；`saveDraftToHost` 仅在「文件 → 保存草稿」时调用且发送完整草稿（含 `expectedRevision`）。`newArticle()` 只重置本地 state。预览区固定为一个 `.wx-phone-frame`。
- 客户端 `callWx` 走宿主 HTTP 路由，返回 `{ ok, result, error, revision }`；错误码映射见 `routes.ts` 末尾。
- 仓库内此前没有归档的 `openspec/specs/`，本变更新增三项独立 capability（见 proposal）。

## Goals / Non-Goals

**Goals**

- 样式状态单一来源：内存中「当前编辑值」即时驱动预览，持久化作为同一状态的副作用，二者互不阻塞。
- 草稿库模型对 Host 与 Client 都显式：Host 拥有数据与 revision，Client 只做乐观编辑与串行提交。
- 迁移在同一 storage domain 内完成，一条旧记录 → 一条新记录，可幂等重入，任何失败保留旧文件原样。
- 设备预览是纯展示层：不进入渲染结果，不触发保存，不改变复制/导出。

**Non-Goals**

- 不引入 IndexedDB/localStorage 作为草稿真源；不引入状态管理或 UI 组件库；设备外壳用纯 CSS/SVG 手写，不加载外部图片或网络资源。
- 不改变 `renderArticleInClient` / `renderArticleOnHost` 的转换与清洗算法，只调整参数传递与调用时机。
- 不做草稿版本历史、回收站、云同步、协作、跨设备同步。

## Decisions

### D1. 存储模型：`tables.drafts` 每份草稿一条记录 + `global` 放活动指针与界面偏好

`defineDomain` 升到 `version: 2`、`compatibleVersions: [1]`、`layout: 'single'`（沿用默认 single 文档，数据量小、迁移写一次即可）：

```text
global (v2): { schemaVersion: 2, activeDraftId: string | null, ui: { previewDeviceId: string }, updatedAt: string }
             | 旧 v1 ArticleDraft（仅用于读取迁移，新写入永不再产生）
tables.drafts: id -> {
  id: string, title: string, titleMode: 'auto' | 'manual',
  markdown: string, sourcePath?: string,
  themeId: string, themeParams: { primaryColor?: string, fontSize?: number }, linkToFootnote: boolean,
  createdAt: string, updatedAt: string, revision: number
}
```

- **为什么用表而不是把整个库塞进一个 global 数组**：draft 内容可大可小；表记录逐份写入，删除与切换不重写整库；zod 校验定位到单份记录。`single` 布局下后端仍整文件原子发布，语义一致。
- **为什么全局 schema 用 union 接纳旧形状**：`compatibleVersions: [1]` 只负责版本戳被接受，记录仍要通过 schema 校验。旧 global 必须能被原样读出，才能由插件自己做数据迁移；否则 `open()` 直接 `invalid-record`，用户旧草稿就永远打不开。
- **为什么 `themeId` 保持 `string` 而非枚举**：延续现有「主题集合变化时旧草稿仍能打开」的策略；合法性在写入边界与读取展示时处理（见 `wechat-article-style-settings` 的未知主题场景）。
- **为什么样式按草稿保存，而不是一份全局样式**：用户对每篇文章的主题预期不同；切换回历史草稿应看到它自己的样式。全局只记 `ui.previewDeviceId`。「新草稿继承当前样式」由 Client 新建时复制源草稿样式完成，Host 不维护额外「最近样式」字段（避免第三处真源）。没有任何活动草稿时，新草稿使用 `config.defaultTheme` 与主题默认字号。

### D2. 迁移：在 `DraftStore.open()` 内一次性、幂等地完成

1. `open()` 成功后检查 `domain.global.get()`：若是不带 `schemaVersion: 2` 的旧草稿形状，则生成固定 ID（如 `legacy-1`）的草稿记录，`revision`/`updatedAt` 沿用旧值、标题按自动规则从 markdown 提取。
2. 先 `table('drafts').put(id, record)`，再 `global.set({ schemaVersion: 2, activeDraftId: id, ui: { previewDeviceId: 'auto' }, updatedAt })`。
3. 两步都成功后 `open()` 才能 resolve 给业务读取；第二步失败时记录错误并使本次 `open()` 失败（上抛 `STORAGE_UNAVAILABLE`）。旧 global 未被替换，下次打开重新执行第 1 步，第 2 步的 `put` 以同一 id 覆盖同一值，因此可重入且不产生副本。
4. 若旧值既不是 v2 也不是合法旧草稿（例如损坏），`open()` 失败并保留原文件，不写任何数据。
5. 不删除旧字段、不写第三处备份文件；一旦 global 被替换为 v2，迁移即视为完成。

顺序「先表后指针」保证任何中断点都不会出现「活动指针指向不存在的草稿」的可持久化状态（未完成迁移时旧数据也仍可直接由 v3 逻辑识别）。

### D3. Host 契约：草稿库 action 与补丁式保存

`CONTRACT_VERSION` 升至 2；旧的 `draft.get` / `draft.save` 仍保留，语义改为作用在活动草稿上（`draft.get` 无活动草稿时返回空库状态而不是伪造示例稿），`draft.save` 成为补丁式保存的子集，避免新旧客户端同时存在时行为分叉。新增：

| action | 请求 | 结果 |
| --- | --- | --- |
| `draft.list` | `{}` | `{ drafts: DraftSummary[], activeDraftId, ui }`（Summary 不含 markdown） |
| `draft.create` | `{ style?, title? }` | 新 `ArticleDraft` | 
| `draft.get` | `{ id? }`（省略 = 活动） | `ArticleDraft` |
| `draft.save` | `{ id?, expectedRevision, patch: { markdown?, title?, titleMode?, sourcePath?, themeId?, themeParams?, linkToFootnote? } }` | 保存后的 `ArticleDraft` |
| `draft.rename` | `{ id, expectedRevision, title }` | 保存后的 `ArticleDraft` |
| `draft.delete` | `{ id, expectedRevision }` | `{ drafts: DraftSummary[], activeDraftId }` |
| `draft.setActive` | `{ id }` | `{ activeDraftId }` |
| `prefs.save` | `{ previewDeviceId }` | `{ ui }` |
| `file.open` | 现有 `{ path }`；可选 `{ targetDraftId?, bindMode }` | 现有结果 + 绑定到的 `draftId` |

- **补丁式而非整份保存**：当前桌面两个 effect 若各发整份草稿，内容保存与样式保存会互相用旧快照覆盖。补丁让 Client 只有「有改动的字段」进入每次写入，Host 在同一个写链槽位里合并到最新记录。
- **删除用 expectedRevision**：删除也是一次带版本检查的写；与并发保存竞争时只有一个成功，另一个得到 `DRAFT_CONFLICT`（详见 D5 的错误形状）。
- **未知主题在读取时处理**：`draft.get/list` 原样返回存储的 `themeId`，不悄悄改写；由 Client 判定是否当前可选并提示（满足 spec 中「不静默替换存储」）。
- `draft.save` 保留对 `markdown` 的 `maxSourceBytes` 校验，超限返回 `SOURCE_TOO_LARGE`，不截断不落盘。

### D4. 客户端草稿库与自动保存：单一序列化保存队列

新增 `src/client/draft-store.ts`（hook 或 reducer + 队列），持有：`summaries`、`activeDraft`（内存中的 markdown/title/style/revision）、`saveState: 'idle' | 'saving' | 'saved' | 'error' | 'conflict'`、`pendingSave`。

- **编辑**：`textarea` 与样式控件先改内存（`activeDraft`），再标记对应领域脏（`dirtyFields: Set`）并按 400ms（样式）/ 700ms（正文）防抖请求一次 flush；渲染 effect 只读内存状态，因此预览不等保存。
- **flush 串行化**：同一时刻至多一个 `draft.save` 在途；在途期间的再次修改只累加 `dirtyFields` 与最新值，待响应回来后若仍有脏字段立即合并成下一次 `patch`。`expectedRevision` 始终取最近一次成功响应的 revision。这样两个 effect 永远不会并发提交，也不会用旧 revision 互相打架。
- **切换/新建/删除前**：`await flush()`；失败则弹出 app 内对话框（libs/ui/dialog）给出重试/取消，不执行后续动作。新建由 Host `draft.create` 创建空记录（继承当前样式），Client 切活动指针后清空编辑态。
- **恢复**：面板挂载时 `draft.list` + `draft.get(activeDraftId)` 一次取回；列表包含全部草稿。活动指针为空且列表非空时由 Host 侧或 Client 回落到最近更新项，并顺手修正指针。
- **标题**：`titleMode: 'auto'` 时标题由 Client 从 markdown 派生并随保存写入（Host 不解析 markdown 标题，保持存储层简单）；手动重命名发送 `titleMode: 'manual'`，之后派生态不再覆盖。
- **删除**：确认对话框后 `draft.delete`；成功后用服务端返回的列表与活动指针刷新，不额外猜测。

### D5. 冲突与错误

复用 `WxError` 与 HTTP 409 映射。`DRAFT_CONFLICT` 的 `details` 附带 `currentDraft`（服务端最新），删除后用 `NOT_FOUND`。Client 收到冲突时：不重试覆盖，进入 `conflict` 状态，保留本地内存内容，并通过可关闭的应用内对话框提供：「重新加载服务端版本（丢弃本地改动需二次确认）」「另存为新草稿」（`draft.create` + 携带本地内容保存）。保存失败（非冲突）保持 `error` 与重试按钮。

### D6. 样式即时预览：让「内存值 → 预览」成为唯一路径

- 渲染入口继续是 `renderArticleInClient`，但调用改为从 `activeDraft` 构造 `ArticleSource`；effect 依赖 `[markdown, themeId, primaryColor, fontSize, linkToFootnote, sourcePath]`，保留 150–200ms 防抖与 generation + AbortController 防迟到结果。
- 实施时先写一个回归测试复现「修改主题参数后渲染结果必须变化」：对 `getResolvedThemeBundle(themeId, params)` 与 `renderArticleInClient` 用 stub 的同源文章断言产出 HTML 含新主色/字号，检查 `resolveThemeCss` 中 `#wenyan` 覆盖规则是否真正落到 `.wx-phone-frame` 内的最终 HTML。已发现的疑点：`resolveThemeCss` 以 `#wenyan` 选择器追加参数覆盖，而 `renderArticleInClient` 最终只取 `finalContainer.innerHTML`（不含 `id="wenyan"` 的外层）；若 `applyStylesWithResolvedCss` 未把这些规则内联，主色/字号覆盖就会只对部分主题失效。设计选择是**修正覆盖规则的作用域/内联方式，使参数在预览与导出中同样生效**，而不是在预览容器额外套 CSS 选择器（那会让复制结果与预览不一致）。
- 主题切换：保留「切到新主题时主色回落到该主题默认色」的现有交互，但这一步与主题修改在同一次内存更新中完成，并进入同一个保存队列；不支持的参数按主题声明禁用。
- 样式保存只发送 `{ themeId, themeParams, linkToFootnote }` 补丁，不携带 markdown，杜绝旧快照覆盖正文。
- 面板增加保存状态指示（`保存中… / 已保存 / 保存失败·重试`），复用现有 `.wx-rendering` 样式语言；不再依赖「保存草稿」菜单项（该菜单项移除或仅作为显式 flush，文案改为「立即保存」）。

### D7. 设备目录与设备外壳渲染

数据放在 `src/shared/devices.ts`（Host/Client 均可引用；Host 不校验，Client 使用）：

```text
type PreviewDevice = {
  id: string; label: string;
  group: 'responsive' | 'mobile' | 'foldable' | 'tablet-desktop' | 'smart-display' | 'pc';
  width?: number; height?: number;   // CSS 逻辑像素；responsive 无
  frame: 'none' | 'phone' | 'tablet' | 'surface' | 'smart-display' | 'desktop-window';
  chrome?: { island?: boolean; homeIndicator?: boolean };
}
```

预置（参考值集中在数据文件，实施时按公开规格校准；测试只断言分组、ID 唯一、宽度有序关系，不锁死具体数字）：

| 分组 | 设备 | 参考逻辑视口 | 外壳 |
| --- | --- | --- | --- |
| 自适应 | 自适应 `auto` | 无 | 无 |
| 移动设备 | iPhone SE 375×667 · iPhone 16 393×852 · iPhone 16 Pro Max 440×956 · Pixel 9 412×923 · Pixel 9 Pro 427×960 · Pixel 10 412×923 · Samsung Galaxy A55 384×854 | 见左 | phone（圆角、窄边框；新款带灵动岛/挖孔） |
| 可折叠设备 | Pixel 9 Pro Fold 412×892（折叠外屏）· Galaxy Z Fold 6 412×904（折叠外屏） | 见左 | phone（折叠提示以较方正的圆角区分） |
| 平板电脑和桌面设备 | iPad Mini 744×1133 · iPad Pro 13 1032×1376 · Surface Pro 10 1368×912 | 见左 | tablet / surface（较宽边框、无开孔） |
| 智能显示屏 | Nest Hub Max 1024×600 | 见左 | smart-display（宽扁边框） |
| PC | 宽屏 `pc-wide` 1440×900 · 窄屏 `pc-narrow` 1024×768 | 见左 | desktop-window（简洁窗口外框） |

渲染结构（新增 `PreviewStage` 组件）：

```text
.wx-stage (flex column, overflow:auto)
  .wx-preview-fit (measured available width/height via ResizeObserver)
    .wx-device[data-kind] (transform: scale(s); width/height = frame dims incl. bezel)
      .wx-device-screen (width=device.width, height=device.height, overflow-y:auto)
        article HTML (dangerouslySetInnerHTML)  ← 排版宽度 = device.width
```

- 缩放 `s = min(1, availW / frameW, availH / frameH)`，只缩不放；外层 fit 容器按 `frameW*s × frameH*s` 占位，避免灰边与滚动条抖动。文章布局宽度不受 transform 影响。
- `.wx-device` 之外不承担任何文章样式；文章 CSS 隔离沿用当前 `.wx-phone-frame` 的白底与 `color-scheme: light`（DSH 深色不侵入）。
- 自适应模式：不渲染 `.wx-device`，文章直接放在可用宽度的白底容器中，随 ResizeObserver 宽度变化重排。
- 设备选择器：工具栏或预览头部一个带分组标题的弹出列表（类似截图的分组 + 选中态），键盘可操作；选项切换只改 `ui.previewDeviceId`（并 `prefs.save` 防抖），**不进入草稿 patch**，也不重建 `RenderedArticle`——文章 HTML 与设备无关，只有外壳与视口宽度变化。
- 诊断与图表资产区继续渲染在 `.wx-stage` 内、`.wx-device` 之后。
- 复制/导出继续使用 `rendered.html` / `rendered.documentHtml`，从 DOM 提取纯文本的 `previewElRef` 改指向文章内容根节点，不指向含外壳的节点。

### D8. 预览设备偏好的持久化

`global.ui.previewDeviceId` 由 `prefs.save` 写入；写入防抖 300ms，失败仅 toast 提示，不影响草稿有效性与保存状态。读取时若 ID 不在当前目录或不是字符串，回落 `auto`，不回写（下次用户选择时再覆盖）。

### D9. 设备选择器/预览组件拆分与测试边界

- `src/client/draft-store.ts`（纯状态机可单测，不依赖 React DOM）
- `src/client/PreviewStage.tsx`（设备列表来自 `src/shared/devices.ts`，缩放函数 `computeFitScale(avail, frame)` 导出为纯函数便于测试）
- `src/client/WechatWorkbench.tsx` 只做组装。
- 测试分层：host 测试扩展 `test/boot.test.mjs` / `test/wechat-article.test.mjs` 的真实 storage 域（临时目录）；Client 纯函数（`computeFitScale`、标题派生、设备目录结构、patch 合并队列）进 `test/` 直接用 node:test 跑；DOM 整机预览用现有 libs-ui 测试里已有的 react-dom 测试手段或最小 DOM stub，按现有测试风格即可。

## Risks / Trade-offs

- [旧数据在 `compatibleVersions` 读取后仍用 v2 schema 校验 global，union 设计出错会直接打不开存储] → 先写迁移测试：构造真实 v1 单草稿 JSON 文件，用真实 `storageDomain` 打开断言迁移结果；schema 对未知多余字段不禁止（zod 默认 strip），对关键字段严格。
- [自动保存引入频繁写入与 revision 抖动] → 单飞队列合并脏字段；防抖窗口内只提交一次；写后更新 revision；测试并发保存只成功一次。
- [设备外壳缩小后文字过小] → 只缩不放，提供「自适应」与 PC 模式；缩放仅用于整机完整可见，屏幕内仍可滚动。
- [存储体积随草稿增多] → 每份草稿独立记录，列表只传 Summary；首版不设数量上限，后续需要再引入归档/清理（不在本变更）。
- [新增 action 使旧 Client 与新 Host 不兼容] → Client 与 Host 同包发布；`CONTRACT_VERSION` 升级后旧 Client 请求会被 `INVALID_INPUT` 拒绝，需在发布说明写明插件版本需整体升级。
- [预览根因判断偏差] → 若实施发现「主色/字号不生效」另有原因（如 `applyStylesWithResolvedCss` 内部缓存），以回归测试锁定可观察结果为准，不固守某个内部修法。

## Migration Plan

1. 发布包含 v2 域定义的插件版本（同一提交内 bump MINOR 并重建 `lib/`）。
2. 用户首次打开面板：`open()` 读取 v1 文件（被 `compatibleVersions: [1]` 接受），执行 D2 迁移，原子写入 v2。
3. 回滚策略：回滚到旧插件版本时，旧代码以 `version: 1` 打开已被写成 v2 戳的文件会得到版本不匹配而无法读取——这是不可自动回退的。发布说明中提示备份/不要在同版本间频繁回退；首版不设计双写兼容。

## Verification Notes

- Host：`openspec` 之外，用 `npm run verify`（typecheck、check:build、check:bundle、test）验证。
- 手工验收必须在真实 DSH 中完成：改样式看预览与重开恢复、切各设备外观、新建后列表保留旧稿、重启 DSH 恢复活动草稿与设备。`openspec validate --strict` 通过不等于验收通过。
