# Spec Delta

## Purpose

定义所有灵感案例库共用的 case JSON schema、每库一个 zip 包的存储与读取格式，以及 URL/本地图片地址和旧数据的迁移规则，使案例可以按库压缩、按需加载并稳定展示。

## ADDED Requirements

### Requirement: 统一 case schema

所有案例库 MUST 使用同一份带版本的 case schema。每个案例 MUST 至少包含 `id`、`name`、`type`、`prompt`、`description`、`source`、`sourceId`、`image`、`category` 字段；`type` MUST 为 `image` 或 `video`，`source` 为来源展示名，`sourceId` 为来源标识。字段缺失、类型错误或引入来源特有必填字段的案例 MUST 被校验拒绝，MUST NOT 静默补齐默认值。

#### Scenario: 三个案例库共用字段

- **WHEN** 检查 GPT Images、Nano Banana 与风格图鉴的案例 JSON
- **THEN** 所有案例均包含上述必需字段且字段类型一致，没有按来源分叉的必填字段

#### Scenario: 非法案例被拒绝

- **WHEN** 某个案例缺少 `prompt`、`image` 或 `type` 不是 `image`/`video`
- **THEN** 该案例不进入案例库，校验或构建失败并指出案例标识

### Requirement: description 与来源字段

每条入库案例 MUST 有非空 `description` 和可展示的 `source`。`description` MUST 优先使用上游提供的描述；上游没有描述时 MUST 由 Prompt 生成确定性的纯文本摘要，不得编造来源信息。`sourceId` MUST 能对应 manifest 中的来源；作者、原始来源链接、标签、精选标记与额外署名存在时 MUST 保留。

#### Scenario: 缺失上游描述

- **WHEN** 上游案例只有标题和 Prompt、没有单独描述
- **THEN** 构建仍生成非空 `description`，且由 Prompt 摘要得到，不伪造作者或来源

#### Scenario: 来源和作者可追溯

- **WHEN** 用户查看一条带原始链接与作者的案例
- **THEN** 案例 JSON 保留 `sourceId`、`sourceUrl` 与 `author`，manifest 可解析出对应来源仓库与许可

### Requirement: 图片必填与地址形式

每条案例 MUST 有非空 `image`。`image` MUST 是公开 HTTP(S) URL 或当前案例库 zip 内的相对本地路径。没有可用图片的案例 MUST 在构建时剔除，MUST NOT 出现在任何案例 JSON、索引、API、搜索结果或界面中。包内路径 MUST 不是绝对路径、不包含 `..`，也不指向当前 zip 之外。

#### Scenario: 无图案例被剔除

- **WHEN** 某来源条目的图片字段为空、缺失且没有可用的本地兜底图
- **THEN** 构建报告记录一条无图丢弃，该案例不进入案例库、搜索和收藏

#### Scenario: URL 与本地地址均可解析

- **WHEN** 一个案例的 `image` 为 HTTPS URL，另一个为 `images/foo.webp` 包内路径
- **THEN** 校验通过，前者按远程图片处理，后者按当前案例库包内图片处理

#### Scenario: 包内路径越界被拒绝

- **WHEN** 某案例的包内图片路径包含 `../`、绝对路径或反斜杠越界
- **THEN** 校验失败，案例不会进入案例库

### Requirement: 图片读取的同源与远程边界

对于 `image` 为包内路径的案例，Host MUST 按案例标识定位 zip 内条目，并通过同源图片路由返回，拒绝任意 URL、未知库、未知案例、路径穿越与跨源请求；对于 `image` 为远程 URL 的案例，Host MUST NOT 代理或抓取，客户端在原图路径 MUST 直接使用该 URL。列表/详情的缩略图由可选 `thumbnail` 字段与缩略图能力定义。任一类图片加载失败 MUST 显示占位与重试，且不得阻断 Prompt、搜索、收藏或「做同款」。

#### Scenario: 包内图片加载

- **WHEN** 案例图片是当前案例库 zip 内的 WebP
- **THEN** 图片请求发往插件同源路由并按案例返回，Host 不访问外部网络

#### Scenario: 远程图片加载

- **WHEN** 案例的原始 `image` 是 HTTPS URL，且用户打开原图或该案例没有缩略图
- **THEN** 客户端直接加载该 URL，Host 不代理、不抓取该地址

#### Scenario: 图片加载失败

- **WHEN** 包内图片缺失或远程 URL 无法访问
- **THEN** 卡片与详情显示占位和重试，Prompt、搜索与带入仍可用

### Requirement: 每个案例库一个 zip 包

每个案例库 MUST 在 `assets/inspiration/` 下对应一个以稳定库 ID 命名的 zip 包。zip 包 MUST 包含 `manifest.json`、一个或多个案例 JSON 文件以及所有被 `image` 引用的包内图片。每个案例 JSON 文件 MUST 使用同一统一的 `cases[]` 包装结构；manifest MUST 声明案例文件列表、案例总数和来源元数据。

#### Scenario: 一个案例库包含多个 JSON

- **WHEN** 某案例库的案例超过单个案例文件容量
- **THEN** 该库 zip 中包含多个案例 JSON，manifest 列出全部文件并按声明顺序合并，页面显示完整案例集合

#### Scenario: 不存在松散案例文件

- **WHEN** 检查发布包中的灵感数据
- **THEN** 案例 JSON 只出现在三个案例库 zip 中，不存在按来源散落的 case JSON 或图片目录

#### Scenario: manifest 与内容一致

- **WHEN** 打开任一案例库 zip 并核对 manifest
- **THEN** manifest 声明的案例文件都存在，实际案例数与 manifest 及索引声明一致

### Requirement: 库索引与按库加载

`assets/inspiration/` MUST 提供一个小型库索引，列出三个案例库的 ID、展示名、案例数量、包路径与来源元数据。Host 首次读取灵感数据 MUST 只返回索引而不解压全部案例；用户选中某个案例库后才读取其 zip 中的案例。同一库在会话内重复打开 MUST 复用已加载结果；某个包缺失、损坏或计数不符 MUST 只影响该库并返回可重试错误。

#### Scenario: 首次加载只取索引

- **WHEN** 用户进入灵感模式
- **THEN** Host 返回库索引和三库数量，不返回任何案例数组；界面显示三个页签

#### Scenario: 选中库后才加载案例

- **WHEN** 用户打开 Nano Banana 页签
- **THEN** Host 只读取 Nano Banana 的 zip 案例；用户切回已加载过的 GPT Images 时不重复读取该 zip

#### Scenario: 单库损坏不影响其他库

- **WHEN** 某个案例库 zip 损坏或 manifest 与索引数量不一致
- **THEN** 该页签显示加载失败和重试，其他案例库仍可正常加载与浏览

### Requirement: ZIP 格式约束与安全

插件生成的 zip MUST 使用 UTF-8 条目名、不加密、不包含符号链接，只使用 STORE 或 DEFLATE 压缩方式，并拒绝重复条目、绝对路径与 `..` 路径。Host MUST 校验中央目录、条目路径与解压大小，MUST NOT 将 zip 解压到磁盘，MUST 拒绝不支持的方法、损坏或超限的包。相同输入和版本重复构建 MUST 产生语义一致的包内容。

#### Scenario: 支持本插件生成的包

- **WHEN** Host 打开 pipeline 生成的 JSON DEFLATE、图片 STORE 的 zip
- **THEN** 能读取 manifest、案例 JSON 与包内图片

#### Scenario: 拒绝异常包

- **WHEN** zip 使用加密条目、绝对路径、`..` 路径或不受支持的压缩方法
- **THEN** Host 拒绝该包并返回错误，不读取或写出越界文件

#### Scenario: 重复包构建一致

- **WHEN** 用相同上游快照与登记配置连续构建两次
- **THEN** 两次生成的 manifest、案例 JSON、案例顺序和包内路径一致

### Requirement: 旧灵感数据与加载链路迁移

现有 `awesome-gpt-image-2` 与 `handraw-style` 的 976 条案例 MUST 使用同一 case schema 打包进 GPT Images 与风格图鉴 zip。运行时 MUST NOT 再导入 `src/host/inspiration/data/*.json` 或读取旧 `assets/inspiration/<sourceId>/` 松散图片目录。既有案例的 `id` 与收藏标识 MUST 保持不变，旧收藏在升级后继续有效。

#### Scenario: 旧案例迁入新包

- **WHEN** 升级后加载 GPT Images 或风格图鉴
- **THEN** 原 `544`、`s-001` 等案例以 `awesome-gpt-image-2::544`、`handraw-style::s-001` 标识出现在新包中

#### Scenario: 旧数据入口不再使用

- **WHEN** 检查运行时代码与发布包
- **THEN** 不再通过旧 data JSON 或松散图片目录读取案例，旧目录不再存在于发布资产

#### Scenario: 旧收藏仍匹配

- **WHEN** 用户升级前收藏了 `awesome-gpt-image-2::544` 或 `handraw-style::s-001`
- **THEN** 升级后这些收藏仍能对应到新包中的同一案例
