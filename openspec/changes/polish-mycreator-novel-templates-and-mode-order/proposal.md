# Proposal: 优化 MyCreator 小说书架、增加经典提纲模板、作品卡删除与模式顺序调整

## Why

MyCreatorPlugin 当前（`0.9.0`）的小说「我的作品」书架只有一个原创武侠模板，题材偏窄；想按经典结构（三幕、英雄之旅等）开书的作者只能从空白小说起步，自己搭总纲。书架的卡片、模板区与新建弹窗样式也较朴素：模板卡只有文字，没有分组和结构提示。同时，作品登记一经创建就无法移除——测试书、误建书、目录已失效的卡片会永久占据书架。另外，顶栏模式顺序目前是 `图片 · 视频 · 灵感 · 游戏 · 小说`，而灵感库是创作的起点，用户希望它排在最前，并把小说排在游戏之前。

## What Changes

1. **小说书架样式优化**（仅限 `MyCreatorPlugin/src/client/features/narrative/` 中书架、模板区、新建弹窗相关样式与文案）：
   - 书架分为「我的作品」与「模板」两个有标题的区域；模板区进一步分「经典提纲」「题材模板」两组。
   - 模板卡展示名称、一句话简介、结构标签（如「3 幕」「15 节拍」）与进入提示；点击模板卡后的模板启动页同样展示结构标签与预填说明（新建小说弹窗仍只创建空白小说，模板入口仍是模板卡）。
   - 作品卡统一封面比例、标题截断、统计行与操作区的间距，补齐悬停、键盘焦点、深浅主题、`prefers-reduced-motion` 和 360 CSS px 窄屏表现。
2. **新增 5 个经典小说提纲模板**（均为原创范例内容 + 公开通用的叙事结构方法，不收录任何既有作品的正文、角色或情节）：
   - 三幕式结构（`three-act-structure`）
   - 英雄之旅（`heros-journey`，12 阶段）
   - 救猫咪节拍表（`save-the-cat`，15 个节拍）
   - 起承转合（`qi-cheng-zhuan-he`）
   - 雪花写作法（`snowflake-method`）

   每个模板与现有武侠模板一致，初始化时预填可编辑的总纲（含该结构的各节点说明与示例填写）、首章细纲、人物卡、世界观与文风基准；不生成正文、不调用模型；支持既有的「生成首章 / 生成下一章」快捷续写。
3. **作品卡可删除**：每张作品卡增加删除按钮，二次确认后从当前 profile 的小说书架中移除登记，并清理插件自有的封面数据及模板关联；**不删除**磁盘上的作品目录、DSH 空间或会话。存在进行中的运行时拒绝删除；目录已失效（`available: false`）的作品卡同样可删除。
4. **顶栏模式顺序**改为 `灵感 · 图片 · 视频 · 小说 · 游戏`。灵感、图片、视频仍始终可见，小说、游戏仍由外观开关控制；**默认进入模式改为灵感**（首次打开、无已保存模式或已保存模式无效/被隐藏时进入灵感）；已保存的有效模式、交接状态与各模式功能不变。
5. 发布准备：MyCreatorPlugin 递增 MINOR 版本，同步 lockfile、README、发布说明与 `lib/` 构建产物。

## Capabilities

### New Capabilities

- `mycreator-mode-navigation`: 顶栏创作模式的固定顺序与可见性规则（灵感、图片、视频、小说、游戏）。
- `mycreator-novel-classic-templates`: 经典提纲模板目录、各模板初始化内容、版本锁定及与现有武侠模板共存的规则。
- `mycreator-novel-work-deletion`: 从小说书架移除作品登记的确认、范围、拒绝条件与清理规则。
- `mycreator-novel-shelf-style`: 小说书架、模板区与新建弹窗的信息结构、分组和响应式/可访问性样式要求。

### Modified Capabilities

<!-- 当前 openspec/specs/ 尚无归档基线，本变更沿用仓库既有做法：以新能力 ADDED 表达，不对未归档能力写 MODIFIED。 -->

## Impact

- 代码（批准后实施）：`MyCreatorPlugin/src/client/types.ts`（`CREATOR_MODES` 顺序）、`src/client/app/ConsoleShell.tsx`（顶栏）、`src/client/features/narrative/*`（书架、模板区、卡片删除按钮、样式、新建弹窗）、`src/client/i18n.ts` 与 `locale/*`（中英文案）、`src/shared/novel-template.ts`（模板白名单泛化）、`src/host/novel/templates.ts` 与新增 `src/host/novel/templates/*-v1.ts`（模板种子）、`src/host/novel/library.ts`（删除）、`src/host/routes/api.ts`（新增 `novel_library_delete` 动作）、`lib/` 构建产物。
- 测试：`test/novel-library*.test.mjs`、`test/novel-wuxia-quick-client.test.mjs`、`test/client-contract.test.mjs` 等需新增/调整用例。
- 文档：`MyCreatorPlugin/README.md`（顶栏顺序、模板与删除说明）、`skills/mycreator-creator/SKILL.md`（模式列举顺序）、`docs/dsh-market-submission.md`（版本引用若存在）。
- 版本：`dsh-mycreator-plugin` `0.9.0` → `0.10.0`（新增用户可见能力，MINOR）；`Star500Plugin` 不受影响，不 bump。
- 依赖：不新增依赖；不涉及 DSH API 变更。

## 范围外（明确不做）

- 不删除用户磁盘上的作品目录、DSH 空间或会话；不提供「重新导入已移除作品」入口（原目录仍非空，不能作为新建小说的专用空目录，需在界面说明中明示）。
- 不批量删除、不回收站/撤销；不改动图片、视频、灵感、游戏模式的功能。
- 不修改小说工作台详情页（文件面板、阅读预览）的布局；该部分仍归 `add-mycreator-wuxia-template` 的 3.3 任务。
- 不改变七阶段单章流水线、审稿与提交规则；不引入新的模型调用。
- 不改变外观开关的默认值与存储键；已保存的有效模式不被覆盖。

## 假设（待审阅时确认）

- 「删除」按「从书架移除」实现，而不是删除磁盘文件——不可逆的文件删除风险高；如需彻底删除文件，应另起变更。
- 默认进入模式改为「灵感」（用户已确认）：仅影响没有有效已保存模式的场景，不迁移已有用户的已保存模式。
- 经典提纲模板沿用现有「从模板卡进入、每个模板在书架上关联一部作品（多部时让用户选择）」的模型，不新增关联语义，也不在新建弹窗里增加模板选择。
- 「经典的小说提纲」理解为通用叙事结构模板（上述五种）；若希望增减（如网文升级流、七点结构），在审阅时调整即可。
