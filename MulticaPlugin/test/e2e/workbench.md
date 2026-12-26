# Multica 空工作台验收

- DSH：`0.3.0-rc.5`
- Node：`24.22.3`（Desktop 内置运行时）
- Profile：`multica-dev`，使用独立的临时 `DSH_HOME`
- 浏览器：本机 Chrome，由 Playwright 驱动，无额外浏览器下载

## 场景

1. 安装 Bundle，`--dump-config` 包含 `dsh-multica-plugin`。
2. 打开 Multica 主面板，显示 Inbox、Issues、Team。
3. 进入 Team → Runtimes，切换中英文并返回 DSH 对话。
4. 重新打开并重载页面，选中区域和语言保持。
5. 在 1280×900 与 375×720 截图；窄屏为全屏单列，无横向文档溢出。
6. 页面错误列表为空，主面板数量为 1。

## 复现

```bash
export DSH_HOME=/path/to/isolated/home
export DSH_WEB_URL='http://127.0.0.1:<port>/?token=<signed-token>'
npm run test:e2e
```

结果写入 `.cache/e2e/result.json`，截图写入同目录。截图只使用隔离 profile 的合成/默认数据，不用于公开发布。
