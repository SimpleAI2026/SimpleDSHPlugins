# Spec Delta

## Purpose

规定 MyCreatorPlugin 统一工作台内四种创作模式（图片、视频、游戏、小说）的能力边界、与三份 MIT 上游留档的借鉴关系、MiniMax 默认渠道预设、Bundled Skills、工作区目录契约与安全隔离约定。

## ADDED Requirements

### Requirement: 四种核心模式可切换且彻底裁剪短剧与视频解说

工作台 MUST 仅包含图片、视频、游戏、小说四种模式页卡并支持 `ctx.locale` 国际化；默认展示图片和视频，游戏和小说由外观开关控制。MUST NOT 保留或暴露「短剧（`drama`）」与「视频解说（`recap`）」模式及相关未接通空壳逻辑；切换模式 MUST 不卸载整个工作台壳。

#### Scenario: 全部开启后仅展示四种创作模式

- **WHEN** 用户在外观设置中开启游戏和小说后查看创作工作台
- **THEN** 顶栏可见「图片」「视频」「游戏」「小说」四个可切换模式，无短剧或视频解说入口

### Requirement: 默认配置 MiniMax 与主流厂商渠道预设

插件默认渠道配置 MUST 以 MiniMax 官方开放平台（`https://api.minimaxi.com`，支持 `image-01`、`image-01-live` 生图与 `MiniMax-Hailuo-2.3`、`MiniMax-Hailuo-2.3-Fast`、`MiniMax-Hailuo-02`、`T2V-01`、`I2V-01` 视频生成）为主默认渠道，并提供 MiniMax 国际站（`https://api.minimax.io`）、OpenAI Images 兼容、SiliconFlow、智谱 CogView 预设；MUST NOT 包含 `https://platform.sgt.site` 等无关默认地址。

#### Scenario: 默认渠道指向 MiniMax 官方 API

- **WHEN** 以默认空配置加载 `MyCreatorPlugin`
- **THEN** 渠道列表首项为 `minimax`（`https://api.minimaxi.com`），默认图片模型为 `image-01`，默认视频模型为 `MiniMax-Hailuo-2.3`，且不存在 `platform.sgt.site`

### Requirement: 模式与上游借鉴映射、Bundled Skills 及缺陷剔除

文档与实现 MUST 标明四模式与三上游的借鉴关系（图片/视频←`dsh-mote-media` 交互与幂等架构 + MiniMax 驱动；游戏←`dsh-game-studio` Collector 模板、视口模拟、遥测与 HTML/ZIP 导出；小说←`oh-story-dsh` 目录契约与阅读排版），注册且仅注册四个 Bundled Skills（`mycreator-image`、`mycreator-creator`、`game-build`、`story`），并明确剔除包根目录写密钥、未检查 `exec.signal` 的轮询、右栏主入口、顶层强阻塞 `inject` 与全局无作用域写拦截钩子。

#### Scenario: README 与技能目录对齐四模式

- **WHEN** 用户阅读 `MyCreatorPlugin/README.md` 或检查 `MyCreatorPlugin/skills/`
- **THEN** 能看到四模式与三上游的映射表、MIT 归属说明、剔除的冲突/缺陷清单，且技能目录仅含 `mycreator-image`、`mycreator-creator`、`game-build`、`story`

### Requirement: 融合而非三插件并排与互斥说明

交付的 `MyCreatorPlugin` MUST 是单一 Bundle / 单一创作台壳。MUST NOT 把 `dsh-mote-media`、`dsh-game-studio`、`oh-story-dsh` 原样作为三个独立侧栏插件并排安装，并建议用户禁用或卸载三上游以避免 Skills 与钩子冲突。

#### Scenario: 单一入口与互斥提示

- **WHEN** 用户在已安装本插件的 profile 中查看创作入口并阅读 README
- **THEN** 创作台以统一「MyCreator」入口呈现，且文档明确标注与三上游并存的停用建议

### Requirement: 游戏双模板试玩、导出与小说工作区契约及作用域守卫

游戏与小说工作区 MUST 明确目录契约（游戏：`<project>/game.json`、`game.js`、`assets/`、`build/`，显式初始化支持 `collector` 与 `arcade` 模板；小说：`大纲/`、`设定/`、`正文/`、`追踪/`），空工作区仅提供只读引导与用户显式初始化按钮（MUST NOT 自动写文件）。游戏试玩 MUST 运行在 `<iframe sandbox="allow-scripts">` 内并支持视口预设与 `postMessage` 遥测、单文件 HTML 构建与 ZIP 导出；小说 `outline-guard` 钩子 MUST 仅作用于含 `大纲/` 或 `追踪/` 的工作区，且仅当无可用大纲正文（不足 40 字）并试图**新建** `正文.md` 或 `正文/第N章...` 时拒绝，不得拦截已有章节编辑或非小说工作区。

#### Scenario: 空工作区不自动污染目录

- **WHEN** 用户打开一个尚未初始化游戏或小说结构的空工作区
- **THEN** 工作台显示只读引导与初始化入口，不静默创建空文档

#### Scenario: 小说大纲守卫作用域化生效

- **WHEN** 代理在含 `大纲/` 目录但大纲正文不足 40 字的小说工作区调用 `write` 新建 `正文/第1章.md`
- **THEN** `tools/pre-execute` 钩子返回 `deny` 并提示先完善大纲；而在非小说工作区或修改已有正文章节时允许放行

#### Scenario: 游戏构建导出与沙箱运行

- **WHEN** 用户在游戏模式执行构建或导出 ZIP
- **THEN** 游戏生成自包含单文件 HTML（在 `<iframe sandbox="allow-scripts">` 内可玩并回传遥测）及包含项目源码/资源的 ZIP 包

### Requirement: 许可证允许复用与品牌合规

本插件对三上游的代码借鉴 MUST 遵守各自 MIT 条款，保留版权与许可声明；MUST NOT 在未获授权时使用「即梦」等商标作为产品正式名称（仅表述参考即梦 AI 信息架构与样式）。

#### Scenario: NOTICE 存在且包含三上游完整版权声明

- **WHEN** 检查插件交付物中的归属文件
- **THEN** `MyCreatorPlugin/NOTICE` 存在并完整包含三上游的版权与 MIT 许可全文
