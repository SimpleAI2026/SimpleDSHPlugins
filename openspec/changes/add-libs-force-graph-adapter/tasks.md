# Tasks

用户已于 2026-12-29 确认「确认按 OpenSpec 开始实现到 libs/graph/」，批准本期实施。验证记录见 [verification.md](./verification.md)。

本期不接入、不修改 KnowledgeNotesPlugin 或其他插件，包括其源码、测试、文档、构建产物、依赖和版本。

## 1. 实施前核对

- [x] 1.1 （待用户批准后实施）确认用户已批准本期实施；检查 `git status`，记录 `libs/` 和各插件目录的文件校验值，保留现有未提交改动；将记录写入本变更目录。
- [x] 1.2 （待用户批准后实施）在仓库外临时目录安装 `force-graph@1.52.1`，复核 research.md 第 4 节记录的行为（数据原地修改、`_destructor()` 不移除 DOM、全局样式注入），如有差异先更新设计。

## 2. 适配层实现

- [x] 2.1 （待用户批准后实施）新增 `libs/graph/force-graph-types.ts`，声明 `ForceGraphFactory`、`ForceGraphInstance` 和数据对象类型；确认文件中没有导入 `force-graph`。
- [x] 2.2 （待用户批准后实施）新增 `libs/graph/force-graph-data.ts`，实现数据克隆、无效边过滤、连接数与邻居计算、签名判断和按 id 保留位置与固定状态；用临时目录中的单元测试验证不修改输入、无效边、位置保留和签名判断。
- [x] 2.3 （待用户批准后实施）新增 `libs/graph/ForceGraphView.tsx`，实现引擎创建与销毁、属性同步、自定义绘制、悬停高亮、主题取色、缩放按钮与 `insetLeft`、键盘操作、减少动态效果、方向箭头、拖动后固定与取消固定、空状态和错误兜底；用模拟引擎在临时目录中测试这些行为。
- [x] 2.4 （待用户批准后实施）新增 `libs/graph/force-graph.css`，在 `libs/graph/styles.ts` 末尾新增独立导出 `forceGraphCss(scope)`；验证所有规则位于 `:where([data-dshx="__SCOPE__"])` 内，且 `graphCss(scope)` 的输出与实施前一致。
- [x] 2.5 （待用户批准后实施）新增 `libs/graph/index.ts`，导出 `GraphView`、其类型、`layout.ts`、`graphCss`、`ForceGraphView`、其类型和 `forceGraphCss`；确认现有按文件路径的导入仍然可用。

## 3. 文档

- [x] 3.1 （待用户批准后实施）新增 `libs/graph/README.md`：引入方式、安装并传入 `force-graph` 的示例、`forceGraphCss(scope)` 注入、属性表、与 `GraphView` 的差异、全局样式注意事项、参考项目（force-graph，以及 Foam、Trilium、SilverBullet 的使用情况）。
- [x] 3.2 （待用户批准后实施）更新 `libs/README.md` 中 `graph/` 一行的登记，保持依赖规则不变；检查文档中的路径与实际文件一致。

## 4. 验证与范围检查

- [x] 4.1 （待用户批准后实施）在仓库外临时目录，用本机已有的 TypeScript 和 React 类型对 `libs/graph/` 运行 `tsc --noEmit`，确认在未安装 `force-graph` 时无类型错误。
- [x] 4.2 （待用户批准后实施）运行第 2 节的单元测试，记录结果。
- [x] 4.3 （待用户批准后实施）打包 `libs/graph/index.ts`，确认外部依赖只有 `react`、`react/jsx-runtime`，产物不包含 `force-graph`；记录打包体积。
- [x] 4.4 （待用户批准后实施）在仓库外临时页面中使用真实的 `force-graph` 1.52.1 和无头浏览器验证：渲染、悬停高亮、点击选择、缩放按钮、`insetLeft`、`compact`、方向箭头、固定与取消固定、深浅主题、增量更新位置保留、调用方数据未被修改、空数据、错误兜底、卸载后 DOM 清理；保存截图或验收结果。
- [x] 4.5 （待用户批准后实施）对各插件运行只读的 `npm run check:build`，并对比 1.1 的记录；确认现有 `GraphView.tsx`、`layout.ts`、`graph.css` 未改动，任何插件的源码、测试、文档、产物、依赖和版本均未因本变更而改变。
- [x] 4.6 （待用户批准后实施）运行 `openspec validate add-libs-force-graph-adapter --strict`，并确认 `docs/how-to-build-a-dsh-plugin.md` 的 SHA-256 仍为 `3769bd4d8548ccd7092807865ee41a2cd7c53d65eed2ba845b2b2afa6cc69ded`，`thirdparty/` 未被修改。

## Workflow follow-up

- 插件接入由用户之后自己完成；如需由本仓库接入某个插件，须由用户另行决定并另行编写或修订 OpenSpec。
- 用户完成整体验收并明确要求后，再归档本变更。
- 提交和推送仅在用户另行要求时执行。
