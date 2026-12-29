# 验证记录

记录时间：2026-12-29（Asia/Shanghai）。用户确认「确认按 OpenSpec 开始实现到 libs/graph/」后实施。

## 提案阶段检查

| 检查项 | 状态 |
| --- | --- |
| `openspec validate add-libs-force-graph-adapter --strict` | 提案阶段已通过 |
| 提案阶段只新增 `openspec/changes/add-libs-force-graph-adapter/`，未改动 `libs/` 和任何插件 | 已核对 |
| `docs/how-to-build-a-dsh-plugin.md` 的 SHA-256 仍为 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded` | 已核对 |
| 未提交、未推送、未归档 | 已遵守 |

## 1.1 实施前状态

- 仓库 HEAD：`2ce4986`。工作区已有大量未提交改动，包括未跟踪的 `libs/`。
- 实施前在仓库外临时目录记录了 `libs/`、各插件目录和 `thirdparty/`（不含 `node_modules`、`.git`）每个文件的 SHA-256，共 291,696 个文件。
- 实施前清单汇总（目录、文件数、清单哈希前 16 位）：

| 目录 | 文件数 | 清单哈希 |
| --- | --- | --- |
| `libs/` | 45 | `a6bffd814ca2d8cd` |
| `KnowledgeNotesPlugin/` | 44 | `96ba91dbb303d917` |
| `MulticaPlugin/` | 156,980 | `7695eb0372c8ccd1` |
| `MyCreatorPlugin/` | 1,883 | `439d0d86fc9cbafd` |
| `Star500Plugin/` | 52 | `c7faaede32416895` |
| `WechatArticlePlugin/` | 53 | `55d944ab658c5d39` |
| `thirdparty/` | 132,637 | `eb07ee9abc86ee9f` |

- 现有图谱文件实施前 SHA-256：
  - `libs/graph/GraphView.tsx`：`8daaca980a5a3e84e08f503ffd057a54b1fca7f764c4c6b6f8ac4e92e11069aa`
  - `libs/graph/layout.ts`：`350ffa5fbbe137a9caa04b05664b5a7a368f22e42259af5148b7db3877a426dc`
  - `libs/graph/graph.css`：`639c5eaea5026d96043fe20da993969c694851a1c221b47db2363086016589f4`
  - `libs/graph/styles.ts`：`137fe4705057e9c9a1847137b1f15fa8a0341af58fb77dc6942f771f9a37f61f`
- 五个插件实施前 `npm run check:build` 全部通过。

## 1.2 force-graph 1.52.1 行为复核

在仓库外临时目录执行 `npm i force-graph@1.52.1`，阅读源码并在无头 Chrome 中运行：

- 引擎会原地改写节点和连线：节点被写入坐标和 `__indexColor`，连线的 `source` / `target` 变为节点对象。与 research.md 一致。
- `_destructor()` 只暂停动画并清空数据，不移除 `.force-graph-container`。与 research.md 一致。
- 加载时向 `document.head` 注入 `.force-graph-container` 和 `.float-tooltip-kap` 两段全局样式。与 research.md 一致。
- 实现中据此补充的细节：
  - `ForceGraphInstance` 的 `zoom`、`centerAt` 同样声明为可选，方法返回值放宽为 `unknown`。样式访问器（如 `nodeCanvasObjectMode`）传函数，避免字符串被当作属性名。
  - 补充了若干可选方法：`onEngineTick`（布局期间自动适应窗口）、`onNodeDrag`、`linkPointerAreaPaint`（连线不抢占空白点击）、`nodeAutoColorBy`（关闭自动着色）、`d3Force` 和 `d3AlphaMin`（调整间距并让布局适时停止）。
  - 关闭引擎悬浮提示，标签只画在画布上。
  - 超过 80% 的节点已有位置时，增量更新把迭代次数限制在 60 次以内。

## 4.1 类型检查

- 在仓库外 `/tmp/fg-verify/tsconfig.json` 使用 KnowledgeNotesPlugin 已有的 TypeScript 5.9.3 和 `@types/react` 19，以 `strict` 对 `libs/graph/` 执行 `tsc --noEmit`，通过。检查时 KnowledgeNotesPlugin 和仓库中均未安装 `force-graph`。
- 另在安装了 `force-graph` 1.52.1 的仓库外临时目录中，确认 `(el) => new ForceGraph(el)` 可直接作为 `ForceGraphFactory` 和 `createForceGraph` 属性，类型检查通过。

## 4.2 单元测试

在仓库外临时目录用 esbuild 打包后执行 `node --test test.mjs`（React 19 + jsdom + 模拟引擎）。10 项全部通过：

1. 数据克隆、无效边和自环过滤、不修改冻结的输入
2. 组件不改写调用方数据，过滤无效边，同步画布尺寸
3. 增量更新按 id 保留坐标、速度和固定坐标
4. 只改标题或颜色时重绘，不重设 `graphData`、不重启布局
5. `pinOnDrag` 固定，双击节点和「取消固定」按钮释放
6. `createForceGraph` 缺失、非函数、抛出异常、返回无效实例时显示纯文本错误；空状态
7. 更换工厂和卸载时依次调用 `pauseAnimation()`、`_destructor()` 并清空挂载元素
8. 点击选择、悬停高亮、背景点击、方向箭头、颜色覆盖、标签模式、`cooldownTicks`、键盘、`insetLeft`、`compact`
9. 减少动态效果；切换深色主题只更新颜色
10. `forceGraphCss('demo')` 全部规则位于 `:where([data-dshx="demo"])` 内且无 `__SCOPE__`；`styles.ts` 原内容原样保留；`index.ts` 导出完整；无第三方依赖、组件不导入 CSS

在本机仓库外临时目录分别加载实施前和当前的 `styles.ts`，`graphCss('knowledge-notes')` 输出逐字节相同，SHA-256 为 `4cbd01d9acfd8ed21970d6d755a053ea6e1c8bd7d7315afe16f003d850d6c7b0`。

## 4.3 打包检查

在仓库外 `/tmp/fg-verify/bundle.mjs` 使用 KnowledgeNotesPlugin 已有的 esbuild 0.25.1 打包 `libs/graph/index.ts`：

- 外部依赖只有 `react`、`react/jsx-runtime`。
- 输入文件全部来自 `libs/`，产物不含 `force-graph` 代码。
- 压缩后 24,665 字节，gzip 9,286 字节；其中 `ForceGraphView` 单独打包压缩后 12,726 字节。

## 4.4 真实 force-graph 1.52.1 浏览器验证

在仓库外临时页面中，用 Playwright 驱动无头 Chrome（960×640），通过 `(el) => new ForceGraph(el)` 渲染 24 个节点的样例。控制台错误和页面异常为 0。

| 检查项 | 结果 |
| --- | --- |
| 渲染与初始适应窗口 | 全部节点位于可视区内 |
| 调用方数据 | 节点未出现坐标字段，边的端点仍是 id |
| 悬停高亮 | 触发 `onNodeHover`，无关节点像素不透明度由 255 降至 49；移开后恢复 |
| 点击 | 点击节点触发 `onSelect`，点击空白触发 `onBackgroundClick` |
| 缩放按钮 | 放大后为原来的 1.3 倍，适应窗口恢复原缩放 |
| 滚轮与键盘 | 滚轮缩放、方向键平移 40 像素、`+` 放大、`0` 适应窗口均有效 |
| 手动平移 | 布局进行中手动平移后，视图不再被自动适应窗口覆盖 |
| `insetLeft` | 传入 320 后，最左节点位于 x≈379 |
| 深浅主题 | 节点颜色由 `rgb(98,98,106)` 变为 `rgb(160,160,170)`，节点位置不变，引擎实例未重建 |
| `directed` | 画布出现指向目标节点的箭头 |
| `pinOnDrag` | 拖动后 `fx`、`fy` 固定；双击该节点或点击「取消固定」后释放 |
| 增量更新 | 新增一个节点后 50ms 内已有节点只移动约 5.6，固定节点坐标保持 |
| `compact` | 不显示缩放按钮，画布随容器改为 280 宽 |
| 空数据与错误 | 显示「暂无图谱数据」和「图谱引擎不可用：创建失败」 |
| `prefers-reduced-motion` | `warmupTicks` 为 200、`cooldownTicks` 为 0，布局立即完成，缩放无动画 |
| 卸载 | 挂载元素清空，页面无残留 canvas，之后 300ms 内动画帧回调为 0 |

同时截取了浅色、深色、悬停、方向箭头、固定、`insetLeft`、`compact` 画面，并与同一数据的 `GraphView` 对比，视觉规则一致。

## 4.5 范围检查

- 五个插件 `npm run check:build` 再次全部通过。
- 本期新增 `libs/graph/force-graph-types.ts`、`force-graph-data.ts`、`ForceGraphView.tsx`、`force-graph.css`、`index.ts`、`README.md`；在 `libs/graph/styles.ts` 末尾追加 `forceGraphCss`，更新 `libs/README.md` 的 `graph/` 一行。
- `GraphView.tsx`、`layout.ts`、`graph.css` 哈希不变。
- `KnowledgeNotesPlugin`、`MyCreatorPlugin`、`Star500Plugin`、`WechatArticlePlugin`、`thirdparty/` 的文件前后完全一致。
- 实施期间 `MulticaPlugin` 有几处 README、源码和产物被其他操作修改，忽略目录 `MulticaPlugin/.cache` 也有变动。这些修改不是本变更所做，均予保留。`MulticaPlugin` 不引用 `libs/graph/`。

## 4.6 OpenSpec 与受保护文件

- `openspec validate add-libs-force-graph-adapter --strict` 通过：`Change 'add-libs-force-graph-adapter' is valid`。
- `docs/how-to-build-a-dsh-plugin.md` SHA-256 仍为 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded`。
- 未提交、未推送、未归档。

## 未覆盖

- 本期不接入任何插件，因此不在 DSH 桌面端插件面板中验收。插件接入由用户之后自己完成。
