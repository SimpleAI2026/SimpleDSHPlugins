# Tasks

已获用户批准，按以下任务实施和验证。

## 1. MCP 快照与词表

- [x] 1.1 在 `generate-data.mjs` 中增加 MCP Markdown 表的严格解析，与 Skill 共用仓库校验，三份快照全部通过后才写入。用独立夹具测试覆盖：`\|` 还原、实体与 emoji 短码原样保留、千分位 Stars、`999／1000／1001` 门槛；以及表头缺失或重复、缺分隔行、多列或少列、非法数值或链接、重复仓库或排名、排序冲突时报出行号且不改写任何快照。
- [x] 1.2 生成 `src/data/mcp-repositories.json` 并接入 `npm run data` 和 `npm run data:check`。用不依赖生成器的对照解析逐行核对六列，断言 634 个仓库、首末条目、5 个空简介、91 个无标签、2,985 种标签和来源时间；确认 `curated.json` 与 `skill-repositories.json` 内容不变。
- [x] 1.3 按设计整理 `src/data/mcp-topics.json`，并让词表校验同时检查两份词表。测试覆盖非 100 项、重名、冲突别名、MCP 主题少于 3 个仓库、出现 `mcp` 主题均被拒绝；在本文件记录实际覆盖率和未归类示例。
- [x] 1.4 在 Star500 README 的「数据更新」中写明 MCP 来源、更新时间、更新步骤和已知缺口（Glama 61,394 个条目未核对、MCP Market 无数据）；按文中命令执行一遍确认可用。

## 2. 共用仓库市场

- [x] 2.1 将 Skill 市场的视图、标签选择器和筛选模块改为中性命名的共用组件，词表、名词文案和可选的 Skill 数量由调用方传入。只调整现有测试的导入和选择器名称，不改断言语义；`npm run typecheck` 与全部现有测试通过。

## 3. MCP 市场页签

- [x] 3.1 外壳改为按页签列表驱动并加入「MCP 市场」。测试三个页签的顺序与默认项、左右键循环、Home／End、ARIA 对应关系、非活动内容不可聚焦、首次打开才挂载，以及侧栏和主面板注册数量不变。
- [x] 3.2 接入 MCP 数据、词表和文案。测试副标题、卡片／列表／详情字段、空值文案、不出现 Skill 数量、第 11 页为 #601–#634、「无标签」91 个、关键词与主题取交集、空态恢复，以及 GitHub 外链属性。
- [x] 3.3 测试三个市场往返时各自保留条件、视图、页码和阅读位置；安装未完成时切到 MCP 再返回只调用一次安装；在拦截网络和 Remote 的环境下完整浏览 MCP 市场，请求数为零且没有安装或配置入口。
- [x] 3.4 更新 Star500 README 的榜单介绍和「MCP 市场」用法，并修正首段仍写 Skill 市场「按原始 GitHub Tags 筛选」的旧说法；同步仓库根 `README.md` 的插件说明。核对文中数量与生成数据一致。

## 4. 发布物与集成验收

- [x] 4.1 按设计第 5 节确定版本，同步 `package.json`（含描述和关键词）、lockfile 两处版本及 `docs/dsh-market-submission.md`。运行 `npm run build`、`npm run verify`、`npm pack --dry-run` 和 AGENTS.md 4.1 的插件版本扫描，记录 Client 产物的前后体积。
- [ ] 4.2 经用户授权后，在现有 DSH 页面验收浅色／深色、宽／窄面板下的三个页签、筛选、分页、详情、键盘操作和 GitHub 跳转；没有真实界面证据的项目记为未验收。
- [x] 4.3 运行 `openspec validate add-star500-mcp-market --strict` 和 `openspec validate --all --strict`；检查最终差异，确认未改来源文档、精选与 Skill 数据、`MyCreatorPlugin` 或 `thirdparty/`。

## Workflow follow-up

- 依次归档 `add-star500-skill-market`、`refine-star500-market-tags` 和本变更；前两项的 GUI 验收仍未完成，不代为勾选。

## 验证记录

- MCP 词表覆盖 520/543 个原始标签非空的仓库（95.8%），未归类的例子包括 `forloopcodes/contextplus`（`mcp-server`）、`open-metadata/OpenMetadata`（如 `metadata`、`datadiscovery`）和 `Gentleman-Programming/engram`（`gentle-shell-package`）。无主题映射不等于无原始标签。原 Skill 词表覆盖仍为 1,119/1,149；来源文档及原有快照的哈希不变。
- 共用视图在接入 MCP 前通过全量回归；页签测试在两页签产物上因缺少「MCP 市场」失败，接入后通过。最终 `npm run verify` 为 123 项通过、零失败；`npm pack --dry-run` 用隔离的临时缓存通过，5 个文件，压缩包约 404.2 kB，未把来源文档或测试打包。Client 从 1,274,458 增至 1,694,006 字节（增加 419,548 字节）。Star500 并入未发布的 0.3.0，两处锁文件版本一致，MyCreator 未变更。
- 独立 UI/UX 静态审阅未发现本次新增阻塞；共享卡片沿用可聚焦 `article` 的详情操作，原生按钮对辅助技术的语义改进可另行处理。已确认运行中的 DSH 0.3.0-rc.4 注册了原 `main` 面板，未确认实时加载新构建；不将静态审阅和 DOM 测试计为真实窗口验收。未改动现用 Profile、未重启或刷新 DSH，4.2 留待实际窗口验收。
