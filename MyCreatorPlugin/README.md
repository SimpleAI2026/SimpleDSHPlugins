# MyCreatorPlugin (`dsh-mycreator-plugin`)

面向创作者的 **DeepSeek 统一创作控制台**：以单一 DSH 双端 Bundle 融合即梦 AI 风格交互与视觉体验、MiniMax 官方图像/海螺视频生成、HTML5 小游戏构建试玩、小说创作与 500+ Prompt 灵感工作台五大模式，并在激活创作模式时用工作台整体替代默认聊天主区。

> 参考即梦 AI 信息架构与交互风格进行界面设计；本插件为开源融合实现，不宣称即梦官方品牌授权。

---

## 1. 模式与上游借鉴映射（融合而非插件并排）

| 模式 | 主要借鉴 | 明确剔除的上游缺陷 / 冲突 |
| --- | --- | --- |
| 图片 (`image`) | `thirdparty/dsh-mote-media`（即梦式输入卡、悬浮下拉、瀑布流、幂等提交）+ MiniMax `image-01` 官方接口 | 剔除 `platform.sgt.site` 默认配置、包根目录 `.mote-state.json` 明文写密钥、轮询忽略 `exec.signal` |
| 视频 (`video`) | `thirdparty/dsh-mote-media`（首尾帧/轮询体验）+ MiniMax Hailuo (`MiniMax-Hailuo-2.3` / `02`) 官方接口 | 剔除 `generateVideo` 漏传 `AbortSignal`、非受控公网代理 |
| 灵感 (`inspiration`) | `thirdparty/dsh-image-gen` 的 500+ Prompt 灵感页交互与 `awesome-gpt-image-2` / `handraw-style` 快照 | 参考页蓝色色板、原生 `<select>`、远端刷新/缓存管理界面的依赖全部不引入，改为 MyCreator 主题与 `JimengSelect` |
| 游戏 (`game`) | `thirdparty/dsh-game-studio`（Collector 模板、视口模拟器、资产槽位缩略图、HTML/ZIP 导出） | 剔除「右栏作为创作模式主入口」；Base 包不强绑重型 `playwright-core` 浏览器二进制 |
| 小说 (`novel`) | `thirdparty/oh-story-dsh`（`大纲/`、`设定/`、`正文/`、`追踪/` 目录契约、Markdown 阅读排版与字数统计） | 剔除顶层强阻塞 `inject`、全局无作用域写拦截钩子 |

### 与上游插件互斥建议

若同一 DSH profile 中同时安装了 `@local/dsh-mote-media`、`@zseven-w/dsh-game-studio` 或 `@oh-story/dsh`，会产生重复的 Skills、重复的侧栏/工具入口以及相互竞争的 `tools/pre-execute` 写守卫。建议在启用 `dsh-mycreator-plugin` 前**禁用或卸载**上述上游包。

---

## 2. 默认厂商与渠道预设

插件预设以下官方服务商（密钥默认留空，只有 MiniMax Global 默认启用）。默认图片/视频模型均可通过设置页下拉修改；端点、驱动和模型目录由 `creator_api_sdk` 统一提供。

| 服务商 | 默认图片模型 | 默认视频模型 | 默认端点 / 官方文档 | 环境变量 |
| --- | --- | --- | --- | --- |
| MiniMax Global（默认） | `image-01` | `MiniMax-Hailuo-2.3` | `https://api.minimax.io` · [文档](https://platform.minimax.io/docs) | `MINIMAX_API_KEY` |
| MiniMax 中国 | `image-01` | `MiniMax-Hailuo-2.3` | `https://api.minimax.cn` · [文档](https://platform.minimax.cn/docs) | `MINIMAX_API_KEY` |
| 秘塔 AI（Metaso） | `MiniMax-H3-Image` | `MiniMax-H3` | `https://metaso.cn` · [文档](https://metaso.cn/minimax-h3/api-docs) | `METASO_API_KEY` |
| 火山方舟 | `doubao-seedream-5-5-261028` | `doubao-seedance-2-5-260628` | `https://ark.cn-beijing.volces.com/api/v3` · [文档](https://ark.volcengine.com/region:cn-beijing/docs/model-list) | `ARK_API_KEY` |
| 阿里云百炼 | `qwen-image-3.0-pro` | `wan3.0-video` | `https://dashscope.aliyuncs.com/api/v1` · [文档](https://help.aliyun.com/zh/model-studio/) | `DASHSCOPE_API_KEY` |
| 快手可灵 | `kling-4.0` | `kling-4.0` | `https://api-beijing.klingai.com` · [文档](https://klingai.com/document-api/) | `KLING_API_KEY` |
| 智谱 BigModel | `glm-image` | `cogvideox-3` | `https://open.bigmodel.cn/api` · [文档](https://docs.bigmodel.cn/) | `ZHIPU_API_KEY` |
| 生数科技 Vidu | `viduq2` | `viduq3-pro` | `https://api.vidu.cn` · [文档](https://platform.vidu.cn/docs) | `VIDU_API_KEY` |
| 腾讯 TokenHub | `hy-image-v3.5-preview` | `hy-video-v1.5` | `https://tokenhub.tencentmaas.com` · [文档](https://cloud.tencent.com/document/product/1823/135744) | `TENCENT_API_KEY` |
| 百度千帆 | `musesteamer-air-image` | `ernie-wizshot-me` | `https://qianfan.baidubce.com` · [文档](https://cloud.baidu.com/doc/qianfan/s/rmh4stp0j) | `QIANFAN_API_KEY` |
| Google Gemini | `gemini-nano-banana-3` | `gemini-omni-1.2-flash` | `https://generativelanguage.googleapis.com` · [文档](https://ai.google.dev/gemini-api/docs/image-generation) | `GEMINI_API_KEY` |
| OpenAI Images | `gpt-image-2.6-flare` | 不支持 | `https://api.openai.com` · [文档](https://developers.openai.com/api/docs/guides/image-generation) | `OPENAI_API_KEY` |
| SiliconFlow | `Kwai-Kolors/Kolors` | 不支持 | `https://api.siliconflow.cn/v1` · [文档](https://docs.siliconflow.cn/) | `SILICONFLOW_API_KEY` |

设置页只需选择服务商并填写 API Key，旁边提供对应官方文档链接。已配置密钥在输入框中显示固定 `********`，真实值不会下发到 Client；留空保存仍按原渠道 `id` 沿用旧密钥，掩码不会作为新密钥提交。也可通过 DSH `ctx.credentials` 或表中环境变量注入。旧 `api.minimaxi.com`、自定义渠道和 `mote` 配置保持兼容，但不提供新增 `mote` 入口。

密钥行提供「测试连接」：MiniMax Global/中国、OpenAI、SiliconFlow 和 Metaso 使用已核实的非付费轻量接口；其他尚未核实探测接口的预设返回 `probe_unsupported`，不会用静态模型目录伪报成功，遗留 `mote` 沿用 `/media/v1/models`。输入新密钥时只用于本次探测，留空时使用 Host 已保存密钥；探测不会自动保存配置、修改默认模型或写入生成 Client 缓存。

能力边界：

- 阿里云 HappyWan 需显式配置业务空间专属 `baseUrl`；普通预设使用 DashScope 公共端点。Vidu 使用 `Authorization: Token`，Google 使用 `x-goog-api-key`，其余多数预设使用 Bearer。
- 可灵首版只开放已核实的 4.0 图片/视频路径；OpenAI Sora、Google Imagen/Veo Preview 与 Genie 不作为可用能力暴露，OpenAI 与 SiliconFlow 不提供视频默认值。
- 百度 `ernie-wizshot-me` 需要 `providerOptions.personas` / `fragments` 等人物、分镜、音频和台词结构化输入，不能用普通提示词代替。
- Metaso 首版接原生 V2 图片/视频生成、查询、模型列表、UUID 幂等和视频 `DELETE` 远端取消；不接 Context IR、2K 再生成、积分、MCP 或其他兼容协议。Metaso 图片也是异步任务，不能复用 MiniMax 官方同步图片路径。

### MiniMax H3 接口

| 能力 | 模型 | 接口 |
| --- | --- | --- |
| 文生图 | `MiniMax-H3-Image` / `-Highspeed` | `POST /v1/images/generations`（`size: auto` + `aspect_ratio` + `area`） |
| 图片编辑 | 同上 | `POST /v1/images/edits`（1 ~ 16 张参考图） |
| 视频生成 | `MiniMax-H3` / `-Highspeed` / `-Lite` / `-Max` | `POST /v2/video_generation`（`content[]` + `role`） |
| 视频查询 | 同上 | `GET /v2/query/video_generation/{task_id}`（`task.content.url`） |

- H3 图片：面积 `1K` / `2K` / `4K`；超时 600 秒，关闭自动重试（接口不幂等，重试会重复计费）；`data[]` 逐项返回，未通过审核的项以告警形式回显。
- H3 视频：`MiniMax-H3` 支持 `768P` / `2K`，其余三档仅 `480P` / `768P`；时长 4 ~ 15 秒（`MiniMax-H3-Max` 为 5 ~ 15 秒）；参考图最多 9 张，且不能与首尾帧混用。
- 旧 `image-01` 与 Hailuo 模型仍走原接口。

### 2.1 独立创作者 SDK（`creator_api_sdk`）

Node.js 22+ 可直接导入 SDK，不需要 DSH、Cordis 或浏览器。常规调用只需选择 `provider` 并传入 `apiKey`，默认端点、鉴权方式和默认模型由预设提供；生成请求不自动重试，避免重复计费。

```ts
import { createCreatorClient } from 'dsh-mycreator-plugin/creator_api_sdk';

const client = createCreatorClient({ provider: 'minimax', apiKey: process.env.MINIMAX_API_KEY! });
const controller = new AbortController();
const probe = await client.probeConnection({ signal: controller.signal });
const image = await client.generateImage({ prompt: '一只橘猫', signal: controller.signal });
const accepted = await client.generateVideo({ prompt: '纸船漂过池塘', waitSeconds: 0, signal: controller.signal });
const video = await client.waitForTask(accepted.id, { waitSeconds: 60, signal: controller.signal });

// controller.abort() 只中断本地请求/等待，不冒充上游任务已取消。
```

`listModels()` 查询能力目录，`probeConnection()` 返回 `{ provider, models }` 的真实非付费探测结果，`getTask()` 单次查询，`waitForTask()` 可取消等待。图片/视频统一返回 `media.task`，产物可以是上游 URL 或 Base64 Data URI。SDK 不写磁盘；MyCreator Host 在同一实现之上额外负责审批、提交持久化和产物落盘。真实生成会消耗厂商额度，测试应注入 `fetch` 测试桩。

以下独立 Node 示例用测试桩完成一次 MiniMax 探测，不访问真实服务：

```js
import { createCreatorClient } from 'dsh-mycreator-plugin/creator_api_sdk';

const probeClient = createCreatorClient({
  provider: 'minimax',
  apiKey: 'test-key',
  fetch: async (url) => {
    if (String(url) === 'https://api.minimax.io/v1/files/list?purpose=video_generation') {
      return new Response(JSON.stringify({ base_resp: { status_code: 0 }, files: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error(`Unexpected request: ${url}`);
  },
});
const result = await probeClient.probeConnection();
console.log(result.provider, result.models.length > 0);
```

---

## 3. Host 工具列表（均基于 `defineTool`）

| 工具名 | 作用与边界 |
| --- | --- |
| `mycreator_open` | 请求打开 创作控制台并可选切换 `mode`（`image` / `video` / `inspiration` / `game` / `novel`）；无参数时复用最近交接快照；基于 Client 心跳检测 `mainSlotReady`，headless/未连接时诚实返回 `clientReady: false` |
| `mycreator_close` | 请求退出创作控制台并调用 `ctx.layout.selectPanel(null)` 返回对话；返回 `mode` / `workspace` / `sessionId`，无客户端时返回 `clientReady: false` |
| `mycreator_models` | 查询已配置渠道与图片/视频模型目录及默认模型 |
| `mycreator_image` | 提交文生图/图生图（`prepare → generate` 幂等，支持 MiniMax `image-01` 与 OpenAI 兼容驱动，严格响应 `exec.signal`） |
| `mycreator_video` | 提交文生视频/图生视频/首尾帧（支持 MiniMax Hailuo `/v1/video_generation` 等，默认 `wait_seconds: 0` 返回任务回执，严格响应 `exec.signal`） |
| `mycreator_task` | 查询/轮询/取消/下载任务（支持 `submission_id` 与 `task_id`，MiniMax 自动通过 `query/video_generation` + `files/retrieve` 提取下载链接，轮询支持 `exec.signal` 中断） |
| `mycreator_project` | 扫描工作区（`scan`）、探测可选工具（`preflight`）、按用户请求初始化目录（`scaffold`）或构建单文件游戏（`build_game`） |

---

## 4. 运行时行为与边界

### 视觉体系

- `src/client/styles/style.css` 是唯一主题源码，通过 esbuild `text` loader 嵌入 `lib/client.js`，颜色、背景、边框、阴影与状态色统一使用 `--mc-*` 语义令牌；构建一致性检查会检测未重新生成的样式产物，toast 高于其他浮层。
- 顶栏支持换行和横向滚动，游戏/小说分栏在窄宽度退化为单列；作品按创建时间倒序排列，缩略图完整保留比例，灯箱展示原图。
- 「渠道与控制台设置 → 外观」提供独立的「显示游戏」「显示小说」开关，默认均关闭并本地持久化，无需保存渠道即可生效。关闭时隐藏对应 Tab；保存模式、交接快照或外部打开命令指向隐藏模式时回退图片，既有项目与作品数据不受影响。
- 图片和视频主提示词输入框的默认最小高度为 `111px`，较原 `74px` 增加 50%，仍可垂直调整；游戏新建提示词、小说编辑器与 Agent 输入框保持各自原高度。
- 通栏警告与卡内提示分离；抽屉和灯箱支持 `Escape`、焦点陷阱及关闭回焦，可见文案提供中英文词典。
- 图片与视频分别提供 6 条独立灵感提示词，图片侧重画面与材质，视频侧重动作、运镜与时序。浅色下普通按钮正常与悬停均为白底、全局主文本色和灰色边框；「立即生成」「返回对话」等主按钮使用主题色渐变与高对比前景。输入、密码、搜索与多行编辑区统一白底，键盘焦点使用全局焦点色。顶部当前可见创作模式的文字、图标和交互背景继承 DSH 全局令牌。参考图与首尾帧提供独立删除按钮。
- 点击「保存到本地」先通过 DSH `directoryPicker` 选择目录：桌面端弹系统选择框，浏览后端使用应用内目录浏览框；确认后才写入该目录，再尝试打开系统文件管理器，失败会单独提示。已有缓存产物也会复制到本次选择的目录。
- 生成中的媒体卡片在中央显示旋转 Loading 与状态文本，`pending`、`processing`、`accepted` 等状态先统一归一化；图片、视频和游戏作品详情采用大尺寸上下结构 Modal，依次展示媒体/沙箱预览、提示词或项目信息、编辑与保存/导出操作。
- 媒体作品使用自然比例瀑布流，按容器宽度以 260px 卡宽和 14px 间距动态计算 1–4 列，宽度不足自动减列，整组实际列宽水平居中；图片/视频以自然宽高比撑开卡片，不使用统一比例容器，避免横图/竖图留边。右上角只显示状态粗点（成功绿色、失败红色），不再显示图片/视频类型文字（当前 tab 已区分类型）；列表、数量、搜索、筛选和清理均按当前图片/视频模式隔离。

### 灵感模式

- 顶栏在图片、视频之后提供始终可见的「灵感」入口；内置从 `thirdparty/dsh-image-gen` 只读拷贝的 `awesome-gpt-image-2`（541 条）与 `handraw-style`（435 条）快照，合计 976 条 Prompt，离线即可搜索、筛选与复制；媒体类型缺省按图片处理。
- 灵感卡片与详情提供「做同款」：图片案例切换到图片模式并带入提示词，视频案例切换到视频模式并带入提示词，不自动生成、不改动模型/比例等其他草稿参数。复制 Prompt、收藏（`mycreator.inspiration_favorites.v1`）、来源链接与灯箱查看均可用。
- 全部 976 张灵感图片已下载并压缩为不超过 100KB 的 WebP，存放在 `MyCreatorPlugin/assets/inspiration/<sourceId>/...` 并随包发布；Host 同源路由 `/api/mycreator/inspiration-image` 只读取本地资产，不发起运行时外部请求。只接受内置快照案例，拒绝路径穿越与任意 URL；缺图或读取失败时显示占位与重试。维护者可用 `npm run assets:inspiration` 重新下载原图并压缩生成本地资产（需要 Python 3 与 Pillow）。
- 灵感页使用 MyCreator 的 `.mc-*` 样式与 `--mc-*` / `--dsw-alias-*` 主题 token，跟随自动/浅色/深色外观；不提供远端刷新（检查更新）、缓存清理界面、宝玉维度组合或 Agent 灵感检索工具。


### 异步与生成可靠性

- 只有上游可能已受理但结果不确定时才标记「待核实」；参数、渠道和审核等确定性失败显示原因并允许重试。视频任务登记接口版本，查询异常可见且可恢复。
- 客户端批量轮询并从 3 秒退避至最多 30 秒，页面隐藏时暂停，卸载时中止请求并同步保存作品。
- 多张生成逐条准备，准备失败不留下未准备的空占位；失败作品重试使用新提交标识，必须先确认「再次提交并可能再次计费」，不会复用已受理标识重复扣费。
- 提交前按模型能力校验参考图、首尾帧、时长和分辨率，不合法时在输入区提示并阻止提交。

### 小说与游戏工作台

- 小说打开章节不触发重扫；未保存内容在切章、切工作区、切模式或关闭前要求保存/丢弃/取消，并按工作区和文件保存本地草稿。
- 读写请求有代次与取消保护；保存前检测磁盘冲突，提供覆盖、放弃本地和另存副本。章节按自然序导航，目录与全书字数使用同一次扫描结果。工作区切换支持按钮、下拉与回车提交，同路径也会重新扫描并显示反馈，空路径会被拦截。
- 游戏新建后保持 Host 返回的项目选中；构建/导出共享忙碌状态并显示产物信息，预览只接受自身 iframe 消息，运行错误去重且可交给 DeepSeek。
- 游戏新建弹窗将难度与游戏模板置于最前，内置从 `docs/儿童卡通经典小游戏提示词样例.csv` 确定性转换的 1000 条 JSON 模板（简单 400、中等 301、复杂 200、困难 99）；选择模板自动填充可编辑的作品名、英文项目名和完整提示词，再沿用图片/视频导入与 DeepSeek 创建流程。运行 `npm run templates:games` 可重新生成 JSON。
- 游戏项目与小说正文章节均提供「我的作品」卡片列表，可直接切换项目预览或打开章节；小说卡片切换继续遵守未保存保护。

### 返回对话与 Agent 智能体控制台

- 「返回对话」先把 `mode` / `workspace` / `sessionId` 保存到 `mycreator.handoff.v1`，再切回原生对话；侧栏入口和无参 `mycreator_open` 都复用该快照恢复上次状态。
- 工作台按会话 `cwd` 匹配当前工作区。当前文档化的 `ClientSessions` 不公开全局会话选中接口，因此找到匹配会话时仍提示用户手动选择，不伪造导航成功；无匹配或布局服务不可用时显示具体原因。
- DeepSeek 智能体控制台只提供 Agent 模式，没有模式 Tab、快速生成模型选择或结果区，也不会调用 `llm_models` / `llm_generate`。Host 的两个可选 LLM 路由仅为既有 API 兼容保留，不属于控制台交互。
- 控制台保留目标会话事件窗口的**只读镜像 + 发送框**，不是原生 `ChatView`。它渲染用户/助手/工具事件、Markdown、等待与流式状态，仅显示最近 200 条；向上滚动后暂停锚定并提供「回到最新」。
- `chat_send` 优先通过 `ctx.sessionController.prompt` 解析或恢复目标 Session，客户端已列出但尚未激活的冷 Session 也可受理提示词；只有控制器不可用时才回退到已激活 Agent 的 `followup`。返回成功表示提示词已受理，不表示 Agent 已执行完成；控制器调用失败后不会回退重发。
- Agent 发送绑定显式会话，支持 `Enter` 发送、`Shift+Enter` 换行；发送期间禁止重复操作，失败保留草稿并可重试，不做乐观消息插入。镜像通过会话事件订阅随后更新；无绑定或事件窗口不可读时显示原因及「在 DeepSeek 对话中查看」入口，不伪造历史。

---

## 5. 安装与验证路径

> 兼容性声明：`engines.dsh` 为 `>=0.2.0-0 <0.3.0`（已在 DSH `0.2.2-rc.5` 对齐）。

```bash
DSH="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH" plugin --profile mycreator-dev add /Volumes/my/github/SimpleDSHPlugins/MyCreatorPlugin
"$DSH" --profile mycreator-dev --dump-config
"$DSH" --profile mycreator-dev
```

桌面 App 请在 **设置 → 插件** 页面安装/启用，勿用 CLI 强改 `desktop` profile。

---

## 6. 本地构建与测试

```bash
npm install
npm run build         # 构建 lib/index.js 与 lib/client.js（含 __ModuleLoader__.load 与纯度门禁）
npm run verify        # tsc 类型检查 + build 一致性 + check:bundle + 全部单测
```

---

## 7. 许可证与归属

本插件采用 **MIT** 许可证（见 [`LICENSE`](./LICENSE)），并依照 MIT 条款保留了对以下上游项目的完整版权声明（见 [`NOTICE`](./NOTICE)）：
- `dsh-mote-media` (`MuRanSea`, MIT)
- `dsh-game-studio` (`ZSeven-W`, MIT)
- `oh-story-dsh` (`zenstory-ai`, MIT)
