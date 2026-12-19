# Verification

## 已验证

- `0.6.2` 复现并修复「预览正常、提交却显示读取图片失败」的一条路径：带容器结束后附加字节的真实 JPEG/PNG/WebP，旧 Client 保留了附加字节，Host 暂存严格拒绝。现在在前端仅保留主图片容器，无需重编码；[图片处理回归](../../../MyCreatorPlugin/test/image-processing.test.mjs) 直接用 Host 校验实际输出并核对原始容器字节。暂存拒绝按阶段与原因本地化，不再笼统报读取失败。隔离 DSH 实测通过真正 2 MiB 的 PNG 暂存与会话附件；未使用用户报错的原图或调用厂商生成。重新构建并运行 `npm run verify`，**318 项通过**。
- `0.6.1` 复查选图、润色和生成的大小预算：旧构建在导入 `2 MiB + 1` 字节图片时没有压缩；现按会话附件的 2 MiB 上限与模型的更严格限制在导入时处理。离线回归核对 2 MiB 原字节保留、2 MiB + 1 字节与 6 MiB 提前压缩、两条路径使用一致的字节及顺序、不重复编码。Host 保留直接调用的附件上限。重新构建后 `npm run verify` **315 项通过**。
- 版本 `0.6.0` 的 Host、Client、SDK 与类型已重建；`npm run verify` 共 **315 项通过**，全仓 `openspec validate --all --strict` 共 **16 项通过**（待归档的主规范基线提醒仍保留）。
- 通过 [Client 测试](../../../MyCreatorPlugin/test/client-contract.test.mjs) 比较旧构建和修复后快照：页面刷新、同名模型分渠道、目录暂时失败、回退提示、偏好写入失败与重放；还覆盖本地候选重开、超过 2 MiB 的有效 PNG、6 MiB 的压缩提交、角色/顺序、固定参数只读以及润色附件路径兼容。
- [私有素材测试](../../../MyCreatorPlugin/test/media-private-assets.test.mjs) 与 [Host 合同测试](../../../MyCreatorPlugin/test/host-contract.test.mjs) 验证无效 MIME/超限/路径与租约、合计预算、快照字节版本、重启继续、旧记录、腾讯首帧准确字段及同 ID 只派发一次。[SDK 厂商测试 A](../../../MyCreatorPlugin/test/media-providers-a.test.mjs)、[SDK 厂商测试 B](../../../MyCreatorPlugin/test/media-providers-b.test.mjs) 和 [传输层测试](../../../MyCreatorPlugin/test/media-reference-core.test.mjs) 使用注入的离线响应，未向厂商发送任何真实请求。
- 用安装的 DSH `0.3.0-rc.4` 运行 [隔离 Profile 冒烟脚本](../../../MyCreatorPlugin/scripts/smoke-media-profile.mjs)：在临时 Harness home 下启动两个非桌面 Profile、绑定各自随机回环端口、不打开浏览器。验证匿名拒绝、已认证客户端可暂存/prepare、共用 `stateDir` 时偏好和新快照不串、重启后仍按同 ID 读出原照片；不调用 `generate`。不据此推定全部 DSH 引擎范围或真实 Desktop UI 已通过。
- 出现素材过期、超限、模型不允许或有明确上游拒绝时，可修正输入后发起**新**请求；已受理或结果待核实时只查询，不通过换编码或换接口重复创建。离线测试覆盖这两类状态及旧快照恢复。

## 同轮发现的相邻问题

- **Profile 环境不可靠（已修复）。** 真实 Web 宿主进程不一定有工具 shell 的 `DSH_PROFILE_DIR`。清除这两个环境变量并使用两个不同 Profile 共用同一 `stateDir`，原会落进同一路径。改用 DSH 启动注入的 `profileContext`，真实双 Profile 重跑通过；不参与上游计费。
- **百炼端点被覆盖（已修复）。** 手工配置 Wan3/HappyWan 业务空间端点后，保存其他渠道曾重置为公共端点。现保留同驱动渠道的端点，新增设置回归；配置失败在付费创建前提示。可灵任务解析 `data[].outputs[]` 的差异也用厂商响应测试桩复现并修复。
- **失败偏好提示被无关成功清除（已修复）。** 按原顺序重放未确认写入，后续更新不会掩盖首个失败。选图弹窗在仅支持公网图时解释并禁用本地选择；准备阶段锁定相关编辑，避免界面与待提交快照分叉。

## 待实际环境复测

- `3.2`：原生 Canvas/OffscreenCanvas 处理已实现，使用无隐私图像和确定性编解码测试桩；真实浏览器 CSP 与大图压缩耗时/内存尚未测量，不将测试桩视为性能验收。
- `6.2`：现有桌面 Profile 没有被安装或重载；真实 Desktop/Web 工作台的鼠标键盘、刷新重启与进度/取消人工验收未勾选。未用真实厂商账号测试；Kling 本地 Base64 前缀、CogVideoX-3 首尾数组的内联格式及 Vidu Q4 首尾文档冲突仍以保守禁用处理。已核实的路径与限制见 [设计矩阵](design.md#4-厂商参考图契约矩阵当前已配置预设范围)。
