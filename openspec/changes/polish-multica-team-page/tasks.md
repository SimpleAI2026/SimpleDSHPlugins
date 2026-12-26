# Tasks

> 待用户批准后实施。所有业务实现、测试调整、构建和版本更新均在本 change 获批后执行。

## 1. 共享 Modal 与多选基础

- [x] 1.1 为 `src/client/ui/Modal.tsx` 增加打开栈、最上层 Escape/Tab/backdrop 处理、逐层焦点归还和 busy 门禁，保持现有 props 兼容；在 `test/shared-ui.test.ts` 覆盖两层/三层、监听清理和与收件箱共用的单层回归。
- [x] 1.2 新增轻量 `MultiSelect.tsx`，实现搜索、键盘导航、选中标签、计数、全选/清空、禁用/pinned 项和 portal 视口碰撞；以共享组件测试验证规范 ID、键盘和禁用状态。
- [x] 1.3 在 `src/client/styles.css` 的 shared/team 分区加入多选、Modal stack 和团队控件语义样式，不新增 CSS 文件；运行 `test/visual-contract.test.ts` 并检查深浅主题 fallback。
- [x] 1.4 将 Agents、Squads 及 Agent 表单的原生单选迁移到共享 Select，保持 canonical ID 和现有提交值；运行 Team UI 与 ModelPicker 测试确认选择行为无回归。

## 2. 智能体 Modal 与推理等级

- [x] 2.1 将 AgentsPage 的 create/edit 改为保留列表/详情的 AgentFormDialog，复用同一表单、Modal body/footer 和选中逻辑；UI 测试验证新建不再替换整页，保存成功选中实际 Agent。
- [x] 2.2 将未保存关闭、Agent/Squad 归档等 `window.confirm` 替换为共享确认 Modal，显示对象与活跃 Run 后果；测试取消零请求、确认一次请求、busy 防重复和逐层焦点归还。
- [x] 2.3 将 Agent/Squad 保存错误改为真实脱敏 `errorMessage`，保留 dirty、模型、指令和环境输入；注入名称冲突/无效配置及 token 错误，验证可重试且秘密不进入界面。
- [x] 2.4 为 ModelPicker 推理等级增加可见 label 和未选模型、目录不可用、不支持等级、跟随默认的解释；扩展 ModelPicker 测试验证只显示实际 efforts 且无 efforts 时可保存默认。
- [x] 2.5 在 Team UI 中选择支持 low/high 的模型并保存 reasoningEffort=high，验证 create/update payload、Runtime/模型切换清理及目录刷新不重置其他 dirty 字段；运行 model-snapshot 测试确认 Run 快照规则不变。
- [x] 2.6 更新 Agent 表单和确认相关中英文 locale，运行 `test/i18n-contract.test.ts`、`test/locale.test.ts`、`test/team-ui.test.ts`，确认模型 ID、Agent ID 与秘密值边界正确。

## 3. 小队多人编组与团队布局

- [x] 3.1 将 Squad 创建/编辑迁移到统一 Modal 和 MultiSelect，leader 独立单选并固定计入成员；实现只切换目标 id 的成员操作，修复普通成员取反连带 leader 的状态逻辑。
- [x] 3.2 扩展 Team UI fixture 到至少三个 Agent，验证 leader + 两普通成员创建、搜索、全选/清空、改 leader、取消一个普通成员、保存 memberIds 和详情三人展示；运行 squad-service 回归确认 Host 契约无需改变。
- [x] 3.3 验证归档 Agent 不可新增、1–64 限制、Host 成员不可用错误保留编辑，以及 Squad leader 分派/去重不变；覆盖对应 UI 与 Host 测试。
- [x] 3.4 统一 Agents、Runtimes、Squads、Members 的页头、列表工具、分栏、状态徽标、空状态和详情间距，Agents 搜索/过滤宽屏同排；更新视觉 fixtures 和四分区的 UI 检查。
- [x] 3.5 完善 375/520/640/900/1280 的团队与 Modal 响应式几何，确保长表单 body 滚动、footer 可达、popover 不被裁切且页面无横向溢出；以严格视觉断言验收。

## 4. Members 真实指引与文档发布

- [x] 4.1 通过 MulticaShell 的 teamSection 导航为 MemberDetailPage 增加 Runtimes/Agents 跳转，复用 useRuntimes 展示真实 machine/provider/status；UI 测试验证导航与 localStorage 恢复。
- [x] 4.2 增加“准备 CLI → 检测 Runtime → 创建绑定 Agent → 分派任务”本机指引及跨机当前不支持说明，不展示虚构地址/token/邀请；测试中英文文案、异常 Runtime 排查入口和零自动安装行为。
- [x] 4.3 更新 README 的团队 Modal、推理等级、多人 Squad、本机指引和跨机边界说明，确保与界面及现有 bridge 安全文档一致。
- [x] 4.4 更新本次 overlays 的 `upstream/manifest.json` 哈希和测试映射并运行 `npm run upstream:check`；确认未修改 `upstream/` 镜像、`thirdparty/` 或 `docs/how-to-build-a-dsh-plugin.md`。
- [x] 4.5 按 0.x MINOR 递增 MulticaPlugin 版本，在插件目录同步 lockfile 版本，运行 `npm run build` 重建 `lib/` 并检查相关发布文档引用。

## 5. 集成与真实 DSH 验收

- [x] 5.1 运行 `node --test test/shared-ui.test.ts test/model-picker.test.ts test/team-ui.test.ts test/team-service.test.ts test/squad-service.test.ts test/runtime-models.test.ts test/model-snapshot.test.ts` 及新增测试，修复本变更引入的失败。
- [x] 5.2 在真实 DSH Web 完成新建/编辑 Agent、推理等级保存、未保存取消/放弃、归档确认、三 Agent 小队编组和 Members 指引跳转；通过 Host 查询核对实际保存结果。
- [x] 5.3 在真实 DSH Web 以 `runVisualCheck({ requireMatrixPass: true })` 跑双语深浅主题响应式矩阵，并增加四分区、Agent/Squad Modal、多选 popover 与嵌套确认几何，断言 failures 为空。
- [x] 5.4 在 `MulticaPlugin/` 运行 `npm run verify`、`npm run check:build`、`npm run check:bundle`、`npm run upstream:check`，检查 `git status` 并清理本次不需交付的临时报告，保留既有用户改动。

## Workflow follow-up

- 全部验收通过且用户确认实施后，执行 `openspec archive polish-multica-team-page`。
- 归档后核对 delta 正确合入 `openspec/specs/`，并再次运行严格校验。
