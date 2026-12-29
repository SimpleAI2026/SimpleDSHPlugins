# Tasks

> 待用户批准本 change 后实施。以下任务均为待办，不含已完成的实现。

## 1. 契约与共享数据

- [x] 1.1 在 `src/shared/contracts.ts` 定义 `DraftStyle`、`DraftSummary`、`ArticleDraft`（含 `id/title/titleMode/createdAt`）、`DraftLibraryState`、`PreviewDeviceId`/分组类型，`CONTRACT_VERSION` 升至 2；新增 `draft.list/create/save/rename/delete/setActive` 与 `prefs.save` action 类型。验证：`npm run typecheck` 通过，且 `WxAction` 联合类型覆盖设计表全部 action。
- [x] 1.2 在 `src/shared/devices.ts` 写入设计 D7 的预置设备目录（`auto`、移动设备 7 台、可折叠 2 台、平板/桌面 3 台、智能显示屏 1 台、PC 宽/窄 2 台）与 `getDevice(id)` 未知回落 `auto` 的函数。验证：新增 `test/devices.test.mjs` 断言 ID 唯一、分组齐全、iPhone 16 宽 393、PC 窄屏宽度小于 PC 宽屏、未知 ID 返回 `auto`。

## 2. Host 草稿库存储与迁移

- [x] 2.1 重写 `src/host/storage.ts`：`defineDomain({ name:'wechat_article', version: 2, compatibleVersions: [1], tables: { drafts: domainTable(draftSchema) }, global: globalSchemaUnion })`，提供 `listDrafts/getDraft/createDraft/saveDraft(patch)/renameDraft/deleteDraft/setActive/getUi/saveUi`；`saveDraft` 实现补丁合并、revision 递增与 `expectedRevision` 冲突检测，`markdown` 超 `maxSourceBytes` 返回 `SOURCE_TOO_LARGE`。验证：扩展 `test/boot.test.mjs`，经真实 storageDomain 与临时目录断言多草稿共存、补丁只改样式不动正文、revision 冲突返回 `DRAFT_CONFLICT` 且副本不覆盖、超限不落盘。
- [x] 2.2 实现 D2 迁移：打开时识别旧 v1 global，先写 `drafts` 再写 v2 global，保留 markdown/sourcePath/themeId/themeParams/linkToFootnote/updatedAt/revision，损坏数据使 `open()` 失败且不写任何内容。验证：构造真实 v1 单草稿 JSON 文件，升级后首次打开断言生成一份内容一致的草稿；再次打开不重复；人为让第二步失败后重开仍能得到同一份草稿且无副本；损坏文件断言返回 `STORAGE_UNAVAILABLE` 且文件字节未被修改。

## 3. Host 路由

- [x] 3.1 在 `src/host/routes.ts` 接通所有新增 action、`draft.save` 补丁与 `prefs.save`；删除活动草稿时按最近更新回落活动指针、删除最后一份返回空库；`draft.get` 无草稿时返回空状态不伪造示例稿；未知 action/主题/非法参数维持既有 4xx 映射。验证：`test/wechat-article.test.mjs` 覆盖每个 action 的成功与至少一个错误分支（含删除最后一份、保存已删除草稿得 `NOT_FOUND`、两个窗口同 revision 保存一胜一冲突）。
- [x] 3.2 `file.open` 支持与草稿库绑定（已有绑定路径返回待选择状态，不直接覆盖自动保存的草稿），不破坏现有未绑定路径的参数与返回。验证：测试再次打开同一真实路径时返回「已绑定」信息且磁盘与草稿均未被修改；新路径打开新增一份草稿且旧草稿数量不变。

## 4. Client 草稿库与自动保存

- [x] 4.1 实现 `src/client/draft-store.ts`：内存编辑态、脏字段集合、单飞串行保存队列（400ms/700ms 防抖、切换/新建/删除前 flush）、保存状态机、冲突状态；标题自动派生与手动固定规则。写成可脱离 DOM 单测的纯逻辑。验证：新增 `test/draft-store.test.mjs`，用可控时钟与 stub API 断言连续改样式+正文只按顺序提交、补丁字段正确、失败保留输入并可重试、冲突不覆盖且可另存、新建前 flush 失败不切换。
- [x] 4.2 重做 `WechatWorkbench.tsx` 的加载与文件菜单：挂载时拉取草稿列表与活动草稿；「新建」「切换」「重命名」「删除（确认）」「搜索」接入 4.1；「保存草稿」改为「立即保存」或移除；保存状态指示器在编辑器/工具栏可见。验证：面板测试或最小 DOM 测试断言新建后列表含旧稿、切换恢复目标内容、删除确认/取消、搜索过滤不影响活动草稿；`npm run typecheck` 通过。
- [x] 4.3 草稿列表 UI（侧栏或抽屉）：标题、更新时间、关联本地文件标记、活动高亮、空状态与「新建」入口，窄屏下可用。验证：`npm run build` 后在 DSH 面板中人工核对三种窗口宽度下均可打开列表并切换；测试覆盖空状态渲染分支。

## 5. 样式即时预览与持久化

- [x] 5.1 先写回归测试复现「样式改了预览未变」：用 node 环境下可运行的渲染断言（stub 浏览器 DOM 的最小窗口，或对 `resolveThemeCss`/`applyStylesWithResolvedCss` 的产物断言）验证主色与字号覆盖出现在最终文章 HTML 的样式里；若复现出 `#wenyan` 作用域规则未内联的问题，修正 `src/shared/themes.ts` 的参数覆盖方式。验证：测试在修复前失败、修复后通过，且覆盖 `default`/`orangeheart`/`lapis` 三主题的主色与字号。
- [x] 5.2 把工作台样式四项迁入草稿库编辑态（4.1），样式变更只走样式补丁自动保存；主题切换连带重置主色到新主题默认值在同一次更新内完成；移除仅为保存样式的额外点击。验证：4.1 队列测试覆盖样式补丁不携带 markdown；渲染 effect 依赖列表包含四项样式；改样式后无需保存即触发一次客户端渲染。
- [x] 5.3 样式保存失败、冲突与未知主题的界面反馈：状态指示 + 重试；加载到目录外主题 ID 时提示改选且不改写存储。验证：测试断言未知主题不被自动替换；手测断开存储（或注入失败）时设置保留、提示可见、恢复后重试成功且重开面板仍是该样式。

## 6. 设备与 PC 预览

- [x] 6.1 实现 `computeFitScale(availW, availH, frameW, frameH)` 纯函数（`min(1, ...)`，仅缩不放）与 `PreviewStage.tsx`：设备外壳、按逻辑视口宽高渲染的屏幕（内部独立滚动）、`ResizeObserver` 自适应容器、设备选择器（分组、选中态、键盘可用）。验证：`test/devices.test.mjs` 或独立测试覆盖缩放边界（大空间=1、窄空间按比例、0 尺寸不产生 NaN）；手测 iPhone 16、iPhone 16 Pro Max、iPad Pro 13、Surface Pro 10、Nest Hub Max、PC 宽/窄的外观与屏幕内滚动。
- [x] 6.2 自适应模式与设备模式切换；设备选择写入 `prefs.save`（防抖，失败仅提示），启动恢复；未知设备 ID 回落 `auto`；切换设备不触发 `draft.save`。验证：stub API 测试断言切设备期间 `draft.save` 调用数为 0、`prefs.save` 收到正确 ID；手测关开面板与重启 DSH 后仍为该设备、手改存储为不存在 ID 时回落自适应且草稿正常加载。
- [x] 6.3 保证复制到公众号、导出 HTML、复制图表 PNG 与诊断资产区在设备模式下正确：纯文本提取节点指向文章内容而非外壳，诊断仍在设备之外且可操作。验证：手测在 iPhone 16 下复制富文本粘贴到编辑器不含外壳文字；导出文件不含外壳；`npm run test` 中与复制/导出相关的既有测试保持通过。

## 7. 集成验证与发布

- [x] 7.1 在 `WechatArticlePlugin/README.md` 与 `docs/dsh-market-submission.md` 更新草稿库、自动保存、设备预览说明与版本引用。验证：文档中的版本号、功能描述与实际实现一致，无遗留「只有一份草稿」字样。
- [x] 7.2 按 AGENTS.md 4.1 将 `WechatArticlePlugin/package.json` 从 0.2.0 升到 0.3.0 并同步 `package-lock.json` 顶部与 `packages[""]` 版本；运行 `npm run build` 重建 `lib/`，运行 `npm run verify`。验证：`npm run verify` 全绿，`git diff --stat` 包含 `lib/` 更新，仓库根版本扫描脚本显示 `dsh-wechat-article-plugin` 三处版本一致。
- [ ] 7.3 在真实 DSH（自定义 profile 安装本插件）完成手工验收：①样式改主题/主色/字号即时变化，重开面板与重启 DSH 后保留；②设备选择器按截图分组显示并可切换 PC 宽/窄、手机外观与自适应；③新建多份文章后旧稿在列表中且可切回，重启后回到上次活动草稿且草稿不丢。验证：把三项的观察结果记录在 PR/交付说明中；不以单测通过代替该验收。
- [ ] 7.4 更新本 change 中所有任务为已完成并运行 `openspec validate improve-wechat-article-preview-and-drafts --strict`，确认通过后再进入 archive 流程。

## Workflow follow-up

- 用户验收通过后运行 `openspec archive improve-wechat-article-preview-and-drafts` 合并 delta 到 `openspec/specs/`。
- 既有在途 change `add-wechat-article-markdown-plugin` 的 theme/draft 需求与本变更的对应条目实施时取并集，不互相删改。
