# Design: 小说书架优化、经典提纲模板、作品卡删除与模式顺序

## 背景与现状（已读取代码）

- 模式清单在 `MyCreatorPlugin/src/client/types.ts` 的 `CREATOR_MODES`，当前顺序为图片、视频、灵感、游戏、小说；`ConsoleShell.tsx` 用 `CREATOR_MODES.filter(...)` 生成顶栏，图片/视频/灵感恒可见，游戏/小说由 `modeVisibility` 控制。
- 小说模板：`src/shared/novel-template.ts` 把 `NovelTemplateId` 固定为武侠一个字面量；`src/host/novel/templates.ts` 有 `catalog`（option + 版本化 seeds）；种子是 `templates/wuxia-borderlands-v1.ts` 的 `(title) => [path, content][]` 与一段默认写作指引。书架 `NovelTemplateShelf` 通过 `novel_library_templates` 取目录并渲染单一网格。
- 作品登记在 `src/host/novel/library.ts`：`Library { version: 1, entries, templateTargets }`，所有写入经 `mutation()` 队列与 `publish()` 原子落盘；封面存于插件存储的 `covers/<作品>/` 下，由 `saveCover` 维护。当前没有删除路径。
- 作品卡 `NovelLibraryCard` 的操作区只有「阅读」「设置」。

## 决策

### 1. 模式顺序（`mycreator-mode-navigation`）

仅重排 `CREATOR_MODES` 为 `inspiration, image, video, novel, game`。顶栏、交接命令校验（`CREATOR_MODES.some`）和可见性函数 `resolveVisibleMode` 都读同一清单或按 ID 判断，因此无需另加排序层。默认进入模式改为灵感：`resolveVisibleMode` 的兜底（无法识别或被隐藏的小说/游戏）由 `image` 改为 `inspiration`，`works-storage.ts` 的 `loadMode` 默认值与 `index.tsx` 的初始 `activeMode` 同步改为 `inspiration`。已保存的有效模式（含 `image`）仍原样恢复，因此老用户不被强制切换；`DEFAULT_MODE_VISIBILITY` 与存储键不变。外观设置里若有「小说/游戏」开关列表，同步为小说在前；README 与 `skills/mycreator-creator/SKILL.md` 的列举顺序一并更新。

### 2. 模板模型泛化（`mycreator-novel-classic-templates`）

- `NovelTemplateId` 由字面量改为 `as const` 的 ID 列表联合，`isNovelTemplateId` 按集合判断；既有登记里的 `wuxia-borderlands` 保持有效。`NovelTemplateOption` 增加 `group: 'classic' | 'genre'` 与 `structureKey`（结构标签文案键，如 `novelLibraryTemplateStructureSaveTheCat` → 「15 节拍」）；客户端 `isTemplateOption` 同步校验，缺字段按「目录不可用」处理，仍可创建空白小说。
- 每个模板一个版本化种子文件 `templates/<id>-v1.ts`，导出 `(title) => Array<[path, content]>` 和默认写作指引常量。文件集合与武侠一致（总纲、首章细纲、人物卡、世界观、文风基准），首章细纲沿用 `FIRST_CHAPTER_OUTLINE_PATH`。种子字节一旦发布保持不变，变更走 v2，以便 pending 回执仍能校验（延续武侠模板的约定）。
- **内容策略**：结构模板与武侠模板不同——武侠是一个完整故事，而经典提纲是方法框架。每个种子的总纲由两部分组成：①该结构的节点清单（名称、作用、建议篇幅占比）；②用「示例，请替换」标记的原创迷你前提逐节点填写示例，使首章细纲能满足现有的实质内容检查，同时让作者看见如何落笔。示例前提各模板不同，全部原创（如：深海打捞队、山村邮路、旧城区修表铺等类型），不引用任何既有作品。节点名称使用公开通用的方法概念，不整段复制任何受版权保护的节拍表措辞。
- 五个模板的结构标签：三幕式「3 幕 · 关键转折」、英雄之旅「12 阶段」、救猫咪「15 节拍」、起承转合「4 段」、雪花写作法「逐步展开」。雪花法的总纲按「一句话 → 一段话 → 人物梗概 → 逐场景清单」递进，并在首章细纲中给出第一场景。
- 创建/重试/版本锁定/模板关联逻辑不改：它们已以 `templateId` 与 `templateVersion` 为键，仅需把校验由单值改为集合。`templateTargets` 的「每模板一个关联作品」语义保持，模板入口仍只有书架模板卡与其启动页；「新建小说」弹窗保持仅创建空白小说，不加模板选择。
- 快捷续写的默认指引：按「本章处于总纲哪个节点」写，只写本章，不越过细纲；该文本由种子导出，沿用 `novelTemplateDefaultInstruction`。

### 3. 作品删除（`mycreator-novel-work-deletion`）

**语义 = 取消登记，不删文件。** 理由：目录属于用户并被绑定为 DSH 空间，空间/会话的生命周期由 DSH 管理，插件不应越权；磁盘删除不可逆。

- Host：`library.delete(novelId)` 在 `mutation()` 内 `load → 过滤 entries → 若 templateTargets 指向该作品则删除该键 → publish`；之后（登记已落盘）再尽力删除 `covers/<作品>/` 下由插件创建的封面文件（沿用 `removeOwnedRegular` / `directPath` 的所有权校验，失败不影响已提交的登记）。仅允许 `stage === 'ready'` 的条目；pending 意图不在书架上，不提供删除入口，其清理沿用既有重试机制。不调用 `verify()`——目录失效的作品必须可删除。
- **进行中运行拒绝**：删除前通过路由层注入的守卫判断该作品是否有 running / 等待审批 / 待恢复的运行（运行状态由 `novel/service.ts` 的单章运行管理持有；实施时在 service 中新增只读查询 `hasActiveRun(novelId)`，不新增状态文件）。判定在 `mutation()` 内、`publish` 前，避免与启动运行竞态；无法判定时偏向拒绝。
- 路由：新增 `novel_library_delete`（body：`novelId`，`confirm: true`）。缺少 `confirm` 返回 400，防止被其他调用误触；重复/不存在返回 `novel_not_found`，不当作成功。
- 客户端：`NovelLibraryCard` 增加删除按钮 → `NovelDeleteDialog`（复用 `NovelLibraryDialog` 外壳与 `mc-modal` 令牌）。弹窗展示书名、范围说明与错误/重试；提交中禁用按钮；成功后在 `NovelLibrary` 中从 `works` 移除并 `refresh()`，同时清理 `savedCovers` 缓存；焦点回到下一张卡或「新建」卡。
- 删除后原目录仍保留已有文件，无法再作为「新建小说」的专用空目录——这是现有约束；界面说明中提示「如需继续使用，请自行备份或移动目录」，不提供重新导入。

### 4. 书架样式（`mycreator-novel-shelf-style`）

- 仍使用 `novel-library.css` 里的 `--mc-*` 令牌，不新增硬编码颜色；样式全部限定在 `.mc-novel-library` 与 `.mc-novel-library-dialog` 作用域下。
- 结构调整（启动页 `NovelTemplateLaunch` 同步展示结构标签）：`NovelLibrary` 内加「我的作品」二级标题；`NovelTemplateShelf` 按 `group` 拆为「经典提纲」「题材模板」两组，组内沿用 `mc-novel-template-grid`，卡片增加结构标签（`mc-chip` 一类现有小标签样式，若无则新增作用域内样式）。
- 删除按钮：绝对定位在封面右上角，图标按钮（现有 `Icons.tsx` 若无垃圾桶图标则新增 SVG，`aria-label` 含书名）；`@media (hover: hover) and (pointer: fine)` 下默认弱化、卡片悬停/`:focus-within` 时显著；其余情况与 `max-width: 640px` 下常驻。最小点击区 32×32。
- `@media (prefers-reduced-motion: reduce)` 关闭卡片过渡；窄屏时网格 `minmax(min(100%, 160px), 1fr)`，360px 不横向滚动。
- 与 `add-mycreator-wuxia-template` 的未完成任务 3.3（详情工作台样式）不重叠：本变更不触碰 `NovelWorkbench.tsx` 及其样式。

### 5. 版本与发布

按 AGENTS.md 4.1：`dsh-mycreator-plugin` `0.9.0` → `0.10.0`，同步 `package.json`、`package-lock.json`（顶层与 `packages[""]`）、README、`docs/dsh-market-submission.md`（若含版本引用），并在插件目录执行 `npm run build` 与 `npm run verify`，提交重新生成的 `lib/`。不改 `engines.dsh` 与 DSH 依赖；Star500Plugin 不 bump。

## 风险与权衡

| 风险 | 缓解 |
| --- | --- |
| 误点删除 | 二次确认 + 明示「不删文件」；按钮在窄屏常驻但远离主点击区 |
| 与启动运行竞态 | 守卫在登记写入队列内判断，无法判定时拒绝 |
| 登记已删但封面清理失败 | 先落盘登记，清理为尽力而为；残留文件无引用，不影响功能 |
| 模板内容质量/版权 | 全部原创示例；评审清单含「无原作文本/角色/情节」；测试校验首章细纲四项与结构节点数量 |
| 模板数量增加使书架冗长 | 分组 + 窄屏网格；后续可再折叠，不在本次范围 |
| 顺序调整影响用户习惯 | 不改默认模式与存储键；README 与技能文档同步 |

## 分阶段验收

1. 顺序：单元/客户端契约测试断言顺序与可见性；GUI 手动确认顶栏。
2. 模板：Host 测试覆盖五模板种子（节点数、首章细纲通过检查、无空白占位）、未知 ID、版本锁定、重试、武侠回归；客户端测试覆盖模板目录分组与创建。
3. 删除：Host 测试覆盖移除登记、封面清理、模板关联清除、目录/文件保留、进行中拒绝、重复请求、写入失败；客户端测试覆盖取消、失败重试、失效作品、最后一部。
4. 样式：深浅主题、宽屏与 360 CSS px、键盘焦点、`prefers-reduced-motion` 的 GUI 人工验收；记录实际验证范围，不以「模型说通过」代替。
5. 发布：`npm run build`、`npm run verify`、`openspec validate polish-mycreator-novel-templates-and-mode-order --strict`、`openspec validate --all --strict`。
