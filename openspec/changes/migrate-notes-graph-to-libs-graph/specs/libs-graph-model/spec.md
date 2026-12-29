# Spec Delta

## Purpose

为公共图谱目录提供零运行时依赖的纯数据模型，统一从已解析的节点与链接生成规范图、映射视图数据、执行过滤与局部邻域计算和判断模型内容相等，使宿主读取层与浏览器视图层共享同一套行为契约。

## ADDED Requirements

### Requirement: 纯函数依赖与双端导入边界

`libs/graph` 的纯图谱模型 SHALL 在不依赖 DOM、`node:` 模块、第三方 npm 包、插件代码或 DSH 运行时的前提下工作，运行时代码 MUST NOT import React 或 CSS（仅允许可擦除的 `import type`）。该模型 SHALL 可通过独立子路径导入，供未配置 `.css` loader 的 Node Host 打包内联且不引入 React、CSS 或图谱引擎代码；桶入口在导出既有 API 的同时 SHALL 导出该纯模型，且不改变既有 `GraphView`、`layout` 与 `graphCss` 的行为或输出。

#### Scenario: Host 子路径打包

- **WHEN** 以 `platform: 'node'` 的 esbuild 打包仅经子路径导入纯模型的入口，且未配置 `.css` 的 `text` loader
- **THEN** 打包成功，产物内不含 React 运行时 import、`.css` 导入、`force-graph` 代码或任何 npm 依赖引用

#### Scenario: 无 DOM 环境执行与输入不可变

- **WHEN** 在 Node 测试进程直接调用模型的构建、过滤、局部邻域、非占位选择与相等比较函数，且传入冻结的输入数组和对象
- **THEN** 无需 `window`、`document` 或 `localStorage` 即可返回预期结果，且不修改任何输入字段或数组顺序

#### Scenario: 桶入口与既有样式输出兼容

- **WHEN** 从 `libs/graph/index.ts` 导入纯模型导出与既有组件导出，并调用 `graphCss('knowledge-notes')`
- **THEN** 纯模型函数可用，且 `graphCss` 输出与新增纯模型前逐字节相同

### Requirement: 图构建与规范化

构建函数 SHALL 接收已存在节点（`id`、`label`、可选 `group`/`tags`）与链接输入（`source`、已解析 `target` 或 `placeholder` 占位描述、`ambiguous` 标记），输出规范 `{ nodes, edges }`。节点 SHALL 按 `id` 唯一（真实节点优先于同 `id` 占位，`group` 缺省为 `''`，`tags` 去重、去空并按码元排序后复制，`missing` 为布尔值，`path` 仅作为占位目标相对路径保留）；MUST 跳过 `ambiguous`、既无 `target` 又无有效 `placeholder`、来源不在已存在节点集合、自环或目标不在最终节点集合中的链接，并按有序 `(source, target)` 去重。输出节点与边 SHALL 按确定性码元顺序排序，MUST NOT 修改入参。

#### Scenario: 重复链接与占位合并及真实节点优先

- **WHEN** 同一来源多次链接同一未创建目标，同时包含重复占位输入以及 `id` 与某真实节点相同的占位输入
- **THEN** 每个占位 `id` 只产生一个节点，与真实节点同 `id` 的占位被忽略且真实节点的标签/分组/标签列表不被覆盖，重复有向边只保留一条

#### Scenario: 歧义、自环与悬空来源跳过

- **WHEN** 输入包含 `ambiguous: true` 的链接、`source === target` 自环、来源不在已存在节点中的链接以及既无 `target` 又无 `placeholder` 的链接
- **THEN** 这些链接均不生成边也不生成占位节点，其余合法链接保留 `source → target` 方向

#### Scenario: 确定性排序与冻结输入

- **WHEN** 以多种不同排列顺序传入同一组节点和链接，且输入数组与对象均已 `Object.freeze`
- **THEN** 每次返回节点与边序列逐项完全相同，顺序按字符串码元比较（不依赖运行时 locale），且未向冻结输入写入任何属性

#### Scenario: 双向链接分别保留

- **WHEN** 节点 `a` 与 `b` 之间同时存在 `a → b` 和 `b → a` 两条链接
- **THEN** 模型的 `edges` 中两条有向边都存在，不因无向去重而合并为一条

### Requirement: 视图映射、分组配色与过滤

视图映射 SHALL 把规范节点映射为 `GraphViewNode`（`label` 取自节点 `label`，`hollow` 取自 `missing`，颜色取所属非空 `group` 的调色板颜色）与 `GraphViewEdge`。默认分组色板 SHALL 为既有 8 色序列，标签色 SHALL 为 `#2f9e6b`。过滤 SHALL 支持对 `label` 与 `id` 的不区分大小写去空白子串匹配，以及未创建、标签、孤立三类开关；开启标签时 SHALL 为当前可见节点携带的非空标签补充 `tag:<标签>` 节点与对应连线，标签 ID 前缀常量与消费方共用，关闭孤立时 SHALL 在计入标签连线后移出无任何连线的节点。

#### Scenario: 分组色板与标签外观常量

- **WHEN** 输入含多个不同非空 `group`（超过 8 个时分组循环取色）、空 `group` 与标签的规范模型
- **THEN** 非空 `group` 按确定性排序映射到既有 8 色序列（`#5b7fe0`、`#d9734e`、`#a9744f`、`#a46bd6`、`#c9952b`、`#d05a86`、`#3d9bb3`、`#8a9a3b`），空 `group` 不占色板槽位且映射颜色为 `undefined`（由视图回退次要文字色），标签节点颜色为 `#2f9e6b`、标签文字为 `#` 加标签名、`id` 以导出的 `tag:` 前缀开头且 `hollow` 不为 `true`

#### Scenario: 查询与三类开关组合

- **WHEN** 对同一模型分别切换未创建、标签、孤立开关，并输入带前后空白的混合大小写标题片段或 `id` 片段
- **THEN** 普通节点按开关与查询收敛，保留边的两端都在当前节点集合内（标签连线除外），标签节点与标签边只按当前可见节点携带的非空标签生成，且过滤函数不修改原模型数组

#### Scenario: 孤立判定在标签连线生成之后

- **WHEN** 一篇带标签笔记没有任何笔记间连线，先同时开启标签并关闭孤立笔记，随后关闭标签且仍关闭孤立笔记
- **THEN** 前一步该笔记因标签连线保持可见且标签节点可见；后一步没有连线的节点（含仅因其他节点隐藏而孤立的标签节点）被移出结果

### Requirement: 局部邻域、非占位选择与模型比较

局部邻域函数 SHALL 以给定中心 ID 做不区分边方向的广度优先遍历，返回深度不超过规整后非负整数层数的节点集合及两端均在该集合内的模型原边（保留有向 `source`/`target`），输出顺序遵循输入模型顺序；中心不在模型节点中时 SHALL 返回空节点与空边。非占位选择函数 SHALL 按原顺序返回全部 `missing === false` 的节点。相等比较函数 SHALL 仅当两模型的节点序列（`id`、`label`、`group`、`tags`、`missing`、`path`）与边序列（`source`、`target`）逐项内容相同时返回 `true`。

#### Scenario: 一至二层无向邻域保留有向边

- **WHEN** 模型按序含有向边 `a → b`、`b → c`、`c → d`，对中心 `a` 分别求深度 1 与深度 2 的局部图
- **THEN** 深度 1 节点恰为 `a`、`b` 且边恰为 `a → b`；深度 2 节点恰为 `a`、`b`、`c`，边恰为 `a → b` 与 `b → c`，`c → d` 因 `d` 不在节点集合内而不被包含

#### Scenario: 中心缺失与异常深度规整

- **WHEN** 中心 ID 不在模型节点中，或对存在中心分别传入负数深度与非整数深度（如 `1.8`）
- **THEN** 中心不存在时返回 `{ nodes: [], edges: [] }`；负数深度按 `0` 层处理（只含中心节点，且因模型不含自环而 `edges` 为空数组），非整数深度向下取整

#### Scenario: 非占位选择与内容相等判定

- **WHEN** 模型含普通节点与 `missing: true` 节点，并分别构造内容相同但对象引用全新的副本、仅改变某节点一个 `tag` 的副本、仅改变某 `path` 的副本
- **THEN** 非占位选择只返回 `missing === false` 节点且保持原顺序；内容相同副本比较结果为 `true`，标签数组或 `path` 任一变化均返回 `false`
