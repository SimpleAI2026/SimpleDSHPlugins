# Spec Delta

## Purpose

让团队页以一致的交互管理本机 Runtime、智能体、小队和成员身份，使模型配置与多人编组清晰可操作，并向用户提供真实可执行的连接与配置说明。

## ADDED Requirements

### Requirement: 智能体创建与编辑复用 Modal
新建和编辑智能体 SHALL 复用同一表单与统一 Modal，打开时保留团队列表/详情上下文；保存成功后 SHALL 选中实际 Agent，保存失败 SHALL 保留输入并展示真实脱敏错误。

#### Scenario: 新建智能体
- **WHEN** 用户从 Agents 点击新建智能体
- **THEN** 系统打开带统一标题、滚动表单和底部操作的 Modal，后台 Agents 列表与当前选中项不被替换为全页表单

#### Scenario: 保存失败后重试
- **WHEN** Host 因名称冲突或配置无效拒绝保存
- **THEN** Modal 保持打开，已填模型、推理等级、指令和环境输入保留，并显示对应错误而非笼统加载失败

#### Scenario: 未保存关闭
- **WHEN** 用户修改表单后请求关闭 Modal
- **THEN** 系统通过统一确认 Modal 提示未保存内容，确认放弃才关闭，取消则返回原表单和原输入位置

### Requirement: 推理等级可见与模型兼容
Agent 表单 SHALL 为推理等级提供可见标签，并只列出所选模型实际广告支持的等级；无模型、无目录或不支持等级时 SHALL 显示跟随默认及具体原因。

#### Scenario: 选择支持推理等级的模型
- **WHEN** 用户选择广告支持 low、high 的模型
- **THEN** 推理等级字段清晰可见并可选择 low 或 high，保存后 Agent 及新 Run 快照保留该选择

#### Scenario: 切换不兼容模型或 Runtime
- **WHEN** 当前等级为 high 且用户改选不支持 high 的模型或另一 Runtime
- **THEN** 系统按既有规则清空不兼容等级，不把 high 静默用于新模型，其他已填字段保持不变

#### Scenario: 模型不支持等级
- **WHEN** 所选模型没有广告任何推理等级
- **THEN** 等级控件显示跟随默认及不可用解释，不展示伪造等级选项，也不阻止其他配置保存

### Requirement: 小队多成员编组
小队创建和编辑 SHALL 允许同时选择多个活跃 Agent，展示已选数量与成员标签，并保存去重后的完整 `memberIds`；不得把 leader 单选误解为整个小队只能有一人。

#### Scenario: 三个智能体组成小队
- **WHEN** 用户从一个 leader 和另外两个普通成员创建小队
- **THEN** 保存结果包含三个不同 memberIds，详情展示三名成员及各自 Runtime 状态

#### Scenario: 搜索与批量选择
- **WHEN** 用户搜索 Agent 并执行全选或清空普通成员
- **THEN** 选择器只影响目标成员，已选计数和标签同步更新，leader 始终保留且不计为可移除普通成员

### Requirement: Leader 与成员状态一致
leader SHALL 通过独立单选指定并始终计入成员；切换 leader 或取消普通成员 MUST 只改变目标关系，不得意外移除其他成员。

#### Scenario: 更换 leader
- **WHEN** 用户把 leader 从 Agent A 改为 Agent B
- **THEN** B 成为唯一 leader 且保持选中，A 可作为普通成员保留，其余成员不受影响

#### Scenario: 取消普通成员
- **WHEN** 用户在包含 leader 和多个普通成员的小队中取消一个普通成员
- **THEN** 只有该普通成员被移除，leader 和其他成员仍选中，保存后的 memberIds 与界面一致

#### Scenario: 归档 Agent 不可选
- **WHEN** 成员候选包含已归档 Agent
- **THEN** 新编组不允许选择该 Agent，Host 校验失败时界面保留当前编辑并显示具体成员不可用原因

### Requirement: 团队四分区信息架构
Agents、Runtimes、Squads、Members SHALL 使用一致的页头、列表/详情、状态与空状态；搜索、过滤、probe 和主要创建操作 SHALL 在宽屏高效排列，窄屏保持可达。

#### Scenario: 四个分区切换
- **WHEN** 用户依次切换 Agents、Runtimes、Squads、Members
- **THEN** 各分区呈现一致的视觉层级与间距，既有列表数据、Runtime 状态和选中上下文按当前分区正确恢复

#### Scenario: 窄屏团队操作
- **WHEN** 用户在 375px 视口查看团队列表并打开详情或创建 Modal
- **THEN** 列表、详情、主要按钮和表单均可达，页面无横向溢出，内容不会被固定高度裁切

### Requirement: 成员页真实本机连接说明
Members SHALL 展示本机 owner、当前版本支持边界及可执行的本机 Runtime 配置步骤，并提供前往 Runtimes 和 Agents 的操作；其他机器连接能力 MUST 如实标为当前不支持。

#### Scenario: 按指引配置本机智能体
- **WHEN** 本地 owner 查看 Members 的连接与配置指引
- **THEN** 页面依次说明准备受支持 CLI、检测 Runtime、创建绑定 Agent 和分派任务，并可跳转到对应团队分区

#### Scenario: 查找其他机器连接方式
- **WHEN** 用户希望从另一台机器接入当前机器
- **THEN** 页面明确当前版本没有远程 Runtime 注册或连接能力，不显示虚假地址、连接命令、token、邀请或在线状态

#### Scenario: 本机 Runtime 状态异常
- **WHEN** 指引所用 Runtime 离线或不可用
- **THEN** 页面展示现有真实状态和前往 Runtimes 排查的入口，不自动安装 CLI、修改 profile 或宣称连接成功
