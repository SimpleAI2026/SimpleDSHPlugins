# Implementation Log — polish-multica-select-controls

> 实施依据：用户于 2026-12-27 明确批准「按照默认，执行 polish-multica-select-controls」。基线含未提交的 `polish-multica-ui-and-agent-chat`（30/30 任务完成，含 6.5 `in_place_disabled` 权限提示修复）。

## 1. 基线核对与 RED 契约测试

### 任务 1.1 基线核对与选择器耦合面（完成）

- `polish-multica-ui-and-agent-chat`：`openspec list --json` 返回 `completedTasks: 30, totalTasks: 30, status: "complete"`。
- `MulticaPlugin/package.json` 版本：`version=0.9.0`、`package-lock.json` 顶层 `0.9.0`、`packages[""].version=0.9.0` 三处一致；`engines.dsh = ">=0.3.0-rc.5 <0.4.0-0"`。因所有工作区改动均未 commit，本 change 与未提交 `0.9.0` **同批交付**，按任务 5.3 保持 `0.9.0` 并在 README `0.9.0` 说明中补充 Select 收口条目。
- 基线命令实测（均在 `MulticaPlugin/` 执行，修改任何源码前）：
  - `npm run typecheck` → 退出码 **0**。
  - `npm run upstream:check` → 退出码 **0**（`Multica upstream PASS`，`features=27 mappings=138 planned=0`，`overlaySha256` 基线全部匹配）。
  - `npm test` → 退出码 **0**，`tests 353 / pass 353 / fail 0 / skipped 0`（duration ~26.2s）。注：stderr 中存在 React 19 + jsdom 的既有非致命噪声 `TypeError: activeElement$1.detachEvent is not a function`（来自 `stopWatchingForValueChange` polyfill 卸载），不影响断言结果，基线即存在。
- 受保护边界核对（实施前 `git diff --stat` 与 `git status --short`）：
  - `thirdparty/`、`MulticaPlugin/upstream/packages/`、`docs/how-to-build-a-dsh-plugin.md` 改动均为 **空**。
- 额外耦合事实（供后续任务定位器保护）：
  - `scripts/visual-interactions.mjs:6` 用 `detail(page).getByRole('combobox', { name: 'Priority', exact: true })` 定位属性栏优先级；迁移为 `<Select label={locale.t("issues.detail.priority")}>` 后可见 label 即 `"Priority"`/`"优先级"`，accessible name 精确匹配且不再混入图标文字。
  - `scripts/e2e-issues.mjs:24` 在新建任务弹窗用 `getByLabel('Priority', { exact: true })`，`create.priority` 已是 `"Priority"`/`"优先级"`。
  - `scripts/e2e-issues.mjs:22-23` 及 4 个脚本共 9 处用 `getByLabel('Title'/'Description')` 填新建任务字段，`create.name`/`create.description` 对应 `"Title"`/`"Description"`、`"标题"`/`"描述"`，迁移到 `TextField`/`TextAreaField` 后 `htmlFor` 关联保持不变。
  - `test/` 与 `scripts/` 中 `label > input` 直接子选择器为 **0 处**；`.multica-status-select`、`.multica-composer-tools` 直接类名引用为 **0 处**；`StatusSelect`/`CommentInput` 直接测试引用为 **0 处**。

#### 选择器耦合完整清单（`test/` 与 `scripts/` grep 原始结果）

```text

=== workspace (28) ===
scripts/e2e-workspace.mjs:78: await page.locator('.multica-workspace').waitFor();
scripts/e2e-workspace.mjs:129: await page.waitForFunction(() => (document.querySelector('.multica-workspace'))?.selectedOptions[0]?.textContent === 'default');
scripts/e2e-workspace.mjs:153: await page.waitForFunction((id) => document.querySelector('.multica-workspace')?.value === id, release.id);
scripts/e2e-workspace.mjs:172: await page.locator('.multica-workspace').selectOption(defaultWorkspace.id);
scripts/e2e-workspace.mjs:173: await page.waitForFunction((id) => document.querySelector('.multica-workspace')?.value === id, defaultWorkspace.id);
scripts/e2e-workspace.mjs:176: await page.waitForFunction((id) => document.querySelector('.multica-workspace')?.value === id, defaultWorkspace.id);
scripts/e2e-workspace.mjs:178: assert.equal(await page.locator('.multica-workspace option').count(), 2);
scripts/visual-check.mjs:403: const select = page.locator('.multica-workspace');
scripts/visual-check.mjs:421: await page.waitForFunction((expected) => document.querySelector('.multica-workspace')?.value === expected, value);
scripts/visual-check.mjs:432: const opener = page.locator('.multica-workspace-controls button');
scripts/visual-check.mjs:447: const element = document.querySelector('.multica-workspace-controls .multica-btn-icon');
scripts/visual-check.mjs:493: const workspaceControls = rectMetrics(rootEl.querySelector('.multica-workspace-controls'));
scripts/visual-check.mjs:494: const workspaceSelect = rectMetrics(rootEl.querySelector('.multica-workspace'));
scripts/visual-check.mjs:495: const workspaceCreateButton = rootEl.querySelector('.multica-workspace-controls button');
scripts/visual-interactions.mjs:439: await modal.locator('#multica-workspace-create-name').fill(`Matrix workspace ${ctx.comboIndex}`);
scripts/visual-interactions.mjs:440: await page.locator('label[for="multica-workspace-create-name"]').click();
scripts/visual-interactions.mjs:441: assert.equal(await page.evaluate(() => document.activeElement?.id), 'multica-workspace-create-name', 'clicking field label focuses input in real Chrome');
test/shell-navigation.test.ts:99: assert.equal((document.querySelector('.multica-workspace') as HTMLSelectElement).value, workspaceB);
test/shell-navigation.test.ts:118: const workspaceSelect = document.querySelector('.multica-workspace') as HTMLSelectElement;
test/workspace-dialog.test.ts:136: if (options.waitForWorkspaces !== false) await waitFor(() => ((document.querySelector('.multica-workspace') as HTMLSelectElement | null)?.options.length ?? 0) > 0, 'workspace list 
test/workspace-dialog.test.ts:158: await waitFor(() => (document.querySelector('.multica-workspace') as HTMLSelectElement).value === created.id, 'new Workspace selected');
test/workspace-dialog.test.ts:217: await waitFor(() => (document.querySelector('.multica-workspace') as HTMLSelectElement).value === created.id, 'retried Workspace selected');
test/workspace-dialog.test.ts:225: await waitFor(() => [...document.querySelectorAll('.multica-workspace option')].some((option) => option.textContent === 'Delta'), 'partially created Workspace remains selectable af
test/workspace-dialog.test.ts:246: assert.deepEqual([...document.querySelectorAll('.multica-workspace option')].map((option) => option.textContent), ['default']);
test/workspace-dialog.test.ts:280: await waitFor(() => (document.querySelector('.multica-workspace') as HTMLSelectElement).value === target.id, 'target Workspace selected');
test/workspace-dialog.test.ts:285: await setValue(document.querySelector('.multica-workspace')!, state.workspaces[0]!.id);
test/workspace-service.test.ts:16: const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-workspace-'));
test/workspace-service.test.ts:68: const stateDir = mkdtempSync(path.join(TMP_ROOT, 'multica-workspace-upgrade-'));

=== language-select (17) ===
scripts/e2e-desktop.mjs:134: await page.locator('.multica-language-select').selectOption('zh-CN');
scripts/e2e-desktop.mjs:165: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-desktop.mjs:180: await page.locator('.multica-language-select').selectOption('zh-CN');
scripts/e2e-host-run.mjs:131: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-host-run.mjs:166: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-inbox-polish.mjs:105: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-issue-execution.mjs:189: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-p8-workflow.mjs:232: await page.locator('.multica-language-select').selectOption(lang);
scripts/visual-check.mjs:347: const select = page.locator('.multica-language-select');
scripts/visual-check.mjs:792: await page.locator('.multica-language-select').selectOption('zh-CN');
scripts/visual-check.mjs:795: await page.locator('.multica-language-select').selectOption('en');
scripts/visual-interactions.mjs:352: await page.locator('.multica-language-select').selectOption(language);
test/inbox-ui.test.ts:167: const languageSelect = document.querySelector('.multica-language-select') as HTMLSelectElement;
test/locale.test.ts:98: const select = document.querySelector('.multica-language-select') as HTMLSelectElement;
test/run-ui.test.ts:225: await waitFor(() => Boolean(dom.window.document.querySelector('.multica-language-select')), 'language select');
test/run-ui.test.ts:226: const select = dom.window.document.querySelector('.multica-language-select') as HTMLSelectElement;
test/workspace-dialog.test.ts:242: await setValue(document.querySelector('.multica-language-select')!, 'zh-CN');

=== select-field (1) ===
test/shared-ui.test.ts:215: assert.equal(document.querySelector('.multica-select-field')?.tagName, 'DIV', 'Select wrapper is a neutral container');

=== status-select (0) ===

=== composer-tools (0) ===

=== getByLabel Title/Description (9) ===
scripts/e2e-host-run.mjs:134: await page.getByLabel('Title', { exact: true }).fill('Run the real Host fixture');
scripts/e2e-host-run.mjs:135: await page.getByLabel('Description', { exact: true }).fill('Dispatch the fake CLI through the actual DSH Host.');
scripts/e2e-issue-execution.mjs:127: await dialog.getByLabel('Title', { exact: true }).fill(title);
scripts/e2e-issue-execution.mjs:128: await dialog.getByLabel('Description', { exact: true }).fill(`${title} description`);
scripts/e2e-issues.mjs:22: await page.getByLabel('Title').fill(title);
scripts/e2e-issues.mjs:23: await page.getByLabel('Description').fill('Initial **Markdown** description.');
scripts/e2e-issues.mjs:78: await page.getByLabel('Title').fill('Disposable E2E issue');
scripts/e2e-team.mjs:144: await page.getByLabel('Title', { exact: true }).fill('Delegate through the real Host bridge');
scripts/e2e-team.mjs:145: await page.getByLabel('Description', { exact: true }).fill('Synthetic leader and member Runs.');

=== label > input / label>input (0) ===

=== selectOption (42) ===
scripts/e2e-desktop.mjs:134: await page.locator('.multica-language-select').selectOption('zh-CN');
scripts/e2e-desktop.mjs:144: await projectSelect.first().selectOption(projectId);
scripts/e2e-desktop.mjs:148: await assigneeSelect.first().selectOption(`agent:${agentId}`);
scripts/e2e-desktop.mjs:165: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-desktop.mjs:180: await page.locator('.multica-language-select').selectOption('zh-CN');
scripts/e2e-host-run.mjs:131: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-host-run.mjs:137: await dialog.locator('select').filter({ has: page.locator('option', { hasText: project.name }) }).first().selectOption(project.id);
scripts/e2e-host-run.mjs:140: await page.locator('.multica-issue-detail select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) }).first().selectOption(`agent:${agentId}`);
scripts/e2e-host-run.mjs:166: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-inbox-polish.mjs:105: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-issue-execution.mjs:129: if (assigned) await dialog.locator('select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) }).first().selectOption(`agent:${agentId}`);
scripts/e2e-issue-execution.mjs:130: if (blockerId) await dialog.getByLabel('Blocked by', { exact: true }).selectOption(blockerId);
scripts/e2e-issue-execution.mjs:131: await dialog.locator('select').filter({ has: page.locator('option', { hasText: 'Fixture project' }) }).first().selectOption(projectId);
scripts/e2e-issue-execution.mjs:189: await page.locator('.multica-language-select').selectOption('en');
scripts/e2e-issue-execution.mjs:219: await page.locator('.multica-issue-detail select').filter({ has: page.locator(`option[value="agent:${agentId}"]`) }).first().selectOption(`agent:${agentId}`);
scripts/e2e-issues.mjs:24: await page.getByLabel('Priority', { exact: true }).selectOption('high');
scripts/e2e-p8-workflow.mjs:232: await page.locator('.multica-language-select').selectOption(lang);
scripts/e2e-p8-workflow.mjs:276: await form.locator(`select[aria-label="${d['team.runtime']}"]`).selectOption(targetRuntime.id);
scripts/e2e-p8-workflow.mjs:298: await effortSelect.selectOption(combo.effort);
scripts/e2e-p8-workflow.mjs:301: await form.locator(`select[aria-label="${d['team.permission']}"]`).selectOption('isolated-autonomous');
scripts/e2e-p8-workflow.mjs:334: if (await projectSelect.count()) await projectSelect.first().selectOption(project.id);
scripts/e2e-p8-workflow.mjs:340: await detailAssignee.first().selectOption(`agent:${agent.id}`);
scripts/e2e-team-polish.mjs:131: await dialog.getByLabel(/^Runtime/).selectOption(runtimeId);
scripts/e2e-team-polish.mjs:133: await dialog.getByLabel('Reasoning effort', { exact: true }).selectOption('high');
scripts/e2e-team-polish.mjs:173: await page.getByLabel(/^Availability/).selectOption('archived');
scripts/e2e-team-polish.mjs:179: await page.getByLabel(/^Availability/).selectOption('active');
scripts/e2e-team-polish.mjs:194: await dialog.getByLabel(/^Leader/).selectOption(leader.id);
scripts/e2e-team-polish.mjs:216: await dialog.getByLabel(/^Leader/).selectOption(reviewer.id);
scripts/e2e-team.mjs:119: await createDialog.getByLabel('Runtime', { exact: true }).selectOption(runtime.id);
scripts/e2e-team.mjs:122: await createDialog.getByLabel('Permission mode', { exact: true }).selectOption('isolated-autonomous');
scripts/e2e-team.mjs:146: await page.getByLabel('Project', { exact: true }).selectOption(project.id);
scripts/e2e-team.mjs:149: await page.getByLabel('Assignee', { exact: true }).selectOption(`squad:${squad.id}`);
scripts/e2e-team.mjs:176: await page.getByLabel('Availability', { exact: true }).selectOption('archived');
scripts/e2e-team.mjs:179: await page.getByLabel('Availability', { exact: true }).selectOption('active');
scripts/e2e-workspace.mjs:172: await page.locator('.multica-workspace').selectOption(defaultWorkspace.id);
scripts/visual-check.mjs:348: if (await select.count()) await select.selectOption(language);
scripts/visual-check.mjs:418: await select.selectOption(value);
scripts/visual-check.mjs:792: await page.locator('.multica-language-select').selectOption('zh-CN');
scripts/visual-check.mjs:795: await page.locator('.multica-language-select').selectOption('en');
scripts/visual-interactions.mjs:26: const [response] = await Promise.all([responseTo(page, 'issue.update'), priority(page).selectOption(value)]);
scripts/visual-interactions.mjs:352: await page.locator('.multica-language-select').selectOption(language);
scripts/visual-interactions.mjs:893: const [response] = await Promise.all([responseTo(page, 'issue.update'), status.selectOption('in_review')]);

=== StatusSelect (0) ===

=== CommentInput (0) ===
```

### 任务 1.2 `Select` DOM/props RED 契约测试（完成，已确认 RED）

- 修改 `test/shared-ui.test.ts`：未改动或删除任何既有测试与断言，在文件末尾新增 3 个独立 `test`（通过新增局部辅助 `renderSelectProbe` 渲染）。
- 新增测试文件：无（无需新增 `manifest.features[].tests` 登记）。
- 实现前实测命令：`node --test test/shared-ui.test.ts` → 退出码 **1**，`pass 6 / fail 3`：
  - 6 个既有测试全部 ✔ 通过（含 `Select does not nest labels...`、`Select links errors...`、`Select hint/error ids...` 等原有断言）。
  - 3 个新增测试全部 ✖ 按预期失败（RED）：
    - `label-less Select renders one field wrapper containing control chevron hint and error (8.372458ms)` → `AssertionError [ERR_ASSERTION]: exactly one select field wrapper exists`
    - `Select separates fieldClassName on wrapper, className on select and renders prefix (7.607625ms)` → `AssertionError [ERR_ASSERTION]: exactly one select field wrapper exists`
    - `Select supports ReactNode labels with htmlFor association and aria on select only (7.90375ms)` → `AssertionError [ERR_ASSERTION]: exactly one select field wrapper exists`

### 任务 1.3 样式层叠与死规则静态 RED 断言（完成，已确认 RED）

- 修改 `test/visual-contract.test.ts`：保留全部既有 4 个测试（含 `componentCss` 无 hex/rgba/`--dsw-alias`、字号/间距禁项等）原样不动，新增 3 个测试：
  1. `Select core rules own appearance, chevron clearance and non-clipping wrapper`（`appearance: none`、`padding: 0 32px 0 12px`、固定 `height` + `min-height: 0`、令牌边框/背景/圆角、wrapper 无 `overflow: hidden`、chevron/prefix `pointer-events: none`、`:has(> select:disabled)` 0.48、错误边框与 option 令牌、无 `role="listbox"` 依赖）。
  2. `Select D-03 cascade order and dead selector cleanup hold`（base → compact → prefix → prefix-compact → narrow/compact 布局 → `@media (pointer: coarse)` 顺序；coarse 44px `height`+`min-height`；旧 12px compact 声明、818 行旧 `select` coarse `min-height`、`> label > select`、`.multica-model-field > select`、`.multica-property-bar > label`、`.multica-inbox-filters select {}`、`.multica-agent-form .multica-form-grid > label` 零残留；所有 `.multica-select*` 规则块颜色仅 `--multica-*`）。
  3. `all business selects go through shared Select (no bare <select> JSX outside Select.tsx)`（递归扫描 `src/` 与 `overlays/` 下全部 `.tsx`，除 `src/client/ui/Select.tsx` 外禁止 `<select` JSX 标签；与任务 3.3 验收一致）。
- 实现前实测命令：`node --test test/visual-contract.test.ts` → 退出码 **1**，`pass 4 / fail 3`：
  - 4 个既有测试全部 ✔ 通过。
  - 3 个新增测试全部 ✖ 按预期失败（RED）：
    - `Select core rules own appearance, chevron clearance and non-clipping wrapper (0.65025ms)` → `AssertionError [ERR_ASSERTION]: exactly one base .multica-select-control > .multica-select rule`
    - `Select D-03 cascade order and dead selector cleanup hold (0.169208ms)` → `AssertionError [ERR_ASSERTION]: exactly one base .multica-select-control > .multica-select rule`
    - `all business selects go through shared Select (no bare <select> JSX outside Select.tsx) (10.502583ms)` → `AssertionError [ERR_ASSERTION]: exactly one base .multica-select-control > .multica-select rule`

### 任务 2.1 `Select.tsx` 改造（完成）

- `Select` 外层恒为 `<div className="multica-field multica-select-field multica-select-field-${density}...">`，内层 `<span className="multica-select-control">` 按序包裹可选 `prefix`（`.multica-select-prefix[aria-hidden="true"]`）、原生 `<select>` 与 `<UiIcon name="chevron-down" size={14} />`；hint/error 改为 `<div>`（`.multica-field-hint`/`.multica-field-error`）直接位于字段包装内。
- `label` 类型放宽为 `ReactNode`（不添加 `required` 星号；`label` 为 `null`/`undefined` 时不渲染 `<label>`）；`className` 合并到 `<select>`，`fieldClassName` 合并到外层 `<div>`；`aria-label`/`aria-invalid`/`aria-describedby` 保留在 `<select>` 上。
- **类型定义实现细节**：React 的 `HTMLAttributes` 自带 RDFa `prefix?: string` 与 `label?: string`，与新增的 `prefix?: ReactNode`、`label?: ReactNode` 冲突（`TS2430`），故 `SelectProps` 由 `interface` 改为 `export type SelectProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, 'label' | 'prefix'> & { ... }`，对外 props 名称与 `Select.tsx` 其余契约完全不变。
- 测试修正（仅修测试脚手架定位基准，不改断言强度）：`renderSelectProbe` 挂载点为 `#host > #root`，外部父容器选择器从 `#host` 修正为 React 挂载点 `#root`（`:scope > div.multica-select-field`）。
- 验证：`npm run typecheck` exit **0**；`node --test test/shared-ui.test.ts` exit **0**（9/9 通过，原 6 + 新 3 全绿）。

### 任务 2.2 `styles.css` 下拉核心样式（完成）

- 从 151 行通用 `input, textarea, select` 块拆出 `select`（border/radius/color/bg 原样补入专属基础块 `.multica-select-control > .multica-select`）；按 D-03 顺序落盘 1–5 专属规则，第 6 条 coarse 规则合并写入既有唯一 `@media (pointer: coarse)` 块末尾（保留 `TEST-25b` 对 `coarse` 切片中 `.multica-btn-icon { width: var(--multica-control-h-touch) }` 的既有断言兼容），从旧 coarse `min-height` 选择器中移除 `select`。
- 实现 `.multica-select-control`（无 `overflow: hidden`）、`.multica-select-control > svg`（right 8px、14×14、`pointer-events: none`，实测预留区 32/28px 内 bbox 满足 chevron.left >= select.right - paddingRight）、`.multica-select-prefix`（默认 left 10px、compact left 8px）、hover、`:has(> select:disabled)` 0.48 统一变淡、`:disabled` `cursor: not-allowed`、`[aria-invalid="true"]` 错误边框、`.multica-select option` 令牌配色。未加 `:active` 缩放与自制 `role="listbox"`。
- 同步清理冲突/死规则：`.multica-workspace` 与 `.multica-language-select` 私有 border/bg/min-height/font-weight/padding/max-width、768/801/803 行旧 `max-width`/`min-width`；顶栏统一 `.multica-header .multica-select`（`--multica-button-border`/`--multica-button-bg`/hover `--multica-button-bg-hover`/400 字重）。
- 提前执行 3.1–3.4 中的死选择器清理以满足本组 `visual-contract.test.ts` 零残留断言（容器替代尺寸规则在 3.1–3.4 完整落地）：`.multica-property-bar > label`（两处）、`.multica-model-field > select`（已先替换为 `.multica-model-field > .multica-select-field`）、旧 `.multica-inbox-filters select` flex 规则（已先替换为 `> .multica-select-field`）、`.multica-agent-form .multica-form-grid > label` 及 `> label > select`（已先替换为 `.multica-field` 对应规则）。
- 1.3 测试断言精确性修正（不放宽阈值）：`/\.multica-select-compact\s*\{/` 会误匹配合法新规则 `.multica-select-control > .multica-select-compact {` 的子串，改为 `ruleBodies(css, '.multica-select-compact').length === 0` 精确匹配独立旧规则（另保留所有 `.multica-select-compact` 规则禁止 12px 字号的断言）。
- **提前收口优先级业务裸 `<select>`**（3.3 的一部分前置，使 1.3「业务 `<select>` 零残留」断言在 2.2 门禁如实转绿）：`issue-detail.tsx` 229 行 `FormField` + 裸 `<select>` 替换为 `<Select label={locale.t("issues.detail.priority")} ... prefix={<PriorityIndicator priority={issue.priority} showLabel={false} />}>`，清理 `FormField` import、`useId` 与 `priorityControlId`（已核实文件内无其他引用）；label 文案即 `"Priority"`/`"优先级"`，accessible name 精确匹配 `priority(page)` 的 `getByRole('combobox', { name: 'Priority', exact: true })`。同步用 `scripts/upstream-core.mjs` 的 `sha256File` 重算该 overlay 的 `overlaySha256`（仅改哈希字段，`upstream/packages/` 零改动）。
- 验证：`node --test test/visual-contract.test.ts test/shared-ui.test.ts test/model-picker.test.ts test/i18n-contract.test.ts` exit **0**（22/22 通过）；`npm run build` exit **0**；`npm run typecheck` exit **0**；`npm run upstream:check` exit **0**（PASS）。

### 任务 2.3 README 公共组件文档（完成）

- `MulticaPlugin/README.md`「通用 UI / Chat 公共组件与复用位置」新增 `Select` 公共契约专条，覆盖原生内核与 chevron 安全区、无 `label` 字段包装与 aria 归属、全部 props（含 `fieldClassName`、`prefix`、`label?: ReactNode` 与原生 `SelectHTMLAttributes` 继承 `className`）、四档高度与字号（桌面 default 32px/14px、compact 28px/14px，narrow/compact 布局 40px/16px，coarse ≥44px）、prefix 左 padding（32/28px）与状态/配色/场景分工；明确 `className` 仍作用于 `<select>` 以保持测试定位兼容。
- 验证：脚本核对 README props 名称与 `Select.tsx` 类型定义一致（`className` 由 `Omit<SelectHTMLAttributes<...>, 'label'|'prefix'>` 继承提供）；`npm run upstream:check` exit **0**（PASS）。

### 任务 3.1 顶栏与 `ModelPicker` 推理档位容器收口（完成）

- `src/client/app/MulticaShell.tsx` 最小增量：Workspace `Select` 加 `fieldClassName="multica-workspace-field"`、语言 `Select` 加 `fieldClassName="multica-language-select-field"`（`className` 继续在 `<select>` 上，未改 props 其他部分）。
- `styles.css`：`.multica-header .multica-workspace-field` 宽屏 `width: 200px; flex: 0 1 200px; max-width: 100%;`，narrow 布局 `width: 150px; flex-basis: 150px`，compact 布局 `width: 116px; flex-basis: 116px`；`.multica-header .multica-language-select-field` 宽屏 `min-width: 108px; max-width: 100%`，narrow/compact 下 `min-width: 116px`（均 ≥104px；用 `width: auto` 按 max-content 展开避免 16px 字号下「跟随 DSH / Follow DSH」被截断）；`.multica-workspace-controls { max-width: 100% }` 允许顶栏自然 wrap。顶栏两下拉共用 2.2 已落盘的 `.multica-header .multica-select`（`--multica-button-border`/`--multica-button-bg`/`--multica-button-bg-hover`/字重 400）。
- `ModelPicker` 推理档位：`.multica-model-field > .multica-select-field { width: 100%; min-width: 0 }` 已在 2.2 替换死规则；其 `<Select>` 为 `default` 档，左 padding 12px（与 `.multica-model-trigger` 的 12px 一致）、14px 右置 `chevron-down`、32px（窄 40px）高，禁用由 wrapper 0.48 统一变淡。
- 验证：`node --test test/shell-navigation.test.ts test/locale.test.ts test/workspace-dialog.test.ts test/model-picker.test.ts test/run-ui.test.ts` exit **0**（16/16 通过，既有 `.multica-workspace`/`.multica-language-select` 查询与 `selectOption` 未改）；`typecheck`、`build` 均 exit **0**。

### 任务 3.2 Issues/Inbox/Agents 过滤收口（完成）

- `inbox-page.tsx`：3 个过滤 `<Select>` `density="compact"` → `density="default"`（`aria-label` 与 `<option>` 完全不变）；`agents-page.tsx`：availability `<Select>` `density="compact"` → `density="default"`；`issue-surface.tsx` 经核对 JSX 无需变更（3 个 `<Select>` 已是 `default`，保留原 `aria-label`/`<option>`）。
- CSS：
  - `.multica-issue-filters` 改 `display: flex; flex-wrap: wrap; align-items: center; gap: var(--multica-space-2)` 并删除 `overflow-x: auto` 与旧 grid 模板（748、770 中 grid 列、809 行全部清理；770 保留 narrow/compact 的 `padding-inline: var(--multica-space-3)`）；搜索 input `flex: 1 1 180px; min-width: 140px; width: auto`，直接子 `.multica-select-field` `flex: 1 1 136px; min-width: 120px; max-width: 200px`；`has-detail` 压缩态只调 `padding-inline: var(--multica-space-2); gap: var(--multica-space-1)` 并允许自然 wrap。
  - `.multica-inbox-filters` 改 `flex-wrap: wrap`、去掉 `overflow-x: auto` 并加 `max-width: 100%`；外层 `.multica-select-field` `flex: 1 1 140px; min-width: 124px; max-width: 200px`；新增 `.multica-inbox-filters button { height/min-height: var(--multica-control-h); font-size: var(--multica-text-sm); padding-inline: var(--multica-space-3) }`（coarse 下被 44px `min-height` 同步抬到 44px）。
  - `.multica-team-list-tools` 加 `align-items: center`，左 `> input { width: 100%; min-width: 0 }`、右 `> .multica-select-field { width: 112px; flex: none }`。
- **定位器/断言同步（等价或更强，原因：外层新增 `.multica-select-field` 包装 `<div>` + Inbox 过滤按批准设计改 `default` 档）**：
  1. `test/inbox-ui.test.ts:103` 前：`.multica-inbox-filterbar > .multica-inbox-filters > select` 数量 === 3 → 后：`.multica-inbox-filterbar > .multica-inbox-filters > .multica-select-field` 数量 === 3 **并新增** `.multica-inbox-filters > .multica-select-field > .multica-select-control > select` 数量 === 3（更强：同时校验包装链完整）。
  2. `test/inbox-ui.test.ts:105` 前：每个 `.multica-inbox-filters select` 含 `multica-select-compact` → 后：每个含 `multica-select-default`（对应任务 3.2 已批准的 `density="default"` 变更，spec 对齐桌面 32px/14px 契约）。
  3. `scripts/visual-check.mjs:532` 前：`querySelectorAll('.multica-inbox-filters > select')` → 后：`querySelectorAll('.multica-inbox-filters > .multica-select-field select')`（同一组 3 个过滤 `<select>` 的等价后代定位器）。
- 同步重算 `inbox-page.tsx`、`agents-page.tsx` 的 `overlaySha256`。
- 验证：`node --test test/issue-execution-ui.test.ts test/inbox-ui.test.ts test/team-ui.test.ts` exit **0**（30/30）；`npm run build`、`npm run typecheck` 均 exit **0**。

### 任务 3.3 属性栏、`StatusSelect`、评论工具与关联候选收口（完成）

- `list-view.tsx` `StatusSelect` 新增可选 `density = 'compact'` 与 `label?: string`：未传 `label` 时外层改为 `<div className="multica-status-select">`（避免 div-in-span），保留外侧 `<StatusGlyph>` 与 `aria-label`（`Status + identifier`），内部 `<Select density={density}>`（表格行仍精确 28px/14px）；传 `label` 时直接返回 `<Select label={label} density={density} prefix={<StatusGlyph status={issue.status} />}>`（不传额外 `aria-label`，accessible name 精确等于文字 label），不渲染游离外侧 glyph。
- `issue-detail.tsx` 属性栏状态改为 `<StatusSelect ... density="default" label={locale.t("issues.table.status")} />`；优先级裸 `<select>` 已在 2.2 迁移为 `<Select label={locale.t("issues.detail.priority")} prefix={<PriorityIndicator ... showLabel={false} />}>`（图标仅在 `prefix` 出现一次，不再与 label 重复文字）；负责人/项目 `Select` 保持不变。属性栏 4 项全部为 `.multica-field.multica-select-field-default` 同构「文字 label + 下拉框」直接子项。
- `comment-input.tsx` mention `<Select>` 加 `density="compact"`（其余 props/回调不变）；`.multica-composer-tools` 加 `align-items: center; flex-wrap: wrap`，外层 mention 宽 `160px`（`flex: 0 1 160px`），右侧预览按钮 `height/min-height: var(--multica-control-h-sm)`（28px）、`font-size: var(--multica-text-sm)`，narrow/compact 布局同步为 `var(--multica-control-h)`（40px）与 `var(--multica-text-base)`（16px），coarse 下由全局 44px `min-height` 抬至 44px 与下拉一致。
- 清理 `.multica-add-relation select` 冗余规则与旧 `.multica-status-select select` `min-height` 规则（改为 wrapper 宽度协同规则，28px 高度完全由 `height` 保证）；`.multica-relation-candidate > input` 左 padding 统一 12px，`.multica-relation-candidate > .multica-select-field` `width: 100%; min-width: 0`；`.multica-property-bar > label` 死规则已在 2.2 清除。
- 静态脚本实测：业务 `<select>` JSX 标签数（`src/` + `overlays/` 除 `src/client/ui/Select.tsx`）= **0**；`<Select>` JSX 标签共 25 处（原 23 + 属性栏优先级 1 + `StatusSelect` 的 `label` 分支 1），全部单选经共享 `Select` 出口。
- 验证：`node --test test/issue-execution-ui.test.ts test/team-ui.test.ts test/inbox-ui.test.ts test/shared-ui.test.ts test/visual-contract.test.ts` exit **0**（46/46）；`typecheck`、`build`、`upstream:check` 均 exit **0**；3 个改动 overlay 哈希已同步。

### 任务 3.4 创建任务、Agent 与 Squad 表单收口（完成）

- `create-issue-dialog.tsx`：95–96 行裸 `<label><input>` / `<label><textarea>` 迁移为既有 `TextField` / `TextAreaField`（`import { TextAreaField, TextField } from '@multica/dsh/ui/TextField'`），`label`、`value`、`placeholder`、`rows={5}`、`onChange` 原样保留，`htmlFor` 关联使 `getByLabel('Title')`/`getByLabel('Description')` 精确命中。
- 表单分行：Project `<Select>` 移入核心属性网格 `.multica-create-core-fields`（`grid-template-columns` 调整为 `repeat(4, minmax(0, 1fr))`：桌面 680px 弹窗内 4 列各约 150px，放 Status/Priority/AssignTo/Project 四个同构单选字段）；两个 `IssueRelationSelect` 单独放入 `<div className="multica-form-grid multica-relation-fields">`（保留 `.multica-form-grid` 类，已被 782 行 narrow/compact `.multica-form-grid` 单列规则覆盖；未改动 782 原选择器写法，因为 `TEST-25b`（`visual-contract.test.ts:50`）硬断言锚点字符串 `.multica-plugin[data-layout="narrow"] .multica-form-grid`）。单字段 Select 不再与三层组合字段混排同一 grid。
- 标签间距：`.multica-form label` 收窄为 `.multica-form .multica-checkbox, .multica-form .multica-checkbox-label, .multica-form .multica-label-field > label`（`inline-flex`、`gap: var(--multica-space-2)`），移除对所有字段 label 的 `display: grid; gap: 8px` 覆盖；所有 `.multica-field`（FormField 与 Select 包装）label 到控件间距统一 `var(--multica-space-1)` = **4px**、label `display: inline-flex`。
- Agent/表单网格：2.2 已将 `.multica-agent-form .multica-form-grid > label` 与 `> label > select` 死规则替换为 `.multica-field` 规则（`gap: var(--multica-space-1)`）；3.4 去掉该容器 input 规则里的 `font-size` 覆盖使 compact 16px 输入规则正常生效，并新增 `.multica-form`/`.multica-agent-form` 的 `.multica-form-grid` 内文本输入 `padding-inline-start: 12px` 与无 prefix 的 `default` Select `padding-inline-start: 12px`（用 `:not(.multica-select-control-has-prefix)` 保证 prefix 的 32/28px 不被覆盖），对齐 `ModelPicker`/`MultiSelect` 触发器左边缘 12px。无需修改任何 `label > input` 测试断言（1.1 已核实为 0 处）。
- 验证：指定 6 个测试文件 + `inbox-ui`/`shared-ui`/`visual-contract`/`i18n-contract` 共 10 个文件 `node --test` exit **0**（60/60 通过）；`npm run typecheck` exit **0**；`npm run build` exit **0**；`create-issue-dialog.tsx` 哈希已同步。

### 任务 3.5 `upstream/manifest.json` 与文件/测试登记核对（完成）

- 使用 `scripts/upstream-core.mjs` 的 `sha256File` 对所有 `mode === 'overlay'` 条目重算并仅更新发生变化的 `overlaySha256` 字段；本次 change 共修改 6 个 overlay 文件（`issue-detail.tsx`、`inbox-page.tsx`、`agents-page.tsx`、`list-view.tsx`、`comment-input.tsx`、`create-issue-dialog.tsx`，其中 `issue-detail.tsx` 分 2.2/3.3 两次修改），3.5 最终复核剩余哈希差异为 **0**。
- 文件与测试登记：本 change **未新建任何源码或测试文件**（复用既有 `Select.tsx`、`styles.css`、既有测试文件与既有脚本），按约定不添加空登记；`Select.tsx` 本就在 `clientSupportFiles` 中，`upstream:check` 对 `clientSupportFiles`、`features[].tests`、`entries` 的校验全部通过。
- 验证：`npm run upstream:check` exit **0**（`Multica upstream PASS`，`features=27 mappings=138 planned=0`）；仓库根 `git diff --stat -- MulticaPlugin/upstream/packages thirdparty` 输出为空（0 行），上游源码镜像与第三方留档零改动。

## 4. 真实 Chrome Select 专项矩阵与交互回归

### 任务 4.1 `polish-select-controls-matrix`（完成）

- 默认执行位置：`scripts/visual-interactions.mjs` 导出 `interactionChecks` 新增 `'polish-select-controls-matrix'`（`kind: 'issue-list'`，默认随 `Object.keys(interactionChecks)` 在 `npm run test:e2e:workbench` 中执行），交互检查总数由 36 → **37**；复用现有 harness route mock（`matrixT`/`expectMatrix`/`applyCombination`/`openFixtureIssue`/`selectTeamTab`/`ensureTeamListVisible`），未新增外部测试依赖或测试文件。
- 覆盖范围（同一 page 遍历 `light/dark × zh-CN/en × 375/520/640/900/1280px` 共 **20 组合**，每组合 7 个审计点，共 **140 次** `selectAuditInPage` 全量计算样式审计）：
  - 顶栏（Workspace/语言下拉 borderColor/backgroundColor/fontWeight/borderRadius 完全一致、语言 option value 与顺序 `['followDSH','zh-CN','en']` 不随语言切换改变、与同组按钮同行高度/中心差 ≤1px）；
  - Issues 过滤列表态（无 detail）与 `.has-detail` 详情态；≥900px 非详情态验证表格渲染且行内 compact `StatusSelect` 高度 28±1px/14px；
  - Inbox 过滤（先激活类型过滤使「清除筛选」按钮出现，验证清除按钮与下拉同高/同中心、过滤容器无 `overflow-x: auto/scroll` 且下拉 bbox 均在容器与视口内）；
  - Agents 侧栏工具（搜索 input + 可用性 `default` 下拉，外层宽 `112±1px`、同行高度差 ≤1px、宽/medium 与 compact 布局下与 input 字号一致）；
  - Issue 详情属性栏（4 个直接子 `.multica-select-field`、4 个 `<select>`、无游离 `.multica-status-select`、4 个可见文字 label、状态/优先级 `prefix` 为无文本纯图标、每行 label 顶边差 ≤1px、同排 select 顶边差 ≤1px、全部 select 高度差 ≤1px）与评论 mention 工具（`compact` 档 + 预览按钮高度一致、`.multica-composer-tools` `align-items: center`）及 `.multica-add-relation` 的 `IssueRelationSelect`（label 间距 4±1px）；
  - 新建任务 Modal（`TextField`/`TextAreaField` 的 `getByLabel('Title'/'Description' 或对应中文)` 命中、核心 4 Select + 2 个关联组合 Select 的 label 间距/字号/文字左 inset 对齐、selectOption 改值且 Modal 内焦点不逃逸）；
  - Agent 创建 Modal（Runtime `Select`、ModelPicker 触发器、执行分组字段；**禁用推理档位 `Select`** 验证控制容器计算透明度 `0.48±0.02`、select/chevron 自身 opacity 1、左 padding 与上方触发器相等、`disabledEffortChecked === true` 非空断言；18 步键盘 Tab 焦点不逃逸 Modal 且焦点落在 Select 上）；
  - Squad 新建 Modal（Leader `Select` 与 Name `TextField` 的 label 间距/左 inset 一致，Leader 高度与 `MultiSelect` 触发器高度差 ≤1px）。
- 通用断言（所有可见 Select）：`appearance === 'none'`、`textOverflow === 'ellipsis'`、向下 chevron path `m5 7.5 5 5 5-5` 且 `chevron.left >= select.right - paddingRight`、`chevron.right <= select.right - 4`、垂直居中差 ≤1px、`pointer-events: none`；prefix 图标右边缘不超过文字左起点；除 `Select.tsx` 内部外业务裸 `<select>` 为 0（所有 `<select>` 均在 `.multica-select-control` 内且有 `multica-select` 类）；无嵌套 `label label`；显式 `label[for]` 关联有效；可访问名称非空；文字对比 ≥4.5、chevron 对比 ≥3、`<option>` 前景/背景对比 ≥4.5；禁用 wrapper 透明度 0.48±0.02 且 `cursor: not-allowed`；`document.documentElement.scrollWidth <= window.innerWidth + 1`。键盘 Tab 实测 `:focus-visible` 匹配、outline 宽度 ≥2px、outline 与相邻背景对比 ≥3:1、包装容器无 `overflow: hidden` 裁环。
- 原生交互实测：过滤下拉 Tab 聚焦后 `ArrowDown` 与 `selectOption` 改变值均未挂载任何自制 `role="listbox"` DOM（页面 listbox 数量前后不变），原生 `Escape` 不误开 Modal；Modal 内键盘 Tab 焦点始终保持在 Modal/owned portal 内，`Escape` 正常关闭栈顶 Modal（结束后 `.multica-modal` 计数为 0）。全程 `state.pageErrors` 为空（`runVisualCheck` 自动断言）。
- **截图留证（4 张代表组合全部显式保存并校验非空，位于 `MulticaPlugin/.cache/e2e/visual/`）**：
  - `select-controls-light-zh-CN-1280.png`（131,514 字节）
  - `select-controls-dark-zh-CN-1280.png`（127,620 字节）
  - `select-controls-light-en-900.png`（118,392 字节）
  - `select-controls-light-zh-CN-375.png`（55,444 字节）
  已用图像查看工具目视复核 1280 浅/深与 375 三张：属性栏四项文字 label 与框顶对齐、图标不重复文字、chevron 与文字不重叠、顶栏下拉与按钮同排一致。
- **粗指针专项（独立 context）**：`browser.newContext({ storageState: await page.context().storageState(), viewport: { width: 375, height: 900 }, hasTouch: true, isMobile: true, serviceWorkers: 'block' })`（携带 `storageState` 是为了继承 harness Host 登录 token 的 cookie/localStorage——新 context 默认隔离无认证会落到「连接到此 Host」登录页）。断言 `matchMedia('(pointer: coarse)').matches === true`，遍历 Issues 列表、Inbox 激活过滤、Agents 侧栏、Issue 详情共 **4 个粗指针场景** 及各同行工具条：所有可见 Select 计算高度 **≥44px（实测 44px）**，同排按钮/输入/下拉高度差 ≤1px；context 在 `finally` 关闭并返回 `coarseContextClosed: true`（粗指针页面无 `pageErrors`）。
- **实施过程中通过矩阵发现并修复的真实样式/层叠问题**（非改测试放宽，而是修产品 CSS 或补强测试稳健性）：
  1. **深色 `--multica-focus` fallback 对比度不足**：原 fallback 固定 `--multica-green-600`（`#0b7a5c`），在宿主未提供 `--dsw-alias-interactive-border-focus` 时深色 header `rgb(35,35,36)` 上焦点环对比度实测 **2.956:1**（<3:1）。在 `styles.css` 深色令牌块中将 `--multica-focus` 设为 `var(--dsw-alias-interactive-border-focus, var(--multica-mint-400))`（保留宿主 alias 优先，深色 fallback 改亮色薄荷 `#5ef2c0`），深色 header/surface/popover 上对比度提升至 **11.2–13.0:1**，浅色不变。
  2. **评论预览按钮窄布局 `min-height` 压过 coarse 44px**：`.multica-plugin:is([data-layout="narrow"], [data-layout="compact"]) .multica-composer-tools > button` 特异性 (0,3,1) 高于通用 coarse `.multica-plugin button` (0,1,1)，导致粗指针窄布局预览按钮高 40px 而提及 Select 高 44px。在 `@media (pointer: coarse)` 内追加并列 coarse 专属 `.multica-composer-tools > button` 规则（含基础与 narrow/compact 两条选择器，`height`/`min-height` 均为 `--multica-control-h-touch`），粗指针下两者均精确 **44px**（矩阵验证通过）。
  3. **`.multica-add-relation` 按钮默认 stretch 被拉高至候选字段总高（约 90px）**：给容器加 `align-items: flex-end`，给 `> button` 明确 `height/min-height: var(--multica-control-h)`（与下拉档位一致），compact 纵向排列时补 `align-items: stretch` 保持全宽。
  4. **测试采样与 harness 基建稳健性**（不放宽任何业务阈值）：
     - 视口改变引发布局移动使鼠标下悬停态切换，120ms `background-color` 过渡中采样到中间色导致顶栏两下拉瞬时背景不同；新增 `settleSelectStyles(page)`（移开鼠标至无控件角落、`getAnimations().length === 0` 且非 `:hover`、连续两帧样式快照一致后才测量），产品保留平滑 hover 过渡。
     - `startHarness.stop()` 原 `await managed.done` 等待子进程 stdio `close`：若测试失败提前退出时 crashpad/GoogleUpdate 继承了 DSH stderr 管道写端，会造成 `close` 永不触发而挂起数分钟；给 `managed.done`、`browser.close()`、`harness.stop()` 加上有界超时竞速（仅清理兜底，断言与报告均照常写出）。
     - 新增 `visual-check.mjs` 导出 `openMockedContextPage(context, serverUrl, options)`（复用 `fixtureState`/`mockApi`/`openMultica`），专门处理移动抽屉下 `button[aria-label="Multica"]` 在 `aria-hidden` 祖先内导致 `getByRole` 默认不匹配的问题（改用 CSS 属性选择器 + DOM `.click()`，并保证根容器铺满视口宽度）；原有 `openPageFor` 与所有既有断言未改动。
- 验证命令与结果：`node scripts/visual-check.mjs --interactions polish-select-controls-matrix` → 退出码 **0**；`.cache/e2e/visual/visual-interactions.json` `ok: true`、`failures: []`、`interactionResults` 中该项 `ok: true`（mtime `2026-12-27T00:03:54.670Z`），证据摘要：`combinations: 20, totalSelectAudits: 140, minTextContrast: 15.03, minChevronContrast: 5.8, minOptionContrast: 15.03, coarseScenesChecked: 4, coarseContextClosed: true`。4 张代表截图均存在且 >55KB。另 `node --test test/visual-contract.test.ts` 通过（exit 0）。

### 任务 4.2 全量 `npm run test:e2e:workbench`（完成）

- 命令：在 `MulticaPlugin/` 执行 `npm run test:e2e:workbench`（含既有全部交互检查、`polish-complete-matrix` 与本 change 新增的 `polish-select-controls-matrix`）→ 退出码 **0**（后台完整运行耗时约 5m20s）。
- 报告 `.cache/e2e/visual/visual-interactions.json`（mtime `2026-12-27T00:09:27.936Z`）：`ok: true`、`failures: []`，`interactionResults` 共 **37 项**且 `allOk: true`（37/37 `ok: true`，无失败项名称）。
- 既有 `polish-complete-matrix`：`scenarioRuns: 160`（20 组合 × 8 场景）、`minContrast: 5.17` 保持通过；其余 36 项既有交互检查全部原样通过，**未删改或放宽任何既有交互断言**（3.2 已记录的 `visual-check.mjs` `inboxFilterSelects` 等价定位器更新仅用于非交互 `measurePage` 指标，交互断言零改动）。

## 5. 全量门禁、发版核对与边界复核

### 任务 5.1 全量构建、静态检查与单测门禁（完成）

- 在 `MulticaPlugin/` 串行实测：
  - `npm run build` → 退出码 **0**（`Built Host, Client, contracts, domain, and runtime-protocol.`）。
  - `npm run verify` → 退出码 **0**（内部依次通过 `tsc --noEmit`、`upstream-check.mjs`（`Multica upstream PASS`）、`build.mjs --check`、`check-bundle.mjs` 以及全部 `node --test test/*.test.ts`）。单测汇总：`tests 359 / pass 359 / fail 0 / skipped 0`（基线 353 + 本 change 新增 6 个测试（`shared-ui` 3 个、`visual-contract` 3 个）= 359，精确吻合）。完整日志 `/tmp/select-5.1-verify.log`。
  - `npm run upstream:check` → 退出码 **0**（`Multica upstream PASS`，`baseline=424f961ff6a134ef031f9fdf62e6206bfdcd28db candidate=424f961ff6a134ef031f9fdf62e6206bfdcd28db`，`features=27 mappings=138 planned=0`）。

### 任务 5.2 Select 相关真实 e2e 回归（完成）

- 在 `MulticaPlugin/` 严格串行依次执行四条命令（总墙钟 47s，记录开始时间 epoch 至 `/tmp/select-5.2-start.txt`）：
  1. `npm run test:e2e:team-polish` → 退出码 **0**，日志 `/tmp/select-5.2-team-polish.log` 末行含 `Multica real DSH Team polish E2E passed`。
  2. `npm run test:e2e:team` → 退出码 **0**，日志 `/tmp/select-5.2-team.log` 含 `Multica real DSH Team E2E passed`。
  3. `npm run test:e2e:inbox-polish` → 退出码 **0**，日志 `/tmp/select-5.2-inbox-polish.log` 含 `Multica real DSH Inbox polish E2E passed`。
  4. `npm run test:e2e:issue-execution` → 退出码 **0**，日志 `/tmp/select-5.2-issue-execution.log` 含 `Multica real DSH Issue execution E2E passed`。
- 诚实记录一个 shell 重定向怪癖：本次 bash 后台串联执行时，`echo "inbox-polish=$?" >> /tmp/select-5.2-exits.txt` 的输出意外出现在 `/tmp/select-5.2-inbox-polish.log` 末尾（`exits.txt` 只有另外 3 行）。未凭该汇总文件放行，而是改用独立 Node 校验脚本对四条链路逐一核验四项硬条件，全部通过：
  - 每份日志含 `E2E passed` 通过标记；
  - 对应结果 JSON 全部存在、`ok === true` 且 `errors: []`；
  - 四份结果 JSON mtime 均 >= 本轮开始时间且严格递增（证明为本次顺序新产出，非旧文件残留）：
    - `.cache/e2e/team-polish-result.json`：`2026-12-27T00:11:01.440Z`
    - `.cache/e2e/team-result.json`：`2026-12-27T00:11:14.684Z`
    - `.cache/e2e/inbox-polish-result.json`：`2026-12-27T00:11:30.484Z`
    - `.cache/e2e/issue-execution-result.json`：`2026-12-27T00:11:40.152Z`
  - 四个对应 `*-failure.txt` 均不存在本轮新写入（mtime < 本轮开始时间或文件不存在）。
- 本组未修改任何 e2e 脚本选择器或业务断言（四项 Select 相关链路在共享 `<Select>` 包装改造后原生 `selectOption`/`getByLabel` 全部直接通过）。

### 任务 5.3 版本、lockfile、README 与发布物核对（完成）

- 版本决策依据 1.1 基线：工作区所有前序 change 改动均未 commit，本 change 与尚未提交的 `0.9.0` **同批交付** → 按任务 5.3 规则**保持 `0.9.0`**（不重复 bump 到 0.9.1），并已在 `MulticaPlugin/README.md` 的「0.9.0 版本说明」新增一条「下拉选择（`Select`）全站收口」说明（README 第 10 行）；README 第 3 行当前版本保持 `0.9.0`。
- 三处版本一致：`package.json` `version`、`package-lock.json` `version`、`package-lock.json` `packages[""].version` 均为 **`0.9.0`**；`package-lock.json` 的 diff 仅两处 `0.8.0`→`0.9.0`（前序 bump），无任何依赖版本漂移（未执行 `npm install`）；`package.json` diff 仅有前序的 `0.9.0` bump 与 `test:e2e:chat` 脚本，`dependencies`/`devDependencies`/`peerDependencies`/`engines` 零改动。
- `docs/dsh-market-submission.md` 与仓库根 `README.md`：经 `grep -ni multica` 核对两文件均无 Multica 包名或版本号引用，`git diff` 也为空 → 按「无则记已核对」记录，无需同步；这两文件 diff 保持为空。
- 仓库根执行 AGENTS.md 4.1 原版 node 扫描脚本（exit **0**）输出：
  - `MulticaPlugin	dsh-multica-plugin	package=0.9.0	lock=0.9.0	lockRoot=0.9.0	engines.dsh=>=0.3.0-rc.5 <0.4.0-0`
  - `MyCreatorPlugin	dsh-mycreator-plugin	package=0.16.0	lock=0.16.0	lockRoot=0.16.0	engines.dsh=>=0.2.0-0 <0.4.0-0`（未变）
  - `Star500Plugin	dsh-star500-plugin	package=0.4.0	lock=0.4.0	lockRoot=0.4.0	engines.dsh=>=0.2.0-0 <0.4.0-0`（未变）
- 仓库根 `git diff -- '*/package.json' '*/package-lock.json' docs/dsh-market-submission.md README.md` 已执行并检查：仅 `MulticaPlugin` 的 0.9.0 与 `test:e2e:chat` 前序改动，无 MyCreator/Star500 版本变动，无发布文档错漏。
- `npm pack --dry-run --json`（exit **0**）：因 `prepare` 自动重跑 `npm run build`，stdout 首行是构建日志（已从 JSON 数组起始处解析，exit **0**），pack 包名 `dsh-multica-plugin-0.9.0.tgz`、`version: 0.9.0`、`totalFiles: 23`：包含 `lib/client.js`、`lib/index.js`、`locale/zh-CN.json`、`locale/en.json`、`upstream/manifest.json`、`cordis.patch.yml`、`README.md`（`missing: []`）；`suspicious: []`（无 `.cache`/`.log`/`.tmp`/`failure.txt`/`.env` 临时文件混入）；磁盘 `MulticaPlugin/` 与仓库根均无 `.tgz` 残留（`tgzOnDisk: []`, `rootTgz: []`）。
- 在 `MulticaPlugin/` 复跑 `npm run verify` → 退出码 **0**（typecheck、`upstream:check` PASS、`check:build`、`check:bundle` 与全部单测均过，`tests 359 / pass 359 / fail 0`）。完整日志 `/tmp/select-5.3-verify.log`。

### 任务 5.4 仓库边界与 OpenSpec 最终 strict 复核（完成）

- 仓库根 `git status --short` 已检查：改动集中在 `MulticaPlugin/`（前端组件、`styles.css`、6 个本 change overlay、测试与 `scripts/visual-check.mjs`/`visual-interactions.mjs`、重建 `lib/`、README、`upstream/manifest.json` 的 `overlaySha256`）与 OpenSpec/AGENTS.md 及前序未提交 `polish-multica-ui-and-agent-chat` 改动；未 commit、未 archive。
- 受保护边界 `git diff --stat` 与 `git status --short` 均为空（修改与未跟踪文件都为 0）：
  - `thirdparty/`
  - `MulticaPlugin/upstream/packages/`（上游源码镜像）
  - `docs/how-to-build-a-dsh-plugin.md`
  - 仓库根 `upstream` 路径（按任务惯例一并核对）
- `package.json` 的 `dependencies`、`peerDependencies`、`devDependencies`、`engines` 与 `HEAD` 逐项 JSON 比较全部相等（`true`）；`MulticaPlugin/cordis.patch.yml` diff 为空。
- 模型工具面不变：4 个 `defineTool` 源文件（`src/host/tools/inbox-team.ts`、`open.ts`、`run.ts`、`workspace-issue.ts`）`git diff --stat` 均为空，`multica_*` 工具名称、参数 schema 与 action 枚举零改动；Host HTTP action 签名与后端接口未在本 change 修改。
- OpenSpec CLI（`~/.local/bin/openspec` 2.2.0，context 指向本仓库）：
  - `openspec validate polish-multica-select-controls --strict` → exit **0**（`Change 'polish-multica-select-controls' is valid`）。
  - 17 个任务全部 `- [x]` 后执行 `openspec instructions apply --change polish-multica-select-controls --json` → `progress.total: 17, complete: 17, remaining: 0`（断言脚本 exit 0）。
  - 全仓 `openspec validate --all --strict` 通过（exit 0）。
- 补充说明：`implementation-log.md` 中 1.2 曾记录 RED 阶段基线测试数（353），最终全量为 359（353 + 6 个新增契约测试），无删除或弱化既有测试。真实外部模型 smoke 不属于本纯前端样式 change 范围，按仓库规则如需真实外部模型验收仍标 `not-tested`（本 change 使用真实 Chrome + 真实 DSH harness 与 fake bridge 完成了全部界面、键盘、选择与 e2e 链路验收）。
