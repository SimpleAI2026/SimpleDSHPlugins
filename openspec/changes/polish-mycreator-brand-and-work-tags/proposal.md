# Proposal

## Why

MyCreatorPlugin 工作台顶栏当前把品牌名与副标题「DeepSeek 创作控制台」并排展示，品牌区在窄宽度下更占空间，也与用户希望的单一品牌展示不一致；我的作品卡片右上角的类型标签（图片/视频）在紧凑卡片上既占用额外空间又与顶部 tab 重复，并且沿用与游戏工作台、设置项相同的 11px 徽标尺寸，影响作品本身的信息层级。同时，参考插件 `thirdparty/dsh-image-gen` 已内置 500+ Prompt 灵感案例，用户希望在 MyCreator 内直接浏览并带回图片或视频工作台，而不是另开插件；灵感卡片还需要提供「做同款」入口，按案例媒体类型自动分流到图片或视频模式。参考页面的蓝色色板与原生 `<select>` 不符合 MyCreator 的主题体系和控件契约，需要按 MyCreator 风格重新落地。

## What Changes

- 顶栏品牌区只展示 Logo 与 `MyCreator`，移除副标题徽标「DeepSeek 创作控制台」及其 `brandSubtitle` 文案和中英文词典条目，并清理只服务于该徽标的 CSS 规则。
- 顶栏设置入口由齿轮图标按钮改为文字按钮：中文显示「设置」、英文显示 `Settings`，保留原位置、无障碍名称与点击打开设置弹窗的交互，并移除仅图标按钮样式。
- 我的作品卡片右上角只保留状态圆点，移除与顶部 tab 重复的「图片」/「视频」类型文字；状态圆点与徽标尺寸收紧，规则只作用于媒体作品卡片（`.mc-work-badge`），不改动游戏工作台等其他 `.mc-tile-badge` 用法。
- 我的作品卡片上的操作按钮（设为参考、再次编辑、保存到本地、删除等）同步缩小到与灵感卡片「做同款」一致的 11px 字号、3px 9px 内边距；只作用于作品卡片操作区，不改动通用按钮。
- 新增与图片、视频并列且始终可见的「灵感」模式：把 `thirdparty/dsh-image-gen` 的 awesome-gpt-image-2 与 handraw-style 灵感快照只读拷贝进 MyCreatorPlugin 随包内置，参考其灵感页布局实现来源切换、搜索、分类筛选、分类导航、分组卡片网格与详情面板；不渲染顶部标题说明区，搜索区的搜索框、仅看收藏与分类筛选在同一行排列并共同占满整行，其中搜索框最宽；分类筛选使用 `JimengSelect`。
- 每张灵感卡片提供「做同款」标签操作：图片案例切换到图片模式并带入完整 Prompt，视频案例切换到视频模式并带入完整 Prompt；不自动生成、不改该模式其余草稿参数，也不误打开详情或灯箱。详情面板使用同一套「做同款」按媒体类型分流。
- 灵感详情保留复制 Prompt、收藏、打开来源与灯箱查看；全部灵感图片下载并压缩为单张不超过约 100KB 的 WebP，存放在 `assets/inspiration/` 并随包内置；图片统一通过插件同源路由按来源与案例 ID 读取本地资产，并有失败占位与重试。
- 灵感页完全使用 MyCreator 的 `--mc-*` / `--dsw-alias-*` 主题 token、`.mc-*` 样式作用域与明暗主题切换，不引入参考页的蓝色色板、`.dsh-ig-*` 类或原生 `<select>`。
- 同步更新 README 的模式表、工具表与功能说明，`package.json`/`locale/*.json` 的插件描述，以及 `NOTICE`/README 中的灵感数据来源与许可署名，使文档与五模式实现一致。
- 保持作品过滤、清理、灯箱详情、游戏与小说工作台、顶栏模式切换、DeepSeek 协作、返回对话等既有行为不变。

## Non-Goals

- 不改插件注册名与中英文产品名，不重命名现有模式。
- 不改变顶栏 Logo、模式切换、状态胶囊、设置按钮与「返回对话」按钮的布局与交互。
- 不调整作品卡片标题、模型/渠道元信息、操作按钮或其他徽标的尺寸。
- 不引入参考页的「检查更新 / 清理缓存」远端刷新与缓存管理界面、宝玉维度组合页签、Agent `find_inspiration` 工具、灵感图片一键作为参考图或自动入图库；本次只落地内置快照的浏览、检索、收藏与 Prompt 带入。
- 不新增视频素材或视频播放器；运行时不再从在线 URL 拉取灵感图片。
- 不新增或伪造视频 Prompt 素材：现有两份快照没有媒体类型字段时一律归一为图片；后续快照若提供 `mediaType: "video"` 的案例，则按视频分支分流。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、`thirdparty/` 既有样例及留档业务文件。

## Capabilities

### New Capabilities

- `mycreator-console-branding`：工作台顶栏品牌仅展示 `MyCreator`，不得再渲染副标题徽标；副标题文案不再随中英文词典下发。
- `mycreator-work-card-badges`：我的作品卡片状态圆点（不再显示类型文字）与操作按钮的紧凑尺寸契约，以及只影响媒体作品卡片的样式作用域。
- `mycreator-inspiration-gallery`：灵感模式入口与模式生命周期、500+ Prompt 内置快照（含媒体类型归一）、无页头布局与检索、卡片与详情的「做同款」按媒体类型带入图片或视频工作台、Prompt 复制/收藏、全部压缩图片本地加载、主题与 MyCreator 一致。

### Modified Capabilities

- （无；`openspec/specs/` 基线仍为空，本 change 以新增能力承载增量。另：本 change 扩展了 `integrate-mycreator-plugin` 中「仅四种模式」「`mycreator_open` 仅支持 `image`/`video`/`game`/`novel`」等表述，归档前需同步更新该 change 的 `mycreator-creation-modes`、`mycreator-workbench-ui` 与 `mycreator-agent-tools` 中相关 Requirement，避免主 specs 出现冲突。）

## Impact

- **代码面**：`MyCreatorPlugin/src/client/app/ConsoleShell.tsx`、`src/client/types.ts`、`src/client/i18n.ts`、`src/client/styles/style.css`、`src/client/ui/Icons.tsx`、`src/client/storage/works-storage.ts`、新增 `src/client/features/inspiration/`、`src/client/features/agent/AgentDrawer.tsx`、`src/client/features/media/MediaStudio.tsx`、`src/host/types.ts`、`src/host/tools/register.ts`、`src/host/llm/direct-text.ts`、`src/host/routes/`、新增 `src/host/inspiration/`（含只读拷贝的灵感快照数据与来源元数据）、`test/client-contract.test.mjs`、`test/host-contract.test.mjs`、`README.md`、`package.json`、`locale/*.json`、`NOTICE`、新增 `assets/inspiration/`、`scripts/download-inspiration-assets.mjs` 与 `scripts/compress-inspiration-assets.py`。
- **构建与产物**：`lib/client.js`、`lib/index.js` 由 `npm run build` 重新生成；Host 包会因内置 JSON 快照增大（约数 MB 量级）；`npm run verify` 仍为门禁。
- **兼容性**：`CreatorMode` 增加 `inspiration`，模式持久化与交接读取旧值仍回落到图片；`mycreator_open` 的 `mode` 枚举扩展但不改变既有模式语义。灵感案例的媒体类型字段缺省按图片处理，旧快照无需迁移；新增本地存储键使用 `v1` 后缀；不改变作品数据结构与生成路由。
