# 百度智能云 千帆 图片与视频生成 API

- 查阅日期：2026-12-14
- 覆盖能力：图片生成、视频生成
- 官方文档入口：<https://cloud.baidu.com/doc/qianfan/index.html>

## 1. 官方文档链接

| 内容 | 链接 |
| --- | --- |
| 模型列表 | <https://cloud.baidu.com/doc/qianfan/s/rmh4stp0j> |
| 图片生成 API（通用图像生成） | <https://cloud.baidu.com/doc/qianfan-api/s/8m7u6un8a> |
| 图像生成教程 | <https://cloud.baidu.com/doc/qianfan-docs/s/bm8wv3h6f> |
| 创建视频生成任务 | <https://cloud.baidu.com/doc/qianfan-api/s/8mwbylac7> |
| 查询视频生成任务 | <https://cloud.baidu.com/doc/qianfan-api/s/Imwc2p4go> |
| 认证鉴权 | <https://cloud.baidu.com/doc/qianfan-api/s/ym9chdsy5> |
| 图像生成模型价格 | <https://cloud.baidu.com/doc/qianfan/s/Imxg2hg3k> |
| 视频生成模型价格 | <https://cloud.baidu.com/doc/qianfan/s/hmmk6xgnc> |

## 2. 鉴权方式

- 使用 API Key 鉴权：请求头 `Authorization: Bearer YOUR_API_KEY`。千帆 API Key 形如 `bce-v3/...`。
- 在控制台「安全认证 - API Key」创建。

## 3. 模型列表（模型列表页）

| 类型 | 模型名称 | 模型 ID（model 参数） | 说明 |
| --- | --- | --- | --- |
| 图像生成 | MuseSteamer Air Image（蒸汽机 Air-Image） | `musesteamer-air-image` | 最大输入 1000 字符，默认流控 6 RPM |
| 视频生成 | ERNIE-Wizshot-ME（文心一镜微表情大模型） | `ernie-wizshot-me` | 并发数 1，排队数 1 |

价格页中出现的其他计费项（如图像的 o1-base、v3o、V3-base，视频的 KO1、K3O、K3.0）在模型列表页没有对应的模型 ID，本文不据此推断模型 ID。

## 4. 图片生成

- 接口：`POST https://qianfan.baidubce.com/v2/musesteamer/images/generations`，同步返回。

| 参数 | 必选 | 说明 |
| --- | --- | --- |
| `model` | 是 | `musesteamer-air-image` |
| `prompt` | 是 | 生图描述 |
| `size` | 否 | 默认 `1024x1024`；可选 `1280x720`、`720x1280`、`1152x864`、`864x1152`、`1328x1328`、`1664x928`、`928x1664`、`1472x1104`、`1104x1472`；非可选值自动处理为 1024x1024 |
| `seed` | 否 | 随机种子，(0, 4294967295] |
| `prompt_extend` | 否 | 是否智能改写，默认 `true` |
| `watermark` | 否 | 默认 `false`；`true` 时右下角添加「AI生成」水印 |

调用用例（官方示例，密钥替换为占位符）：

```bash
curl --location 'https://qianfan.baidubce.com/v2/musesteamer/images/generations' \
  --header 'Content-Type: application/json' \
  --header 'Authorization: Bearer YOUR_API_KEY' \
  --data '{
    "model": "musesteamer-air-image",
    "prompt": "画一只小狗"
  }'
```

返回：`data[]` 中 `url` 为图片链接，有效期 24 小时。

```json
{
    "id": "as-p5vuu9vgsn",
    "created": 1735264326,
    "data": [
        { "url": "http://qianfan-img-gen.bj.bcebos.com/...png?authorization=..." }
    ]
}
```

## 5. 视频生成

| 步骤 | 方法与地址 |
| --- | --- |
| 创建任务（异步） | `POST https://qianfan.baidubce.com/v2/mm/ernie/ernie-wizshot-me` |
| 查询任务 | `GET https://qianfan.baidubce.com/v2/mm/ernie/tasks?task_id=YOUR_TASK_ID` |

ERNIE-Wizshot-ME 是面向播客 / 影视分镜的人物视频生成模型，输入为人物设定、分镜图、人物音频和台词等。

主要参数：

| 参数 | 必选 | 说明 |
| --- | --- | --- |
| `model` | 是 | `ernie-wizshot-me` |
| `scene_type` | 否 | `podcast`（默认）或 `film`（影视场景，体验版） |
| `personas` | 是 | 人物设定字典，1～10 个人物（建议 ≤ 3）。每个人物含 `avatar_url`（人物图片，必选）、`mid`（含人声的 wav 音频 URL，10～60 秒，必选）、`identity`、`temperament` |
| `fragments` | 是 | 分段列表，固定 1 个；含 `shots` 子镜头列表（1～10 个，建议 ≤ 4） |
| `shots[].camera_settings` | 是 | `camera_movement`（运镜）、`shot_image`（分镜图 URL） |
| `shots[].characters` | 是 | 出场人物 |
| `shots[].segments` | 是 | 说话片段 1～10 个，含 `character_speaker` 和 `production_elements`（`dialog` 台词、`emotion` 情绪、`performance`、`voice_settings`、`silence_duration`） |

每个 fragment 的合成语音时长 + 静音时长须在 4～16 秒之间。

创建任务返回：

```json
{
  "id": "as-***",
  "task_id": "67c999d***8e8c05a4"
}
```

查询用例（官方示例）：

```bash
curl --location 'https://qianfan.baidubce.com/v2/mm/ernie/tasks?task_id=YOUR_TASK_ID' \
  --header 'Content-Type: application/json' \
  --header 'Authorization: Bearer YOUR_API_KEY'
```

查询返回 `status`：`pending`、`processing`、`succeeded`、`failed`；成功后 `content.video_url` 为视频地址，有效期 24 小时，视频内容最多保存 30 天。

## 6. 注意事项

- 官方图片 API 页面的 Python 示例使用了另一个地址 `/v2/images/generations` 和模型 `qwen-image`，与该页正文的 `/v2/musesteamer/images/generations` 和 `musesteamer-air-image` 不一致；本文以正文和 curl 示例为准。
- 千帆旧版 qianfan-api 首页地址本次访问返回 404，API 文档通过模型列表页中的链接找到。
