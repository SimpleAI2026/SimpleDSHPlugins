# Tasks

> 用户 2026-12-29 批准，据此实施。

## 1. libs

- [x] 1.1 `libs/graph`：布局与画布组件；验证：布局单测
- [x] 1.2 `libs/markdown`：解析与渲染；验证：语法与恶意输入单测
- [x] 1.3 `libs/ui` 树组件与主题 hook，更新 `libs/README.md`

## 2. Host

- [x] 2.1 `graph.get`、`folder.create`、收藏偏好；验证：单测含越界拒绝
- [x] 2.2 对账刷新与保存后链接更新；验证：外部修改单测

## 3. 面板

- [x] 3.1 拆分工作台，新布局、拖宽、状态栏、前进后退、命令面板
- [x] 3.2 树、标签树、大纲、出链、每日笔记、收藏、移动
- [x] 3.3 补全、快捷键、新预览、任务勾选、图片
- [x] 3.4 全库与局部图谱

## 4. 验收与发布

- [x] 4.1 0.3.0、lockfile、README、locale、投稿文档版本引用；验证：`npm run verify`、各插件 `check:build`、版本扫描、`openspec validate --strict`
- [x] 4.2 隔离宿主走查并截图
  - 记录：隔离 `DSH_HOME` 的 Web 宿主 + 无头 Chrome 验证，截图见 `evidence/`。系统目录选择器与桌面 App 未走查（待用户）。
