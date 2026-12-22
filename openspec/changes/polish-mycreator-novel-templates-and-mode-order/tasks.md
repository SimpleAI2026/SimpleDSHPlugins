# Tasks

**用户已批准实施**（确认点：删除仅移除登记；默认进入灵感；经典提纲为通用叙事结构；0.9.0 → 0.10.0；Star500Plugin 不动）。不 `git commit` / `push`。

## 1. 顶栏模式顺序

- [x] 1.1 将 `src/client/types.ts` 的 `CREATOR_MODES` 重排为灵感、图片、视频、小说、游戏；把默认进入模式改为灵感（`resolveVisibleMode` 兜底、`works-storage.ts` 的 `loadMode` 默认、`index.tsx` 初始 `activeMode`），确认已保存的有效模式仍原样恢复、交接校验不变；外观设置中小说/游戏开关的排列同步。
- [x] 1.2 在 `test/client-contract.test.mjs` 增加用例：默认顺序、默认进入灵感、仅开小说、仅开游戏、两者全开、已保存视频/图片原样恢复、被隐藏的游戏回退到灵感；中英文顺序一致。
- [x] 1.3 更新 `README.md` 中「顶栏在图片、视频之后提供灵感入口」等描述及 `skills/mycreator-creator/SKILL.md` 的模式列举顺序。

## 2. 模板模型泛化与经典提纲模板

- [x] 2.1 将 `src/shared/novel-template.ts` 的模板 ID 泛化为白名单集合（含 `three-act-structure`、`heros-journey`、`save-the-cat`、`qi-cheng-zhuan-he`、`snowflake-method` 与既有 `wuxia-borderlands`），为 `NovelTemplateOption` 增加 `group` 与 `structureKey`；同步 `isTemplateOption` 与 `novelLibraryTemplates` 返回值；测试覆盖未知 ID 拒绝、缺字段目录被客户端拒绝、重复 ID 拒绝及武侠回归。
- [x] 2.2 编写并审看五个模板的 v1 种子（`src/host/novel/templates/<id>-v1.ts`）：总纲（节点说明 + 占比 + 「示例，请替换」的原创示例）、首章细纲、人物卡、世界观、文风基准及默认写作指引；确认全为原创、无既有作品文本/角色/情节；在 `templates.ts` 注册并锁定版本。
- [x] 2.3 模板质量测试：每个模板的节点数量（3 幕转折 / 12 阶段 / 15 节拍 / 4 段 / 雪花递进步骤）、首章细纲四项实质内容通过既有检查、初始状态零进度、重试沿用同版本、旧版种子保持、冲突不覆盖。
- [x] 2.4 补充中英文文案（名称、简介、结构标签、预填说明）至 `src/client/i18n.ts` 与 `locale/*`；模板启动面板与工作台快捷续写入口（`NovelWorkbench`/`NovelQuickGenerate` 中写死的武侠判断）支持全部内置模板，快捷续写端到端用确定性夹具验证（不发真实模型请求）。

## 3. 作品卡删除

- [x] 3.1 Host：在 `src/host/novel/library.ts` 增加 `delete(novelId)`（`mutation()` 内移除条目与 `templateTargets` 引用、登记落盘后尽力清理封面文件、不调用 `verify`）；在 `novel/service.ts` 增加只读 `hasActiveRun`；新增路由 `novel_library_delete`（要求 `confirm: true`）。测试覆盖：移除登记、目录与文件保留、封面清理、模板关联清除、失效作品可删、进行中拒绝、重复/不存在、写入失败回滚、并发启动运行竞态。
- [x] 3.2 客户端：作品卡删除按钮（可访问名称含书名）与 `NovelDeleteDialog`（范围说明、取消、提交中禁用、失败重试、拒绝原因）；成功后刷新书架、清理封面缓存、恢复焦点。测试覆盖取消零调用、失败重试、失效卡、最后一部作品、重复点击。
- [x] 3.3 更新 `skills/mycreator-creator/SKILL.md` 与 README 中关于「作品卡」的说明：删除仅移除登记、不删文件，以及原目录不能直接作为新建小说空目录。

## 4. 书架样式

- [x] 4.1 `NovelLibrary` 增加「我的作品」「模板」区域标题；`NovelTemplateShelf` 按分组渲染「经典提纲」「题材模板」，模板卡增加结构标签；模板启动页展示同样的结构标签与预填说明（新建弹窗不变）。
- [x] 4.2 在 `novel-library.css` 内完成作品卡统一封面比例/标题截断/间距、删除按钮定位与悬停/触屏/窄屏规则、焦点环、`prefers-reduced-motion`；确认不触碰 `NovelWorkbench.tsx` 及其样式、不影响其他模式。
- [ ] 4.3 GUI 人工验收：浅/深主题、宽屏与 360 CSS px、键盘 Tab 顺序与焦点环、长书名/长简介、触屏常驻删除按钮；记录实际检查范围。

## 5. 发布准备与验收

- [x] 5.1 按 AGENTS.md 4.1：`dsh-mycreator-plugin` 升至 `0.10.0`，同步 `package.json`、`package-lock.json`（顶层与 `packages[""]`）、README、`docs/dsh-market-submission.md` 版本引用；不 bump Star500Plugin；仓库根执行版本一致性扫描命令。
- [x] 5.2 在 `MyCreatorPlugin/` 内运行 `npm run build` 与 `npm run verify`（含 `check:build`），提交重新生成的 `lib/`；运行本变更与全仓 `openspec validate --strict`。
- [ ] 5.3 在真实 DSH Host 中核对：顶栏顺序、五个模板建书、删除后目录文件仍在、模板关联重置、进行中运行拒绝；真实模型调用如需补验先获用户确认。

验证记录：`dsh-mycreator-plugin` `0.10.0`，在插件目录运行 `npm run build` 与 `npm run verify`（类型检查、`check:build`、`check:bundle` 与 388 项测试）全部通过；`openspec validate polish-mycreator-novel-templates-and-mode-order --strict` 与 `openspec validate --all --strict` 通过；`Star500Plugin` 未改动，仍为 `0.2.0`。4.3、5.3 未勾选：需要在重载后的真实 DSH 桌面/Web GUI 里人工检查浅深主题、宽屏与 360 CSS px、键盘焦点、触屏删除按钮，以及五个模板建书、移除后目录文件仍在、进行中运行拒绝移除；本轮没有发真实模型请求。

实施中与原设想不同之处：新建小说弹窗本来就只创建空白小说，模板入口是模板卡，因此未给弹窗增加模板选择，结构标签展示在模板卡与模板启动页；默认进入灵感，并同步改了 `works-storage` 的 `loadMode` 默认值；`locale/*.json` 的插件简介未改。
