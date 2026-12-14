# Design

## Context

当前顶栏品牌区由 `ConsoleShell.tsx` 渲染为 Logo + `brand`（`MyCreator`）+ `brandSubtitle`（`DeepSeek 创作控制台` / `DeepSeek Creator Console`）三段，副标题样式 `.mc-brand-sub` 在 compact 布局下另有隐藏规则。我的作品卡片的类型标签复用通用 `.mc-tile-badge`（11px、内边距 3px 9px）并以 `.mc-work-badge` 叠加状态圆点（10px、间距 6px）；同一基础徽标类也用于游戏工作台卡片。参考插件 `thirdparty/dsh-image-gen` 的灵感页由 `inspiration-view.tsx` / `inspiration-style.ts` 实现，随包提供 awesome-gpt-image-2（541 条）与 handraw-style（435 条）两份 JSON 快照；两份快照都没有媒体类型字段，当前案例视觉全部是图片。其页面使用独立蓝色色板、`dsh-ig-*` 类名与原生 `<select>`。MyCreator 现有模式由 `CreatorMode`、`CREATOR_MODES` 与 `resolveVisibleMode` 驱动持久化、交接与回退，样式统一来自 `style.css` 的 `--mc-*` 令牌，媒体表单草稿保存在 `MediaStudio` 组件本地状态。详见 proposal.md 的动机。

跨 change 约束：`integrate-mycreator-plugin` 的 `mycreator-creation-modes`、`mycreator-workbench-ui` 与 `mycreator-agent-tools` 目前仍写明四模式、默认只展示图片/视频、`mycreator_open` 仅支持四个 mode 值；本 change 新增第五模式后必须在实施/归档前与这些 Requirement 对齐，否则主 specs 会互相矛盾。`polish-mycreator-ui-theme-channels` 的顶部模式配色条款也需在归档时确认覆盖灵感入口。

## Goals / Non-Goals

**Goals:**

- 顶栏品牌区只呈现 `MyCreator`，并移除只为副标题服务的组件、词典与样式代码。
- 我的作品卡片的类型标签缩小一档，且不影响其他工作台的徽标。
- 在 MyCreator 内提供与图片/视频并列的灵感模式，内置 500+ Prompt 快照并支持检索、收藏与带入图片或视频工作台。
- 灵感卡片与详情提供「做同款」，按案例媒体类型分流到图片或视频模式并带入对应 Prompt。
- 灵感页参考原页面的信息架构与交互，但视觉、控件和主题完全遵循 MyCreator 体系。
- 保持构建产物与源码合同测试同步，不引入新依赖或未记载的 DSH API。
- 文档、工具表、插件描述、来源许可与既有 change 规格在实施收尾前与五模式实现保持一致。

**Non-Goals:**

- 不改动插件 bundle 形态、配置 schema、模型渠道与生成长任务链路；新增 Host 路由只服务灵感素材与图片读取。
- 不实现参考页的「检查更新 / 清理缓存」远端刷新与缓存管理界面、宝玉维度组合页签、Agent `find_inspiration` 工具，也不提供灵感图片作为参考图或自动进入作品库的操作。
- 不调整通用 `.mc-tile-badge` 的基准规格，不改动画像/模式徽标等其他用法。
- 不修改插件注册名与中英文产品名；README、`package.json` 描述与 `locale/*.json` 描述只同步补充灵感模式与数据来源，不重命名产品。
- 不新增或伪造视频 Prompt 数据源，也不为灵感卡片增加视频播放器；视频分流只在案例声明为视频类型时生效，卡片仍使用现有图片标识作为预览。
- 不把未压缩的原图纳入发行物，仅发布压缩后的本地资产；不改变参考页远端刷新/缓存管理不落入本插件的决定。
- 不修改 `thirdparty/` 既有样例与留档业务文件。

## Decisions

1. **直接移除副标题而不是改为隐藏。** 需求是「只需要展示 MyCreator」，保留一个永不显示的节点或词典键会留下死代码。删除 `ConsoleShell.tsx` 的 `.mc-brand-sub` 节点、`i18n.ts` 中英文 `brandSubtitle` 键以及 `style.css` 的 `.mc-brand-sub` 与 compact 隐藏规则。备选方案是仅加 `display: none`；会让翻译与样式继续漂移，不采用。
2. **紧凑尺寸以 MediaStudio 专属的 `.mc-work-badge` 为作用域，并移除类型文本。** 现有 DOM 已用 `mc-work-badge` 标记媒体作品卡片，且该 class 只出现在 `MediaStudio.tsx`。作品卡片右上角只渲染状态圆点，不再渲染 `kindImage` / `kindVideo` 文本；覆盖内边距 2px 6px、gap 4px，并用 `.mc-work-badge .mc-tile-status-dot` 将圆点改为 6px。备选方案是改 `.mc-tile-badge` 基准值；会连带缩小游戏工作台徽标，违背需求，不采用。
3. **保持右上角定位不变。** `.mc-tile-media .mc-tile-badge` 的 top/right 9px 与现有合同测试断言继续有效，只收紧标签自身尺寸。备选方案是同步缩小定位偏移；需求只要求标签缩小，避免影响卡片视觉平衡，不采用。
4. **验证走源码与构建产物双层。** Client 合同测试加载 `lib/client.js`，因此改源码后必须运行 `npm run build` 再跑测试；合同测试新增顶栏无副标题、作品标签紧凑尺寸与游戏徽标保持原规格的断言。备选方案是只测源码字符串；无法验证构建产物实际渲染，不采用。
5. **灵感作为第五个常驻 `CreatorMode`，而非独立视图状态。** 在 `CreatorMode` 与 `CREATOR_MODES` 中把 `inspiration` 放在 `video` 之后，`visibleModes` 对它无条件放行，`resolveVisibleMode` 接受该值并让旧持久化/交接中的未知值仍回落图片；同步扩展 Host `CreatorMode`、`mycreator_open` 的枚举与描述、直连文本模式校验和模式图标。协作抽屉的 `MODE_PROMPTS` 为 `inspiration` 提供空数组，不新增无上下文依据的专属快捷指令，保留通用发送框。游戏/小说可见性开关继续只控制那两个模式。备选方案是单独维护 `inspirationOpen` 状态；会绕过现有模式持久化、交接与 Host 心跳，导致恢复和工具打开不一致，不采用。
6. **灵感数据以 Host 侧只读快照随包内置并归一媒体类型与安全字段。** 把两份 JSON 快照从 `thirdparty/dsh-image-gen` 拷贝到 `MyCreatorPlugin/src/host/inspiration/data/`，附来源 ID、标签、仓库、版本、图片修订、署名与许可元数据；由 Host 解析校验后通过现有 `/api/mycreator` 动作面（新增 `inspirations` 类动作）下发给 Client。目录模型为每条案例产出唯一字符串 id、安全图片路径与 `mediaType: 'image' | 'video'`，源数据缺失或未知媒体类型一律归一为 `image`；非法路径、重复 id 与超限 Prompt 按参考插件规则丢弃。当前两份快照均为图片。Client 首次成功加载后在会话内复用目录缓存，切出灵感再返回不重复传输；失败时允许重试。Client bundle 不打包这两份 JSON，运行时也不读取 `thirdparty/`。备选方案是让 Client 直接导入快照；会复制数据到前端产物并增加启动解析成本，不采用。
7. **全部灵感图片压缩为 <=100KB 的本地 WebP 资产。** 通过 `scripts/download-inspiration-assets.mjs` 把快照引用的原图下载到缓存目录，再用 `scripts/compress-inspiration-assets.py`（Pillow）以 WebP 自适应质量与尺寸压缩，保证单张不超过 100KB 且保留透明通道需要；输出到 `assets/inspiration/<sourceId>/<原路径去扩展名>.webp` 并加入 `package.json` 的 `files`，运行时可离线加载。沿用现有 `connection.fetch.register` 增加 `/api/mycreator/inspiration-image`，与 asset 路由同生命周期注册和释放：只接受 `sourceId` 与 `caseId`，校验同源请求与内置案例，只读取本地压缩资产，拒绝任意 URL、路径穿越与未知案例，返回 `image/webp` 与可缓存响应；不再回退在线 URL。备选方案是保留远程大图回退；用户明确要求全部下载并压缩至 100KB 内，且离线更可靠，不采用。备选方案是保留原图格式仅压缩；PNG/JPEG 难以统一保证 100KB 且体积更大，不采用。
8. **参考布局但不复用参考样式与原生控件，卡片带「做同款」标签。** 新建 `InspirationView`，以 `.mc-*` 类并入 `style.css`，只从 `--mc-*` / `--dsw-alias-*` 取色；采用参考页的「来源切换 + 搜索与筛选 + 分类导航 + 分组卡片网格 + 右侧粘性详情」信息架构，窄布局改为单列；不渲染顶部 kicker、标题与副标题说明区。搜索区只保留搜索框、仅看收藏与分类筛选，三者在同一行排列并共同占满整行、搜索框最宽；分类筛选使用 `JimengSelect`，保持既有「控制台不使用原生 `<select>`」契约；搜索仍匹配 Prompt 与风格/场景标签，但不再提供「全部风格」「全部场景」选择。每张卡片渲染可聚焦的「做同款」标签按钮，支持键盘激活，点击先阻止事件冒泡再触发 Prompt 带入，不改变卡片点击只选中详情、点图只开灯箱的既有交互。搜索预生成小写匹配串并以 memo 过滤，卡片按批渐进渲染（IntersectionObserver）并使用 `content-visibility`，图片懒加载。参考页的蓝色色板与 `.dsh-ig-*` 样式不拷入；中文标签可复用其现有词条映射，所有 UI 文案走 `ctx.locale` 中英词典。
9. **「做同款」按媒体类型分流，Prompt 带入通过提升草稿状态完成。** 把 `MediaStudio` 的图片/视频草稿状态提升到 `ConsoleShell`（或等价共享层）并由其传给 `MediaStudio`，使切到灵感再回到图片或视频时模型、比例等草稿不丢失。`InspirationView` 的卡片标签与详情「做同款」调用同一个 `onUsePrompt(prompt, mediaType)`；`ConsoleShell` 根据归一后的媒体类型切到图片或视频模式，只更新对应模式草稿的 `prompt` 字段，绝不触发 `handleRun`，也不改动该模式其他参数。当前快照全部归一为图片，因此默认走图片分支；视频分支用媒体类型为视频的合同测试夹具验证。备选方案是按案例 id 或 URL 扩展名临时猜测类型；扩展名在视频案例中不可靠，不采用。
10. **收藏按「来源 + 案例」存储，并复用现有存储封装。** 通过 `works-storage.ts` 增加版本化键（如 `mycreator.inspiration_favorites.v1`）保存 `sourceId::caseId` 集合，支持仅看当前来源收藏；读写失败时降级为会话内 `Set`，不阻断浏览与带入。备选方案是只存案例 id；两个来源可能出现同名 id，不采用。
11. **测试覆盖 UI 与路由两端，并消除模式索引硬编码。** Host 合同测试断言内置快照数量不少于 500、来源元数据完整、媒体类型归一、`mycreator_open` 枚举包含 `inspiration`、全部压缩图片资产已内置且不超过 100KB、本地图片请求不发起外网请求、路由拒绝任意 URL/未知来源/非法案例；Client 合同测试按模式标签或模式 key 选择入口，更新五模式顺序为「图片」「视频」「灵感」「游戏」「小说」及默认可见集合，新增灵感入口常驻与持久化、无页头与搜索区整行布局、筛选与 `JimengSelect`、收藏持久化、卡片与详情「做同款」在图片案例与视频夹具下分别切到图片/视频模式且不触发生成、主题/类名隔离与图片失败占位。备选方案是沿用现有固定下标断言；新增模式会静默改错被测对象，不采用。

12. **作品卡片操作按钮复用「做同款」紧凑规格。** 在 `.mc-tile-actions` 作用域内覆盖 `.mc-btn` 为字号 11px、内边距 3px 9px、gap 4px、字重 600，与 `.mc-insp-make` 保持一致；通用 `.mc-btn`、顶栏与表单按钮不变。备选方案是直接修改 `.mc-btn` 基准；会改变整个工作台按钮密度，不采用。

## Risks / Trade-offs

- [副标题移除后品牌区视觉更空] → 品牌区保留 Logo、字重与模式切换；符合「只展示 MyCreator」，不额外加替代文案。
- [作品标签缩小后在低分屏更难读] → 保留 10px 字号、足够对比度与圆点颜色语义，仅收紧留白与圆点；不降到更小字号。
- [构建产物未重建导致测试与线上不一致] → 任务中明确先 `npm run build` 再跑 `test/client-contract.test.mjs`，并保留 `npm run verify` 门禁。
- [Host 包因约 1.8MB JSON 快照与本地压缩图片资产增大] → 快照只在 Host 侧导入，图片全部压缩为 <=100KB WebP 并纳入 package files；构建后验证产物加载与包体。
- [本地资产下载或压缩不完整] → 下载与压缩脚本逐张校验并失败退出，Host 合同测试遍历全部 976 条案例确认本地 WebP 文件存在且不超过 100KB。
- [近千张卡片与远程图片同时加载拖慢页面] → 分批渲染、`content-visibility`、图片懒加载与失败占位；不在本次引入虚拟列表依赖。
- [本地图片资产缺失或损坏] → 压缩脚本逐张校验并失败退出，Host 路由只读本地且合同测试覆盖全部资产；失败时只降级图片区域，Prompt 与筛选仍可用。
- [新增模式破坏既有模式断言与工具枚举] → 更新合同测试、Host 工具枚举与文本模式校验；保留旧模式语义与未知模式回退图片。
- [切到灵感再返回导致草稿丢失] → 草稿状态升至 ConsoleShell 共享；任务中验证带入后只改变提示词。
- [参考数据来源与许可标注遗漏] → 数据快照保留来源仓库、版本与条目署名，并在 README/元数据中说明来源；不修改 thirdparty 原件。
- [既有 change 规格与本 change 冲突] → 在实施/归档前同步更新 `mycreator-creation-modes`、`mycreator-workbench-ui`、`mycreator-agent-tools` 的四模式与工具枚举表述，并把该协调列为任务跟进项。
- [既有测试大量按模式下标断言] → 将模式相关断言改为按标签/模式 key 查找，新增灵感测试使用同一选择方式，避免新增 tab 后错位通过。
- [新页面样式偏离 MyCreator 主题] → 只用 `--mc-*` / `--dsw-alias-*` 与 `.mc-*` 类，合同测试检查不存在 `.dsh-ig-*` 与参考页蓝色硬编码，并验证明暗主题切换。
- [当前快照均为图片导致视频分支缺少真实数据] → 目录模型强制归一 `mediaType`，用声明视频类型的合同测试夹具覆盖视频分流；后续接入视频快照无需改页面分流逻辑。

## Migration Plan

无数据或配置迁移；`CreatorMode` 新增 `inspiration`，旧持久化值与未知值仍回落到图片，新增收藏键为独立版本化键。批准后按 tasks 拷贝快照、实现模式与路由、加入灵感页面并补充合同测试，重建 `lib/client.js` / `lib/index.js` 后运行 `npm run verify`；如需回滚，恢复模式枚举、删除新增路由与页面文件并重新构建即可。
