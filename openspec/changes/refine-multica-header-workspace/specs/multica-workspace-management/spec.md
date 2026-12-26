# Spec Delta

## Purpose

让本机 Workspace 具有清晰一致的默认命名和完整的创建、初始化、切换闭环，使用户无需借助模型工具即可从 Multica 界面建立并进入独立工作区。

## ADDED Requirements

### Requirement: 默认 Workspace 命名与升级
新初始化环境的默认 Workspace SHALL 使用小写名称 `default`；升级时系统 SHALL 仅规范化可识别的内置 `Multica` 默认 Workspace，用户自定义名称及既有 ID、slug 和业务数据 MUST 保持不变。

#### Scenario: 全新状态目录
- **WHEN** Host 在没有既有 Workspace 的状态目录中完成初始化
- **THEN** 默认 Workspace 的显示名称为 `default`，任务标识前缀沿用既有配置

#### Scenario: 升级内置默认 Workspace
- **WHEN** 既有数据包含由旧版初始化流程创建的 `Multica` 默认 Workspace
- **THEN** 初始化后其名称为 `default`，Workspace ID、slug、任务、计数器、草稿和通知偏好保持不变

#### Scenario: 保留用户自定义 Workspace
- **WHEN** 既有数据包含用户自行创建或改名的 Workspace
- **THEN** 默认名称升级不会修改该 Workspace 的名称或其他数据

### Requirement: 客户端新建 Workspace 闭环
客户端 SHALL 在 Workspace 控件旁提供新建入口，通过统一 Modal 接收名称并调用现有 Host 创建能力；成功后 SHALL 选中 Host 返回的真实 Workspace 并刷新相关数据。

#### Scenario: 新建并切换 Workspace
- **WHEN** 用户输入有效名称并确认创建
- **THEN** 系统创建 Workspace，关闭 Modal，将下拉选中值更新为返回的 Workspace，并刷新任务、收件箱、团队和 Workspace 查询

#### Scenario: 连续使用新建入口
- **WHEN** 用户完成一次创建后再次打开新建 Modal
- **THEN** 表单不包含上一次名称或错误，新提交不会复用上一次的 requestId 或重复创建前一 Workspace

#### Scenario: 创建成功后切换失败
- **WHEN** Host 已创建 Workspace 但随后切换请求失败
- **THEN** 界面显示已创建但切换未完成的错误，重试只进入同一 Workspace，不重复创建实体或伪造切换成功

### Requirement: 创建校验与失败恢复
Workspace 创建 SHALL 校验必填名称并防止忙碌期间重复提交；Host 拒绝创建时 SHALL 保留输入并显示真实脱敏错误，未成功前 MUST NOT 切换当前 Workspace。

#### Scenario: 空名称或重复提交
- **WHEN** 用户提交空白名称或在保存中重复点击创建
- **THEN** 空白名称不能提交，忙碌期间最多发送一个创建请求，取消与关闭行为符合统一 Modal 的忙碌门禁

#### Scenario: 名称或 slug 冲突
- **WHEN** Host 因名称生成的 slug 冲突或配置无效拒绝创建
- **THEN** Modal 保持打开并保留名称，显示可重试的具体错误，当前 Workspace 与列表数据不被伪造为新实体

### Requirement: 新 Workspace 初始化与隔离
每个新建 Workspace SHALL 初始化本地 owner、独立任务计数器和默认通知偏好；手动及 UI intent 切换 SHALL 保持各 Workspace 的数据与偏好隔离。

#### Scenario: 在新 Workspace 开始工作
- **WHEN** 用户进入刚创建的 Workspace 并查看任务和通知设置
- **THEN** 本地 owner 已存在，任务编号从初始值开始，默认通知偏好与全新默认 Workspace 一致

#### Scenario: 多 Workspace 切换
- **WHEN** 用户在两个 Workspace 之间手动切换或通过 UI intent 打开目标 Workspace
- **THEN** 系统读取对应 Workspace 的权威数据，任务、计数器、草稿和通知偏好不会串用另一 Workspace 的值
