# Tasks

> **已按四模式方案与 MiniMax 默认渠道完成交付与校验。** 保留 `openspec archive` 至用户最终确认验收。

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
- [x] 3.4 实现 `NovelWorkbench` + `MarkdownReader`（`大纲`/`设定`/`正文`/`追踪` 四分组树、阅读排版、上下章切换、编辑保存与 DeepSeek 写作助手）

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

## 12. 快速生成与 Agent 协作混合模式

- [x] 12.1 实现可选 `llm` 模型目录与 `llm_generate` 单次文本生成，覆盖聚合、无服务、取消、空响应与异常终态 Host 契约测试
- [x] 12.2 将协作抽屉升级为「快速生成 / Agent 协作」双模式，实现模型选择、Loading、取消、结果与失败反馈，并用 Client 契约测试证明无 Session 可生成且原 Agent 发送不回归
- [x] 12.3 同步 README 混合模式边界，运行构建、`npm run verify` 与 OpenSpec strict 校验
