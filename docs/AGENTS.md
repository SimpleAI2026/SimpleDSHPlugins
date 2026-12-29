# docs 数据模块指南

本文面向维护仓库根目录 `docs/` 的人和编码 Agent。除特别说明外，下列路径均相对于仓库根目录，日期和时间均为北京时间（Asia/Shanghai）。上级约定见 [根目录 AGENTS.md](../AGENTS.md)。

## 通用规则

- 每个数据模块使用独立文件夹。新增数据模块时新建 `docs/<模块名>/`，并在本文登记内容、使用方、快照日期和更新方法。
- 带日期的快照优先新增文件，保留旧快照。不要直接手改插件内生成的 JSON 或 `lib/` 构建产物；修改源数据后用对应脚本重新生成。
- 移动或更换数据文件时，同步修改读取和写入脚本、测试、README 及本文。历史 OpenSpec 记录保留当时的路径，不必为迁移而改写。
- 行为变更仍以 `openspec/` 为准，不另建 `plan/`。插件发布内容变化时，按根目录 AGENTS.md 第 4.1 节处理版本。未经用户要求不要提交或推送。
- 不要把 API 密钥写入数据、文档、截图、日志或提交。
- `docs/how-to-build-a-dsh-plugin.md` 是受保护的 DSH 插件开发规范，**禁止修改或移动**，它不是数据模块。可行性报告、`docs/dsh-market-submission.md`、`docs/dsh-plugin-dev/` 和 `docs/assets/` 也保留原位置。

| 模块 | 内容 | 当前快照 | 使用方 |
| --- | --- | --- | --- |
| [model-leaderboards/](model-leaderboards/) | 模型排行：综合榜、早期分来源快照、原始采集与截图 | 2026-12-27 | Star500Plugin |
| [dsh-star-plugins/](dsh-star-plugins/) | DSH 插件 Star 榜 | 2026-12-21（保留 2026-12-14） | Star500Plugin |
| [skill-market/](skill-market/) | Skill 仓库表 | 2026-12-22 | Star500Plugin |
| [mcp-market/](mcp-market/) | MCP server 仓库表 | 2026-12-23 | Star500Plugin |
| [ai-novel-writing/](ai-novel-writing/) | AI 小说与剧本写作项目调研 | 2026-12-16 | 人工调研参考 |
| [inspiration-case-libraries/](inspiration-case-libraries/) | 图像与视频灵感案例库调研 | 2026-12-15 | MyCreatorPlugin 灵感功能的调研参考 |
| [kids-game-prompts/](kids-game-prompts/) | 儿童卡通经典小游戏提示词 | 2026-12-14（文件修改日期） | MyCreatorPlugin |
| [api/](api/) | 各厂商图片与视频生成 API 整理 | 2026-12-14 | MyCreatorPlugin 媒体接口的开发参考 |
| [saas-agent-workbench/](saas-agent-workbench/) | DSH 的 SaaS + Agent 工作台可行性调研 | 2026-12-28 | 人工调研参考 |
| [orca-architecture/](orca-architecture/) | Orca 架构/代码/功能分析，以及与上游 Multica、MulticaPlugin、DSH 的协作方案调研 | 2026-12-28（Orca commit `5358949e`、Multica commit `424f961f`） | 人工调研参考（Orca × Multica 桥接设计参考） |

Star500Plugin 的四个模块共用以下命令。插件会把生成数据打包进 Client bundle，运行时不读取 `docs/`。

```sh
cd Star500Plugin
npm run data      # 从 docs/ 重新生成 src/data/ 下的四份快照
npm run build     # 重新构建 lib/
npm run verify    # data:check、typecheck、check:build、check:bundle 和全部测试
```

## 1. model-leaderboards：模型排行

### 文件与区别

**早期分来源历史快照**（2026-12-27 下午采集）：

- `docs/model-leaderboards/model-leaderboards-2026-12-27.csv` 和同名 `.md`：按来源分别记录 Hugging Face、LMArena、Artificial Analysis、OpenRouter 和 GitHub 快照，共 700 条、72 个榜单。
- `docs/model-leaderboards/model-leaderboards-hf-benchmarks-2026-12-27.csv`：早期 Hugging Face 基准索引，共 66 个基准。
- 这三个文件保留原有分来源内容，不要改写成综合榜。`Star500Plugin/scripts/generate-data.mjs` 中的 `MODEL_LEADERBOARDS_SOURCE`、`MODEL_HF_BENCHMARKS_SOURCE` 和旧版构建函数仍指向它们，但当前 `npm run data` 生成的是综合榜。

**当前四源综合榜**：

- `docs/model-leaderboards/snapshots/four-sources-2026-12-27.json`：综合榜的原始输入。
- `docs/model-leaderboards/snapshots/aa-2026-12-27/`：Artificial Analysis 页面截图留证，共 3 张。
- `docs/model-leaderboards/model-leaderboards-composite-2026-12-27.csv`：当前综合结果，共 567 条，包括低覆盖条目。
- `docs/model-leaderboards/model-leaderboards-composite-2026-12-27.md`：综合说明和综合智能主榜前 25 名。

Star500Plugin 的「模型排行」读取构建时内置的 `Star500Plugin/src/data/model-leaderboards.json`。`Star500Plugin/scripts/composite-leaderboards.mjs` 结合 `Star500Plugin/scripts/model-aliases.json` 对齐模型名称，生成综合智能、编码与工程、智能体、成本与性价比、速度与延迟、上下文与特性 6 个榜单。

### 分发限制

当前综合数据的 `distributionMode` 为 `local-personal-only`。Artificial Analysis 数据，包括含有这些数据的历史 CSV/Markdown、原始 JSON、截图、综合文档、插件 JSON 和构建产物，**仅限本机个人使用，不得公开推送或提交到插件市场**。公开分发前，须排除 Artificial Analysis 数据并重新检查所有待分发文件，或另行取得该来源的再分发授权。构建函数支持 `distributionMode: 'public-three-source'`；旧的 `INCLUDE_ARTIFICIAL_ANALYSIS` 常量只作用于旧版分来源构建函数，不能靠它排除当前综合榜中的数据。

### 更新方法

1. 先从原站手动采集新的分来源数据，按原 CSV 表头保存到 `docs/model-leaderboards/model-leaderboards-YYYY-MM-DD.csv`，并写同名说明文档。如需更新 Hugging Face 基准索引，另存 `model-leaderboards-hf-benchmarks-YYYY-MM-DD.csv`。保留旧快照。
2. 在 `Star500Plugin/scripts/collect-four-sources.mjs` 中更新 `SNAPSHOT_DATE`、3 处写死日期的截图记录路径，以及读取分来源 CSV 的路径。该脚本使用本机 Playwright 渲染并截图 Artificial Analysis，再从页面提取结构化数据；同时在线获取 OpenRouter 模型目录。LMArena 榜单、OpenRouter 用量榜和 GitHub 快照仍从上述分来源 CSV 读取，不会由该脚本在线刷新。
3. 在 `Star500Plugin/scripts/composite-leaderboards.mjs` 中更新 `COMPOSITE_RAW_SOURCE` 和 `COMPOSITE_SNAPSHOT_DATE`，核对 GitHub 来源的 `updatedAt`；模型名称无法对齐时维护 `scripts/model-aliases.json`。同步更新测试夹具 `Star500Plugin/test/fixtures/market-data.mjs` 中相关日期和路径。
4. 在仓库根目录执行采集。同日期再次执行会覆盖该日期的原始 JSON 和截图。

```sh
node Star500Plugin/scripts/collect-four-sources.mjs
(cd Star500Plugin && npm run data && npm run build)
```

5. 从插件当前快照重新导出综合文档。以下命令在仓库根目录执行：

```sh
node --input-type=module -e '
import fs from "node:fs";
import { renderCompositeDocs } from "./Star500Plugin/scripts/composite-leaderboards.mjs";
const s = JSON.parse(fs.readFileSync("Star500Plugin/src/data/model-leaderboards.json", "utf8"));
const d = renderCompositeDocs(s);
const base = "docs/model-leaderboards/model-leaderboards-composite-" + s.snapshotDate;
fs.writeFileSync(base + ".md", d.markdown);
fs.writeFileSync(base + ".csv", d.csv);
'
(cd Star500Plugin && npm run verify)
```

只修正算法或别名时，不需要重新采集，直接重新生成插件数据和综合文档即可。核对各榜条数、模型显示名称、成本主榜（缺少单任务成本的模型不应进入主榜）以及截图路径是否存在。

## 2. dsh-star-plugins：DSH 精选插件

- 文件：`docs/dsh-star-plugins/dsh-star-top500-2026-12-14.csv`（500 条，历史）和 `dsh-star-top500-2026-12-21.csv`（562 条，当前）。
- 内容：DSH 插件及其 GitHub Stars、分类、市场页面和仓库地址。
- 使用方：`Star500Plugin/scripts/generate-data.mjs` 自动选择本目录中日期最新的 `dsh-star-top500-YYYY-MM-DD.csv`，筛选 GitHub Stars > 500，生成 `Star500Plugin/src/data/curated.json`（当前 204 个插件）。
- 更新：从原市场页面和 GitHub 仓库核对数据，保持现有列名，将新 CSV 放入本目录。在生成脚本的 `UPDATED_AT` 中登记新文件的北京时间。核对 `Star500Plugin/src/data/purposes.json` 的用途映射和 `install-commands.json` 的安装命令；生成命令不会自动更新安装映射。同步更新 `Star500Plugin/test/data.test.mjs` 中的当前快照断言，再执行上述 Star500 通用命令。

## 3. skill-market：Skill 市场

- 文件：`docs/skill-market/skill-market-2026-12-22.csv` 和同名 `.md`。数据读取于 2026-12-22 20:59。
- 内容：GitHub Stars > 1000 的 Skill 仓库，每个仓库一行，共 1,581 个。CSV 为 UTF-8 带 BOM、CRLF 换行。
- 使用方：`Star500Plugin/scripts/generate-data.mjs` 生成 `Star500Plugin/src/data/skill-repositories.json`。
- 更新：按说明文档中的筛选条件发现候选仓库，用 GitHub API 重新读取 Stars、Description、Tags 和 Skill 数量。保持七列：`排名,仓库,GitHub Stars,Description,Tags,Skill 数量,GitHub 仓库`。新 CSV 和说明文档放入本目录，显式修改生成脚本的 `SKILL_SOURCE` 和 `SKILL_UPDATED_AT`（不会自动切换日期）。核对 `Star500Plugin/src/data/skill-topics.json`，再执行 Star500 通用命令。

## 4. mcp-market：MCP 市场

- 文件：`docs/mcp-market/mcp-market-2026-12-23.md`。数据读取于 2026-12-23 11:44。
- 内容：从 GitHub、Glama、官方 MCP Registry 等来源发现的 MCP server，收录 GitHub Stars > 1000 的仓库，共 634 个。该快照不是全量，缺失情况见文件开头。
- 使用方：`Star500Plugin/scripts/generate-data.mjs` 生成 `Star500Plugin/src/data/mcp-repositories.json`。
- 更新：按文件中的来源重新发现仓库，确认仓库本身提供 MCP server，并用 GitHub 数据核对 Stars。新 Markdown 放入本目录，保留唯一且连续的六列表格：`| 排名 | 仓库 | GitHub Stars | Description | Tags | GitHub 仓库 |`。修改生成脚本的 `MCP_SOURCE` 和 `MCP_UPDATED_AT`，核对 `Star500Plugin/src/data/mcp-topics.json`，再执行 Star500 通用命令。

## 5. ai-novel-writing：AI 小说与剧本写作项目

- 文件：`docs/ai-novel-writing/ai-novel-writing-projects.csv` 和同名 `.md`。整理于 2026-12-16。
- 内容：40 个 AI 小说、剧本和短剧写作项目，另有文章附录；记录 Stars、许可证和 `thirdparty/` 留档情况。
- 使用方：供人工调研和 MyCreatorPlugin 小说功能参考，没有插件脚本直接读取。
- 更新：没有自动更新脚本。用 GitHub API（例如 `gh api repos/<owner>/<repo>`）核对 Stars、许可证和提交，手动同步 CSV 与 Markdown，并更新日期和统计。CSV 的 Stars 列名也包含日期。留档登记对照 `thirdparty/README.md`；不要修改已有第三方留档，新增留档须遵循根目录 AGENTS.md。检查两个文件中的项目和数值一致，并检查相对链接。

## 6. inspiration-case-libraries：灵感案例库

- 文件：`docs/inspiration-case-libraries/inspiration-case-libraries.csv` 和同名 `.md`。调研于 2026-12-15，共 47 条。
- 内容：图像和视频创作的案例库、提示词库，包含数量、Stars、许可证、MyCreator 接入状态和第三方留档。
- 使用方：MyCreatorPlugin 灵感功能的调研参考。插件不直接读取本目录；实际灵感资源由 `MyCreatorPlugin/scripts/build-inspiration-packages.mjs` 根据 `MyCreatorPlugin/scripts/inspiration/sources.json` 生成到 `MyCreatorPlugin/assets/inspiration/`。
- 更新：核对上游仓库、案例数量、Stars 和许可证，手动同步 CSV 与 Markdown 及调研日期。接入新来源前确认许可证和署名要求。若同时需要更新插件灵感资源，修改 `sources.json` 后执行：

```sh
cd MyCreatorPlugin
npm run assets:inspiration:check   # 预演，不写入
npm run assets:inspiration         # 需要实际更新资源时执行
npm run build
npm run verify
```

只更新调研表时无需重建灵感资源。不要修改 `thirdparty/` 中已有的留档。

## 7. kids-game-prompts：儿童游戏提示词

- 文件：`docs/kids-game-prompts/儿童卡通经典小游戏提示词样例.csv`，共 1,000 条。文件内未记录采集日期，现有文件修改日期为 2026-12-14。
- 使用方：`MyCreatorPlugin/scripts/convert-game-templates.mjs` 将其转换为 `MyCreatorPlugin/src/client/features/game/game-templates.json`，供 MyCreatorPlugin 新建游戏时选择模板。
- 更新：手动维护 CSV，保持九列表头及顺序：`编号,游戏名称,难度,玩法类型,核心玩法,操作方式,卡通画面,适合的儿童创作点,提示词`。编号必须是唯一正整数；难度只能是「简单」「中等」「复杂」「超级复杂」；游戏名称和提示词不能为空。当前脚本要求恰好 1,000 条，改变数量需先确认需求并同步修改脚本和测试。

```sh
cd MyCreatorPlugin
npm run templates:games
npm run build
npm run check:build
node --test --test-name-pattern='儿童游戏 CSV' test/host-contract.test.mjs
```

## 8. api：厂商图片与视频 API

- 文件：`docs/api/README.md` 为索引，另有 aliyun、baidu、google、kling、metaso、minimax、openai、tencent、vidu、volcengine、zhipu 共 11 份厂商文档。查阅日期为 2026-12-14。
- 内容：各厂商官方图片和视频生成 API 的鉴权、模型、参数、调用与结果查询方式。
- 使用方：开发 MyCreatorPlugin 媒体生成功能时的参考资料，相关实现位于 `MyCreatorPlugin/src/host/creator_api_sdk/`。插件不在运行时读取本目录。
- 更新：没有自动更新脚本。查阅索引中的厂商官方文档，更新对应厂商文件和索引中的查阅日期及汇总表。官网未列出的信息标注「官网未列出」，示例密钥只使用占位符。新增或删除厂商时同步维护索引。若官方接口变化需要修改插件，先按 OpenSpec 流程处理，再在 `MyCreatorPlugin/` 执行 `npm run build` 和 `npm run verify`。


## 9. saas-agent-workbench：SaaS + Agent 工作台调研

- 文件：`docs/saas-agent-workbench/report-2026-12-28.md` 为调研报告；`docs/saas-agent-workbench/github-saas-2026-12-28.csv` 记录报告收录的 77 个 GitHub Stars 严格大于 10,000 的开源或源码可用 SaaS 及类似项目，包括类别、仓库、Stars、许可证、传统界面和 AI 功能。
- 内容：2026-12-28（北京时间）的调研快照，涵盖 GitHub、大厂与商业 SaaS、X、Product Hunt，以及基于本仓库现有插件的可行性分析。不是已批准的实施方案；实施前仍需按根目录 AGENTS.md 编写并批准 OpenSpec。
- 使用方：人工调研参考。插件不在运行时读取本目录。
- 更新：没有自动更新脚本。刷新时新增带日期的报告和 CSV，保留旧快照，并同步更新本文索引表和本节。Star 数在仓库根目录用已登录的 GitHub CLI 逐个查询，例如：

```sh
python3 - <<'PY'
import csv, json, subprocess, datetime
src = "docs/saas-agent-workbench/github-saas-2026-12-28.csv"
now = datetime.datetime.now().astimezone().isoformat()
with open(src, newline="", encoding="utf-8") as f:
    rows = list(csv.DictReader(f))
for row in rows:
    data = json.loads(subprocess.check_output(["gh", "api", "repos/" + row["repository"]], text=True))
    row["repository"] = data["full_name"]
    row["url"] = data["html_url"]
    row["stars"] = data["stargazers_count"]
    row["github_license"] = (data.get("license") or {}).get("spdx_id") or ""
    row["archived"] = "yes" if data["archived"] else "no"
    row["queried_at"] = now
dst = "docs/saas-agent-workbench/github-saas-" + now[:10] + ".csv"
with open(dst, "x", newline="", encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
    w.writeheader()
    w.writerows(rows)
print(dst)
PY
```

- 刷新后只把 Stars 严格大于 10,000 的项目列入主表。上述命令不会自动更新人工整理的 `license`、传统界面和 AI 功能列，需重新核对各仓库许可证文件和 README。商业产品、X 和 Product Hunt 的内容按报告中的来源链接重新查阅，并记录新的查阅日期。

## 10. orca-architecture：Orca 架构与 Multica 协作分析

- 文件：`docs/orca-architecture/orca-architecture-and-multica.md`（单篇综合调研文档）。
- 内容：基于只读留档源码（`thirdparty/orca` HEAD `5358949eacae4198c2075dfbfba81e3cbc24b6aa`、`thirdparty/multica` HEAD `424f961ff6a134ef031f9fdf62e6206bfdcd28db`）与 `MulticaPlugin` 0.11.0 源码分析的架构报告，覆盖 Orca 进程/Runtime/RPC/终端/worktree/Agent（含 DSH ACP 与终端 hooks）/编排/Bots/远程/插件系统、上游 Multica 与 `MulticaPlugin` 的独立实现差异、许可证边界，以及零代码协作方案与需 OpenSpec 批准的桥接设计方案。不是实施计划；插件不在运行时读取本目录。
- 使用方：人工调研参考，供后续 Orca、Multica、DSH 相关集成提案（OpenSpec）与 `MulticaPlugin` 改进参考。
- 更新：没有自动更新脚本。更新时先确认 `thirdparty/orca`、`thirdparty/multica` 留档 HEAD 是否变更（遵守 `thirdparty/` 只读规则，不在留档工作树内改代码），同步修订文档内版本快照、结论与 `路径:行号` 引用，并在索引表更新快照日期/commit。验证时检查全部相对链接与行号锚点存在，且保持未改动 `docs/how-to-build-a-dsh-plugin.md` 与 `thirdparty/` 文件。
