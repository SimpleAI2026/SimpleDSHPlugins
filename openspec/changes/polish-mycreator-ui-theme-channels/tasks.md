# Tasks

> 全部任务「待用户批准后实施」；未批准前不改动 `MyCreatorPlugin/src`、`lib` 与 README。

## 1. 基线与缺陷复现

- [x] 1.1 记录基线：`npm --prefix MyCreatorPlugin run verify` 与 `openspec validate --all --strict` 现状，保存到 `validate-*.txt`
- [x] 1.2 复现 B4/B5（设置弹窗内滚动关闭下拉）、B7（双渠道同名模型选不中）、B8（视频分辨率显示 `720p` 但选项为 `768P/1080P`）、B10（`Escape` 无法关闭弹窗），在 `test/client-contract.test.mjs` 补四条失败用例
- [ ] 1.3 采集深/浅两色现状截图，标注 B2/B3 失读区域作为验收对照

## 2. 主题与外观（`mycreator-theme-appearance`）

- [ ] 2.1 重构 `src/client/styles/console.ts` 变量层：`--mc-*` 全部改为 `var(--dsw-alias-*, 兜底)`，新增 `--mc-media-bg`、`--mc-stage-bg`、`--mc-editor-bg`、`--mc-mask`、`--mc-shadow-1/2`、`--mc-aurora-1/2`
- [ ] 2.2 写入 `body[data-ds-dark-theme] .mc-root` / `body:not([data-ds-dark-theme]) .mc-root` / `.mc-root[data-mc-scheme="light"|"dark"]` 三组品牌变量，按 D2 映射表落值
- [ ] 2.3 清除主题相关硬编码（B2 清单）并把媒体/灯箱/编辑器/槽位棋盘格/标签徽标改用变量；补 `.mc-hero h1 { -webkit-text-fill-color: transparent }`（B3）
- [ ] 2.4 `.mc-root` 增加 `color-scheme` 与 `data-mc-scheme` 输出，弹窗/灯箱/弹层继承
- [ ] 2.5 `storage` 增加 `loadAppearance/saveAppearance`（键 `mycreator.appearance.v1`）；`ConsoleShell` 增加外观状态、`ctx.get('theme')` 订阅、`matchMedia` 回退与清理
- [ ] 2.6 `SettingsDialog` 新增「外观」段（`auto|light|dark` 的 `JimengSelect`），即时生效并持久化
- [ ] 2.7 补测试 T1–T5；深/浅两色人工走查图片、视频、游戏、小说四模式与灯箱
- [x] 2.8 保留装饰边框，给浅色按钮、输入框、选择器配置独立边框与焦点色，并自动验证其对代表性背景的对比度不低于 3:1

## 3. 选择器与表单可靠性（`mycreator-select-reliability`）

- [ ] 3.1 重写 `src/client/ui/JimengSelect.tsx`：`closed/measuring/open` 状态机、弹窗裁剪边界、滚动重算、`Tab/Home/End/PageUp/PageDown`、`aria-activedescendant`、`listbox/option` 语义
- [ ] 3.2 实现重复 `value` 去重 + 开发期告警；未知值样式与 `title`；触发器与列表的 `aria-checked` 一致性
- [ ] 3.3 `domain/model-capabilities.ts` 增加 `modelOptionValue` / `parseModelOptionValue` / `resolveEnum` / `capabilityOptions`，`modelById` 支持复合键与裸 id 兼容
- [ ] 3.4 `MediaStudio` 模型选项改用复合值；三个参数选择器统一 `value={resolveEnum(options, ...)}`；删除第二套回退枚举（B8/B9）
- [ ] 3.5 `MediaStudio` 增加草稿归一化 effect（模型失效回落默认并重置参数），空目录时模型胶囊改为「去配置渠道」入口
- [ ] 3.6 `SettingsDialog` 对话框契约：窗口级 `Escape`、焦点陷阱、`aria-labelledby`、关闭回焦（B10）
- [x] 3.7 模式切换按钮选中语义统一（`aria-selected`+`role="tab"` 或 `aria-pressed`，二选一）
- [ ] 3.8 补测试 T6–T13，逐条对齐 1.2 的失败用例转为通过
- [x] 3.9 `JimengSelect` 弹层改用 `.mc-root` 作为 `createPortal` 挂载点，修复 `backdrop-filter` 祖先导致的整体错位；设置弹窗焦点陷阱放行弹层内焦点，并补对应回归测试

## 4. 渠道预置与设置固化（`mycreator-channel-presets`）

- [x] 4.1 `src/host/config/schema.ts`：`DEFAULT_CHANNELS` 收敛为三条（MiniMax 默认 `https://api.minimax.io`），移除智谱预置
- [x] 4.2 `src/host/config/store.ts`：去掉 `ZHIPU_API_KEY` 注入；`saveConfig` 增加空 id 拒绝、按 id 去重、空列表回填默认渠道、`imageChannelId/videoChannelId` 失效清理、错误 `details` 回传
- [ ] 4.3 `SettingsDialog` 保持服务商 + API Key 精简表单，渠道 id 只读且唯一，MiniMax 支持 Global/国内切换，旧 `mote` 仅显示遗留标记；用 Client 契约测试验证无驱动/端点自由编辑入口
- [ ] 4.4 `SettingsDialog` 默认图片/视频模型改为 `JimengSelect`（目录驱动），空目录给配置引导；用 JSDOM 验证无自由文本或只读固定模型值
- [x] 4.5 同步 `MyCreatorPlugin/README.md` 渠道表、默认端点、环境变量清单与 `driver` 说明
- [ ] 4.6 补 Host 测试 T14–T19 与文档一致性 T20

## 5. 全量校验与验收

- [x] 5.1 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/index.js`、`lib/client.js`，`check:bundle` 纯度门禁通过
- [x] 5.2 `npm --prefix MyCreatorPlugin run verify` 全绿（`tsc` + `check:build` + `check:bundle` + 契约单测）
- [x] 5.3 `openspec validate polish-mycreator-ui-theme-channels --strict` 与 `openspec validate --all --strict` 通过，输出写入 `validate-strict.txt` / `validate-all-strict.txt`
- [ ] 5.4 深/浅两色 + 三种外观 + 四模式的验收清单逐项人工确认，记录遗留问题

## 6. MiniMax H3 接口接入（`mycreator-minimax-h3-api`）

- [x] 6.1 `src/host/channels/minimax.ts`：新增 H3 图片与视频模型目录（`MiniMax-H3-Image` / `-Highspeed`、`MiniMax-H3` / `-Highspeed` / `-Lite` / `-Max`），参数按官方限制落值
- [x] 6.2 H3 图片生成：无参考图走 `POST /v1/images/generations`，有参考图走 `POST /v1/images/edits`（`images: [{image_url}]`，1 ~ 16 张），`size: "auto"` + `aspect_ratio` + `area`，超时 600 秒、`retries: 0`
- [x] 6.3 H3 图片响应逐项解析：成功项生成产物、失败项汇总告警、全失败抛错
- [x] 6.4 H3 视频 V2：`POST /v2/video_generation` 的 `content[]`（text / first_frame / last_frame / reference_image），并携带 `resolution` / `duration` / `ratio` / `generate_audio`
- [x] 6.5 H3 视频查询：`GET /v2/query/video_generation/{task_id}`，从 `task.content.url` 产出视频；旧 Hailuo 任务保持 V1 查询并在版本未知时回落
- [x] 6.6 补 Host 契约测试：H3 图片生成 / 编辑路径与请求体、逐项失败、V2 创建与查询、旧 V1 回归
- [x] 6.7 同步 `MyCreatorPlugin/README.md` 的 H3 模型清单、接口路径与限制说明


## 7. `creator_api_sdk` 核心与既有驱动迁移

- [ ] 7.1 新建 `src/host/creator_api_sdk/` 公开类型、预设与 client 骨架，扩展 `scripts/build.mjs`、`package.json` 和声明输出；用 `test/creator-api-sdk.test.mjs` 验证独立 Node 导入、无 Cordis/DOM 依赖及 SDK 产物过期时 `check:build` 失败
- [ ] 7.2 实现共享请求、统一媒体任务、模型解析、状态映射、可取消等待和错误脱敏；用 SDK 测试覆盖同步/异步、等待预算、AbortSignal、部分失败、空密钥、零付费重试及密钥不出现在错误中
- [ ] 7.3 将 `src/host/channels/minimax.ts` 的 H3/旧版图片、视频、查询与取链迁入 SDK MiniMax adapter；运行现有 H3/V1 Host 契约与新增独立 SDK parity 测试，确认路径、请求体、超时和结果不变
- [ ] 7.4 将 OpenAI Images 协议迁入 SDK，改造 `media/service.ts`、`catalog.ts`、`tasks.ts`、`submissions.ts` 复用 SDK client，Base64 落盘留在 Host；运行现有 Host 契约并确认旧 MiniMax/OpenAI 平行协议实现已移除、`mote` 仍可用
- [ ] 7.5 在 `MyCreatorPlugin/README.md` 增加 `createCreatorClient({ provider, apiKey })`、默认模型、查询/等待和取消示例；用文档中的 Node 示例连接测试桩完成图片与异步视频闭环

## 8. 多服务商适配与配置目录

- [ ] 8.1 在 SDK `presets.ts` 落实十一家服务商与 SiliconFlow 的端点、鉴权、文档、默认模型和能力目录，派生 `DEFAULT_CHANNELS` 与各环境变量注入；用 Host 测试验证 `state.providerPresets` 完整且不含密钥、旧 id/模型不被自动重写
- [ ] 8.2 实现火山方舟 Seedream/Seedance 与智谱 GLM-Image/CogVideoX 适配；用测试桩验证创建、查询、参考素材、状态与 URL 结果映射，并把对应模型限制写入 README
- [ ] 8.3 实现阿里云 Qwen Image/Wan 与 Vidu 图片/四类视频适配；验证 `X-DashScope-Async`、`Authorization: Token`、业务空间 baseUrl 覆盖和任务查询，并在 README 标注 HappyWan 专属域名限制
- [ ] 8.4 实现可灵 4.0 与腾讯 Hy-Image/Hy-Video 适配；验证 `contents/settings`、混元 messages、`/tasks` 查询和结果 URL，测试目录不包含未核实可灵路径或已下线腾讯模型
- [ ] 8.5 实现百度 MuseSteamer/ERNIE-Wizshot 与 Google Nano Banana/Omni 适配；验证百度结构化输入校验、Google 鉴权/Api-Revision、steps Base64 解析及 OpenAI/Google 已关闭能力不出现，并同步 README 高级输入限制
- [ ] 8.6 实现独立 Metaso adapter，接入 H3/HappyWan/Seedance 视频、异步 H3 图片、模型列表、UUID 幂等和视频 DELETE 远端取消；用测试桩验证同名模型不走 MiniMax、模型参数约束、查询取链及图片不声明取消，并在 README 记录 `METASO_API_KEY`、默认模型与首版非目标
- [ ] 8.7 为全部新增 provider 补统一错误、取消、模型默认值和不支持能力测试；运行 `node --test test/creator-api-sdk.test.mjs test/host-contract.test.mjs`，确认每家已声明能力都有创建与结果映射用例

## 9. 服务商文档链接与默认模型选择

- [ ] 9.1 在 `SettingsDialog` 服务商选择旁接入当前预设 `docsUrl` 的安全站外链接并补中英文文案；用 JSDOM 验证 MiniMax/Vidu/Google/Metaso 切换后的 href、`target="_blank"`、`rel="noopener noreferrer"`、键盘焦点和无原生 `<select>`
- [ ] 9.2 将默认图片/视频模型改为当前服务商目录驱动的两个 `JimengSelect`，实现切换回落默认、复合值保存和 Host 模型/类型/渠道校验；用 Client + Host 契约验证选择后后续生成采用新绑定
- [ ] 9.3 对 OpenAI/SiliconFlow 禁用视频默认并清空绑定，对百度高级视频显示结构化输入要求；补对应失败与保存测试，并在设置说明和 README 中保持一致
- [ ] 9.4 按用户截图红框区域人工走查服务商文档链接及两个默认模型下拉，验证窄屏弹层、键盘选择、切换服务商、留空密钥保存和保存后创作区模型同步，记录实际 UI 验收结果

## 10. SDK 与双端插件整体验证

- [ ] 10.1 运行 `npm --prefix MyCreatorPlugin run build` 和 `npm --prefix MyCreatorPlugin run verify`，确认 Host、Client、SDK JS 与声明产物一致，bundle 纯度及全部新旧契约测试通过
- [ ] 10.2 运行 `npm --prefix MyCreatorPlugin pack --dry-run` 并从包子路径执行独立 SDK 导入冒烟，确认发布物包含 `lib/creator_api_sdk/` 且不含密钥、测试输出或第三方整树
- [ ] 10.3 运行 `openspec validate polish-mycreator-ui-theme-channels --strict` 与 `openspec validate --all --strict`，更新校验输出；最终说明逐项区分测试桩验证、人工 UI 验证和经用户批准的真实厂商联调，不把未实测服务标为已联调

## Workflow follow-up

- 用户确认全部验收后，先归档 `integrate-mycreator-plugin`（若已验收），再归档本 change。
