# Proposal

## Why

`MyCreatorPlugin` 已经提供多服务商预置、密钥连接测试、默认模型选择与浅色/深色外观，但实际走查发现以下问题：

1. **外观开关仍是浏览器原生绘制。** `SettingsDialog` 的「显示游戏」「显示小说」复选框只设置 `accent-color`，实际界面中出现纯黑复选框，在浅色与深色主题下都与控制台视觉不协调。
2. **默认模型卡片只服务当前配置预设。** 卡片中的图片/视频模型下拉跟随「服务商」配置区当前选中的预设，不能直接选择其他已配置服务商；同时设置保存把其他预设渠道写成 `enabled: false`，而媒体模型目录只读取启用渠道，导致已保存密钥的其他服务商及其模型在图片/视频创作台中不可见。即使已经配置并连接测试成功，服务商也无法成为可切换的默认模型来源。
3. **图片/视频 tab 的模型选择器没有真正的服务商分组交互。** 当前只在扁平选项前插入不可交互的组标题，不能折叠，且受上述启用状态影响，通常只能看到一个服务商。
4. **中英文文案存在遗漏和混用。** 比例枚举 `adaptive` 被原样显示；时长单位 `s`、无渠道名时的 `Default` 组标题等写死英文；英文词典缺失键时会回退中文，图片张数与连接成功模型数存在 `1 images` / `1 models found` 单复数错误；另有真实中文目录名需要与界面文案区分。

上述问题集中在渠道设置的默认模型选择与图片/视频 tab 的模型选择，属于多服务商配置完成后影响日常创作的高频路径，需要在继续扩展能力前收敛。

## What Changes

- **外观开关主题化**
  - 「显示游戏」「显示小说」复选框改为使用 `--mc-*` 语义令牌自绘，覆盖未选中、选中、悬停、键盘焦点与禁用状态；浅色和深色主题都不再出现纯黑方块。
  - 保持现有可访问标签、Space 键切换、默认关闭与本地持久化行为不变。

- **默认模型卡片中的已验证服务商 Tab**
  - 「默认模型」卡片新增服务商 Tab，只列至少一次连接测试成功的预置服务商；按 `providerPresets` 顺序稳定排列，无已验证服务商时显示引导空态。
  - 使用 Host 已保存密钥探测成功时持久化该渠道的连接验证状态；使用未保存的新密钥探测成功时在当前设置会话内立即入选，并在保存该密钥时一并持久化。后续探测失败不撤销已有验证状态。
  - 切换 Tab 后，图片/视频默认模型下拉只展示该服务商对应类型的模型目录；切换时重置为可用默认值，无视频能力时禁用并清空视频绑定。
  - 保存时以当前 Tab 服务商作为 `imageChannelId` / `videoChannelId` 绑定，不受「服务商」配置区当前编辑预设的影响。
  - Tab 提供 `tablist` / `tab` 语义与左右方向键、Home/End 导航。

- **已配置服务商持久可用**
  - 保存任一服务商的 API Key 不得将其他已配置渠道改为禁用；预置服务商的可用性以已保存密钥和有效端点为准，历史保存造成的 `enabled: false` 不再隐藏已配置服务商及其模型。
  - 所有已保存密钥的预置服务商都进入媒体模型目录，并可在图片/视频模型选择器中被选择、搜索和调用。
  - 连接验证状态独立持久化，不写入渠道配置；Host 状态向 Client 下发 `verified` 布尔标记但不含密钥；无验证记录的旧状态默认未验证。

- **图片/视频模型选择器按服务商分组折叠**
  - 模型选择器按已配置服务商（渠道）分组展示，只出现当前 tab 对应类型且有模型的组；组标题展示服务商名称。
  - 每个组标题带 `>` chevron 折叠控件；打开时所有组默认展开，可点击或键盘切换；折叠不改变当前选中值、不关闭弹层、不触发 `onChange`。
  - 搜索可匹配服务商名与模型，自动展开有匹配的组，清空搜索后恢复默认展开；折叠的模型从键盘导航与可选集合中移除。
  - 跨渠道同名模型继续使用 `channelId::modelId` 复合值，不改变模型请求参数与默认参数逻辑。

- **中英文文案审查与修复**
- 补充 `adaptive` 本地化标签：中文为「自适应」，英文为 `Adaptive`，提交值仍为原始枚举 `adaptive`；图片和视频比例选择器一致。
  - 收敛写死的用户可见文案：时长单位（中文「秒」、英文 `s`）、无名称模型组（本地化的未命名服务商标识）等；英文数量表达避免 `1 images` 一类错误。
  - 保证 `ZH` / `EN` 键集合和 `{placeholder}` 集合一致；英文界面不因缺失键回退显示中文，界面文案中不混入未本地化的中文（真实工作区目录名、模型 ID、品牌名等数据值除外）。
  - 补充词典一致性与双语渲染测试。

## Capabilities

### New Capabilities

- `mycreator-settings-panel`：控制台设置面板的外观开关主题化、连接测试成功服务商 Tab、验证状态持久化、默认模型绑定保存，以及多服务商配置在设置保存与历史配置加载后的可用性。
- `mycreator-model-picker`：图片/视频 tab 模型选择器的服务商分组、默认展开/折叠、搜索与键盘可访问性，以及跨渠道同名模型的复合值保留。
- `mycreator-console-localization`：MyCreator 控制台中文/英文词典完整性、动态枚举标签本地化、显式硬编码文案收敛和英文数量表达。

### Modified Capabilities

- 无。本仓库 `openspec/specs/` 目前没有已归档的能力基线；本 change 以新能力承载增量，不改写进行中 change 的 Requirement 文本。

## Non-Goals（明确不做）

- 不持久化探测失败原因、模型列表或测试时间，只持久化布尔连接验证状态；探测仍 MUST NOT 保存本次新输入的密钥、修改默认模型或写入生成 Client 缓存。
- 不把图片默认模型和视频默认模型拆成各自独立的服务商 Tab；本次保持两者随当前默认模型 Tab 服务商保存的既有语义。
- 不重构通用 `JimengSelect` 的值域、定位、滚动裁剪和主题令牌体系，只扩展模型选择器所需的分组折叠与可访问性。
- 不新增自定义渠道管理入口，不改变旧 `mote` 渠道的兼容边界，不修改 DSH 工具面、Host 路由动作名或渠道配置 schema；验证状态使用独立持久化记录。
- 不修改 `docs/how-to-build-a-dsh-plugin.md`、`docs/api/` 与 `thirdparty/`；不为本 change 引入新依赖或 UI 组件库。

## Impact

- **Client**：`MyCreatorPlugin/src/client/features/channels/SettingsDialog.tsx`、`src/client/features/media/MediaStudio.tsx`、`src/client/ui/JimengSelect.tsx`、`src/client/styles/style.css`、`src/client/i18n.ts`。
- **Host**：`MyCreatorPlugin/src/host/channels/registry.ts`、`src/host/config/store.ts`、`src/host/routes/api.ts` 与新增的连接验证存储调整预置服务商可用性、设置保存启用语义、`verified` 状态下发与探测成功后的验证写入；渠道配置 schema、密钥与渠道 id 保持兼容。
- **测试**：扩展 `MyCreatorPlugin/test/client-contract.test.mjs` 与 `test/host-contract.test.mjs`，覆盖复选框主题样式、服务商 Tab、保存载荷、模型目录可用性、分组折叠、键盘 ARIA 与中英文词典。
- **构建与发布**：实施阶段须重新生成 `MyCreatorPlugin/lib/client.js`、`lib/index.js` 等产物，运行 `npm --prefix MyCreatorPlugin run build` 与 `verify`；按 AGENTS 4.1 同步 `MyCreatorPlugin/package.json`、`package-lock.json` 版本与 README 说明，不涉及 Star500Plugin 发布物。
- **兼容性**：保留 `channelId::modelId` 复合值、渠道配置 schema、密钥留空沿用和旧 `mote` 配置读取；无验证记录时按未验证处理，已保存密钥的预置服务商在升级后自动恢复为模型目录可用，但进入默认模型 Tab 仍需连接测试成功一次；验证记录不写入密钥或渠道默认绑定。
