# Spec Delta

## Purpose

让插件中的每个复用界面和重写能力都能追溯到明确的 Multica 上游文件，并通过可重复的同步检查降低后续上游升级时的遗漏与语义漂移。

## ADDED Requirements

### Requirement: 固定上游来源与基线
插件 SHALL 在机器可读清单中记录上游仓库、完整 commit、上游版本描述和同步时间；发布物 SHALL 能据此定位精确源代码，不得只写 `main` 或模糊版本。

#### Scenario: 读取当前基线
- **WHEN** 维护者查看上游清单或运行同步状态命令
- **THEN** 可以看到完整 commit `424f961ff6a134ef031f9fdf62e6206bfdcd28db` 及对应版本描述，直到一次已审阅升级改变它

#### Scenario: 基线与留档不一致
- **WHEN** 本地 `thirdparty/multica` 当前 commit 与清单基线不同
- **THEN** 检查报告该差异并阻止把未审阅文件直接当作当前基线

### Requirement: 每个功能入口的逐文件对应
清单 SHALL 为 Inbox、Issue 列表/看板/详情、Run 转录、Agents、Runtimes、Members、Squads 和 DSH 主面板分别记录上游入口、插件入口、功能 id、适配方式和关联测试；新增或删除功能入口 MUST 同步更新清单。

#### Scenario: 从功能定位源码
- **WHEN** 维护者查询 `inbox.page` 或 `issue.detail` 的映射
- **THEN** 清单返回确切上游路径、插件镜像/覆盖路径及验证该功能的测试，不需要人工全库搜索

#### Scenario: 新增未登记界面入口
- **WHEN** 实现新增一个用户可见页面或弹窗但没有功能映射
- **THEN** 上游一致性检查失败并指出缺失的功能 id 和文件

### Requirement: 拷贝文件的路径镜像与内容校验
选择性拷贝的上游文件 SHALL 在插件内保留 `packages/ui`、`packages/core`、`packages/views` 等原始相对路径；清单 MUST 记录每个文件的来源哈希、拷贝哈希和模式，修改后的文件 MUST 标记为已适配。

#### Scenario: 原样文件检查
- **WHEN** 一个条目标记为 `verbatim` 且基线一致
- **THEN** 插件镜像与上游源文件字节一致，任何人工改动都会使检查失败

#### Scenario: 适配文件检查
- **WHEN** 一个条目标记为 `overlay` 或 `rewrite-ts`
- **THEN** 检查验证其对应覆盖层/重写文件和基线哈希存在，不要求业务适配后的内容与上游字节相同

### Requirement: DSH 适配与上游实现分离
Next.js 路由、Electron 窗口、上游认证、Go API 调用及桌面导航的替换 SHALL 位于独立 DSH 适配层；上游镜像 MUST NOT 被直接改写为含隐式 DSH 全局变量的实现，适配依赖 SHALL 有显式入口。

#### Scenario: 替换上游路由
- **WHEN** 上游 Issue 组件请求导航或读取当前工作区
- **THEN** DSH 适配入口提供相同语义，原组件的功能归属和源文件位置仍可追踪

#### Scenario: 禁止隐式宿主访问
- **WHEN** 上游镜像文件直接引用未经清单声明的 DSH 全局对象或 Node 内置模块
- **THEN** 构建纯度检查失败并列出该文件与导入

### Requirement: 选择性拷贝的依赖闭包
同步工具 SHALL 从登记的功能入口计算本地导入与包导入闭包；每个被引用文件 MUST 被拷贝、由明确覆盖层提供、由已声明依赖满足或显式标记不支持，构建 MUST NOT 从 `thirdparty/` 临时读取遗漏文件。

#### Scenario: 新增上游内部依赖
- **WHEN** 升级后的上游组件新增一个相对路径导入
- **THEN** 同步检查把它列为未决依赖，完成登记前构建失败而不是回退读取只读留档

#### Scenario: 排除扩展功能
- **WHEN** 某上游导入只属于明确不支持的计费或移动能力
- **THEN** 清单记录排除原因和替代边界，UI 不展示对应不可用操作

### Requirement: Go 能力到 TypeScript 的语义映射
上游 Go Server/daemon 中用于 Issue、Inbox、调度和五种 Provider 协议的参照文件 SHALL 在清单中映射到 TypeScript 重写文件与协议 fixture；`rewrite-ts` MUST NOT 被标记为逐字拷贝或自动兼容。

#### Scenario: Provider 协议追溯
- **WHEN** 维护者查看 `provider.claude`、`provider.codex`、`provider.antigravity`、`provider.kimi` 或 `provider.dsh`
- **THEN** 可以定位上游 Go 参照、TS adapter、归一化事件 fixture、模型目录、取消测试和会话恢复测试

#### Scenario: DSH profile 边界追溯
- **WHEN** 维护者查看 DeepSeek Runtime 的 probe、profile 安装与 stdio 适配
- **THEN** 清单同时关联上游 `dsh.go`、profile/probe 参照和本插件对应实现与测试，不能只登记进程启动文件

#### Scenario: 上游协议参照变化
- **WHEN** 升级导致已登记 Go 参照文件哈希变化
- **THEN** 检查要求人工审阅协议差异并重新验证对应 TS adapter，不能仅更新哈希后通过

### Requirement: 可重复的同步检查与差异报告
插件 SHALL 提供只读 `upstream:check`，输出缺失、额外、哈希漂移、覆盖冲突、未登记导入、失效测试引用和许可证变化；任何影响交付的错误 MUST 使命令非零退出。

#### Scenario: 干净基线
- **WHEN** 所有拷贝、覆盖层、映射、测试和许可证均与清单一致
- **THEN** 检查输出各功能覆盖摘要和基线 commit 并以零退出

#### Scenario: 上游文件被删除
- **WHEN** 新上游不再包含一个已登记源文件
- **THEN** 报告标记 deleted、受影响功能和依赖方，保留现有插件文件供人工决定替代或移除

### Requirement: 审阅式升级而非自动语义合并
升级流程 SHALL 先更新候选基线并生成逐功能差异报告，只有人工确认后才更新拷贝和覆盖层；发生冲突、协议变化或测试失败时 MUST 保留旧基线交付状态并列出解决项。

#### Scenario: 无冲突文档/样式变化
- **WHEN** 候选上游只改变一个已登记纯展示文件
- **THEN** 报告列出该文件和功能，维护者接受后更新镜像、哈希并运行对应界面测试

#### Scenario: 覆盖层冲突
- **WHEN** 上游变化与 DSH 适配所依赖的接口同时改变
- **THEN** 工具不覆盖本地适配、不宣称升级完成，而是生成冲突清单和需要修改的映射

### Requirement: 许可证、版权与品牌继承
所有包含上游前端或衍生实现的发布物 SHALL 携带完整 Multica License 和 NOTICE，保留适用的版权、品牌与修改声明；许可证文件哈希变化 MUST 阻止发布直到完成审阅。

#### Scenario: 构建发布包
- **WHEN** 执行打包或 `npm pack` 内容检查
- **THEN** 发布文件列表包含完整 `LICENSE`、`NOTICE` 和上游来源说明，不只包含 Apache 2.0 的通用文本

#### Scenario: 上游许可变化
- **WHEN** 候选上游的 LICENSE、NOTICE 或品牌条款发生变化
- **THEN** 同步报告标记 license-review 阻断项，未经用户确认不得生成公开发布结论

### Requirement: 只读上游工作树保护
所有同步与构建命令 SHALL 只读取 `thirdparty/multica`，写入 MUST 限定在 `MulticaPlugin` 的镜像、覆盖层、报告或构建输出目录；默认测试 MUST NOT 执行真实用户 CLI 或修改其配置。

#### Scenario: 同步后检查留档
- **WHEN** 维护者运行检查或升级辅助命令
- **THEN** `thirdparty/multica` 工作树不产生业务文件修改，所有写入路径均通过插件目录边界校验

#### Scenario: 默认测试隔离真实 Agent
- **WHEN** 在开发机执行默认测试套件
- **THEN** 测试使用假的可执行文件和临时状态目录，只有显式设置 smoke 开关并单独授权时才调用真实 `agy`、`claude`、`codex`、`kimi`、`dsh`
