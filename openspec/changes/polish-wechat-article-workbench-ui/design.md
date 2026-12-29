# Design

## Context

见 `proposal.md`。相关现状：

- `libs/ui/dialog.tsx` 的 `Modal` 挂到 `document.body`，自带焦点管理、Escape、遮罩关闭，但没有 `className` 或尺寸参数。`KnowledgeNotesPlugin` 也使用它。
- `libs/ui/popover.tsx` 只有本插件使用；浮层是锚点内的 `position: absolute`，在 `.wx-draft-list`（`overflow-y: auto`）里会被裁掉，且没有方向键支持。
- `PreviewStage.tsx` 中灵动岛与手势条绝对定位在屏幕上方，正文内边距只有 16px，实际重叠。
- 渲染入口 `renderArticleInClient` 目前只服务于当前草稿的预览。

## Goals / Non-Goals

**Goals:** 弹窗与菜单复用 `libs`；其他插件的构建产物不变；不升存储版本。

**Non-Goals:** 不重做整体工具栏与编辑器；不引入 UI 库或图片素材。

## Decisions

### D1. 样式弹窗：直接用 `Modal`，不改 `libs/ui/dialog.tsx`

内容抽到 `StyleDialog.tsx`：主题用单选卡片（名称、默认色条、说明），字号用 `libs` 的 `SegmentedControl`，主色为大色块取色器加十六进制值，脚注用现有开关；页脚左侧为保存状态与重试，右侧「完成」。

居中（水平与垂直）与浅遮罩只在插件样式里写：`.dshx-backdrop:has(.wx-style-dialog)`。备选是给 `Modal` 加 `className`，但会改变 `KnowledgeNotesPlugin` 的产物并连带升版本，收益很小。弹窗曾考虑靠左让出预览，按用户要求改为居中；代价是「仅预览」模式或较窄窗口下会挡住部分预览。

`Modal` 挂在 `.wx-root` 之外，弹窗内样式不能依赖 `.wx-root` 前缀。

### D2. 扩展 `Popover` 而不是另写菜单

`libs/ui/popover.tsx` 改为把浮层经 portal 挂到 `body`（带 `data-dshx` 作用域），`position: fixed`，按触发按钮位置计算，空间不足时向上翻转，并按可用高度设 `max-height`。点击外部的判断同时包含锚点与浮层节点；滚动或窗口尺寸变化时关闭。`role="menu"` 与 `listbox` 支持上下方向键、Home、End。草稿菜单与设备选择器共用。

备选是沿用 `position: fixed` 但不用 portal：DSH 外层若有 `transform` 或 `backdrop-filter`，定位会偏，故不采用。位置计算写成纯函数以便单测。

### D3. 草稿操作按 id 取内容，渲染串行化

`DraftSession` 增加 `resolveDraft(id)`：当前草稿返回内存值，其他草稿经 `draft.get` 读取，不调用 `draft.setActive`。复制、另存、导出的处理函数统一接收 `ArticleDraft`。

富文本、HTML、导出需要渲染结果：当前草稿且预览已完成时复用，否则按需调用 `renderArticleInClient`。Mermaid 使用全局实例，预览与按需渲染经同一个插件内队列串行执行。

复制非当前草稿要等异步渲染，为保留用户手势，`ClipboardItem` 的值传 `Promise<Blob>`，在点击处理中同步调用 `clipboard.write`。此行为需在真实 DSH 中确认；失败时提示「切换到该草稿后再复制」。

### D4. 源文件版本与最近样式：可选字段

- 草稿记录增加 `sourceVersion?: string`。`file.open` 新建、选择「读取磁盘」、`file.save`、`file.saveAs` 成功后由 Host 写入；`sourcePath` 清空或改变且未给版本时清除。选择「继续编辑草稿」时，已有版本的草稿不更新版本，磁盘在此期间的修改仍会被判为冲突；没有版本的旧草稿记录当前磁盘版本，否则它永远无法写回。
- `file.save`、`file.saveAs` 增加可选 `draftId`，写盘成功后更新该草稿的路径与版本并返回草稿。版本是元数据，写入不递增 revision，避免其他窗口的正文保存被误判冲突。
- 全局记录增加 `lastStyle?: DraftStyle`，在草稿样式保存成功后更新，`createDraft` 的取值顺序为：显式样式 → 当前草稿 → `lastStyle` → 配置默认。`lastStyle` 写入失败只记日志，不让样式保存失败。

两个字段都是可选的，`globalV2Schema` 与草稿 schema 向后兼容，存储版本保持 2。降级到 0.3.0 时字段会被忽略。

### D5. 设备外观用纯 CSS

`devices.ts` 为每台设备给出外观类型与安全区尺寸，`getFrameDimensions` 按四边边框和附加部件（侧键、底座）计算外接尺寸。屏幕改为纵向三段：状态栏、滚动区、手势条区。经典手机与平板只有状态栏；桌面与 PC 没有安全区。状态栏时间固定为 9:41。设备类型图标在插件内定义，不改 `libs/ui/icons.tsx`。

### D6. 文件夹选择用宿主 `directoryPicker`

该服务只能选文件夹（native 型为系统对话框 `pick`，browse 型为 `list`），没有文件选择能力，因此打开流程是「选文件夹 → 插件列出其中的 Markdown → 点选」。Host 用 `ctx.get('directoryPicker')` 按需读取，不声明为启动依赖；列文件只看一层，跳过隐藏文件与符号链接，最多 200 个。浏览器的 `<input type="file">` 拿不到真实路径，无法写回原文件，故不采用。没有任何选择器时退回输入文件夹路径。

## Risks / Trade-offs

- [`:has()` 依赖 Chromium 版本] → DSH 为 Electron；不支持时退化为 `Modal` 默认位置（顶部偏中），功能不受影响。
- [安全区使手机可视正文变矮] → 与实机一致，属预期。
- [改 `libs` 影响使用方] → 实施时核对其他插件 `check:build`，产物应无变化。
- [重启 DSH 后，带本地相对图片的草稿要重新打开文件才能授权读图] → 既有行为，本变更不改；按需渲染时沿用同样的诊断提示。
