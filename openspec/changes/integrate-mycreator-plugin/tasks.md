# Tasks

> 既有四模式方案、MiniMax 默认渠道及第 13–15 节最新优化均已实施并验证。保留 `openspec archive` 至用户最终确认验收。

## 1. 上游留档与 OpenSpec（已完成）

- [x] 1.1 `thirdparty/` 只读留档（`dsh-mote-media`、`dsh-game-studio`、`oh-story-dsh`）与 `thirdparty/README.md` 登记
- [x] 1.2 OpenSpec change `integrate-mycreator-plugin` 完整对齐四模式（图片、视频、游戏、小说）、MiniMax 默认渠道、即梦风格组件及游戏/小说工作台设计，并通过 `openspec validate --strict`

## 2. Host 核心、MiniMax 渠道与工具面（已完成）

- [x] 2.1 移除 `https://platform.sgt.site` 默认配置，实现 `src/host/channels/minimax.ts`（`/v1/image_generation`、`/v1/video_generation`、`query/video_generation`、`files/retrieve`）并预设 MiniMax / OpenAI / SiliconFlow / 智谱渠道
- [x] 2.2 彻底移除短剧（`drama`）与视频解说（`recap`）代码、技能目录及工具枚举
- [x] 2.3 实现 Schemastery `Config`、`$DSH_HOME` 状态隔离、脱敏、`approval` 付费门禁、`exec.signal` 取消、`realpathSync` 防穿越、`/mycreator/status` 回环探针、`outline-guard` 作用域守卫与 `ctx.layout` 心跳联动
- [x] 2.4 注册 7 个 `defineTool` 工具（`mycreator_open`/`close`/`models`/`image`/`video`/`task`/`project`）及 4 个 Bundled Skills（`mycreator-image`、`mycreator-creator`、`game-build`、`story`）

## 3. Client 即梦 AI 风格界面升级（已完成）

- [x] 3.1 实现 `JimengSelect` 自定义悬浮 Popover 下拉组件（分组/搜索/上下避让/键盘导航），全面替换原生 `<select>`
- [x] 3.2 升级 `MediaStudio`、`SettingsDialog`、`AgentDrawer`、`ConsoleShell` 为即梦 AI 极光毛玻璃与胶囊交互风格
- [x] 3.3 升级 `GameWorkbench`（`collector`/`arcade` 模板、设备视口模拟器、实时遥测、资产槽位缩略图、单文件 HTML & ZIP 导出）
- [x] 3.4 实现 `NovelWorkbench` + `MarkdownReader`（初版为目录树与编辑器；小说契约、对话框式工作台与流水线已由 `upgrade-mycreator-novel-pipeline` 重新实现，实施以该 change 为准）

## 4. 全量校验与收尾

- [x] 4.1 运行 `npm run build` 与 `npm run verify`（`tsc` + `check:build` + `check:bundle` + Host/Client 契约单测）通过
- [x] 4.2 运行 `openspec validate integrate-mycreator-plugin --strict` 与 `openspec validate --all --strict` 通过
- [ ] 4.3 用户确认 UI 验收后决定是否执行 `openspec archive integrate-mycreator-plugin`

## 5. 创作交互与项目作品卡增强

- [x] 5.1 修复参考素材删除、保存后打开系统目录、输入框双焦点边框与大尺寸作品 Modal，并补契约测试
- [x] 5.2 实现游戏新建弹窗、图片/视频勾选导入及 DeepSeek 创建指令发送，并补 Host/Client 契约测试
- [x] 5.3 增加游戏项目与小说章节的「我的作品」卡片列表及空状态创建入口，并补交互测试
- [x] 5.4 运行构建、`npm run verify` 与 OpenSpec strict 校验，核对交付改动

## 6. 作品状态与控件一致性优化

- [x] 6.1 修复全部 input/搜索框双焦点边框与主按钮白字对比度，并补样式契约测试
- [x] 6.2 添加生成卡片中央 Loading，图片/视频/游戏详情改为媒体在上、信息与操作在下的纵向 Modal
- [x] 6.3 统一工作区提交逻辑，支持同路径刷新、空路径校验与可见反馈，并补交互测试
- [x] 6.4 同步 README，运行构建、`npm run verify` 与 OpenSpec strict 校验

## 7. JSON 游戏模板与 Loading 状态修复

- [x] 7.1 将 1000 条儿童卡通小游戏 CSV 完整转换为 JSON，并提供可重复执行的转换脚本
- [x] 7.2 新建弹窗按难度/模板优先布局，选择后自动填充作品名、项目名和提示词并接入 DeepSeek 创建
- [x] 7.3 归一化 pending/processing/accepted 等生成状态，确保我的作品卡片 Loading 实际显示
- [x] 7.4 补数据与交互回归测试，同步 README，运行构建、`npm run verify` 和 OpenSpec strict 校验

## 8. 媒体作品卡与模式过滤优化

- [x] 8.1 控制台更名，媒体卡改矮横向媒体区与右上角类型/状态粗点标签
- [x] 8.2 作品列表、数量与清理按当前图片/视频模式隔离，并补回归测试
- [x] 8.3 同步 README，运行构建、`npm run verify` 和 OpenSpec strict 校验

## 9. 自然比例作品瀑布流

- [x] 9.1 媒体卡改为自然宽高比撑开、无留边的响应式瀑布流，并更新旧网格测试
- [x] 9.2 同步 README，运行构建、`npm run verify` 和 OpenSpec strict 校验

## 10. 多宽度瀑布流适配

- [x] 10.1 按可用宽度动态计算 1–4 列并整组居中，图片/视频共用自然比例独立列布局
- [x] 10.2 补多宽度回归测试，同步 README，运行构建、`npm run verify` 和 OpenSpec strict 校验


## 11. 灵感、目录保存与预设设置简化

- [x] 11.1 图片与视频拆分独立灵感提示词，各 6 条并同步中英文
- [x] 11.2 通过 DSH `directoryPicker` 实现 native 系统选目录与 browse 应用内选目录，确认后保存到本次所选目录
- [x] 11.3 设置页精简为服务预设 + API Key，自动构造渠道与默认图片/视频模型
- [x] 11.4 补 Host/Client 回归测试，同步 README，运行构建、`npm run verify` 和 OpenSpec strict 校验

## 12. 快速生成与 Agent 协作混合模式（历史实现，控制台 UI 由第 14 节收敛为 Agent 单模式）

- [x] 12.1 实现可选 `llm` 模型目录与 `llm_generate` 单次文本生成，覆盖聚合、无服务、取消、空响应与异常终态 Host 契约测试
- [x] 12.2 将协作抽屉升级为「快速生成 / Agent 协作」双模式，实现模型选择、Loading、取消、结果与失败反馈，并用 Client 契约测试证明无 Session 可生成且原 Agent 发送不回归
- [x] 12.3 同步 README 混合模式边界，运行构建、`npm run verify` 与 OpenSpec strict 校验


## 13. 默认模式可见性与媒体输入高度（已完成）

- [x] 13.1 在 `test/client-contract.test.mjs` 增加默认仅图片/视频、游戏/小说独立开关与重载持久化、关闭当前模式回退、存储/handoff/外部命令隐藏模式回退用例；既有四模式/T32 用例显式开启游戏和小说后验证其原有行为，运行相关用例确认默认与全开两种状态都被覆盖
- [x] 13.2 在 `types.ts`、`works-storage.ts`、`index.tsx`、`ConsoleShell.tsx`、`SettingsDialog.tsx` 与 `i18n.ts` 实现 D14 偏好模型、即时开关和统一 `resolveVisibleMode`，运行 13.1 用例验证缺省/损坏数据双关闭、图片/视频始终可见且偏好无需渠道保存即可生效
- [x] 13.3 在 `style.css` 将 `.mc-composer .mc-textarea` 最小高度设为 `111px`，补图片/视频及其他编辑区不受影响的样式契约测试，并同步 README 的默认可见性与输入高度说明

## 14. Agent 单模式与冷 Session 发送修复（已完成）

- [x] 14.1 精简 `AgentDrawer.tsx`、`ConsoleShell.tsx`、`style.css` 与中英文词典，移除模式 Tab、快速生成状态/结果及 Client `llm_models`/`llm_generate` 调用；将旧快速生成 Client 用例替换为 Agent 单模式、快捷指令、镜像、Enter 发送、失败保留草稿与零直接文本请求断言并运行通过
- [x] 14.2 按 D14 改造 `routes/api.ts` 的 `chat_send`，在 `test/host-contract.test.mjs` 覆盖 Session Controller 冷 Session 请求体与 `request.signal`、已激活 Agent 兼容、控制器失败不回退重发、空参数与双路径不可用，运行相关 Host 用例验证不再误报「当前会话尚未在 Host 激活」
- [x] 14.3 更新 `MyCreatorPlugin/README.md`：删除控制台快速生成/双模式说明，写明 Agent 单模式、冷 Session 受理语义及 Host 可选 LLM 路由兼容边界，核对文档与实际 Client 请求行为一致

## 15. 最新优化整体验证（已完成）

- [x] 15.1 运行 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/client.js` 与 `lib/index.js`，再运行 `npm --prefix MyCreatorPlugin run verify`，确认类型、构建一致性、bundle 纯度及全部新旧 Host/Client/SDK 契约测试通过
- [x] 15.2 运行 `openspec validate integrate-mycreator-plugin --strict` 与 `openspec validate --all --strict`，检查变更内不再存在快速生成双模式契约或四 Tab 默认展示要求，并核对 `git status` 无测试临时文件
- [x] 15.3 在 DSH 实际界面走查默认隐藏、两个开关独立持久化、图片/视频输入高度和 Agent 单模式；选择客户端已列出但 Host 未激活的真实 Session 发送一条测试消息，确认 Host 恢复并受理、镜像随后更新且不再出现原激活错误
