# Tasks

> 用户已批准实施。业务实现、测试调整、构建和版本更新均在本 change 获批后执行并验收。

## 1. 默认命名与 Workspace 初始化

- [x] 1.1 先扩展 Workspace/配置回归测试：fresh 初始化名称为小写 `default`，旧内置 `Multica` 默认记录升级后保留 ID/slug/任务/计数器/草稿/偏好，自定义名称不受影响且重复初始化幂等；运行 `node --test test/workspace-service.test.ts test/provider-config-five.test.ts` 验证预期失败与修复后的行为。
- [x] 1.2 同步 `DEFAULT_CONFIG`、Schema default 与 `cordis.patch.yml` 的 `defaultWorkspaceName: default`；在 `WorkspaceService.initialize` 仅对旧内置 name+slug、createdAt=updatedAt 且目标配置为 `default` 的首条记录做幂等名称规范化并写 `workspace.updated` outbox，运行相关 Host 测试。
- [x] 1.3 提取默认初始化和 `create` 共用的 seed，确保新建 Workspace 均具有本地 owner、独立任务计数器与默认通知偏好；扩展 `workspace-service` 和 `tools` 测试验证 slug 冲突、requestId 幂等、隔离及六个工具 schema 不变。
- [x] 1.4 更新 README 的默认名称、内置默认升级边界和新建 Workspace 初始化说明，核对文档中的配置默认值与 Host 行为一致，且不声称重写用户自定义数据。

## 2. 顶栏清理与新建 Workspace Modal

- [x] 2.1 从 `MulticaShell` 删除品牌 DOM 与 `PanelIcon` import，清理 `styles.css` 的品牌及响应式残留；保留根可访问名称、DSH 侧栏 `PanelIcon` 注册、Workspace Select、关于 Modal 和 `switchWorkspace`，用 Shell/client-shell/visual-contract 测试验证无品牌占位且既有导航不回归。
- [x] 2.2 新增 `WorkspaceCreateDialog` 与 Workspace 控件组，通过共享 Modal 提交名称到 `workspace.create`，成功后复用 `switchWorkspace` 选中真实实体并失效关联查询；扩展 Shell 测试覆盖有效创建、空名称、busy 防重复、slug 冲突保留输入和连续打开状态重置。
- [x] 2.3 为 Dialog 保存 requestId 与已创建对象，处理创建成功但切换失败：显示部分成功状态、锁定名称、重试只切换同一实体；测试 Host 仅一次 create、失败不误报成功、关闭重开不继承旧状态，以及既有 UI intent 跨 Workspace 深链接仍工作。
- [x] 2.4 补齐新建 Workspace 的中英文 locale 和脱敏错误展示，运行 `test/i18n-contract.test.ts`、`test/locale.test.ts`、Shell/共享 Modal 测试，确认 Workspace 名称、ID、slug 与技术内容不被翻译。

## 3. 响应式视觉与发布同步

- [x] 3.1 删除视觉脚本的 `brandTop/navBelowBrand`，改为 Workspace 控件组/导航/操作区几何断言；新增 `workspace-modal` fixture，检查品牌不存在、1280px 紧凑单排、375/520px 控件可达、Modal footer 与页面无横向溢出，并运行对应视觉子集。
- [x] 3.2 更新 `upstream/manifest.json` 的 Shell/Workspace 测试映射和本次 overlay 哈希，运行 `npm run upstream:check`；确认未修改 `upstream/` 镜像、`thirdparty/` 或 `docs/how-to-build-a-dsh-plugin.md`。
- [x] 3.3 更新 README 的顶栏品牌移除、新建 Workspace 操作、重试与数据边界；将 MulticaPlugin 按 0.x MINOR 升至 `0.6.0`，同步 package-lock 和发布文档引用，运行 `npm run build` 重建 `lib/` 并检查 `check:build`。

## 4. 集成与真实 DSH 验收

- [x] 4.1 联合运行 `node --test test/workspace-service.test.ts test/provider-config-five.test.ts test/shell-navigation.test.ts test/shared-ui.test.ts test/i18n-contract.test.ts test/locale.test.ts test/tools.test.ts` 及新增测试，再运行完整 `npm test`，确保 QueryClient、事件源、计时器和全局 DOM 均清理。
- [x] 4.2 新增 `test:e2e:workspace` 真实 DSH Web smoke，使用隔离 DSH_HOME 验证 fresh `default`、旧内置默认升级、UI 新建并切换、切换失败不重复创建、返回 default 和 reload 持久化；通过 Host 查询核对 Workspace ID/slug、owner、计数器与通知偏好，不调用外部模型。
- [x] 4.3 以 `runVisualCheck({ requireMatrixPass: true })` 运行 14 场景 × 深浅主题 × 中英文 × 375/520/640/900/1280 的 280 组矩阵，断言 failures 为空并抽查品牌移除、Workspace 控件、新建 Modal、嵌套弹窗和主题截图。
- [x] 4.4 在 `MulticaPlugin/` 运行 `npm run verify`、独立 `npm run check:build`、`npm run check:bundle`、`npm run upstream:check`，检查 `git status` 并清理本次临时报告，保留既有用户改动。

## Workflow follow-up

- 全部验收通过且用户确认实施后，执行 `openspec archive refine-multica-header-workspace`。
- 归档后核对 delta 正确合入 `openspec/specs/`，并再次运行严格校验。
