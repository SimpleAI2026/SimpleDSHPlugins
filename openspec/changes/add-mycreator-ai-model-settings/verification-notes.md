# 验证记录（2026-12-24）

## 自动化

- `npm --prefix MyCreatorPlugin run verify`：typecheck、check:build、check:bundle 通过；463 个测试全部通过（实施前基线 431）。
- 第 7 组（目录放宽到 DSH 全部路由）实施后再次运行 `verify`，结果相同；AI 模型目录不再按 provider id 过滤，加载与不可用文案不限定 DeepSeek 路由。
- `openspec validate add-mycreator-ai-model-settings --strict` 与 `openspec validate --all --strict`：28 个 change 全部通过。
- 版本：`MyCreatorPlugin` 0.12.0 → 0.13.0（`package.json`、lockfile 顶层与 `packages[""].version` 一致）；`Star500Plugin` 无改动。

## 无头浏览器几何核对（不是 DSH 应用内验收）

用 Playwright Chromium 加载构建产物 `lib/client.js` 与固定 Host 响应，打开设置弹窗后测量：

| 场景 | 头部 / 正文 / 底栏左内边距 | 区域左 / 右边缘 | 标题左边缘 | 控件列左 / 右边缘 |
| --- | --- | --- | --- | --- |
| 1280×900 浅色、深色、英文 | 21 / 21 / 21 | 221 / 1059 | 238 | 422 / 1042 |
| 520×900（单列） | 21 / 21 / 21 | 39 / 481 | 56 | 56 / 464 |

- 21px = 20px 内边距 + 1px 边框；区域内容右边缘 = 区域右边缘 − 1px 边框 − 16px 内边距。
- 底栏固定在弹窗底部（与弹窗底边间距 1px），正文滚动到底后底栏位置不变。
- 控件填满控件列，右边缘贴齐区域内容右边缘；窄宽度下标签与控件左边缘一致。

## 待人工验收（任务 6.4）

以下只能在运行中的 DSH 0.3.0-rc.5 完成，重载插件后逐项确认：

- AI 模型目录可用与不可用两种状态下的设置区域，以及自定义路由的模型能否选择与保存。
- 新建会话与已有会话派发后，目标会话使用的模型与推理等级。
- 应用后 DSH 全局默认模型配置未变。
- 浅色 / 深色、中文 / 英文的实际观感。
