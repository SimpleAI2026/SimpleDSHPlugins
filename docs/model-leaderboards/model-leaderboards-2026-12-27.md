# 模型排行数据（2026-12-27）

本文件整理 Hugging Face、LMArena、Artificial Analysis、OpenRouter 和 GitHub 的主要模型排行，供 [add-star500-model-leaderboard-charts](../../openspec/changes/add-star500-model-leaderboard-charts/proposal.md) 使用。完整收录数据见 [model-leaderboards-2026-12-27.csv](model-leaderboards-2026-12-27.csv)，共 **700 条、72 个榜单**。Hugging Face 基准榜索引另见 [model-leaderboards-hf-benchmarks-2026-12-27.csv](model-leaderboards-hf-benchmarks-2026-12-27.csv)，共 66 个基准。

抓取时间为 **2026-12-27 14:41:58 至 2026-12-27 14:42:41（北京时间，UTC+8）**。Artificial Analysis 于 **2026-12-27 14:50:44（北京时间）** 改用免费档 API 重新拉取。每条 CSV 记录都带有各自的抓取时间和来源 URL。来源发布日期与抓取时间分开记录；来源未提供发布日期时留空。这是离线快照，不是实时数据。

不同来源、不同榜单的分数、单位和统计范围不同，**不能直接横向比较，也不生成跨榜综合分**。同一模型出现在多个榜单时分别保留。评测、用户投票、下载、点赞、趋势和用量分别标注。领域分类是为界面筛选做的中文归类，原始分类保留在 CSV 的 `original_category`；任务标签只说明模型被标注用于什么任务，不代表该模型在该领域的能力结论。

## 来源与收录概况

| 来源 | 排名依据 | 榜单数 | CSV 条数 |
| --- | --- | --- | --- |
| Hugging Face 基准榜 | 评测 | 17 | 150 |
| Hugging Face 模型库 | 下载、点赞、趋势 | 12 | 150 |
| LMArena | 用户投票、实际会话评测 | 14 | 140 |
| Artificial Analysis | 评测 | 7 | 80 |
| OpenRouter | 用量、用量增长、消费占比 | 18 | 140 |
| GitHub 快照 | 用户投票、实际会话评测 | 4 | 40 |

## 获取失败与部分数据

| 地址 | HTTP 状态 | 抓取时间（北京时间） | 说明与替代方式 |
| --- | --- | --- | --- |
| [链接](https://arena.ai/leaderboard/text) | 403 | 2026-12-27 14:41:58 | LMArena 官方网页返回 403；改用 LMArena 在 Hugging Face 发布的官方数据集 `lmarena-ai/leaderboard-dataset`，未绕过网页限制。 |
| [链接](https://artificialanalysis.ai/api/v2/data/llms/models) | 410 | 2026-12-27 14:41:58 | Artificial Analysis 旧版 API 已停用（410）；改读公开排行页面内嵌数据。 |
| [链接](https://huggingface.co/api/benchmarks) | 401 | 2026-12-27 14:41:58 | 尝试的 `/api/benchmarks` 返回 401；改用各基准数据集的 `/api/datasets/<id>/leaderboard`。 |
| [链接](https://huggingface.co/docs/leaderboards/finding-leaderboards) | 404 | 2026-12-27 14:42:06 | 尝试的文档地址返回 404；不影响数据获取。 |
| [链接](https://artificialanalysis.ai/leaderboards/coding) | 404 | 2026-12-27 14:42:06 | 尝试的 `/leaderboards/coding` 返回 404；编程分项改用主排行页内嵌的 FrontierCode-AA 2.0 等分项。 |
| [链接](https://openrouter.ai/rankings/text) | 404 | 2026-12-27 14:42:41 | 尝试的 `/rankings/text` 返回 404；文本数据来自 OpenRouter 默认排行页 `/rankings`。 |
| [链接](https://artificialanalysis.ai/api/v2/language/models/free) | 401 | 2026-12-27 14:42:41 | 当时未提供密钥，返回 401；改读公开排行页面内嵌数据。 |
| [链接](https://artificialanalysis.ai/api/v2/language/models/free) | 200 | 2026-12-27 14:50:44 | 使用用户提供的密钥后，免费档 API 返回 200。当前 Artificial Analysis 数据改以此接口为准。 |
| [链接](https://artificialanalysis.ai/api/v2/language/models) | 403 | 2026-12-27 14:50:44 | 完整语言模型列表需要 Pro 订阅，返回 403。未改用其他方式获取 Pro 字段。 |

部分数据说明：

- Hugging Face 官方文档只介绍榜单类型。66 个基准及其领域分组来自第三方 QuantID 索引，该索引自称与 Hugging Face 无隶属关系。从中选取覆盖全部 10 个领域的 17 个基准，直接读取 Hugging Face 官方 API，每个基准最多取前 10 条；其余 49 个基准只保留索引中的第一名和条目数。HF 基准分数来自模型仓库发布的评测结果；本次收录的 150 条中，`verified=true` 为 0 条，`verified=false` 为 150 条。
- Hugging Face 模型库只取全站下载、点赞、趋势各前 20，以及 9 个任务各自按下载量排序的前 10。下载量是 API 返回的 `downloads` 字段，不代表模型能力。
- LMArena 收录 9 个主榜和 5 个文本子类，每榜前 10。未收录全部语言、职业和风格控制子类。搜索榜发布日期为 2026-11-19，文生图和图像编辑为 2026-12-16，比其他榜单旧。第三方 whatisthelatest.ai 仅用于初步核对，未作为 CSV 数据来源。
- Artificial Analysis 已改为通过免费档 API 拉取。`GET /api/v2/language/models/free` 返回 200，共 828 个模型或推理档位，其中 112 个有综合智能指数。`GET /api/v2/language/models` 返回 403，提示完整列表需要 Pro 订阅。免费档的编程指数和智能体指数全部为空，也不包含单项基准分数。因此当前收录综合智能指数 v5.1，以及经济学、工程、金融与会计、医疗健康、法律、战略与运营六个能力指数。此前从公开页面整理的单项评测不再作为当前 Artificial Analysis 数据。接口未给出统一的榜单发布日期。免费档不返回开放权重和上下文长度。
- OpenRouter 文本榜按 tokens 排名；图像、向量、重排、视频、语音合成和语音转写按请求数排名。CSV 数值由页面显示的缩写换算，是近似值，原文保留在 `extra.display_value`。带 `*` 的模型表示 BYOK 用量受到限制。趋势榜按用量增长排序，新模型排在前面。任务消费占比取自页面内嵌数据，统计窗口为 30 天；该内嵌数据与同页可见文字中的部分百分比略有差异，本文件统一使用内嵌数据。
- GitHub 快照是第三方汇总，与 LMArena 数据有重叠。仓库最新快照日期为 2026-12-26，共 114 个模型；另取 2026-12-20 的历史快照作对照。GitHub 快照没有为每个模型提供完整的适用领域标签。

## 许可与再分发

- LMArena 官方数据集 `lmarena-ai/leaderboard-dataset` 标注为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)。本文件做了筛选、字段整理和数值舍入。
- OpenRouter 排行页声明排行数据采用 CC BY 4.0，使用时需署名。
- GitHub 仓库 `AmigaMeow/llm-leaderboard-data` 标注 MIT；其中的上游数据仍受上游条款约束。
- [Artificial Analysis 使用条款](https://artificialanalysis.ai/terms-of-use)（页面标注 2026-09-15 修订）将网站内容限制为个人、非商业使用，并限制复制和分发。[Data API 说明](https://artificialanalysis.ai/data-api)写明免费 API 仅供内部使用，不能再分发。用户已授权使用其密钥拉取接口数据。这不等于 Artificial Analysis 授予公开再分发许可。本文件中的 Artificial Analysis 数据仍仅供本地参考；随插件公开分发前，需要取得该来源的分发授权或排除这部分数据。密钥不写入本文件。
- Hugging Face 的模型许可证逐条记录；未记录的许可证留空，不推断为开放权重。

## CSV 字段

| 字段 | 含义 |
| --- | --- |
| `source`、`board_id`、`board` | 来源、榜单唯一标识、榜单名称 |
| `domain`、`original_category` | 用于筛选的中文领域、来源原始分类或任务标签 |
| `ranking_basis` | 评测、用户投票、实际会话评测、下载、点赞、趋势、用量、用量增长或消费占比 |
| `rank` | 榜内排名；来源未提供排名时，按来源返回顺序或按对应指标计算 |
| `model`、`organization` | 模型名称、发布组织 |
| `metric`、`value`、`unit`、`direction` | 指标名称、数值、单位、排序方向 |
| `lower_bound`、`upper_bound` | 来源提供的置信区间；没有则留空 |
| `votes_or_count` | LMArena 投票数或智能体会话数；没有则留空 |
| `license`、`open_weights` | 许可证、是否开放权重；未知留空 |
| `source_date`、`fetched_at`、`source_url` | 来源数据日期、抓取时间（北京时间）、实际读取地址 |
| `extra` | JSON，保存下载量、价格、上下文、核验状态等附加字段 |

CSV 中的空值表示来源没有提供，不能当作 0。Hugging Face 基准榜中同一模型可能有多条评测记录，保留来源原样。

## Hugging Face 基准榜

说明文档：[Hugging Face Leaderboards](https://huggingface.co/docs/leaderboards/index)。领域索引：[QuantID 第三方索引](https://quantid-huggingface-official-benchmark-leaderboards.static.hf.space/b/index.html)。下表分数直接来自 Hugging Face API。

### terminal-bench-2.1

榜单 ID：`hf-bench-0`。领域：智能体。排名依据：**评测**。指标：terminal-bench-2.1（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/harborframework/terminal-bench-2.1/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | PCL-RSI-lab/Seshat-agent-pro | 93.3 | 否 |
| 2 | deepseek-ai/DeepSeek-V4.1-Flash | 90.6 | 否 |
| 3 | XiaomiMiMo/MiMo-V2.6-Pro-RL | 89.9 | 否 |
| 4 | zai-org/GLM-5.3 | 88.2 | 否 |
| 5 | intel-ai/GLM-5.3-MXFP4-AutoRound | 88.2 | 否 |
| 6 | deepseek-ai/DeepSeek-V4-Pro-0813 | 87.9 | 否 |
| 7 | internlm/Sage-S2.1-Flash | 87.9 | 否 |
| 8 | XiaomiMiMo/MiMo-V2.6-Flash-RL | 87.6 | 否 |
| 9 | Qwen/Qwen3.8-2.4T-A95B | 86.6 | 否 |
| 10 | ornith-ai/Ornith-1.5-397B | 86.1 | 否 |

### IFBench_test

榜单 ID：`hf-bench-3`。领域：智能体。排名依据：**评测**。指标：IFBench_test（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/allenai/IFBench_test/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | Qwen/Qwen3.8-2.4T-A95B | 82.8 | 否 |
| 2 | Aleph-Alpha/Bienenelfe-1.1 | 82.7 | 否 |
| 3 | FINAL-Bench/Darwin-180B-RSI-R3 | 81.33 | 否 |
| 4 | Qwen/Qwen3.8-Flash-Next | 81.3 | 否 |
| 5 | InternScience/Agents-A1 | 80.61 | 否 |
| 6 | thinkingmachines/Inkling | 79.8 | 否 |
| 7 | reflection/Beam-1.0-501B-A23B | 79.6 | 否 |
| 8 | Qwen/Qwen3.8-27B | 79.5 | 否 |
| 9 | meta-models/Muse-Glimmer-30B | 77 | 否 |
| 10 | Qwen/Qwen3.5-397B-A17B | 76.5 | 否 |

### MMMU_Pro

榜单 ID：`hf-bench-25`。领域：视觉与视频。排名依据：**评测**。指标：MMMU_Pro（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/MMMU/MMMU_Pro/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | moonshotai/Kimi-K3.1-Pro | 90 | 否 |
| 2 | moonshotai/Kimi-K3.1-Pro | 84.1 | 否 |
| 3 | Jibay-Ai/Jibay_6 | 82 | 否 |
| 4 | FINAL-Bench/Darwin-180B-RSI | 79.48 | 否 |
| 5 | moonshotai/Kimi-K2.6 | 79.4 | 否 |
| 6 | moonshotai/Kimi-K2.5 | 78.5 | 否 |
| 7 | internlm/Intern-S2-Preview | 76.88 | 否 |
| 8 | Qwen/Qwen3.6-27B | 75.8 | 否 |
| 9 | Qwen/Qwen3.6-35B-A3B | 75.3 | 否 |
| 10 | Qwen/Qwen3.5-27B | 75 | 否 |

### Video-MME-v2

榜单 ID：`hf-bench-29`。领域：视觉与视频。排名依据：**评测**。指标：Video-MME-v2（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 7 条。[数据来源](https://huggingface.co/api/datasets/MME-Benchmarks/Video-MME-v2/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | MiniMaxAI/MiniMax-M3 | 85.4 | 否 |
| 2 | meta-models/Muse-Spark-Open-816B-A42B | 61.5 | 否 |
| 3 | moonshotai/Kimi-K2.5 | 61.1 | 否 |
| 4 | Qwen/Qwen3.5-397B-A17B | 55.9 | 否 |
| 5 | moonshotai/Kimi-K2.5 | 54.4 | 否 |
| 6 | Qwen/Qwen3.5-397B-A17B | 48.9 | 否 |
| 7 | dots-studio/dots3-note-prev | 39.3 | 否 |

### MMLU-Pro

榜单 ID：`hf-bench-30`。领域：科学与知识。排名依据：**评测**。指标：MMLU-Pro（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/TIGER-Lab/MMLU-Pro/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | internlm/Intern-S2-Preview-397B | 89.75 | 否 |
| 2 | FINAL-Bench/Darwin-180B-RSI | 88.12 | 否 |
| 3 | MiniMaxAI/MiniMax-M2.1 | 88 | 否 |
| 4 | internlm/Intern-S2-Preview | 88 | 否 |
| 5 | Qwen/Qwen3.5-397B-A17B | 87.8 | 否 |
| 6 | deepseek-ai/DeepSeek-V4-Pro | 87.5 | 否 |
| 7 | moonshotai/Kimi-K2.5 | 87.1 | 否 |
| 8 | nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-BF16 | 86.8 | 否 |
| 9 | nvidia/NVIDIA-Nemotron-3-Ultra-550B-A55B-NVFP4 | 86.8 | 否 |
| 10 | Qwen/Qwen3.5-122B-A10B | 86.7 | 否 |

### gpqa

榜单 ID：`hf-bench-31`。领域：科学与知识。排名依据：**评测**。指标：gpqa（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/Idavidrein/gpqa/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | Jibay-Ai/Jibay_6 | 100 | 否 |
| 2 | FINAL-Bench/Darwin-180B-RSI | 94.44 | 否 |
| 3 | moonshotai/Kimi-K3.1-Pro | 94.2 | 否 |
| 4 | moonshotai/Kimi-K3 | 93.5 | 否 |
| 5 | ExclusiveMoviesOfficial/Kimi-K3 | 93.5 | 否 |
| 6 | FINAL-Bench/Darwin-397B-ZTC | 93.43 | 否 |
| 7 | thinkingmachines/Inkling-2-Small | 93 | 否 |
| 8 | FINAL-Bench/Darwin-760B-RSI | 92.93 | 否 |
| 9 | ornith-ai/Ornith-1.5-397B | 92.8 | 否 |
| 10 | Qwen/Qwen3.8-2.4T-A95B | 92.6 | 否 |

### hle

榜单 ID：`hf-bench-32`。领域：科学与知识。排名依据：**评测**。指标：hle（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/cais/hle/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | moonshotai/Kimi-K3.1-Pro | 70 | 否 |
| 2 | deepseek-ai/DeepSeek-V4.1-Flash | 63.9 | 否 |
| 3 | zai-org/GLM-5.3 | 62.5 | 否 |
| 4 | intel-ai/GLM-5.3-MXFP4-AutoRound | 62.5 | 否 |
| 5 | meta-models/Muse-Spark-Open-816B-A42B | 61 | 否 |
| 6 | ornith-ai/Ornith-1.5-397B | 56.1 | 否 |
| 7 | moonshotai/Kimi-K3 | 56 | 否 |
| 8 | ExclusiveMoviesOfficial/Kimi-K3 | 56 | 否 |
| 9 | tencent/Hy4-preview | 55.4 | 否 |
| 10 | zai-org/GLM-5.3-Flash | 55.3 | 否 |

### olmOCR-bench

榜单 ID：`hf-bench-40`。领域：文档与 OCR。排名依据：**评测**。指标：olmOCR-bench（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/allenai/olmOCR-bench/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | SoMarkAI/OXR-1.0 | 87.84 | 否 |
| 2 | infly/Infinity-Parser2-Pro | 87.6 | 否 |
| 3 | ProKope-AI/ProKope-4B-Eagle-Eye | 87.06 | 否 |
| 4 | lightonai/LightOnOCR-3-4B | 86.3 | 否 |
| 5 | datalab-to/chandra-ocr-2 | 85.8 | 否 |
| 6 | lightonai/LightOnOCR-3-0.8B | 85.5 | 否 |
| 7 | AminiTech/Soma-1X-lite | 84.82 | 否 |
| 8 | lightonai/LightOnOCR-3-1B | 84.5 | 否 |
| 9 | dots-studio/dots.mocr | 83.9 | 否 |
| 10 | datalab-to/surya-ocr-2.5 | 83.7 | 否 |

### SWE-bench_Verified

榜单 ID：`hf-bench-44`。领域：编程。排名依据：**评测**。指标：SWE-bench_Verified（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/SWE-bench/SWE-bench_Verified/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | ornith-ai/Ornith-1.5-397B | 86 | 否 |
| 2 | mindlab-research/Macaron-V1-Venti | 85.6 | 否 |
| 3 | mindlab-research/Macaron-V1-Coding-Venti | 85.6 | 否 |
| 4 | ornith-ai/Ornith-1.0-397B | 82.4 | 否 |
| 5 | reflection/Beam-1.0-501B-A23B | 81.6 | 否 |
| 6 | deepseek-ai/DeepSeek-V4-Pro | 80.6 | 否 |
| 7 | MiniMaxAI/MiniMax-M3 | 80.5 | 否 |
| 8 | moonshotai/Kimi-K2.6 | 80.2 | 否 |
| 9 | thinkingmachines/Inkling-Small | 80.2 | 否 |
| 10 | RMDWLLC/Jah-8.0 | 79.2 | 否 |

### SWE-bench_Pro

榜单 ID：`hf-bench-45`。领域：编程。排名依据：**评测**。指标：SWE-bench_Pro（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/ScaleAI/SWE-bench_Pro/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | thinkingmachines/Inkling-2-Small | 97.7 | 否 |
| 2 | PCL-RSI-lab/Seshat-agent-pro | 94.94 | 否 |
| 3 | RecursiveSI/flint-v1.1 | 91.5 | 否 |
| 4 | inclusionAI/Ling-3.1-flash | 68.74 | 否 |
| 5 | Qwen/Qwen3.8-2.4T-A95B | 67.7 | 否 |
| 6 | reflection/Beam-1.0-501B-A23B | 66.1 | 否 |
| 7 | tencent/Hy4-preview | 65.7 | 否 |
| 8 | ornith-ai/Ornith-1.5-397B | 65.1 | 否 |
| 9 | nitrai-research/Moderato-V1-Pro | 63.3 | 否 |
| 10 | Qwen/Qwen3.8-Flash-Next | 62.5 | 否 |

### finance_agent

榜单 ID：`hf-bench-51`。领域：法律与金融。排名依据：**评测**。指标：finance_agent（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/vals-ai/finance_agent/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | deepseek-ai/DeepSeek-V4.1-Flash | 65.428 | 否 |
| 2 | zai-org/GLM-5.3 | 65.004 | 否 |
| 3 | deepseek-ai/DeepSeek-V4.1-Flash-1017 | 62.933 | 否 |
| 4 | mistralai/Mistral-Large-4-1T-A52B | 61.723 | 否 |
| 5 | tencent/Hy4-preview | 61.623 | 否 |
| 6 | moonshotai/Kimi-K3.1-Pro | 61.488 | 否 |
| 7 | zai-org/GLM-5.3-Flash | 60.587 | 否 |
| 8 | moonshotai/Kimi-K3 | 60.013 | 否 |
| 9 | stepfun-ai/Step-5-Preview | 58.9 | 否 |
| 10 | MiniMaxAI/MiniMax-M3.1-Flash | 58.826 | 否 |

### LEXam

榜单 ID：`hf-bench-52`。领域：法律与金融。排名依据：**评测**。指标：LEXam（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/LEXam-Benchmark/LEXam/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | FINAL-Bench/Darwin-760B-RSI | 71.84 | 否 |
| 2 | FINAL-Bench/Darwin-180B-RSI | 68.94 | 否 |
| 3 | deepseek-ai/DeepSeek-R1 | 52.41 | 否 |
| 4 | Qwen/Qwen3-235B-A22B-Thinking-2507 | 48.19 | 否 |
| 5 | openai/gpt-oss-120b | 47.71 | 否 |
| 6 | deepseek-ai/DeepSeek-V3 | 46.57 | 否 |
| 7 | Qwen/Qwen3-32B | 45.3 | 否 |
| 8 | Qwen/Qwen3-Next-80B-A3B-Thinking | 43.31 | 否 |
| 9 | Axonry/pr181-qwen3.5-2b | 42.5982 | 否 |
| 10 | openai/gpt-oss-20b | 40.78 | 否 |

### aime_2026

榜单 ID：`hf-bench-56`。领域：数学。排名依据：**评测**。指标：aime_2026（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/MathArena/aime_2026/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | deepseek-ai/DeepSeek-V4.1-Flash | 100 | 否 |
| 2 | FINAL-Bench/Darwin-180B-RSI | 100 | 否 |
| 3 | Jibay-Ai/Jibay_6 | 100 | 否 |
| 4 | zai-org/GLM-5.2 | 99.2 | 否 |
| 5 | reflection/Beam-1.0-501B-A23B | 97.7 | 否 |
| 6 | thinkingmachines/Inkling | 97.1 | 否 |
| 7 | skt/A.X-K2 | 97.1 | 否 |
| 8 | stepfun-ai/Step-3.5-Flash | 96.67 | 否 |
| 9 | moonshotai/Kimi-K2.6 | 96.4 | 否 |
| 10 | moonshotai/Kimi-K2.5 | 95.83 | 否 |

### gsm8k

榜单 ID：`hf-bench-57`。领域：数学。排名依据：**评测**。指标：gsm8k（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/openai/gsm8k/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | Jibay-Ai/Jibay_6 | 100 | 否 |
| 2 | XiaomiMiMo/MiMo-V2.5-Pro | 99.6 | 否 |
| 3 | meta-llama/Llama-3.1-405B | 96.8 | 否 |
| 4 | inclusionAI/LLaDA2.0-flash | 96.06 | 否 |
| 5 | ibm-granite/granite-4.1-30b | 94.16 | 否 |
| 6 | Motif-Technologies/Motif-3-Base | 93.93 | 否 |
| 7 | meta-llama/Llama-3.2-90B-Vision-Instruct | 93.1008 | 否 |
| 8 | deepseek-ai/DeepSeek-V4-Pro | 92.6 | 否 |
| 9 | ibm-granite/granite-4.1-8b | 92.49 | 否 |
| 10 | Axonry/pr181-qwen3.5-2b | 92.4185 | 否 |

### open-asr-leaderboard

榜单 ID：`hf-bench-59`。领域：语音。排名依据：**评测**。指标：open-asr-leaderboard（原始评测值，越低越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/datasets/hf-audio/open-asr-leaderboard/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | Edge0/ARK-ASR-3B | 4.76 | 否 |
| 2 | OpenMOSS-Team/MOSS-Transcribe-preview-2B | 4.87 | 否 |
| 3 | OpenMOSS-Team/MOSS-Transcribe-Diarize | 5.17 | 否 |
| 4 | hf-audio/MOSS-Transcribe-Diarize-HF | 5.17 | 否 |
| 5 | Allinsama/OpenMOSS-Team__MOSS-Transcribe-Diarize | 5.17 | 否 |
| 6 | moondream/parakeet-ultra | 5.32 | 否 |
| 7 | CohereLabs/cohere-transcribe-03-2026 | 5.42 | 否 |
| 8 | Edge0/ARK-ASR-0.6B | 5.53 | 否 |
| 9 | soundsgoodai/Zipformer-cr-ctc-transducer-XL-290M | 5.56 | 否 |
| 10 | Qwen/Qwen3-ASR-1.7B | 5.76 | 否 |

### BRIGHT

榜单 ID：`hf-bench-63`。领域：检索与向量。排名依据：**评测**。指标：BRIGHT（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 2 条。[数据来源](https://huggingface.co/api/datasets/mteb/BRIGHT/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | FINAL-Bench/Darwin-BRIGHT-Retriever | 0.307 | 否 |
| 2 | mteb/baseline-bm25s | 0.11 | 否 |

### vlabench_primitive_ft_lerobot_video

榜单 ID：`hf-bench-65`。领域：机器人。排名依据：**评测**。指标：vlabench_primitive_ft_lerobot_video（原始评测值，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 1 条。[数据来源](https://huggingface.co/api/datasets/VLABench/vlabench_primitive_ft_lerobot_video/leaderboard)

| 排名 | 模型 | 分数 | 已核验 |
| --- | --- | --- | --- |
| 1 | nvidia/GR00T-N1-2B | 39.7 | 否 |

## Hugging Face 模型库

### 全站下载量

榜单 ID：`hf-models-downloads`。领域：综合。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 20 条。[数据来源](https://huggingface.co/api/models?sort=downloads&direction=-1&limit=20&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | sentence-transformers/all-MiniLM-L6-v2 | sentence-similarity | 135,492,131 | 5,989 | 44 | apache-2.0 |
| 2 | autogluon/chronos-2 | time-series-forecasting | 128,288,892 | 71 | 6 | apache-2.0 |
| 3 | argmaxinc/whisperkit-coreml | automatic-speech-recognition | 103,499,728 | 234 | 4 | mit |
| 4 | cross-encoder/ms-marco-MiniLM-L6-v2 | text-ranking | 46,097,243 | 342 | 3 | apache-2.0 |
| 5 | unsloth/Qwen4-35B-A3B-GGUF | image-text-to-text | 45,416,287 | 4,887 | 232 | apache-2.0 |
| 6 | Comfy-Org/MiniMax-H3 | 未标注 | 38,543,267 | 2,896 | 45 | other |
| 7 | BAAI/bge-small-en-v1.5 | feature-extraction | 36,275,246 | 597 | 6 | mit |
| 8 | google-bert/bert-base-uncased | fill-mask | 28,001,650 | 2,854 | 1 | apache-2.0 |
| 9 | BAAI/bge-m3 | sentence-similarity | 27,079,436 | 3,720 | 16 | mit |
| 10 | openai-community/gpt2 | text-generation | 26,549,700 | 3,815 | 7 | mit |
| 11 | sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2 | sentence-similarity | 22,602,299 | 1,411 | 2 | apache-2.0 |
| 12 | Comfy-Org/Wan-2.2 | image-to-video | 21,766,220 | 1,133 | 19 | apache-2.0 |
| 13 | Comfy-Org/Z-Image-Turbo | 未标注 | 19,731,792 | 1,110 | 6 | apache-2.0 |
| 14 | AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF | image-text-to-text | 19,472,717 | 5,068 | 244.3 | apache-2.0 |
| 15 | jonatasgrosman/wav2vec2-large-xlsr-53-japanese | automatic-speech-recognition | 17,054,612 | 69 | 0 | apache-2.0 |
| 16 | Alibaba-NLP/gte-multilingual-base | sentence-similarity | 17,048,135 | 395 | 0 | apache-2.0 |
| 17 | google-t5/t5-small | translation | 15,541,692 | 639 | 2 | apache-2.0 |
| 18 | sentence-transformers/all-mpnet-base-v2 | sentence-similarity | 14,468,666 | 1,334 | 0 | apache-2.0 |
| 19 | openai/clip-vit-base-patch32 | zero-shot-image-classification | 14,294,794 | 1,067 | 4 | — |
| 20 | hexgrad/Kokoro-82M | text-to-speech | 13,900,526 | 7,619 | 52 | apache-2.0 |

### 全站点赞

榜单 ID：`hf-models-likes`。领域：综合。排名依据：**点赞**。指标：likes（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 20 条。[数据来源](https://huggingface.co/api/models?sort=likes&direction=-1&limit=20&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Qwen/Qwen3.8-27B | image-text-to-text | 3,149,694 | 21,638 | 41 | apache-2.0 |
| 2 | Lightricks/LTX-2.5 | image-to-video | 3,760,844 | 17,464 | 342 | other |
| 3 | black-forest-labs/FLUX.1-dev | text-to-image | 235,614 | 16,398 | 40 | other |
| 4 | deepseek-ai/DeepSeek-R1 | text-generation | 2,408,056 | 13,740 | 12 | mit |
| 5 | moonshotai/Kimi-K3 | image-text-to-text | 320,319 | 11,910 | 13 | other |
| 6 | Qwen/Qwen4-35B-A3B | image-text-to-text | 552,260 | 11,869 | 644 | apache-2.0 |
| 7 | facebook/sam3 | mask-generation | 947,653 | 9,586 | 140 | other |
| 8 | meta-llama/Llama-3.1-8B-Instruct | text-generation | 3,319,167 | 8,540 | 45 | llama3.1 |
| 9 | stabilityai/stable-diffusion-xl-base-1.0 | text-to-image | 4,985,420 | 8,501 | 14 | openrail++ |
| 10 | meta-llama/Meta-Llama-3-8B-Instruct | text-generation | 464,649 | 8,187 | 137 | llama3 |
| 11 | MiniMaxAI/MiniMax-H3 | image-text-to-video | 6,876,783 | 7,740 | 81 | other |
| 12 | hexgrad/Kokoro-82M | text-to-speech | 13,900,526 | 7,619 | 52 | apache-2.0 |
| 13 | Qwen/Qwen3.8-Flash-Next | image-text-to-text | 175,251 | 7,553 | 25 | other |
| 14 | black-forest-labs/FLUX.1-schnell | text-to-image | 269,178 | 7,233 | 32 | apache-2.0 |
| 15 | CompVis/stable-diffusion-v1-4 | text-to-image | 169,592 | 7,070 | 3 | creativeml-openrail-m |
| 16 | meta-llama/Meta-Llama-3-8B | text-generation | 82,154 | 6,771 | 5 | llama3 |
| 17 | openai/whisper-large-v3 | automatic-speech-recognition | 2,973,995 | 6,591 | 13 | apache-2.0 |
| 18 | pyannote/speaker-diarization-community-1 | automatic-speech-recognition | 4,873,284 | 6,495 | 75 | cc-by-4.0 |
| 19 | pyannote/speaker-diarization-3.1 | automatic-speech-recognition | 5,356,226 | 6,305 | 40 | mit |
| 20 | unsloth/Qwen3.8-27B-GGUF | 未标注 | 8,121,607 | 6,253 | 16 | apache-2.0 |

### 全站趋势

榜单 ID：`hf-models-trending`。领域：综合。排名依据：**趋势**。指标：trendingScore（趋势分，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 20 条。[数据来源](https://huggingface.co/api/models?sort=trendingScore&direction=-1&limit=20&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | meta-models/Muse-Glimmer-1.5-30B | image-text-to-text | 74,938 | 2,070 | 899 | apache-2.0 |
| 2 | zai-org/GLM-5.4 | text-generation | 11,852 | 983 | 820 | other |
| 3 | mistralai/NemoChonk-Nano-95B-A7B-Preview | image-text-to-text | 49,818 | 2,872 | 772 | other |
| 4 | Qwen/Qwen4-35B-A3B | image-text-to-text | 552,260 | 11,869 | 644 | apache-2.0 |
| 5 | deepseek-ai/DeepSeek-V4.1-Flash-1214 | image-text-to-text | 222,338 | 5,233 | 617 | mit |
| 6 | nvidia/Nemotron-Labs-Cascade-3-30B-A3B | text-generation | 20,602 | 1,167 | 581 | other |
| 7 | FermionResearch/Neutrino-2 | text-generation | 8,989 | 555 | 471 | other |
| 8 | unsloth/Muse-Glimmer-1.5-30B-GGUF | image-text-to-text | 3,483,991 | 1,037 | 417 | apache-2.0 |
| 9 | AtomicChat/Muse-Glimmer-1.5-30B-Uncensored-GGUF | image-text-to-text | 4,087,239 | 1,195 | 386.4 | apache-2.0 |
| 10 | ISTA-DASLab/Muse-Glimmer-1.5-30B-GSQ-RCO-GGUF | image-text-to-text | 944,453 | 542 | 369 | apache-2.0 |
| 11 | tencent/Hy4.1-flash | image-text-to-text | 4,769 | 425 | 358 | other |
| 12 | inclusionAI/Ling-3.3-flash | image-text-to-text | 1,283 | 388 | 347 | mit |
| 13 | Lightricks/LTX-2.5 | image-to-video | 3,760,844 | 17,464 | 342 | other |
| 14 | apple/FLiTo | image-to-3d | 97,569 | 1,074 | 308 | apple-amlr |
| 15 | LoyalAI/loyal-6gb | text-generation | 501,616 | 1,100 | 302 | apache-2.0 |
| 16 | nvidia/NVIDIA-Nemotron-Labs-Dory2.0-4B-GGUF | text-generation | 83,656 | 411 | 299 | other |
| 17 | neuphonic/neutts-mini-1 | text-to-speech | 7,353 | 382 | 248 | other |
| 18 | AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF | image-text-to-text | 19,472,717 | 5,068 | 244.3 | apache-2.0 |
| 19 | unsloth/Qwen4-35B-A3B-GGUF | image-text-to-text | 45,416,287 | 4,887 | 232 | apache-2.0 |
| 20 | ISTA-DASLab/DeepSeek-V4.1-Flash-1214-GSQ-RCO-GGUF | image-text-to-text | 1,709,605 | 314 | 194 | mit |

### text-generation 下载量

榜单 ID：`hf-task-text-generation`。领域：文本生成。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=text-generation&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | openai-community/gpt2 | text-generation | 26,549,700 | 3,815 | 7 | mit |
| 2 | deepseek-ai/DeepSeek-V3.2 | text-generation | 13,436,794 | 1,546 | 4 | mit |
| 3 | Qwen/Qwen3-14B | text-generation | 10,874,685 | 593 | 6 | apache-2.0 |
| 4 | Qwen/Qwen3-0.6B | text-generation | 9,555,661 | 1,899 | 18 | apache-2.0 |
| 5 | Qwen/Qwen3-4B-Instruct-2507 | text-generation | 7,563,362 | 1,119 | 10 | apache-2.0 |
| 6 | 0bserverx/Qwen3.8-27B-Heretic-Abliterated-Uncensored-GGUF | text-generation | 6,138,616 | 1,091 | 24.5 | apache-2.0 |
| 7 | ornith-ai/Ornith-1.5-9B-GGUF | text-generation | 5,701,693 | 3,514 | 13 | mit |
| 8 | turintech/Nemotron-3.5-Bolt-E4B-Artemis-GGUF | text-generation | 5,351,912 | 25 | 5 | other |
| 9 | facebook/opt-125m | text-generation | 5,304,275 | 265 | 2 | other |
| 10 | dphn/dolphin-2.9.1-yi-1.5-34b | text-generation | 4,801,297 | 77 | 0 | apache-2.0 |

### image-text-to-text 下载量

榜单 ID：`hf-task-image-text-to-text`。领域：视觉与视频。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=image-text-to-text&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | unsloth/Qwen4-35B-A3B-GGUF | image-text-to-text | 45,416,287 | 4,887 | 232 | apache-2.0 |
| 2 | AtomicChat/Qwen4-35B-A3B-Uncensored-GGUF | image-text-to-text | 19,472,717 | 5,068 | 244.3 | apache-2.0 |
| 3 | SC117/Qwen4-35B-A3B-abliterated-UD-GGUF | image-text-to-text | 11,516,015 | 1,991 | 108.5 | apache-2.0 |
| 4 | unsloth/Qwen3.8-Flash-Next-GGUF | image-text-to-text | 9,663,173 | 1,912 | 10 | other |
| 5 | microsoft/Florence-2-base | image-text-to-text | 9,185,750 | 434 | 2 | mit |
| 6 | unsloth/Inkling-2-Mini-GGUF | image-text-to-text | 9,184,467 | 2,318 | 30 | apache-2.0 |
| 7 | OpenUncensored/Qwen4-35B-A3B-Uncensored-GGUF | image-text-to-text | 9,059,890 | 723 | 26.6 | apache-2.0 |
| 8 | ISTA-DASLab/Qwen3.8-Flash-Next-GSQ-RCO-GGUF | image-text-to-text | 7,929,755 | 1,293 | 11 | apache-2.0 |
| 9 | ISTA-DASLab/Qwen4-35B-A3B-GSQ-RCO-GGUF | image-text-to-text | 7,453,998 | 2,841 | 173 | apache-2.0 |
| 10 | AtomicChat/Inkling-2-Mini-Uncensored-GGUF | image-text-to-text | 6,485,866 | 1,420 | 19.6 | apache-2.0 |

### text-to-image 下载量

榜单 ID：`hf-task-text-to-image`。领域：图像生成与编辑。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=text-to-image&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Comfy-Org/Qwen-Image-2.1 | text-to-image | 11,231,046 | 1,422 | 16 | other |
| 2 | Comfy-Org/Krea-2 | text-to-image | 7,336,570 | 992 | 15 | other |
| 3 | Comfy-Org/MiniMax-H3-Image | text-to-image | 5,165,484 | 602 | 10 | other |
| 4 | stabilityai/stable-diffusion-xl-base-1.0 | text-to-image | 4,985,420 | 8,501 | 14 | openrail++ |
| 5 | unsloth/Qwen-Image-2.1-Turbo-GGUF | text-to-image | 2,854,233 | 151 | 6 | other |
| 6 | Comfy-Org/Flux-2-Klein-4B | text-to-image | 2,231,403 | 149 | 0 | apache-2.0 |
| 7 | chatrlabs/Qwen-Image-2.1-Uncensored-Omni-Quantized | text-to-image | 1,914,763 | 2,392 | 84 | other |
| 8 | Comfy-Org/Flux-2-Dev | text-to-image | 1,842,795 | 374 | 0 | other |
| 9 | unsloth/Qwen-Image-2.1-GGUF | text-to-image | 1,589,528 | 505 | 5 | other |
| 10 | Omnico/Krea2_turbo_diff_loras | text-to-image | 1,513,399 | 100 | 1 | — |

### text-to-video 下载量

榜单 ID：`hf-task-text-to-video`。领域：视觉与视频。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=text-to-video&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | QuantStack/Wan2.2-TI2V-5B-GGUF | text-to-video | 1,059,170 | 289 | 6 | apache-2.0 |
| 2 | unsloth/Wan2.2-TI2V-5B-GGUF | text-to-video | 591,859 | 43 | 3 | apache-2.0 |
| 3 | Wan-AI/Wan2.1-T2V-1.3B-Diffusers | text-to-video | 408,749 | 186 | 0 | apache-2.0 |
| 4 | t8star/Vdn-Minimax-H3-Comfy | text-to-video | 378,349 | 28 | 0 | other |
| 5 | calcuis/wan-1.3b-gguf | text-to-video | 368,901 | 48 | 0 | apache-2.0 |
| 6 | ChrisColeTech/LTX-2.5-uncensored-v1.1-FP8 | text-to-video | 325,057 | 365 | 0.6 | unknown |
| 7 | QuantStack/Wan2.2-T2V-A14B-GGUF | text-to-video | 312,752 | 334 | 3 | apache-2.0 |
| 8 | Comfy-Org/PAN2 | text-to-video | 295,847 | 60 | 1 | apache-2.0 |
| 9 | drbaph/MiniMax-H3-Turbo-Lora-ComfyUI | text-to-video | 289,197 | 536 | 2 | apache-2.0 |
| 10 | Wan-AI/Wan2.2-TI2V-5B-Diffusers | text-to-video | 225,504 | 185 | 1 | apache-2.0 |

### automatic-speech-recognition 下载量

榜单 ID：`hf-task-automatic-speech-recognition`。领域：语音。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=automatic-speech-recognition&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | argmaxinc/whisperkit-coreml | automatic-speech-recognition | 103,499,728 | 234 | 4 | mit |
| 2 | jonatasgrosman/wav2vec2-large-xlsr-53-japanese | automatic-speech-recognition | 17,054,612 | 69 | 0 | apache-2.0 |
| 3 | Systran/faster-whisper-small | automatic-speech-recognition | 12,080,640 | 104 | 2 | mit |
| 4 | openai/whisper-small | automatic-speech-recognition | 6,553,487 | 654 | 5 | apache-2.0 |
| 5 | pyannote/speaker-diarization-3.1 | automatic-speech-recognition | 5,356,226 | 6,305 | 40 | mit |
| 6 | openai/whisper-base | automatic-speech-recognition | 4,880,987 | 314 | 3 | apache-2.0 |
| 7 | pyannote/speaker-diarization-community-1 | automatic-speech-recognition | 4,873,284 | 6,495 | 75 | cc-by-4.0 |
| 8 | openai/whisper-large-v3-turbo | automatic-speech-recognition | 4,688,209 | 3,575 | 19 | mit |
| 9 | jonatasgrosman/wav2vec2-large-xlsr-53-portuguese | automatic-speech-recognition | 4,207,806 | 59 | 0 | apache-2.0 |
| 10 | Systran/faster-whisper-base | automatic-speech-recognition | 4,136,780 | 51 | 1 | mit |

### text-to-speech 下载量

榜单 ID：`hf-task-text-to-speech`。领域：语音。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=text-to-speech&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | hexgrad/Kokoro-82M | text-to-speech | 13,900,526 | 7,619 | 52 | apache-2.0 |
| 2 | audio-cpp/audio.cpp-gguf | text-to-speech | 12,434,273 | 396 | 11 | other |
| 3 | coqui/XTTS-v2 | text-to-speech | 4,661,873 | 3,927 | 6 | other |
| 4 | ResembleAI/chatterbox | text-to-speech | 4,564,927 | 1,993 | 13 | mit |
| 5 | pnnbao-ump/VieNeu-TTS-v3-Turbo | text-to-speech | 3,205,139 | 134 | 3 | apache-2.0 |
| 6 | k2-fsa/OmniVoice | text-to-speech | 2,736,561 | 1,848 | 18 | — |
| 7 | Serveurperso/Qwen3-TTS-GGUF | text-to-speech | 1,931,449 | 84 | 1 | apache-2.0 |
| 8 | remsky/kokoro-inno-clone-tuner | text-to-speech | 1,742,003 | 34 | 2 | apache-2.0 |
| 9 | openbmb/VoxCPM2 | text-to-speech | 1,507,226 | 1,396 | 22 | apache-2.0 |
| 10 | onnx-community/Kokoro-82M-v1.0-ONNX | text-to-speech | 1,451,625 | 318 | 6 | apache-2.0 |

### feature-extraction 下载量

榜单 ID：`hf-task-feature-extraction`。领域：检索与向量。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=feature-extraction&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | BAAI/bge-small-en-v1.5 | feature-extraction | 36,275,246 | 597 | 6 | mit |
| 2 | BAAI/bge-large-en-v1.5 | feature-extraction | 10,137,245 | 711 | 5 | mit |
| 3 | ibm-granite/granite-embedding-small-english-r2 | feature-extraction | 9,618,819 | 104 | 2 | apache-2.0 |
| 4 | Xenova/all-MiniLM-L6-v2 | feature-extraction | 8,141,978 | 181 | 0 | apache-2.0 |
| 5 | BAAI/bge-base-en-v1.5 | feature-extraction | 7,800,590 | 471 | 1 | mit |
| 6 | intfloat/multilingual-e5-large | feature-extraction | 7,484,973 | 1,272 | 1 | mit |
| 7 | Qwen/Qwen3-Embedding-0.6B | feature-extraction | 4,360,034 | 1,332 | 6 | apache-2.0 |
| 8 | Xenova/bge-base-en-v1.5 | feature-extraction | 2,767,976 | 19 | 1 | mit |
| 9 | intfloat/multilingual-e5-large-instruct | feature-extraction | 1,936,240 | 650 | 1 | mit |
| 10 | microsoft/wavlm-large | feature-extraction | 1,848,964 | 128 | 1 | — |

### image-classification 下载量

榜单 ID：`hf-task-image-classification`。领域：视觉与视频。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=image-classification&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | timm/tf_efficientnetv2_s.in21k_ft_in1k | image-classification | 8,941,596 | 12 | 0 | apache-2.0 |
| 2 | timm/efficientnetv2_rw_s.ra2_in1k | image-classification | 3,419,944 | 6 | 1 | apache-2.0 |
| 3 | google/vit-base-patch16-224 | image-classification | 2,720,951 | 1,043 | 1 | apache-2.0 |
| 4 | timm/resnet18.a1_in1k | image-classification | 1,628,845 | 15 | 0 | apache-2.0 |
| 5 | timm/resnet50.a1_in1k | image-classification | 1,496,802 | 43 | 0 | apache-2.0 |
| 6 | BVRA/MegaDescriptor-T-224 | image-classification | 1,494,109 | 3 | 0 | cc-by-nc-4.0 |
| 7 | timm/efficientnetv2_rw_m.agc_in1k | image-classification | 1,383,604 | 2 | 0 | apache-2.0 |
| 8 | BVRA/MegaDescriptor-B-224 | image-classification | 1,293,878 | 0 | 0 | cc-by-nc-4.0 |
| 9 | Falconsai/nsfw_image_detection | image-classification | 1,192,364 | 1,206 | 0.2 | apache-2.0 |
| 10 | BVRA/MegaDescriptor-L-384 | image-classification | 1,062,682 | 19 | 0 | cc-by-nc-4.0 |

### robotics 下载量

榜单 ID：`hf-task-robotics`。领域：机器人。排名依据：**下载**。指标：downloads（次，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://huggingface.co/api/models?pipeline_tag=robotics&sort=downloads&direction=-1&limit=10&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=trendingScore&expand%5B%5D=pipeline_tag&expand%5B%5D=tags&expand%5B%5D=createdAt&expand%5B%5D=lastModified)

| 排名 | 模型 | 任务标签 | 下载量 | 点赞 | 趋势分 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | bageldotcom/worlddit | robotics | 759,042 | 12 | 0 | cc-by-4.0 |
| 2 | WitneyWW/acts-sensoronly-ablation | robotics | 260,143 | 0 | 0 | other |
| 3 | nvidia/Alpamayo2-Super | robotics | 126,878 | 178 | 4 | openmdw-1.1 |
| 4 | lerobot/smolvla_base | robotics | 73,529 | 517 | 3 | apache-2.0 |
| 5 | pollen-robotics/microduck-policies | robotics | 64,988 | 60 | 0 | apache-2.0 |
| 6 | lerobot/smolvla_libero | robotics | 56,586 | 9 | 0 | apache-2.0 |
| 7 | nvidia/Alpamayo2-Edge | robotics | 55,967 | 153 | 8 | openmdw-1.1 |
| 8 | openvla/openvla-7b | robotics | 53,005 | 272 | 1 | mit |
| 9 | lerobot/pi05_libero_finetuned_v044 | robotics | 47,886 | 30 | 1 | gemma |
| 10 | MangoGoes/libero4in1_wan2.2vae_latent_cosmos_style | robotics | 44,150 | 0 | 0 | other |

## LMArena

### 文本综合

榜单 ID：`arena-text`。领域：文本生成。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=text&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,547.51 | 1,537.61–1,557.42 | 5,330 | Proprietary |
| 2 | Gemini 4 Carbon (High) | google | 1,539.15 | 1,532.84–1,545.46 | 14,039 | Proprietary |
| 3 | Gemini 4 Argon (High) | google | 1,531.46 | 1,526.94–1,535.98 | 44,244 | Proprietary |
| 4 | Gemini 4 Neon (xHigh) | google | 1,527.91 | 1,521.64–1,534.18 | 16,030 | Proprietary |
| 5 | Claude Fable 5.1 (Max) | anthropic | 1,511.09 | 1,506.14–1,516.04 | 27,829 | Proprietary |
| 6 | Claude Opus 5.5 (High) | anthropic | 1,509.93 | 1,504.72–1,515.14 | 25,067 | Proprietary |
| 7 | Muse Wonder (Max) | meta | 1,506.7 | 1,501.56–1,511.85 | 26,825 | Proprietary |
| 8 | Gemini 4 Hydrogen (xHigh) | google | 1,506.29 | 1,500.06–1,512.51 | 15,203 | Proprietary |
| 9 | Claude Opus 5 (Max) | anthropic | 1,506.1 | 1,501.41–1,510.78 | 35,251 | Proprietary |
| 10 | Gemini Helium (xHigh) | google | 1,503.92 | 1,494.37–1,513.46 | 5,512 | Proprietary |

### 网页开发

榜单 ID：`arena-webdev`。领域：编程。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-23。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=webdev&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,938.4 | 1,920.24–1,956.55 | 2,226 | Proprietary |
| 2 | Claude Opus 5.6 (High) | anthropic | 1,852.91 | 1,832.23–1,873.58 | 1,374 | Proprietary |
| 3 | Claude Opus 5.5 (Max) | anthropic | 1,819.51 | 1,810.1–1,828.92 | 6,724 | Proprietary |
| 4 | Claude Fable 5.2 (xHigh) | anthropic | 1,815.09 | 1,803.27–1,826.91 | 3,696 | Proprietary |
| 5 | Kimi K3.2 Flash (Max) | moonshot | 1,779.79 | 1,761.07–1,798.5 | 1,421 | Proprietary |
| 6 | GPT-6.2 Astra (Max) | openai | 1,779.37 | 1,768.89–1,789.86 | 4,516 | Proprietary |
| 7 | Claude Sonnet 5.5 (xHigh) | anthropic | 1,770.91 | 1,762.76–1,779.06 | 8,872 | Proprietary |
| 8 | GPT-6 Astra (Max) | openai | 1,765.93 | 1,758.5–1,773.36 | 11,357 | Proprietary |
| 9 | Gemini 4 Neon (xHigh) | google | 1,761.69 | 1,752.2–1,771.18 | 5,166 | Proprietary |
| 10 | Gemini 4 Carbon (High) | google | 1,758.41 | 1,748.84–1,767.97 | 5,538 | Proprietary |

### 视觉理解

榜单 ID：`arena-vision`。领域：视觉与视频。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-23。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=vision&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,379.82 | 1,359.34–1,400.31 | 1,080 | Proprietary |
| 2 | Claude Fable 5 (High) | anthropic | 1,325.7 | 1,318.92–1,332.48 | 15,297 | Proprietary |
| 3 | Claude Fable 5.1 (Max) | anthropic | 1,321.99 | 1,314.55–1,329.43 | 9,202 | Proprietary |
| 4 | Claude Opus 5.5 (High) | anthropic | 1,320.33 | 1,312.24–1,328.43 | 8,369 | Proprietary |
| 5 | Muse Wonder (Max) | meta | 1,320.25 | 1,311.91–1,328.58 | 8,464 | Proprietary |
| 6 | Gemini 3.8 Flash (High) | google | 1,317.93 | 1,311.39–1,324.46 | 15,973 | Proprietary |
| 7 | Claude Opus 5 (High) | anthropic | 1,317.7 | 1,311.36–1,324.04 | 19,030 | Proprietary |
| 8 | Claude Opus 4.6 (High) | anthropic | 1,315.3 | 1,309.07–1,321.53 | 21,898 | Proprietary |
| 9 | Claude Opus 4.7 | anthropic | 1,315.01 | 1,309.14–1,320.87 | 27,253 | Proprietary |
| 10 | Claude Opus 4.7 (High) | anthropic | 1,313.74 | 1,307.33–1,320.14 | 22,352 | Proprietary |

### 文生图

榜单 ID：`arena-text-to-image`。领域：图像生成与编辑。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-16。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=text_to_image&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-Image-2.5 Sunburst | openai | 1,428.46 | 1,424.24–1,432.69 | 106,442 | Proprietary |
| 2 | GPT-Image-2.6 Sunburst (Medium) | openai | 1,415.38 | 1,408.93–1,421.83 | 27,810 | Proprietary |
| 3 | GPT-Image-2.5 Flare | openai | 1,399.23 | 1,395.09–1,403.37 | 105,176 | Proprietary |
| 4 | GPT-Image-2 (Medium) | openai | 1,380.28 | 1,376.74–1,383.83 | 124,549 | Proprietary |
| 5 | MAI-Image-2.7 | microsoft-ai | 1,377.54 | 1,368.33–1,386.76 | 6,846 | Proprietary |
| 6 | GPT-Image-2.6 Flare (Medium) | openai | 1,375.79 | 1,369.48–1,382.11 | 27,625 | Proprietary |
| 7 | Muse Image 2 | meta | 1,367.51 | 1,359.06–1,375.96 | 7,059 | Proprietary |
| 8 | Gemini Nano Banana 3 | google | 1,340.87 | 1,331.37–1,350.36 | 9,072 | Proprietary |
| 9 | MAI-Image-2.6 | microsoft-ai | 1,328.73 | 1,323.81–1,333.65 | 43,415 | Proprietary |
| 10 | Grok Imagine Image 2.0 | xai | 1,317.76 | 1,310.3–1,325.23 | 9,871 | Proprietary |

### 图像编辑

榜单 ID：`arena-image-edit`。领域：图像生成与编辑。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-16。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=image_edit&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-Image-2.5 Sunburst | openai | 1,518.41 | 1,514.4–1,522.42 | 211,894 | Proprietary |
| 2 | GPT-Image-2.5 Flare | openai | 1,485.3 | 1,481.45–1,489.15 | 208,900 | Proprietary |
| 3 | GPT-Image-2.6 Sunburst (Medium) | openai | 1,480.19 | 1,474.98–1,485.39 | 90,496 | Proprietary |
| 4 | MAI-Image-2.7 | microsoft-ai | 1,475.22 | 1,469.03–1,481.41 | 37,877 | Proprietary |
| 5 | Gemini Nano Banana 3 | google | 1,470.55 | 1,463.12–1,477.98 | 23,013 | Proprietary |
| 6 | GPT-Image-2 (Medium) | openai | 1,460.24 | 1,457.43–1,463.05 | 426,604 | Proprietary |
| 7 | Muse Image 2 | meta | 1,459.06 | 1,452.03–1,466.09 | 10,485 | Proprietary |
| 8 | GPT-Image-2.6 Flare (Medium) | openai | 1,454.78 | 1,449.64–1,459.92 | 89,526 | Proprietary |
| 9 | Grok Imagine Image 2.0 | xai | 1,438.43 | 1,432.65–1,444.21 | 33,755 | Proprietary |
| 10 | MAI-Image-2.6 | microsoft-ai | 1,427.25 | 1,422.54–1,431.96 | 82,419 | Proprietary |

### 文生视频

榜单 ID：`arena-text-to-video`。领域：视觉与视频。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-22。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=text_to_video&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Muse Video 2 | meta | 1,611.73 | 1,588.38–1,635.07 | 2,524 | Proprietary |
| 2 | Dreamina Seedance 2.6 (720p) | bytedance | 1,582.79 | 1,560.73–1,604.85 | 1,784 | Proprietary |
| 3 | Gemini Omni 1.2 Flash | google | 1,539.05 | 1,530.33–1,547.77 | 63,147 | Proprietary |
| 4 | Gemini Omni 1.1 Flash | google | 1,513.16 | 1,497.83–1,528.49 | 1,787 | Proprietary |
| 5 | Gemini Omni Flash | google | 1,511.12 | 1,503.07–1,519.17 | 66,699 | Proprietary |
| 6 | kling-4.0-20261103 | kling | 1,506.56 | 1,490.12–1,523 | 1,350 | Proprietary |
| 7 | Grok Imagine Video 1.5 | xai | 1,487.35 | 1,468.89–1,505.82 | 1,249 | Proprietary |
| 8 | Dreamina Seedance 2.5 (720p) | bytedance | 1,486.77 | 1,478.41–1,495.14 | 43,592 | Proprietary |
| 9 | Dreamina Seedance 2.0 (720p) | bytedance | 1,479.36 | 1,472.07–1,486.66 | 85,333 | Proprietary |
| 10 | Wan 3.0 | alibaba | 1,475.84 | 1,464.3–1,487.38 | 3,053 | Proprietary |

### 文档

榜单 ID：`arena-document`。领域：文档与 OCR。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-23。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=document&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,585.46 | 1,556.65–1,614.28 | 509 | Proprietary |
| 2 | Claude Fable 5.1 (Max) | anthropic | 1,513.02 | 1,497.73–1,528.3 | 1,437 | Proprietary |
| 3 | Claude Opus 5 (High) | anthropic | 1,508.65 | 1,502.91–1,514.39 | 15,999 | Proprietary |
| 4 | Claude Opus 4.6 (High) | anthropic | 1,507.07 | 1,500.59–1,513.55 | 29,264 | Proprietary |
| 5 | Claude Opus 4.6 | anthropic | 1,506.81 | 1,501.45–1,512.18 | 46,993 | Proprietary |
| 6 | Claude Fable 5 (High) | anthropic | 1,496.51 | 1,489.77–1,503.24 | 12,276 | Proprietary |
| 7 | Claude Opus 4.7 (High) | anthropic | 1,495.29 | 1,488.74–1,501.84 | 23,174 | Proprietary |
| 8 | Claude Opus 4.7 | anthropic | 1,495.22 | 1,488.71–1,501.72 | 23,501 | Proprietary |
| 9 | GPT-5.5 (High) | openai | 1,484.75 | 1,479.29–1,490.21 | 27,118 | Proprietary |
| 10 | Gemini 3.7 Flash (High) | google | 1,484.19 | 1,477.3–1,491.07 | 11,832 | Proprietary |

### 搜索

榜单 ID：`arena-search`。领域：检索与向量。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-11-19。抓取时间：2026-12-27 14:42:23（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=search&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Amazon-Web-Search-Agent | amazon | 1,266.29 | 1,251.39–1,281.19 | 1,565 | Proprietary |
| 2 | Qwen3.8-Max | alibaba | 1,260.92 | 1,250.19–1,271.65 | 3,737 | Proprietary |
| 3 | GPT-5.6 Sol (xHigh) | openai | 1,256.15 | 1,249.72–1,262.59 | 68,265 | Proprietary |
| 4 | Claude Opus 4.6 (Search) | anthropic | 1,251.64 | 1,246.98–1,256.3 | 165,940 | Proprietary |
| 5 | GPT-5.5 (Search) | openai | 1,246.39 | 1,241.26–1,251.53 | 127,296 | Proprietary |
| 6 | Claude Opus 5 (High) | anthropic | 1,238.32 | 1,231.64–1,245.01 | 39,953 | Proprietary |
| 7 | Claude Fable 5.1 (High) | anthropic | 1,236.76 | 1,229.78–1,243.74 | 39,817 | Proprietary |
| 8 | GPT-6 Astra (Max) | openai | 1,230.53 | 1,222.63–1,238.43 | 17,308 | Proprietary |
| 9 | Claude Opus 4.7 | anthropic | 1,230.02 | 1,225.02–1,235.03 | 121,123 | Proprietary |
| 10 | GPT-6.1 Sol (Max) | openai | 1,229.64 | 1,222.31–1,236.97 | 33,142 | Proprietary |

### 智能体

榜单 ID：`arena-agent`。领域：智能体。排名依据：**实际会话评测**。指标：任务成功率（%，越高越好）。来源日期：2026-12-23。抓取时间：2026-12-27 14:42:25（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/first-rows?dataset=lmarena-ai/leaderboard-dataset&config=agent&split=latest)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Fable 5.2 (Max) | anthropic | 34.93 | 32.53–37.33 | 15,570 | Proprietary |
| 2 | GPT-6.3 Astra (Max) | openai | 29.53 | 26.97–32.09 | 9,247 | Proprietary |
| 3 | Claude Opus 5.5 (Max) | anthropic | 28.79 | 26–31.59 | 11,183 | Proprietary |
| 4 | Claude Opus 5.6 (High) | anthropic | 26.5 | 24.24–28.76 | 13,904 | Proprietary |
| 5 | Claude Sonnet 5.6 (Max) | anthropic | 24.12 | 21.78–26.46 | 12,087 | Proprietary |
| 6 | Gemini 4 Neon (xHigh) | google | 23.63 | 21.98–25.29 | 15,799 | Proprietary |
| 7 | Gemini 4 Carbon (High) | google | 21.45 | 20.66–22.24 | 65,234 | Proprietary |
| 8 | GPT-6.3 Astra (Medium) | openai | 21.09 | 18.66–23.52 | 5,928 | Proprietary |
| 9 | Claude Sonnet 5.5 (Max) | anthropic | 19.04 | 15.05–23.02 | 6,952 | Proprietary |
| 10 | Claude Opus 5.5 (High) | anthropic | 18.74 | 17.19–20.29 | 22,428 | Proprietary |

### 文本·数学

榜单 ID：`arena-text-math`。领域：数学。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/filter?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&where=%22category%22%3D%27math%27&orderby=%22rank%22&offset=0&limit=20)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,578.41 | 1,541.2–1,615.63 | 258 | Proprietary |
| 2 | Gemini 4 Argon (High) | google | 1,540.27 | 1,526.92–1,553.63 | 2,341 | Proprietary |
| 3 | Gemini 4 Neon (xHigh) | google | 1,535.69 | 1,512.25–1,559.13 | 654 | Proprietary |
| 4 | Gemini 4 Carbon (High) | google | 1,534.55 | 1,509.41–1,559.68 | 613 | Proprietary |
| 5 | Claude Opus 5 (High) | anthropic | 1,532.09 | 1,521.24–1,542.93 | 3,464 | Proprietary |
| 6 | Gemini 4 Hydrogen (xHigh) | google | 1,531.63 | 1,508.62–1,554.63 | 714 | Proprietary |
| 7 | Claude Fable 5.1 (Max) | anthropic | 1,530.29 | 1,513.91–1,546.66 | 1,344 | Proprietary |
| 8 | Claude Opus 5 (Max) | anthropic | 1,530.14 | 1,515.49–1,544.8 | 1,681 | Proprietary |
| 9 | Gemini 3.8 Flash (High) | google | 1,520.11 | 1,510.85–1,529.37 | 6,028 | Proprietary |
| 10 | Claude Opus 4.6 (High) | anthropic | 1,517.91 | 1,508.47–1,527.34 | 4,286 | Proprietary |

### 文本·编程

榜单 ID：`arena-text-coding`。领域：编程。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/filter?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&where=%22category%22%3D%27coding%27&orderby=%22rank%22&offset=0&limit=20)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,569.1 | 1,547.14–1,591.07 | 810 | Proprietary |
| 2 | Gemini 4 Carbon (High) | google | 1,549.76 | 1,537.75–1,561.77 | 2,778 | Proprietary |
| 3 | Gemini 4 Neon (xHigh) | google | 1,548.46 | 1,537.18–1,559.73 | 3,291 | Proprietary |
| 4 | Gemini 4 Argon (High) | google | 1,544.82 | 1,537.22–1,552.43 | 9,386 | Proprietary |
| 5 | Gemini Helium (xHigh) | google | 1,536.92 | 1,516.2–1,557.65 | 858 | Proprietary |
| 6 | Claude Opus 5.5 (High) | anthropic | 1,536.57 | 1,527.25–1,545.9 | 5,221 | Proprietary |
| 7 | MiMo-V2.6-Pro | xiaomi | 1,534.07 | 1,516.08–1,552.07 | 1,074 | MIT |
| 8 | Claude Opus 4.6 | anthropic | 1,533.73 | 1,528.7–1,538.76 | 24,306 | Proprietary |
| 9 | Claude Opus 5 (High) | anthropic | 1,531.19 | 1,525.34–1,537.04 | 18,490 | Proprietary |
| 10 | Claude Opus 5 (Max) | anthropic | 1,530.98 | 1,523.71–1,538.26 | 8,707 | Proprietary |

### 文本·创意写作

榜单 ID：`arena-text-creative-writing`。领域：创意写作。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/filter?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&where=%22category%22%3D%27creative_writing%27&orderby=%22rank%22&offset=0&limit=20)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Gemini 4 Carbon (High) | google | 1,560.72 | 1,548.64–1,572.8 | 3,332 | Proprietary |
| 2 | GPT-6.3 Astra (Max) | openai | 1,550.09 | 1,529.88–1,570.3 | 1,128 | Proprietary |
| 3 | Gemini 4 Argon (High) | google | 1,537.47 | 1,529.47–1,545.47 | 10,508 | Proprietary |
| 4 | Gemini 4 Neon (xHigh) | google | 1,536.55 | 1,525–1,548.1 | 3,607 | Proprietary |
| 5 | Claude Opus 5.5 (High) | anthropic | 1,528.79 | 1,519.33–1,538.25 | 5,978 | Proprietary |
| 6 | Gemini 4 Hydrogen (xHigh) | google | 1,518.89 | 1,507.4–1,530.38 | 3,538 | Proprietary |
| 7 | Gemini Helium (xHigh) | google | 1,517.77 | 1,498.78–1,536.77 | 1,288 | Proprietary |
| 8 | Claude Fable 5.1 (Max) | anthropic | 1,515.72 | 1,506.9–1,524.54 | 6,427 | Proprietary |
| 9 | Claude Fable 5.2 (Max) | anthropic | 1,512.11 | 1,499–1,525.21 | 2,539 | Proprietary |
| 10 | Claude Opus 4.6 (High) | anthropic | 1,503.91 | 1,497.86–1,509.96 | 15,425 | Proprietary |

### 文本·专家

榜单 ID：`arena-text-expert`。领域：科学与知识。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/filter?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&where=%22category%22%3D%27expert%27&orderby=%22rank%22&offset=0&limit=20)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra (Max) | openai | 1,578.89 | 1,546.23–1,611.55 | 337 | Proprietary |
| 2 | Gemini 4 Carbon (High) | google | 1,573.01 | 1,553.81–1,592.22 | 986 | Proprietary |
| 3 | Gemini 4 Neon (xHigh) | google | 1,562.14 | 1,544.68–1,579.6 | 1,211 | Proprietary |
| 4 | Claude Opus 5.5 (High) | anthropic | 1,561.8 | 1,548.04–1,575.57 | 2,183 | Proprietary |
| 5 | Gemini 4 Argon (High) | google | 1,559.8 | 1,549.08–1,570.52 | 3,841 | Proprietary |
| 6 | Claude Opus 5 (High) | anthropic | 1,552.6 | 1,544.71–1,560.49 | 7,774 | Proprietary |
| 7 | Gemini 4 Hydrogen (xHigh) | google | 1,552.03 | 1,533.86–1,570.21 | 1,126 | Proprietary |
| 8 | Claude Opus 5 (Max) | anthropic | 1,551.59 | 1,540.95–1,562.24 | 3,630 | Proprietary |
| 9 | Claude Fable 5.1 (Max) | anthropic | 1,547.12 | 1,533.54–1,560.7 | 2,125 | Proprietary |
| 10 | Gemini Helium (xHigh) | google | 1,546.97 | 1,516.46–1,577.48 | 366 | Proprietary |

### 文本·中文

榜单 ID：`arena-text-chinese`。领域：文本生成。排名依据：**用户投票**。指标：Arena rating（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:33（北京时间）。收录 10 条。[数据来源](https://datasets-server.huggingface.co/filter?dataset=lmarena-ai%2Fleaderboard-dataset&config=text&split=latest&where=%22category%22%3D%27chinese%27&orderby=%22rank%22&offset=0&limit=20)

| 排名 | 模型 | 组织 | 分数 | 区间 | 投票／会话数 | 许可证 |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Gemini 4 Argon (High) | google | 1,608.72 | 1,597.13–1,620.31 | 3,495 | Proprietary |
| 2 | Gemini 4 Carbon (High) | google | 1,607.68 | 1,588.9–1,626.46 | 1,112 | Proprietary |
| 3 | Gemini 4 Hydrogen (xHigh) | google | 1,602.03 | 1,582.55–1,621.51 | 1,013 | Proprietary |
| 4 | Gemini 4 Neon (xHigh) | google | 1,597.74 | 1,579.21–1,616.28 | 1,146 | Proprietary |
| 5 | GPT-6.3 Astra (Max) | openai | 1,589.6 | 1,556.64–1,622.57 | 343 | Proprietary |
| 6 | Claude Fable 5.1 (Max) | anthropic | 1,586.1 | 1,571.89–1,600.31 | 2,076 | Proprietary |
| 7 | Claude Opus 5.5 (High) | anthropic | 1,576.47 | 1,561.99–1,590.95 | 2,062 | Proprietary |
| 8 | Gemini Helium (xHigh) | google | 1,574.94 | 1,546.04–1,603.84 | 395 | Proprietary |
| 9 | Claude Opus 5 (Max) | anthropic | 1,573.66 | 1,561.36–1,585.96 | 2,710 | Proprietary |
| 10 | Claude Opus 5 (High) | anthropic | 1,569.7 | 1,560.7–1,578.69 | 5,684 | Proprietary |

## Artificial Analysis

本节数据来自 Artificial Analysis 免费档 API `https://artificialanalysis.ai/api/v2/language/models/free`，请求头使用 `x-api-key`。接口返回 `tier=free`，智能指数版本为 5.1。共 5 页、828 个模型或推理档位。完整列表接口 `https://artificialanalysis.ai/api/v2/language/models` 返回 403，说明该列表需要 Pro 订阅。

免费档返回综合智能指数，以及经济学、工程、金融与会计、医疗健康、法律、战略与运营六个能力指数。编程指数和智能体指数在这 828 条中全部为空。免费档也不返回此前公开页面里的 FrontierCode-AA、Terminal-Bench、HLE-Diamond、MMMU-Pro、HealthBench、Atlas Finance、Harvey LAB 等单项评测，因此本节不再收录那些页面分项。免费档不提供开放权重和上下文长度，这两列留空。指数为整数，同分并列；第 10 名若有同分，同分模型一并收录。排名按竞赛排名计算：同分同名次，其后名次跳过。

### 综合智能指数 v5.1

榜单 ID：`aa-intelligence-index`。领域：综合。排名依据：**评测**。指标：综合智能指数 v5.1（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 112 个，收录 12 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 65 | — | — | 11.54 |
| 2 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 62 | — | — | 32.67 |
| 2 | Claude Opus 5.6 (Xhigh, Default Fallback) | Anthropic | 62 | — | — | 3.48 |
| 4 | Claude Opus 5.6 (High, Default Fallback) | Anthropic | 61 | — | — | 2.2 |
| 4 | GPT-6.3 Astra (Max) | OpenAI | 61 | — | — | 8.71 |
| 4 | GPT-6.3 Astra (Persistent) | OpenAI | 61 | — | — | 30.53 |
| 7 | Claude Fable 5.2 (Xhigh, Default Fallback) | Anthropic | 59 | — | — | 18.22 |
| 7 | Claude Opus 5.6 (Low, Default Fallback) | Anthropic | 59 | — | — | 1.44 |
| 7 | Claude Opus 5.6 (Medium, Default Fallback) | Anthropic | 59 | — | — | 1.62 |
| 7 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 59 | — | — | 7.96 |
| 7 | GPT-6.3 Astra (Xhigh) | OpenAI | 59 | — | — | 3.38 |
| 7 | Gemini 4 Neon (Xhigh) | Google | 59 | — | — | 10.81 |

### 经济学能力指数

榜单 ID：`aa-economics-index`。领域：经济。排名依据：**评测**。指标：经济学能力指数（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 117 个，收录 11 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 69 | — | — | 32.67 |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 69 | — | — | 11.54 |
| 3 | Claude Fable 5.2 (Xhigh, Default Fallback) | Anthropic | 67 | — | — | 18.22 |
| 3 | Claude Opus 5.6 (Xhigh, Default Fallback) | Anthropic | 67 | — | — | 3.48 |
| 5 | Claude Fable 5.2 (High, Default Fallback) | Anthropic | 66 | — | — | 11 |
| 5 | Claude Opus 5.6 (High, Default Fallback) | Anthropic | 66 | — | — | 2.2 |
| 7 | Claude Opus 5.6 (Medium, Default Fallback) | Anthropic | 65 | — | — | 1.62 |
| 7 | GPT-6.3 Astra (Max) | OpenAI | 65 | — | — | 8.71 |
| 7 | GPT-6.3 Astra (Persistent) | OpenAI | 65 | — | — | 30.53 |
| 10 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 64 | — | — | 7.96 |
| 10 | Gemini 4 Neon (Xhigh) | Google | 64 | — | — | 10.81 |

### 工程能力指数

榜单 ID：`aa-engineering-index`。领域：工程。排名依据：**评测**。指标：工程能力指数（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 121 个，收录 11 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 70 | — | — | 11.54 |
| 2 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 69 | — | — | 32.67 |
| 3 | Claude Opus 5.6 (Xhigh, Default Fallback) | Anthropic | 67 | — | — | 3.48 |
| 4 | Claude Fable 5.2 (Xhigh, Default Fallback) | Anthropic | 66 | — | — | 18.22 |
| 4 | Claude Opus 5.6 (High, Default Fallback) | Anthropic | 66 | — | — | 2.2 |
| 6 | Claude Fable 5.2 (High, Default Fallback) | Anthropic | 65 | — | — | 11 |
| 6 | GPT-6.3 Astra (Max) | OpenAI | 65 | — | — | 8.71 |
| 8 | Claude Opus 5.6 (Low, Default Fallback) | Anthropic | 64 | — | — | 1.44 |
| 8 | Claude Opus 5.6 (Medium, Default Fallback) | Anthropic | 64 | — | — | 1.62 |
| 8 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 64 | — | — | 7.96 |
| 8 | Gemini 4 Neon (Xhigh) | Google | 64 | — | — | 10.81 |

### 金融与会计能力指数

榜单 ID：`aa-finance-accounting-index`。领域：法律与金融。排名依据：**评测**。指标：金融与会计能力指数（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 117 个，收录 12 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 70 | — | — | 11.54 |
| 2 | Claude Opus 5.6 (Xhigh, Default Fallback) | Anthropic | 69 | — | — | 3.48 |
| 3 | Claude Opus 5.6 (High, Default Fallback) | Anthropic | 68 | — | — | 2.2 |
| 4 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 67 | — | — | 7.96 |
| 5 | Claude Opus 5.6 (Medium, Default Fallback) | Anthropic | 66 | — | — | 1.62 |
| 5 | Gemini 4 Neon (Xhigh) | Google | 66 | — | — | 10.81 |
| 7 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 65 | — | — | 32.67 |
| 7 | Claude Sonnet 5.6 (Xhigh, Default Fallback) | Anthropic | 65 | — | — | 2.84 |
| 9 | Claude Fable 5.2 (Xhigh, Default Fallback) | Anthropic | 64 | — | — | 18.22 |
| 9 | Claude Opus 5.6 (Low, Default Fallback) | Anthropic | 64 | — | — | 1.44 |
| 9 | Gemini 4 Neon (High) | Google | 64 | — | — | 4.36 |
| 9 | Gemini Helium (Xhigh) | Google | 64 | — | — | 3.8 |

### 医疗健康能力指数

榜单 ID：`aa-healthcare-medical-index`。领域：医疗。排名依据：**评测**。指标：医疗健康能力指数（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 94 个，收录 12 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 70 | — | — | 11.54 |
| 2 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 66 | — | — | 32.67 |
| 3 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 63 | — | — | 7.96 |
| 4 | Gemini 4 Neon (Xhigh) | Google | 62 | — | — | 10.81 |
| 5 | Gemini 4 Neon (High) | Google | 59 | — | — | 4.36 |
| 5 | Gemini Helium (Xhigh) | Google | 59 | — | — | 3.8 |
| 7 | GPT-6.3 Astra (Max) | OpenAI | 58 | — | — | 8.71 |
| 8 | Claude Opus 5.5 (Max, Default Fallback) | Anthropic | 56 | — | — | 12.22 |
| 8 | GPT-6.2 Astra (Max) | OpenAI | 56 | — | — | — |
| 10 | GPT-6.2 Astra (Xhigh) | OpenAI | 55 | — | — | — |
| 10 | Gemini 4 Carbon (High) | Google | 55 | — | — | 8.75 |
| 10 | Gemini 4 Neon (Medium) | Google | 55 | — | — | 3.58 |

### 法律能力指数

榜单 ID：`aa-legal-index`。领域：法律与金融。排名依据：**评测**。指标：法律能力指数（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 117 个，收录 10 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 69 | — | — | 11.54 |
| 2 | Claude Opus 5.6 (Xhigh, Default Fallback) | Anthropic | 68 | — | — | 3.48 |
| 3 | Claude Opus 5.6 (High, Default Fallback) | Anthropic | 67 | — | — | 2.2 |
| 4 | Claude Opus 5.6 (Medium, Default Fallback) | Anthropic | 66 | — | — | 1.62 |
| 4 | Gemini 4 Neon (Xhigh) | Google | 66 | — | — | 10.81 |
| 6 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 65 | — | — | 32.67 |
| 6 | Claude Opus 5.6 (Low, Default Fallback) | Anthropic | 65 | — | — | 1.44 |
| 8 | Claude Fable 5.2 (Xhigh, Default Fallback) | Anthropic | 64 | — | — | 18.22 |
| 8 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 64 | — | — | 7.96 |
| 8 | Gemini 4 Neon (High) | Google | 64 | — | — | 4.36 |

### 战略与运营能力指数

榜单 ID：`aa-strategy-ops-index`。领域：综合。排名依据：**评测**。指标：战略与运营能力指数（指数，越高越好）。来源日期：来源未提供。抓取时间：2026-12-27 14:50:44（北京时间）。该指数有分数的模型或推理档位共 117 个，收录 12 条。[数据来源](https://artificialanalysis.ai/api/v2/language/models/free)

| 排名 | 模型 | 组织 | 分数 | 开放权重 | 上下文 | 每任务成本（美元） |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Opus 5.6 (Max, Default Fallback) | Anthropic | 74 | — | — | 11.54 |
| 2 | Claude Fable 5.2 (Max, Default Fallback) | Anthropic | 71 | — | — | 32.67 |
| 3 | Claude Opus 5.6 (Xhigh, Default Fallback) | Anthropic | 70 | — | — | 3.48 |
| 4 | Claude Opus 5.6 (High, Default Fallback) | Anthropic | 69 | — | — | 2.2 |
| 5 | Claude Opus 5.6 (Medium, Default Fallback) | Anthropic | 68 | — | — | 1.62 |
| 5 | Claude Sonnet 5.6 (Max, Default Fallback) | Anthropic | 68 | — | — | 7.96 |
| 5 | Gemini 4 Neon (Xhigh) | Google | 68 | — | — | 10.81 |
| 8 | Claude Opus 5.6 (Low, Default Fallback) | Anthropic | 66 | — | — | 1.44 |
| 8 | Claude Sonnet 5.6 (Xhigh, Default Fallback) | Anthropic | 66 | — | — | 2.84 |
| 8 | GPT-6.3 Astra (Persistent) | OpenAI | 66 | — | — | 30.53 |
| 8 | Gemini 4 Neon (High) | Google | 66 | — | — | 4.36 |
| 8 | Gemini Helium (Xhigh) | Google | 66 | — | — | 3.8 |

## OpenRouter

### 文本·近 7 天

榜单 ID：`or-text-week`。领域：文本生成。排名依据：**用量**。指标：处理的 tokens（tokens，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | DeepSeek V4.1 Flash 1214 | deepseek | 110T tokens | +12% |
| 2 | DeepSeek V4.1 Flash 1017 | deepseek | 29.6T tokens | -49% |
| 3 | DeepSeek V4.1 Flash | deepseek | 10.7T tokens | -8% |
| 4 | Hy4.1 flash * | tencent | 9.64T tokens | new |
| 5 | GPT-6 Luna | openai | 7.39T tokens | -14% |
| 6 | GLM 5.3 Flash | z-ai | 6.54T tokens | -35% |
| 7 | Muse Ember 1.1 | meta | 6.48T tokens | +128% |
| 8 | Claude Opus 5.5 | anthropic | 5.22T tokens | -43% |
| 9 | Kimi K3.1 Pro | moonshotai | 5.16T tokens | +12% |
| 10 | Hy4 flash | tencent | 4.17T tokens | -35% |

### 文本·近 24 小时

榜单 ID：`or-text-day`。领域：文本生成。排名依据：**用量**。指标：处理的 tokens（tokens，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | DeepSeek V4.1 Flash 1214 | deepseek | 16.7T | -2% |
| 2 | Hy4.1 flash | tencent | 4.09T | +8% |
| 3 | DeepSeek V4.1 Flash 1017 | deepseek | 2.99T | -12% |
| 4 | DeepSeek V4.1 Flash | deepseek | 1.1T | -18% |
| 5 | GPT-6 Luna | openai | 1.04T | +19% |
| 6 | Muse Ember 1.1 | meta | 957B | +10% |
| 7 | GLM 5.3 Flash | z-ai | 749B | -13% |
| 8 | Kimi K3.1 Pro | moonshotai | 708B | -7% |
| 9 | Claude Opus 5.5 | anthropic | 494B | +3% |
| 10 | Nemotron 3.5 Super VL (free) | nvidia | 459B | -4% |

### 文本·近 30 天

榜单 ID：`or-text-month`。领域：文本生成。排名依据：**用量**。指标：处理的 tokens（tokens，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | DeepSeek V4.1 Flash 1017 | deepseek | 296T | +11% |
| 2 | DeepSeek V4.1 Flash 1214 | deepseek | 209T | new |
| 3 | DeepSeek V4.1 Flash | deepseek | 51.7T | -23% |
| 4 | GLM 5.3 Flash | z-ai | 45.7T | -19% |
| 5 | Claude Opus 5.5 | anthropic | 36.4T | +23% |
| 6 | Hy4 flash | tencent | 35.9T | -1% |
| 7 | GPT-6 Luna | openai | 33.3T | -5% |
| 8 | Kimi K3.1 Pro | moonshotai | 24.3T | +46% |
| 9 | Muse Ember 1.1 (free) | meta | 24T | new |
| 10 | MiniMax M3.1 Flash | minimax | 16.3T | -19% |

### 文本·新模型与趋势

榜单 ID：`or-text-trending`。领域：文本生成。排名依据：**用量增长**。指标：处理的 tokens（tokens，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | Hy4.1 flash | tencent | 9.64T | new |
| 2 | Claude Opus 5.6 | anthropic | 1.34T | new |
| 3 | Claude Sonnet 5.6 | anthropic | 681B | new |
| 4 | Kimi K3.2 Flash | moonshotai | 461B | new |
| 5 | SubQ Savant 1.5 | subquadratic | 226B | new |
| 6 | SubQ Snap 1.3 | subquadratic | 4.77B | >999% |
| 7 | Codestral 2508 (batch) | mistralai | 1.77M | >999% |
| 8 | Nano Banana 3 (batch) | google | 21.5M | >999% |
| 9 | Qwen4 35B A3B (batch) | qwen | 1.41B | >999% |
| 10 | GPT-6.2 Astra Pro (batch) | openai | 146M | >999% |

### 图像·近 7 天

榜单 ID：`or-image-week`。领域：图像生成与编辑。排名依据：**用量**。指标：请求数（requests，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings/image)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | GPT Image 2.5 Flare | openai | 3.62M requests | +89% |
| 2 | Nano Banana 2 (Gemini 3.1 Flash Image) | google | 2.85M requests | +7% |
| 3 | Nano Banana 3 | google | 2.09M requests | +20% |
| 4 | Muse Image 2 | meta | 1.1M requests | +442% |
| 5 | GPT Image 2.5 Sunburst | openai | 1.03M requests | -6% |
| 6 | Recraft V4.1 Flash V2 | recraft | 730K requests | -4% |
| 7 | GPT Image 2.6 Sunburst | openai | 698K requests | +10% |
| 8 | Muse Image | meta | 619K requests | -8% |
| 9 | Nano Banana 2 Lite (Gemini 3.1 Flash Lite Image) | google | 470K requests | -27% |
| 10 | Nano Banana 2.1 | google | 453K requests | -30% |

### 向量·近 7 天

榜单 ID：`or-embeddings-week`。领域：检索与向量。排名依据：**用量**。指标：请求数（requests，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings/embeddings)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | Text Embedding 3 Small | openai | 203M requests | +23% |
| 2 | Qwen3 Embedding 8B | qwen | 69.8M requests | -2% |
| 3 | Gemini Embedding 001 | google | 55.8M requests | +2% |
| 4 | Gemini Embedding 2 | google | 52.1M requests | -6% |
| 5 | Text Embedding 3 Large | openai | 44.7M requests | +7% |
| 6 | bge-m3 | baai | 33.3M requests | +6% |
| 7 | Qwen3 Embedding 4B | qwen | 12.1M requests | +24% |
| 8 | Text Embedding Ada 002 | openai | 9.15M requests | +4% |
| 9 | Embed V1 0.6B | perplexity | 8.87M requests | -3% |
| 10 | voyage-4-lite | mongodb | 6M requests | +6% |

### 重排·近 7 天

榜单 ID：`or-rerank-week`。领域：检索与向量。排名依据：**用量**。指标：请求数（requests，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings/rerank)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | rerank-2.5 | mongodb | 7.96M requests | +26% |
| 2 | Rerank 5 Pro | cohere | 3.51M requests | +556% |
| 3 | rerank-3-lite | mongodb | 2.21M requests | +38% |
| 4 | Qwen3 Reranker 8B | qwen | 1.74M requests | +13% |
| 5 | Rerank 5 Fast | cohere | 1.5M requests | +63% |
| 6 | rerank-2.5-lite | mongodb | 938K requests | -6% |
| 7 | rerank-3 | mongodb | 934K requests | -21% |
| 8 | Rerank v3.5 | cohere | 820K requests | -10% |
| 9 | Rerank 4 Pro | cohere | 572K requests | +4% |
| 10 | Nemotron 3.5 Rerank 8B | nvidia | 497K requests | +326% |

### 视频·近 7 天

榜单 ID：`or-video-week`。领域：视觉与视频。排名依据：**用量**。指标：请求数（requests，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings/video)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | Muse Video 2 | meta | 99K requests | +171% |
| 2 | Wan 3.0 | alibaba | 81K requests | +4% |
| 3 | Veo 3.1 Lite | google | 80K requests | +31% |
| 4 | HeyGen Video | heygen | 62K requests | +57% |
| 5 | HappyWan | alibaba | 55K requests | +32% |
| 6 | Grok Imagine Video 1.5 Lite | x-ai | 50K requests | +6% |
| 7 | Veo 3.1 Fast | google | 24K requests | +9% |
| 8 | mischief 2 | tbc | 23K requests | new |
| 9 | Seedance 2.5 | bytedance | 19K requests | -34% |
| 10 | mischief 1 | tbc | 16K requests | +13% |

### 语音合成·近 7 天

榜单 ID：`or-speech-week`。领域：语音。排名依据：**用量**。指标：请求数（requests，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings/speech)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | Gemini 3.8 Flash TTS | google | 3.19M requests | -20% |
| 2 | Eleven v4 Turbo | elevenlabs | 3M requests | +73% |
| 3 | Gemini 3.8 Flash Lite TTS | google | 1.41M requests | +29% |
| 4 | Kokoro 82M | hexgrad | 1.17M requests | +9% |
| 5 | Drama 3 | fish-audio | 951K requests | +5% |
| 6 | Eleven v4 | elevenlabs | 887K requests | +48% |
| 7 | Eleven Flash v2.5 | elevenlabs | 823K requests | +20% |
| 8 | S3 Pro (free) | fish-audio | 764K requests | +43% |
| 9 | Qwen-Audio-3.1-TTS Flash | qwen | 601K requests | +51% |
| 10 | Gemini 3.1 Flash TTS Preview | google | 443K requests | +8% |

### 语音转写·近 7 天

榜单 ID：`or-transcription-week`。领域：语音。排名依据：**用量**。指标：请求数（requests，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://openrouter.ai/rankings/transcription)

| 排名 | 模型 | 组织 | 页面显示用量 | 变化 |
| --- | --- | --- | --- | --- |
| 1 | Whisper Large V3 Turbo | openai | 14M requests | -10% |
| 2 | Whisper Large V3 | openai | 12M requests | +5% |
| 3 | MAI-Transcribe 2 | microsoft | 6.33M requests | +45% |
| 4 | Scribe v2 | elevenlabs | 5.28M requests | +43% |
| 5 | MAI-Transcribe 2.5 | microsoft | 4.17M requests | +2% |
| 6 | Qwen3 ASR 1.7B | qwen | 1.89M requests | +101% |
| 7 | GPT-4o Mini Transcribe | openai | 1.51M requests | -25% |
| 8 | GPT Transcribe | openai | 1.31M requests | -10% |
| 9 | Grok STT 2.0 | x-ai | 1.29M requests | +15% |
| 10 | Scribe v3 | elevenlabs | 809K requests | new |

### Software / software.implementation

榜单 ID：`or-task-software-implementation`。领域：编程。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | anthropic/claude-opus-5.5-20260921 | anthropic | 15.8 |
| 2 | moonshotai/kimi-k3.1-pro-20261023 | moonshotai | 12.27 |
| 3 | google/gemini-4-neon-20261118 | google | 10 |
| 4 | anthropic/claude-fable-5.2-20261109 | anthropic | 8.19 |
| 5 | openai/gpt-6.3-astra-20261211 | openai | 4.81 |

### Data / data.evaluation

榜单 ID：`or-task-data-evaluation`。领域：数据分析。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | anthropic/claude-opus-5.5-20260921 | anthropic | 13.4 |
| 2 | moonshotai/kimi-k3.1-pro-20261023 | moonshotai | 12.88 |
| 3 | anthropic/claude-sonnet-5.5-20260928 | anthropic | 6.91 |
| 4 | google/gemini-4-neon-20261118 | google | 5.81 |
| 5 | openai/gpt-6.1-sol-20260929 | openai | 4.58 |

### Information / information.context_grounded_qa

榜单 ID：`or-task-information-context_grounded_qa`。领域：科学与知识。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | anthropic/claude-opus-5.5-20260921 | anthropic | 15.5 |
| 2 | anthropic/claude-fable-5.2-20261109 | anthropic | 7.13 |
| 3 | anthropic/claude-sonnet-5.5-20260928 | anthropic | 6.89 |
| 4 | google/gemini-4-neon-20261118 | google | 6.89 |
| 5 | moonshotai/kimi-k3.1-pro-20261023 | moonshotai | 6.18 |

### Writing / writing.drafting

榜单 ID：`or-task-writing-drafting`。领域：创意写作。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | anthropic/claude-opus-5.5-20260921 | anthropic | 12.41 |
| 2 | anthropic/claude-sonnet-5.5-20260928 | anthropic | 7.43 |
| 3 | moonshotai/kimi-k3.1-pro-20261023 | moonshotai | 6.13 |
| 4 | google/gemini-4-neon-20261118 | google | 5.13 |
| 5 | google/gemini-4-argon-20261013 | google | 5.01 |

### Assistance / assistance.transactional_assistance

榜单 ID：`or-task-assistance-transactional_assistance`。领域：综合。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | anthropic/claude-opus-5.5-20260921 | anthropic | 23.05 |
| 2 | moonshotai/kimi-k3.1-pro-20261023 | moonshotai | 8.28 |
| 3 | anthropic/claude-sonnet-5.5-20260928 | anthropic | 7.53 |
| 4 | google/gemini-4-neon-20261118 | google | 5.89 |
| 5 | z-ai/glm-5.4-20261202 | z-ai | 4.66 |

### Creative / creative.interactive_roleplay

榜单 ID：`or-task-creative-interactive_roleplay`。领域：创意写作。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | google/gemini-3.8-flash-20260902 | google | 11.21 |
| 2 | google/gemini-4-argon-20261013 | google | 10.03 |
| 3 | anthropic/claude-opus-5.5-20260921 | anthropic | 5.96 |
| 4 | google/gemini-4-carbon-20261110 | google | 4.88 |
| 5 | z-ai/glm-5.2-20260616 | z-ai | 4.75 |

### Media / media.image_generation_editing

榜单 ID：`or-task-media-image_generation_editing`。领域：视觉与视频。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | google/gemini-3.1-flash-image-20260528 | google | 22.56 |
| 2 | openai/gpt-image-2.5-flare-20260908 | openai | 7.17 |
| 3 | google/gemini-nano-banana-3-20261208 | google | 6.79 |
| 4 | openai/gpt-image-2.6-sunburst-20261104 | openai | 4.66 |
| 5 | google/gemini-nano-banana-2.1-20261006 | google | 4.43 |

### Retrieval / retrieval.reranking

榜单 ID：`or-task-retrieval-reranking`。领域：检索与向量。排名依据：**消费占比**。指标：该任务内的消费占比（%，越高越好）。来源日期：2026-12-26。抓取时间：2026-12-27 14:41:58（北京时间）。收录 5 条。[数据来源](https://openrouter.ai/rankings)

| 排名 | 模型 | 组织 | 消费占比（%） |
| --- | --- | --- | --- |
| 1 | mistralai/mistral-nemo | mistralai | 23.04 |
| 2 | qwen/qwen3-reranker-8b | qwen | 5.93 |
| 3 | cohere/rerank-4-pro | cohere | 5.71 |
| 4 | cohere/rerank-v3.5 | cohere | 5.36 |
| 5 | voyageai/rerank-2.5-20260727 | voyageai | 4 |

## GitHub 快照

### GitHub 快照·文本 Arena

榜单 ID：`gh-arena`。领域：文本生成。排名依据：**用户投票**。指标：LMArena 文本评分（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:06（北京时间）。收录 10 条。[数据来源](https://raw.githubusercontent.com/AmigaMeow/llm-leaderboard-data/main/data/latest.json)

| 排名 | 模型 | 组织 | 分数 | 许可证 | 开放权重 | 输入价格 | 输出价格 | 上下文 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra | OpenAI | 1,551.6 | Proprietary | 否 | 8 | 40 | 1,050,000 |
| 2 | Gemini 4 Carbon | Google | 1,528.6 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 3 | Gemini 4 Argon | google | 1,523.1 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 4 | Gemini 4 Neon | Google | 1,517.8 | Proprietary | 否 | 3 | 15 | 1,048,576 |
| 5 | Muse Wonder | Meta | 1,514.8 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 6 | Claude Fable 5.2 | Anthropic | 1,505.3 | Proprietary | 否 | 8 | 40 | 1,000,000 |
| 7 | Claude Fable 5 | Anthropic | 1,504 | Proprietary | 否 | 10 | 50 | 1,000,000 |
| 8 | Claude Opus 5.5 | Anthropic | 1,502.8 | Proprietary | 否 | 4 | 20 | 1,000,000 |
| 8 | Claude Opus 4.6 | Anthropic | 1,502.8 | Proprietary | 否 | 5 | 25 | 1,000,000 |
| 10 | Claude Fable 5.1 | Anthropic | 1,501.3 | Proprietary | 否 | 10 | 50 | 1,000,000 |

### GitHub 快照·开放权重

榜单 ID：`gh-open`。领域：文本生成。排名依据：**用户投票**。指标：LMArena 文本评分（Arena 分，越高越好）。来源日期：2026-12-24。抓取时间：2026-12-27 14:42:06（北京时间）。收录 10 条。[数据来源](https://raw.githubusercontent.com/AmigaMeow/llm-leaderboard-data/main/data/latest.json)

| 排名 | 模型 | 组织 | 分数 | 许可证 | 开放权重 | 输入价格 | 输出价格 | 上下文 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Kimi K3.1 Pro | Moonshot AI | 1,488 | Kimi K3.1 Pro License | 是 | 0.3 | 8 | 1,048,576 |
| 2 | Kimi K3 | Moonshot AI | 1,487.8 | Kimi K3 license | 是 | 0.192 | 15.9 | 1,048,576 |
| 3 | GLM-5.3 | Z.AI | 1,482.6 | MIT | 是 | 0.45 | 2 | 1,048,576 |
| 4 | MiMo V2.6 Pro | Xiaomi | 1,480.7 | MIT | 是 | 0.435 | 0.87 | 1,048,576 |
| 5 | GLM-5.2 | Z.AI | 1,475.4 | MIT | 是 | 0.62 | 2.42 | 1,048,576 |
| 6 | GLM-5.3 Flash | Z.AI | 1,475 | MIT | 是 | 0.075 | 0.25 | 1,048,576 |
| 7 | MiMo V2.5 Pro | Xiaomi | 1,466.1 | MIT | 是 | — | — | — |
| 8 | GLM-5.1 | Z.AI | 1,465.3 | MIT | 是 | 0.966 | 3.036 | 204,800 |
| 9 | DeepSeek V4 Pro | DeepSeek | 1,463.9 | MIT | 是 | 0.89 | 1.5069 | 1,048,576 |
| 10 | Kimi K2.6 | Moonshot AI | 1,461.5 | Modified MIT | 是 | 0.65 | 3.41 | 262,144 |

### GitHub 快照·智能体

榜单 ID：`gh-agent`。领域：智能体。排名依据：**实际会话评测**。指标：智能体任务成功率（%，越高越好）。来源日期：2026-12-23。抓取时间：2026-12-27 14:42:06（北京时间）。收录 10 条。[数据来源](https://raw.githubusercontent.com/AmigaMeow/llm-leaderboard-data/main/data/latest.json)

| 排名 | 模型 | 组织 | 分数 | 许可证 | 开放权重 | 输入价格 | 输出价格 | 上下文 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | Claude Fable 5.2 | Anthropic | 34.93 | Proprietary | 否 | 8 | 40 | 1,000,000 |
| 2 | GPT-6.3 Astra | OpenAI | 29.53 | Proprietary | 否 | 8 | 40 | 1,050,000 |
| 3 | Claude Opus 5.5 | Anthropic | 28.79 | Proprietary | 否 | 4 | 20 | 1,000,000 |
| 4 | Claude Opus 5.6 | Anthropic | 26.5 | Proprietary | 否 | 4 | 20 | 1,000,000 |
| 5 | Claude Sonnet 5.6 | Anthropic | 24.12 | Proprietary | 否 | 2 | 10 | 1,000,000 |
| 6 | Gemini 4 Neon | Google | 23.63 | Proprietary | 否 | 3 | 15 | 1,048,576 |
| 7 | Gemini 4 Carbon | Google | 21.45 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 9 | Claude Sonnet 5.5 | Anthropic | 19.04 | Proprietary | 否 | 2 | 10 | 1,000,000 |
| 11 | Gemini Helium | Google | 18.34 | Proprietary | 否 | 1.5 | 7.5 | 1,048,576 |
| 12 | Gemini 4 Hydrogen | Google | 16.51 | Proprietary | 否 | 1.5 | 7.5 | 1,048,576 |

### GitHub 历史快照·文本 Arena（2026-12-20）

榜单 ID：`gh-arena-2026-12-20`。领域：文本生成。排名依据：**用户投票**。指标：LMArena 文本评分（Arena 分，越高越好）。来源日期：2026-12-18。抓取时间：2026-12-27 14:42:41（北京时间）。收录 10 条。[数据来源](https://raw.githubusercontent.com/AmigaMeow/llm-leaderboard-data/main/data/history/2026-12-20.json)

| 排名 | 模型 | 组织 | 分数 | 许可证 | 开放权重 | 输入价格 | 输出价格 | 上下文 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GPT-6.3 Astra | OpenAI | 1,549.6 | Proprietary | 否 | 8 | 40 | 1,050,000 |
| 2 | Gemini 4 Carbon | Google | 1,527 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 3 | Gemini 4 Argon | google | 1,522.7 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 4 | Gemini 4 Neon | Google | 1,513.5 | Proprietary | 否 | 3 | 15 | 1,048,576 |
| 5 | Muse Wonder | Meta | 1,513.2 | Proprietary | 否 | 4 | 20 | 1,048,576 |
| 6 | Claude Fable 5.2 | Anthropic | 1,506.6 | Proprietary | 否 | 8 | 40 | 1,000,000 |
| 7 | Claude Fable 5 | Anthropic | 1,503.9 | Proprietary | 否 | 10 | 50 | 1,000,000 |
| 8 | Claude Opus 5.5 | Anthropic | 1,503.7 | Proprietary | 否 | 4 | 20 | 1,000,000 |
| 9 | Claude Opus 4.6 | Anthropic | 1,502.9 | Proprietary | 否 | 5 | 25 | 1,000,000 |
| 10 | Claude Opus 4.7 | Anthropic | 1,501.3 | Proprietary | 否 | 5 | 25 | 1,000,000 |

GitHub 快照中的价格沿用上游 `price_in`、`price_out` 字段。GitHub 文本榜和开放权重榜的排名按该快照内的 Arena 分数重新计算；原始排名保存在 `extra.original_arena_rank`。

## Hugging Face 全部 66 个基准索引

以下索引来自 [QuantID 第三方索引](https://quantid-huggingface-official-benchmark-leaderboards.static.hf.space/b/index.html)，抓取时间 2026-12-27 14:41:58（北京时间）。索引本身不提供分数。

| 领域 | 基准 | 索引中的第一名 | 条目数 | 本次读取官方分数 |
| --- | --- | --- | --- | --- |
| 智能体 | terminal-bench-2.1 | PCL-RSI-lab/Seshat-agent-pro | 53 | 是 |
| 智能体 | WildClawBench | Qwen/Qwen3.8-2.4T-A95B | 52 | 否 |
| 智能体 | terminal-bench-2.0 | Jibay-Ai/Jibay_6 | 46 | 否 |
| 智能体 | IFBench_test | Qwen/Qwen3.8-2.4T-A95B | 31 | 是 |
| 智能体 | terminal-bench | deepseek-ai/DeepSeek-V4.1-Flash-1214 | 26 | 否 |
| 智能体 | physical-engineerings-last-exam | moonshotai/Kimi-K3.1-Pro | 25 | 否 |
| 智能体 | safeagents-judge-bench | PromptforceAI/niti-gate-8b | 23 | 否 |
| 智能体 | Claw-Eval | ornith-ai/Ornith-1.5-397B | 22 | 否 |
| 智能体 | Toolathlon | XiaomiMiMo/MiMo-V2.6-Pro-RL | 20 | 否 |
| 智能体 | apex-agents | moonshotai/Kimi-K3.1-Pro | 17 | 否 |
| 智能体 | terminal-bench-science | deepseek-ai/DeepSeek-V4.1-Flash-1214 | 16 | 否 |
| 智能体 | skillsbench | inclusionAI/Ling-3.2-flash | 14 | 否 |
| 智能体 | typed-decisions | onyul-ai/YURIS-ZS | 14 | 否 |
| 智能体 | SynthDCB | Qwen/Qwen4-35B-A3B | 12 | 否 |
| 智能体 | agents-last-exam | moonshotai/Kimi-K3.1-Pro | 11 | 否 |
| 智能体 | yc-bench | MiniMaxAI/MiniMax-M3 | 10 | 否 |
| 智能体 | cwe-bench | mistralai/NemoChonk-Nano-95B-A7B-Preview | 9 | 否 |
| 智能体 | ifstruct-v1.0 | FINAL-Bench/Darwin-180B-RSI | 9 | 否 |
| 智能体 | Long-Horizon-Terminal-Bench | moonshotai/Kimi-K3 | 9 | 否 |
| 智能体 | chi-bench | zai-org/GLM-5.1 | 3 | 否 |
| 智能体 | APEX-v1-extended | zai-org/GLM-4.7 | 2 | 否 |
| 智能体 | decision-index-leaderboard | FINAL-Bench/Darwin-27B-RSI-Decision | 2 | 否 |
| 视觉与视频 | longshot-bench | Qwen/Qwen3-Omni-30B-A3B-Thinking | 67 | 否 |
| 视觉与视频 | ScreenSpot-Pro | beipo-ai/NorthCUA-Pro | 41 | 否 |
| 视觉与视频 | OmniCompass | moonshotai/Kimi-K3.1-Pro | 26 | 否 |
| 视觉与视频 | MMMU_Pro | moonshotai/Kimi-K3.1-Pro | 16 | 是 |
| 视觉与视频 | VDEBench | sensenova/SenseNova-U1.5-8B-MoT | 16 | 否 |
| 视觉与视频 | mmi | meta-models/Muse-Spark-Open-816B-A42B | 10 | 否 |
| 视觉与视频 | WBench | robbyant/lingbot-world-fast | 8 | 否 |
| 视觉与视频 | Video-MME-v2 | MiniMaxAI/MiniMax-M3 | 7 | 是 |
| 科学与知识 | MMLU-Pro | internlm/Intern-S2-Preview-397B | 167 | 是 |
| 科学与知识 | gpqa | Jibay-Ai/Jibay_6 | 138 | 是 |
| 科学与知识 | hle | moonshotai/Kimi-K3.1-Pro | 110 | 是 |
| 科学与知识 | MoveBench | tencent/Hy4 | 13 | 否 |
| 科学与知识 | multiloko | meta-llama/Llama-3.1-405B | 8 | 否 |
| 科学与知识 | ResearchClawBench | zai-org/GLM-5.2 | 7 | 否 |
| 科学与知识 | PBench | FINAL-Bench/Darwin-35B-ZTC-ColdWeight | 1 | 否 |
| 文档与 OCR | ParseBench | llamaindex/OCRia-1 | 48 | 否 |
| 文档与 OCR | Real5-OmniDocBench | Uzhi-AI/Uzhi-OCR-Luma-3.1 | 26 | 否 |
| 文档与 OCR | ParseBench-2 | infly/Infinity-Parser3-Preview | 25 | 否 |
| 文档与 OCR | olmOCR-bench | SoMarkAI/OXR-1.0 | 25 | 是 |
| 文档与 OCR | omni_parse_bench | datalab-to/chandra-ocr-2 | 22 | 否 |
| 文档与 OCR | MDPBench | PaddlePaddle/PaddleOCR-VL-1.8 | 20 | 否 |
| 文档与 OCR | ExtractBench | FINAL-Bench/Darwin-180B-RSI-R3 | 12 | 否 |
| 编程 | SWE-bench_Verified | ornith-ai/Ornith-1.5-397B | 84 | 是 |
| 编程 | SWE-bench_Pro | thinkingmachines/Inkling-2-Small | 59 | 是 |
| 编程 | deep-swe | PCL-RSI-lab/Seshat-agent-pro | 44 | 否 |
| 编程 | SWE-bench_Multilingual | inclusionAI/Ling-3.1-flash | 38 | 否 |
| 编程 | GameAtlas | deepseek-ai/DeepSeek-V4.1-Flash-1214 | 7 | 否 |
| 编程 | SWE-bench_Multimodal | thinkingmachines/Inkling-2-Small | 2 | 否 |
| 法律与金融 | RedlineBench | crosbylegal/gemini-4-neon | 23 | 否 |
| 法律与金融 | finance_agent | deepseek-ai/DeepSeek-V4.1-Flash | 16 | 是 |
| 法律与金融 | LEXam | FINAL-Bench/Darwin-760B-RSI | 14 | 是 |
| 法律与金融 | LEXam-hard | FINAL-Bench/Darwin-180B-RSI | 13 | 否 |
| 法律与金融 | EvasionBench | zai-org/GLM-4.7 | 5 | 否 |
| 法律与金融 | vals_index | moonshotai/Kimi-K3.1-Pro | 1 | 否 |
| 数学 | aime_2026 | deepseek-ai/DeepSeek-V4.1-Flash | 45 | 是 |
| 数学 | gsm8k | Jibay-Ai/Jibay_6 | 33 | 是 |
| 数学 | hmmt_feb_2026 | FINAL-Bench/Darwin-180B-RSI | 29 | 否 |
| 语音 | open-asr-leaderboard | Edge0/ARK-ASR-3B | 67 | 是 |
| 语音 | audio-fc | XiaomiMiMo/MiMo-V2.6-Pro-MOPD | 16 | 否 |
| 语音 | Vaani-Benchmark-V1.0 | chariot-ai/chariot-1-asr-realtime | 15 | 否 |
| 检索与向量 | arguana | FINAL-Bench/Darwin-180B-RSI-R3 | 4 | 否 |
| 检索与向量 | BRIGHT | FINAL-Bench/Darwin-BRIGHT-Retriever | 2 | 是 |
| 机器人 | asimov-locomotion-bench | Menlo/asimov1-locomotion-26-10-17-upper-body-blind | 3 | 否 |
| 机器人 | vlabench_primitive_ft_lerobot_video | nvidia/GR00T-N1-2B | 1 | 是 |
