# Tasks

> 以下任务待用户批准后实施；当前仅完成 OpenSpec 规划。

## 1. 顶栏品牌收敛

- [x] 1.1 在 `MyCreatorPlugin/src/client/app/ConsoleShell.tsx` 移除 `.mc-brand-sub` 节点，使品牌区只渲染 Logo 与 `brand` 文本；验证组件中不再引用 `brandSubtitle`。
- [x] 1.2 在 `MyCreatorPlugin/src/client/i18n.ts` 删除中英文 `brandSubtitle` 键，并在 `src/client/styles/style.css` 删除 `.mc-brand-sub` 与 compact 隐藏规则；验证源码中不再出现 `brandSubtitle` / `mc-brand-sub`。

- [x] 1.3 将顶栏设置入口从齿轮图标按钮改为文字按钮，中文显示「设置」、英文显示 `Settings`，保留 `title`/`aria-label` 与打开设置弹窗的交互，移除 `.mc-icon-btn`；同步 README、OpenSpec 场景与客户端合同测试，并运行 `npm run build` 重新生成 `lib/client.js`。

## 2. 我的作品卡片标签缩小

- [x] 2.1 在 `.mc-work-badge` 规则中覆盖字号 10px、内边距 2px 6px、gap 4px，并新增 `.mc-work-badge .mc-tile-status-dot` 的 6px 圆点规则；验证通用 `.mc-tile-badge` 仍保持 11px、内边距 3px 9px、圆点 10px，游戏工作台徽标不受影响。
- [x] 2.2 在 `MyCreatorPlugin/test/client-contract.test.mjs` 增补断言：顶栏品牌区无副标题、作品类型标签的紧凑样式、游戏徽标仍使用基础尺寸；随后执行 `npm run build` 重新生成 `lib/client.js`，并运行 `node --test test/client-contract.test.mjs` 验证通过。

- [x] 2.3 将「我的作品」卡片操作区 `.mc-tile-actions` 内的「设为参考」「保存到本地」「再次编辑」「删除」等按钮缩小到与灵感卡片「做同款」一致：字号 11px、内边距 3px 9px、gap 4px；在客户端契约测试断言但不改变通用 `.mc-btn` 与其他工作台按钮。

- [x] 2.4 移除「我的作品」卡片右上角的「图片」/「视频」类型文字，只保留状态圆点（顶部 tab 已区分类型）；更新客户端合同测试与 README，并验证状态点颜色语义不变。

## 3. 灵感数据与 Host 能力

- [x] 3.1 将 `thirdparty/dsh-image-gen` 的 `awesome-gpt-image-2.json` 与 `handraw-style.json` 只读拷贝到 `MyCreatorPlugin/src/host/inspiration/data/`，实现带来源 ID、标签、仓库、版本、图片修订、署名与许可说明的目录模块；把每条案例归一为唯一字符串 id、安全图片路径与 `mediaType: 'image' | 'video'`（缺失或未知按图片处理），丢弃非法路径与重复 id；在 `test/host-contract.test.mjs` 验证合计不少于 500 条、字段完整、当前快照归一到图片且运行时不引用 `thirdparty/` 路径。
- [x] 3.2 在现有 `/api/mycreator` 动作面新增灵感目录动作，并注册 `/api/mycreator/inspiration-image` 同源路由，按现有路由生命周期注册与释放：只接受同源请求、`sourceId` 与 `caseId`，只读取本地压缩 WebP 资产，拒绝任意 URL、路径穿越与未知案例，返回 `image/webp` 与可缓存响应；验证 Host 合同测试覆盖本地读取、拒绝跨源/任意 URL/未知来源/非法案例、不发起外部网络请求，并验证路由卸载后不再处理请求。
- [x] 3.3 更新文档与产品描述：`MyCreatorPlugin/README.md` 首段、模式表、`mycreator_open` 工具表的模式列表与灵感模式说明（500+ Prompt 来源、离线 Prompt、图片来源、不提供远端刷新与缓存管理）；同步 `package.json` description 与 `locale/zh.json`、`locale/en.json` 的描述文案，保持插件名称不变；验证文档与实现及工具 schema 一致。
- [x] 3.4 在 `MyCreatorPlugin/NOTICE` 与 README 补齐 `thirdparty/dsh-image-gen` 及 awesome-gpt-image-2、handraw-style 两个数据源的仓库、版本、许可与署名说明；验证引用信息与快照元数据一致，且未修改 `thirdparty/` 原件。

- [x] 3.5 检查灵感图片在线地址：下载全部原图到缓存目录并压缩为单张不超过约 100KB 的 WebP，输出到 `MyCreatorPlugin/assets/inspiration/<sourceId>/...` 并加入 `package.json` 的 `files`；新增 `scripts/download-inspiration-assets.mjs`、`scripts/compress-inspiration-assets.py` 与 `assets:inspiration` 脚本，更新 README/NOTICE 的图片说明；在 Host 合同测试验证全部 976 条案例的本地 WebP 存在且不超过 100KB、本地图片请求不访问外网。

## 4. 灵感页面与模式集成

- [x] 4.1 实现 `src/client/features/inspiration/InspirationView.tsx` 与 `style.css` 中 `.mc-*` 样式：来源切换、搜索、`JimengSelect` 分类筛选、分类导航、按分类分组卡片网格、卡片「做同款」按钮标签与详情「做同款」操作、右侧粘性详情、窄布局单列、灯箱、复制 Prompt、收藏与仅看收藏、加载/空/错误/图片占位重试；「做同款」点击阻止冒泡并按媒体类型触发分流回调，不误开灯箱，按钮可聚焦且支持键盘激活；目录首次成功加载后在会话内缓存，搜索预归一化并 memo；收藏通过 `works-storage.ts` 版本化键读写并支持失败降级；所有文案走中英词典，颜色/背景/边框/圆角只取主题 token；在 `test/client-contract.test.mjs` 增补布局、筛选、无原生 `<select>`、收藏持久化、键盘激活与样式隔离断言，运行 `npm run build` 后执行 `node --test test/client-contract.test.mjs`。
- [x] 4.3 按用户反馈移除灵感搜索区的「全部风格」「全部场景」下拉，删除对应的状态、选项、词典与样式列，保留搜索、收藏与分类筛选；验证客户端契约测试只允许分类 `JimengSelect`，并执行 `npm run build` 与契约测试通过。

- [x] 4.2 将 `MediaStudio` 的图片/视频草稿状态提升到 `ConsoleShell` 共享，并在模式分支中接入 `inspiration` 页面；实现 `onUsePrompt(prompt, mediaType)` 按案例媒体类型切到图片或视频模式，只更新对应草稿的 `prompt` 字段，不触发生成、不改模型/比例/时长等参数。同步为 `CreatorMode`/`CREATOR_MODES`/`visibleModes`/`resolveVisibleMode`、Host 类型、`mycreator_open` 枚举与描述、直连文本模式校验、协作抽屉 `MODE_PROMPTS.inspiration = []`、`modeInspiration` 中英标签与模式图标加入 `inspiration`；把现有按模式下标断言改为按标签/模式 key 查找并更新为五模式顺序（图片/视频/灵感/游戏/小说），同时更新 Host 合同测试中的 `mycreator_open` 枚举断言；验证隐藏游戏/小说不影响灵感、模式持久化与返回对话恢复、图片与视频夹具点击「做同款」后分别切到对应模式和提示词且生成调用数为 0，并执行 `npm run build` 与合同测试。

- [x] 4.4 按用户反馈移除灵感页顶部「Prompt inspiration」「灵感素材」及副标题说明区，删除相关词典与样式；将搜索框、仅看收藏与分类筛选放在同一行并共同占满整行，搜索框最宽，并验证客户端合同测试覆盖无页头与单行布局。

- [x] 4.5 按用户反馈压缩灵感卡片高度：将卡片 `{分类} {图片或者视频}` 标签行与「做同款」按钮合并为同一行，左侧展示 `{图片或者视频}·{分类}`，右侧展示「做同款」，删除独立按钮行样式；同步 README、OpenSpec 场景与客户端合同测试，并运行 `npm run build` 重新生成 `lib/client.js`。

## 5. 构建与整体验证

- [x] 5.1 在 `MyCreatorPlugin/` 执行 `npm run verify`，验证 typecheck、build 一致性、bundle 检查与全部合同测试通过；确认 `lib/index.js` 包含灵感快照与路由、`lib/client.js` 不包含快照 JSON，`assets/inspiration/` 中全部压缩 WebP 资产随包发布，且源码与产物均无 `.dsh-ig-*` 样式或原生 `<select>` 回归。

## Workflow follow-up

- 实施前/归档前同步 `integrate-mycreator-plugin` 的 `mycreator-creation-modes`、`mycreator-workbench-ui`、`mycreator-agent-tools` 中「仅四种模式」「默认只展示图片和视频」「`mycreator_open` 仅支持四个 mode 值」等 Requirement，纳入灵感模式；并核对 `polish-mycreator-ui-theme-channels` 的顶部模式配色条款。
- 用户验收通过后运行 `openspec archive polish-mycreator-brand-and-work-tags`。
