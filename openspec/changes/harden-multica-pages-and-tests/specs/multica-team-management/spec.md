# Spec Delta

## Purpose

让团队页的编辑会话、危险确认、持久化语义、列表语义与加载失败在已核实的缺陷上行为确定：编辑状态按对象隔离，确认失败在弹窗内可见，持久化开关尊重已有配置，列表行保留按钮语义。

## ADDED Requirements

### Requirement: 编辑会话状态按对象隔离
Agent、Squad 与 Runtime 详情的本地表单状态 SHALL 按当前对象隔离：切换对象或取消编辑后 MUST 重置表单值、脏标记、未保存确认与错误提示；被丢弃的输入 MUST NOT 在下次打开编辑时复活。

#### Scenario: 取消编辑后重新打开
- **WHEN** 用户修改 Squad 表单后取消并确认丢弃更改，随后再次打开编辑
- **THEN** 表单显示已保存的值，脏标记为假，MUST NOT 立即弹出未保存确认

#### Scenario: 切换 Runtime
- **WHEN** 用户在 Runtime A 填写安装来源并勾选确认后切换到 Runtime B
- **THEN** B 的表单不包含 A 的安装来源、确认勾选与安装结果提示

#### Scenario: 模型目录变化后的推理等级
- **WHEN** 用户编辑一个推理等级已不在当前模型支持列表中的 Agent
- **THEN** 界面显示有效的推理等级或空值，保存 MUST NOT 提交当前模型不支持的等级

### Requirement: 危险确认的失败在弹窗内可见
归档、恢复、安装等危险操作失败时，系统 SHALL 在当前确认弹窗内显示错误并保持用户输入上下文；MUST NOT 只在弹窗背后的页面正文显示错误。

#### Scenario: 归档失败
- **WHEN** 用户确认归档 Squad 而 Host 拒绝该操作
- **THEN** 确认弹窗内显示失败原因，按钮恢复可用，用户可重试或取消

#### Scenario: 安装未使 Runtime 上线
- **WHEN** 用户确认安装 DSH profile 但安装后探测结果不是在线
- **THEN** 界面显示安装结果，且下一次安装 MUST 要求重新确认

### Requirement: 持久化开关与环境变量语义
编辑 Agent 时，持久化开关 SHALL 以该 Agent 已有的持久化配置为初值；仅切换持久化开关 MUST 也会提交环境变量设置；界面提示的持久化状态 MUST 与实际提交一致。

#### Scenario: 编辑仅进程内环境变量的 Agent
- **WHEN** 用户编辑一个环境变量仅在进程内生效的 Agent
- **THEN** 持久化开关初始为未勾选，新增环境变量保存后仍按所选方式存储

#### Scenario: 只切换持久化开关
- **WHEN** 用户只切换持久化开关后保存
- **THEN** 环境变量设置按新的持久化方式提交，界面提示与实际一致

### Requirement: 列表语义与负责人可选性
团队列表行 SHALL 保留原生按钮语义并暴露选中状态；Squad 编辑中的负责人选择 SHALL 只允许提交当前可用的负责人，当原负责人已归档时 MUST 禁用保存或明确提示。

#### Scenario: 辅助技术读取列表行
- **WHEN** 辅助技术读取 Agent、Squad 或 Runtime 列表行
- **THEN** 每行被识别为可激活按钮并暴露选中状态

#### Scenario: 原负责人已归档
- **WHEN** 用户编辑一个负责人已归档的 Squad
- **THEN** 保存按钮被禁用或界面明确提示需要先选择可用负责人，MUST NOT 允许提交后由 Host 拒绝

### Requirement: 列表加载失败的可见性
团队页任一基础列表查询失败时，系统 SHALL 显示错误与重试入口，并使依赖该数据的创建与编辑入口不可用或明确提示；MUST NOT 静默渲染空选项表单。

#### Scenario: Agent 列表加载失败
- **WHEN** Squad 页面加载成功但 Agent 列表查询失败
- **THEN** 页面显示错误与重试入口，创建与编辑 Squad 的负责人与成员选择不可提交

### Requirement: 负责人不可用原因本地化
Squad 负责人不可用的原因 SHALL 显示本地化文案，MUST NOT 直接展示 Host 的内部枚举值。

#### Scenario: Runtime 不在线
- **WHEN** Squad 的负责人所在 Runtime 不在线
- **THEN** 界面显示本地化的不可用原因，MUST NOT 显示内部枚举标识符

### Requirement: Runtime 模型目录的并发写回
模型目录刷新 SHALL 以字段级方式合并写入，刷新期间其他写入对同一行所做的更新 MUST NOT 被陈旧快照覆盖；刷新超时后 MUST 取消或回收仍在运行的发现进程。

#### Scenario: 刷新与探针并发
- **WHEN** 用户刷新模型列表与周期探针同时更新同一 Runtime 行
- **THEN** 探针写入的状态、版本与目录状态不被刷新结果覆盖

#### Scenario: 刷新超时
- **WHEN** 模型发现超过超时时间
- **THEN** 超时后仍在运行的发现进程被取消或回收，不留后台进程
