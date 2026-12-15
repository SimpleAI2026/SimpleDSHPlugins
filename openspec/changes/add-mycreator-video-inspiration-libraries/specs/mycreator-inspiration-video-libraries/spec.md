# Spec Delta

## Purpose

为 MyCreator 灵感页提供 Seedance、广告视频、其他视频三个独立视频案例库页签，让用户按模型系列与用途浏览视频 Prompt，并复用统一案例的按库加载、检索、署名、收藏与「做同款」能力。

## ADDED Requirements

### Requirement: 视频案例库以三个一级页签提供

灵感页 MUST 在 GPT Images、Nano Banana、风格图鉴之后，按固定顺序提供 Seedance、广告视频、其他视频三个一级案例库页签，分别使用稳定 ID `seedance`、`ad-video`、`other-videos`。MUST NOT 再显示或提供旧的 `videos`「视频创作」页签。页签名称 MUST 使用本地化文本，切换页签 MUST 不改变当前创作模式为灵感。

#### Scenario: 首次进入显示六个案例库页签

- **WHEN** 用户打开灵感模式并成功读取库索引
- **THEN** 素材区顶部依次显示「GPT Images」「Nano Banana」「风格图鉴」「Seedance」「广告视频」「其他视频」六个页签，默认选中第一个页签

#### Scenario: 视频页签文案随界面语言切换

- **WHEN** 用户把界面语言切换为英文
- **THEN** 视频页签显示「Seedance」「Video Ads」「Other Videos」，不显示上游仓库名

#### Scenario: 旧的视频创作页签不再存在

- **WHEN** 用户打开灵感页并查看全部页签
- **THEN** 不存在 ID 为 `videos` 或名为「视频创作」「Video Creation」的页签，也无法切回该库

#### Scenario: 切换视频页签不改变创作模式

- **WHEN** 用户在灵感模式中从 Seedance 切到广告视频
- **THEN** 当前仍处于灵感模式，模式持久化值与「返回对话」等既有模式行为保持不变

### Requirement: 三个视频库的内容边界

Seedance 库 MUST 只收录 Seedance 2、2.5 等 Seedance 系列的已准入案例；广告视频库 MUST 只收录广告视频来源；其他视频库 MUST 收纳不属于前两库的已准入视频案例（Grok Imagine、Hailuo 3、Wan 3.0）。每条案例 MUST 只出现在一个视频库，且 `type` MUST 为 `video`。

#### Scenario: Seedance 库只包含 Seedance 系列

- **WHEN** 用户加载 Seedance 案例库
- **THEN** 可看到来自 YouMind Seedance 2.0、kinovi Seedance 2.5 与 Ofox Seedance 2.5 的案例，且不出现 GokuScraper、Hailuo、Wan、Grok Imagine 或广告视频案例

#### Scenario: 广告视频库只包含广告来源

- **WHEN** 用户加载广告视频案例库
- **THEN** 案例全部来自 `awesome-ad-video-prompts`，不出现 Seedance、Grok Imagine、Hailuo 或 Wan 案例

#### Scenario: 其他视频库收纳剩余已准入视频

- **WHEN** 用户加载其他视频案例库
- **THEN** 可看到 YouMind Grok Imagine 与 Ofox Hailuo 3 / Wan 3.0 案例，且不出现 Seedance 或广告视频案例

#### Scenario: 单一来源拆分后不重复归属

- **WHEN** 构建产物同时加载三个视频库并比较案例 ID
- **THEN** 同一个 Ofox 案例只出现在一个视频库，三个视频库之间不存在重复案例 ID

### Requirement: 视频案例库按需加载与错误隔离

客户端 MUST 先根据索引显示六个页签，只在选中某个视频库时读取该库案例，成功后在当前会话内缓存。单个视频库加载失败 MUST 只在该库内容区显示错误与重试，MUST NOT 阻断其他案例库、Prompt 复制或既有收藏。

#### Scenario: 首次选中视频库只加载该库

- **WHEN** 用户从 GPT Images 首次切到 Seedance
- **THEN** 客户端请求 Seedance 的案例数据，不读取广告视频与其他视频的案例

#### Scenario: 切换视频库后复用会话缓存

- **WHEN** 用户从 Seedance 切到广告视频再切回 Seedance
- **THEN** 第二次进入 Seedance 直接使用会话中已加载的案例，不再次请求其案例数据

#### Scenario: 单个视频库失败不影响其他库

- **WHEN** 广告视频库的案例数据读取失败
- **THEN** 广告视频内容区显示错误与重试按钮，Seedance、其他视频、图像案例库与既有收藏仍可正常使用

### Requirement: 切换案例库重置浏览状态

在任意两个案例库（含视频库）之间切换 MUST 清空搜索词、仅看收藏、分类筛选、选中案例、灯箱、复制反馈与分页，并以目标库的默认案例开始。MUST NOT 把原案例库的分类值、选中标识或结果数量带入新案例库。

#### Scenario: 从 Seedance 切到广告视频

- **WHEN** 用户在 Seedance 输入关键词、选择分类并选中案例后切到广告视频
- **THEN** 搜索框为空、分类筛选为全部、选中项来自广告视频，不出现 Seedance 的旧分类或旧结果

### Requirement: 视频库检索与分类遵循当前库

视频库内的搜索、仅看收藏和分类筛选 MUST 只作用于当前视频库；搜索 MUST 匹配名称、完整 Prompt、描述、规范分类、标签、来源显示名与作者；结果数量、分类计数和加载更多 MUST 与实际匹配一致。工具栏 MUST 只有搜索、仅看收藏与分类三个控件，不得增加来源或模型筛选。

#### Scenario: 跨库关键词只在当前视频库命中

- **WHEN** 用户在其他视频库搜索只在 Hailuo 案例 Prompt 中出现的词
- **THEN** 返回对应的其他视频案例，不出现 Seedance 库中的同名案例

#### Scenario: 搜索、收藏与分类联合筛选

- **WHEN** 用户在 Seedance 同时启用仅看收藏并选择分类
- **THEN** 结果同时满足收藏、分类与当前搜索条件，结果数量与卡片数一致

#### Scenario: 不增加模型或来源筛选控件

- **WHEN** 用户查看任一视频库的搜索工具栏
- **THEN** 工具栏中只有搜索框、仅看收藏按钮与分类选择器，不存在来源下拉或 Hailuo、Wan 等模型筛选

### Requirement: 视频案例卡片与详情保持统一展示契约

视频案例卡片与详情 MUST 按统一 case 字段显示图片封面、名称、描述、规范分类与来源显示名；详情 MUST 显示作者、原始来源链接（存在时）、上游仓库与许可说明；页脚 MUST 列出当前视频库全部来源及其许可入口。视频案例 MUST 以图片封面展示，不自动播放视频；存在 `thumbnail` 时列表和详情预览使用缩略图，点击灯箱加载原始 `image`。

#### Scenario: 卡片显示来源封面与类型信息

- **WHEN** 用户浏览任一视频案例库
- **THEN** 每张卡片显示图片封面、名称、来源显示名与分类信息，而不是只显示标题和来源仓库

#### Scenario: 详情与页脚保留许可信息

- **WHEN** 用户打开一条其他视频案例的详情
- **THEN** 详情显示该案例的作者、原始链接、来源仓库与许可说明，页脚列出该视频库当前全部来源

#### Scenario: 视频封面加载失败仍可使用 Prompt

- **WHEN** 某个视频案例的图片封面加载失败
- **THEN** 卡片显示失败占位与重试，名称、Prompt、收藏和「做同款」仍可使用

### Requirement: 视频案例「做同款」进入视频模式

三个视频库的任意视频案例 MUST 支持「做同款」。点击后 MUST 切换到视频创作模式，并把该案例的完整 Prompt 写入视频提示词草稿；MUST NOT 自动提交生成、修改模型/比例/时长等其他参数或强制切换视频模型。用户点击「复制 Prompt」时 MUST 复制完整 Prompt 并显示成功或失败反馈。

#### Scenario: 从图片模式点击视频案例做同款

- **WHEN** 用户在 Seedance 打开一条案例并点击「做同款」
- **THEN** 工作台切到视频模式，视频提示词输入框等于该案例的完整 Prompt，图片草稿保持不变

#### Scenario: 做同款不触发自动生成或其他参数变化

- **WHEN** 用户对任意视频案例点击「做同款」
- **THEN** 不提交生成请求，视频模型、比例、时长和参考素材等既有草稿参数不被修改，也不因案例来源强制切换模型

#### Scenario: 复制 Prompt 提供反馈

- **WHEN** 用户在视频案例详情点击「复制 Prompt」
- **THEN** 完整 Prompt 写入剪贴板，按钮显示已复制或复制失败反馈

### Requirement: 视频库收藏与稳定案例标识兼容

视频库收藏 MUST 继续以统一案例 `id`（当前为 `<sourceId>::<nativeId>`）作为键，不得以案例库 ID 或页签顺序作为收藏标识。视频库拆分前后同一案例的收藏 MUST 仍被识别；本地存储不可用时 MUST 降级为当前会话内收藏且不得阻断浏览或「做同款」。

#### Scenario: 拆分前已收藏的视频案例仍被识别

- **WHEN** 已有用户收藏了原「视频创作」库中的一条 Seedance 案例，升级后打开对应的 Seedance 库
- **THEN** 该案例仍显示为已收藏，仅看收藏可以筛出它

#### Scenario: 收藏存储失败仍可继续使用

- **WHEN** 本地存储写入失败或被禁用
- **THEN** 收藏在当前会话内仍然生效，视频库浏览与「做同款」继续可用
