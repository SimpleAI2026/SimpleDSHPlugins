# Design

## Context

本设计基于 `MyCreatorPlugin` 当前实现与已批准的 OpenSpec 约束，动机见 `proposal.md`。影响方案的事实如下：

- **设置弹窗**（`src/client/features/channels/SettingsDialog.tsx`）：外观区复选框只有 `.mc-toggle-row input { accent-color: ... }`；保存时把全部预置写成渠道，仅当前预设 `enabled: true`；图片/视频默认模型下拉从「服务商」配置区当前预设取模型，并用同一个 `preset.id` 写入 `imageChannelId` / `videoChannelId`。
- **Host 可用性**（`src/host/config/store.ts`、`src/host/channels/registry.ts`）：`enabledChannels()` 同时要求 `enabled && apiKey && baseUrl`；模型目录只读启用渠道；`channelForModel` 与 `requireChannel` 也检查 `enabled`；`saveConfig` 按渠道 `id` 沿用留空密钥并校验默认模型/渠道/类型。
- **探测与配置**（`src/host/routes/api.ts`、`src/host/types.ts`）：`action: 'probe'` 直接调用 `media.probeConnection`，当前不写配置；渠道类型与 schema 没有连接验证字段。按用户确认，本 change 允许探测成功记录布尔验证状态，但仍不得保存新密钥输入、默认模型或生成缓存。
- **模型选择器**（`src/client/features/media/MediaStudio.tsx`、`src/client/ui/JimengSelect.tsx`）：模型选项按 `channelName || channelId || 'Default'` 生成 `header: true` 项，但 `JimengSelect` 只把标题渲染成不可交互的 `.mc-popover-head`；可选项只来自 `!header && !disabled`，因此没有折叠状态。
- **键盘契约**：`JimengSelect` 既有契约要求 `Tab` 关闭弹层并让焦点自然离开，方向键在可选项间移动并用 `aria-activedescendant` 关联；本 change 必须保留该契约。
- **i18n**（`src/client/i18n.ts`）：`ZH` / `EN` 当前键集合一致，但 `t()` 在当前词典缺失时回退 `ZH`；比例选项直接显示枚举原值；时长标签写成 `${sec}s`；模型分组兜底为 `Default`；英文词典中若干小说工作区文案含真实中文目录名（属于数据值）。
- **发布形态**：插件仍位于 `MyCreatorPlugin/`，`package.json` 的 `dsh.bundle.patch` 指向 `cordis.patch.yml`；Host 入口为 `lib/index.js`，Client 入口为 `lib/client.js`，样式经 esbuild `text` loader 内嵌，全部由 `npm run build` 生成。本次不新增依赖、不新增 bundle、不引入 DSH 文档之外的 API。

## Goals / Non-Goals

**Goals:**

- 让外观复选框在浅色/深色主题下都使用 MyCreator 语义令牌呈现，不再出现浏览器默认黑色。
- 让通过连接测试的预置服务商成为默认模型卡片的可切换 Tab，并保证切换、保存、接口绑定与验证状态一致。
- 让所有已配置预置服务商在设置保存和历史配置加载后都保持可用，从而进入媒体模型目录。
- 连接测试成功持久化布尔验证状态；未保存的新密钥测试成功只在当前会话内临时入选，保存后持久化；失败不撤销既有验证。
- 在图片/视频模型选择器中按服务商分组、默认展开、可折叠、搜索自动展开，并保留复合值与键盘可访问性。
- 收敛所涉路径的中英文文案，保证词典完整、缺失键安全、`adaptive` 正确本地化。

**Non-Goals:**

- 不持久化探测失败原因、发现模型清单、测试时间或历史记录，只持久化布尔 `verified` 状态；失败不写入，也不撤销既有验证。
- 不把图片默认与视频默认拆成独立服务商 Tab，也不新增跨服务商默认模型混选交互。
- 不改媒体生成、任务轮询、取消、Host 审批与落盘流程；不改变工具面、路由 action 名或渠道配置 schema，验证状态使用独立持久化记录。
- 不改 `mycreator-select-reliability` 已规定的定位、裁剪、值域、弹层滚动和 `Tab` 关闭契约。
- 不重构主题令牌体系，不新增组件库或 i18n 运行时，不改 `thirdparty/`、`docs/how-to-build-a-dsh-plugin.md` 与 `docs/api/`。

## Decisions

### D1 外观复选框用现有语义令牌自绘

- 复用现有 `--mc-input-bg`、`--mc-input-border`、`--mc-control-focus`、`--mc-on-accent`、`--mc-focus` 等令牌，在 `style.css` 为 `.mc-toggle-row input[type="checkbox"]` 增加 `appearance: none` / `-webkit-appearance: none` 的自绘样式，分别覆盖未选中、选中、悬停、`focus-visible` 与禁用态。
- 勾选标记使用与主题强调色对比的图形（纯 CSS 或内联 SVG/mask），不写死黑色或白色；主题相关属性禁止写死颜色，遵循 `mycreator-theme-appearance` 既有约束。
- 保持原生 `<input type="checkbox">` 与现有 `aria-label`、标签关联、Space 切换和无障碍语义，避免为了样式替换可交互元素。
- **替代方案**：继续只依赖 `accent-color`（当前实现已观察到默认黑色绘制）；引入第三方复选组件（增加依赖且与现有主题令牌链重复）。

### D2 渠道可用性与连接验证状态

- **媒体目录可用性**：保存密钥的预置服务商仍是模型目录的可用渠道。在 `normalizeConfig` 中修复历史数据：对 `id` 属于 `listProviderPresets()` 且同时具备非空 `apiKey` 与 `baseUrl` 的预置渠道，归一化后令 `enabled = true`；自定义与遗留 `mote` 渠道仍按原 `enabled` 处理。设置保存时预置渠道的 `enabled` 由「已有密钥或本次输入密钥」决定，其他渠道保留当前 `enabled`，不再统一写成 `false`。`enabledChannels()`、`channelForModel()` 与 `requireChannel()` 无需分叉逻辑即可看到全部已配置预置服务商。
- **独立验证存储**：新增 Host 侧连接验证存储（例如 `stateDir/verified.json`，权限 0600），只保存已验证渠道 id 的集合；提供 `isVerified(id)`、`mark(id)`、`prune(eligibleIds)`。验证存储不包含密钥、默认绑定或探测结果，不修改渠道配置 schema。`createConfigStore` 负责创建该存储，`channels()` 根据当前渠道（必须有 API Key）与验证存储返回 `verified` 布尔值（缺省 `false`），真实密钥仍不下发。
- **探测成功的写入边界**：`action: 'probe'` 成功后，若使用 Host 已保存密钥（请求未带新 `apiKey`，或带的值与已保存密钥一致），调用验证存储的 `mark(channelId)` 并返回刷新后的渠道状态。使用不同新密钥探测成功时不写入 Host，只交回 Client 做会话内状态；探测失败不写入，不撤销已有验证。探测仍不写渠道配置、默认模型、`clientCache` / `modelCache` / 任务存储，也不把环境变量注入的密钥落盘。
- **设置保存**：Client 在配置补丁的顶层携带 `verifiedChannels` 提示（当前 Host 状态已验证集合与本次新密钥测试成功渠道的并集）；Host 在渠道配置保存成功后标记这些渠道（仅限最终存在且有 API Key 的渠道），并按最终渠道集合清理已删除或没有 API Key 的验证记录。密钥留空沿用、默认模型校验与配置 schema 保持不变；验证状态对同一渠道是粘性的，后续探测失败不撤销。
- **与旧契约的边界**：既有 `polish-mycreator-ui-theme-channels` 的「探测 MUST NOT 修改配置或默认模型」继续成立：本 change 只增加独立的连接验证记录文件，不写渠道配置文件。`verified` 是派生自验证存储的 Host 状态字段，不是渠道配置字段。
- **替代方案**：把 `verified` 写入 `ChannelConfig` / `ChannelSchema`（会改变配置 schema，并可能在探测时把环境注入密钥一并写回配置，风险更高）；把验证状态记入浏览器 localStorage（跨 Host/客户端不同步，卸载或换会话丢失）。本 change 选择独立验证文件，保证单一事实来源且不触碰配置与密钥。

### D3 默认模型卡片以已验证服务商 Tab 驱动

- 数据派生：从 `state.channels` 取 `verified === true` 的预置渠道 id，加上当前设置会话内「新密钥测试成功」的临时预设 id，与 `state.providerPresets` 按预设顺序求交集，得到 `verifiedPresets`。未验证服务商不进入 Tab；遗留自定义/`mote` 渠道不进入此 Tab 列表。
- 会话临时资格：本地状态记录当前会话已测试成功的新密钥预设；连接测试成功时先让 Tab 立即出现。修改该密钥、切换服务商或关闭弹窗时清除尚未保存的临时资格；保存成功且 Host 返回渠道状态后以 Host 的 `verified` 为准。使用已保存密钥探测成功时 Host 已持久化，Client 通过探测响应中的渠道状态刷新默认模型卡片。
- 本地状态新增 `defaultPresetId`。初始化优先级：`imageChannelId` 指向的已验证预置 → `videoChannelId` 指向的已验证预置 → 「服务商」配置区当前已验证预设 → 第一个已验证预置；随后在渠道状态变化时用同样的规则校正失效的 Tab 选择。这个选择与「服务商」配置区的 `presetId` 相互独立：配置区用于编辑/保存密钥，Tab 用于选择默认模型来源。
- 当前 Tab 的模型选项来自对应 `providerPresets` 的模型目录。切换 Tab 时把图片/视频默认值重置为该预设的 `imageModel` / `videoModel`（视频不支持时不设置并禁用）；首次打开时若已保存的 `imageModel` / `videoModel` 属于当前 Tab 的对应类型，则沿用保存值，否则回落预设默认值。
- 保存：存在已验证 Tab 时用当前 Tab 的预设 id 写入 `imageChannelId` / `videoChannelId`；尚无已验证 Tab 的首次保存用配置区当前预设（即本次写入密钥的服务商），并使用其预设默认模型。图片/视频默认值必须属于当前绑定渠道和类型，视频不支持时写入空值。Host 既有校验继续生效。
- 空态：`verifiedPresets` 为空时不渲染空的 Tab 列表或模型下拉，显示引导「配置服务商并完成连接测试」的文案和一个可聚焦/点击的配置入口（把焦点移回服务商配置区）。新增文案使用 `t()`。
- 可访问性：Tab 使用 `role="tablist"` / `role="tab"`、`aria-selected`、`aria-controls` 与面板 `role="tabpanel"`；仅当前 Tab 进入 Tab 顺序，左右方向键移动选中，Home/End 到首尾，Enter/Space 激活。模型面板继续保持现有 `JimengSelect` 交互。
- **替代方案**：让 Tab 同时切换上方服务商配置表单（会让“查看/编辑密钥”和“选择默认模型”两个意图耦合，且无法从 Tab 配置多个服务商）；为图片和视频分别做两组 Tab（本次明确不做）。

### D4 模型选择器扩展可折叠分组，不改通用选择器语义

- 保留 `MediaStudio` 的分组职责：按模型 `channelId` 分组（不再按显示名分组，避免同名渠道被错误合并），组标题用 `channelName`，缺省用新增的本地化 `unnamedProvider`。分组使用唯一的 header `value`（如 `hdr:${channelId}`）作为去重与 React key，显示标签可重复但组不合并。
- `SelectOption` 的 header 语义扩展只在 `JimengSelect` 增加可选行为（例如 `collapsibleGroups` 开关，默认关闭），仅模型选择器开启；设置页的服务商、外观等选择器仍保持当前不可折叠行为，避免无谓回归。
- 打开时 `collapsedGroups` 为空，即所有组默认展开；每次重新打开清空。搜索查询变化时清空折叠状态：非空查询自动展开有匹配的组，清空查询恢复全部展开。搜索过滤后只保留有匹配模型的组，空组不渲染。
- 渲染与导航：把「分组标题」和「模型」都纳入当前 active descendant 序列，但内部区分类型。方向键、Home/End/PageUp/PageDown 在可见项间移动，Enter 对标题执行折叠/展开、对模型执行选择；`Tab` 保持既有「关闭弹层」契约。折叠组标题保留在序列中，其模型从序列、`aria-activedescendant` 与选择结果中排除。标题用 `aria-expanded` 标识状态，折叠控件有可识别 chevron（折叠向右、展开向下）。
- 搜索、折叠或键盘操作不得调用 `onChange`、不得修改选中值，除非 Enter 明确确认模型；模型值仍用 `channelId::modelId` 复合值，参数与请求逻辑不变。
- **替代方案**：为模型列表新写一套下拉（会复制定位、搜索、键盘、弹层挂载逻辑，违背 `mycreator-select-reliability` 单一组件约束）；把通用的 `JimengSelect` 全部改成树形控件（改动面大且影响服务商/外观选择器）。

### D5 i18n：补齐词典、修正动态标签与安全回退

- 保留现有双词典结构（`ZH` / `EN`）与 `t()` 注入方式，不引入新 i18n 框架。新增键至少覆盖 `ratioAdaptive`、时长单位、未命名服务商、默认模型空态与 Tab 无障碍名称；所有新增键同时加入 `ZH` 和 `EN`。
- 比例选项通过本地化映射展示：`adaptive` 在中文为「自适应」，英文为推荐的 UI 标题式写法 `Adaptive`；其他枚举展示原值，未知值保留原值。映射只影响显示，`paramsForModel` 与请求中的 `aspect_ratio` 仍提交原始枚举。
- 时长选项改为 `数值 + t(时长单位)`；模型选项描述里的类型（image/video）改用 `kindImage` / `kindVideo`，服务商缺名用 `unnamedProvider`。其他检查中发现的写死界面词一并移入词典。
- 英文数量文案统一使用单复数或中性表达（沿用仓库已有的 `(s)`/中性写法），不新增复数运行时；至少覆盖图片张数、连接测试发现模型数、灵感结果数与来源数等数量键。中文量词保持原义且不残留英文单位。
- `t()` 的缺失键回退改为当前语言的可读兜底，不再在英文环境回退 `ZH`；开发环境保留缺失键告警。英文词典中含中文真实目录名的键作为数据值白名单，不强行翻译；若发现不是数据值的中文句子则修正。
- 测试增加：键集合/占位符集合一致性、`EN` 词条中 CJK 的白名单断言、两种语言下设置与媒体 tab 的渲染、`adaptive` 显示值与提交值分离、数量文案单复数样例。

### D6 构建、发布与验收

- 不新增依赖，不改变 `package.json` 的 `dsh.bundle`、`main`、`exports`、`engines`、`peerDependencies`；仅按实现需要修改 Client/Host 源码、样式与测试。
- 实施后运行 `npm --prefix MyCreatorPlugin run build` 重新生成 `lib/client.js`、`lib/index.js` 及相关产物，再运行 `npm --prefix MyCreatorPlugin run verify`。按 AGENTS 4.1，本次新增用户可见交互，实施提交应递增 `MyCreatorPlugin` 的 MINOR 版本并同步 `package-lock.json` 顶层与 `packages[""].version`；Star500Plugin 本次无发布物变化，不 bump。
- 更新 `MyCreatorPlugin/README.md` 的设置说明、模型分组折叠、可配置服务商可用性与中英文 `Adaptive` 说明。
- 分阶段验收：
  1. **先测**：在 `test/client-contract.test.mjs`、`test/host-contract.test.mjs` 增加失败用例，覆盖复选框 CSS 契约、连接测试成功入 Tab 与验证状态持久化、未保存新密钥的临时 Tab、两个已验证服务商 Tab 与保存载荷、首次保存、空态、历史 `enabled: false` 恢复、分组默认展开/折叠/搜索、键盘/ARIA、词典一致性与双语标签。
  2. **实现**：按 D1–D5 修改源码与样式，运行定向测试和 `openspec validate`。
  3. **联调**：运行 build、verify、check:build，确认产物与样式一致；更新 README 与版本。
  4. **人工验收**：在 DSH 实际界面切换浅色/深色与中英文，验证复选框、连接测试成功后 Tab 与验证状态持久化、未保存新密钥临时 Tab、首次配置、两个已验证服务商、图片/视频模型分组折叠与搜索、`Adaptive` 显示及生成请求原值；记录实际观察结果，不以测试桩代替 UI 验收。

## Risks / Trade-offs

- **探测成功会写入独立验证记录** → 仅在已保存密钥探测成功或保存本次新密钥已验证时写入验证文件，且只写已验证渠道 id，不写渠道配置、密钥、默认模型或生成缓存；探测失败不写。验证文件写入失败不覆盖探测结果，Client 仍可按会话内验证状态显示临时 Tab。
- **验证状态是粘性的** → 一次成功后后续失败不撤销，网络抖动不会丢失 Tab；若密钥已失效，生成请求仍按实际鉴权失败并可由用户重新测试或更换密钥。
- **未保存新密钥的临时 Tab** → 修改该密钥、切换服务商或关闭弹窗会撤销临时资格；只有保存后验证状态才持久化，避免把未保存的密钥误认为已验证服务商。
- **预置服务商忽略 `enabled: false` 的历史值** → 仅对预置渠道生效，自定义/`mote` 不改；保存后会写回 `enabled: true`。若用户曾通过手写配置禁用预置渠道，本 change 会将其恢复可用，这是解决当前「已配置却看不到模型」的必要取舍。
- **Host 保存语义变化影响其他调用方** → 仅调整设置写入的 `enabled` 与加载归一化；保留密钥沿用、模型/渠道校验、状态形状与工具面，既有 Host 契约测试继续覆盖。
- **分组标题进入 active descendant 序列可能影响读屏语义** → 明确区分标题与模型类型，标题只切换折叠，Enter 不触发 `onChange`；增加键盘/ARIA 测试，必要时将标题暴露为带 `aria-expanded` 的可导航项而不混入可提交选项。
- **自绘复选框在 JSDOM 中无法验证原生外观** → 以 CSS 契约测试覆盖令牌与 `appearance` 规则，并保留最终 DSH 浅色/深色人工截图/走查作为视觉验收。
- **旧契约测试可能假设只启用一个预置服务商，或要求探测后整个配置完全不变** → 实施时更新相关夹具与断言，保留密钥沿用、探测不保存新密钥/默认模型/生成缓存、默认模型校验等旧契约用例；探测成功后只允许验证状态变化，不能为通过新测试删除旧约束。

## Migration Plan

- **配置迁移**：渠道配置 schema 不变；新增的独立验证文件缺失时按无验证记录处理，旧配置中的渠道需要成功连接测试一次才进入默认模型 Tab。加载时 `normalizeConfig` 仍自动把已保存密钥的预置渠道恢复为模型目录可用；下一次设置保存会把 `enabled` 修正写回。验证记录独立保留，不随配置 schema 变化。
- **发布**：重新生成 `lib/` 与样式内嵌产物，更新 README 与版本后按仓库规则提交；不触碰 Star500Plugin 发布物与 `thirdparty/`。
- **回滚**：恢复旧源码并重新构建、回退版本号即可；运行中的 DSH 刷新后读取旧产物。已修正的 `enabled` 对旧版本无害；旧版本会忽略独立验证文件并沿用其“保存只启用当前预设”的旧行为。

## Acceptance

- 自动化：新增与既有 Client/Host 契约测试全部通过，`npm --prefix MyCreatorPlugin run verify` 通过，`openspec validate polish-mycreator-settings-model-picker --strict` 与 `--all --strict` 通过。
- 人工：在 DSH 中分别验证浅色/深色复选框、中文/英文界面、连接测试成功后默认模型 Tab 与验证状态持久化（含未保存新密钥临时 Tab）、已验证两个服务商后的 Tab 切换保存、首次配置空态、图片/视频模型分组默认展开/折叠/搜索/键盘、比例 `Adaptive` 展示与请求原值。
- 文档：`MyCreatorPlugin/README.md` 与实际行为一致；未修改 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/`。

## Open Questions

无。连接测试成功已按用户确认改为 Tab 准入并持久化验证状态；图片/视频是否拆成独立服务商 Tab 已明确为本次不做，如需扩展应另建 OpenSpec change。
