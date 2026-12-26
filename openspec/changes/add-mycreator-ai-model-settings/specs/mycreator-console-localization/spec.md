# Spec Delta

## ADDED Requirements

### Requirement: AI 动作文案统一为「AI + 动作」

中英文界面中所有「DeepSeek + 动作」的用户可见文案 MUST 改为「AI + 动作」，包括媒体润色按钮、游戏创建/修复/升级入口、小说续写/审校入口，以及这些入口的说明、占位与等待状态文案。中文 MUST 使用「AI 润色」「让 AI 修复」「让 AI 升级玩法与美术」「AI 创建游戏」「让 AI 续写/审校」等；英文 MUST 使用等义文案。

#### Scenario: 中文界面入口

- **WHEN** 中文界面渲染媒体、游戏与小说入口
- **THEN** 按钮与入口显示「AI 润色」「让 AI 修复」「让 AI 升级玩法与美术」「AI 创建游戏」「让 AI 续写/审校」，不出现「DeepSeek 润色」等把 DeepSeek 写成动作执行者的文案

#### Scenario: 英文界面入口

- **WHEN** 英文界面渲染媒体、游戏与小说入口
- **THEN** 入口显示 `Polish with AI`、`Ask AI to Fix`、`Ask AI to upgrade gameplay & art`、`Create with AI`、`Ask AI`，不含 `DeepSeek`

#### Scenario: 说明与等待文案

- **WHEN** 中文或英文界面显示润色、游戏、小说的说明、占位或等待状态
- **THEN** 动作执行者写为 AI（例如「正在等待 AI {stage}」），不把 DeepSeek 写成动作执行者

### Requirement: 对话空间与产品名指代保留 DeepSeek

指代 DSH 对话空间或产品名的文案 MUST 保持不变，包括「发送到 DeepSeek 对话」「打开 DeepSeek 对话」「DeepSeek 会话」「DeepSeek Harness 空间」及英文等义文案。MUST NOT 把这些文案改为「AI」。

#### Scenario: 会话选择与跳转入口

- **WHEN** 显示会话选择弹窗的标题、提示或「打开 DeepSeek 对话」入口
- **THEN** 文案仍指明 DeepSeek 对话，没有改为「AI 对话」

#### Scenario: 小说会话与空间提示

- **WHEN** 显示小说会话选择提示或作品空间说明
- **THEN** 「DeepSeek 会话」「DeepSeek Harness 空间」等指代保持不变

### Requirement: 改名不改变键名与非文案值

改名 MUST 只改用户可见文案：i18n 键名、提示词文本、请求参数、会话标识与模型 ID MUST NOT 改变。README 与测试 MUST 同步为新文案，并 MUST NOT 残留把 DeepSeek 写成动作执行者的旧文案（数据值与品牌名除外）。

#### Scenario: 键名与提交值不变

- **WHEN** 运行客户端测试或发起任一 AI 动作
- **THEN** i18n 键集合、投递的提示词文本与请求参数与改名前一致

#### Scenario: 文档与测试同步

- **WHEN** 扫描 README、测试与中英文词典
- **THEN** 不存在「DeepSeek 润色」「让 DeepSeek 修复」「Polish with DeepSeek」等旧文案，数据值与品牌名中的 DeepSeek 不受影响
