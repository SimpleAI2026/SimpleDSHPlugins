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
- **THEN** 模式切换、渠道状态、设置与「返回对话」按钮保持原有文案、位置与交互
