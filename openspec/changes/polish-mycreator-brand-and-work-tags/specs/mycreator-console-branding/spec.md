# Spec Delta

## Purpose

规定 MyCreator 工作台顶栏的品牌展示范围：品牌区只呈现唯一产品名，不附带副标题徽标。

## ADDED Requirements

### Requirement: 顶栏品牌仅展示 MyCreator

工作台顶栏品牌区 MUST 只渲染 Logo 与 `MyCreator` 文本，MUST NOT 渲染副标题徽标或任何等价副标题文案（如「DeepSeek 创作控制台」「DeepSeek Creator Console」）。该约束 MUST 在所有布局档位与中英文语言下成立，且 MUST NOT 影响顶栏其余控件。

#### Scenario: 中文常规布局下只显示品牌名

- **WHEN** 用户以中文界面进入 MyCreator 工作台
- **THEN** 顶栏品牌区可见文本仅为 `MyCreator`，不存在「DeepSeek 创作控制台」徽标

#### Scenario: 英文与窄布局下仍无副标题

- **WHEN** 用户切换到英文界面或将窗口收窄到 narrow/compact 布局
- **THEN** 顶栏品牌区仍只显示 `MyCreator`，不出现副标题、空徽标或缺失文案占位

#### Scenario: 顶栏其他控件不受影响

- **WHEN** 工作台渲染顶栏
- **THEN** 模式切换、渠道状态与「返回对话」按钮保持原有文案、位置与交互；设置入口按下方独立要求改为文字按钮

### Requirement: 顶栏设置入口使用文字按钮

工作台顶栏的渠道与控制台设置入口 MUST 渲染为文字按钮而非齿轮图标按钮：中文界面可见文案 MUST 为「设置」，英文界面 MUST 为 `Settings`；按钮 MUST 保留打开设置弹窗的交互、原位置与可读的无障碍名称，且 MUST NOT 保留仅图标按钮的样式规则。

#### Scenario: 中文界面显示设置

- **WHEN** 用户以中文界面查看工作台顶栏
- **THEN** 设置入口按钮可见文案为「设置」，不出现齿轮图标

#### Scenario: 英文界面显示 Settings

- **WHEN** 用户切换到英文界面查看工作台顶栏
- **THEN** 设置入口按钮可见文案为 `Settings`，不出现齿轮图标
