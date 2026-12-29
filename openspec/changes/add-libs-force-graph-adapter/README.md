# add-libs-force-graph-adapter

在 `libs/graph/` 新增可选的 `force-graph` 适配层 `ForceGraphView`，图谱引擎由使用方插件安装并传入；现有零依赖的 `GraphView` 保持不变。

当前状态：**提案阶段，等待用户批准**。批准前不写 `libs/graph/` 源码、样式或任何插件代码。

## 文件

| 文件 | 内容 |
| --- | --- |
| [proposal.md](./proposal.md) | 原始需求、用户决定、目标、范围、不做的事、与 `add-notes-knowledge-graph` 的关系 |
| [research.md](./research.md) | GitHub 上 TypeScript 知识图谱控件对比、笔记类开源项目的选型、`force-graph` 1.52.1 行为核对 |
| [design.md](./design.md) | 文件划分、TypeScript 接口、数据克隆、主题、交互、生命周期与错误处理、验收方式 |
| [specs/libs-force-graph-adapter/spec.md](./specs/libs-force-graph-adapter/spec.md) | 行为要求与场景 |
| [tasks.md](./tasks.md) | 待用户批准后实施的任务清单 |
| [verification.md](./verification.md) | 验证清单与状态 |
