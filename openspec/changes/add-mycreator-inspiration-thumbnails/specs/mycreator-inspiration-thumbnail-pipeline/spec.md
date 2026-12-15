# Spec Delta

## Purpose

为 MyCreator 灵感案例库定义本地 WebP 缩略图的字段、来源解析、尺寸与体积门禁、zip 打包、Host 读取和构建报告，使列表无需加载原始大图。

## ADDED Requirements

### Requirement: 案例缩略图字段与原始图片兼容

每条案例 MUST 保持现有必填字段及 `image` 语义不变，并 MAY 增加可选的 `thumbnail` 字段。`thumbnail` 存在时 MUST 是指向当前案例库 zip 内某个 WebP 条目的相对路径，MUST NOT 是绝对路径、包含 `..` 或反斜杠、或指向 zip 外。增加缩略图不得改变案例 ID、计数、Prompt、来源、分类与收藏键。

#### Scenario: URL 原图可以附带包内缩略图

- **WHEN** 一个案例的 `image` 是 HTTPS URL，并带有合法的 `thumbnail` 包内相对路径
- **THEN** 案例通过校验，原始 URL 原样保留，`thumbnail` 可在当前库 zip 内定位

#### Scenario: 非法缩略图路径被拒绝

- **WHEN** 某案例的 `thumbnail` 是绝对路径、包含 `..` 或指向当前库 zip 外
- **THEN** 包校验失败，该案例不进入 API 与界面

#### Scenario: 无可用缩略图的案例仍保留

- **WHEN** 构建无法从任何允许来源取得某案例的缩略图
- **THEN** 该案例仍保留原字段与 `image`，只是不写入 `thumbnail`，且构建报告记录原因

### Requirement: 缩略图来源与图片对应

每条可用案例的缩略图 MUST 来自该案例的图片源：构建 MAY 使用已锁定的上游来源快照中对应图片，或从案例 `image` URL 获取；本地快照不存在时 MUST 从 URL 获取。直接获取失败时 MAY 使用可配置的构建期图片代理。构建 MUST NOT 用无关联替代图；非图片视频源 MAY 使用其首帧静帧作为缩略图，但不得打包视频文件。

#### Scenario: 来源快照与远程 URL 均可作为缩略图来源

- **WHEN** 构建为一个案例生成缩略图
- **THEN** 报告记录该缩略图来源是锁定本地快照、原始 URL、构建期代理还是视频首帧，并能对应回同一案例

#### Scenario: 无法取得的图片不伪造缩略图

- **WHEN** 原始图片直接下载和代理回退都失败
- **THEN** 构建不写入 `thumbnail`，但保留案例并把失败来源写入报告

### Requirement: WebP 缩略图尺寸与体积门禁

每个写出的缩略图 MUST 是可解码的 WebP，长边 MUST 不超过 160px，文件大小 MUST 不超过 10KiB（10,240 字节），且 MUST NOT 放大原图。构建 MUST 对超限结果失败并报告，而不是把超限文件写进案例库。

#### Scenario: 大图生成小缩略图

- **WHEN** 一张长边大于 160px 的图片被处理
- **THEN** 输出 WebP 的长边不超过 160px 且文件不超过 10KiB

#### Scenario: 不超过源尺寸

- **WHEN** 一张长边小于 160px 的图片被处理
- **THEN** 输出不放大原图，尺寸保持或进一步缩小

#### Scenario: 体积超限构建失败

- **WHEN** 某个缩略图无法在质量与尺寸约束内压到 10KiB 以下
- **THEN** 构建以明确错误失败，并指出来源与案例

### Requirement: zip 缩略图与 Host 读取

每个案例库 zip MUST 包含其案例引用的全部缩略图；这些缩略图 MUST 与案例 JSON 在同一 zip 内。Host MUST 按案例标识在对应库内定位并返回缩略图，只接受本插件既有同源、方法和安全约束，拒绝未知案例、未知库、路径穿越、任意 URL 与跨源请求。远程原图 MUST 由客户端直接加载，Host MUST NOT 抓取或代理远程 URL；缩略图读取不得访问外部网络。

#### Scenario: Host 返回同库缩略图

- **WHEN** 客户端请求当前库中某一案例的缩略图
- **THEN** Host 从当前库 zip 读取对应 WebP 并返回 `image/webp`，不访问外部网络

#### Scenario: 非法缩略图请求被拒绝

- **WHEN** 请求包含未知库/案例、任意 URL 或来自其他来源
- **THEN** Host 返回对应错误状态且不读取 zip 之外的文件

#### Scenario: 远程原图不经 Host

- **WHEN** 案例的 `image` 是远程 URL
- **THEN** 列表预览使用同库缩略图，Host 不会把该远程 URL 作为代理请求

### Requirement: 构建报告与资产预算

构建报告 MUST 逐库记录缩略图尝试数、成功数、缺失数、总字节数、最大边长与失败来源，并从索引、zip 与缩略图合计校验 `assets/inspiration/` 不超过 50MB。资产超限或缩略图引用缺失 MUST 使构建失败，不得静默发布。

#### Scenario: 报告列出缩略图统计

- **WHEN** 构建完成六个案例库
- **THEN** 报告包含每个库的缩略图成功/失败数量、字节数、最大尺寸与失败 URL/案例

#### Scenario: 资产超过 50MB

- **WHEN** 索引、六个库 zip 与缩略图合计超过 50MB
- **THEN** 构建失败并保留错误报告，不写出超限资产
