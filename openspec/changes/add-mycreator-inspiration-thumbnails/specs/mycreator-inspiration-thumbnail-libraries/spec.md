# Spec Delta

## Purpose

定义灵感六库在卡片、详情和灯箱中的缩略图加载时机与回退行为，使点击前只加载本地小图，点击后才查看原始图片 URL。

## ADDED Requirements

### Requirement: 预览只加载本地缩略图

六库的卡片与详情预览 MUST 优先使用 `thumbnail` 加载本地缩略图；在用户打开灯箱前，MUST NOT 为列表或详情请求案例的原始 `image` URL。用户点击卡片或详情图片后，灯箱 MUST 使用原始 `image`（URL 或包内原图）展示；原始 URL 仅在该步骤加载，Host MUST NOT 代理远程 URL。

#### Scenario: 卡片使用缩略图而不是原始 URL

- **WHEN** 一个案例同时有原始 `image` URL 和 `thumbnail`
- **THEN** 卡片与详情图片请求 `/api/mycreator/inspiration-image` 的缩略图资源，远程原图在打开灯箱前不发起请求

#### Scenario: 点击后才加载原图

- **WHEN** 用户点击该案例的卡片、详情图片或键盘触发缩略图
- **THEN** 灯箱打开并把图片来源切换为原始 `image` URL，而非缩略图

#### Scenario: 无缩略图时保留现有回退

- **WHEN** 案例没有 `thumbnail`
- **THEN** 卡片与详情按现有方式使用原始 `image`，灯箱继续使用 `image`

### Requirement: 缩略图失败不阻断案例操作

缩略图请求失败时 MUST 显示现有缺图占位与重试，并允许继续使用 Prompt、搜索、收藏与「做同款」。原始 URL 在灯箱加载失败时 MUST 显示失败状态；缩略图失败或缺失不得删除案例、改变计数或阻断灯箱尝试原图。

#### Scenario: 缩略图加载失败

- **WHEN** 本地缩略图请求失败
- **THEN** 卡片显示失败占位与重试，同一案例的 Prompt 与复制/收藏/「做同款」仍可用

#### Scenario: 原始 URL 在灯箱失败

- **WHEN** 点击后的原始远程图片无法加载
- **THEN** 灯箱显示加载失败状态，关闭按钮与键盘退出仍可用

### Requirement: 六库行为一致且保留既有交互

缩略图行为 MUST 应用于 GPT Images、Nano Banana、风格图鉴、Seedance、广告视频、其他视频六个库，包括视频案例的图片封面。案例的视频类型与「做同款」分流、按库懒加载、搜索、分类、仅看收藏、收藏键、分页、复制 Prompt、署名与原始来源链接 MUST 保持不变；灯箱原图加载不得预加载或改变其他库。

#### Scenario: 六个库都按需使用缩略图

- **WHEN** 用户依次切换到任一案例库
- **THEN** 当前库卡片使用本地缩略图，未选中的库不会因为缩略图而加载案例或原图

#### Scenario: 视频案例缩略图不改变做同款

- **WHEN** 用户在视频案例卡片点击「做同款」
- **THEN** 仍切换到视频模式并带入完整 Prompt，缩略图改动不影响原有流程

#### Scenario: 搜索、分类与收藏仍作用于当前库

- **WHEN** 用户搜索、筛选或收藏带缩略图的案例
- **THEN** 行为与现有六库契约一致，返回案例数与收藏键不变

### Requirement: 缩略图可访问性与灯箱状态

缩略图 MUST 保留现有替代文本来源（`imageAlt` 或案例名称），卡片与详情 MUST 可按键盘 Enter/Space 打开灯箱。灯箱 MUST 保留现有焦点陷阱、Escape 关闭与关闭后焦点回退，并在原图加载期间不把缩略图误报为原图加载成功。

#### Scenario: 键盘打开并返回

- **WHEN** 键盘用户在缩略图上按 Enter 或 Space，再按 Escape
- **THEN** 灯箱打开原图并在关闭后把焦点还给触发缩略图

#### Scenario: 替代文本保持

- **WHEN** 案例有 `imageAlt` 或名称
- **THEN** 卡片缩略图与灯箱原图使用该文本作为替代文本
