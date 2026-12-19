# Design

## Context

- [ConsoleShell](../../../MyCreatorPlugin/src/client/app/ConsoleShell.tsx#L44-L54) 与 [MediaStudio](../../../MyCreatorPlugin/src/client/features/media/MediaStudio.tsx#L77-L98) 只以 React state/ref 保持媒体草稿；[客户端存储](../../../MyCreatorPlugin/src/client/storage/works-storage.ts#L164-L180) 无媒体偏好记录。模型切换会重设参数，且 [模型查找](../../../MyCreatorPlugin/src/client/domain/model-capabilities.ts#L24-L33) 在复合键不匹配时仍回退裸 ID。目录请求失败目前可被表现为 `[]`，不能作为模型下架证据。
- [图片选择弹窗](../../../MyCreatorPlugin/src/client/features/media/ImagePickerDialog.tsx#L44-L51) 自己保存本地候选，关闭即丢失；[前端预检](../../../MyCreatorPlugin/src/client/domain/image-picker.ts#L90-L96) 直接拒绝原图超过 2 MiB。原生本地图已通过 `FileReader` 转成 Data URL；「URL 非法」并非已证明都来自 localhost。作品来源可能是同源私有预览，另外有已确认的厂商字段、角色、枚举与输入组合不匹配。
- [提交快照](../../../MyCreatorPlugin/src/host/media/submissions.ts#L126-L174) 有内部 4 MiB 限制，并在保存前把当前输出目录中的相对资源转为内联；[SDK 素材转换](../../../MyCreatorPlugin/src/host/creator_api_sdk/core/references.ts#L18-L42) 把非 HTTP 字符串归为 `file_id`，而部分适配器进一步只取 URL。[Client 能力函数](../../../MyCreatorPlugin/src/client/domain/model-capabilities.ts#L42-L65) 对缺失参数补通用选项，对缺失素材元数据也猜测支持；[草稿校验](../../../MyCreatorPlugin/src/client/domain/drafts.ts#L31-L46) 无条件要求尾帧搭配首帧和禁止帧/参考混用。
- 插件仍是现有双端 Bundle，Host 与独立 Node.js SDK 继续调用外部厂商。[仓库 DSH 开发规范](../../../docs/how-to-build-a-dsh-plugin.md) 为基线；运行时只读 Inspect 报告 DSH `0.3.0-rc.4`，确认 `connection.fetch.register` 的认证链与 buffered/streaming 契约，原插件已有 `/api/mycreator` buffered 路由。设计不假定 4 MiB 为 DSH 全局上限，不增公共路由、不换 slot、不依赖新的宿主接口；后续在所声明的兼容版本上验证。

## Goals / Non-Goals

**Goals:** 一个可复用的媒体能力解析结果；跨重启的轻量偏好；工作台内可重开的选图生命周期；同一素材在不同厂商上的可验证封装；不破坏付费提交、恢复或取消语义。

**Non-Goals:** 全量草稿或跨设备素材同步、对任意私网 URL 的通用转发、默认向任何第三方存储上传、用新适配器替换用户未要求接入的模型。现有独立 SDK 保持无 React/DSH 依赖；AI 润色保留会话附件路径语义，不使用厂商视频请求字段。

## Decisions

### 1. 按 Profile 保存低敏偏好，按当前目录派生有效草稿

- 在已认证 MyCreator 路由上补独立偏好读/局部写操作，不用设置页 `saveConfig`。Host 以实际 DSH Profile 命名空间保存单独的版本文件；不能将可能由多个 Profile 共用的 `stateDir`、裸浏览器 origin 或客户端传入的 Profile 名直接当隔离边界。实施时使用经安装文档/兼容实测确认的 Host Profile 目录/标识；显式共用目录仍须隔离。只白名单写入选项，不保存 prompt、refs、密钥、端点、路径或待提交状态。
- 结构为 `version + image/video { lastModelKey, byModel }`。每个 `byModel` 只保存白名单类型的显式用户选择；需要按场景保存的参数（如自适应比例）按稳定场景键存储，有效值与原偏好独立。Host 串行合并字段补丁并原子替换，可用限长与淘汰约束长期增长。多个窗口采用**同字段最后一次被 Host 接受的写入获胜**；同一窗口发送按用户操作顺序串行，不同模式/字段合并，不允许旧响应覆盖新界面。只在 Host 确认后表明保存成功；拒写/损坏存储不中断创作，错误局部可见。
- 将目录状态细分 `loading / ready / failed`（`ready` 可合法为空）；等待偏好与目录都返回后选择 `精确最近选择 → 配置中精确默认 → 稳定首项 → 无可用项`。暂态不覆盖旧值或把错误当空目录；只对没有渠道前缀的历史项做唯一匹配迁移，裸 ID 有歧义走正常回退。再次编辑/灵感填充/自动修复不调用偏好写入。**不选 localStorage 保存全量草稿**：它包含素材且按 origin 隔离，不能可靠代表 Profile。

### 2. 本地候选在工作台存活，生成素材在 Host 私有存活

- Client 按当前工作区保存共享临时候选池，高于弹窗与媒体页挂载层；草稿的角色绑定与弹窗选择状态分开。候选持 `id / source / Blob / mime / width / height / size / preview`，作品以作品/产物身份持有；重复导入按内容或稳定字节标识合并，不能按文件名或 Data URL 文本识别。取消只丢弃勾选，不回滚已完成导入；移除槽位不等于移除候选。工作区切换、关闭工作台与刷新释放候选、绑定和预览 URL，未完成处理取消并通过代次防止回写；已准备快照不受影响。选中项始终可移除，即使能力不再允许。
- 本地导入不联网上传，轻量编解码与压缩优先评估 `browser-image-compression`（需评估体积、许可、CSP/Worker，禁止 CDN 运行时加载），或者同等可离线的浏览器编解码封装。限制并行量与解码前读取量；按真实画面头/解码尺寸而非扩展名检查，拒绝空文件、伪造 MIME、损坏、脚本型和无法安全处理的格式。首版安全预算建议原图 32 MiB/张、40 MP、工作区候选总 Blob 128 MiB、最多 64 张、最多 2 个解码并发；这些是产品预算、不是厂商条件，先在 Desktop 测实再确定常量及文案。超预算不静默踢出已选素材。
- 先校方向/真实 MIME/尺寸，选择厂商允许的目标编码。已合规保留原始字节；否则从原始 Blob 重算，先调压缩质量，再等比缩放至仍符合最小尺寸与长宽比，防止多次有损累计，不擅自拉伸、裁剪、展平透明通道或把动图静默当静帧。透明 PNG 使用保留透明的合法路线；仅支持不透明格式而无法无损保持意图时提示更换图片。明确处理中、已压缩、不可处理、单文件与总量超限；压缩完毕才允许确认或提交。过大的本地作品图可经已有认证资源边界提供给前端同一处理流，不把私有 URL 直接传上游。
- 不将全批图片 Data URL 一次塞进 `prepare`。采用单图同源分次限额暂存（首版沿用已验证的 authenticated buffered JSON 路由，严格计算编码后 UTF-8 长度），返回 Host 签发的私有引用；准备快照绑定角色、摘要、字节版本与参数。有实际需要且兼容实测通过再考虑二进制 streaming，不为绕过保护提高全局 body limit。浏览器预览仅用 Blob URL；素材持久化仅对已准备/继续提交有意义，候选导入阶段不写盘。不把任何素材引用/二进制复制到 `localStorage` 或作品列表持久化正文。

### 3. 共享模型能力与适配器序列化

- 能力描述以 `provider/channel + model + kind + operation + scene` 区分，公开给 Client 的数据不含密钥：角色组合与总量、输入格式、传输方式、解码字节/尺寸/总请求限制；参数可选、固定、推断/不可选三态，支持枚举、整数范围及条件（如分辨率限制时长），并提供验证错误码和默认值。Host、SDK 和 Client 共用可测试的判定规则，厂商 wire 映射只留在适配器；从有效草稿到快照只有一条投影。常用优先级为 `显式且合法 → 适用默认 → 合法 16:9 → 合法稳定首项 → 按契约省略可选字段`。一直支持的值在切换后保留；固定或由图决定的比例用只读提示/隐藏，不显示可编辑 `Adaptive`，也不为了可编辑去传 `16:9`。
- 参考输入区分 `uploaded_blob / owned_work / data_uri / public_url / provider_ref`。Client 保持角色与选择顺序；只在 SDK 边界兼容旧 `url/file_id/asset_id` 形态，按协议识别 `data:`、已支持的 `mm_file://`、`asset://` 等，不把非 HTTP 都当文件 ID。厂商上传引用和 DSH 文件/附件身份不互换；若数个字段共同指定来源、角色未知、来源与渠道不符或适配器无法处理，明确拒绝。对外工具保持名称和公开字段兼容，是否允许协议 URI 和厂商 ID 由目标规则决定，不因字段存在就默默放行。
- 客户端选择器和历史编辑不等同有权读取任意路径。相对地址只解析已登记的 DSH 作品/受控资源；允许的原生输出必须通过所属根校验与真实路径/符号链接检查。默认不主动抓取用户提供的私网或回环地址。如果特定 multipart 路径需要拉取公网图，使用统一受限读取（格式、大小、超时、流式计限、重定向每跳校验、无凭据访问、禁止私网/回环/链路本地及 DNS 解析落入这些网段），不能复用现有取任意私网素材的 helper。无法保证安全解析时只接受已登记字节或适配器可原样传递的公开素材。
- 总量预算分三层：Client→Host 暂存传输、旧/新 `prepare` 快照（含元数据）、最终厂商 JSON 或 multipart。Data URL 的 Base64 部分为 `4 × ceil(bytes/3)`，另计 MIME 前缀、JSON/UTF-8 字节、multipart 标头与边界；最终以实际序列化体积为准。分次暂存不提升厂商预算；全批只有合规才派发。不把每张合格等同整批合格，不以含糊的「2M/4M」代替实际限制口径。

### 4. 厂商参考图契约矩阵（当前已配置预设范围）

依据 [仓库 API 资料](../../../docs/api/README.md)、[预设源码](../../../MyCreatorPlugin/src/host/creator_api_sdk/presets.ts#L22-L108) 与下列链接核对。**“已核实”指公开文档可佐证，不代表已用账号在线生成。** 对每个已暴露模型实际保留 `provider/region × model × endpoint × scene/role` 行；下表按接口家族压缩展示。产品可保留更保守的上限；不同单位分别登记，未核实不填猜测值或放宽。

| 厂商与当前路由 | 参考图发送规则、限制与本次修正 |
| --- | --- |
| MiniMax 官方图片（Global/CN） | [H3 编辑](https://platform.minimax.io/docs/api-reference/image-generation-h3-edits.md) JSON `images[].image_url` 支持公网 URL、带 MIME 的 Data URL、`mm_file://`，另一条 multipart 路径用 `image[]`；1–16 张，128–8192 px，长边/短边 ≤4，按官方 64 MiB 总请求约束。优先保留现有合法 JSON 路径；旧 [image-01](https://platform.minimax.io/docs/api-reference/image-generation-i2i.md) 走 `subject_reference[].image_file`，单独声明，不继承 H3 的上传 ID、尺寸或张数。H3 `size` 固定像素时不能再发 `aspect_ratio`/`area`；官方图片自适应字面量为 `auto`，不得用视频值。 |
| MiniMax 官方视频 H3 / Hailuo V1 | [H3 Global](https://platform.minimax.io/docs/api-reference/video-generation-v2-create.md) / [CN](https://platform.minimax.cn/docs/api-reference/video-generation-v2-create.md)：`content[].image_url.url` 支持公网 URL、Data URL、合规 `mm_file://`；普通参考最多 9 且不能与帧混用。文生具体比例，帧驱动自动，普通参考依型号决定 `adaptive`（如 Lite 不支持）；CN Max 不接受孤立尾帧。官方 V1 [单首帧](https://platform.minimax.io/docs/api-reference/video-generation-i2v.md) / [首尾帧](https://platform.minimax.io/docs/api-reference/video-generation-fl2v.md)：使用 `first_frame_image` / `last_frame_image` 的公网 URL 或 Data URL；首尾接口只核实 Hailuo-02（schema 尾帧必填），768P 为 6/10 秒、1080P 为 6 秒，不把 512P 或 2.3 套入；2.3-Fast 不是文生。按区域/路由独立登记。 |
| 秘塔 Metaso 原生 | [官方接口](https://metaso.cn/minimax-h3/api-docs)：图片 `/api/minimax/v2/image_generation` 的 `images[].image_url` 最多 3；视频 `/api/minimax/v2/video_generation` 采用 `content[].image_url.url`，普通参考角色需映射 `reference_image`。使用公网 URL、Data URL 或同账号合法 `mm_file://`。秘塔 H3 可混用帧与普通参考图（图片合计 ≤9，帧不与音视频参考混用）；HappyWan 与 Seedance 按自身场景，不复制 H3。继续使用异步查询、同 UUID 幂等及现有视频远端取消。 |
| 火山方舟 Seedream / Seedance | [Seedream 图像](https://docs.volcengine.com/docs/ark/image-generation-api?lang=zh) `image` 字符串或数组接受公网 URL/Data URL，单张 ≤30 MB（尺寸与张数按模型）。[Seedance 创建](https://docs.volcengine.com/docs/ark/create-video-generation-task-api?lang=zh) `content[].image_url.url` 接受公网 URL/Data URL/明确支持的 `asset://`，各图 300–6000 px、宽高比 0.4–2.5、单张 <30 MB、JSON ≤64 MB；2.5 / 2.5 Flash / 2.0 系列的参考图上限分别 30 / 10 / 9，场景互斥，普通参考映射 `reference_image`。[2.5 指南](https://docs.volcengine.com/docs/ark/seedance-2-5?lang=zh)：帧驱动 2.5 系列只允许 `adaptive`；2.0 系列按模型允许具体比例。校正 2.5 `4k` 字面量、时长默认和 Flash/2.0 错漏的槽位；不自动向素材库创建资产。 |
| 阿里云百炼 Qwen / Wan3 / HappyWan | [Qwen 3.0 图像](https://help.aliyun.com/zh/model-studio/qwen-image-generation-and-editing-api-reference) 按选用的 DashScope 地域/协议，`input.messages[].content[].image` 接收已核实的公网 URL/Data URL，与旧 Qwen 2.x 分开。[Wan3](https://help.aliyun.com/zh/model-studio/wan3-video-generation-api-reference) / [HappyWan](https://help.aliyun.com/zh/model-studio/happywan-video-generation-api-reference)：`input.media[]:{type,url}`，图片字段按该路接受公网地址、Data URL 或 [百炼临时 OSS URL](https://help.aliyun.com/zh/model-studio/get-temporary-file-url)；OSS 需确认同区域/账号/模型及 `X-DashScope-OssResourceResolve`，不自动上传。Wan3 普通参考最多 10 图（20 是多模态合计），首帧或成对首尾，默认 1080P；HappyWan 可只用尾帧但不混用帧和参考。创建与查询都核对业务空间域名，不把通用 `reference` 塞入 `media[].type`；缺配置给指引。 |
| 可灵 Kling 4.0 图片 / 视频 | [图片](https://klingai.com/document-api/api/image/4-0/image-generation.md) 与 [Omni 视频](https://klingai.com/document-api/api/video/4-0/video-omni.md) 均用 `contents`、`refer_image`；视频首/尾使用对应类型，混用时首图排最前、尾图排最后，多张普通参考要唯一 ID，全部图合计 ≤10（不是 10+2），JPG/JPEG/PNG、≤30 MB、两边 ≥300 px、宽高比 2:5–5:2。官方写 URL 或 Base64 但未确认 4.0 是否带前缀；先明确支持公网直链，本地图载体标为待核实，不从旧 `/v1` 扩图规则外推。 |
| Vidu 原生 | [图片](https://platform.vidu.cn/docs/api-reference/image-generation.md) `images[]`：q1 需 1–7、q2 可 0–7。视频 [模型地图](https://platform.vidu.cn/docs/overview/model-map.md)：文生 `/text2video` 无图，首帧 `/img2video` `[first]`，首尾 `/start-end2video` `[first,last]`，普通参考 `/reference2video` `images[]`；验证公网 URL 或带 MIME 的 Data URL，格式、单张和整包限制逐路取值。q3-pro 不提供普通参考；q3-turbo 与 q2 系列按模型；q4-preview 文生不开放，普通参考 1–15、插件可先保守 7。Q4 首尾专页与地图冲突，未核实前不增加尾帧入口。 |
| 智谱 BigModel | [图像](https://docs.bigmodel.cn/api-reference/模型-api/图像生成.md) 已接入 GLM/CogView 路径仅文生。[视频](https://docs.bigmodel.cn/api-reference/模型-api/视频生成异步.md) 用 `image_url`，CogVideoX-3 单首帧可 URL/Data URL；首尾数组先按文档证实的公网 URI 办，不由单值推断内联。智谱的 Vidu 聚合路径 `vidu2-reference` 是 `image_url` 数组 1–3（URL 或明确的带 MIME Data URL），不能用原生 Vidu 的 `images`；修复当前丢弃普通参考与上限 7，其他 Vidu 路按模型的单值/首尾数组。 |
| 腾讯 TokenHub | [Hy-Image Preview](https://cloud.tencent.com/document/product/1823/135745) 在 `messages[].content[]` 写 `{type:"image_url",image_url:{url}}`，公网/Data URL；当前插件 4 张不是上游总上限。[Hy-Video v1.5](https://cloud.tencent.com/document/product/1823/137202) 仅一张首帧，公网 URL 进 `image_url`，**完整 Data URL 进 `image`**，二选一；JPG/JPEG/PNG、≤10 MB。图生不传 `aspect_ratio`（首图决定比例），5 秒/720p 固定。 |
| 百度千帆 | [MuseSteamer Air Image](https://cloud.baidu.cn/doc/qianfan-api/s/8m7u6un8a) 当前接入的 `/v2/musesteamer/images/generations` 只保留已证实的文生能力，不继承其他编辑路由的参考图字段。[ERNIE-Wizshot-ME](https://cloud.baidu.com/doc/qianfan-api/s/8mwbylac7) 仅验证结构化 `personas[].avatar_url` / `fragments[].shots[].shot_image` URL，不能用通用参考/首帧替代人物与分镜；未证实内联，不启用；普通工作台入口不足时显示结构化要求，而不是派发纯提示词。 |
| Google Gemini | [Nano Banana](https://aistudio.google.com/docs/image-generation.md) 与 [Omni 1.2](https://aistudio.google.com/docs/omni.md#tasks-parameter) 的 Interactions 图像项用 `data` **裸 Base64** + `mime_type`，公网/Files URI 则走 `uri`（见 [文件输入](https://aistudio.google.com/docs/file-input-methods.md)），不是 `url`。Omni 用 `video_config.task` 区分 `image_to_video`（一到两张按首尾排序）和 `reference_to_video`（最多 6 张，最多两个角色、每角色最多 3 张）；不发明 `role` 或使用已废弃标签。核对具体模型、修订头与 MIME；不把 Nano Banana 家族的最大能力赋给每个预设。 |
| OpenAI Images / 自定义兼容 / SiliconFlow | [OpenAI 编辑](https://developers.openai.com/api/reference/resources/images/methods/edit.md) 可 multipart 多个 `image[]` 或 JSON `images[].image_url`（公网/Data URL）/`file_id`；当前原生实现用 multipart，维持已核实能力，不把官方 16 张直接认作当前插件的 4 张上限。自定义 baseUrl 不继承原生编辑/文件 ID。[SiliconFlow 原生](https://docs.siliconflow.cn/docs/api/images-generations-post) Kolors 为独立 `images:[{url}]` 单图路线，和现有共享 OpenAI 驱动不等价；本轮不新增未接入的 Kolors 参考或 FLUX 参考能力。两者均不开放视频。 |
| 遗留 `mote` 与其他自定义端点 | 保持既有工具入口和明确配置/目录能力；解析未知字段与路径时默认不转成官方协议、不推断 Base64 或账户资产 ID。只有已有协议证据和 fixture 的参考输入可用，文本生成不因素材未知而关闭。 |

官方上传路径（如 [MiniMax 文件上传](https://platform.minimax.io/docs/api-reference/file-management-upload.md) 的 `image_generation_input` / `video_generation_input`、区域临时 OSS）是备选传输或显式已有引用，不是「上传任意本地图到公网」的后门。首期优先文档已确认的直接提交和同账号既有引用；只有明确启用、渠道及费用/保留期已核实、用户确认外发时才可自动化上传。无此条件时，在付费前给出替代方式。上游文档内外冲突不能用模型列表或兼容接口名称补齐；待核实能力不进入目录。

### 5. 快照、错误和部署边界

- Host 私有素材以受控目录、随机租约/不透明 ID 与内容摘要绑定，权限仅限 Profile 下授权调用。暂存可设置短 TTL、每工作台与 Profile 总量限制；`prepare` 成功后原子固定配套素材，保留到原快照现有保留边界，有引用不因普通暂存 GC 被删。取消/失败/预检拒绝的无引用暂存回收。续提重启恢复旧快照，读取旧格式不进行破坏性迁移；旧版不认识的新版待提交记录不回退重发。默认不落公开 URL query、源图路径、Base64、密钥或请求体到普通日志/错误；日志只存安全的厂商、模型、角色/序号、阶段、预算与请求 ID。
- UI 校验先反馈；Host 对当前草稿投影重新校验，SDK 对工具和独立调用仍执行同一契约。先完成可取消的素材读取、编码、最终大小校验，再记录厂商 `onDispatch`，只在可能已被创建接口受理时进入待核实；上游确定拒绝要保留稳定错误码。上传与创建分开，上传失败不冒充生成已受理；取消压缩/待上传、停止本地等待与厂商确认远端取消保持不同。保留图片单任务 `n:1`、显式多张多 ID、`exec.signal`、幂等键、查询与用户明确重试确认，绝不以换编码自动再发付费请求。
- 新错误示例：`reference_source_unsupported`、`reference_role_unsupported`、`reference_combination_invalid`、`reference_expired`、`reference_too_large`、`media_request_too_large`、`media_preferences_unavailable`。错误带可显示的角色/序号、适用限值、可行下一步；多文件错误局部展示并走中/英词条，不泄漏源路径、签名参数或媒体字节。

## Risks / Trade-offs

- 大图解码与压缩可能耗 CPU/内存或移动端无 Worker → 按字节和像素双重限额、限制并发，测试取消/狭窄布局，先测目标 Desktop 与 Web 的 CSP 和产物体积。禁止主线程大批长任务。
- 厂商文档可能冲突、账号和区域可用性不可从目录断定 → 明确 `verified / unsupported / unverified / requires configuration`，针对具体路由做离线 fixture，不以真实付费请求试错。
- 外部 URL 可能过期、不可公开、被更改或重定向 → 本地素材优先固化；公网引用只能对固定引用字符串而非远端字节做快照。缺失/过期给出重新选择提示；不自动重试、不偷偷改公网权限。
- 存储并发、配额与清理可能影响续提 → 只写显式偏好、原子合并、待提交素材引用保护、故障注入覆盖。可读旧快照是优先于重新编码的迁移约束。

## Migration Plan

1. 先补回归基线与离线厂商 fixture，锁定合法旧请求、失败样本、供应商版本/日期、上游创建次数。
2. 引入共享能力描述和偏好持久化，再接临时候选、前端压缩与私有暂存；逐组接厂商适配、失败分类和旧快照双读。未验证的外发分支先限能力，不提供隐式公网回退。
3. 做 Client/Host/SDK 离线矩阵、目标 Desktop/Web 验收，再生成发布物。回退不删除历史作品、快照、暂存或偏好文件；旧版无法识别的新格式不得付费续提，恢复相容版本后继续或由用户明确创建新请求。
4. 本变更的四个 `MODIFIED` capability 当前只有活动 delta，归档前先让原有 requirement 正式进入主规范，再对照本变更合并；规划校验成功不表示已经可归档或已完成联调。

## Open Questions

- 只保留可延期验证项：Kling 4.0 Base64 前缀、智谱 CogVideoX 首尾数组内联格式、Vidu Q4 Preview 首尾路由冲突，以及各地域账号的能力权限。首期保守策略已定义：不暴露未核实的角色或传输方式；后续有确切证据才调整。
