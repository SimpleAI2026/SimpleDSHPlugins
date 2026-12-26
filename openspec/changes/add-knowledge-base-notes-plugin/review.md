# 审查结论（2026-12-25）

## 结论

`openspec validate add-knowledge-base-notes-plugin --strict` 通过，调研表的 62 个仓库、Stars 顺序和“严格 > 1000”条件也成立。但原规划只能算“范围草案”，尚不足以直接实施：如果按原文进入实现，会同时遇到无法落地的 DSH API 假定、文件冲突与删除语义未决、路径边界不完整和工具权限未定义。这些问题不是 `openspec validate` 能发现的格式问题。

本轮已修订 `proposal.md`、四份 `spec.md`、`design.md` 和 `tasks.md`。行为变更停在规划阶段，没有创建插件目录或业务源码。

## 原稿的问题

| 级别 | 位置 | 问题 | 本轮处理 |
| --- | --- | --- | --- |
| 高 | proposal、specs、design 的待确认清单 | 目录名、回收站、保存策略、写工具确认方式全部留给实现阶段。规格中出现“待确认”会让验收无法判断对错 | 采用一个明确的“首次可用版本”：固定目录/包名、隐藏回收站、自动保存 800ms、DSH 原生逐次审批；其余明确列非目标 |
| 高 | design D6 | 把“确认方式取决于 DSH 是否提供审批；没有就关闭或生成建议”写成未知。当前 DSH 0.3.0-rc.5 的 `tools/pre-execute` 支持 `ask`，审批服务闭环且失败关闭 | 使用 `tools/pre-execute` 返回 `ask`，一次批准只授权本次；插件不自建确认框，也不以配置绕过审批 |
| 高 | design D2/D3/D7、specs 路径安全 | “先相对路径再同名”的链接规则与“一律拒绝 `..`”混在一起；但合法的 Markdown 相对链接本来就可能包含 `..`。按字符串检查也不能正确覆盖符号链接和目录别名的逃逸 | 把链接归一化和工具路径参数分开；文件访问统一走 `ctx.fs` 的 canonical containment；写入拒绝符号链接；明确哪些相对路径只在 vault 内归一化 |
| 高 | design D7、编辑 spec 外部修改 | 只用 mtime/文件监听判断冲突，缺少写入前条件；先读后无条件覆盖会产生静默丢稿窗口 | 用 DSH `ctx.fs` 的文件版本做 `replaceIfVersion`；保存按路径串行，冲突、失败和旧版本分别建模 |
| 高 | design D1、“索引” | “索引可放文件/内存”和“索引损坏可重建”混用，没有给出快照与当前笔记的权威关系；也缺少重启/卸载后的生命周期 | 首期索引只放内存，由磁盘派生；用 revision 标识快照，卸载取消索引任务和 watcher，不引入另一份持久真相 |
| 高 | design 文件安全 | “临时文件 + 替换”重复了 DSH 已提供的原子写，同时未说明实际隔离后如何用于任意路径；Agent 读取能力过大 | 用 DSH 文件服务做单文件原子发布，目录操作有单独边界；工具只能读已登记 vault；不把绝对路径给工具 |
| 中 | proposal 配置项、design D2 | 知识库列表既在配置又在界面，增加/移除入口与重启后的持久化没有说明；“非法路径”还混同“加载期非法配置” | 知识库登记进 `ctx.storageDomain`；YAML 配置只管运行策略。路径消失是运行时不可用，不应使整个插件加载失败 |
| 中 | 索引与统计相关 spec | “链接总数”“孤立笔记”等口径不清：一条链接出现两次怎么算、未解析链接算不算？结果无法做一致验收 | 固定计数口径并增加场景；解析结果和统计共用同一快照 |
| 中 | spec note-links、design D3 | 只写 `[[双链]]`，没有处理 Obsidian 中同样常见的 Markdown 相对链接；别名/路径/标题匹配及大小写冲突不明确 | 加入相对 Markdown 链接、路径优先规则、多候选消歧、标题缺失和外部链接边界 |
| 中 | UI/安全 | Markdown 预览没有规定 raw HTML、脚本、`javascript:` 链接及附件来源的边界；笔记可能来自不可信来源 | 新增“预览与链接安全”要求：raw HTML 只作文本，协议白名单，附件走受信接口，不能用 `file://` |
| 中 | design D6、tasks | 写结果有大小没有界，长笔记可能把上下文塞满；`waitForIndex`、扫描、取消也未设计 | 为 read/search/list 设定上限和截断提示；索引按需构建，处理 `AbortSignal`，卸载清理 |
| 中 | tasks | 原任务以“实现 X”为单位，没有真实 DSH 安装/卸载、真实窗口、并发冲突、恶意路径、版本一致性验收 | 重写为按基线与 bundle、文件边界、并发、UI、工具审批、测试和安装验收分阶段的任务；保留批准闸门 |
| 低 | 原 design 的 DSH 现状 | 只按仓库 0.2.2-rc.1 文档快照和旧插件写法推断。本机实为 0.3.0-rc.5，`connection.fetch.register`、slots 等仍可用，但设计应写明验证来源 | 设计标明 0.3.0-rc.5 实测基线与实际使用的扩展点，并要求 0.3.x 兼容范围在实现时核实；不宣称未测版本 |

## 调研与证据

- 知识库调研表共 62 行，最小 Stars 1,092，顺序与 Stars 一致；没有把 `<=1000` 的项目放进表。
- 调研中的 Stars 是 2026-12-25 某一窗口的快照，不应被当作长期事实；产品设计只引用它得出的共性，没有依赖具体 Star 数。
- “可借鉴”不等于可复制。多数同类项目是 GPL/AGPL，方案保持“借鉴交互与数据模型、不复制源码或主题”。
- 实施前仍需验证的事项不是产品决策，而是环境事实：目标 DSH 版本的 service/slot 是否保持、真实 DSH 窗口中的交互、大量文件和外部并发编辑的表现。它们已经落到 tasks，而不是藏在待确认问题里。

## 本轮后仍保留的验证闸门

1. 在已安装的 DSH 0.3.0-rc.5 上安装最小 Bundle，确认 Host/Client 注册与卸载行为。
2. 在自定义 profile 跑真实工具调用，确认审批“允许一次/拒绝/取消/无审批者”四种路径。
3. 用临时 vault 验证越界路径、symlink、外部修改、非 UTF-8 和回收站恢复；真实界面验证空态、冲突态和窄面板。
4. 记录真实 vault 的首轮索引与交互耗时，再决定是否需要进一步优化；不得先引入没有被证实的数据库/索引 API。

## 内核复用复审（2026-12-25 14:08 追加）

### 新发现的问题

- 原修订仍默认“自建双链/标签/Markdown 链接解析器和链接图”，与已检索到的同类项目相比是重复造轮子：Foam 已经把这部分做成 MIT、与 VSCode 解耦的 npm 内核 `foam-core`。重写会把风险集中到本插件最不熟悉、也最容易出现解析边界的模块。
- 交付文档没有区分“完整笔记应用”和“可嵌入内核”：Logseq、思源、Trilium、Joplin、SilverBullet 等都完整应用，不能因为 Star 多就直接当成内核。
- 没有核对 npm 的实际包名和许可证：Foam 仓库把包叫 `@foam/core`，npm 实际可安装名是 `foam-core`；Dendron 仓库元数据是 Apache-2.0，但 `@dendronhq/engine-server` 的 npm 许可证是 GPLv3。只看仓库首页会做出错误选型。
- `foam-core` 并不提供正文全文搜索（`searchWorkspace` 只匹配标题/别名/tag/front matter），如果不说明这一缺口，容易把它误用为完整全文引擎。

### 已更新的方案

- 新增设计 D0，明确在 Host 侧复用 `foam-core@0.55.0` 的 `URI`/`Resource`/`FoamWorkspace`/`FoamGraph`/`FoamTags` 和纯重命名规划；把 `.foam/trash/` 作为回收站约定。
- 保留三项薄适配：同名 wikilink 的显式消歧策略、Markdown 相对链接的改写、带版本前置的提交。Foam 的公开高层 `renameNote`/`noteMove` 会直接写 `IDataStore` 且不携带版本参数，因此不能把它们当作安全提交入口。
- 用 `minisearch@7.3.0` 承担 Host 正文全文搜索，Foam 的 `searchWorkspace` 只做标题快速打开；二者合成一个结果 DTO。
- 不导入 `foam-core/scripting`（Node `vm`）；`foam-core` 只进 Host，Client 继续消费 DTO。
- `research.md` 追加第 8 节：检索方法、候选对比（含 Dendron 的 GPLv3 引擎、markdown-oxide 的 LSP 限制、SilverBullet/solomd/inkstone 完整应用）及许可证/发布名核验。
- `design.md`、`proposal.md`、任务列表和目录忽略规则已同步：不再写自建解析器的实现任务，新增依赖锁定、许可证、适配、取消和搜索索引验证。

### 仍需在批准后验证

1. `foam-core@0.55.0` 在 DSH Host 的 ESM/CJS 互操作和主入口浏览器/Node 依赖边界（以实际安装和构建为准）。
2. 上游 README 的取消边界：`bootstrap` 没有 `AbortSignal`，实现是否改用公开低层 API 并能在中途取消；不能用包装 Promise 的假取消替代。
3. Foam 与规格的细微语义差异（歧义 wikilink、标签、front matter 失败、重命名）；用上游 fixture 和黄金样例锁定，差异只放适配层。
4. `foam-core` 的传递依赖许可证、发布包完整性、Host-only 打包体积；`minisearch` 的中文 bigram/实际行号片段测试。
