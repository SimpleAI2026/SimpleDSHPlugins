# Spec Delta

## Purpose

为 MyCreator 灵感模式提供按模型与风格家族组织的可合并案例库，让用户在同一页签内浏览多个上游来源，同时保持来源署名、按需加载、稳定收藏与「做同款」契约。

## ADDED Requirements

### Requirement: 灵感页使用案例库页签

灵感页 MUST 在素材区顶部提供三个一级案例库页签，顺序固定为 `GPT Images`、`Nano Banana`、`风格图鉴`。页签 MUST 使用稳定的案例库标识与可本地化的展示名，MUST NOT 以具体上游仓库名作为一级页签。切换页签 MUST 只切换案例库内容，不得改变图片/视频/灵感等创作模式的入口、持久化或返回对话行为。

#### Scenario: 首次进入显示三个案例库页签

- **WHEN** 用户打开灵感模式
- **THEN** 素材区顶部依次显示「GPT Images」「Nano Banana」「风格图鉴」，其中第一个页签为选中状态

#### Scenario: 页签文案随界面语言切换

- **WHEN** 用户把界面语言切换为英文
- **THEN** 案例库页签显示对应的英文本地化名称（如「Style Guide」），不显示上游仓库名

#### Scenario: 切换案例库不影响创作模式状态

- **WHEN** 用户从 GPT Images 切到 Nano Banana
- **THEN** 当前仍为灵感模式，模式持久化值与「返回对话」等既有模式行为保持不变

### Requirement: 案例库按需加载与加载状态

客户端 MUST 先渲染库索引中的三个页签，只加载当前选中案例库的案例；切换到未加载案例库时 MUST 显示加载状态并在成功后展示内容，加载成功后 MUST 在会话内缓存该库。单个案例库加载失败 MUST 只在该库内容区显示错误与重试，MUST NOT 阻断其他页签、Prompt 复制或既有收藏。

#### Scenario: 首次打开只加载当前库

- **WHEN** 用户首次进入灵感模式且默认选中 GPT Images
- **THEN** 界面立即显示三个页签，只请求 GPT Images 的案例，不读取 Nano Banana 与风格图鉴的案例

#### Scenario: 切换未加载的案例库

- **WHEN** 用户切到尚未加载的 Nano Banana
- **THEN** 内容区显示加载状态，读取完成后显示案例，页签保持选中

#### Scenario: 加载失败可重试

- **WHEN** 某个案例库的 zip 读取失败
- **THEN** 该页签内容区显示错误与重试，其他页签仍可切换和浏览

#### Scenario: 已加载案例库复用缓存

- **WHEN** 用户从 GPT Images 切到 Nano Banana 再切回 GPT Images
- **THEN** GPT Images 直接使用本会话已加载的案例，不再次读取其 zip

### Requirement: 切换案例库重置检索状态

切换案例库 MUST 清空搜索词、仅看收藏、分类筛选、当前选中案例、灯箱和加载分页，并以新案例库的默认案例重新选中。MUST NOT 把上一个案例库的分类值、选中标识或结果数量带入新案例库。

#### Scenario: 从 GPT Images 切到 Nano Banana

- **WHEN** 用户在 GPT Images 输入关键词、选择分类并选中案例后切到 Nano Banana
- **THEN** 搜索框为空、分类筛选为全部、选中项来自 Nano Banana、不出现 GPT Images 的旧分类或旧结果

#### Scenario: 切换时关闭灯箱

- **WHEN** 用户在某个案例库打开灯箱后切换案例库
- **THEN** 灯箱关闭，界面展示新案例库的卡片网格

### Requirement: GPT Images 合并指定来源

`GPT Images` 案例库 MUST 合并 `awesome-gpt-image-2`、`awesome-gpt-image-2-API-Prompts`、`GPT-Image2-Skill`、`awesome-gpt-image`、`YouMind-OpenLab-awesome-gpt-image-2` 五个来源。合并去重后随包可用案例 MUST 不少于 1,300 条；每条 MUST 至少具备名称、完整 Prompt、描述、规范分类、来源标识、作者或来源链接、非空图片地址以及可查询的来源仓库信息。

#### Scenario: 五个来源全部进入 GPT Images

- **WHEN** 用户打开 GPT Images 案例库并完成加载
- **THEN** GPT Images 中可找到这五个来源各自至少一条案例，且目录可追溯到各来源仓库

#### Scenario: 合并后达到最低案例量

- **WHEN** 统计 GPT Images 中可展示的去重案例
- **THEN** 案例总数不少于 1,300，且所有案例均来自上述允许来源

#### Scenario: 刷新主来源不丢失署名

- **WHEN** `awesome-gpt-image-2` 快照从 541 条刷新到当前 546 条
- **THEN** 新增案例带有作者/来源链接，原有案例的来源署名和图片地址不丢失

### Requirement: 新增 Nano Banana 案例库

灵感页 MUST 提供独立的 `Nano Banana` 案例库，合并 `Awesome-Nano-Banana-images`、`awesome-nanobanana-pro`、`awesome-nano-banana-pro-prompts`、`banana-prompt-quicker` 四个来源。合并去重后 MUST 不少于 600 条可展示案例；MUST NOT 收录来源标记为 NSFW 的案例、显式色情内容或未成年人性化内容。

#### Scenario: Nano Banana 来源合并

- **WHEN** 用户打开 Nano Banana 案例库
- **THEN** 来自四个允许来源的案例出现在同一列表和分类筛选中，并可查看各自来源

#### Scenario: NSFW 来源分类被排除

- **WHEN** 构建目录时读取 `banana-prompt-quicker` 的 323 条 Prompt
- **THEN** 标记为 NSFW 的 33 条及后续同等内容不会出现在案例 JSON、索引、搜索、收藏或包内图片中

#### Scenario: Nano Banana 达到最低案例量

- **WHEN** 统计 Nano Banana 中可展示的去重案例
- **THEN** 案例总数不少于 600，且不存在来源不在允许清单中的案例

### Requirement: 风格图鉴保持独立配方库

`风格图鉴` MUST 保持独立于 GPT Images 和 Nano Banana，收录 `handraw-style` 的风格、排版、单色三类配方，随包不少于 620 条且覆盖 396 种风格、194 种排版与 36 种单色。它 MAY 保留上游的风格/排版/配色分组，但 MUST NOT 被并入模型案例库，也不得改变其案例「做同款」带入完整 Prompt 的行为。

#### Scenario: 风格图鉴包含三类配方

- **WHEN** 用户打开风格图鉴并按分类浏览
- **THEN** 可看到风格、排版、单色三类配方及其分组，合计不少于 620 条

#### Scenario: 风格图鉴不被并入模型库

- **WHEN** 用户浏览 GPT Images 或 Nano Banana 的来源信息
- **THEN** `handraw-style` 不出现在这两个模型案例库的来源中，风格案例也不混入其列表

#### Scenario: 风格配方仍可做同款

- **WHEN** 用户在风格图鉴中点击「做同款」
- **THEN** 图片模式提示词等于该配方的完整 Prompt，不自动生成、不重置比例或其他草稿参数

### Requirement: 模型案例库统一规范分类

`GPT Images` 与 `Nano Banana` 中每条案例 MUST 拥有且仅拥有一个规范分类。规范分类 MUST 来自代码中固定的同一词汇表，并用于分组、分类筛选、计数和搜索；上游原分类 MUST 作为来源元数据保留。无法映射的案例 MUST 归入「其他」分类，MUST NOT 为单条案例临时新增分类。

#### Scenario: 不同来源进入同一规范分类

- **WHEN** 两个不同来源都包含海报类案例
- **THEN** 它们在同一 GPT Images 或 Nano Banana 分类分组下同时可见

#### Scenario: 保留上游分类

- **WHEN** 用户查看案例详情
- **THEN** 详情仍标识该案例的上游仓库和作者，同时使用规范分类参与界面筛选

#### Scenario: 未知上游分类回落

- **WHEN** 某个新来源返回词汇表之外且无法映射的原始分类
- **THEN** 该案例进入「其他」分类，目录构建不失败

### Requirement: 检索与筛选只作用于当前案例库

搜索、仅看收藏与分类筛选 MUST 只作用于当前案例库，且搜索 MUST 匹配名称、完整 Prompt、描述、规范分类、标签、来源显示名与作者。结果数量、分类计数和加载更多 MUST 与实际匹配结果一致。工具栏 MUST 只保留搜索、仅看收藏与分类三个控件，MUST NOT 增加来源下拉或风格/场景筛选。

#### Scenario: 在合并库内搜索完整 Prompt

- **WHEN** 用户在 GPT Images 搜索某个只出现在 EvoLink 来源 Prompt 中的词
- **THEN** 返回命中案例，但不会出现 Nano Banana 中同词的案例

#### Scenario: 搜索来源或作者

- **WHEN** 用户输入某个来源显示名或作者名
- **THEN** 当前案例库中匹配的来源/作者案例被返回

#### Scenario: 搜索与收藏、分类联合筛选

- **WHEN** 用户同时启用仅看收藏并选择分类
- **THEN** 结果同时满足收藏、分类与当前搜索条件，结果数量与卡片数一致

#### Scenario: 不增加来源筛选控件

- **WHEN** 用户查看合并案例库的搜索工具栏
- **THEN** 工具栏中只有搜索框、仅看收藏按钮与分类选择器，不存在来源下拉或「全部风格」「全部场景」控件

### Requirement: 案例去重与稳定标识

同一案例库内、不同来源之间，规范化后完整 Prompt 相同且媒体类型相同的案例 MUST 只显示一次。同一来源的不同 native ID MUST 保留，以保证已有案例标识与收藏稳定。去重 MUST 使用确定性优先级，并 MUST 在详情中保留全部已知来源与作者链接。案例标识 MUST 在内容未变的重复构建中保持稳定；`awesome-gpt-image-2` 与 `handraw-style` 中已有案例的标识 MUST 不因本次刷新而改变。

#### Scenario: 重复 Prompt 只显示一张卡片

- **WHEN** 同一 GPT Images 案例库的两个来源收录了规范化后完全相同的 Prompt
- **THEN** 列表中只出现一张案例卡片，详情中保留两个来源的已知署名链接

#### Scenario: 同来源不同 native ID 保留

- **WHEN** 同一来源以两个不同的 native ID 收录相同 Prompt
- **THEN** 两条案例都保留，既有案例 ID 与收藏键不变

#### Scenario: 重复构建保持标识

- **WHEN** 使用相同上游快照和相同登记配置连续构建两次
- **THEN** 同一案例的 `sourceId` 与案例 ID 不变，目录条目顺序和内容差异为零

#### Scenario: 既有案例标识不被刷新改写

- **WHEN** 刷新 `awesome-gpt-image-2` 或 `handraw-style`
- **THEN** 既有案例仍使用升级前的稳定标识，可供旧收藏继续匹配

### Requirement: 既有收藏与新增案例收藏兼容

收藏 MUST 使用案例 `id`（当前来源保持 `sourceId::nativeId` 形式），升级后既有案例收藏 MUST 保持有效。Nano Banana 与 GPT Images 中新增案例的收藏 MUST 在重新打开工作台后保留；本地存储不可用时 MUST 降级为当前会话内收藏，且不得阻断浏览、搜索与「做同款」。

#### Scenario: 升级后旧收藏仍被识别

- **WHEN** 已有用户收藏了 `awesome-gpt-image-2::544` 或 `handraw-style::s-001`
- **THEN** 升级后这些案例仍显示为已收藏

#### Scenario: 新案例库收藏持久化

- **WHEN** 用户收藏一条 Nano Banana 案例后重新加载工作台
- **THEN** 该案例仍显示为已收藏，仅看收藏可以筛出它

#### Scenario: 存储失败降级

- **WHEN** 本地存储写入失败或被禁用
- **THEN** 收藏在当前会话内仍然生效，浏览和带入行为继续可用

### Requirement: 合并案例库保留逐案例署名

合并案例库的每张案例卡片 MUST 显示来源显示名；详情 MUST 显示 `description`、来源显示名、上游作者（存在时）、原始来源链接（存在时）、上游仓库及许可说明。页脚 MUST 列出当前全部随包来源及其仓库或许可入口，MUST NOT 只保留二级快照（`dsh-image-gen`）的署名。

#### Scenario: 卡片显示来源

- **WHEN** 用户浏览合并后的 GPT Images 或 Nano Banana
- **THEN** 每张卡片都能看出其来源显示名，而不是只显示规范分类和媒体类型

#### Scenario: 详情显示仓库与许可

- **WHEN** 用户打开一条来自 YouMind、PicoTrex 或 EvoLink 的案例详情
- **THEN** 详情显示该案例的 `description`、对应来源仓库和许可说明，并在原始来源存在时提供来源链接

#### Scenario: 页脚列出全部来源

- **WHEN** 用户滚动到灵感页底部
- **THEN** 页脚列出 GPT Images、Nano Banana、风格图鉴下全部允许来源的仓库及许可入口

### Requirement: 新增案例保持做同款契约

GPT Images、Nano Banana 与风格图鉴中的任意案例 MUST 支持卡片和详情「做同款」。点击 MUST 按案例媒体类型把完整 Prompt 带入图片或视频草稿，MUST NOT 自动生成、改动其他草稿参数，或因为来源是 Nano Banana/GPT Images/风格图鉴而强制切换生成模型。

#### Scenario: Nano Banana 图片案例做同款

- **WHEN** 用户在 Nano Banana 卡片点击「做同款」
- **THEN** 切换到图片模式并填入完整 Prompt，没有生成请求，模型与比例保持原草稿值

#### Scenario: 合并库详情做同款

- **WHEN** 用户在 GPT Images 详情点击「做同款」
- **THEN** 按媒体类型进入目标模式并填入同一 Prompt，详情灯箱不打开，不触发自动生成

#### Scenario: 风格图鉴案例做同款

- **WHEN** 用户在风格图鉴选择一条排版或单色配方并点击「做同款」
- **THEN** 图片模式填入该配方的完整提示词，其他草稿参数保持不变

### Requirement: 不把未纳入来源展示为内置

界面、目录 API 与文档 MUST 只展示实际随包内置且有可用图片地址的案例。MUST NOT 把 `gpt4o-image-prompts`、`awesome-image-video-prompts` 或 `ai-image-prompts-skill` 的案例、数量或来源链接列为内置来源，也 MUST NOT 使用上游 CMS 宣称总数（如 18,149、15,866、15,865）替代随包案例数。

#### Scenario: 未纳入来源不可被检索

- **WHEN** 用户在所有案例库中搜索只属于 `gpt4o-image-prompts` 或 `awesome-image-video-prompts` 的标题或 Prompt
- **THEN** 目录中没有对应案例，也没有其来源入口

#### Scenario: 内置数量与宣称数量分离

- **WHEN** 用户查看 YouMind 主题案例库的结果数量或文档说明
- **THEN** 展示的是随包内置的 126/129 条，而不是 18,149/15,866 条
