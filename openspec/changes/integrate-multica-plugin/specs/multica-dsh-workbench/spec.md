# Spec Delta

## Purpose

将 Multica 核心协作能力作为可安装的 DSH 双端插件交付，使用户既能从统一工作台操作，也能让当前 DSH 会话通过受控工具管理 Issue、通知、团队和运行任务。

## ADDED Requirements

### Requirement: 可安装双端 Bundle
插件 SHALL 以 `dsh-multica-plugin` 包提供 Host ESM 入口、Web Client 入口和 Cordis patch，并声明经过实测的 DSH/Node 版本与共享依赖；安装、卸载和配置重载 SHALL 清理本插件注册的监听器、路由、计时器和子进程。

#### Scenario: 自定义 Profile 安装
- **WHEN** 用户执行 `dsh plugin --profile multica-dev add ./MulticaPlugin` 后运行 `--dump-config`
- **THEN** 配置树包含 `dsh-multica-plugin` 层，Host 工具和 Client Bundle 可加载且没有本机绝对源码路径

#### Scenario: 卸载或重载
- **WHEN** 用户禁用、卸载插件或修改配置触发重载
- **THEN** 旧实例停止接受请求、释放订阅并安全停止/交接受管 Run，新实例不重复注册同名路由

### Requirement: 主工作台与导航
Client SHALL 注册 Multica 主面板和 DSH 侧栏入口，在插件顶部提供收件箱、任务、团队三个一级区域及返回 DSH 对话；Issue 详情、Run 转录和 Agent 详情 SHALL 有明确的前进、后退与选中状态。

#### Scenario: 从侧栏进入
- **WHEN** 用户点击 DSH 侧栏的 Multica 图标
- **THEN** 主区显示 Multica 工作台并恢复该用户上次区域与工作区，不影响既有 DSH 会话内容

#### Scenario: 顶部一级导航
- **WHEN** 用户在宽屏工作台切换收件箱、任务或团队
- **THEN** 顶部胶囊导航显示唯一激活项，内容区使用释放后的完整宽度且不再显示重复的内部一级侧栏

#### Scenario: 返回对话
- **WHEN** 用户点击返回对话
- **THEN** Client 选择 DSH 默认主面板，Multica 后台 Run 继续且通知角标仍更新

#### Scenario: 深链接恢复
- **WHEN** 用户通过工具结果或保存的工作台状态打开指定 Issue
- **THEN** 系统选择正确工作区、区域和 Issue，不短暂展示其他工作区的敏感内容

### Requirement: 核心界面信息架构
Issues SHALL 提供列表/看板与详情，Inbox SHALL 提供通知列表与 Issue 分栏，Team SHALL 提供 Agents、Runtimes、Members、Squads 和 Agent 详情，Run 转录 SHALL 提供事件列表与单次工具调用详情。

#### Scenario: 窄窗口分栏降级
- **WHEN** 可用宽度不足以同时显示导航、列表、详情和属性栏
- **THEN** UI 按优先级折叠为可打开的抽屉或单列，当前选中项、草稿和主要操作仍可访问

#### Scenario: 空状态与错误状态
- **WHEN** 页面没有数据、加载失败或 CLI 未安装
- **THEN** UI 分别展示可创建/连接的空状态、可重试错误和具体安装/配置指引，不显示空白页或虚假在线状态

### Requirement: MyCreator 风格主题与信息层级
工作台 SHALL 复用 MyCreator 已验证的 DSH 主题别名、语义令牌、胶囊导航、控件和表面层级，并保留 Multica 品牌及协作工作流的信息密度；组件 MUST 通过作用域令牌取色，深浅主题切换 MUST 不需要刷新。

#### Scenario: 深浅主题同步
- **WHEN** 用户将 DSH 外壳从浅色切换为深色或反向切换
- **THEN** 背景、表面、边框、正文、次要文字、激活态和弹层使用对应语义值，当前页面、选中项和草稿保持不变

#### Scenario: 激活状态可辨
- **WHEN** 用户查看当前一级区域、列表/看板、Team 子页或转录排序按钮
- **THEN** 激活项同时具备选中语义和至少一种非颜色线索，悬停不会抹除激活状态

#### Scenario: 工作表面有层级
- **WHEN** 用户查看任务卡片、详情、表单、通知、弹窗或转录详情
- **THEN** 基础表面、次级表面和浮层可区分，标题、正文、元信息和主要操作有明确层级，不出现无边界的大片默认表单堆叠

### Requirement: 控件、页面与响应式视觉契约
桌面控件 SHALL 使用统一尺寸、圆角、焦点和状态变体，触屏主要操作 MUST 提供至少 44px 点击区；1280px 的任务详情和 Run 转录 MUST 完整可读，窄屏 MUST 按内容优先级重排且无页面级横向溢出。

#### Scenario: 1280px 任务详情
- **WHEN** 用户在 1280px 视口同时打开任务列表和详情
- **THEN** 标题、属性、关系、评论与主要操作均在各自容器内可读可滚动，筛选器和详情顶部不被裁切

#### Scenario: 520px 顶部导航
- **WHEN** 可用宽度约为 520px
- **THEN** 品牌与操作位于第一行，一级区域导航占据第二行，主要返回和新建操作仍可达且无三行堆叠

#### Scenario: 375px 收件箱与转录
- **WHEN** 用户在 375px 视口处理通知或查看 Run
- **THEN** 列表与详情按前进/后退切换，操作按钮自然换行，Run 标题使用智能体与任务上下文而非完整 UUID，页面无横向溢出

#### Scenario: 控件完整状态
- **WHEN** 按钮、输入、选择器、卡片或弹层处于悬停、焦点、按下、禁用、加载、空或错误状态
- **THEN** 每类状态均有对应视觉和语义反馈，键盘焦点清晰且减少动态效果设置生效

### Requirement: 真实浏览器视觉验收
视觉验收 SHALL 使用真实浏览器和 DSH 主题令牌测量计算样式、对比度与几何；正文和占位文字对比度 MUST 不低于 4.5:1，大字 MUST 不低于 3:1，jsdom 结果 MUST NOT 替代视觉验收。

#### Scenario: 主题与断点矩阵
- **WHEN** 发布检查覆盖深浅主题、中英文及 375、520、640、900、1280px 代表视口
- **THEN** 每个核心页面均保存对应截图与溢出、对比度、控件几何检查结果，失败项阻止视觉验收通过

#### Scenario: 长文案与真实内容
- **WHEN** 页面包含长英文模型 ID、长中文标题、多行错误和大计数
- **THEN** 文本按既定规则换行或截断，完整值可通过可访问方式读取，操作区不重叠或跳出视口

### Requirement: Host 与 Client 通信安全
Host SHALL 通过 DSH 认证的连接路由提供工作区 API，所有请求 MUST 重新校验工作区与资源归属；插件 MUST NOT 把业务 API 以匿名公网 Web 服务暴露，浏览器凭据或自定义 Header MUST NOT 替代 Host 权限判断。

#### Scenario: 跨工作区资源访问
- **WHEN** Client 用工作区 A 的上下文请求工作区 B 的 Issue
- **THEN** Host 拒绝该请求并返回不含 B 内容的结构化错误

#### Scenario: 非法变更负载
- **WHEN** Client 提交缺字段、错误类型、未知枚举或超过大小限制的请求
- **THEN** Host 在写入前拒绝并返回可定位字段的错误，数据库与通知均不变化

#### Scenario: 插件未就绪
- **WHEN** Client 在 Host 路由尚未注册时发起请求
- **THEN** UI 显示连接中和可重试状态，不把连接失败报告为业务操作成功

### Requirement: DSH 模型工具面
Host SHALL 注册 `multica_open`、`multica_workspace`、`multica_issue`、`multica_inbox`、`multica_team`、`multica_run` 六类工具，输出结构化规范值与简明模型文本；危险删除、原目录自主写入等操作 MUST 经过明确确认。

#### Scenario: 从当前对话创建并分派 Issue
- **WHEN** 用户要求当前 DSH 会话“创建一个 Issue 并交给 Claude”
- **THEN** 工具创建符合当前工作区的 Issue、执行分派并返回 Issue 标识和 Run 状态，不等待 Run 完成才返回受理结果

#### Scenario: 模型读取通知
- **WHEN** 当前会话调用 `multica_inbox` 查询未读
- **THEN** 返回稳定 ID、Issue 标识、类型、摘要和时间，不包含秘密环境变量或无关工作区数据

#### Scenario: 模型请求永久删除
- **WHEN** 工具收到永久删除 Issue 的请求但未取得明确确认
- **THEN** 系统不删除任何数据并返回需要确认的结果

### Requirement: 长任务、观察与取消分离
工具调用的 `exec.signal` SHALL 取消当前查询或提交请求；已受理的后台 Run SHALL 使用独立取消句柄，运行进度 SHALL 可从工作台观察，工具 MUST NOT 为等待 Agent 完成而无限占用原调用。

#### Scenario: 分派后调用方取消
- **WHEN** 工具已返回 Run 已受理后原 DSH 工具调用被取消
- **THEN** 后台 Run 按用户后续控制继续或取消，不因 HTTP/调用生命周期被隐式杀死

#### Scenario: 查询长列表超时
- **WHEN** 列表请求在执行期间收到 `exec.signal`
- **THEN** 当前数据库/网络读取尽快停止并返回取消，不改变任何领域状态

### Requirement: 实时投影与重连
Client SHALL 使用服务端状态缓存展示 Issue、Inbox、Team 和 Run，并通过增量事件或失效重拉更新；断线重连 SHALL 以权威快照校准，MUST NOT 把临时缓存当作未同步事实长期展示。

#### Scenario: Run 事件实时到达
- **WHEN** Host 持久化新的 RunEvent
- **THEN** 已打开的转录和 Issue 活动自动更新，未读计数与 Team 负载根据同一事件一致变化

#### Scenario: 断线期间发生多次变化
- **WHEN** Client 断线后重新连接且本地序号落后或不被识别
- **THEN** Client 丢弃过期投影并重新获取必要快照，不重复追加已存在事件

#### Scenario: 乐观编辑失败
- **WHEN** 已乐观更新的 Issue 属性被 Host 拒绝
- **THEN** Client 回滚到操作前快照、显示失败原因并最终重新校验该资源

### Requirement: 配置、状态与秘密隔离
插件 SHALL 将可变状态放在 `$DSH_HOME/plugins/dsh-multica-plugin/` 或明确配置的 stateDir，MUST NOT 写入安装目录；非法 URL、目录、并发数和超时 MUST 在加载或保存时失败，秘密 SHALL 使用宿主凭据能力或明确的非持久模式处理。

#### Scenario: 默认状态位置
- **WHEN** 用户安装并首次运行插件
- **THEN** 数据库、附件、运行日志和工作树元数据位于插件专属状态根，不以仓库 `thirdparty/` 或包安装目录作为写入位置

#### Scenario: 秘密能力不可用
- **WHEN** 用户试图持久保存敏感环境值而宿主凭据服务不可用
- **THEN** 系统拒绝持久保存并说明可选的非持久方式，不把秘密明文写入 SQLite 或日志

### Requirement: 工具卡片与历史回放安全
Client SHALL 为六类工具提供可回放的结果卡片；卡片展示 MUST 只由工具参数、规范结果和持久 metadata 派生，历史回放 MUST NOT 自动切换面板、启动 Run 或重复执行操作。

#### Scenario: 回放旧分派调用
- **WHEN** 用户打开包含历史 `multica_run` 调用的旧 DSH 会话
- **THEN** 卡片显示当时持久化的受理结果，不创建新 Run，也不劫持当前 Multica 主面板

#### Scenario: 实时打开工作台
- **WHEN** 实时 `multica_open` 工具成功返回包含界面意图的结果
- **THEN** Client 最多消费一次该意图并打开目标页面，重复轮询不重复导航

### Requirement: 可访问性与完整中英文界面
核心工作流 SHALL 支持键盘焦点、语义化标签、减少动态效果和完整中英文文案；所有用户可见界面词 MUST 来自当前语言词典，图标按钮 MUST 有可访问名称，加载与失败 MUST NOT 只依赖颜色表达。

#### Scenario: 键盘创建 Issue
- **WHEN** 用户只用键盘打开创建对话框、填写字段、选择负责人并提交
- **THEN** 焦点顺序可见且对话框关闭后回到合理触发位置，不形成焦点陷阱

#### Scenario: 跟随 DSH 切换语言
- **WHEN** 用户在中文与英文之间切换 DSH 界面语言
- **THEN** 当前页面无需刷新即更新导航、状态、操作、空/错误/加载状态、确认、快捷键说明与无障碍名称

#### Scenario: 中文术语一致
- **WHEN** 用户使用中文查看任务、运行、智能体、运行时和收件箱
- **THEN** 界面分别使用“任务”“运行”“智能体”“运行时”“收件箱”，不残留英文按钮或状态标签

#### Scenario: 技术值不被误翻译
- **WHEN** 界面展示品牌、完整模型 ID、Issue 标识、CLI 命令、路径或协议枚举
- **THEN** 这些技术值保持原文，周边说明使用当前语言且时间、计数和复数格式符合语言习惯

### Requirement: 唯一词典与翻译完整性
Client SHALL 通过 DSH locale 服务注册并使用 `zh-CN` 与 `en` 词典，所有视图、overlay、ToolView 和客户端错误 SHALL 共用同一翻译入口；组件 MUST NOT 另建互不一致的中英文副本或按语言拼接界面句子。

#### Scenario: 词典键与占位符一致
- **WHEN** 执行翻译契约检查
- **THEN** 两种语言具有相同键集合和兼容的插值占位符，英文复数与中文计数形式各自完整，缺失键有当前语言的可读回退

#### Scenario: 业务 overlay 全量翻译
- **WHEN** 用户逐页打开任务、收件箱、团队、Run 转录、创建/确认弹窗和工具卡片
- **THEN** 标题、按钮、筛选、表单、通知、错误及 aria-label 均来自词典，不出现由另一语言硬编码的残句

#### Scenario: 用户数据保持原样
- **WHEN** 用户内容包含另一种语言、Markdown、路径或代码
- **THEN** 系统只翻译界面 chrome，不改写评论、描述、模型输出或用户路径

### Requirement: 真实端到端验收
发布前 SHALL 在真实 DSH Web/桌面环境完成 Bundle 加载、Issue→Run→评论→Inbox 闭环，并分别使用可用的五类 CLI 做显式授权的 smoke；无法实测的 Provider MUST 标记未验证而不是通过。

#### Scenario: 五类 CLI 验收记录
- **WHEN** 发布检查生成 Antigravity、Claude Code、Codex、Kimi、DeepSeek Harness 验收结果
- **THEN** 每个 Provider 分别记录检测、模型目录、模型选择、启动、流式事件、取消、续跑、真实完成状态及 CLI 版本，缺项阻止对应 Provider 宣称支持

#### Scenario: 双语视觉与业务闭环
- **WHEN** 发布检查在真实 DSH 中切换中英文和深浅主题并操作核心工作流
- **THEN** 同一业务数据在两种语言下保持一致，页面无未翻译 chrome、横向溢出或不可达操作，并保存浏览器证据

#### Scenario: 标准验证命令
- **WHEN** 在 `MulticaPlugin/` 执行标准 verify
- **THEN** 类型检查、构建一致性、Bundle 纯度、翻译契约、单元/契约测试和上游映射检查全部通过后才生成交付结果
