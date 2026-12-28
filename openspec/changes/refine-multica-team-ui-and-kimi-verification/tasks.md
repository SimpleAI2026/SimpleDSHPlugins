# Tasks

> 待用户批准后实施。命令均在 `MulticaPlugin/` 目录内执行。

## 1. 基线

- [ ] 1.1 运行 `npm run verify` 并记录结果与 `git status`;完成判据:基线通过或失败项已列明

## 2. 圆角分级

- [ ] 2.1 在 `visual-contract.test.ts` 增加圆角取值与分级断言;完成判据:在现有样式上按预期失败
- [ ] 2.2 按 design D-1 修改 `styles.css`;完成判据:`node --test test/visual-contract.test.ts` 通过,团队、任务、收件箱在深浅主题 1280px 与 375px 的截图符合分级表

## 3. 关于入口

- [ ] 3.1 移除顶栏按钮、弹窗、样式与无用词条,成员页底部加归属行;完成判据:`shell-navigation.test.ts` 与 i18n 契约测试更新后通过
- [ ] 3.2 更新 `visual-check.mjs`、`visual-interactions.mjs` 中依赖关于弹窗的场景和 README 说明;完成判据:`npm run test:e2e:workbench` 通过

## 4. 团队页优化

- [ ] 4.1 调整智能体与运行时详情的区块顺序;完成判据:组件测试断言顺序,1280×900 截图首屏可见对话区
- [ ] 4.2 `run.list` 增加 `issueIdentifier`,运行记录两行截断并显示来源;完成判据:Host 测试与 `team-ui.test.ts` 通过
- [ ] 4.3 小队成员显示运行时与模型,智能体列表显示 Provider 名称,搜索与过滤分行;完成判据:组件测试无 UUID 与内部 id,中英文截图无截断

## 5. 小队委派

- [ ] 5.1 实现负责人上下文纯函数并在 `supervisor.ts` 拼接;完成判据:单测覆盖负责人、归档成员、非负责人、非小队、直接对话,且 `runs.prompt` 不变
- [ ] 5.2 生成委派命令脚本;完成判据:用清空 Multica 命令的 PATH 启动 fake 负责人,经脚本委派成功,非成员被拒
- [ ] 5.3 小队详情增加默认权限提示与双语词条;完成判据:组件测试覆盖两种权限模式

## 6. 真实 Kimi 测试

- [ ] 6.1 编写 `scripts/real-kimi-team-e2e.mjs` 与 `smoke:kimi:team`;完成判据:缺授权时退出且不启动 Kimi,脚本登记进 manifest 相应清单
- [ ] 6.2 经用户批准沙箱提权后执行 design D-7 的 R1–R3、A1–A7、S1–S5;完成判据:每个用例有状态、runId 与依据
- [ ] 6.3 修复本变更范围内暴露的问题并复跑对应用例;范围外问题只记录;完成判据:复跑结果与首次结果都保留
- [ ] 6.4 写 `docs/multica-kimi-team-test-report.md`;完成判据:含环境、用例表、问题、未测项与结论,检索无凭据、邮箱、主目录路径

## 8. 全站对齐(见 design D-8)

- [ ] 8.1 新增 `scripts/alignment-check.mjs` 与 `test:e2e:alignment` 脚本并登记进 manifest;完成判据:在现有代码上运行,至少 F-01、F-02、F-03、F-04、F-05、F-08、F-11 对应检查失败,其余检查输出实测值
- [ ] 8.2 引入 `--multica-page-inset`,按 D-8 统一团队四分区、成员页去居中、对话面板内文与输入框、任务与收件箱列表列的左右基线(F-12–F-15、F-17);完成判据:对齐脚本 1280/640/375 对应项通过,`npm test` 中相关组件测试更新后通过
- [ ] 8.3 共享 `Button` 按尺寸设固定高度,清理工具栏手写 30/31px 按钮与徽标混排,统一顶栏、对话工具栏、转录工具栏、分区标题行(F-08–F-10、F-16);完成判据:对齐脚本同行等高与中线检查通过,视觉矩阵中顶栏与工具栏无回归
- [ ] 8.4 全局输入规则排除复选框与单选,复选框统一 16px,偏好、环境变量删除、新建任务选项行高一致(F-05–F-07);完成判据:对齐脚本复选框尺寸与行高检查通过,既有表单/偏好测试通过
- [ ] 8.5 修复智能体弹窗模型列偏移与刷新按钮位置、`IssueRelationSelect` 标签顺序(F-03、F-04);完成判据:对齐脚本并排字段顶缘检查通过,新建/编辑智能体与新建任务在 1280/640/375 的截图核对
- [ ] 8.6 遮罩改边框盒模型、窄布局弹窗分区重置、紧凑布局转录弹窗头部改两行、对话弹窗输入框对齐标题(F-01、F-02、F-10、F-11);完成判据:对齐脚本对应项通过,确认弹窗在 375px 仍居中带留白
- [ ] 8.7 在 `npm run test:e2e:workbench` 与 `npm run test:e2e:alignment` 全量通过后,把对齐检查纳入 README 复现命令;完成判据:两条命令在最终代码上通过,失败截图为空

## 9. 发版核对

- [ ] 9.1 版本升至 `0.10.0`,同步 lockfile 两处与 README,重算改动 overlay 的 `overlaySha256`,重建 `lib/`;完成判据:`npm run verify` 通过且根目录版本扫描确认其他插件未变
- [ ] 9.2 运行 `openspec validate refine-multica-team-ui-and-kimi-verification --strict` 并核对 `thirdparty/`、`upstream/` 镜像无改动
