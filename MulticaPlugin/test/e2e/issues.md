# Issue 真实 Host 验收

运行 `npm run test:e2e:issues`，需要 `DSH_WEB_URL` 指向使用隔离 `DSH_HOME` 的 DSH Web 实例。

## 覆盖

- 创建唯一合成 Issue，生成稳定 `MUL-N` 标识。
- 编辑 Markdown 描述，发表并读取评论。
- 上传合成 `notes.md`，重新打开后仍可读取。
- 从看板拖动到 In Progress。
- 页面重载后恢复 Issue、评论和附件。
- 键盘区域导航、创建对话框焦点圈定、Escape 关闭和触发按钮焦点恢复。
- 1280、900、640px 截图和横向溢出检查。
- 永久删除另一个合成 Issue，列表不再显示。

结果保存在 `.cache/e2e/issues-result.json`，截图保存在同目录。每次运行使用随机合成标题，可重复执行。
