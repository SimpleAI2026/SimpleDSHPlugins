# 各厂商官网图片 / 视频生成 API 整理

- 查阅日期：2026-12-14
- 官方文档入口：各厂商的官方文档入口见下方「厂商索引」表的「官方文档入口」列，并在各厂商文档开头单独注明。
- 内容：各厂商官网公开的图片生成、视频生成 API，包括官方文档链接、鉴权、调用方式（接口地址、同步/异步、任务查询）、当前模型列表、主要参数、调用用例、返回结果与取回方式、注意事项。
- 原则：只依据厂商官网文档整理；官网没有写的信息标注「官网未列出」；官网页面之间不一致的地方在对应文档中注明。示例中的密钥均为占位符（如 `YOUR_API_KEY`）。

## 厂商索引

| 厂商 | 图片生成 | 视频生成 | 文件 | 官方文档入口 |
| --- | --- | --- | --- | --- |
| MiniMax（海螺） | 有：MiniMax-H3-Image 系列；旧版 image-01 系列 | 有：MiniMax-H3 系列（V2）；旧版 Hailuo 系列（V1） | [minimax.md](minimax.md) | <https://platform.minimax.cn/docs> |
| 字节跳动 火山引擎 / 火山方舟（豆包 Seedream、Seedance）+ 即梦 AI | 有：Seedream 5.5 / 5.0 / 4.0；即梦图片 4.6 / 4.0 | 有：Seedance 2.5 / 2.0 系列；即梦视频页面标注下线中 | [volcengine.md](volcengine.md) | <https://ark.volcengine.com/region:cn-beijing/docs/model-list> |
| 阿里云 百炼（DashScope，通义万相 Wan、千问 Qwen-Image、HappyWan、HappyHorse、Z-Image） | 有 | 有 | [aliyun.md](aliyun.md) | <https://help.aliyun.com/zh/model-studio/> |
| 快手 可灵 Kling | 有：Kling Image 4.0 等 5 个 | 有：Kling 4.0 等 8 个 | [kling.md](kling.md) | <https://klingai.com/document-api/> |
| 智谱 BigModel | 有：GLM-Image、CogView 系列 | 有：CogVideoX 系列、Vidu 系列 | [zhipu.md](zhipu.md) | <https://docs.bigmodel.cn/> |
| 生数科技 Vidu | 有：viduq2、viduq1 | 有：Q4 Preview、Q3、Q2、Q1 系列 | [vidu.md](vidu.md) | <https://platform.vidu.cn/docs> |
| 腾讯云 TokenHub / 混元 | 有：Hy-Image 及第三方系列 | 有：Hy-Video 及第三方系列 | [tencent.md](tencent.md) | <https://cloud.tencent.com/document/product/1823/135744> |
| 百度智能云 千帆 | 有：musesteamer-air-image | 有：ernie-wizshot-me | [baidu.md](baidu.md) | <https://cloud.baidu.com/doc/qianfan/index.html> |
| OpenAI | 有：GPT Image 2.6 / 2.5 | 无：Sora 2 与 Videos API 已于 2026-09-24 关闭，无替代 API | [openai.md](openai.md) | <https://developers.openai.com/api/docs/guides/image-generation> |
| Google Gemini API | 有：Nano Banana 系列；Imagen 已关闭 | 有：Gemini Omni Flash、Genie 4；Veo 3.1 Preview 已于 2026-10-22 关闭 | [google.md](google.md) | <https://ai.google.dev/gemini-api/docs> |
| 秘塔 AI（Metaso） | 有：MiniMax-H3-Image | 有：MiniMax-H3（含 Context IR、2K 再生成）、HappyWan、Seedance 2.0 系列 / 2.5 | [metaso.md](metaso.md) | <https://metaso.cn/minimax-h3/api-docs> |

## 调用方式速查

| 厂商 | 鉴权 | 图片接口 | 视频接口 | 视频结果查询 |
| --- | --- | --- | --- | --- |
| MiniMax | `Authorization: Bearer` | `POST /v1/images/generations`（同步） | `POST /v2/video_generation`（异步） | `GET /v2/query/video_generation/{task_id}` |
| 火山方舟 | `Authorization: Bearer` | `POST /api/v3/images/generations`（同步） | `POST /api/v3/contents/generations/tasks`（异步） | `GET /api/v3/contents/generations/tasks/{id}` |
| 阿里云百炼 | `Authorization: Bearer` | DashScope 同步 `/api/v1/services/aigc/multimodal-generation/generation`，异步 `/api/v1/services/aigc/image-generation/generation` | `POST /api/v1/services/aigc/video-generation/video-synthesis`（异步，需 `X-DashScope-Async: enable`） | `GET /api/v1/tasks/{task_id}` |
| 可灵 Kling | `Authorization: Bearer` | `POST /image-generation/kling-4.0`（异步） | `POST /omni-video/kling-4.0`（异步） | `GET /tasks?task_ids=...` |
| 智谱 | `Authorization: Bearer` | `POST /paas/v4/images/generations`（同步） | `POST /paas/v4/videos/generations`（异步） | `GET /paas/v4/async-result/{id}` |
| Vidu | `Authorization: Token` | `POST /ent/v2/reference2image`（异步） | `POST /ent/v2/text2video`、`img2video`、`reference2video`、`start-end2video`（异步） | `GET /ent/v2/tasks/{id}/creations` |
| 腾讯 TokenHub | `Authorization: Bearer` | `POST /v1/wand/hunyuan-image/v35-generation`（同步） | `POST /v1/wand/hunyuan-video/generation`（异步） | `GET /v1/wand/hunyuan-video/tasks/{task_id}` |
| 百度千帆 | `Authorization: Bearer` | `POST /v2/musesteamer/images/generations`（同步） | `POST /v2/mm/ernie/ernie-wizshot-me`（异步） | `GET /v2/mm/ernie/tasks?task_id=...` |
| OpenAI | `Authorization: Bearer` | `POST /v1/images/generations`、`/v1/images/edits`（同步） | 已关闭 | — |
| Google Gemini | `x-goog-api-key` | `POST /v1beta/interactions`（同步，Base64 返回） | `POST /v1beta/interactions`（Base64 返回） | — |
| 秘塔 AI | `Authorization: Bearer` | `POST /api/minimax/v2/image_generation`（异步；结果查询 `GET /api/minimax/v2/query/image_generation/{taskId}`） | `POST /api/minimax/v2/video_generation`（异步；HappyWan、Seedance 同接口换 model） | `GET /api/minimax/v2/query/video_generation/{taskId}` |

## 未收录或未开放的情况

- OpenAI 视频生成：官方文档写明 Sora 2 模型和 Videos API 已于 2026 年 9 月 24 日关闭，没有一对一替代 API。
- Google Imagen：官方说明已关闭，改用 Nano Banana。
- Google Veo 3.1 Preview：在 Gemini API 中已于 2026 年 10 月 22 日关闭，改用 Gemini Omni Flash 或企业平台上的 GA 模型。
- 即梦视频生成：即梦产品概述页将视频生成 S2.0 Pro 标注为「陆续下线中」，本次没有核对到仍可用的即梦视频接口文档。

## 官网未写全或未能核对的信息

- 火山方舟：视频生成教程、Seedance 2.5 教程、模型下线公告、模型价格页本次抓取失败，未核对下线与价格信息。
- 阿里云百炼：千问图像模型列表在「模型选择」页（qwen-image-2.0 系列）与 API 参考页（qwen-image-2.1-pro / turbo）不一致。
- MiniMax：模型介绍页把 Hailuo 系列和 image-01 系列放在「历史模型」，FAQ 模型列表页把它们列为可用，是否停止新接入官网未说明。
- 可灵：除 Kling 4.0 视频与 Kling Image 4.0 外，其余模型的接口路径未逐页核对。
- Vidu：模型地图标注 viduq4-preview 不支持文生视频，但存在 Q4 文生视频页面，且其示例请求的是 img2video 接口。
- 百度千帆：价格页出现的其他计费项没有在模型列表页给出模型 ID。
