# Design

## 目录与 bundle

bundle 形态、面板注册、`/api/knowledge-notes` 单一路由与现有一致，不新增 DSH API、运行时依赖或 Host 服务注入。纯本地文件功能，无外部服务。

| 位置 | 内容 |
| --- | --- |
| `libs/graph/` | `layout.ts`（Barnes-Hut 力导布局，纯函数，可单测）、`GraphView.tsx`（canvas 绘制与指针交互）。只依赖 React |
| `libs/markdown/` | 纯解析器（输出块/行内节点与源行号）+ `Markdown.tsx`；双链、代码块、图片经回调注入。不产生 `innerHTML` |
| `libs/ui/` 新文件 | 树、列表弹窗、分隔条、深浅主题与界面偏好 hook |
| 插件 `src/client/` | 现 `KnowledgeWorkbench.tsx`（约 780 行）拆为：保存/冲突状态机 hook、侧栏各页、编辑器、右栏、图谱页 |

只新增 `libs/` 文件；`icons.tsx` 等被其他插件使用的文件不改，专用图标放插件内。

## Host

- `graph.get` → `{ nodes: [{ id, title, kind: 'note'|'missing', folder, tags }], edges: [{ source, target }] }`，由现有索引生成；歧义链接不成边。标签节点与局部图谱在 Client 从该结果推导。
- `folder.create`：经 `VaultFs` 现有路径校验，拒绝越界与符号链接。
- 移动复用现有 `note.rename`。
- `index.refresh` 兼作对账：内容无变化时不递增 revision，使轮询与图谱稳定。
- `preference` 增加可选的 `bookmarksByVault`；旧数据缺省为空。
- 智能体工具面与审批策略不变。

## 长任务与取消

索引构建沿用现有 `AbortSignal`。布局在 `requestAnimationFrame` 中分帧迭代，收敛即停，卸载时取消。全库节点超过 3000 时默认隐藏孤立节点并提示。

## 配置

不新增配置项；`autoSaveDelayMs`、`pollIntervalMs` 保持现值。界面宽度、折叠状态、图谱开关存 `localStorage`。

## 验收

1. 单测：布局收敛且无 NaN、解析器（含恶意输入）、`graph.get`、`folder.create` 边界、无变化刷新不增 revision。
2. `npm run verify` 通过；其他插件 `check:build` 仍通过。
3. 在隔离宿主里实际操作图谱、补全、拖宽、深浅主题、窄面板并截图。桌面 App 走查留给用户。
