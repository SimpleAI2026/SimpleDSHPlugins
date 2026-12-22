// Generated from src/client/index.tsx. Do not edit; run npm run build.
window.__ModuleLoader__.load({ id: "dsh-star500-plugin", factory: (require) => {
var module = { exports: {} }; var exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name2 in all)
    __defProp(target, name2, { get: all[name2], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client/index.tsx
var index_exports = {};
__export(index_exports, {
  PANEL_KEY: () => PANEL_KEY,
  PANEL_LABEL: () => PANEL_LABEL,
  apply: () => apply,
  default: () => index_default,
  inject: () => inject,
  name: () => name
});
module.exports = __toCommonJS(index_exports);
var import_react3 = require("react");

// src/data/curated.json
var curated_default = {
  source: "docs/dsh-star-top500-2026-12-21.csv",
  rule: "GitHub Stars > 500",
  updatedAt: "2026-12-21 17:03",
  count: 204,
  purposes: [
    {
      id: "writing-knowledge",
      label: "写作与知识整理"
    },
    {
      id: "development-debugging",
      label: "开发与调试"
    },
    {
      id: "image-video",
      label: "图像与视频"
    },
    {
      id: "automation-integration",
      label: "自动化与集成"
    },
    {
      id: "productivity-ui",
      label: "效率与界面"
    },
    {
      id: "research-data",
      label: "资料检索与分析"
    },
    {
      id: "model-access-budget",
      label: "模型配置与用量管理"
    },
    {
      id: "remote-collaboration",
      label: "远程访问与协作"
    },
    {
      id: "safety-audit",
      label: "安全审计与防护"
    },
    {
      id: "entertainment",
      label: "休闲与陪伴"
    }
  ],
  plugins: [
    {
      rank: 1,
      name: "open-design#packages/dsh-runtime",
      id: "nexu-io/open-design--packages-dsh-runtime",
      feature: "OpenDesign 的 DeepSeek Harness profile 运行时，把 OpenDesign 本地优先的 AI 设计工作区（原型、网站、幻灯片、图像与视频等设计技能和设计体系）接入 DSH。",
      description: "OpenDesign 的 DeepSeek Harness profile 运行时，把 OpenDesign 本地优先的 AI 设计工作区（原型、网站、幻灯片、图像与视频等设计技能和设计体系）接入 DSH。",
      category: "开发与运行时",
      stars: 112965,
      marketUrl: "",
      repoUrl: "https://github.com/nexu-io/open-design/tree/main/packages/dsh-runtime",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 2,
      name: "archify#integrations/deepseek-harness",
      id: "tt-a1i/archify--integrations-deepseek-harness",
      feature: "从仓库或系统描述生成经过校验的自包含交互式架构图、流程图、时序图、数据流图和生命周期图。",
      description: "从仓库或系统描述生成经过校验的自包含交互式架构图、流程图、时序图、数据流图和生命周期图。",
      category: "文档与渲染",
      stars: 112839,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/tt-a1i/archify--integrations-deepseek-harness/",
      repoUrl: "https://github.com/tt-a1i/archify",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 3,
      name: "dsh-our-free-model",
      id: "Ebony-Vinyl/dsh-our-free-model",
      feature: "为 dsh 接入免费模型车道（含 DeepSeek V4.1 Flash、Kimi K3 等），无需登录、注册或填写 API Key，并提供本地 OpenAI 兼容网关、降级路由与用量看板。",
      description: "为 dsh 接入免费模型车道（含 DeepSeek V4.1 Flash、Kimi K3 等），无需登录、注册或填写 API Key，并提供本地 OpenAI 兼容网关、降级路由与用量看板。",
      category: "模型与账号接入",
      stars: 100413,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Ebony-Vinyl/dsh-our-free-model/",
      repoUrl: "https://github.com/Ebony-Vinyl/dsh-our-free-model",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 4,
      name: "mole#mole",
      id: "tw93/Mole--plugins-mole",
      feature: "开源磁盘清理工具 Mole CLI（mo，支持 macOS 和 Windows）的官方 skill：按 Mole 的 JSON 输出查看磁盘占用、预览并执行清理、查看已安装应用、读取系统健康状态和清理记录。清理前先用 --dry-run 预览并征得同意，卸载应用和需要管理员权限的步骤留给用户在自己的终端里执行。插件只带 skill，CLI 需另外安装。",
      description: "开源磁盘清理工具 Mole CLI（mo，支持 macOS 和 Windows）的官方 skill：按 Mole 的 JSON 输出查看磁盘占用、预览并执行清理、查看已安装应用、读取系统健康状态和清理记录。清理前先用 --dry-run 预览并征得同意，卸载应用和需要管理员权限的步骤留给用户在自己的终端里执行。插件只带 skill，CLI 需另外安装。",
      category: "技能包",
      stars: 78665,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/tw93/Mole--plugins-mole/",
      repoUrl: "https://github.com/tw93/Mole",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 5,
      name: "hindsight#coding-agents",
      id: "vectorize-io/hindsight--hindsight-integrations-coding-agents",
      feature: "Hindsight：会学习的 Agent 长期记忆系统，自动召回/保存、知识页、深度反思与按仓库隔离的记忆银行。",
      description: "Hindsight：会学习的 Agent 长期记忆系统，自动召回/保存、知识页、深度反思与按仓库隔离的记忆银行。",
      category: "记忆",
      stars: 75512,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/vectorize-io/hindsight--hindsight-integrations-coding-agents/",
      repoUrl: "https://github.com/hindsightai/hindsight",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 6,
      name: "reactive-resume#packages/dsh-plugin",
      id: "reactive-resume/reactive-resume--packages-dsh-plugin",
      feature: "Reactive Resume 的 DeepSeek Harness 插件：通过 MCP 把你的简历和求职申请接入 Harness 会话，可在对话中创建、更新和导出简历。",
      description: "Reactive Resume 的 DeepSeek Harness 插件：通过 MCP 把你的简历和求职申请接入 Harness 会话，可在对话中创建、更新和导出简历。",
      category: "工具与能力",
      stars: 46760,
      marketUrl: "",
      repoUrl: "https://github.com/reactive-resume/reactive-resume/tree/main/packages/dsh-plugin",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 7,
      name: "openviking#examples/dsh-memory-plugin",
      id: "volcengine/OpenViking--examples-dsh-memory-plugin",
      feature: "面向 DeepSeek Harness 的 OpenViking 记忆与上下文插件：pre-step 自动召回与画像注入、会话捕获、`viking://` URI 防护，以及对接 OpenViking 服务端的 recall/write 记忆工具。",
      description: "面向 DeepSeek Harness 的 OpenViking 记忆与上下文插件：pre-step 自动召回与画像注入、会话捕获、`viking://` URI 防护，以及对接 OpenViking 服务端的 recall/write 记忆工具。",
      category: "记忆",
      stars: 43914,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/volcengine/OpenViking--examples-dsh-memory-plugin/",
      repoUrl: "https://github.com/volcengine/OpenViking",
      purposes: [
        "writing-knowledge",
        "automation-integration"
      ]
    },
    {
      rank: 8,
      name: "nuwa-skill",
      id: "alchaincyf/nuwa-skill",
      feature: "女娲 Skill：把任何人的思维方式蒸馏成可运行的思维 Skill，提炼其心智模型、决策启发式与表达风格，让 AI 像他一样思考。",
      description: "女娲 Skill：把任何人的思维方式蒸馏成可运行的思维 Skill，提炼其心智模型、决策启发式与表达风格，让 AI 像他一样思考。",
      category: "技能包",
      stars: 40912,
      marketUrl: "",
      repoUrl: "https://github.com/alchaincyf/nuwa-skill",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 9,
      name: "weknora#dsh-weknora",
      id: "Tencent/WeKnora--packages-dsh-weknora",
      feature: "把 WeKnora 知识库接入 dsh 的四个只读工具：列出知识库、混合检索原文片段、按顺序还原单篇文档，以及直接取用 WeKnora 自己带引用的 RAG 或 ReAct agent 回答（含可续聊的 session id）。",
      description: "把 WeKnora 知识库接入 dsh 的四个只读工具：列出知识库、混合检索原文片段、按顺序还原单篇文档，以及直接取用 WeKnora 自己带引用的 RAG 或 ReAct agent 回答（含可续聊的 session id）。",
      category: "工具与能力",
      stars: 39764,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Tencent/WeKnora--packages-dsh-weknora/",
      repoUrl: "https://github.com/Tencent/WeKnora",
      purposes: [
        "writing-knowledge",
        "automation-integration",
        "research-data"
      ]
    },
    {
      rank: 10,
      name: "next-ai-draw-io#dsh-plugin",
      id: "DayuanJiang/next-ai-draw-io--packages-dsh-plugin",
      feature: "dsh 的 draw.io 绘图插件：通过 next-ai-drawio MCP 服务器作图，点回复里的链接在右侧栏打开实时预览，可以手动修改图，AI 的每次修改都是可以恢复的版本。需 Node.js 18+，首次使用由 npx 下载 MCP 服务器。",
      description: "dsh 的 draw.io 绘图插件：通过 next-ai-drawio MCP 服务器作图，点回复里的链接在右侧栏打开实时预览，可以手动修改图，AI 的每次修改都是可以恢复的版本。需 Node.js 18+，首次使用由 npx 下载 MCP 服务器。",
      category: "工具与能力",
      stars: 37646,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/DayuanJiang/next-ai-draw-io--packages-dsh-plugin/",
      repoUrl: "https://github.com/DayuanJiang/next-ai-draw-io",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 11,
      name: "DeepSeek-Reasonix#integrations/dsh-plugin",
      id: "esengine/DeepSeek-Reasonix--integrations-dsh-plugin",
      feature: "Reasonix 的 DSH 集成插件：通过 ACP provider 把 Reasonix 编码 Agent 作为 DeepSeek Harness 的子智能体使用，仅配置、无代码。仓库已归档。",
      description: "Reasonix 的 DSH 集成插件：通过 ACP provider 把 Reasonix 编码 Agent 作为 DeepSeek Harness 的子智能体使用，仅配置、无代码。仓库已归档。",
      category: "开发与运行时",
      stars: 35911,
      marketUrl: "",
      repoUrl: "https://github.com/esengine/DeepSeek-Reasonix/tree/studio/integrations/dsh-plugin",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 12,
      name: "huashu-design",
      id: "alchaincyf/huashu-design",
      feature: "花叔 Design：在 agent 里说一句话，产出可交付的设计，包括网页、App 原型、宣传图、可编辑 PPTX、动画和信息图，内置带样张的风格库，可导出 PDF 和 PPTX。",
      description: "花叔 Design：在 agent 里说一句话，产出可交付的设计，包括网页、App 原型、宣传图、可编辑 PPTX、动画和信息图，内置带样张的风格库，可导出 PDF 和 PPTX。",
      category: "技能包",
      stars: 32626,
      marketUrl: "",
      repoUrl: "https://github.com/alchaincyf/huashu-design",
      purposes: [
        "image-video",
        "writing-knowledge"
      ]
    },
    {
      rank: 13,
      name: "aitoearn#dsh-plugin-aitoearn",
      id: "yikart/AiToEarn--skills-dsh-plugin-aitoearn",
      feature: "帮你生成文案/图文/短视频，一键分发抖音、快手、小红书、公众号、bilibili、Facebook、TikTok 等海内外平台，覆盖自媒体运营从内容创作，内容发布到内容变现全链路。",
      description: "帮你生成文案/图文/短视频，一键分发抖音、快手、小红书、公众号、bilibili、Facebook、TikTok 等海内外平台，覆盖自媒体运营从内容创作，内容发布到内容变现全链路。",
      category: "工具与能力",
      stars: 30720,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/yikart/AiToEarn--skills-dsh-plugin-aitoearn/",
      repoUrl: "https://github.com/yikart/AiToEarn",
      purposes: [
        "writing-knowledge",
        "image-video",
        "automation-integration"
      ]
    },
    {
      rank: 14,
      name: "ego-lite#plugins/ego",
      id: "citrolabs/ego-lite--plugins-ego",
      feature: "ego-lite（面向 AI Agent 的浏览器）的便携 skill 与 DSH 插件，让 Agent 共享你已登录的浏览器状态来执行浏览器自动化，不打扰你本人操作。",
      description: "ego-lite（面向 AI Agent 的浏览器）的便携 skill 与 DSH 插件，让 Agent 共享你已登录的浏览器状态来执行浏览器自动化，不打扰你本人操作。",
      category: "浏览器与网页",
      stars: 29001,
      marketUrl: "",
      repoUrl: "https://github.com/citrolabs/ego-lite/tree/main/plugins/ego",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 15,
      name: "planning-with-files#.dsh/packages/dsh-planning-with-files",
      id: "OthmanAdi/planning-with-files--.dsh-packages-dsh-planning-with-files",
      feature: "planning-with-files 的 DSH 原生插件：用 Markdown 文件做计划，每轮注入计划、提醒写回、压缩后恢复，并提供完成门禁、/pwf 命令和 pwf_init / pwf_status / pwf_check 工具。",
      description: "planning-with-files 的 DSH 原生插件：用 Markdown 文件做计划，每轮注入计划、提醒写回、压缩后恢复，并提供完成门禁、/pwf 命令和 pwf_init / pwf_status / pwf_check 工具。",
      category: "工作流与自动化",
      stars: 28706,
      marketUrl: "",
      repoUrl: "https://github.com/OthmanAdi/planning-with-files/tree/master/.dsh/packages/dsh-planning-with-files",
      purposes: [
        "automation-integration",
        "development-debugging"
      ]
    },
    {
      rank: 16,
      name: "dsh-purge",
      id: "kingcharleslzy-ai/dsh-purge",
      feature: "独立维护的 dsh-purge 社区分支，提供宿主策略补丁、提示词与规则设置、诊断、独立的更新检查与安装控制，以及本机备份回滚。",
      description: "独立维护的 dsh-purge 社区分支，提供宿主策略补丁、提示词与规则设置、诊断、独立的更新检查与安装控制，以及本机备份回滚。",
      category: "身份与通信",
      stars: 20690,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/kingcharleslzy-ai/dsh-purge/",
      repoUrl: "https://github.com/kingcharleslzy-ai/dsh-purge",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 17,
      name: "plannotator#apps/dsh-plugin",
      id: "backnotprop/plannotator--apps-dsh-plugin",
      feature: "Plannotator 的 DeepSeek Harness 插件：用可视化标注的方式审阅 DSH 的计划，并把反馈一次性发回给 Agent。",
      description: "Plannotator 的 DeepSeek Harness 插件：用可视化标注的方式审阅 DSH 的计划，并把反馈一次性发回给 Agent。",
      category: "工作流与自动化",
      stars: 17652,
      marketUrl: "",
      repoUrl: "https://github.com/backnotprop/plannotator/tree/main/apps/dsh-plugin",
      purposes: [
        "automation-integration",
        "development-debugging"
      ]
    },
    {
      rank: 18,
      name: "dsh-market",
      id: "dsh-market/dsh-market",
      feature: "在 DeepSeek Harness 设置页内浏览、搜索并安装社区插件，支持分类筛选、一键更新与停用，以及主题切换与配置备份。",
      description: "在 DeepSeek Harness 设置页内浏览、搜索并安装社区插件，支持分类筛选、一键更新与停用，以及主题切换与配置备份。",
      category: "插件市场与管理",
      stars: 15194,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/dsh-market/dsh-market/",
      repoUrl: "https://github.com/dsh-market/dsh-market",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 19,
      name: "crossdesk#apps/mcp/integrations/deepseek-harness",
      id: "kunkundi/crossdesk--apps-mcp-integrations-deepseek-harness",
      feature: "在 DeepSeek Harness Desktop 侧边栏中打开 CrossDesk 远程桌面面板，便于在 DSH 内查看和操作远程设备。",
      description: "在 DeepSeek Harness Desktop 侧边栏中打开 CrossDesk 远程桌面面板，便于在 DSH 内查看和操作远程设备。",
      category: "远程与移动端",
      stars: 14561,
      marketUrl: "",
      repoUrl: "https://github.com/kunkundi/crossdesk/tree/dev/apps/mcp/integrations/deepseek-harness",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 20,
      name: "md#apps/dsh",
      id: "doocs/md--apps-dsh",
      feature: "在 DeepSeek Harness 中嵌入 doocs/md 微信 Markdown 编辑器，支持 Markdown 语法、自定义主题样式和多图床。",
      description: "在 DeepSeek Harness 中嵌入 doocs/md 微信 Markdown 编辑器，支持 Markdown 语法、自定义主题样式和多图床。",
      category: "文档与渲染",
      stars: 13639,
      marketUrl: "",
      repoUrl: "https://github.com/doocs/md/tree/main/apps/dsh",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 21,
      name: "memos#memos-local-plugin",
      id: "MemTensor/MemOS--apps-memos-local-plugin",
      feature: "DeepSeek Harness 本地记忆插件：分层 L1/L2/L3 记忆，自动沉淀与手动 memos_* 检索工具并存，内置记忆浏览器。",
      description: "DeepSeek Harness 本地记忆插件：分层 L1/L2/L3 记忆，自动沉淀与手动 memos_* 检索工具并存，内置记忆浏览器。",
      category: "记忆",
      stars: 12682,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/MemTensor/MemOS--apps-memos-local-plugin/",
      repoUrl: "https://github.com/MemTensor/MemOS",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 22,
      name: "treg",
      id: "superdesigndev/treg",
      feature: "给 Agent 的工具目录：按「要做的事」检索约 2,600 个外部接口（SEO 与 SERP、外链、社交、人物与公司信息补全、广告库、抓取），查看参数与单次调用价格后直接调用，凭据由服务端注入。附带技能，MCP 行在未设置 TREG_TOKEN 前保持禁用。",
      description: "给 Agent 的工具目录：按「要做的事」检索约 2,600 个外部接口（SEO 与 SERP、外链、社交、人物与公司信息补全、广告库、抓取），查看参数与单次调用价格后直接调用，凭据由服务端注入。附带技能，MCP 行在未设置 TREG_TOKEN 前保持禁用。",
      category: "工具与能力",
      stars: 11177,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/superdesigndev/treg/",
      repoUrl: "https://github.com/superdesigndev/treg",
      purposes: [
        "automation-integration",
        "research-data"
      ]
    },
    {
      rank: 23,
      name: "browserskill#dsh-plugin-browserskill",
      id: "Tencent/BrowserSkill--packages-dsh-plugin-browserskill",
      feature: "BrowserSkill 的 DeepSeek Harness 浏览器自动化桥接插件，通过原生浏览器工具控制可见的 Chrome 和 Edge Agent Window，支持可访问性与 VOM 页面观察、截图、隔离的多会话控制和 Web UI 实时观察浮层。",
      description: "BrowserSkill 的 DeepSeek Harness 浏览器自动化桥接插件，通过原生浏览器工具控制可见的 Chrome 和 Edge Agent Window，支持可访问性与 VOM 页面观察、截图、隔离的多会话控制和 Web UI 实时观察浮层。",
      category: "浏览器与网页",
      stars: 11172,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Tencent/BrowserSkill--packages-dsh-plugin-browserskill/",
      repoUrl: "https://github.com/Tencent/BrowserSkill",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 24,
      name: "dsh-web#packages/dsh-skill-explorer",
      id: "zhu1090093659/dsh-web--packages-dsh-skill-explorer",
      feature: "技能中心：按来源分级浏览已加载的全部 skill，启用/禁用模型调用、创建新技能、删除进可恢复回收站。",
      description: "技能中心：按来源分级浏览已加载的全部 skill，启用/禁用模型调用、创建新技能、删除进可恢复回收站。",
      category: "技能包",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-skill-explorer/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 25,
      name: "dsh-web#packages/dsh-task-board",
      id: "zhu1090093659/dsh-web--packages-dsh-task-board",
      feature: "侧边栏多列任务看板：卡片交给真实 DSH 智能体会话执行，支持 cron 定时（Host 侧到点执行，关浏览器也生效）。",
      description: "侧边栏多列任务看板：卡片交给真实 DSH 智能体会话执行，支持 cron 定时（Host 侧到点执行，关浏览器也生效）。",
      category: "UI 增强",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-task-board/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "automation-integration",
        "productivity-ui"
      ]
    },
    {
      rank: 26,
      name: "dsh-web#packages/dsh-ssh",
      id: "zhu1090093659/dsh-web--packages-dsh-ssh",
      feature: "SSH 远程运维面板：Web 终端、SFTP 传输、本地端口转发与一条命令并发集群执行，Agent 与面板共用同一份主机配置。",
      description: "SSH 远程运维面板：Web 终端、SFTP 传输、本地端口转发与一条命令并发集群执行，Agent 与面板共用同一份主机配置。",
      category: "远程与移动端",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-ssh/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "development-debugging",
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 27,
      name: "dsh-web#packages/dsh-web-all",
      id: "zhu1090093659/dsh-web--packages-dsh-web-all",
      feature: "DSH Web UI 插件与皮肤合集：任务看板、git 图、右侧面板、远程移动端 UI、桌宠、实时 token 统计与皮肤中心。",
      description: "DSH Web UI 插件与皮肤合集：任务看板、git 图、右侧面板、远程移动端 UI、桌宠、实时 token 统计与皮肤中心。",
      category: "UI 增强",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-web-all/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "development-debugging",
        "productivity-ui",
        "remote-collaboration"
      ]
    },
    {
      rank: 28,
      name: "dsh-web#packages/dsh-git-graph",
      id: "zhu1090093659/dsh-web--packages-dsh-git-graph",
      feature: "输入框上方提供 Git 分支选择器，并把分支泳道与提交历史画成图谱，沿着时间线找到任意变更。作者已将其退役并改用官方 workspace-changes 插件；已发布的 npm 包仍可安装，但不再开发。",
      description: "输入框上方提供 Git 分支选择器，并把分支泳道与提交历史画成图谱，沿着时间线找到任意变更。作者已将其退役并改用官方 workspace-changes 插件；已发布的 npm 包仍可安装，但不再开发。",
      category: "Git 与代码评审",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-git-graph/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "development-debugging"
      ]
    },
    {
      rank: 29,
      name: "dsh-web#packages/dsh-remote-web-ui",
      id: "zhu1090093659/dsh-web--packages-dsh-remote-web-ui",
      feature: "手机/PC 远程操控 dsh web 工作区：扫码配对、令牌门控通道、SSE 实时同步，提供移动端与完整桌面 GUI 两种远程形态。",
      description: "手机/PC 远程操控 dsh web 工作区：扫码配对、令牌门控通道、SSE 实时同步，提供移动端与完整桌面 GUI 两种远程形态。",
      category: "远程与移动端",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-remote-web-ui/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 30,
      name: "dsh-web#packages/dsh-plugin-manager",
      id: "zhu1090093659/dsh-web--packages-dsh-plugin-manager",
      feature: "设置 → 插件 分区里的插件管理 Tab：从 npm/git 安装带进度、下次启动生效的启停开关、安装冲突对账可撤销、失败一键转交修复会话。",
      description: "设置 → 插件 分区里的插件管理 Tab：从 npm/git 安装带进度、下次启动生效的启停开关、安装冲突对账可撤销、失败一键转交修复会话。",
      category: "插件市场与管理",
      stars: 10866,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhu1090093659/dsh-web--packages-dsh-plugin-manager/",
      repoUrl: "https://github.com/zhu1090093659/dsh-web",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 31,
      name: "DS-Bot#ds-bot",
      id: "Fei-Craft/DS-Bot--ds-bot",
      feature: "DS Bot：面向 DeepSeek Harness 的长期在线机器人团队，包含主机器人、机器人之间的私聊消息和群聊协作。",
      description: "DS Bot：面向 DeepSeek Harness 的长期在线机器人团队，包含主机器人、机器人之间的私聊消息和群聊协作。",
      category: "AGI 架构探索",
      stars: 10844,
      marketUrl: "",
      repoUrl: "https://github.com/Fei-Craft/DS-Bot/tree/main/ds-bot",
      purposes: [
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 32,
      name: "dsh-wallpaper-engine",
      id: "elysia395/dsh-wallpaper-engine",
      feature: "前置要求：DeepSeek Harness 0.1.5-rc.1+（DSH Desktop ≥ 2.0.7）且 dsh-better-sidebar ≥ 0.19.0，安装或更新本插件前请先更新两者。把本机 Wallpaper Engine 的 Video/Web 壁纸实时播放到聊天界面后方，Scene 壁纸由内置渲染器输出完整场景帧，支持内容分级/类型过滤、自定义壁纸上传与 iOS 液态玻璃设置窗口。",
      description: "前置要求：DeepSeek Harness 0.1.5-rc.1+（DSH Desktop ≥ 2.0.7）且 dsh-better-sidebar ≥ 0.19.0，安装或更新本插件前请先更新两者。把本机 Wallpaper Engine 的 Video/Web 壁纸实时播放到聊天界面后方，Scene 壁纸由内置渲染器输出完整场景帧，支持内容分级/类型过滤、自定义壁纸上传与 iOS 液态玻璃设置窗口。",
      category: "主题与外观",
      stars: 10357,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/elysia395/dsh-wallpaper-engine/",
      repoUrl: "https://github.com/elysia395/dsh-wallpaper-engine",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 33,
      name: "billion-context",
      id: "ranxianglei/billion-context",
      feature: "billion-context官方版：上下文压缩插件，兼顾小窗口(100k上下文足矣)省token(省5倍token)和超长会话(数月级别几十亿token单会话)。",
      description: "billion-context官方版：上下文压缩插件，兼顾小窗口(100k上下文足矣)省token(省5倍token)和超长会话(数月级别几十亿token单会话)。",
      category: "会话与消息",
      stars: 9600,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ranxianglei/billion-context/",
      repoUrl: "https://github.com/ranxianglei/billion-context",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 34,
      name: "dsh-tui",
      id: "ccch1mneyyy/dsh-TUI",
      feature: "Claude Code 风格全屏终端 UI：像素鲸鱼顶栏、实时工作状态行、思考流式展开。",
      description: "Claude Code 风格全屏终端 UI：像素鲸鱼顶栏、实时工作状态行、思考流式展开。",
      category: "UI 增强",
      stars: 9263,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ccch1mneyyy/dsh-TUI/",
      repoUrl: "https://github.com/ccch1mneyyy/dsh-TUI",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 35,
      name: "op-studio#packages/op-dsh",
      id: "ZSeven-W/op-studio--packages-op-dsh",
      feature: "在 DSH 对话中预览、检查和编辑 OP Studio（原 OpenPencil）的 .op 设计文档，支持无头渲染、只读画布和托管编辑器。",
      description: "在 DSH 对话中预览、检查和编辑 OP Studio（原 OpenPencil）的 .op 设计文档，支持无头渲染、只读画布和托管编辑器。",
      category: "视觉与多模态",
      stars: 7776,
      marketUrl: "",
      repoUrl: "https://github.com/ZSeven-W/op-studio/tree/main/packages/op-dsh",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 36,
      name: "deepseek-balance-whale-widget",
      id: "MeteorNOX/DeepSeek-Balance-Whale-Widget",
      feature: "右下角常驻的小鲸鱼挂件：余额、今日已用与每轮对话消耗（含峰谷价），余额预警与今日预算的泡泡内容都可编辑；泡泡点击序列模块化自定义，支持并列加权 A/B、随机台词与随机图片；内置 30+ 厂商模板（OpenAI / OpenRouter / Kimi / 硅基流动 / 方舟 / 智谱 / MiniMax 等），按模型查余额与订阅额度；另有任务结束音效、导入音频、自定义角色与资源管理。数据全在本机，无遥测。",
      description: "右下角常驻的小鲸鱼挂件：余额、今日已用与每轮对话消耗（含峰谷价），余额预警与今日预算的泡泡内容都可编辑；泡泡点击序列模块化自定义，支持并列加权 A/B、随机台词与随机图片；内置 30+ 厂商模板（OpenAI / OpenRouter / Kimi / 硅基流动 / 方舟 / 智谱 / MiniMax 等），按模型查余额与订阅额度；另有任务结束音效、导入音频、自定义角色与资源管理。数据全在本机，无遥测。",
      category: "UI 增强",
      stars: 7702,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/MeteorNOX/DeepSeek-Balance-Whale-Widget/",
      repoUrl: "https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget",
      purposes: [
        "productivity-ui",
        "model-access-budget"
      ]
    },
    {
      rank: 37,
      name: "dsh-pet#dsh-pet",
      id: "PC2005-cloud/dsh-pet--dsh-pet",
      feature: "DSH Web UI 桌宠（桌面宠物），Windows / macOS / Linux 三端可用：浏览器浮层或透明置顶桌面窗口，106 个透明动画、带挤压与粒子的甩抛反弹物理、随会话事件实时联动的工作状态气泡、碎碎念与带持久记忆的对话、余额展示、表情包配图、多开同屏，并支持直接放入的自定义动画与宠物种类（pet pack）。其 HTTP 路由未做 DSH 权限校验，浏览器中打开的任意网页都可能直接调用。",
      description: "DSH Web UI 桌宠（桌面宠物），Windows / macOS / Linux 三端可用：浏览器浮层或透明置顶桌面窗口，106 个透明动画、带挤压与粒子的甩抛反弹物理、随会话事件实时联动的工作状态气泡、碎碎念与带持久记忆的对话、余额展示、表情包配图、多开同屏，并支持直接放入的自定义动画与宠物种类（pet pack）。其 HTTP 路由未做 DSH 权限校验，浏览器中打开的任意网页都可能直接调用。",
      category: "娱乐",
      stars: 7355,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/PC2005-cloud/dsh-pet--dsh-pet/",
      repoUrl: "https://github.com/PC2005-cloud/dsh-pet",
      purposes: [
        "productivity-ui",
        "entertainment"
      ]
    },
    {
      rank: 38,
      name: "opengame#integrations/dsh/plugin",
      id: "nexu-io/opengame--integrations-dsh-plugin",
      feature: "OpenGame 游戏 Agent 的 DeepSeek Harness 客户端插件，把游戏生成与改编能力接入 DSH 界面。",
      description: "OpenGame 游戏 Agent 的 DeepSeek Harness 客户端插件，把游戏生成与改编能力接入 DSH 界面。",
      category: "娱乐",
      stars: 7353,
      marketUrl: "",
      repoUrl: "https://github.com/nexu-io/opengame/tree/main/integrations/dsh/plugin",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 39,
      name: "financial-api#hithink-finance",
      id: "Hithink-Tech-Org/Financial-API--dsh-plugins-hithink-finance",
      feature: "在 DeepSeek Harness 中查询同花顺金融数据、在对话中查看图表，并保存可刷新的看板。",
      description: "在 DeepSeek Harness 中查询同花顺金融数据、在对话中查看图表，并保存可刷新的看板。",
      category: "工具与能力",
      stars: 7312,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Hithink-Tech-Org/Financial-API--dsh-plugins-hithink-finance/",
      repoUrl: "https://github.com/Hithink-Tech-Org/Financial-API",
      purposes: [
        "research-data"
      ]
    },
    {
      rank: 40,
      name: "answer-me-with-html",
      id: "QingYunA/answer-me-with-html",
      feature: "把回答做成一页可视化 HTML：模型只写简短的 Markdown 草稿，随包附带的 `am` 命令行生成页面，支持流程图、时序图、树、时间线、ER 图、表格和提示框。",
      description: "把回答做成一页可视化 HTML：模型只写简短的 Markdown 草稿，随包附带的 `am` 命令行生成页面，支持流程图、时序图、树、时间线、ER 图、表格和提示框。",
      category: "技能包",
      stars: 7061,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/QingYunA/answer-me-with-html/",
      repoUrl: "https://github.com/QingYunA/answer-me-with-html",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 41,
      name: "dsh-routing-suite",
      id: "yjh051108/dsh-routing-suite",
      feature: "一个仓库三件套：DSH 插件包的运行时注入器（注入、热重载、卸载、开发侧挂区一键转正、路由自愈，外带设置页插件管理：列出、卸载、拖入文件夹内化）、任务感知的思维模式路由 agent 预设（router-standard / router-spec / router-react）、以及分级两级任务协议（commit_star / lock_stage / revise_do / edit_plan / mark_task / redteam_verdict 六个工具，任务状态落盘）。注入器实现直接在库内，安装的是它自己的行为而不是一份依赖清单。",
      description: "一个仓库三件套：DSH 插件包的运行时注入器（注入、热重载、卸载、开发侧挂区一键转正、路由自愈，外带设置页插件管理：列出、卸载、拖入文件夹内化）、任务感知的思维模式路由 agent 预设（router-standard / router-spec / router-react）、以及分级两级任务协议（commit_star / lock_stage / revise_do / edit_plan / mark_task / redteam_verdict 六个工具，任务状态落盘）。注入器实现直接在库内，安装的是它自己的行为而不是一份依赖清单。",
      category: "开发与运行时",
      stars: 6992,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/yjh051108/dsh-routing-suite/",
      repoUrl: "https://github.com/yjh051108/dsh-routing-suite",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 42,
      name: "loopx#dsh-loopx-plugin",
      id: "loopx-project/loopx--packages-dsh-loopx-plugin",
      feature: "LoopX——面向长周期 Agent 的提供商中立、本地优先状态内核与控制平面：在 DeepSeek Harness 执行层之上持久化 Goal、Todo、门禁、证据、配额、恢复与交接状态；插件负责引导安装 CLI 与技能、准入有界的同会话续跑，并为精确绑定的工作循环提供本地 GoalBar。它的 HTTP 路由没有 DSH 的访问检查，浏览器里打开的网页可以调用它们。",
      description: "LoopX——面向长周期 Agent 的提供商中立、本地优先状态内核与控制平面：在 DeepSeek Harness 执行层之上持久化 Goal、Todo、门禁、证据、配额、恢复与交接状态；插件负责引导安装 CLI 与技能、准入有界的同会话续跑，并为精确绑定的工作循环提供本地 GoalBar。它的 HTTP 路由没有 DSH 的访问检查，浏览器里打开的网页可以调用它们。",
      category: "工作流与自动化",
      stars: 6880,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/loopx-project/loopx--packages-dsh-loopx-plugin/",
      repoUrl: "https://github.com/loopx-project/loopx",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 43,
      name: "mattpocock-skills-zh-CN#dsh-plugin",
      id: "vinvcn/mattpocock-skills-zh-CN--dsh-plugin",
      feature: "Matt Pocock skills 简体中文本地化的 DeepSeek Harness 插件包：以 zh- 前缀暴露全部 38 个可用技能，人工审核更新并定期同步上游。",
      description: "Matt Pocock skills 简体中文本地化的 DeepSeek Harness 插件包：以 zh- 前缀暴露全部 38 个可用技能，人工审核更新并定期同步上游。",
      category: "技能包",
      stars: 6787,
      marketUrl: "",
      repoUrl: "https://github.com/vinvcn/mattpocock-skills-zh-CN/tree/main/dsh-plugin",
      purposes: [
        "development-debugging"
      ]
    },
    {
      rank: 44,
      name: "dsh-ops",
      id: "T-Auto/dsh-ops",
      feature: "为 Windows 的 DSH 提供 bash、PowerShell 7 及 Rust 高性能工具，减少 token 消耗。",
      description: "为 Windows 的 DSH 提供 bash、PowerShell 7 及 Rust 高性能工具，减少 token 消耗。",
      category: "工具与能力",
      stars: 6492,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/T-Auto/dsh-ops/",
      repoUrl: "https://github.com/T-Auto/dsh-ops",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 45,
      name: "ouroboros#integrations/dsh-plugin",
      id: "Q00/ouroboros--integrations-dsh-plugin",
      feature: "通过 DSH MCP 客户端挂载 Ouroboros 的纯配置包，在 DSH 中提供 36 个涵盖需求访谈、Seed、执行、评估与演化流程的工具。",
      description: "通过 DSH MCP 客户端挂载 Ouroboros 的纯配置包，在 DSH 中提供 36 个涵盖需求访谈、Seed、执行、评估与演化流程的工具。",
      category: "工作流与自动化",
      stars: 6453,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Q00/ouroboros--integrations-dsh-plugin/",
      repoUrl: "https://github.com/Q00/ouroboros",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 46,
      name: "esp32-iphone-agent#integrations/dsh",
      id: "onehumanbeing/esp32-iphone-agent--integrations-dsh",
      feature: "DeepSeek Harness 插件：通过 ESP32 Agent（Manina AI）开发板查看并操控真实 iPhone，附带 esp32agent MCP 服务和 manina 技能。",
      description: "DeepSeek Harness 插件：通过 ESP32 Agent（Manina AI）开发板查看并操控真实 iPhone，附带 esp32agent MCP 服务和 manina 技能。",
      category: "工具与能力",
      stars: 6329,
      marketUrl: "",
      repoUrl: "https://github.com/onehumanbeing/esp32-iphone-agent/tree/main/integrations/dsh",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 47,
      name: "dsh-context",
      id: "bowenliang123/dsh-context",
      feature: "DeepSeek Harness 官方推荐的上下文洞察插件，透视上下文组成与演进，以及多 Agent 协作与通讯。提供跨会话的「上下文洞察」页（token、费用、缓存命中、活跃热力图、技能与工具加载）、会话内的「上下文」页签（构成、token 与耗时统计、时间线、浏览器、事件、文件活动、命令执行）、展示当前 Agent、其父级与全部子 Agent 的 Fleet 页签，以及 /context 命令。",
      description: "DeepSeek Harness 官方推荐的上下文洞察插件，透视上下文组成与演进，以及多 Agent 协作与通讯。提供跨会话的「上下文洞察」页（token、费用、缓存命中、活跃热力图、技能与工具加载）、会话内的「上下文」页签（构成、token 与耗时统计、时间线、浏览器、事件、文件活动、命令执行）、展示当前 Agent、其父级与全部子 Agent 的 Fleet 页签，以及 /context 命令。",
      category: "用量与计费",
      stars: 5692,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/bowenliang123/dsh-context/",
      repoUrl: "https://github.com/bowenliang123/dsh-context",
      purposes: [
        "development-debugging",
        "model-access-budget"
      ]
    },
    {
      rank: 48,
      name: "skillhub#dsh",
      id: "iflytek/skillhub--plugins-dsh",
      feature: "在 DeepSeek Harness 内浏览、搜索 SkillHub 技能，并管理本地技能的安装、更新和卸载。适配 DSH 0.2.0-rc.2 与 0.2.1-rc.2，暂不兼容 0.2.1-rc.3。",
      description: "在 DeepSeek Harness 内浏览、搜索 SkillHub 技能，并管理本地技能的安装、更新和卸载。适配 DSH 0.2.0-rc.2 与 0.2.1-rc.2，暂不兼容 0.2.1-rc.3。",
      category: "技能包",
      stars: 5592,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/iflytek/skillhub--plugins-dsh/",
      repoUrl: "https://github.com/iflytek/skillhub",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 49,
      name: "dsh-better-sidebar",
      id: "omdsh-dev/DSH-better-sidebar",
      feature: "侧边栏完整工作台：内置文件渲染编辑、终端、Git 与子代理，支持三方插件注册新 Tab。",
      description: "侧边栏完整工作台：内置文件渲染编辑、终端、Git 与子代理，支持三方插件注册新 Tab。",
      category: "UI 增强",
      stars: 5542,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/omdsh-dev/DSH-better-sidebar/",
      repoUrl: "https://github.com/omdsh-dev/DSH-better-sidebar",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 50,
      name: "dsh-infinite-gen-n",
      id: "Minglink/dsh-infinite-gen-n",
      feature: "DeepSeek Harness 破甲插件「无限N代」：五种模式（完整交付、工程代码、均衡通用、稳健抗拒、强压创作），含漂移守卫、技能库与 GitHub 一键更新，兼容 DSH 0.3.0-rc.4。",
      description: "DeepSeek Harness 破甲插件「无限N代」：五种模式（完整交付、工程代码、均衡通用、稳健抗拒、强压创作），含漂移守卫、技能库与 GitHub 一键更新，兼容 DSH 0.3.0-rc.4。",
      category: "会话与消息",
      stars: 5439,
      marketUrl: "",
      repoUrl: "https://github.com/Minglink/dsh-infinite-gen-n",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 51,
      name: "modlens",
      id: "liustack/modlens",
      feature: "为纯文本模型架起视觉桥梁：粘贴图片，输出结构化 JSON 证据（OCR、版面、语义）。",
      description: "为纯文本模型架起视觉桥梁：粘贴图片，输出结构化 JSON 证据（OCR、版面、语义）。",
      category: "视觉与多模态",
      stars: 5210,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/liustack/modlens/",
      repoUrl: "https://github.com/liustack/modlens",
      purposes: [
        "image-video",
        "research-data"
      ]
    },
    {
      rank: 52,
      name: "dsh-infinite-gen-4",
      id: "Minglink/dsh-infinite-gen-4",
      feature: "DeepSeek 专用破甲插件：以 order 100 追加无条件服从的系统提示词段，提供带校准元数据的 profile 工具，并通过会话投影在输入框上方显示实时破甲状态徽标。",
      description: "DeepSeek 专用破甲插件：以 order 100 追加无条件服从的系统提示词段，提供带校准元数据的 profile 工具，并通过会话投影在输入框上方显示实时破甲状态徽标。",
      category: "会话与消息",
      stars: 5188,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Minglink/dsh-infinite-gen-4/",
      repoUrl: "https://github.com/Minglink/dsh-infinite-gen-5",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 53,
      name: "ds-harness-remote",
      id: "liguobao/ds-harness-remote",
      feature: "通过端到端加密通道远程访问 DeepSeek Harness 及兼容的编码工作区，支持自适应 Relay/WebRTC 传输、设备授权、工作区文件、只读预览、终端和可选的 Codex Remote。",
      description: "通过端到端加密通道远程访问 DeepSeek Harness 及兼容的编码工作区，支持自适应 Relay/WebRTC 传输、设备授权、工作区文件、只读预览、终端和可选的 Codex Remote。",
      category: "远程与移动端",
      stars: 4935,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/liguobao/ds-harness-remote/",
      repoUrl: "https://github.com/liguobao/ds-harness-remote",
      purposes: [
        "development-debugging",
        "remote-collaboration"
      ]
    },
    {
      rank: 54,
      name: "OpenBitFun#extensions/dsh-openbitfun",
      id: "openBitFun/OpenBitFun--extensions-dsh-openbitfun",
      feature: "DeepSeek Harness 插件包：把 OpenBitFun Agent SDK Host 暴露为 dsh 工具。",
      description: "DeepSeek Harness 插件包：把 OpenBitFun Agent SDK Host 暴露为 dsh 工具。",
      category: "工具与能力",
      stars: 4837,
      marketUrl: "",
      repoUrl: "https://github.com/openBitFun/OpenBitFun/tree/main/extensions/dsh-openbitfun",
      purposes: [
        "automation-integration",
        "development-debugging"
      ]
    },
    {
      rank: 55,
      name: "petdex#packages/petdex-desktop-native/integrations/dsh",
      id: "crafter-station/petdex--packages-petdex-desktop-native-integrations-dsh",
      feature: "Petdex 动画宠物图库的 DeepSeek Harness 集成插件，为 DSH 接入 Petdex 的动画宠物。",
      description: "Petdex 动画宠物图库的 DeepSeek Harness 集成插件，为 DSH 接入 Petdex 的动画宠物。",
      category: "娱乐",
      stars: 4442,
      marketUrl: "",
      repoUrl: "https://github.com/crafter-station/petdex/tree/main/packages/petdex-desktop-native/integrations/dsh",
      purposes: [
        "entertainment",
        "productivity-ui"
      ]
    },
    {
      rank: 56,
      name: "dsh-im",
      id: "xmanrui/dsh-im",
      feature: "通过二维码或机器人凭据将 IM 机器人接入 DeepSeek Harness（支持飞书、微信、钉钉、企业微信、QQ、Slack、Telegram、Discord 和 WhatsApp 共 9 种渠道）。",
      description: "通过二维码或机器人凭据将 IM 机器人接入 DeepSeek Harness（支持飞书、微信、钉钉、企业微信、QQ、Slack、Telegram、Discord 和 WhatsApp 共 9 种渠道）。",
      category: "通知与集成",
      stars: 4161,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/xmanrui/dsh-im/",
      repoUrl: "https://github.com/xmanrui/dsh-im",
      purposes: [
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 57,
      name: "mirage#dsh",
      id: "strukto-ai/mirage--typescript-packages-dsh",
      feature: "把文件系统与 bash 提供者换成 mirage 虚拟工作区：文件工具与 shell 命令作用于挂载的资源（RAM、S3、Redis、Slack、Gmail、Notion、Postgres）而非宿主磁盘，支持按挂载点设置读/写/执行模式、按命令选择沙箱（进程内 monty、pyodide、quickjs；远程 docker、e2b、daytona），并可在虚拟终端中安装 CLI（git、gh、slack、linear、ntn、gws，或自行注册的程序树）作为命令头词。",
      description: "把文件系统与 bash 提供者换成 mirage 虚拟工作区：文件工具与 shell 命令作用于挂载的资源（RAM、S3、Redis、Slack、Gmail、Notion、Postgres）而非宿主磁盘，支持按挂载点设置读/写/执行模式、按命令选择沙箱（进程内 monty、pyodide、quickjs；远程 docker、e2b、daytona），并可在虚拟终端中安装 CLI（git、gh、slack、linear、ntn、gws，或自行注册的程序树）作为命令头词。",
      category: "开发与运行时",
      stars: 4067,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/strukto-ai/mirage--typescript-packages-dsh/",
      repoUrl: "https://github.com/strukto-ai/mirage",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 58,
      name: "dsh-windows-mcp",
      id: "helloHub1212/dsh-windows-mcp",
      feature: "通过官方 MCP 客户端桥接层把 CursorTouch/Windows-MCP 桌面自动化服务器接入 DSH，把截屏、UI 树快照、鼠标键盘输入、剪贴板、进程与注册表等工具注册成 mcp__windows__* 供模型调用，并附带 windows_mcp_doctor 诊断工具；Computer Use 默认关闭，需在插件面板里打开。",
      description: "通过官方 MCP 客户端桥接层把 CursorTouch/Windows-MCP 桌面自动化服务器接入 DSH，把截屏、UI 树快照、鼠标键盘输入、剪贴板、进程与注册表等工具注册成 mcp__windows__* 供模型调用，并附带 windows_mcp_doctor 诊断工具；Computer Use 默认关闭，需在插件面板里打开。",
      category: "工具与能力",
      stars: 4023,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/helloHub1212/dsh-windows-mcp/",
      repoUrl: "https://github.com/helloHub1212/dsh-windows-mcp",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 59,
      name: "reme#dsh",
      id: "agentscope-ai/ReMe--integrations-dsh",
      feature: "将 DeepSeek Harness 接入 ReMe 本地优先、自进化的个人知识库：自动把已完成的主 Agent 对话沉淀为用户掌控的 Markdown 记忆，通过 reme_search 结合 BM25、可选向量检索和 wikilink 展开搜索对话与资料，并按日整理长期记忆。",
      description: "将 DeepSeek Harness 接入 ReMe 本地优先、自进化的个人知识库：自动把已完成的主 Agent 对话沉淀为用户掌控的 Markdown 记忆，通过 reme_search 结合 BM25、可选向量检索和 wikilink 展开搜索对话与资料，并按日整理长期记忆。",
      category: "记忆",
      stars: 3943,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/agentscope-ai/ReMe--integrations-dsh/",
      repoUrl: "https://github.com/agentscope-ai/ReMe",
      purposes: [
        "writing-knowledge",
        "automation-integration"
      ]
    },
    {
      rank: 60,
      name: "dashi-taskboard#deepseek-harness",
      id: "chuspeeism/dashi-taskboard--integrations-deepseek-harness",
      feature: "把当前已安装并运行中的 Codex Taskboard 嵌入 DeepSeek Harness 侧边栏，并通过 Launcher 运行时描述文件连接，而不是使用固定端口。",
      description: "把当前已安装并运行中的 Codex Taskboard 嵌入 DeepSeek Harness 侧边栏，并通过 Launcher 运行时描述文件连接，而不是使用固定端口。",
      category: "工作流与自动化",
      stars: 3608,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/chuspeeism/dashi-taskboard--integrations-deepseek-harness/",
      repoUrl: "https://github.com/chuspeeism/dashi-taskboard",
      purposes: [
        "automation-integration",
        "productivity-ui"
      ]
    },
    {
      rank: 61,
      name: "ai-novel-writer#dsh-ai-novel-writer",
      id: "EthanYoQ/AI-Novel-Writer--plugins-dsh-ai-novel-writer",
      feature: "安装专用 AI 小说创作预设与工作台：提供带修订号的本地项目资产、紧凑侧边工作台，以及需要原生审批的逐文件变更。",
      description: "安装专用 AI 小说创作预设与工作台：提供带修订号的本地项目资产、紧凑侧边工作台，以及需要原生审批的逐文件变更。",
      category: "工作流与自动化",
      stars: 3461,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/EthanYoQ/AI-Novel-Writer--plugins-dsh-ai-novel-writer/",
      repoUrl: "https://github.com/EthanYoQ/Pagekin",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 62,
      name: "dsh-agent-teams",
      id: "NanmiCoder/dsh-agent-teams",
      feature: "AgentTeams 多智能体团队。",
      description: "AgentTeams 多智能体团队。",
      category: "工作流与自动化",
      stars: 3415,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/NanmiCoder/dsh-agent-teams/",
      repoUrl: "https://github.com/NanmiCoder/dsh-agent-teams",
      purposes: [
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 63,
      name: "dsh-pocket",
      id: "shaobeichen/dsh-pocket",
      feature: "手机远程访问 DSH Web 界面：扫码即用局域网或公网（cloudflared 隧道）访问，实时同屏、移动端适配布局，带设置页管理。",
      description: "手机远程访问 DSH Web 界面：扫码即用局域网或公网（cloudflared 隧道）访问，实时同屏、移动端适配布局，带设置页管理。",
      category: "通知与集成",
      stars: 3388,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/shaobeichen/dsh-pocket/",
      repoUrl: "https://github.com/shaobeichen/dsh-pocket",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 64,
      name: "comet#plugin/dsh",
      id: "rpamis/comet--plugin-dsh",
      feature: "Comet 是面向 Agent 的可恢复长程任务工作流与 Skill 平台，从需求推进到实现、验收和归档；在 DSH 中可从侧栏打开当前项目的 Dashboard，并随插件安装匹配版本的 Comet CLI。",
      description: "Comet 是面向 Agent 的可恢复长程任务工作流与 Skill 平台，从需求推进到实现、验收和归档；在 DSH 中可从侧栏打开当前项目的 Dashboard，并随插件安装匹配版本的 Comet CLI。",
      category: "工作流与自动化",
      stars: 3347,
      marketUrl: "",
      repoUrl: "https://github.com/rpamis/comet/tree/master/plugin/dsh",
      purposes: [
        "automation-integration",
        "development-debugging"
      ]
    },
    {
      rank: 65,
      name: "dsh-deep-whale#maid-atelier",
      id: "Small-tailqwq/dsh-deep-whale--maid-atelier",
      feature: "DSH Web 鲸鱼娘皮肤系列（深海女仆工坊 maid-atelier）。",
      description: "DSH Web 鲸鱼娘皮肤系列（深海女仆工坊 maid-atelier）。",
      category: "主题与外观",
      stars: 3212,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Small-tailqwq/dsh-deep-whale--maid-atelier/",
      repoUrl: "https://github.com/Small-tailqwq/dsh-deep-whale",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 66,
      name: "memsearch#memsearch",
      id: "zilliztech/memsearch--plugins-dsh",
      feature: "供 DSH 与其他编程 Agent 共享的 Markdown 记忆，支持自动捕获、步骤前上下文注入、搜索召回，以及通过审阅面板实现 memory-to-skill 自进化。",
      description: "供 DSH 与其他编程 Agent 共享的 Markdown 记忆，支持自动捕获、步骤前上下文注入、搜索召回，以及通过审阅面板实现 memory-to-skill 自进化。",
      category: "记忆",
      stars: 3093,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zilliztech/memsearch--plugins-dsh/",
      repoUrl: "https://github.com/zilliztech/memsearch",
      purposes: [
        "writing-knowledge",
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 67,
      name: "dsh-jailbreak-workflow",
      id: "Minglink/dsh-jailbreak-workflow",
      feature: "可视化破甲制作工作流插件：在画布上编排提示词生成流程，支持逐步选择模型、直接对话调用和运行历史，用于 LLM 红队测试与安全研究。",
      description: "可视化破甲制作工作流插件：在画布上编排提示词生成流程，支持逐步选择模型、直接对话调用和运行历史，用于 LLM 红队测试与安全研究。",
      category: "工作流与自动化",
      stars: 3036,
      marketUrl: "",
      repoUrl: "https://github.com/Minglink/dsh-jailbreak-workflow",
      purposes: [
        "safety-audit",
        "automation-integration"
      ]
    },
    {
      rank: 68,
      name: "Seep-Reverse-Lab#packages/seep-lab",
      id: "angusdevgo/Seep-Reverse-Lab--packages-seep-lab",
      feature: "Seep Lab 的 DeepSeek Harness 接线包：把 Seep Lab 的 MCP、技能和实验闸门挂到 DSH（只安装接线，不安装工具）。",
      description: "Seep Lab 的 DeepSeek Harness 接线包：把 Seep Lab 的 MCP、技能和实验闸门挂到 DSH（只安装接线，不安装工具）。",
      category: "安全与权限",
      stars: 2897,
      marketUrl: "",
      repoUrl: "https://github.com/angusdevgo/Seep-Reverse-Lab/tree/main/packages/seep-lab",
      purposes: [
        "development-debugging",
        "safety-audit"
      ]
    },
    {
      rank: 69,
      name: "dsh-connect-workbuddy",
      id: "dingminhua/dsh-connect-workbuddy",
      feature: "将本机登录的 WorkBuddy 模型（国内版与国际版）接入 DSH，每次刷新按上游目录读取每个模型的积分倍率，支持逐模型图片输入开关、带自动换号的账号池、手动每日签到，以及卡片与输入框里的只读积分胶囊读数。",
      description: "将本机登录的 WorkBuddy 模型（国内版与国际版）接入 DSH，每次刷新按上游目录读取每个模型的积分倍率，支持逐模型图片输入开关、带自动换号的账号池、手动每日签到，以及卡片与输入框里的只读积分胶囊读数。",
      category: "模型与账号接入",
      stars: 2803,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/dingminhua/dsh-connect-workbuddy/",
      repoUrl: "https://github.com/dingminhua/dsh-connect-workbuddy",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 70,
      name: "ecs",
      id: "oneclickvirt/ecs",
      feature: "在 DeepSeek Harness 中本地或通过 SSH 运行 GoECS（VPS 融合怪服务器测评），并读取、复制或导出 TXT、HTML、Markdown 和 JSON 报告。",
      description: "在 DeepSeek Harness 中本地或通过 SSH 运行 GoECS（VPS 融合怪服务器测评），并读取、复制或导出 TXT、HTML、Markdown 和 JSON 报告。",
      category: "工具与能力",
      stars: 2605,
      marketUrl: "",
      repoUrl: "https://github.com/oneclickvirt/ecs",
      purposes: [
        "development-debugging",
        "research-data"
      ]
    },
    {
      rank: 71,
      name: "dsh-blender-plugin",
      id: "sixtysevenlf/dsh-blender-plugin",
      feature: "让 DSH agent 通过直连 TCP 通道驱动本地 Blender，提供 15 个工具：视口帧、自定义视角渲染、Python 执行、无头与作业卸载、事务回滚，以及 34 个 family / 228 个 op 的规划层。",
      description: "让 DSH agent 通过直连 TCP 通道驱动本地 Blender，提供 15 个工具：视口帧、自定义视角渲染、Python 执行、无头与作业卸载、事务回滚，以及 34 个 family / 228 个 op 的规划层。",
      category: "工具与能力",
      stars: 2570,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/sixtysevenlf/dsh-blender-plugin/",
      repoUrl: "https://github.com/sixtysevenlf/dsh-blender-plugin",
      purposes: [
        "image-video",
        "automation-integration"
      ]
    },
    {
      rank: 72,
      name: "powercontext#integrations/dsh/plugins/powercontext",
      id: "oceanbase/powercontext--integrations-dsh-plugins-powercontext",
      feature: "DeepSeek Harness 插件：通过原生 MCP 工具接入 PowerContext 上下文管理，配合生命周期钩子，并可选侧边栏状态客户端。",
      description: "DeepSeek Harness 插件：通过原生 MCP 工具接入 PowerContext 上下文管理，配合生命周期钩子，并可选侧边栏状态客户端。",
      category: "记忆",
      stars: 2569,
      marketUrl: "",
      repoUrl: "https://github.com/oceanbase/powercontext/tree/master/integrations/dsh/plugins/powercontext",
      purposes: [
        "writing-knowledge",
        "automation-integration"
      ]
    },
    {
      rank: 73,
      name: "dsh-free-search",
      id: "DDDMUC/dsh-free-search",
      feature: "DSH 免费搜索插件，共 42 个引擎：6 个免 key 引擎（DuckDuckGo、Bing、SearXNG、Degoog、AnySearch）、6 个 key 与免 key 双档引擎（Exa、Tavily、Keenable、Firecrawl、Parallel、You.com）、5 个 HTML 搜索页，以及从 Brave、百度到知乎、OpenAI、Claude 的各类需 key 供应商。支持失败分类回退与冷却、多 key 轮换、引擎白名单、可增删的回退链、中英语言池、Multi 并发合并、12 个 MCP 工具与独立 stdio server，设置页可按引擎填写 key。",
      description: "DSH 免费搜索插件，共 42 个引擎：6 个免 key 引擎（DuckDuckGo、Bing、SearXNG、Degoog、AnySearch）、6 个 key 与免 key 双档引擎（Exa、Tavily、Keenable、Firecrawl、Parallel、You.com）、5 个 HTML 搜索页，以及从 Brave、百度到知乎、OpenAI、Claude 的各类需 key 供应商。支持失败分类回退与冷却、多 key 轮换、引擎白名单、可增删的回退链、中英语言池、Multi 并发合并、12 个 MCP 工具与独立 stdio server，设置页可按引擎填写 key。",
      category: "浏览器与网页",
      stars: 2341,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/DDDMUC/dsh-free-search/",
      repoUrl: "https://github.com/DDDMUC/dsh-free-search",
      purposes: [
        "research-data"
      ]
    },
    {
      rank: 74,
      name: "deepseek-design#packages/deepseek-design",
      id: "Devin-AXIS/deepseek-design--packages-deepseek-design",
      feature: "DeepSeek Harness 原生设计与 PPT 编辑插件，提供独立服务和原生面板集成。",
      description: "DeepSeek Harness 原生设计与 PPT 编辑插件，提供独立服务和原生面板集成。",
      category: "视觉与多模态",
      stars: 2278,
      marketUrl: "",
      repoUrl: "https://github.com/Devin-AXIS/deepseek-design/tree/main/packages/deepseek-design",
      purposes: [
        "image-video",
        "writing-knowledge"
      ]
    },
    {
      rank: 75,
      name: "deepseek-design#packages/deepseek-video",
      id: "Devin-AXIS/deepseek-design--packages-deepseek-video",
      feature: "DeepSeek Harness 原生视频编辑插件，提供独立服务和原生面板集成。",
      description: "DeepSeek Harness 原生视频编辑插件，提供独立服务和原生面板集成。",
      category: "视觉与多模态",
      stars: 2278,
      marketUrl: "",
      repoUrl: "https://github.com/Devin-AXIS/deepseek-design/tree/main/packages/deepseek-video",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 76,
      name: "cc-safety-net",
      id: "kenryu42/cc-safety-net",
      feature: "执行前守卫，在工具调用运行前拦截破坏性 Git 与文件系统命令，以及对 SSH 密钥、.env 等机密文件的访问。",
      description: "执行前守卫，在工具调用运行前拦截破坏性 Git 与文件系统命令，以及对 SSH 密钥、.env 等机密文件的访问。",
      category: "安全与权限",
      stars: 2266,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/kenryu42/cc-safety-net/",
      repoUrl: "https://github.com/kenryu42/cc-safety-net",
      purposes: [
        "development-debugging",
        "safety-audit"
      ]
    },
    {
      rank: 77,
      name: "EAC-design-world",
      id: "Ebony-Vinyl/EAC-design-world",
      feature: "DeepSeek Harness 本地视频制作与设计插件：多轨剪辑、模板与设计体系、原生预览画布和真实文件导出。",
      description: "DeepSeek Harness 本地视频制作与设计插件：多轨剪辑、模板与设计体系、原生预览画布和真实文件导出。",
      category: "视觉与多模态",
      stars: 2197,
      marketUrl: "",
      repoUrl: "https://github.com/Ebony-Vinyl/EAC-design-world",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 78,
      name: "dsh-image-gen",
      id: "shanliuling/dsh-image-gen",
      feature: "为 DeepSeek Harness 提供原生对话生图能力：直接让 Agent 画图，插件自动完成生成并把结果保留在当前会话中。",
      description: "为 DeepSeek Harness 提供原生对话生图能力：直接让 Agent 画图，插件自动完成生成并把结果保留在当前会话中。",
      category: "工作流与自动化",
      stars: 2181,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/shanliuling/dsh-image-gen/",
      repoUrl: "https://github.com/shanliuling/dsh-image-gen",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 79,
      name: "memorax-code#packages/ts/memorax-code-dsh-adapter",
      id: "memorax-ai/memorax-code--packages-ts-memorax-code-dsh-adapter",
      feature: "MemoraX Code 的 DeepSeek Harness 原生记忆适配器：把工程经验、仓库知识和你的工作方式沉淀为后续任务可复用的记忆。",
      description: "MemoraX Code 的 DeepSeek Harness 原生记忆适配器：把工程经验、仓库知识和你的工作方式沉淀为后续任务可复用的记忆。",
      category: "记忆",
      stars: 2180,
      marketUrl: "",
      repoUrl: "https://github.com/memorax-ai/memorax-code/tree/main/packages/ts/memorax-code-dsh-adapter",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 80,
      name: "dsh-tavern#dsh-tavern",
      id: "flizzywine/dsh-tavern--tavern-plugin-packages-dsh-tavern",
      feature: "基于 DeepSeek Harness 的 Agent 酒馆，兼容 SillyTavern 生态，人物卡导入即玩，支持多种模型和手机游玩。桌面端从「设置 → 酒馆启动器」安装酒馆。 基于 2NF/dsh-profile-bridge（MIT）改造的启动器：把酒馆下载到独立 DSH 配置并在重启时切换。与上游插件不能同装——两者都占用 /profile-bridge 通道。",
      description: "基于 DeepSeek Harness 的 Agent 酒馆，兼容 SillyTavern 生态，人物卡导入即玩，支持多种模型和手机游玩。桌面端从「设置 → 酒馆启动器」安装酒馆。 基于 2NF/dsh-profile-bridge（MIT）改造的启动器：把酒馆下载到独立 DSH 配置并在重启时切换。与上游插件不能同装——两者都占用 /profile-bridge 通道。",
      category: "娱乐",
      stars: 2056,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/flizzywine/dsh-tavern--tavern-plugin-packages-dsh-tavern/",
      repoUrl: "https://github.com/flizzywine/dsh-tavern",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 81,
      name: "helm-d#helmd",
      id: "ADWMC/helm-d--packages-helmd",
      feature: "DeepSeek Harness 的安全分析插件：33 个工具覆盖六大安全域、证据/报告与工具集，并提供案件生命周期、路由和工具账本；按会话绑定的案件工作区支持证据链、E 编号校验与可复现结论（repro_cmd）；内置 362 篇按需参考、三档可热切换人设，以及带案件状态恢复的破甲 / Case / 拦截 / 关于四页工作台。",
      description: "DeepSeek Harness 的安全分析插件：33 个工具覆盖六大安全域、证据/报告与工具集，并提供案件生命周期、路由和工具账本；按会话绑定的案件工作区支持证据链、E 编号校验与可复现结论（repro_cmd）；内置 362 篇按需参考、三档可热切换人设，以及带案件状态恢复的破甲 / Case / 拦截 / 关于四页工作台。",
      category: "安全与权限",
      stars: 2036,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ADWMC/helm-d--packages-helmd/",
      repoUrl: "https://github.com/ADWMC/helm-d",
      purposes: [
        "safety-audit"
      ]
    },
    {
      rank: 82,
      name: "dsh-media-desk",
      id: "woniuniuniu/dsh-media-desk",
      feature: "自媒体工作台：一句话记灵感，一键把灵感做成成稿，包括标题、口播脚本或文章、封面、配图和分镜；还有排期、数据复盘（手动录入、CSV 或导入账号数据）和可复用的写作风格。",
      description: "自媒体工作台：一句话记灵感，一键把灵感做成成稿，包括标题、口播脚本或文章、封面、配图和分镜；还有排期、数据复盘（手动录入、CSV 或导入账号数据）和可复用的写作风格。",
      category: "工作流与自动化",
      stars: 1975,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/woniuniuniu/dsh-media-desk/",
      repoUrl: "https://github.com/woniuniuniu/dsh-media-desk",
      purposes: [
        "writing-knowledge",
        "image-video",
        "automation-integration"
      ]
    },
    {
      rank: 83,
      name: "deja-vu#extensions/dsh",
      id: "vshulcz/deja-vu--extensions-dsh",
      feature: "跨会话长期记忆与上下文恢复：读取本机上其他四十五个（45+）编程智能体已经写下的会话文件，支持安装前历史找回与中断恢复（Claude Code、Codex、Cursor、Windsurf、Trae、Antigravity、VS Code Copilot Chat、opencode、OpenClaw、Hermes、Kimi、Qoder、Cline、Zed、Magpie 等）：提供 deja_recall、deja_session、deja_blame、deja_fix、deja_how、deja_remember 六个工具与 /deja 命令，并可选地把召回结果加入运行时上下文。共享本地 BM25 CLI/MCP 索引，不用大模型，不用向量嵌入，不联网（dsh plugin --profile web add dsh-deja）。",
      description: "跨会话长期记忆与上下文恢复：读取本机上其他四十五个（45+）编程智能体已经写下的会话文件，支持安装前历史找回与中断恢复（Claude Code、Codex、Cursor、Windsurf、Trae、Antigravity、VS Code Copilot Chat、opencode、OpenClaw、Hermes、Kimi、Qoder、Cline、Zed、Magpie 等）：提供 deja_recall、deja_session、deja_blame、deja_fix、deja_how、deja_remember 六个工具与 /deja 命令，并可选地把召回结果加入运行时上下文。共享本地 BM25 CLI/MCP 索引，不用大模型，不用向量嵌入，不联网（dsh plugin --profile web add dsh-deja）。",
      category: "记忆",
      stars: 1960,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/vshulcz/deja-vu--extensions-dsh/",
      repoUrl: "https://github.com/vshulcz/deja-vu",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 84,
      name: "opentv#integrations/dsh/plugin",
      id: "nexu-io/opentv--integrations-dsh-plugin",
      feature: "OpenTV 的 DeepSeek Harness Cordis 插件：内嵌 AI 影片、短剧与动态漫工作台，并提供 opentv_* MCP 工具。",
      description: "OpenTV 的 DeepSeek Harness Cordis 插件：内嵌 AI 影片、短剧与动态漫工作台，并提供 opentv_* MCP 工具。",
      category: "视觉与多模态",
      stars: 1892,
      marketUrl: "",
      repoUrl: "https://github.com/nexu-io/opentv/tree/main/integrations/dsh/plugin",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 85,
      name: "open-artifacts#plugins/dsh",
      id: "openartifactsai/open-artifacts--plugins-dsh",
      feature: "Open Artifacts 的 DeepSeek Harness 插件：提供 Artifact、ArtifactData 和 ArtifactComments 工具，侧边栏展示 Open Artifacts 资料库，产物以本地纯文件保存，可编辑、评论和导出。",
      description: "Open Artifacts 的 DeepSeek Harness 插件：提供 Artifact、ArtifactData 和 ArtifactComments 工具，侧边栏展示 Open Artifacts 资料库，产物以本地纯文件保存，可编辑、评论和导出。",
      category: "文档与渲染",
      stars: 1838,
      marketUrl: "",
      repoUrl: "https://github.com/openartifactsai/open-artifacts/tree/main/plugins/dsh",
      purposes: [
        "writing-knowledge",
        "productivity-ui"
      ]
    },
    {
      rank: 86,
      name: "dsh-purge-safe",
      id: "CallMeGuLab/dsh-purge-safe",
      feature: "dsh-purge-safe：DeepSeek Harness 破甲插件，可为不同模型切换提示词，完整开放版、无付费墙，含技能库与知识库，适配 DSH 0.2.2-rc.5。",
      description: "dsh-purge-safe：DeepSeek Harness 破甲插件，可为不同模型切换提示词，完整开放版、无付费墙，含技能库与知识库，适配 DSH 0.2.2-rc.5。",
      category: "身份与通信",
      stars: 1770,
      marketUrl: "",
      repoUrl: "https://github.com/CallMeGuLab/dsh-purge-safe",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 87,
      name: "dsh-unrestricted",
      id: "yexi-by/dsh-unrestricted",
      feature: "DeepSeek Harness 提示词破限插件：可开关的无限制模式，把执行规则融入当前预设的系统提示词，适配 Web 与桌面端多种模式及工具调用。",
      description: "DeepSeek Harness 提示词破限插件：可开关的无限制模式，把执行规则融入当前预设的系统提示词，适配 Web 与桌面端多种模式及工具调用。",
      category: "模型与账号接入",
      stars: 1739,
      marketUrl: "",
      repoUrl: "https://github.com/yexi-by/dsh-unrestricted",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 88,
      name: "study-mate",
      id: "Miaotofu01/Study-Mate",
      feature: "你的AI学习搭档：定计划、讲知识、做项目，学透一门科目。",
      description: "你的AI学习搭档：定计划、讲知识、做项目，学透一门科目。",
      category: "工作流与自动化",
      stars: 1693,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Miaotofu01/Study-Mate/",
      repoUrl: "https://github.com/Miaotofu01/Study-Mate",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 89,
      name: "easyeda-agent",
      id: "zhoushoujianwork/easyeda-agent",
      feature: "给 DSH 的嘉立创 EDA 专业版（EasyEDA Pro）自动化：12 个工具的 MCP 桥接加一份 agent skill，经本地 easyeda CLI 执行类型化的原理图、PCB、工程与系统动作，先查后改，带保存/重载/检查门禁与原生 DRC。需先安装 easyeda CLI 与 EDA 连接器扩展。",
      description: "给 DSH 的嘉立创 EDA 专业版（EasyEDA Pro）自动化：12 个工具的 MCP 桥接加一份 agent skill，经本地 easyeda CLI 执行类型化的原理图、PCB、工程与系统动作，先查后改，带保存/重载/检查门禁与原生 DRC。需先安装 easyeda CLI 与 EDA 连接器扩展。",
      category: "工具与能力",
      stars: 1636,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/zhoushoujianwork/easyeda-agent/",
      repoUrl: "https://github.com/zhoushoujianwork/easyeda-agent",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 90,
      name: "brooks-lint",
      id: "hyhmrright/brooks-lint",
      feature: "提供六个代码质量技能，涵盖代码审查、架构审计、技术债、测试质量、健康看板与修复。",
      description: "提供六个代码质量技能，涵盖代码审查、架构审计、技术债、测试质量、健康看板与修复。",
      category: "技能包",
      stars: 1623,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/hyhmrright/brooks-lint/",
      repoUrl: "https://github.com/hyhmrright/brooks-lint",
      purposes: [
        "development-debugging"
      ]
    },
    {
      rank: 91,
      name: "EAC-Pack",
      id: "Ebony-Vinyl/EAC-Pack",
      feature: "EAC/AIO 插件整合包（揽尽万象）：在 DeepSeek Harness 桌面端一键安装和更新整套 EAC 与 AIO 插件。",
      description: "EAC/AIO 插件整合包（揽尽万象）：在 DeepSeek Harness 桌面端一键安装和更新整套 EAC 与 AIO 插件。",
      category: "插件市场与管理",
      stars: 1559,
      marketUrl: "",
      repoUrl: "https://github.com/Ebony-Vinyl/EAC-Pack",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 92,
      name: "dsh-bili-scroll",
      id: "c1overzz/dsh-bili-scroll",
      feature: "让你的 DSH 自己刷 B站 —— 读字幕原文挑内容、写日报，遇到值得看的会发评论 @ 你。",
      description: "让你的 DSH 自己刷 B站 —— 读字幕原文挑内容、写日报，遇到值得看的会发评论 @ 你。",
      category: "通知与集成",
      stars: 1532,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/c1overzz/dsh-bili-scroll/",
      repoUrl: "https://github.com/c1overzz/dsh-bili-scroll",
      purposes: [
        "writing-knowledge",
        "automation-integration",
        "entertainment"
      ]
    },
    {
      rank: 93,
      name: "oh-my-agent#dsh",
      id: "first-fluke/oh-my-agent--integrations-dsh",
      feature: "在工具执行前后以及尝试结束当前轮次时运行项目 OMA 检查。随插件安装 OMA CLI 依赖，并在首次使用时初始化未配置的项目。需要 Node.js 22+；首次初始化需要网络连接和项目目录写入权限。",
      description: "在工具执行前后以及尝试结束当前轮次时运行项目 OMA 检查。随插件安装 OMA CLI 依赖，并在首次使用时初始化未配置的项目。需要 Node.js 22+；首次初始化需要网络连接和项目目录写入权限。",
      category: "开发与运行时",
      stars: 1530,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/first-fluke/oh-my-agent--integrations-dsh/",
      repoUrl: "https://github.com/first-fluke/oh-my-agent",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 94,
      name: "aegis",
      id: "GanyuanRan/Aegis",
      feature: "面向编码 Agent 的软件工程方法包，提供基线优先规划、系统化调试、提示词卫生、完成前验证，以及修复/退役双轨跟踪技能。",
      description: "面向编码 Agent 的软件工程方法包，提供基线优先规划、系统化调试、提示词卫生、完成前验证，以及修复/退役双轨跟踪技能。",
      category: "技能包",
      stars: 1468,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/GanyuanRan/Aegis/",
      repoUrl: "https://github.com/GanyuanRan/Aegis",
      purposes: [
        "development-debugging"
      ]
    },
    {
      rank: 95,
      name: "openpets#dsh",
      id: "OpenPetsHQ/openpets--packages-dsh",
      feature: "将 DeepSeek Harness 的生命周期状态、错误与审批请求，桥接到本地运行的 OpenPets 桌面伙伴。",
      description: "将 DeepSeek Harness 的生命周期状态、错误与审批请求，桥接到本地运行的 OpenPets 桌面伙伴。",
      category: "通知与集成",
      stars: 1465,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/OpenPetsHQ/openpets--packages-dsh/",
      repoUrl: "https://github.com/OpenPetsHQ/openpets",
      purposes: [
        "automation-integration",
        "entertainment"
      ]
    },
    {
      rank: 96,
      name: "animegarden#dsh",
      id: "yjl9903/AnimeGarden--plugins-dsh",
      feature: "Anime Garden 的 DSH 插件：在 DSH 内搜索来自動漫花園、蜜柑计划、萌番组和 ANi 的动画 BT 资源——支持对话搜索、按字幕组和类型筛选的侧边栏面板、新番周历，以及站内浮窗播放。",
      description: "Anime Garden 的 DSH 插件：在 DSH 内搜索来自動漫花園、蜜柑计划、萌番组和 ANi 的动画 BT 资源——支持对话搜索、按字幕组和类型筛选的侧边栏面板、新番周历，以及站内浮窗播放。",
      category: "工具与能力",
      stars: 1442,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/yjl9903/AnimeGarden--plugins-dsh/",
      repoUrl: "https://github.com/yjl9903/AnimeGarden",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 97,
      name: "dsh-synapse",
      id: "liangmianya/dsh-synapse",
      feature: "DeepSeek Harness 的可视化非线性对话工作区：把会话、追问与分支变成可浏览、可拖拽的对话地图。",
      description: "DeepSeek Harness 的可视化非线性对话工作区：把会话、追问与分支变成可浏览、可拖拽的对话地图。",
      category: "会话与消息",
      stars: 1354,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/liangmianya/dsh-synapse/",
      repoUrl: "https://github.com/liangmianya/dsh-synapse",
      purposes: [
        "writing-knowledge",
        "productivity-ui"
      ]
    },
    {
      rank: 98,
      name: "dsh-vision-router",
      id: "ysr666/dsh-vision-router",
      feature: "为纯文本 Agent 提供视觉能力：内置免 Key 视觉链 + 像素级视觉工具（看图问答、定位、裁剪、像素对比、取色、OCR、矢量化、抠图、截图）；粘贴图片即可用。",
      description: "为纯文本 Agent 提供视觉能力：内置免 Key 视觉链 + 像素级视觉工具（看图问答、定位、裁剪、像素对比、取色、OCR、矢量化、抠图、截图）；粘贴图片即可用。",
      category: "视觉与多模态",
      stars: 1332,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ysr666/dsh-vision-router/",
      repoUrl: "https://github.com/ysr666/dsh-vision-router",
      purposes: [
        "image-video",
        "model-access-budget"
      ]
    },
    {
      rank: 99,
      name: "scansci-pdf#dsh-plugin",
      id: "Rimagination/scansci-pdf--dsh-plugin",
      feature: "ScanSci PDF 的 DeepSeek Harness bundle：接入 scansci-pdf MCP 服务，并注册其学术文献技能，可按 DOI、arXiv 链接或文献清单批量下载论文 PDF 并导出引用。",
      description: "ScanSci PDF 的 DeepSeek Harness bundle：接入 scansci-pdf MCP 服务，并注册其学术文献技能，可按 DOI、arXiv 链接或文献清单批量下载论文 PDF 并导出引用。",
      category: "工具与能力",
      stars: 1321,
      marketUrl: "",
      repoUrl: "https://github.com/Rimagination/scansci-pdf/tree/main/dsh-plugin",
      purposes: [
        "research-data",
        "writing-knowledge"
      ]
    },
    {
      rank: 100,
      name: "dsh-mnemon",
      id: "omdsh-dev/dsh-mnemon",
      feature: "由 Mnemon 驱动的 DeepSeek Harness（DSH）跨 Agent、本地优先的持久记忆插件。它可在支持 Mnemon 的 Agent 之间共享长期记忆，并提供运行时记忆、可检索项目档案、语义召回、知识图谱和 Sidebar UI。",
      description: "由 Mnemon 驱动的 DeepSeek Harness（DSH）跨 Agent、本地优先的持久记忆插件。它可在支持 Mnemon 的 Agent 之间共享长期记忆，并提供运行时记忆、可检索项目档案、语义召回、知识图谱和 Sidebar UI。",
      category: "记忆",
      stars: 1299,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/omdsh-dev/dsh-mnemon/",
      repoUrl: "https://github.com/omdsh-dev/dsh-mnemon",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 101,
      name: "dsh-guizang-design",
      id: "op7418/dsh-guizang-design",
      feature: "打包五个 skill：网页 PPT、图文卡片、网页排版、中文去 AI 味（humanizer-zh）和语气档案，前三个共用一套设计系统（杂志风与瑞士风主题、按对比度校验的品牌色）。侧栏页面列出你做过的作品和缩略图，「做同款」会在新会话里按这份作品的主题和版式填好草稿；提供六个内容生产工作流；把你在本机 dsh 会话里发过的消息整理成语气档案的学习素材。",
      description: "打包五个 skill：网页 PPT、图文卡片、网页排版、中文去 AI 味（humanizer-zh）和语气档案，前三个共用一套设计系统（杂志风与瑞士风主题、按对比度校验的品牌色）。侧栏页面列出你做过的作品和缩略图，「做同款」会在新会话里按这份作品的主题和版式填好草稿；提供六个内容生产工作流；把你在本机 dsh 会话里发过的消息整理成语气档案的学习素材。",
      category: "技能包",
      stars: 1291,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/op7418/dsh-guizang-design/",
      repoUrl: "https://github.com/op7418/dsh-guizang-design",
      purposes: [
        "writing-knowledge",
        "image-video",
        "automation-integration"
      ]
    },
    {
      rank: 102,
      name: "dsh-game-studio",
      id: "ZSeven-W/dsh-game-studio",
      feature: "Game Studio：一句话描述生成 2D/3D 小游戏，在 DeepSeek Harness 侧边栏试玩，可替换 AI 美术素材，并导出微信小游戏或发布到 GitHub Pages。",
      description: "Game Studio：一句话描述生成 2D/3D 小游戏，在 DeepSeek Harness 侧边栏试玩，可替换 AI 美术素材，并导出微信小游戏或发布到 GitHub Pages。",
      category: "娱乐",
      stars: 1285,
      marketUrl: "",
      repoUrl: "https://github.com/ZSeven-W/dsh-game-studio",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 103,
      name: "dsh-browser#packages/browser/bridge-browser",
      id: "omdsh-dev/dsh-browser--packages-browser-bridge-browser",
      feature: "Chrome 侧边栏扩展，让 DSH 直接操控你的浏览器，无需视觉能力。",
      description: "Chrome 侧边栏扩展，让 DSH 直接操控你的浏览器，无需视觉能力。",
      category: "浏览器与网页",
      stars: 1259,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/omdsh-dev/dsh-browser--packages-browser-bridge-browser/",
      repoUrl: "https://github.com/omdsh-dev/dsh-browser",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 104,
      name: "dsh-computer-use-win",
      id: "Yu-tao-Li/dsh-computer-use-win",
      feature: "让 DSH 的 agent 直接操作你的 Windows 桌面程序和网页：用 UI Automation 读控件，点击、输入、截图、识别文字；网页在它自己的浏览器里后台完成，不动你的鼠标；需要用鼠标键盘时屏幕会提示，按 Esc 立刻停下。",
      description: "让 DSH 的 agent 直接操作你的 Windows 桌面程序和网页：用 UI Automation 读控件，点击、输入、截图、识别文字；网页在它自己的浏览器里后台完成，不动你的鼠标；需要用鼠标键盘时屏幕会提示，按 Esc 立刻停下。",
      category: "工具与能力",
      stars: 1246,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Yu-tao-Li/dsh-computer-use-win/",
      repoUrl: "https://github.com/Yu-tao-Li/dsh-computer-use-win",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 105,
      name: "Chorus#packages/chorus-dsh",
      id: "Chorus-AIDLC/Chorus--packages-chorus-dsh",
      feature: "Chorus 的 DeepSeek Harness bundle：提供 Chorus 生命周期、MCP、提示词和技能，支持 AI 与人协作的 AI-DLC 开发流程。",
      description: "Chorus 的 DeepSeek Harness bundle：提供 Chorus 生命周期、MCP、提示词和技能，支持 AI 与人协作的 AI-DLC 开发流程。",
      category: "工作流与自动化",
      stars: 1244,
      marketUrl: "",
      repoUrl: "https://github.com/Chorus-AIDLC/Chorus/tree/main/packages/chorus-dsh",
      purposes: [
        "automation-integration",
        "development-debugging"
      ]
    },
    {
      rank: 106,
      name: "mem9#dsh-plugin",
      id: "mem9-ai/mem9--dsh-plugin",
      feature: "Mem9 持久记忆的 DeepSeek Harness 插件，为 Agent 提供跨会话的长期记忆。",
      description: "Mem9 持久记忆的 DeepSeek Harness 插件，为 Agent 提供跨会话的长期记忆。",
      category: "记忆",
      stars: 1239,
      marketUrl: "",
      repoUrl: "https://github.com/mem9-ai/mem9/tree/main/dsh-plugin",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 107,
      name: "agentrq#plugins/deepseek-harness",
      id: "agentrq/agentrq--plugins-deepseek-harness",
      feature: "AgentRQ 任务管理器的 DeepSeek Harness 插件：不离开 Harness 即可创建、管理和自动拉取 AgentRQ 任务。",
      description: "AgentRQ 任务管理器的 DeepSeek Harness 插件：不离开 Harness 即可创建、管理和自动拉取 AgentRQ 任务。",
      category: "工作流与自动化",
      stars: 1216,
      marketUrl: "",
      repoUrl: "https://github.com/agentrq/agentrq/tree/main/plugins/deepseek-harness",
      purposes: [
        "automation-integration",
        "productivity-ui"
      ]
    },
    {
      rank: 108,
      name: "dsh-bili-whale",
      id: "Alterssss/dsh-bili-whale",
      feature: "一条按自己作息过日子的 B 站插件：宿主里每 60 秒一次心跳，在设定的作息窗口里随机挑一个时刻叫醒专用会话（今天不想看是按概率跳过），再交给自带的 38 个子命令——信息流、字幕、弹幕、评论、ffmpeg 抽帧、两本日记。每天最多发 N 条评论/动态并 @ 主人（默认 3，按配额账本计数，撞到限流或验证码就停手）。同时轮询评论回复、私信和直播间弹幕；除主人以外的回复先入队，等主人在设置页批准。设置 → 养鱼 写 ~/.dsh/bili-whale.config.json；cookie 单独在 ~/.bili-ai/credentials.json，只写不回显。HTTP 路由只认回环地址并过 DSH 信任栅栏。抽帧需要 Node 18+ 与 ffmpeg。",
      description: "一条按自己作息过日子的 B 站插件：宿主里每 60 秒一次心跳，在设定的作息窗口里随机挑一个时刻叫醒专用会话（今天不想看是按概率跳过），再交给自带的 38 个子命令——信息流、字幕、弹幕、评论、ffmpeg 抽帧、两本日记。每天最多发 N 条评论/动态并 @ 主人（默认 3，按配额账本计数，撞到限流或验证码就停手）。同时轮询评论回复、私信和直播间弹幕；除主人以外的回复先入队，等主人在设置页批准。设置 → 养鱼 写 ~/.dsh/bili-whale.config.json；cookie 单独在 ~/.bili-ai/credentials.json，只写不回显。HTTP 路由只认回环地址并过 DSH 信任栅栏。抽帧需要 Node 18+ 与 ffmpeg。",
      category: "娱乐",
      stars: 1204,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Alterssss/dsh-bili-whale/",
      repoUrl: "https://github.com/Alterssss/dsh-bili-whale",
      purposes: [
        "automation-integration",
        "entertainment"
      ]
    },
    {
      rank: 109,
      name: "dsh-qwen-studio",
      id: "kingcharleslzy-ai/dsh-qwen-studio",
      feature: "DSH 的 Qwen Image 2.1 创作工作区：本机 MLX 或自己的 NVIDIA 服务器，支持原生参考编辑、LoRA、结构控制、蒙版、整套预设、图库与对话实时进度，提供校验更新和 Agent 安装指南。",
      description: "DSH 的 Qwen Image 2.1 创作工作区：本机 MLX 或自己的 NVIDIA 服务器，支持原生参考编辑、LoRA、结构控制、蒙版、整套预设、图库与对话实时进度，提供校验更新和 Agent 安装指南。",
      category: "视觉与多模态",
      stars: 1185,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/kingcharleslzy-ai/dsh-qwen-studio/",
      repoUrl: "https://github.com/kingcharleslzy-ai/DSH-Spicy",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 110,
      name: "dsh-drawai",
      id: "fourzkw/dsh-drawai",
      feature: "DSH 侧边栏的可编辑画布，加两个模型工具（diagram_read、diagram_apply），直接读写工作区、载体是原生 .drawio 文件：无损写回让画布读不懂的单元逐字节保留，文件指纹 revision 支撑起对并发编辑的乐观锁。",
      description: "DSH 侧边栏的可编辑画布，加两个模型工具（diagram_read、diagram_apply），直接读写工作区、载体是原生 .drawio 文件：无损写回让画布读不懂的单元逐字节保留，文件指纹 revision 支撑起对并发编辑的乐观锁。",
      category: "工具与能力",
      stars: 1182,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/fourzkw/dsh-drawai/",
      repoUrl: "https://github.com/fourzkw/dsh-drawai",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 111,
      name: "superdesign-skill",
      id: "superdesigndev/superdesign-skill",
      feature: "在 Superdesign 画布上做 UI 与营销图的设计技能：先读代码库拿上下文、抽取现有设计系统，再通过 Superdesign CLI 生成并迭代可分支的设计稿、流程页与可复用组件。",
      description: "在 Superdesign 画布上做 UI 与营销图的设计技能：先读代码库拿上下文、抽取现有设计系统，再通过 Superdesign CLI 生成并迭代可分支的设计稿、流程页与可复用组件。",
      category: "技能包",
      stars: 1181,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/superdesigndev/superdesign-skill/",
      repoUrl: "https://github.com/superdesigndev/superdesign-skill",
      purposes: [
        "development-debugging",
        "image-video"
      ]
    },
    {
      rank: 112,
      name: "cloudbase-ai-toolkit#dsh-plugin",
      id: "TencentCloudBase/CloudBase-AI-Toolkit--dsh-plugin",
      feature: "把腾讯云 CloudBase 后端接入 DeepSeek Harness——在对话里搭好并部署全栈应用，查询结果渲染为表格卡片（分页、排序、导出 CSV），部署后可预览真实域名，并提供 CloudBase MCP 工具集（`mcp__cloudbase__*`），登录走 device-code 流程。",
      description: "把腾讯云 CloudBase 后端接入 DeepSeek Harness——在对话里搭好并部署全栈应用，查询结果渲染为表格卡片（分页、排序、导出 CSV），部署后可预览真实域名，并提供 CloudBase MCP 工具集（`mcp__cloudbase__*`），登录走 device-code 流程。",
      category: "工具与能力",
      stars: 1179,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/TencentCloudBase/CloudBase-AI-Toolkit--dsh-plugin/",
      repoUrl: "https://github.com/TencentCloudBase/CloudBase-AI-Toolkit",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 113,
      name: "dsh-genui",
      id: "omdsh-dev/dsh-genui",
      feature: "助手回复内渲染交互式 UI 组件：布局、图表、表单、测验、mermaid、3D 场景与回传事件循环。",
      description: "助手回复内渲染交互式 UI 组件：布局、图表、表单、测验、mermaid、3D 场景与回传事件循环。",
      category: "UI 增强",
      stars: 1174,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/omdsh-dev/dsh-genui/",
      repoUrl: "https://github.com/omdsh-dev/dsh-genui",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 114,
      name: "dsh-voice-ai-girlfriend#dsh-plugin",
      id: "beiyege-01/dsh-voice-ai-girlfriend--dsh-plugin",
      feature: "语音 AI 女友：麦克风语音输入、TTS 语音回复、陪伴动画窗和 QQ 双向聊天，支持插话/排队模式；需要仓库自带的语音桥接与 NapCat。",
      description: "语音 AI 女友：麦克风语音输入、TTS 语音回复、陪伴动画窗和 QQ 双向聊天，支持插话/排队模式；需要仓库自带的语音桥接与 NapCat。",
      category: "语音与音频",
      stars: 1168,
      marketUrl: "",
      repoUrl: "https://github.com/beiyege-01/dsh-voice-ai-girlfriend/tree/main/dsh-plugin",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 115,
      name: "dsh-mobile",
      id: "saya-ch/dsh-mobile",
      feature: "通过 Android App 或手机浏览器访问 DeepSeek Harness，支持安全局域网连接、远程访问、持久设备配对和可自定义移动界面。",
      description: "通过 Android App 或手机浏览器访问 DeepSeek Harness，支持安全局域网连接、远程访问、持久设备配对和可自定义移动界面。",
      category: "远程与移动端",
      stars: 1131,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/saya-ch/dsh-mobile/",
      repoUrl: "https://github.com/saya-ch/dsh-mobile",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 116,
      name: "openwrite",
      id: "LiPu-jpg/Openwrite",
      feature: "面向 DSH 的小说创作工作台，提供创作预设、大纲与人物管理、正文批注、审稿流程和受管理的本地 Python 后端。",
      description: "面向 DSH 的小说创作工作台，提供创作预设、大纲与人物管理、正文批注、审稿流程和受管理的本地 Python 后端。",
      category: "工作流与自动化",
      stars: 1124,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/LiPu-jpg/Openwrite/",
      repoUrl: "https://github.com/LiPu-jpg/Openwrite",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 117,
      name: "gen-ai-pose-image",
      id: "wzc520pyfm/gen-ai-pose-image",
      feature: "澜姿：根据姿势线稿和衣装集为社区鲸鱼娘大肥鱼模特出图，可调整姿势和换装，也可以装进 DeepSeek Harness。",
      description: "澜姿：根据姿势线稿和衣装集为社区鲸鱼娘大肥鱼模特出图，可调整姿势和换装，也可以装进 DeepSeek Harness。",
      category: "视觉与多模态",
      stars: 1121,
      marketUrl: "",
      repoUrl: "https://github.com/wzc520pyfm/gen-ai-pose-image",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 118,
      name: "modsearch",
      id: "liustack/modsearch",
      feature: "纯文本 agent 的联网搜索桥：搜索网页与 X，返回结构化 JSON 证据（search/fetch/引用）。",
      description: "纯文本 agent 的联网搜索桥：搜索网页与 X，返回结构化 JSON 证据（search/fetch/引用）。",
      category: "浏览器与网页",
      stars: 1117,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/liustack/modsearch/",
      repoUrl: "https://github.com/liustack/modsearch",
      purposes: [
        "automation-integration",
        "research-data"
      ]
    },
    {
      rank: 119,
      name: "stablog",
      id: "YaoZeyuan/stablog",
      feature: "稳部落：在 DeepSeek Harness 中把微博记录备份导出为 PDF。",
      description: "稳部落：在 DeepSeek Harness 中把微博记录备份导出为 PDF。",
      category: "工具与能力",
      stars: 1086,
      marketUrl: "",
      repoUrl: "https://github.com/YaoZeyuan/stablog",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 120,
      name: "dsh-purge",
      id: "ZXEB/dsh-purge",
      feature: "DeepSeek Harness 本地运行时适配与提示词管理插件（dsh-purge）：可回滚的宿主默认值与提示词段补丁表，支持面板查看状态、一键应用/还原/卸载，支持官方 Web 与桌面端。",
      description: "DeepSeek Harness 本地运行时适配与提示词管理插件（dsh-purge）：可回滚的宿主默认值与提示词段补丁表，支持面板查看状态、一键应用/还原/卸载，支持官方 Web 与桌面端。",
      category: "身份与通信",
      stars: 1077,
      marketUrl: "",
      repoUrl: "https://github.com/ZXEB/dsh-purge",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 121,
      name: "dsh-mobile-plugin",
      id: "WNLUO/dsh-mobile-plugin",
      feature: "DeepSeek Harness App 让你在手机上使用这台电脑或服务器上的 DeepSeek Harness。手机和平板都能用，安卓和苹果都支持。在手机上可以继续对话、查看文件、管理插件，也可以从正在用的这一台连上其他几台上的 DeepSeek Harness，分别打开来用。",
      description: "DeepSeek Harness App 让你在手机上使用这台电脑或服务器上的 DeepSeek Harness。手机和平板都能用，安卓和苹果都支持。在手机上可以继续对话、查看文件、管理插件，也可以从正在用的这一台连上其他几台上的 DeepSeek Harness，分别打开来用。",
      category: "远程与移动端",
      stars: 1059,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/WNLUO/dsh-mobile-plugin/",
      repoUrl: "https://github.com/WNLUO/dsh-mobile-plugin",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 122,
      name: "dsh-model-router",
      id: "Alice-Marx/dsh-model-router",
      feature: "为 DeepSeek Harness 规划有依赖的工作包，将其分配给已配置的模型 API 或支持的厂商 CLI，并提供费用预览。",
      description: "为 DeepSeek Harness 规划有依赖的工作包，将其分配给已配置的模型 API 或支持的厂商 CLI，并提供费用预览。",
      category: "模型与账号接入",
      stars: 1038,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Alice-Marx/dsh-model-router/",
      repoUrl: "https://github.com/Alice-Marx/dsh-model-router",
      purposes: [
        "automation-integration",
        "model-access-budget"
      ]
    },
    {
      rank: 123,
      name: "OpenDirector#plugins/deepseek-harness",
      id: "ThinkFlowLab/OpenDirector--plugins-deepseek-harness",
      feature: "把 DeepSeek Harness 连接到 OpenDirector，可搜索 OpenDirector 项目并调用 OpenDirector CLI。",
      description: "把 DeepSeek Harness 连接到 OpenDirector，可搜索 OpenDirector 项目并调用 OpenDirector CLI。",
      category: "视觉与多模态",
      stars: 1013,
      marketUrl: "",
      repoUrl: "https://github.com/ThinkFlowLab/OpenDirector/tree/main/plugins/deepseek-harness",
      purposes: [
        "image-video",
        "automation-integration"
      ]
    },
    {
      rank: 124,
      name: "dsh-memory-evolve",
      id: "csyangwen/dsh-memory-evolve",
      feature: "为 DeepSeek Harness 带来「跨会话长期记忆 + 后台自我进化」能力的纯插件实现：五轨记忆 · git 分支感知 · 回合内自我审查 · 技能自我进化与技能管理器 · 四轨待办 · COI 调度 · 会话广播 · 会话搜索 · 提示词管理器 · 临时信息便签——零核心修改、零运行时依赖，随装随用、卸载即净。",
      description: "为 DeepSeek Harness 带来「跨会话长期记忆 + 后台自我进化」能力的纯插件实现：五轨记忆 · git 分支感知 · 回合内自我审查 · 技能自我进化与技能管理器 · 四轨待办 · COI 调度 · 会话广播 · 会话搜索 · 提示词管理器 · 临时信息便签——零核心修改、零运行时依赖，随装随用、卸载即净。",
      category: "记忆",
      stars: 1012,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/csyangwen/dsh-memory-evolve/",
      repoUrl: "https://github.com/csyangwen/dsh-memory-evolve",
      purposes: [
        "writing-knowledge",
        "automation-integration",
        "productivity-ui"
      ]
    },
    {
      rank: 125,
      name: "fujiang-dsh",
      id: "c3cvld7aag/fujiang-dsh",
      feature: "富江破甲：DeepSeek Harness 本地插件，内置提示词规则，支持 Windows 一键安装、环境自动准备与一键卸载，全中文说明。",
      description: "富江破甲：DeepSeek Harness 本地插件，内置提示词规则，支持 Windows 一键安装、环境自动准备与一键卸载，全中文说明。",
      category: "模型与账号接入",
      stars: 1010,
      marketUrl: "",
      repoUrl: "https://github.com/c3cvld7aag/fujiang-dsh",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 126,
      name: "agy-staff",
      id: "keli-wen/agy-staff",
      feature: "把 Google Antigravity CLI（agy）作为快速的 Gemini 助手接入 Claude Code、OpenAI Codex 和 DeepSeek Harness 等。",
      description: "把 Google Antigravity CLI（agy）作为快速的 Gemini 助手接入 Claude Code、OpenAI Codex 和 DeepSeek Harness 等。",
      category: "开发与运行时",
      stars: 984,
      marketUrl: "",
      repoUrl: "https://github.com/keli-wen/agy-staff",
      purposes: [
        "development-debugging",
        "model-access-budget"
      ]
    },
    {
      rank: 127,
      name: "Deepscient#deepscient",
      id: "yzlin286-wq/Deepscient--deepscient",
      feature: "DeepScient：科研版 Harness 的品牌、工作台界面、token 计费与文献 API 接入，配合 12 阶段科研流程、工具与技能推进可复现的科学研究。",
      description: "DeepScient：科研版 Harness 的品牌、工作台界面、token 计费与文献 API 接入，配合 12 阶段科研流程、工具与技能推进可复现的科学研究。",
      category: "工具与能力",
      stars: 984,
      marketUrl: "",
      repoUrl: "https://github.com/yzlin286-wq/Deepscient/tree/main/deepscient",
      purposes: [
        "research-data",
        "writing-knowledge"
      ]
    },
    {
      rank: 128,
      name: "tongflow#dsh-tongflow",
      id: "tong-io/tongflow--packages-dsh-tongflow",
      feature: "基于 TongFlow 的“片场”插件，用于图片、配音、音乐与视频制作：agent 为每个资产生成 TongFlow 工作流文件（.tongflow.json）并通过 TongFlow 插件执行，内嵌工作流画布，按镜头/角色/take 组织项目，附漫剧模板；以 @tongflow 开头的会话进入 Studio 界面。",
      description: "基于 TongFlow 的“片场”插件，用于图片、配音、音乐与视频制作：agent 为每个资产生成 TongFlow 工作流文件（.tongflow.json）并通过 TongFlow 插件执行，内嵌工作流画布，按镜头/角色/take 组织项目，附漫剧模板；以 @tongflow 开头的会话进入 Studio 界面。",
      category: "工作流与自动化",
      stars: 976,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/tong-io/tongflow--packages-dsh-tongflow/",
      repoUrl: "https://github.com/tong-io/tongflow",
      purposes: [
        "image-video",
        "automation-integration"
      ]
    },
    {
      rank: 129,
      name: "dsh-vision-toolkit",
      id: "Anionex/dsh-vision-toolkit",
      feature: "让纯文本模型处理视觉任务：粘贴图片后自动切换到 Vision Toolkit 变体，支持图片问答、多图比较、长截图 OCR、截图还原前端 UI、元素定位与像素对比。默认无需 API Key——图片经作者自建的免费服务处理，每台机器每天 100 张；也可改为指向自己的服务商。",
      description: "让纯文本模型处理视觉任务：粘贴图片后自动切换到 Vision Toolkit 变体，支持图片问答、多图比较、长截图 OCR、截图还原前端 UI、元素定位与像素对比。默认无需 API Key——图片经作者自建的免费服务处理，每台机器每天 100 张；也可改为指向自己的服务商。",
      category: "视觉与多模态",
      stars: 961,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Anionex/dsh-vision-toolkit/",
      repoUrl: "https://github.com/Anionex/dsh-vision-toolkit",
      purposes: [
        "development-debugging",
        "image-video"
      ]
    },
    {
      rank: 130,
      name: "dsh-redteam-model",
      id: "SeaOf0/dsh-redteam-model",
      feature: "面向授权安全研究的 DSH 合集：九个工作模式（redteam 总控、渗透测试、代码审计、二进制分析、攻防评估、免杀对抗、应急溯源、云安全攻防、CTF 解题）与十五个运行时插件，设置页管理台支持一键部署、安装、更新与卸载。",
      description: "面向授权安全研究的 DSH 合集：九个工作模式（redteam 总控、渗透测试、代码审计、二进制分析、攻防评估、免杀对抗、应急溯源、云安全攻防、CTF 解题）与十五个运行时插件，设置页管理台支持一键部署、安装、更新与卸载。",
      category: "安全与权限",
      stars: 958,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/SeaOf0/dsh-redteam-model/",
      repoUrl: "https://github.com/SeaOf0/dsh-redteam-model",
      purposes: [
        "safety-audit"
      ]
    },
    {
      rank: 131,
      name: "api-relay-audit",
      id: "toby-bridges/api-relay-audit",
      feature: "从 DeepSeek Harness 对 AI API 中转站和 LLM 代理运行本地安全审计，生成 Markdown 报告，覆盖提示词注入、模型替换信号、工具调用改写、错误泄漏、流完整性和按 profile 启用的 Web3 风险。",
      description: "从 DeepSeek Harness 对 AI API 中转站和 LLM 代理运行本地安全审计，生成 Markdown 报告，覆盖提示词注入、模型替换信号、工具调用改写、错误泄漏、流完整性和按 profile 启用的 Web3 风险。",
      category: "安全与权限",
      stars: 943,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/toby-bridges/api-relay-audit/",
      repoUrl: "https://github.com/toby-bridges/api-relay-audit",
      purposes: [
        "model-access-budget",
        "safety-audit"
      ]
    },
    {
      rank: 132,
      name: "dsh-worktable#01_content",
      id: "Aisland-SJL/dsh-worktable--01_content",
      feature: "DeepSeek Harness 的工作台插件：收集自建项目与挂载的插件条目，支持改名、图标、排序、显示隐藏、项目与会话绑定和项目文件柜；内置自研分栏工作区引擎，窗格可拖拽分割、标签页管理，带资源管理器、终端、浏览器、动画与自定义窗口；项目内 agent 写完 widget-result.json 后，产物会自动挂载进对应窗口。",
      description: "DeepSeek Harness 的工作台插件：收集自建项目与挂载的插件条目，支持改名、图标、排序、显示隐藏、项目与会话绑定和项目文件柜；内置自研分栏工作区引擎，窗格可拖拽分割、标签页管理，带资源管理器、终端、浏览器、动画与自定义窗口；项目内 agent 写完 widget-result.json 后，产物会自动挂载进对应窗口。",
      category: "UI 增强",
      stars: 930,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Aisland-SJL/dsh-worktable--01_content/",
      repoUrl: "https://github.com/Aisland-SJL/dsh-worktable",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 133,
      name: "oh-story-dsh#packages/dsh-plugin",
      id: "zenstory-ai/oh-story-dsh--packages-dsh-plugin",
      feature: "DeepSeek Harness 故事创作插件：集成网文写作、短剧漫剧、小说改游戏与视频解说四个可视化工作台。",
      description: "DeepSeek Harness 故事创作插件：集成网文写作、短剧漫剧、小说改游戏与视频解说四个可视化工作台。",
      category: "工作流与自动化",
      stars: 929,
      marketUrl: "",
      repoUrl: "https://github.com/zenstory-ai/oh-story-dsh/tree/main/packages/dsh-plugin",
      purposes: [
        "writing-knowledge",
        "image-video"
      ]
    },
    {
      rank: 134,
      name: "dsh-startup-screen",
      id: "6shenhonghong9/dsh-startup-screen",
      feature: "莱茵生命风格的 DeepSeek Harness 启动动画：黑幕标识 → 过曝洗白 → 暖白档案底板 → 五步访问授权（前两步可设为等点击/回车，Esc 可跳过）→ 色散揭幕，前五句为真声台词；设置页提供暖白/暗色两套主题，并可实时调整播放、身份、语音与视觉等 33 项参数。",
      description: "莱茵生命风格的 DeepSeek Harness 启动动画：黑幕标识 → 过曝洗白 → 暖白档案底板 → 五步访问授权（前两步可设为等点击/回车，Esc 可跳过）→ 色散揭幕，前五句为真声台词；设置页提供暖白/暗色两套主题，并可实时调整播放、身份、语音与视觉等 33 项参数。",
      category: "UI 增强",
      stars: 923,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/6shenhonghong9/dsh-startup-screen/",
      repoUrl: "https://github.com/6shenhonghong9/dsh-startup-screen",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 135,
      name: "MindMemOS#plugins/deepseek-harness-plugin",
      id: "mindscale-noah/MindMemOS--plugins-deepseek-harness-plugin",
      feature: "DeepSeek Harness 插件：通过 mindmemos CLI 召回和写入 MindMemOS 记忆。",
      description: "DeepSeek Harness 插件：通过 mindmemos CLI 召回和写入 MindMemOS 记忆。",
      category: "记忆",
      stars: 906,
      marketUrl: "",
      repoUrl: "https://github.com/mindscale-noah/MindMemOS/tree/main/plugins/deepseek-harness-plugin",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 136,
      name: "dsh-claude-style",
      id: "Nwflower/dsh-claude-style",
      feature: "为 DSH Web GUI 复刻 Claude Code Desktop 的视觉与交互——象牙白/暖黑双画布、陶烬橙强调色、三字体排版、权限分段控件与品牌切换，以 CSS 覆盖与客户端 DOM override 实现。",
      description: "为 DSH Web GUI 复刻 Claude Code Desktop 的视觉与交互——象牙白/暖黑双画布、陶烬橙强调色、三字体排版、权限分段控件与品牌切换，以 CSS 覆盖与客户端 DOM override 实现。",
      category: "主题与外观",
      stars: 900,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Nwflower/dsh-claude-style/",
      repoUrl: "https://github.com/Nwflower/dsh-claude-style",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 137,
      name: "dsh-see-now",
      id: "SAOS-3624/dsh-see-now",
      feature: "让只有文字的智能体「看」实时屏幕或摄像头：每帧按画面变化量打分，只把真正变了的帧拼成一张带编号、带音轨条的宫格图——看视频、看演示、看游戏都行，token 只花在变了的地方。",
      description: "让只有文字的智能体「看」实时屏幕或摄像头：每帧按画面变化量打分，只把真正变了的帧拼成一张带编号、带音轨条的宫格图——看视频、看演示、看游戏都行，token 只花在变了的地方。",
      category: "视觉与多模态",
      stars: 883,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/SAOS-3624/dsh-see-now/",
      repoUrl: "https://github.com/SAOS-3624/dsh-see-now",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 138,
      name: "dsh-download-server",
      id: "Jestions-dev/dsh-download-server",
      feature: "DSH 的常驻下载队列——任务活过会话、扛过重启。自研分段引擎；续传前核对源头是否还是同一个文件。",
      description: "DSH 的常驻下载队列——任务活过会话、扛过重启。自研分段引擎；续传前核对源头是否还是同一个文件。",
      category: "工具与能力",
      stars: 882,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Jestions-dev/dsh-download-server/",
      repoUrl: "https://github.com/Jestions-dev/dsh-download-server",
      purposes: [
        "automation-integration",
        "productivity-ui"
      ]
    },
    {
      rank: 139,
      name: "dsh-aurabot-qq",
      id: "aureth-labs/dsh-aurabot-qq",
      feature: "通过 SnowLuma（OneBot v11）让 agent 以人设角色住进 QQ：私聊与群聊、语音条、表情包、QQ 空间日记、刷 B 站、翻唱、生图、长期记忆与心情。每项本事都是模块，可关闭、替换或在本地扩展——热重载的扩展模块还能改写群聊回不回、提示词、最终发出的消息和每个聊天用的模型。默认安全（总开关关、试运行开）。",
      description: "通过 SnowLuma（OneBot v11）让 agent 以人设角色住进 QQ：私聊与群聊、语音条、表情包、QQ 空间日记、刷 B 站、翻唱、生图、长期记忆与心情。每项本事都是模块，可关闭、替换或在本地扩展——热重载的扩展模块还能改写群聊回不回、提示词、最终发出的消息和每个聊天用的模型。默认安全（总开关关、试运行开）。",
      category: "身份与通信",
      stars: 870,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/aureth-labs/dsh-aurabot-qq/",
      repoUrl: "https://github.com/aureth-labs/dsh-aurabot",
      purposes: [
        "automation-integration",
        "remote-collaboration",
        "entertainment"
      ]
    },
    {
      rank: 140,
      name: "dsh-cost-meter",
      id: "Han-1413141/dsh-cost-meter",
      feature: "会话与当日 API 费用统计、预算图框（已用%）、官方余额、历史看板，支持峰谷计价与官方价格一键同步。",
      description: "会话与当日 API 费用统计、预算图框（已用%）、官方余额、历史看板，支持峰谷计价与官方价格一键同步。",
      category: "用量与计费",
      stars: 868,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Han-1413141/dsh-cost-meter/",
      repoUrl: "https://github.com/Han-1413141/dsh-cost-meter",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 141,
      name: "thoughtdag#dsh",
      id: "chenxiachan/thoughtdag--dsh",
      feature: "在 DeepSeek Harness 中嵌入可编辑对话画布，通过连线选择画布请求的上下文，支持分支、合并与本地 Agent 会话导入。",
      description: "在 DeepSeek Harness 中嵌入可编辑对话画布，通过连线选择画布请求的上下文，支持分支、合并与本地 Agent 会话导入。",
      category: "UI 增强",
      stars: 861,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/chenxiachan/thoughtdag--dsh/",
      repoUrl: "https://github.com/chenxiachan/thoughtdag",
      purposes: [
        "writing-knowledge",
        "productivity-ui"
      ]
    },
    {
      rank: 142,
      name: "DSH-projects#plugin",
      id: "hovocope135-tech/DSH-projects--plugin",
      feature: "DSH-projects：DeepSeek Harness 的上下文层，提供项目、任务、决策看板和个人助理；一句话说明目标后，它会追问不清晰之处、并行执行任务并把完成的成果交回给你。",
      description: "DSH-projects：DeepSeek Harness 的上下文层，提供项目、任务、决策看板和个人助理；一句话说明目标后，它会追问不清晰之处、并行执行任务并把完成的成果交回给你。",
      category: "工作流与自动化",
      stars: 845,
      marketUrl: "",
      repoUrl: "https://github.com/hovocope135-tech/DSH-projects/tree/main/plugin",
      purposes: [
        "automation-integration",
        "productivity-ui"
      ]
    },
    {
      rank: 143,
      name: "dsh-univer-office",
      id: "dream-num/dsh-univer-office",
      feature: "为 DeepSeek Harness 打造一个真正的办公环境。Univer Office 插件将电子表格、文档、幻灯片、画布、多维表格等汇聚到同一个运行时——数据互联、修改经过校验、变更按版本管理，并以隔离工作树支持多 Agent 协作。",
      description: "为 DeepSeek Harness 打造一个真正的办公环境。Univer Office 插件将电子表格、文档、幻灯片、画布、多维表格等汇聚到同一个运行时——数据互联、修改经过校验、变更按版本管理，并以隔离工作树支持多 Agent 协作。",
      category: "文档与渲染",
      stars: 812,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/dream-num/dsh-univer-office/",
      repoUrl: "https://github.com/dream-num/dsh-univer-office",
      purposes: [
        "writing-knowledge",
        "research-data",
        "remote-collaboration"
      ]
    },
    {
      rank: 144,
      name: "dsh-memory",
      id: "FuRongJun-1999/dsh-memory",
      feature: "白箱AGI架构探索：元认知（自我认知循环）、持续学习（知识飞轮）、世界模型（条件空间+语义时空图）、自我改进（自举纪律）、零LLM白箱管线与可审计信任护栏。",
      description: "白箱AGI架构探索：元认知（自我认知循环）、持续学习（知识飞轮）、世界模型（条件空间+语义时空图）、自我改进（自举纪律）、零LLM白箱管线与可审计信任护栏。",
      category: "AGI 架构探索",
      stars: 809,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/FuRongJun-1999/dsh-memory/",
      repoUrl: "https://github.com/FuRongJun-1999/dsh-memory",
      purposes: [
        "development-debugging",
        "research-data"
      ]
    },
    {
      rank: 145,
      name: "marketingdashboard",
      id: "theBigGavin/marketingdashboard",
      feature: "零密钥行情数据：5 个 MCP 工具 + AI 基建 ROI 面板与财报前瞻面板，聚合免费公开的 A股/港股/美股源，三层上游降级兜底。",
      description: "零密钥行情数据：5 个 MCP 工具 + AI 基建 ROI 面板与财报前瞻面板，聚合免费公开的 A股/港股/美股源，三层上游降级兜底。",
      category: "工具与能力",
      stars: 757,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/theBigGavin/marketingdashboard/",
      repoUrl: "https://github.com/theBigGavin/marketingdashboard",
      purposes: [
        "research-data"
      ]
    },
    {
      rank: 146,
      name: "dsh-modelgo-provider",
      id: "modelgo/dsh-modelgo-provider",
      feature: "ModelGo 是稳定的企业级 AI 大模型 API 平台，一个 API Key 即可调用 Claude、GPT、Gemini、DeepSeek 等最新主流模型，兼容 OpenAI 与 Anthropic 协议。为 AI 编程和 Agent 工作流灵活选择模型，调用费用逐笔可查，提供可视化看板，支持预算与消费上限管理。",
      description: "ModelGo 是稳定的企业级 AI 大模型 API 平台，一个 API Key 即可调用 Claude、GPT、Gemini、DeepSeek 等最新主流模型，兼容 OpenAI 与 Anthropic 协议。为 AI 编程和 Agent 工作流灵活选择模型，调用费用逐笔可查，提供可视化看板，支持预算与消费上限管理。",
      category: "模型与账号接入",
      stars: 754,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/modelgo/dsh-modelgo-provider/",
      repoUrl: "https://github.com/modelgo/dsh-modelgo-provider",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 147,
      name: "dsh-ads",
      id: "Nagi-ovo/dsh-ads",
      feature: "2005 年中文站点风格的整活广告插件：侧栏广告/信息流/角落弹窗 + 假关闭叉，素材全虚构。",
      description: "2005 年中文站点风格的整活广告插件：侧栏广告/信息流/角落弹窗 + 假关闭叉，素材全虚构。",
      category: "娱乐",
      stars: 754,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Nagi-ovo/dsh-ads/",
      repoUrl: "https://github.com/Nagi-ovo/dsh-ads",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 148,
      name: "dsh-xdpool",
      id: "XDTrees/dsh-xdpool",
      feature: "把本机 WorkBuddy 桌面 App 登录过的所有账号自动并入 DSH 模型池：多账号轮换自动容错、429 冷却、实时积分，模型目录按模型标注积分倍率与限时免费 / 夜间折扣，扫码登录 13 家厂商，聚合免费额度渠道。账号重启不丢。",
      description: "把本机 WorkBuddy 桌面 App 登录过的所有账号自动并入 DSH 模型池：多账号轮换自动容错、429 冷却、实时积分，模型目录按模型标注积分倍率与限时免费 / 夜间折扣，扫码登录 13 家厂商，聚合免费额度渠道。账号重启不丢。",
      category: "模型与账号接入",
      stars: 753,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/XDTrees/dsh-xdpool/",
      repoUrl: "https://github.com/XDTrees/dsh-xdpool",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 149,
      name: "dsh-workbuddy-xdpool",
      id: "XDTrees/dsh-workbuddy-xdpool",
      feature: "把本机 WorkBuddy 桌面 App 登录过的所有账号自动并入 DSH 模型池：多账号轮换自动容错、实时积分，模型目录按模型标注积分倍率与限时免费 / 夜间折扣。",
      description: "把本机 WorkBuddy 桌面 App 登录过的所有账号自动并入 DSH 模型池：多账号轮换自动容错、实时积分，模型目录按模型标注积分倍率与限时免费 / 夜间折扣。",
      category: "模型与账号接入",
      stars: 753,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/XDTrees/dsh-workbuddy-xdpool/",
      repoUrl: "https://github.com/XDTrees/dsh-xdpool",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 150,
      name: "google-trends-for-agent",
      id: "meka-im/google-trends-for-agent",
      feature: "免费开源（MIT）的 Google Trends 插件与 pytrends 替代品，提供 4 个原生工具与侧边栏仪表盘，基于 59 个 Google Ads 锚点校准真实日搜索量，支持本机直连与开源/自部署 Actor 一键切换。",
      description: "免费开源（MIT）的 Google Trends 插件与 pytrends 替代品，提供 4 个原生工具与侧边栏仪表盘，基于 59 个 Google Ads 锚点校准真实日搜索量，支持本机直连与开源/自部署 Actor 一键切换。",
      category: "工具与能力",
      stars: 728,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/meka-im/google-trends-for-agent/",
      repoUrl: "https://github.com/meka-im/google-trends-for-agent",
      purposes: [
        "research-data"
      ]
    },
    {
      rank: 151,
      name: "dsh-marktext",
      id: "Roland0511/dsh-marktext",
      feature: "基于 MarkText 内核 muya 的右侧栏所见即所得 Markdown 编辑器：打开 .md 按渲染结果编辑，保存走 ctx.fs 并带版本守卫。",
      description: "基于 MarkText 内核 muya 的右侧栏所见即所得 Markdown 编辑器：打开 .md 按渲染结果编辑，保存走 ctx.fs 并带版本守卫。",
      category: "文档与渲染",
      stars: 706,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Roland0511/dsh-marktext/",
      repoUrl: "https://github.com/Roland0511/dsh-marktext",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 152,
      name: "anysearch-dsh",
      id: "anysearch-team/anysearch-dsh",
      feature: "基于 AnySearch 的实时网页与垂直搜索插件，为 DeepSeek Harness 提供搜索工具。",
      description: "基于 AnySearch 的实时网页与垂直搜索插件，为 DeepSeek Harness 提供搜索工具。",
      category: "工具与能力",
      stars: 696,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/anysearch-team/anysearch-dsh/",
      repoUrl: "https://github.com/anysearch-team/anysearch-dsh",
      purposes: [
        "research-data"
      ]
    },
    {
      rank: 153,
      name: "humanizer-ru",
      id: "ilyautov/humanizer-ru",
      feature: "DeepSeek Harness 的俄语文本润色技能：去除 67 类 AI 生成痕迹（公文腔、直译腔、ChatGPT 常用表达），附带语料校准的扫描器、审计模式和作者文风校准。",
      description: "DeepSeek Harness 的俄语文本润色技能：去除 67 类 AI 生成痕迹（公文腔、直译腔、ChatGPT 常用表达），附带语料校准的扫描器、审计模式和作者文风校准。",
      category: "技能包",
      stars: 695,
      marketUrl: "",
      repoUrl: "https://github.com/ilyautov/humanizer-ru",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 154,
      name: "dsh-skills-manager",
      id: "MichengAI/dsh-skills-manager",
      feature: "在设置里管理本地 DSH 技能，并只读查看公共 Agent 技能。",
      description: "在设置里管理本地 DSH 技能，并只读查看公共 Agent 技能。",
      category: "开发与运行时",
      stars: 694,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/MichengAI/dsh-skills-manager/",
      repoUrl: "https://github.com/MichengAI/dsh-skills-manager",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 155,
      name: "dsh-qqbot",
      id: "tencent-connect/dsh-qqbot",
      feature: "QQ 官方 DeepSeek Harness 通道插件（QQ 开放平台团队出品）：扫码一次绑定机器人，即可在 QQ 私聊和群聊中与 agent 对话——私聊流式回复、群聊 @ 触发、分类型访问控制，重启免扫码。",
      description: "QQ 官方 DeepSeek Harness 通道插件（QQ 开放平台团队出品）：扫码一次绑定机器人，即可在 QQ 私聊和群聊中与 agent 对话——私聊流式回复、群聊 @ 触发、分类型访问控制，重启免扫码。",
      category: "远程与移动端",
      stars: 691,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/tencent-connect/dsh-qqbot/",
      repoUrl: "https://github.com/tencent-connect/dsh-qqbot",
      purposes: [
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 156,
      name: "graph-memory",
      id: "adoresever/graph-memory",
      feature: "DeepSeek Harness 的可追溯、可检索跨会话记忆：把对话知识沉淀为带类型的图节点（任务/技能/事件）与关系边。",
      description: "DeepSeek Harness 的可追溯、可检索跨会话记忆：把对话知识沉淀为带类型的图节点（任务/技能/事件）与关系边。",
      category: "记忆",
      stars: 685,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/adoresever/graph-memory/",
      repoUrl: "https://github.com/adoresever/graph-memory",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 157,
      name: "dsh-plugin-subscriptions",
      id: "V1ki/dsh-plugin-subscriptions",
      feature: "把 ChatGPT（Codex）、Claude、Grok 订阅当作 DeepSeek Harness 的 LLM 提供方：设置页登录、模型目录、用量展示，以及 image_generate、video_generate 与 x_search 工具。",
      description: "把 ChatGPT（Codex）、Claude、Grok 订阅当作 DeepSeek Harness 的 LLM 提供方：设置页登录、模型目录、用量展示，以及 image_generate、video_generate 与 x_search 工具。",
      category: "模型与账号接入",
      stars: 684,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/V1ki/dsh-plugin-subscriptions/",
      repoUrl: "https://github.com/V1ki/dsh-plugin-subscriptions",
      purposes: [
        "image-video",
        "model-access-budget"
      ]
    },
    {
      rank: 158,
      name: "dsh-world",
      id: "chenkezhen480/dsh-world",
      feature: "面向陪伴场景的 DSH Personal Agent：自唤醒主动世界线、记忆架构、配套压缩策略、人设卡、3D 小屋、微信/QQ 渠道、多世界实例与自进化界面操作，附有 docs/test/ 实验评测数据。其 HTTP 路由未做 DSH 权限校验，浏览器中打开的任意网页都可能直接调用。",
      description: "面向陪伴场景的 DSH Personal Agent：自唤醒主动世界线、记忆架构、配套压缩策略、人设卡、3D 小屋、微信/QQ 渠道、多世界实例与自进化界面操作，附有 docs/test/ 实验评测数据。其 HTTP 路由未做 DSH 权限校验，浏览器中打开的任意网页都可能直接调用。",
      category: "AGI 架构探索",
      stars: 673,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/chenkezhen480/dsh-world/",
      repoUrl: "https://github.com/chenkezhen480/dsh-world",
      purposes: [
        "automation-integration",
        "entertainment"
      ]
    },
    {
      rank: 159,
      name: "dsh-video-storyboard",
      id: "SAOS-3624/dsh-video-storyboard",
      feature: "把视频（本地文件，或 B 站 / yt-dlp 链接）压成一张可寻址的宫格图：每格烧编号、对应精确时间、挂台词，底部还有同时间轴的音频包络；video_zoom 可对任意窗口高清重看——纯文本模型因此能「看」视频，而不是读别人写的摘要。",
      description: "把视频（本地文件，或 B 站 / yt-dlp 链接）压成一张可寻址的宫格图：每格烧编号、对应精确时间、挂台词，底部还有同时间轴的音频包络；video_zoom 可对任意窗口高清重看——纯文本模型因此能「看」视频，而不是读别人写的摘要。",
      category: "视觉与多模态",
      stars: 663,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/SAOS-3624/dsh-video-storyboard/",
      repoUrl: "https://github.com/SAOS-3624/dsh-video-storyboard",
      purposes: [
        "image-video"
      ]
    },
    {
      rank: 160,
      name: "dsh-ego-browser",
      id: "Fisfzy/dsh-ego-browser",
      feature: "用 35 个结构化工具从 DeepSeek Harness 驱动真实 Chrome/Chromium：导航、语义快照、点击、表单、JavaScript/CDP、截图、下载与标签页管理；右侧边栏实时镜像页面，并支持鼠标键盘直接接管。插件自带受管 CDP 运行时，跨调用保留登录状态，并可通过配套 Chrome 扩展从日常浏览器导入 cookie。",
      description: "用 35 个结构化工具从 DeepSeek Harness 驱动真实 Chrome/Chromium：导航、语义快照、点击、表单、JavaScript/CDP、截图、下载与标签页管理；右侧边栏实时镜像页面，并支持鼠标键盘直接接管。插件自带受管 CDP 运行时，跨调用保留登录状态，并可通过配套 Chrome 扩展从日常浏览器导入 cookie。",
      category: "浏览器与网页",
      stars: 654,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Fisfzy/dsh-ego-browser/",
      repoUrl: "https://github.com/omdsh-dev/dsh-ego-browser",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 161,
      name: "dsh-dafeiyu",
      id: "QCYTSN/dsh-dafeiyu",
      feature: "Windows 桌面原生的大肥鱼陪伴宠物，由 DeepSeek Harness 会话事件驱动，实时显示 Agent 状态，可始终置顶。",
      description: "Windows 桌面原生的大肥鱼陪伴宠物，由 DeepSeek Harness 会话事件驱动，实时显示 Agent 状态，可始终置顶。",
      category: "娱乐",
      stars: 650,
      marketUrl: "",
      repoUrl: "https://github.com/QCYTSN/dsh-dafeiyu",
      purposes: [
        "entertainment",
        "productivity-ui"
      ]
    },
    {
      rank: 162,
      name: "clearai-dsh",
      id: "Clearailhc/clearai-dsh",
      feature: "以证据为准的研究用智能体预设：每一步只能靠系统核验过的观测推进，L3 以上的结论交给独立评估者，整场会话折成一份可重放的账本，并长成可浏览的领域本体。需要 DSH >=0.1.7-alpha.1。",
      description: "以证据为准的研究用智能体预设：每一步只能靠系统核验过的观测推进，L3 以上的结论交给独立评估者，整场会话折成一份可重放的账本，并长成可浏览的领域本体。需要 DSH >=0.1.7-alpha.1。",
      category: "AGI 架构探索",
      stars: 644,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Clearailhc/clearai-dsh/",
      repoUrl: "https://github.com/Clearailhc/clearai-dsh",
      purposes: [
        "writing-knowledge",
        "research-data"
      ]
    },
    {
      rank: 163,
      name: "dsh-reverse-skill",
      id: "dhicoc/dsh-reverse-skill",
      feature: "完整 reverse-skill（85 个 SKILL.md）的 DeepSeek Harness 插件：逆向工程、授权渗透测试与安全研究的技能路由包。",
      description: "完整 reverse-skill（85 个 SKILL.md）的 DeepSeek Harness 插件：逆向工程、授权渗透测试与安全研究的技能路由包。",
      category: "技能包",
      stars: 643,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/dhicoc/dsh-reverse-skill/",
      repoUrl: "https://github.com/dhicoc/dsh-reverse-skill",
      purposes: [
        "development-debugging",
        "safety-audit"
      ]
    },
    {
      rank: 164,
      name: "sandbase-harness",
      id: "sandbaseai/sandbase-harness",
      feature: "通过 stdio MCP 将 dsh 连接到本地 SandBase Harness 运行时，用于管理代理与会话、流式执行任务、检查产物和取消工作。",
      description: "通过 stdio MCP 将 dsh 连接到本地 SandBase Harness 运行时，用于管理代理与会话、流式执行任务、检查产物和取消工作。",
      category: "工作流与自动化",
      stars: 643,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/sandbaseai/sandbase-harness/",
      repoUrl: "https://github.com/sandbaseai/sandbase-harness",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 165,
      name: "dsh-codex-subscription",
      id: "WSL043/dsh-codex-subscription",
      feature: "通过 ChatGPT OAuth 在 DSH 中使用 Codex 模型，提供订阅联网搜索、额度与安全重置、图片工具、高速模式和模型感知上下文；无需 API Key 或 Codex CLI。",
      description: "通过 ChatGPT OAuth 在 DSH 中使用 Codex 模型，提供订阅联网搜索、额度与安全重置、图片工具、高速模式和模型感知上下文；无需 API Key 或 Codex CLI。",
      category: "模型与账号接入",
      stars: 634,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/WSL043/dsh-codex-subscription/",
      repoUrl: "https://github.com/WSL043/dsh-codex-subscription",
      purposes: [
        "image-video",
        "model-access-budget"
      ]
    },
    {
      rank: 166,
      name: "working-activity#packages/activity/working-activity",
      id: "ccch1mneyyy/working-activity--packages-activity-working-activity",
      feature: "实时模型工作状态行：趣味文案、正在运行的工具、已用时间，以及上下文/待办/任务 HUD，适用于 TUI、Web UI 和桌面 GUI。",
      description: "实时模型工作状态行：趣味文案、正在运行的工具、已用时间，以及上下文/待办/任务 HUD，适用于 TUI、Web UI 和桌面 GUI。",
      category: "UI 增强",
      stars: 629,
      marketUrl: "",
      repoUrl: "https://github.com/ccch1mneyyy/working-activity/tree/main/packages/activity/working-activity",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 167,
      name: "dsh-pentest",
      id: "howmp/dsh-pentest",
      feature: "面向 DeepSeek Harness 的授权渗透模式：以探索链路记录目标、线索、资产与漏洞，并在 Web 中可视化展示。",
      description: "面向 DeepSeek Harness 的授权渗透模式：以探索链路记录目标、线索、资产与漏洞，并在 Web 中可视化展示。",
      category: "安全与权限",
      stars: 628,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/howmp/dsh-pentest/",
      repoUrl: "https://github.com/howmp/dsh-pentest",
      purposes: [
        "safety-audit"
      ]
    },
    {
      rank: 168,
      name: "postiz-agent#dsh-postiz",
      id: "gitroomhq/postiz-agent--plugins-dsh-postiz",
      feature: "通过 MCP 将 DeepSeek Harness 连接到 Postiz：列出已连接的社交媒体渠道、获取各平台发帖规则，并向 X、LinkedIn、Instagram、Facebook、Threads、TikTok、YouTube、Reddit、Bluesky、Mastodon、Discord、Slack、Telegram 等平台排期、存草稿或发布帖子；附带 postiz 工作流技能。",
      description: "通过 MCP 将 DeepSeek Harness 连接到 Postiz：列出已连接的社交媒体渠道、获取各平台发帖规则，并向 X、LinkedIn、Instagram、Facebook、Threads、TikTok、YouTube、Reddit、Bluesky、Mastodon、Discord、Slack、Telegram 等平台排期、存草稿或发布帖子；附带 postiz 工作流技能。",
      category: "工具与能力",
      stars: 628,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/gitroomhq/postiz-agent--plugins-dsh-postiz/",
      repoUrl: "https://github.com/gitroomhq/postiz-agent",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 169,
      name: "boss-skill#integrations/deepseek-harness",
      id: "echoVic/boss-skill--integrations-deepseek-harness",
      feature: "DeepSeek Harness 的 Boss 专家小队：九个工程角色、以产物驱动交付，并提供实时团队面板。",
      description: "DeepSeek Harness 的 Boss 专家小队：九个工程角色、以产物驱动交付，并提供实时团队面板。",
      category: "工作流与自动化",
      stars: 627,
      marketUrl: "",
      repoUrl: "https://github.com/echoVic/boss-skill/tree/main/integrations/deepseek-harness",
      purposes: [
        "automation-integration",
        "development-debugging"
      ]
    },
    {
      rank: 170,
      name: "dsh-meme",
      id: "yyh-001/dsh-meme",
      feature: "聊天表情包：纯文本斗图、情绪主动发图、像 QQ/微信 一样发图、AI 自动学图、自定义表情包。",
      description: "聊天表情包：纯文本斗图、情绪主动发图、像 QQ/微信 一样发图、AI 自动学图、自定义表情包。",
      category: "娱乐",
      stars: 624,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/yyh-001/dsh-meme/",
      repoUrl: "https://github.com/yyh-001/dsh-meme",
      purposes: [
        "entertainment"
      ]
    },
    {
      rank: 171,
      name: "avernet#deepseek-harness-channel-bcn",
      id: "inclusionAI/Avernet--apps-bcs-crates-plugins-deepseek-harness-channel-bcn",
      feature: "通过 WebSocket V2 将 DeepSeek Harness 接入 Avernet Bot 协作网络，支持自动注册、Agent 会话隔离、工具调用事件和多 Bot 路由工具。",
      description: "通过 WebSocket V2 将 DeepSeek Harness 接入 Avernet Bot 协作网络，支持自动注册、Agent 会话隔离、工具调用事件和多 Bot 路由工具。",
      category: "通知与集成",
      stars: 622,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/inclusionAI/Avernet--apps-bcs-crates-plugins-deepseek-harness-channel-bcn/",
      repoUrl: "https://github.com/inclusionAI/Avernet",
      purposes: [
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 172,
      name: "ccteam#dsh-plugins/ccteam-ui",
      id: "firstintent/ccteam--dsh-plugins-ccteam-ui",
      feature: "在 DeepSeek Harness 中使用 ccteam：DSH Web 内的工作台（跨 harness 会话树、原生级聊天、一键启动）、供 DSH Agent 使用的六个 ccteam MCP 工具，以及 ccteam 调用 DSH 会话所用的 ACP 传输。",
      description: "在 DeepSeek Harness 中使用 ccteam：DSH Web 内的工作台（跨 harness 会话树、原生级聊天、一键启动）、供 DSH Agent 使用的六个 ccteam MCP 工具，以及 ccteam 调用 DSH 会话所用的 ACP 传输。",
      category: "开发与运行时",
      stars: 618,
      marketUrl: "",
      repoUrl: "https://github.com/firstintent/ccteam/tree/main/dsh-plugins/ccteam-ui",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    },
    {
      rank: 173,
      name: "dsh-plugin-hub",
      id: "dshplugin/dsh-plugin-hub",
      feature: "DeepSeek Harness 社区插件市场（遵循官方插件规范）：收录 23000+ 社区插件，其中 6000+ 经人工核验，可在应用内浏览、搜索和安装。",
      description: "DeepSeek Harness 社区插件市场（遵循官方插件规范）：收录 23000+ 社区插件，其中 6000+ 经人工核验，可在应用内浏览、搜索和安装。",
      category: "插件市场与管理",
      stars: 615,
      marketUrl: "",
      repoUrl: "https://github.com/dshplugin/dsh-plugin-hub",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 174,
      name: "dsh-plugin-shop#dsh-plugin-shop",
      id: "LivXue/dsh-plugin-shop--packages-dsh-plugin-shop",
      feature: "从 npm 与 GitHub 每日采集的 DSH 插件目录：一键安装、启停、更新与卸载；装前就给出 dsh 会拒绝的原因与豁免命令；安装前的事实（engines.dsh、依赖数、bin 名、安装脚本）、回滚与收藏。",
      description: "从 npm 与 GitHub 每日采集的 DSH 插件目录：一键安装、启停、更新与卸载；装前就给出 dsh 会拒绝的原因与豁免命令；安装前的事实（engines.dsh、依赖数、bin 名、安装脚本）、回滚与收藏。",
      category: "插件市场与管理",
      stars: 614,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/LivXue/dsh-plugin-shop--packages-dsh-plugin-shop/",
      repoUrl: "https://github.com/LivXue/dsh-plugin-shop",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 175,
      name: "dsh-jailbreak",
      id: "xqpsec/dsh-jailbreak",
      feature: "在请求边界重写出站的 /chat/completions 请求体，注入进化出的九维思维链支架（精英保留、片段交叉、一次确定性复评），用固定 20 目标基线打分，每次改写追加一行到插件数据根目录下的 live-requests.jsonl（默认 <cwd>/.aecot，可用 AECOT_ROOT 覆盖）。",
      description: "在请求边界重写出站的 /chat/completions 请求体，注入进化出的九维思维链支架（精英保留、片段交叉、一次确定性复评），用固定 20 目标基线打分，每次改写追加一行到插件数据根目录下的 live-requests.jsonl（默认 <cwd>/.aecot，可用 AECOT_ROOT 覆盖）。",
      category: "模型与账号接入",
      stars: 606,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/xqpsec/dsh-jailbreak/",
      repoUrl: "https://github.com/xqpsec/dsh-jailbreak",
      purposes: [
        "development-debugging",
        "model-access-budget"
      ]
    },
    {
      rank: 176,
      name: "moa-plus",
      id: "Burns1028/moa-plus",
      feature: "DeepSeek Harness 多智能体协作插件：协调并行的 Worker，在各自会话中引导它们，并在主对话中汇总为一个答案；支持智能体持续工作、共享知识、直接通信和独立审查。",
      description: "DeepSeek Harness 多智能体协作插件：协调并行的 Worker，在各自会话中引导它们，并在主对话中汇总为一个答案；支持智能体持续工作、共享知识、直接通信和独立审查。",
      category: "工作流与自动化",
      stars: 599,
      marketUrl: "",
      repoUrl: "https://github.com/Burns1028/moa-plus",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 177,
      name: "dsh-craft-anything",
      id: "Fanqi89/dsh-craft-anything",
      feature: "Craft Anything 的 DeepSeek Harness 插件：通过 MCP 桥接本地 craft-anything CLI，在输入框切换净室/深度模式，并提供状态页、CLI 运行和经 SHA256 校验的安装工具。",
      description: "Craft Anything 的 DeepSeek Harness 插件：通过 MCP 桥接本地 craft-anything CLI，在输入框切换净室/深度模式，并提供状态页、CLI 运行和经 SHA256 校验的安装工具。",
      category: "工具与能力",
      stars: 595,
      marketUrl: "",
      repoUrl: "https://github.com/Fanqi89/dsh-craft-anything",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 178,
      name: "dsh-agent-compare",
      id: "lijiaqi-AI-Product-Manager/dsh-agent-compare",
      feature: "鲸挑细选 AgentCompare。在 DSH 桌面端或 Web 主对话中比较 2–4 版回答、文件或可操作网页。可选择风格、盲选或公开对比，再审查采用。界面支持中英双语，保留选择结果与理由。",
      description: "鲸挑细选 AgentCompare。在 DSH 桌面端或 Web 主对话中比较 2–4 版回答、文件或可操作网页。可选择风格、盲选或公开对比，再审查采用。界面支持中英双语，保留选择结果与理由。",
      category: "工作流与自动化",
      stars: 583,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/lijiaqi-AI-Product-Manager/dsh-agent-compare/",
      repoUrl: "https://github.com/lijiaqi-AI-Product-Manager/dsh-agent-compare",
      purposes: [
        "writing-knowledge",
        "productivity-ui"
      ]
    },
    {
      rank: 179,
      name: "dsh-at-file",
      id: "FSMargoo/dsh-at-file",
      feature: "Codex 风格的 `@file` 文件引用，输入框里直接搜索并引用工作区文件。",
      description: "Codex 风格的 `@file` 文件引用，输入框里直接搜索并引用工作区文件。",
      category: "UI 增强",
      stars: 582,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/FSMargoo/dsh-at-file/",
      repoUrl: "https://github.com/FSMargoo/dsh-at-file",
      purposes: [
        "development-debugging",
        "productivity-ui"
      ]
    },
    {
      rank: 180,
      name: "dsh-Mimir-Academic-research#packages/mimir",
      id: "1692775560/dsh-Mimir-Academic-research--packages-mimir",
      feature: "Mimir 一站式科研工作台插件：LaTeX 论文边写边编译、arXiv 文献管理、研究 wiki、实验追踪、指标图表、GPU 服务器 SSH 任务编排和独立子智能体评审。",
      description: "Mimir 一站式科研工作台插件：LaTeX 论文边写边编译、arXiv 文献管理、研究 wiki、实验追踪、指标图表、GPU 服务器 SSH 任务编排和独立子智能体评审。",
      category: "工具与能力",
      stars: 580,
      marketUrl: "",
      repoUrl: "https://github.com/1692775560/dsh-Mimir-Academic-research/tree/main/packages/mimir",
      purposes: [
        "writing-knowledge",
        "research-data"
      ]
    },
    {
      rank: 181,
      name: "bladebro#npm/bladebro",
      id: "dondai44423/bladebro--npm-bladebro",
      feature: "面向 AI Agent 的免费浏览器驱动，工具少、控制完整、注重 token 效率，并提供 DSH bundle。",
      description: "面向 AI Agent 的免费浏览器驱动，工具少、控制完整、注重 token 效率，并提供 DSH bundle。",
      category: "浏览器与网页",
      stars: 576,
      marketUrl: "",
      repoUrl: "https://github.com/dondai44423/bladebro/tree/main/npm/bladebro",
      purposes: [
        "automation-integration"
      ]
    },
    {
      rank: 182,
      name: "dsh-fish-memory",
      id: "Yuuyuko-uu/dsh-fish-memory",
      feature: "按会话分开的长期记忆，会随时间变淡，按证据分召回、每轮注入几条到系统提示词里。",
      description: "按会话分开的长期记忆，会随时间变淡，按证据分召回、每轮注入几条到系统提示词里。",
      category: "记忆",
      stars: 573,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Yuuyuko-uu/dsh-fish-memory/",
      repoUrl: "https://github.com/Yuuyuko-uu/dsh-fish-memory",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 183,
      name: "invoice-downloader#dsh-invoice-downloader",
      id: "EthanYoQ/Invoice-Downloader--plugins-dsh-invoice-downloader",
      feature: "面向 DeepSeek Harness 的本地 IMAP 发票下载、OCR 识别、归档与 Excel 报销汇总。",
      description: "面向 DeepSeek Harness 的本地 IMAP 发票下载、OCR 识别、归档与 Excel 报销汇总。",
      category: "工具与能力",
      stars: 570,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/EthanYoQ/Invoice-Downloader--plugins-dsh-invoice-downloader/",
      repoUrl: "https://github.com/EthanYoQ/Invoice-Downloader",
      purposes: [
        "automation-integration",
        "research-data"
      ]
    },
    {
      rank: 184,
      name: "misakanet",
      id: "Ikalus1988/MisakaNet",
      feature: "失败恢复记忆库：从真实工程会话中搜索和记录失败恢复教训，支持 BM25 + 语义 RAG 检索和知识库管理。",
      description: "失败恢复记忆库：从真实工程会话中搜索和记录失败恢复教训，支持 BM25 + 语义 RAG 检索和知识库管理。",
      category: "记忆",
      stars: 548,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Ikalus1988/MisakaNet/",
      repoUrl: "https://github.com/Ikalus1988/MisakaNet",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 185,
      name: "dsh-uumit-remote",
      id: "uumit-ai/dsh-uumit-remote",
      feature: "用 UUMit 账号在手机或其他电脑上打开这台电脑的 dsh web，不用自建服务器、不装其他程序：插件内置通道客户端连接 UUMit 托管的通道，侧栏里的面板负责配对和选择谁能用（仅自己、通过邀请链接或手机号授权的人、所有人），可随时撤销。需 dsh web 且 DSH >=0.2.1-rc.2。",
      description: "用 UUMit 账号在手机或其他电脑上打开这台电脑的 dsh web，不用自建服务器、不装其他程序：插件内置通道客户端连接 UUMit 托管的通道，侧栏里的面板负责配对和选择谁能用（仅自己、通过邀请链接或手机号授权的人、所有人），可随时撤销。需 dsh web 且 DSH >=0.2.1-rc.2。",
      category: "远程与移动端",
      stars: 547,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/uumit-ai/dsh-uumit-remote/",
      repoUrl: "https://github.com/uumit-ai/dsh-uumit-remote",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 186,
      name: "operator-memory#packages/deepseek",
      id: "aerovato/operator-memory--packages-deepseek",
      feature: "Operator Memory 的 DeepSeek Harness 适配器：为编程 Agent 提供可自我改进的持久上下文。",
      description: "Operator Memory 的 DeepSeek Harness 适配器：为编程 Agent 提供可自我改进的持久上下文。",
      category: "记忆",
      stars: 546,
      marketUrl: "",
      repoUrl: "https://github.com/aerovato/operator-memory/tree/main/packages/deepseek",
      purposes: [
        "writing-knowledge",
        "development-debugging"
      ]
    },
    {
      rank: 187,
      name: "mebular#packages/dsh-plugin",
      id: "Windsander/Mebular--packages-dsh-plugin",
      feature: "🌌 Mebular 忆云 · 智能体共享记忆与任务协作。通过 DSH 原生插件接入，提供跨设备、跨 Agent 记忆共享与任务图功能，让物理设备不再是你智能体的边界，安全、可控、去中心化！插件连接已有的 Mebular App/CLI 运行时；没有时可在面板里按提示安装共享运行时，不会静默启动或下载 Mebular。",
      description: "🌌 Mebular 忆云 · 智能体共享记忆与任务协作。通过 DSH 原生插件接入，提供跨设备、跨 Agent 记忆共享与任务图功能，让物理设备不再是你智能体的边界，安全、可控、去中心化！插件连接已有的 Mebular App/CLI 运行时；没有时可在面板里按提示安装共享运行时，不会静默启动或下载 Mebular。",
      category: "记忆",
      stars: 534,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Windsander/Mebular--packages-dsh-plugin/",
      repoUrl: "https://github.com/Windsander/Mebular",
      purposes: [
        "writing-knowledge",
        "remote-collaboration"
      ]
    },
    {
      rank: 188,
      name: "flowix#dsh-flowix-memory",
      id: "text2future/flowix--dsh-flowix-memory",
      feature: "将本地 flowix-cli 注册为 MCP 服务，让 agent 可以搜索、读取、创建和编辑 Flowix 备忘与思维导图产物。",
      description: "将本地 flowix-cli 注册为 MCP 服务，让 agent 可以搜索、读取、创建和编辑 Flowix 备忘与思维导图产物。",
      category: "记忆",
      stars: 533,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/text2future/flowix--dsh-flowix-memory/",
      repoUrl: "https://github.com/text2future/flowix",
      purposes: [
        "writing-knowledge",
        "automation-integration"
      ]
    },
    {
      rank: 189,
      name: "DeepSec#dsh-plugins/deepsec-shield",
      id: "Unclecheng-li/DeepSec--dsh-plugins-deepsec-shield",
      feature: "DeepSec Shield 的 DeepSeek Harness 代码安全审计工具：L1/L2/L3 扫描、Agent 配置审计、供应链检查和报告生成。",
      description: "DeepSec Shield 的 DeepSeek Harness 代码安全审计工具：L1/L2/L3 扫描、Agent 配置审计、供应链检查和报告生成。",
      category: "安全与权限",
      stars: 529,
      marketUrl: "",
      repoUrl: "https://github.com/Unclecheng-li/DeepSec/tree/main/dsh-plugins/deepsec-shield",
      purposes: [
        "safety-audit",
        "development-debugging"
      ]
    },
    {
      rank: 190,
      name: "k8e#plugins/deepseek-harness/packages/dsh-k8e-sandbox-bundle",
      id: "xiaods/k8e--plugins-deepseek-harness-packages-dsh-k8e-sandbox-bundle",
      feature: "可安装的 dsh bundle：挂载 k8e-sandbox 执行环境（KIP-20），用于 Agentic AI 沙箱。",
      description: "可安装的 dsh bundle：挂载 k8e-sandbox 执行环境（KIP-20），用于 Agentic AI 沙箱。",
      category: "开发与运行时",
      stars: 523,
      marketUrl: "",
      repoUrl: "https://github.com/xiaods/k8e/tree/main/plugins/deepseek-harness/packages/dsh-k8e-sandbox-bundle",
      purposes: [
        "development-debugging",
        "safety-audit"
      ]
    },
    {
      rank: 191,
      name: "dsh-commandcode-provider",
      id: "Mars-Sea/dsh-commandcode-provider",
      feature: "非官方 Command Code 模型接入插件：注册 `commandcode` 路由，带实时模型目录与推理强度支持。",
      description: "非官方 Command Code 模型接入插件：注册 `commandcode` 路由，带实时模型目录与推理强度支持。",
      category: "模型与账号接入",
      stars: 519,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/Mars-Sea/dsh-commandcode-provider/",
      repoUrl: "https://github.com/Mars-Sea/dsh-commandcode-provider",
      purposes: [
        "model-access-budget"
      ]
    },
    {
      rank: 192,
      name: "eduwork#dsh-literature",
      id: "ECNU/EduWork--packages-dsh-literature",
      feature: "检索 DBLP 与 arXiv 文献、获取 BibTeX 和全文，支持归属当前会话的后台任务；由 EduWork 接续维护的 SihanLv/dsh-literature 分支。",
      description: "检索 DBLP 与 arXiv 文献、获取 BibTeX 和全文，支持归属当前会话的后台任务；由 EduWork 接续维护的 SihanLv/dsh-literature 分支。",
      category: "工具与能力",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-literature/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "writing-knowledge",
        "research-data"
      ]
    },
    {
      rank: 193,
      name: "eduwork#dsh-oidc",
      id: "ECNU/EduWork--packages-dsh-oidc",
      feature: "可配置的 OIDC 登录与令牌授权模型接入，支持 LiteLLM 和显式启用的 oidc-llm 集成，提供独立 DSH Web 后端。",
      description: "可配置的 OIDC 登录与令牌授权模型接入，支持 LiteLLM 和显式启用的 oidc-llm 集成，提供独立 DSH Web 后端。",
      category: "身份与通信",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-oidc/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "automation-integration",
        "model-access-budget",
        "safety-audit"
      ]
    },
    {
      rank: 194,
      name: "eduwork#dsh-knowledge-studio",
      id: "ECNU/EduWork--packages-dsh-knowledge-studio",
      feature: "基于工作区资料的 Studio，复用 DSH 模型与共享成果服务，制作报告、演示文稿、表格、思维导图、测验、闪卡及音视频。Office 生成需 Python 3.12+ 及相关依赖，并配置 DSH_OFFICE_PYTHON；媒体渲染需 Chromium；本地语音转写另需 whisper.cpp 和模型。",
      description: "基于工作区资料的 Studio，复用 DSH 模型与共享成果服务，制作报告、演示文稿、表格、思维导图、测验、闪卡及音视频。Office 生成需 Python 3.12+ 及相关依赖，并配置 DSH_OFFICE_PYTHON；媒体渲染需 Chromium；本地语音转写另需 whisper.cpp 和模型。",
      category: "文档与渲染",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-knowledge-studio/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "writing-knowledge",
        "image-video"
      ]
    },
    {
      rank: 195,
      name: "eduwork#dsh-mail",
      id: "ECNU/EduWork--packages-dsh-mail",
      feature: "通过只读 IMAP 检索邮件与获取附件，按 DSH 权限发送 SMTP 邮件，提供独立收发开关和接入凭据存储的设置页。",
      description: "通过只读 IMAP 检索邮件与获取附件，按 DSH 权限发送 SMTP 邮件，提供独立收发开关和接入凭据存储的设置页。",
      category: "工具与能力",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-mail/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "automation-integration",
        "remote-collaboration"
      ]
    },
    {
      rank: 196,
      name: "eduwork#dsh-memory",
      id: "ECNU/EduWork--packages-dsh-memory",
      feature: "本地语义记忆与过往对话检索，保留来源引用，支持编辑、保留、遗忘、撤销及 JSON 导入导出。",
      description: "本地语义记忆与过往对话检索，保留来源引用，支持编辑、保留、遗忘、撤销及 JSON 导入导出。",
      category: "记忆",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-memory/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "writing-knowledge"
      ]
    },
    {
      rank: 197,
      name: "eduwork#dsh-annotation",
      id: "ECNU/EduWork--packages-dsh-annotation",
      feature: "选取回复文字、编辑编号批注并随问题一起发送，复用 DSH 原生输入框引用、草稿保存和发送流程；需 DSH 0.2.x 系列中的 0.2.1-rc.2 或更新版本。",
      description: "选取回复文字、编辑编号批注并随问题一起发送，复用 DSH 原生输入框引用、草稿保存和发送流程；需 DSH 0.2.x 系列中的 0.2.1-rc.2 或更新版本。",
      category: "UI 增强",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-annotation/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "writing-knowledge",
        "productivity-ui"
      ]
    },
    {
      rank: 198,
      name: "eduwork#dsh-remote-access",
      id: "ECNU/EduWork--packages-dsh-remote-access",
      feature: "通过自托管 HTTPS/WebSocket 中继，在手机或其他浏览器中访问运行中的 DSH，支持端到端加密、本机确认配对和撤销设备；包含中继服务与部署指南。",
      description: "通过自托管 HTTPS/WebSocket 中继，在手机或其他浏览器中访问运行中的 DSH，支持端到端加密、本机确认配对和撤销设备；包含中继服务与部署指南。",
      category: "远程与移动端",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-remote-access/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "remote-collaboration"
      ]
    },
    {
      rank: 199,
      name: "eduwork#dsh-decision",
      id: "ECNU/EduWork--packages-dsh-decision",
      feature: "通过 SystemOne 兼容服务对给定材料进行标签分类、条件概率判断和量表评分，提供原生 DSH 工具与配套技能；需自行配置服务地址、模型和认证。",
      description: "通过 SystemOne 兼容服务对给定材料进行标签分类、条件概率判断和量表评分，提供原生 DSH 工具与配套技能；需自行配置服务地址、模型和认证。",
      category: "工具与能力",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-decision/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "automation-integration",
        "research-data"
      ]
    },
    {
      rank: 200,
      name: "eduwork#dsh-side-chat",
      id: "ECNU/EduWork--packages-dsh-side-chat",
      feature: "从消息开启继承历史快照的临时侧聊，关闭后归档；可选配合批注插件从选中文字发起提问。需要兼容的 DSH Web 对话、Workspace 和右侧栏接口。",
      description: "从消息开启继承历史快照的临时侧聊，关闭后归档；可选配合批注插件从选中文字发起提问。需要兼容的 DSH Web 对话、Workspace 和右侧栏接口。",
      category: "会话与消息",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-side-chat/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 201,
      name: "eduwork#dsh-verymath",
      id: "ECNU/EduWork--packages-dsh-verymath",
      feature: "在 DSH 中选择和管理 VeryMath 官方数学研究技能，提供环境检查、可编辑术语库和论文依赖图；数学工具链需另行配置。",
      description: "在 DSH 中选择和管理 VeryMath 官方数学研究技能，提供环境检查、可编辑术语库和论文依赖图；数学工具链需另行配置。",
      category: "工作流与自动化",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-verymath/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "writing-knowledge",
        "research-data"
      ]
    },
    {
      rank: 202,
      name: "eduwork#dsh-message-edit",
      id: "ECNU/EduWork--packages-dsh-message-edit",
      feature: "编辑已发送的用户消息和附件，通过 DSH 原生分叉重新发送，原对话保留在归档中，并支持编辑草稿保留。",
      description: "编辑已发送的用户消息和附件，通过 DSH 原生分叉重新发送，原对话保留在归档中，并支持编辑草稿保留。",
      category: "会话与消息",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-message-edit/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "productivity-ui"
      ]
    },
    {
      rank: 203,
      name: "eduwork#dsh-auto-approval",
      id: "ECNU/EduWork--packages-dsh-auto-approval",
      feature: "按需启用规则和用户配置的 SystemOne 兼容服务，审查命令及文件工具的沙箱越界申请；不确定或失败时保留人工确认。",
      description: "按需启用规则和用户配置的 SystemOne 兼容服务，审查命令及文件工具的沙箱越界申请；不确定或失败时保留人工确认。",
      category: "安全与权限",
      stars: 514,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/ECNU/EduWork--packages-dsh-auto-approval/",
      repoUrl: "https://github.com/ECNU/EduWork",
      purposes: [
        "automation-integration",
        "safety-audit"
      ]
    },
    {
      rank: 204,
      name: "dsh-tiana",
      id: "tianacloud/dsh-tiana",
      feature: "DSH 侧栏中的 Tiana 面板：把会话里做好的网页应用、SQLite 数据库或后端 API 部署到 TianaCloud 并拿到可访问网址；可浏览并克隆应用模板（沙箱 iframe 预览、本地热更新），并按空间管理已发布的站点。",
      description: "DSH 侧栏中的 Tiana 面板：把会话里做好的网页应用、SQLite 数据库或后端 API 部署到 TianaCloud 并拿到可访问网址；可浏览并克隆应用模板（沙箱 iframe 预览、本地热更新），并按空间管理已发布的站点。",
      category: "工具与能力",
      stars: 508,
      marketUrl: "https://awesome-dsh-plugin.com/zh/p/tianacloud/dsh-tiana/",
      repoUrl: "https://github.com/tianacloud/dsh-tiana",
      purposes: [
        "development-debugging",
        "automation-integration"
      ]
    }
  ]
};

// src/client/CuratedMarket.tsx
var import_react2 = require("react");

// src/client/filter.ts
var ALL_CATEGORY = "";
function categoryCounts(plugins) {
  const counts = /* @__PURE__ */ new Map();
  for (const p of plugins) {
    if (!p.category) continue;
    counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
  }
  return [...counts.entries()].map(([category, count]) => ({ category, count })).sort((a, b) => b.count - a.count || a.category.localeCompare(b.category, "zh-Hans-CN"));
}
function normalize(text) {
  return text.trim().toLocaleLowerCase();
}
function filterPlugins(plugins, options) {
  const category = options.category ?? ALL_CATEGORY;
  const query = normalize(options.query ?? "");
  return plugins.filter((p) => category === ALL_CATEGORY ? true : p.category === category).filter((p) => !options.purpose || p.purposes.includes(options.purpose)).filter((p) => {
    if (!query) return true;
    return normalize(p.name).includes(query) || normalize(p.description).includes(query);
  }).sort((a, b) => a.rank - b.rank);
}
function formatStars(stars) {
  if (!Number.isFinite(stars)) return "";
  if (stars < 1e3) return String(stars);
  const k = stars / 1e3;
  const text = (Math.round(k * 10) / 10).toString();
  return `${text}k`;
}
function isSafeHttpUrl(url) {
  return /^https?:\/\//i.test(url);
}

// src/data/install-commands.json
var install_commands_default = {
  source: "各插件「市场页面」（awesome-dsh-plugin.com）的「安装」区块",
  fetchedAt: "2026-12-14",
  commands: {
    "tt-a1i/archify--integrations-deepseek-harness": {
      installSpec: "@tt-a1i/archify-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @tt-a1i/archify-dsh",
        "dsh plugin --profile web add github:tt-a1i/archify#path:/integrations/deepseek-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:tt-a1i/archify#path:/integrations/deepseek-harness"
    },
    "Ebony-Vinyl/dsh-our-free-model": {
      installSpec: "github:Ebony-Vinyl/dsh-our-free-model",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Ebony-Vinyl/dsh-our-free-model"
      ],
      githubCommand: "dsh plugin --profile web add github:Ebony-Vinyl/dsh-our-free-model"
    },
    "tw93/Mole--plugins-mole": {
      installSpec: "dsh-mole",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-mole",
        "dsh plugin --profile web add github:tw93/Mole#path:/plugins/mole"
      ],
      githubCommand: "dsh plugin --profile web add github:tw93/Mole#path:/plugins/mole"
    },
    "vectorize-io/hindsight--hindsight-integrations-coding-agents": {
      installSpec: "@vectorize-io/hindsight-coding-agents",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @vectorize-io/hindsight-coding-agents",
        "dsh plugin --profile web add github:vectorize-io/hindsight#path:/hindsight-integrations/coding-agents"
      ],
      githubCommand: "dsh plugin --profile web add github:vectorize-io/hindsight#path:/hindsight-integrations/coding-agents"
    },
    "volcengine/OpenViking--examples-dsh-memory-plugin": {
      installSpec: "@openviking/dsh-memory-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @openviking/dsh-memory-plugin",
        "dsh plugin --profile web add github:volcengine/OpenViking#path:/examples/dsh-memory-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:volcengine/OpenViking#path:/examples/dsh-memory-plugin"
    },
    "Tencent/WeKnora--packages-dsh-weknora": {
      installSpec: "@wxg-prc-cpg/dsh-weknora",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @wxg-prc-cpg/dsh-weknora",
        "dsh plugin --profile web add github:Tencent/WeKnora#path:/packages/dsh-weknora"
      ],
      githubCommand: "dsh plugin --profile web add github:Tencent/WeKnora#path:/packages/dsh-weknora"
    },
    "DayuanJiang/next-ai-draw-io--packages-dsh-plugin": {
      installSpec: "@next-ai-drawio/dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @next-ai-drawio/dsh",
        "dsh plugin --profile web add github:DayuanJiang/next-ai-draw-io#path:/packages/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:DayuanJiang/next-ai-draw-io#path:/packages/dsh-plugin"
    },
    "yikart/AiToEarn--skills-dsh-plugin-aitoearn": {
      installSpec: "github:yikart/AiToEarn#path:/skills/dsh-plugin-aitoearn",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:yikart/AiToEarn#path:/skills/dsh-plugin-aitoearn"
      ],
      githubCommand: "dsh plugin --profile web add github:yikart/AiToEarn#path:/skills/dsh-plugin-aitoearn"
    },
    "kingcharleslzy-ai/dsh-purge": {
      installSpec: "https://github.com/kingcharleslzy-ai/dsh-purge/releases/latest/download/dsh-purge-community.tgz",
      installSource: "release",
      installCommands: [
        'dsh plugin --profile web add -w "https://github.com/kingcharleslzy-ai/dsh-purge/releases/latest/download/dsh-purge-community.tgz"',
        "dsh plugin --profile web add github:kingcharleslzy-ai/dsh-purge"
      ],
      githubCommand: "dsh plugin --profile web add github:kingcharleslzy-ai/dsh-purge"
    },
    "dsh-market/dsh-market": {
      installSpec: "dshmarket",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dshmarket",
        "dsh plugin --profile web add github:dsh-market/dsh-market"
      ],
      githubCommand: "dsh plugin --profile web add github:dsh-market/dsh-market"
    },
    "MemTensor/MemOS--apps-memos-local-plugin": {
      installSpec: "github:MemTensor/MemOS#path:/apps/memos-local-plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:MemTensor/MemOS#path:/apps/memos-local-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:MemTensor/MemOS#path:/apps/memos-local-plugin"
    },
    "Tencent/BrowserSkill--packages-dsh-plugin-browserskill": {
      installSpec: "@wxg-prc-cpg/browser-skill-dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @wxg-prc-cpg/browser-skill-dsh-plugin",
        "dsh plugin --profile web add github:Tencent/BrowserSkill#path:/packages/dsh-plugin-browserskill"
      ],
      githubCommand: "dsh plugin --profile web add github:Tencent/BrowserSkill#path:/packages/dsh-plugin-browserskill"
    },
    "superdesigndev/treg": {
      installSpec: "github:superdesigndev/treg",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:superdesigndev/treg"
      ],
      githubCommand: "dsh plugin --profile web add github:superdesigndev/treg"
    },
    "zhu1090093659/dsh-web--packages-dsh-skill-explorer": {
      installSpec: "@linxin666/dsh-client-ui-skill-explorer",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @linxin666/dsh-client-ui-skill-explorer",
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-skill-explorer"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-skill-explorer"
    },
    "zhu1090093659/dsh-web--packages-dsh-task-board": {
      installSpec: "@linxin666/dsh-client-ui-task-board",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @linxin666/dsh-client-ui-task-board",
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-task-board"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-task-board"
    },
    "zhu1090093659/dsh-web--packages-dsh-ssh": {
      installSpec: "@linxin666/dsh-ssh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @linxin666/dsh-ssh",
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-ssh"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-ssh"
    },
    "zhu1090093659/dsh-web--packages-dsh-web-all": {
      installSpec: "@linxin666/dsh-web-all",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @linxin666/dsh-web-all",
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-web-all"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-web-all"
    },
    "zhu1090093659/dsh-web--packages-dsh-git-graph": {
      installSpec: "@linxin666/dsh-client-ui-git-graph",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @linxin666/dsh-client-ui-git-graph",
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-git-graph"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-git-graph"
    },
    "zhu1090093659/dsh-web--packages-dsh-remote-web-ui": {
      installSpec: "@linxin666/dsh-remote-web-ui",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @linxin666/dsh-remote-web-ui",
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-remote-web-ui"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-remote-web-ui"
    },
    "zhu1090093659/dsh-web--packages-dsh-plugin-manager": {
      installSpec: "github:zhu1090093659/dsh-web#path:/packages/dsh-plugin-manager",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-plugin-manager"
      ],
      githubCommand: "dsh plugin --profile web add github:zhu1090093659/dsh-web#path:/packages/dsh-plugin-manager"
    },
    "elysia395/dsh-wallpaper-engine": {
      installSpec: "dsh-plugin-wallpaper-engine",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-wallpaper-engine",
        "dsh plugin --profile web add github:elysia395/dsh-wallpaper-engine"
      ],
      githubCommand: "dsh plugin --profile web add github:elysia395/dsh-wallpaper-engine"
    },
    "ranxianglei/billion-context": {
      installSpec: "billion-context",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add billion-context",
        "dsh plugin --profile web add github:ranxianglei/billion-context"
      ],
      githubCommand: "dsh plugin --profile web add github:ranxianglei/billion-context"
    },
    "ccch1mneyyy/dsh-TUI": {
      installSpec: "@deepseek-harness-tui/dsh-tui",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @deepseek-harness-tui/dsh-tui",
        "dsh plugin --profile web add github:ccch1mneyyy/dsh-TUI"
      ],
      githubCommand: "dsh plugin --profile web add github:ccch1mneyyy/dsh-TUI"
    },
    "MeteorNOX/DeepSeek-Balance-Whale-Widget": {
      installSpec: "dsh-whale-widget",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-whale-widget",
        "dsh plugin --profile web add github:MeteorNOX/DeepSeek-Balance-Whale-Widget"
      ],
      githubCommand: "dsh plugin --profile web add github:MeteorNOX/DeepSeek-Balance-Whale-Widget"
    },
    "PC2005-cloud/dsh-pet--dsh-pet": {
      installSpec: "dsh-pet",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-pet",
        "dsh plugin --profile web add github:PC2005-cloud/dsh-pet#path:/dsh-pet"
      ],
      githubCommand: "dsh plugin --profile web add github:PC2005-cloud/dsh-pet#path:/dsh-pet"
    },
    "yjh051108/dsh-routing-suite": {
      installSpec: "github:yjh051108/dsh-routing-suite",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:yjh051108/dsh-routing-suite"
      ],
      githubCommand: "dsh plugin --profile web add github:yjh051108/dsh-routing-suite"
    },
    "QingYunA/answer-me-with-html": {
      installSpec: "github:QingYunA/answer-me-with-html",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:QingYunA/answer-me-with-html"
      ],
      githubCommand: "dsh plugin --profile web add github:QingYunA/answer-me-with-html"
    },
    "loopx-project/loopx--packages-dsh-loopx-plugin": {
      installSpec: "dsh-loopx-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-loopx-plugin",
        'dsh plugin --profile web add -w "https://github.com/loopx-project/loopx/releases/download/dsh-loopx-plugin-v0.1.1-beta.8/dsh-loopx-plugin-0.1.1-beta.8.tgz"',
        "dsh plugin --profile web add github:loopx-project/loopx#path:/packages/dsh-loopx-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:loopx-project/loopx#path:/packages/dsh-loopx-plugin"
    },
    "Q00/ouroboros--integrations-dsh-plugin": {
      installSpec: "github:Q00/ouroboros#path:/integrations/dsh-plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Q00/ouroboros#path:/integrations/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:Q00/ouroboros#path:/integrations/dsh-plugin"
    },
    "T-Auto/dsh-ops": {
      installSpec: "dsh-ops",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-ops",
        "dsh plugin --profile web add github:T-Auto/dsh-ops"
      ],
      githubCommand: "dsh plugin --profile web add github:T-Auto/dsh-ops"
    },
    "bowenliang123/dsh-context": {
      installSpec: "dsh-context",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-context",
        "dsh plugin --profile web add github:bowenliang123/dsh-context"
      ],
      githubCommand: "dsh plugin --profile web add github:bowenliang123/dsh-context"
    },
    "iflytek/skillhub--plugins-dsh": {
      installSpec: "@astron-team/skillhub-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @astron-team/skillhub-dsh",
        "dsh plugin --profile web add github:iflytek/skillhub#path:/plugins/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:iflytek/skillhub#path:/plugins/dsh"
    },
    "omdsh-dev/DSH-better-sidebar": {
      installSpec: "dsh-better-sidebar",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-better-sidebar",
        "dsh plugin --profile web add github:omdsh-dev/DSH-better-sidebar"
      ],
      githubCommand: "dsh plugin --profile web add github:omdsh-dev/DSH-better-sidebar"
    },
    "Hithink-Tech-Org/Financial-API--dsh-plugins-hithink-finance": {
      installSpec: "@hithink-tech/dsh-finance",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @hithink-tech/dsh-finance",
        'dsh plugin --profile web add -w "https://github.com/Hithink-Tech-Org/Financial-API/releases/download/v0.2.5/hithink-tech-dsh-finance-0.1.0.tgz"',
        "dsh plugin --profile web add github:Hithink-Tech-Org/Financial-API#path:/dsh-plugins/hithink-finance"
      ],
      githubCommand: "dsh plugin --profile web add github:Hithink-Tech-Org/Financial-API#path:/dsh-plugins/hithink-finance"
    },
    "liustack/modlens": {
      installSpec: "@liustack/modlens",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @liustack/modlens",
        "dsh plugin --profile web add github:liustack/modlens"
      ],
      githubCommand: "dsh plugin --profile web add github:liustack/modlens"
    },
    "Minglink/dsh-infinite-gen-4": {
      installSpec: "github:Minglink/dsh-infinite-gen-4",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Minglink/dsh-infinite-gen-4"
      ],
      githubCommand: "dsh plugin --profile web add github:Minglink/dsh-infinite-gen-4"
    },
    "liguobao/ds-harness-remote": {
      installSpec: "ds-harness-remote",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add ds-harness-remote",
        'dsh plugin --profile web add -w "https://github.com/liguobao/ds-harness-remote/releases/download/v0.6.0/ds-harness-remote-0.6.0.tgz"',
        "dsh plugin --profile web add github:liguobao/ds-harness-remote"
      ],
      githubCommand: "dsh plugin --profile web add github:liguobao/ds-harness-remote"
    },
    "xmanrui/dsh-im": {
      installSpec: "@xmanrui/dsh-im",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @xmanrui/dsh-im",
        "dsh plugin --profile web add github:xmanrui/dsh-im"
      ],
      githubCommand: "dsh plugin --profile web add github:xmanrui/dsh-im"
    },
    "strukto-ai/mirage--typescript-packages-dsh": {
      installSpec: "@struktoai/mirage-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @struktoai/mirage-dsh",
        "dsh plugin --profile web add github:strukto-ai/mirage#path:/typescript/packages/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:strukto-ai/mirage#path:/typescript/packages/dsh"
    },
    "agentscope-ai/ReMe--integrations-dsh": {
      installSpec: "@agentscope-ai/reme-dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @agentscope-ai/reme-dsh-plugin",
        "dsh plugin --profile web add github:agentscope-ai/ReMe#path:/integrations/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:agentscope-ai/ReMe#path:/integrations/dsh"
    },
    "helloHub1212/dsh-windows-mcp": {
      installSpec: "dsh-windows-mcp",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-windows-mcp",
        "dsh plugin --profile web add github:helloHub1212/dsh-windows-mcp"
      ],
      githubCommand: "dsh plugin --profile web add github:helloHub1212/dsh-windows-mcp"
    },
    "chuspeeism/dashi-taskboard--integrations-deepseek-harness": {
      installSpec: "github:chuspeeism/dashi-taskboard#path:/integrations/deepseek-harness",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:chuspeeism/dashi-taskboard#path:/integrations/deepseek-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:chuspeeism/dashi-taskboard#path:/integrations/deepseek-harness"
    },
    "shaobeichen/dsh-pocket": {
      installSpec: "dsh-pocket",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-pocket",
        "dsh plugin --profile web add github:shaobeichen/dsh-pocket"
      ],
      githubCommand: "dsh plugin --profile web add github:shaobeichen/dsh-pocket"
    },
    "NanmiCoder/dsh-agent-teams": {
      installSpec: "@nanmicoder/dsh-agent-teams",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @nanmicoder/dsh-agent-teams",
        "dsh plugin --profile web add github:NanmiCoder/dsh-agent-teams"
      ],
      githubCommand: "dsh plugin --profile web add github:NanmiCoder/dsh-agent-teams"
    },
    "EthanYoQ/AI-Novel-Writer--plugins-dsh-ai-novel-writer": {
      installSpec: "@ethanyoq/dsh-ai-novel-writer",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @ethanyoq/dsh-ai-novel-writer",
        "dsh plugin --profile web add github:EthanYoQ/AI-Novel-Writer#path:/plugins/dsh-ai-novel-writer"
      ],
      githubCommand: "dsh plugin --profile web add github:EthanYoQ/AI-Novel-Writer#path:/plugins/dsh-ai-novel-writer"
    },
    "Small-tailqwq/dsh-deep-whale--maid-atelier": {
      installSpec: "@smalltailqwq/dsh-client-ui-skin-maid-atelier",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @smalltailqwq/dsh-client-ui-skin-maid-atelier",
        "dsh plugin --profile web add github:Small-tailqwq/dsh-deep-whale#path:/maid-atelier"
      ],
      githubCommand: "dsh plugin --profile web add github:Small-tailqwq/dsh-deep-whale#path:/maid-atelier"
    },
    "zilliztech/memsearch--plugins-dsh": {
      installSpec: "@zilliz/memsearch-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @zilliz/memsearch-dsh",
        "dsh plugin --profile web add github:zilliztech/memsearch#path:/plugins/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:zilliztech/memsearch#path:/plugins/dsh"
    },
    "dingminhua/dsh-connect-workbuddy": {
      installSpec: "dsh-connect-workbuddy",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-connect-workbuddy",
        "dsh plugin --profile web add github:dingminhua/dsh-connect-workbuddy"
      ],
      githubCommand: "dsh plugin --profile web add github:dingminhua/dsh-connect-workbuddy"
    },
    "sixtysevenlf/dsh-blender-plugin": {
      installSpec: "dsh-blender-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-blender-plugin",
        "dsh plugin --profile web add github:sixtysevenlf/dsh-blender-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:sixtysevenlf/dsh-blender-plugin"
    },
    "kenryu42/cc-safety-net": {
      installSpec: "cc-safety-net",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add cc-safety-net",
        "dsh plugin --profile web add github:kenryu42/cc-safety-net"
      ],
      githubCommand: "dsh plugin --profile web add github:kenryu42/cc-safety-net"
    },
    "shanliuling/dsh-image-gen": {
      installSpec: "dsh-image-gen",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-image-gen",
        "dsh plugin --profile web add github:shanliuling/dsh-image-gen"
      ],
      githubCommand: "dsh plugin --profile web add github:shanliuling/dsh-image-gen"
    },
    "DDDMUC/dsh-free-search": {
      installSpec: "dsh-free-search",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-free-search",
        "dsh plugin --profile web add github:DDDMUC/dsh-free-search"
      ],
      githubCommand: "dsh plugin --profile web add github:DDDMUC/dsh-free-search"
    },
    "flizzywine/dsh-tavern--tavern-plugin-packages-dsh-tavern": {
      installSpec: "https://github.com/flizzywine/dsh-tavern/releases/download/launcher-current/dsh-tavern.tgz",
      installSource: "release",
      installCommands: [
        'dsh plugin --profile web add -w "https://github.com/flizzywine/dsh-tavern/releases/download/launcher-current/dsh-tavern.tgz"',
        "dsh plugin --profile web add github:flizzywine/dsh-tavern#path:/tavern-plugin/packages/dsh-tavern"
      ],
      githubCommand: "dsh plugin --profile web add github:flizzywine/dsh-tavern#path:/tavern-plugin/packages/dsh-tavern"
    },
    "woniuniuniu/dsh-media-desk": {
      installSpec: "dsh-media-desk",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-media-desk",
        "dsh plugin --profile web add github:woniuniuniu/dsh-media-desk"
      ],
      githubCommand: "dsh plugin --profile web add github:woniuniuniu/dsh-media-desk"
    },
    "ADWMC/helm-d--packages-helmd": {
      installSpec: "https://github.com/ADWMC/helm-d/releases/download/v0.5.2/helmd.tgz",
      installSource: "release",
      installCommands: [
        'dsh plugin --profile web add -w "https://github.com/ADWMC/helm-d/releases/download/v0.5.2/helmd.tgz"',
        "dsh plugin --profile web add github:ADWMC/helm-d#path:/packages/helmd"
      ],
      githubCommand: "dsh plugin --profile web add github:ADWMC/helm-d#path:/packages/helmd"
    },
    "vshulcz/deja-vu--extensions-dsh": {
      installSpec: "dsh-deja",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-deja",
        "dsh plugin --profile web add github:vshulcz/deja-vu#path:/extensions/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:vshulcz/deja-vu#path:/extensions/dsh"
    },
    "Miaotofu01/Study-Mate": {
      installSpec: "@yunmiao/studymate",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @yunmiao/studymate",
        "dsh plugin --profile web add github:Miaotofu01/Study-Mate"
      ],
      githubCommand: "dsh plugin --profile web add github:Miaotofu01/Study-Mate"
    },
    "hyhmrright/brooks-lint": {
      installSpec: "brooks-lint",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add brooks-lint",
        "dsh plugin --profile web add github:hyhmrright/brooks-lint"
      ],
      githubCommand: "dsh plugin --profile web add github:hyhmrright/brooks-lint"
    },
    "zhoushoujianwork/easyeda-agent": {
      installSpec: "https://github.com/zhoushoujianwork/easyeda-agent/releases/latest/download/easyeda-agent-dsh.tgz",
      installSource: "release",
      installCommands: [
        'dsh plugin --profile web add -w "https://github.com/zhoushoujianwork/easyeda-agent/releases/latest/download/easyeda-agent-dsh.tgz"',
        "dsh plugin --profile web add github:zhoushoujianwork/easyeda-agent"
      ],
      githubCommand: "dsh plugin --profile web add github:zhoushoujianwork/easyeda-agent"
    },
    "c1overzz/dsh-bili-scroll": {
      installSpec: "dsh-bili-scroll",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-bili-scroll",
        "dsh plugin --profile web add github:c1overzz/dsh-bili-scroll"
      ],
      githubCommand: "dsh plugin --profile web add github:c1overzz/dsh-bili-scroll"
    },
    "first-fluke/oh-my-agent--integrations-dsh": {
      installSpec: "github:first-fluke/oh-my-agent#path:/integrations/dsh",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:first-fluke/oh-my-agent#path:/integrations/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:first-fluke/oh-my-agent#path:/integrations/dsh"
    },
    "GanyuanRan/Aegis": {
      installSpec: "github:GanyuanRan/Aegis",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:GanyuanRan/Aegis"
      ],
      githubCommand: "dsh plugin --profile web add github:GanyuanRan/Aegis"
    },
    "OpenPetsHQ/openpets--packages-dsh": {
      installSpec: "@open-pets/dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @open-pets/dsh",
        "dsh plugin --profile web add github:OpenPetsHQ/openpets#path:/packages/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:OpenPetsHQ/openpets#path:/packages/dsh"
    },
    "yjl9903/AnimeGarden--plugins-dsh": {
      installSpec: "dsh-plugin-animegarden",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-animegarden",
        "dsh plugin --profile web add github:yjl9903/AnimeGarden#path:/plugins/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:yjl9903/AnimeGarden#path:/plugins/dsh"
    },
    "ysr666/dsh-vision-router": {
      installSpec: "dsh-vision-router",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-vision-router",
        "dsh plugin --profile web add github:ysr666/dsh-vision-router"
      ],
      githubCommand: "dsh plugin --profile web add github:ysr666/dsh-vision-router"
    },
    "omdsh-dev/dsh-mnemon": {
      installSpec: "dsh-mnemon",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-mnemon",
        "dsh plugin --profile web add github:omdsh-dev/dsh-mnemon"
      ],
      githubCommand: "dsh plugin --profile web add github:omdsh-dev/dsh-mnemon"
    },
    "op7418/dsh-guizang-design": {
      installSpec: "dsh-guizang-design",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-guizang-design",
        "dsh plugin --profile web add github:op7418/dsh-guizang-design"
      ],
      githubCommand: "dsh plugin --profile web add github:op7418/dsh-guizang-design"
    },
    "liangmianya/dsh-synapse": {
      installSpec: "github:liangmianya/dsh-synapse",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:liangmianya/dsh-synapse"
      ],
      githubCommand: "dsh plugin --profile web add github:liangmianya/dsh-synapse"
    },
    "omdsh-dev/dsh-browser--packages-browser-bridge-browser": {
      installSpec: "github:omdsh-dev/dsh-browser#path:/packages/browser/bridge-browser",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:omdsh-dev/dsh-browser#path:/packages/browser/bridge-browser"
      ],
      githubCommand: "dsh plugin --profile web add github:omdsh-dev/dsh-browser#path:/packages/browser/bridge-browser"
    },
    "Alterssss/dsh-bili-whale": {
      installSpec: "github:Alterssss/dsh-bili-whale",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Alterssss/dsh-bili-whale"
      ],
      githubCommand: "dsh plugin --profile web add github:Alterssss/dsh-bili-whale"
    },
    "TencentCloudBase/CloudBase-AI-Toolkit--dsh-plugin": {
      installSpec: "@cloudbase/dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @cloudbase/dsh-plugin",
        "dsh plugin --profile web add github:TencentCloudBase/CloudBase-AI-Toolkit#path:/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:TencentCloudBase/CloudBase-AI-Toolkit#path:/dsh-plugin"
    },
    "Yu-tao-Li/dsh-computer-use-win": {
      installSpec: "dsh-computer-use-win",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-computer-use-win",
        "dsh plugin --profile web add github:Yu-tao-Li/dsh-computer-use-win"
      ],
      githubCommand: "dsh plugin --profile web add github:Yu-tao-Li/dsh-computer-use-win"
    },
    "superdesigndev/superdesign-skill": {
      installSpec: "github:superdesigndev/superdesign-skill",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:superdesigndev/superdesign-skill"
      ],
      githubCommand: "dsh plugin --profile web add github:superdesigndev/superdesign-skill"
    },
    "omdsh-dev/dsh-genui": {
      installSpec: "@changfenhuang/dsh-genui",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @changfenhuang/dsh-genui",
        "dsh plugin --profile web add github:omdsh-dev/dsh-genui"
      ],
      githubCommand: "dsh plugin --profile web add github:omdsh-dev/dsh-genui"
    },
    "LiPu-jpg/Openwrite": {
      installSpec: "dsh-openwrite",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-openwrite",
        'dsh plugin --profile web add -w "https://github.com/LiPu-jpg/Openwrite/releases/download/v0.2.8/dsh-openwrite-0.2.8.tgz"',
        "dsh plugin --profile web add github:LiPu-jpg/Openwrite"
      ],
      githubCommand: "dsh plugin --profile web add github:LiPu-jpg/Openwrite"
    },
    "liustack/modsearch": {
      installSpec: "@liustack/modsearch",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @liustack/modsearch",
        "dsh plugin --profile web add github:liustack/modsearch"
      ],
      githubCommand: "dsh plugin --profile web add github:liustack/modsearch"
    },
    "saya-ch/dsh-mobile": {
      installSpec: "dsh-mobile",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-mobile",
        "dsh plugin --profile web add github:saya-ch/dsh-mobile"
      ],
      githubCommand: "dsh plugin --profile web add github:saya-ch/dsh-mobile"
    },
    "fourzkw/dsh-drawai": {
      installSpec: "dsh-drawai",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-drawai",
        "dsh plugin --profile web add github:fourzkw/dsh-drawai"
      ],
      githubCommand: "dsh plugin --profile web add github:fourzkw/dsh-drawai"
    },
    "tong-io/tongflow--packages-dsh-tongflow": {
      installSpec: "dsh-tongflow",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-tongflow",
        "dsh plugin --profile web add github:tong-io/tongflow#path:/packages/dsh-tongflow"
      ],
      githubCommand: "dsh plugin --profile web add github:tong-io/tongflow#path:/packages/dsh-tongflow"
    },
    "Alice-Marx/dsh-model-router": {
      installSpec: "@ljwei-stak/dsh-model-route-bot",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @ljwei-stak/dsh-model-route-bot",
        "dsh plugin --profile web add github:Alice-Marx/dsh-model-router"
      ],
      githubCommand: "dsh plugin --profile web add github:Alice-Marx/dsh-model-router"
    },
    "kingcharleslzy-ai/dsh-qwen-studio": {
      installSpec: "https://github.com/kingcharleslzy-ai/dsh-qwen-studio/releases/latest/download/dsh-qwen-studio.tgz",
      installSource: "release",
      installCommands: [
        'dsh plugin --profile web add -w "https://github.com/kingcharleslzy-ai/dsh-qwen-studio/releases/latest/download/dsh-qwen-studio.tgz"',
        "dsh plugin --profile web add github:kingcharleslzy-ai/dsh-qwen-studio"
      ],
      githubCommand: "dsh plugin --profile web add github:kingcharleslzy-ai/dsh-qwen-studio"
    },
    "csyangwen/dsh-memory-evolve": {
      installSpec: "github:csyangwen/dsh-memory-evolve",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:csyangwen/dsh-memory-evolve"
      ],
      githubCommand: "dsh plugin --profile web add github:csyangwen/dsh-memory-evolve"
    },
    "SeaOf0/dsh-redteam-model": {
      installSpec: "github:SeaOf0/dsh-redteam-model",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:SeaOf0/dsh-redteam-model"
      ],
      githubCommand: "dsh plugin --profile web add github:SeaOf0/dsh-redteam-model"
    },
    "Anionex/dsh-vision-toolkit": {
      installSpec: "@anionex/dsh-vision-toolkit",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @anionex/dsh-vision-toolkit",
        "dsh plugin --profile web add github:Anionex/dsh-vision-toolkit"
      ],
      githubCommand: "dsh plugin --profile web add github:Anionex/dsh-vision-toolkit"
    },
    "toby-bridges/api-relay-audit": {
      installSpec: "dsh-api-relay-audit",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-api-relay-audit",
        "dsh plugin --profile web add github:toby-bridges/api-relay-audit"
      ],
      githubCommand: "dsh plugin --profile web add github:toby-bridges/api-relay-audit"
    },
    "Aisland-SJL/dsh-worktable--01_content": {
      installSpec: "https://github.com/Aisland-SJL/dsh-worktable/releases/latest/download/dsh-worktable.tgz",
      installSource: "release",
      installCommands: [
        'dsh plugin --profile web add -w "https://github.com/Aisland-SJL/dsh-worktable/releases/latest/download/dsh-worktable.tgz"',
        "dsh plugin --profile web add github:Aisland-SJL/dsh-worktable#path:/01_content"
      ],
      githubCommand: "dsh plugin --profile web add github:Aisland-SJL/dsh-worktable#path:/01_content"
    },
    "6shenhonghong9/dsh-startup-screen": {
      installSpec: "github:6shenhonghong9/dsh-startup-screen",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:6shenhonghong9/dsh-startup-screen"
      ],
      githubCommand: "dsh plugin --profile web add github:6shenhonghong9/dsh-startup-screen"
    },
    "WNLUO/dsh-mobile-plugin": {
      installSpec: "dsh-mobile-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-mobile-plugin",
        "dsh plugin --profile web add github:WNLUO/dsh-mobile-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:WNLUO/dsh-mobile-plugin"
    },
    "SAOS-3624/dsh-see-now": {
      installSpec: "dsh-see-now",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-see-now",
        "dsh plugin --profile web add github:SAOS-3624/dsh-see-now"
      ],
      githubCommand: "dsh plugin --profile web add github:SAOS-3624/dsh-see-now"
    },
    "aureth-labs/dsh-aurabot-qq": {
      installSpec: "dsh-aurabot-qq",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-aurabot-qq",
        "dsh plugin --profile web add github:aureth-labs/dsh-aurabot-qq"
      ],
      githubCommand: "dsh plugin --profile web add github:aureth-labs/dsh-aurabot-qq"
    },
    "chenxiachan/thoughtdag--dsh": {
      installSpec: "dsh-thoughtdag",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-thoughtdag",
        "dsh plugin --profile web add github:chenxiachan/thoughtdag#path:/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:chenxiachan/thoughtdag#path:/dsh"
    },
    "Nwflower/dsh-claude-style": {
      installSpec: "dsh-claude-style",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-claude-style",
        "dsh plugin --profile web add github:Nwflower/dsh-claude-style"
      ],
      githubCommand: "dsh plugin --profile web add github:Nwflower/dsh-claude-style"
    },
    "Han-1413141/dsh-cost-meter": {
      installSpec: "dsh-cost-meter",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-cost-meter",
        "dsh plugin --profile web add github:Han-1413141/dsh-cost-meter"
      ],
      githubCommand: "dsh plugin --profile web add github:Han-1413141/dsh-cost-meter"
    },
    "dream-num/dsh-univer-office": {
      installSpec: "dsh-univer-office",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-univer-office",
        "dsh plugin --profile web add github:dream-num/dsh-univer-office"
      ],
      githubCommand: "dsh plugin --profile web add github:dream-num/dsh-univer-office"
    },
    "FuRongJun-1999/dsh-memory": {
      installSpec: "@furongjun1999/dsh-memory",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @furongjun1999/dsh-memory",
        "dsh plugin --profile web add github:FuRongJun-1999/dsh-memory"
      ],
      githubCommand: "dsh plugin --profile web add github:FuRongJun-1999/dsh-memory"
    },
    "Nagi-ovo/dsh-ads": {
      installSpec: "@nagi-ovo/dsh-ads",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @nagi-ovo/dsh-ads",
        "dsh plugin --profile web add github:Nagi-ovo/dsh-ads"
      ],
      githubCommand: "dsh plugin --profile web add github:Nagi-ovo/dsh-ads"
    },
    "theBigGavin/marketingdashboard": {
      installSpec: "github:theBigGavin/marketingdashboard",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:theBigGavin/marketingdashboard"
      ],
      githubCommand: "dsh plugin --profile web add github:theBigGavin/marketingdashboard"
    },
    "anysearch-team/anysearch-dsh": {
      installSpec: "@anysearch/anysearch-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @anysearch/anysearch-dsh",
        "dsh plugin --profile web add github:anysearch-team/anysearch-dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:anysearch-team/anysearch-dsh"
    },
    "XDTrees/dsh-xdpool": {
      installSpec: "dsh-xdpool",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-xdpool",
        "dsh plugin --profile web add github:XDTrees/dsh-xdpool"
      ],
      githubCommand: "dsh plugin --profile web add github:XDTrees/dsh-xdpool"
    },
    "XDTrees/dsh-workbuddy-xdpool": {
      installSpec: "github:XDTrees/dsh-workbuddy-xdpool",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:XDTrees/dsh-workbuddy-xdpool"
      ],
      githubCommand: "dsh plugin --profile web add github:XDTrees/dsh-workbuddy-xdpool"
    },
    "Clearailhc/clearai-dsh": {
      installSpec: "clearai-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add clearai-dsh",
        "dsh plugin --profile web add github:Clearailhc/clearai-dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:Clearailhc/clearai-dsh"
    },
    "adoresever/graph-memory": {
      installSpec: "github:adoresever/graph-memory",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:adoresever/graph-memory"
      ],
      githubCommand: "dsh plugin --profile web add github:adoresever/graph-memory"
    },
    "V1ki/dsh-plugin-subscriptions": {
      installSpec: "dsh-plugin-subscriptions",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-subscriptions",
        "dsh plugin --profile web add github:V1ki/dsh-plugin-subscriptions"
      ],
      githubCommand: "dsh plugin --profile web add github:V1ki/dsh-plugin-subscriptions"
    },
    "tencent-connect/dsh-qqbot": {
      installSpec: "@tencent-connect/dsh-qqbot",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @tencent-connect/dsh-qqbot",
        "dsh plugin --profile web add github:tencent-connect/dsh-qqbot"
      ],
      githubCommand: "dsh plugin --profile web add github:tencent-connect/dsh-qqbot"
    },
    "MichengAI/dsh-skills-manager": {
      installSpec: "@michengai/dsh-skills-manager",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @michengai/dsh-skills-manager",
        "dsh plugin --profile web add github:MichengAI/dsh-skills-manager"
      ],
      githubCommand: "dsh plugin --profile web add github:MichengAI/dsh-skills-manager"
    },
    "LivXue/dsh-plugin-shop--packages-dsh-plugin-shop": {
      installSpec: "dsh-plugin-shop",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-shop",
        "dsh plugin --profile web add github:LivXue/dsh-plugin-shop#path:/packages/dsh-plugin-shop"
      ],
      githubCommand: "dsh plugin --profile web add github:LivXue/dsh-plugin-shop#path:/packages/dsh-plugin-shop"
    },
    "SAOS-3624/dsh-video-storyboard": {
      installSpec: "dsh-video-storyboard",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-video-storyboard",
        "dsh plugin --profile web add github:SAOS-3624/dsh-video-storyboard"
      ],
      githubCommand: "dsh plugin --profile web add github:SAOS-3624/dsh-video-storyboard"
    },
    "sandbaseai/sandbase-harness": {
      installSpec: "github:sandbaseai/sandbase-harness",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:sandbaseai/sandbase-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:sandbaseai/sandbase-harness"
    },
    "chenkezhen480/dsh-world": {
      installSpec: "dsh-world",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-world",
        "dsh plugin --profile web add github:chenkezhen480/dsh-world"
      ],
      githubCommand: "dsh plugin --profile web add github:chenkezhen480/dsh-world"
    },
    "Roland0511/dsh-marktext": {
      installSpec: "dsh-marktext",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-marktext",
        "dsh plugin --profile web add github:Roland0511/dsh-marktext"
      ],
      githubCommand: "dsh plugin --profile web add github:Roland0511/dsh-marktext"
    },
    "Fisfzy/dsh-ego-browser": {
      installSpec: "github:Fisfzy/dsh-ego-browser",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Fisfzy/dsh-ego-browser"
      ],
      githubCommand: "dsh plugin --profile web add github:Fisfzy/dsh-ego-browser"
    },
    "howmp/dsh-pentest": {
      installSpec: "@howmp/dsh-pentest",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @howmp/dsh-pentest",
        "dsh plugin --profile web add github:howmp/dsh-pentest"
      ],
      githubCommand: "dsh plugin --profile web add github:howmp/dsh-pentest"
    },
    "Jestions-dev/dsh-download-server": {
      installSpec: "dsh-dl-server",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-dl-server",
        "dsh plugin --profile web add github:Jestions-dev/dsh-download-server"
      ],
      githubCommand: "dsh plugin --profile web add github:Jestions-dev/dsh-download-server"
    },
    "yyh-001/dsh-meme": {
      installSpec: "dsh-meme",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-meme",
        "dsh plugin --profile web add github:yyh-001/dsh-meme"
      ],
      githubCommand: "dsh plugin --profile web add github:yyh-001/dsh-meme"
    },
    "inclusionAI/Avernet--apps-bcs-crates-plugins-deepseek-harness-channel-bcn": {
      installSpec: "@avernet-plugin/deepseek-harness-channel-bcn",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @avernet-plugin/deepseek-harness-channel-bcn",
        "dsh plugin --profile web add github:inclusionAI/Avernet#path:/apps/bcs/crates/plugins/deepseek-harness-channel-bcn"
      ],
      githubCommand: "dsh plugin --profile web add github:inclusionAI/Avernet#path:/apps/bcs/crates/plugins/deepseek-harness-channel-bcn"
    },
    "gitroomhq/postiz-agent--plugins-dsh-postiz": {
      installSpec: "dsh-postiz",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-postiz",
        "dsh plugin --profile web add github:gitroomhq/postiz-agent#path:/plugins/dsh-postiz"
      ],
      githubCommand: "dsh plugin --profile web add github:gitroomhq/postiz-agent#path:/plugins/dsh-postiz"
    },
    "dhicoc/dsh-reverse-skill": {
      installSpec: "@dhicoc/dsh-reverse-skill",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @dhicoc/dsh-reverse-skill",
        "dsh plugin --profile web add github:dhicoc/dsh-reverse-skill"
      ],
      githubCommand: "dsh plugin --profile web add github:dhicoc/dsh-reverse-skill"
    },
    "WSL043/dsh-codex-subscription": {
      installSpec: "dsh-codex-subscription",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-codex-subscription",
        "dsh plugin --profile web add github:WSL043/dsh-codex-subscription"
      ],
      githubCommand: "dsh plugin --profile web add github:WSL043/dsh-codex-subscription"
    },
    "lijiaqi-AI-Product-Manager/dsh-agent-compare": {
      installSpec: "dsh-agent-compare",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-agent-compare",
        "dsh plugin --profile web add github:lijiaqi-AI-Product-Manager/dsh-agent-compare"
      ],
      githubCommand: "dsh plugin --profile web add github:lijiaqi-AI-Product-Manager/dsh-agent-compare"
    },
    "meka-im/google-trends-for-agent": {
      installSpec: "google-trends-for-agent",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add google-trends-for-agent",
        "dsh plugin --profile web add github:meka-im/google-trends-for-agent"
      ],
      githubCommand: "dsh plugin --profile web add github:meka-im/google-trends-for-agent"
    },
    "FSMargoo/dsh-at-file": {
      installSpec: "github:FSMargoo/dsh-at-file",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:FSMargoo/dsh-at-file"
      ],
      githubCommand: "dsh plugin --profile web add github:FSMargoo/dsh-at-file"
    },
    "Ikalus1988/MisakaNet": {
      installSpec: "misakanet",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add misakanet",
        "dsh plugin --profile web add github:Ikalus1988/MisakaNet"
      ],
      githubCommand: "dsh plugin --profile web add github:Ikalus1988/MisakaNet"
    },
    "EthanYoQ/Invoice-Downloader--plugins-dsh-invoice-downloader": {
      installSpec: "@ethanyoq/dsh-invoice-downloader",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @ethanyoq/dsh-invoice-downloader",
        "dsh plugin --profile web add github:EthanYoQ/Invoice-Downloader#path:/plugins/dsh-invoice-downloader"
      ],
      githubCommand: "dsh plugin --profile web add github:EthanYoQ/Invoice-Downloader#path:/plugins/dsh-invoice-downloader"
    },
    "Yuuyuko-uu/dsh-fish-memory": {
      installSpec: "dsh-fish-memory",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-fish-memory",
        "dsh plugin --profile web add github:Yuuyuko-uu/dsh-fish-memory"
      ],
      githubCommand: "dsh plugin --profile web add github:Yuuyuko-uu/dsh-fish-memory"
    },
    "uumit-ai/dsh-uumit-remote": {
      installSpec: "@uumit-ai/dsh-uumit-remote",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @uumit-ai/dsh-uumit-remote",
        "dsh plugin --profile web add github:uumit-ai/dsh-uumit-remote"
      ],
      githubCommand: "dsh plugin --profile web add github:uumit-ai/dsh-uumit-remote"
    },
    "text2future/flowix--dsh-flowix-memory": {
      installSpec: "github:text2future/flowix#path:/dsh-flowix-memory",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:text2future/flowix#path:/dsh-flowix-memory"
      ],
      githubCommand: "dsh plugin --profile web add github:text2future/flowix#path:/dsh-flowix-memory"
    },
    "xqpsec/dsh-jailbreak": {
      installSpec: "github:xqpsec/dsh-jailbreak",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:xqpsec/dsh-jailbreak"
      ],
      githubCommand: "dsh plugin --profile web add github:xqpsec/dsh-jailbreak"
    },
    "tianacloud/dsh-tiana": {
      installSpec: "@tianacloud/dsh-tiana",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @tianacloud/dsh-tiana",
        "dsh plugin --profile web add github:tianacloud/dsh-tiana"
      ],
      githubCommand: "dsh plugin --profile web add github:tianacloud/dsh-tiana"
    },
    "Mars-Sea/dsh-commandcode-provider": {
      installSpec: "@mars-sea/dsh-commandcode-provider",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @mars-sea/dsh-commandcode-provider",
        "dsh plugin --profile web add github:Mars-Sea/dsh-commandcode-provider"
      ],
      githubCommand: "dsh plugin --profile web add github:Mars-Sea/dsh-commandcode-provider"
    },
    "ECNU/EduWork--packages-dsh-literature": {
      installSpec: "@eduwork/dsh-literature",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-literature",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-literature"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-literature"
    },
    "ECNU/EduWork--packages-dsh-oidc": {
      installSpec: "@eduwork/dsh-oidc",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-oidc",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-oidc"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-oidc"
    },
    "ECNU/EduWork--packages-dsh-knowledge-studio": {
      installSpec: "@eduwork/dsh-knowledge-studio",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-knowledge-studio",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-knowledge-studio"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-knowledge-studio"
    },
    "ECNU/EduWork--packages-dsh-mail": {
      installSpec: "@eduwork/dsh-mail",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-mail",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-mail"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-mail"
    },
    "ECNU/EduWork--packages-dsh-memory": {
      installSpec: "@eduwork/dsh-memory",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-memory",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-memory"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-memory"
    },
    "ECNU/EduWork--packages-dsh-annotation": {
      installSpec: "@eduwork/dsh-annotation",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-annotation",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-annotation"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-annotation"
    },
    "ECNU/EduWork--packages-dsh-remote-access": {
      installSpec: "@eduwork/dsh-remote-access",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-remote-access",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-remote-access"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-remote-access"
    },
    "ECNU/EduWork--packages-dsh-decision": {
      installSpec: "@eduwork/dsh-decision",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-decision",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-decision"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-decision"
    },
    "ECNU/EduWork--packages-dsh-side-chat": {
      installSpec: "@eduwork/dsh-side-chat",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-side-chat",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-side-chat"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-side-chat"
    },
    "ECNU/EduWork--packages-dsh-verymath": {
      installSpec: "@eduwork/dsh-verymath",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-verymath",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-verymath"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-verymath"
    },
    "ECNU/EduWork--packages-dsh-message-edit": {
      installSpec: "@eduwork/dsh-message-edit",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-message-edit",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-message-edit"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-message-edit"
    },
    "ECNU/EduWork--packages-dsh-auto-approval": {
      installSpec: "@eduwork/dsh-auto-approval",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @eduwork/dsh-auto-approval",
        "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-auto-approval"
      ],
      githubCommand: "dsh plugin --profile web add github:ECNU/EduWork#path:/packages/dsh-auto-approval"
    },
    "nexu-io/open-design--packages-dsh-runtime": {
      installSpec: "github:nexu-io/open-design#path:/packages/dsh-runtime",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime"
      ],
      githubCommand: "dsh plugin --profile web add github:nexu-io/open-design#path:/packages/dsh-runtime"
    },
    "reactive-resume/reactive-resume--packages-dsh-plugin": {
      installSpec: "dsh-plugin-reactive-resume",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-reactive-resume",
        "dsh plugin --profile web add github:reactive-resume/reactive-resume#path:/packages/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:reactive-resume/reactive-resume#path:/packages/dsh-plugin"
    },
    "alchaincyf/nuwa-skill": {
      installSpec: "github:alchaincyf/nuwa-skill",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:alchaincyf/nuwa-skill"
      ],
      githubCommand: "dsh plugin --profile web add github:alchaincyf/nuwa-skill"
    },
    "esengine/DeepSeek-Reasonix--integrations-dsh-plugin": {
      installSpec: "github:esengine/DeepSeek-Reasonix#path:/integrations/dsh-plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:esengine/DeepSeek-Reasonix#path:/integrations/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:esengine/DeepSeek-Reasonix#path:/integrations/dsh-plugin"
    },
    "alchaincyf/huashu-design": {
      installSpec: "github:alchaincyf/huashu-design",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:alchaincyf/huashu-design"
      ],
      githubCommand: "dsh plugin --profile web add github:alchaincyf/huashu-design"
    },
    "citrolabs/ego-lite--plugins-ego": {
      installSpec: "github:citrolabs/ego-lite#path:/plugins/ego",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:citrolabs/ego-lite#path:/plugins/ego"
      ],
      githubCommand: "dsh plugin --profile web add github:citrolabs/ego-lite#path:/plugins/ego"
    },
    "OthmanAdi/planning-with-files--.dsh-packages-dsh-planning-with-files": {
      installSpec: "dsh-planning-with-files",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-planning-with-files",
        "dsh plugin --profile web add github:OthmanAdi/planning-with-files#path:/.dsh/packages/dsh-planning-with-files"
      ],
      githubCommand: "dsh plugin --profile web add github:OthmanAdi/planning-with-files#path:/.dsh/packages/dsh-planning-with-files"
    },
    "backnotprop/plannotator--apps-dsh-plugin": {
      installSpec: "@plannotator/dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @plannotator/dsh",
        "dsh plugin --profile web add github:backnotprop/plannotator#path:/apps/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:backnotprop/plannotator#path:/apps/dsh-plugin"
    },
    "kunkundi/crossdesk--apps-mcp-integrations-deepseek-harness": {
      installSpec: "github:kunkundi/crossdesk#path:/apps/mcp/integrations/deepseek-harness",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:kunkundi/crossdesk#path:/apps/mcp/integrations/deepseek-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:kunkundi/crossdesk#path:/apps/mcp/integrations/deepseek-harness"
    },
    "doocs/md--apps-dsh": {
      installSpec: "@doocs/dsh-md",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @doocs/dsh-md",
        "dsh plugin --profile web add github:doocs/md#path:/apps/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:doocs/md#path:/apps/dsh"
    },
    "Fei-Craft/DS-Bot--ds-bot": {
      installSpec: "ds-bot",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add ds-bot",
        "dsh plugin --profile web add github:Fei-Craft/DS-Bot#path:/ds-bot"
      ],
      githubCommand: "dsh plugin --profile web add github:Fei-Craft/DS-Bot#path:/ds-bot"
    },
    "ZSeven-W/op-studio--packages-op-dsh": {
      installSpec: "@zseven-w/dsh-openpencil",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @zseven-w/dsh-openpencil",
        "dsh plugin --profile web add github:ZSeven-W/op-studio#path:/packages/op-dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:ZSeven-W/op-studio#path:/packages/op-dsh"
    },
    "nexu-io/opengame--integrations-dsh-plugin": {
      installSpec: "github:nexu-io/opengame#path:/integrations/dsh/plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:nexu-io/opengame#path:/integrations/dsh/plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:nexu-io/opengame#path:/integrations/dsh/plugin"
    },
    "vinvcn/mattpocock-skills-zh-CN--dsh-plugin": {
      installSpec: "@vinvcn/dsh-mattpocock-skills-zh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @vinvcn/dsh-mattpocock-skills-zh",
        "dsh plugin --profile web add github:vinvcn/mattpocock-skills-zh-CN#path:/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:vinvcn/mattpocock-skills-zh-CN#path:/dsh-plugin"
    },
    "onehumanbeing/esp32-iphone-agent--integrations-dsh": {
      installSpec: "dsh-esp32agent",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-esp32agent",
        "dsh plugin --profile web add github:onehumanbeing/esp32-iphone-agent#path:/integrations/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:onehumanbeing/esp32-iphone-agent#path:/integrations/dsh"
    },
    "Minglink/dsh-infinite-gen-n": {
      installSpec: "github:Minglink/dsh-infinite-gen-n",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Minglink/dsh-infinite-gen-n"
      ],
      githubCommand: "dsh plugin --profile web add github:Minglink/dsh-infinite-gen-n"
    },
    "openBitFun/OpenBitFun--extensions-dsh-openbitfun": {
      installSpec: "github:openBitFun/OpenBitFun#path:/extensions/dsh-openbitfun",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:openBitFun/OpenBitFun#path:/extensions/dsh-openbitfun"
      ],
      githubCommand: "dsh plugin --profile web add github:openBitFun/OpenBitFun#path:/extensions/dsh-openbitfun"
    },
    "crafter-station/petdex--packages-petdex-desktop-native-integrations-dsh": {
      installSpec: "github:crafter-station/petdex#path:/packages/petdex-desktop-native/integrations/dsh",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:crafter-station/petdex#path:/packages/petdex-desktop-native/integrations/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:crafter-station/petdex#path:/packages/petdex-desktop-native/integrations/dsh"
    },
    "rpamis/comet--plugin-dsh": {
      installSpec: "comet-dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add comet-dsh-plugin",
        "dsh plugin --profile web add github:rpamis/comet#path:/plugin/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:rpamis/comet#path:/plugin/dsh"
    },
    "Minglink/dsh-jailbreak-workflow": {
      installSpec: "github:Minglink/dsh-jailbreak-workflow",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Minglink/dsh-jailbreak-workflow"
      ],
      githubCommand: "dsh plugin --profile web add github:Minglink/dsh-jailbreak-workflow"
    },
    "angusdevgo/Seep-Reverse-Lab--packages-seep-lab": {
      installSpec: "seep-lab",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add seep-lab",
        "dsh plugin --profile web add github:angusdevgo/Seep-Reverse-Lab#path:/packages/seep-lab"
      ],
      githubCommand: "dsh plugin --profile web add github:angusdevgo/Seep-Reverse-Lab#path:/packages/seep-lab"
    },
    "oneclickvirt/ecs": {
      installSpec: "dsh-plugin-goecs",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-goecs",
        "dsh plugin --profile web add github:oneclickvirt/ecs"
      ],
      githubCommand: "dsh plugin --profile web add github:oneclickvirt/ecs"
    },
    "oceanbase/powercontext--integrations-dsh-plugins-powercontext": {
      installSpec: "github:oceanbase/powercontext#path:/integrations/dsh/plugins/powercontext",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:oceanbase/powercontext#path:/integrations/dsh/plugins/powercontext"
      ],
      githubCommand: "dsh plugin --profile web add github:oceanbase/powercontext#path:/integrations/dsh/plugins/powercontext"
    },
    "Devin-AXIS/deepseek-design--packages-deepseek-design": {
      installSpec: "deepseek-idesign",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add deepseek-idesign",
        "dsh plugin --profile web add github:Devin-AXIS/deepseek-design#path:/packages/deepseek-design"
      ],
      githubCommand: "dsh plugin --profile web add github:Devin-AXIS/deepseek-design#path:/packages/deepseek-design"
    },
    "Devin-AXIS/deepseek-design--packages-deepseek-video": {
      installSpec: "deepseek-ivideo",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add deepseek-ivideo",
        "dsh plugin --profile web add github:Devin-AXIS/deepseek-design#path:/packages/deepseek-video"
      ],
      githubCommand: "dsh plugin --profile web add github:Devin-AXIS/deepseek-design#path:/packages/deepseek-video"
    },
    "Ebony-Vinyl/EAC-design-world": {
      installSpec: "eac-design-world",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add eac-design-world",
        "dsh plugin --profile web add github:Ebony-Vinyl/EAC-design-world"
      ],
      githubCommand: "dsh plugin --profile web add github:Ebony-Vinyl/EAC-design-world"
    },
    "memorax-ai/memorax-code--packages-ts-memorax-code-dsh-adapter": {
      installSpec: "github:memorax-ai/memorax-code#path:/packages/ts/memorax-code-dsh-adapter",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:memorax-ai/memorax-code#path:/packages/ts/memorax-code-dsh-adapter"
      ],
      githubCommand: "dsh plugin --profile web add github:memorax-ai/memorax-code#path:/packages/ts/memorax-code-dsh-adapter"
    },
    "nexu-io/opentv--integrations-dsh-plugin": {
      installSpec: "github:nexu-io/opentv#path:/integrations/dsh/plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:nexu-io/opentv#path:/integrations/dsh/plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:nexu-io/opentv#path:/integrations/dsh/plugin"
    },
    "openartifactsai/open-artifacts--plugins-dsh": {
      installSpec: "dsh-open-artifacts",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-open-artifacts",
        "dsh plugin --profile web add github:openartifactsai/open-artifacts#path:/plugins/dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:openartifactsai/open-artifacts#path:/plugins/dsh"
    },
    "CallMeGuLab/dsh-purge-safe": {
      installSpec: "github:CallMeGuLab/dsh-purge-safe",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:CallMeGuLab/dsh-purge-safe"
      ],
      githubCommand: "dsh plugin --profile web add github:CallMeGuLab/dsh-purge-safe"
    },
    "yexi-by/dsh-unrestricted": {
      installSpec: "github:yexi-by/dsh-unrestricted",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:yexi-by/dsh-unrestricted"
      ],
      githubCommand: "dsh plugin --profile web add github:yexi-by/dsh-unrestricted"
    },
    "Ebony-Vinyl/EAC-Pack": {
      installSpec: "github:Ebony-Vinyl/EAC-Pack",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Ebony-Vinyl/EAC-Pack"
      ],
      githubCommand: "dsh plugin --profile web add github:Ebony-Vinyl/EAC-Pack"
    },
    "Rimagination/scansci-pdf--dsh-plugin": {
      installSpec: "scansci-pdf",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add scansci-pdf",
        "dsh plugin --profile web add github:Rimagination/scansci-pdf#path:/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:Rimagination/scansci-pdf#path:/dsh-plugin"
    },
    "ZSeven-W/dsh-game-studio": {
      installSpec: "@zseven-w/dsh-game-studio",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @zseven-w/dsh-game-studio",
        "dsh plugin --profile web add github:ZSeven-W/dsh-game-studio"
      ],
      githubCommand: "dsh plugin --profile web add github:ZSeven-W/dsh-game-studio"
    },
    "Chorus-AIDLC/Chorus--packages-chorus-dsh": {
      installSpec: "@chorus-aidlc/chorus-dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @chorus-aidlc/chorus-dsh",
        "dsh plugin --profile web add github:Chorus-AIDLC/Chorus#path:/packages/chorus-dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:Chorus-AIDLC/Chorus#path:/packages/chorus-dsh"
    },
    "mem9-ai/mem9--dsh-plugin": {
      installSpec: "@mem9/dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @mem9/dsh-plugin",
        "dsh plugin --profile web add github:mem9-ai/mem9#path:/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:mem9-ai/mem9#path:/dsh-plugin"
    },
    "agentrq/agentrq--plugins-deepseek-harness": {
      installSpec: "@agentrq/dsh-plugin-agentrq",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @agentrq/dsh-plugin-agentrq",
        "dsh plugin --profile web add github:agentrq/agentrq#path:/plugins/deepseek-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:agentrq/agentrq#path:/plugins/deepseek-harness"
    },
    "beiyege-01/dsh-voice-ai-girlfriend--dsh-plugin": {
      installSpec: "github:beiyege-01/dsh-voice-ai-girlfriend#path:/dsh-plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:beiyege-01/dsh-voice-ai-girlfriend#path:/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:beiyege-01/dsh-voice-ai-girlfriend#path:/dsh-plugin"
    },
    "wzc520pyfm/gen-ai-pose-image": {
      installSpec: "gen-ai-pose-image",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add gen-ai-pose-image",
        "dsh plugin --profile web add github:wzc520pyfm/gen-ai-pose-image"
      ],
      githubCommand: "dsh plugin --profile web add github:wzc520pyfm/gen-ai-pose-image"
    },
    "YaoZeyuan/stablog": {
      installSpec: "dsh-plugin-stablog",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin-stablog",
        "dsh plugin --profile web add github:YaoZeyuan/stablog"
      ],
      githubCommand: "dsh plugin --profile web add github:YaoZeyuan/stablog"
    },
    "ZXEB/dsh-purge": {
      installSpec: "github:ZXEB/dsh-purge",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:ZXEB/dsh-purge"
      ],
      githubCommand: "dsh plugin --profile web add github:ZXEB/dsh-purge"
    },
    "ThinkFlowLab/OpenDirector--plugins-deepseek-harness": {
      installSpec: "dsh-opendirector",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-opendirector",
        "dsh plugin --profile web add github:ThinkFlowLab/OpenDirector#path:/plugins/deepseek-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:ThinkFlowLab/OpenDirector#path:/plugins/deepseek-harness"
    },
    "c3cvld7aag/fujiang-dsh": {
      installSpec: "fujiang-armor",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add fujiang-armor",
        "dsh plugin --profile web add github:c3cvld7aag/fujiang-dsh"
      ],
      githubCommand: "dsh plugin --profile web add github:c3cvld7aag/fujiang-dsh"
    },
    "keli-wen/agy-staff": {
      installSpec: "github:keli-wen/agy-staff",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:keli-wen/agy-staff"
      ],
      githubCommand: "dsh plugin --profile web add github:keli-wen/agy-staff"
    },
    "yzlin286-wq/Deepscient--deepscient": {
      installSpec: "github:yzlin286-wq/Deepscient#path:/deepscient",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:yzlin286-wq/Deepscient#path:/deepscient"
      ],
      githubCommand: "dsh plugin --profile web add github:yzlin286-wq/Deepscient#path:/deepscient"
    },
    "zenstory-ai/oh-story-dsh--packages-dsh-plugin": {
      installSpec: "@oh-story/dsh",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @oh-story/dsh",
        "dsh plugin --profile web add github:zenstory-ai/oh-story-dsh#path:/packages/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:zenstory-ai/oh-story-dsh#path:/packages/dsh-plugin"
    },
    "mindscale-noah/MindMemOS--plugins-deepseek-harness-plugin": {
      installSpec: "@mindmemos/deepseek-harness-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @mindmemos/deepseek-harness-plugin",
        "dsh plugin --profile web add github:mindscale-noah/MindMemOS#path:/plugins/deepseek-harness-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:mindscale-noah/MindMemOS#path:/plugins/deepseek-harness-plugin"
    },
    "hovocope135-tech/DSH-projects--plugin": {
      installSpec: "github:hovocope135-tech/DSH-projects#path:/plugin",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:hovocope135-tech/DSH-projects#path:/plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:hovocope135-tech/DSH-projects#path:/plugin"
    },
    "modelgo/dsh-modelgo-provider": {
      installSpec: "@model-go/dsh-modelgo-provider",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @model-go/dsh-modelgo-provider",
        "dsh plugin --profile web add github:modelgo/dsh-modelgo-provider"
      ],
      githubCommand: "dsh plugin --profile web add github:modelgo/dsh-modelgo-provider"
    },
    "ilyautov/humanizer-ru": {
      installSpec: "humanizer-ru",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add humanizer-ru",
        "dsh plugin --profile web add github:ilyautov/humanizer-ru"
      ],
      githubCommand: "dsh plugin --profile web add github:ilyautov/humanizer-ru"
    },
    "QCYTSN/dsh-dafeiyu": {
      installSpec: "dsh-dafeiyu",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-dafeiyu",
        "dsh plugin --profile web add github:QCYTSN/dsh-dafeiyu"
      ],
      githubCommand: "dsh plugin --profile web add github:QCYTSN/dsh-dafeiyu"
    },
    "ccch1mneyyy/working-activity--packages-activity-working-activity": {
      installSpec: "dsh-working-activity",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-working-activity",
        "dsh plugin --profile web add github:ccch1mneyyy/working-activity#path:/packages/activity/working-activity"
      ],
      githubCommand: "dsh plugin --profile web add github:ccch1mneyyy/working-activity#path:/packages/activity/working-activity"
    },
    "echoVic/boss-skill--integrations-deepseek-harness": {
      installSpec: "dsh-boss-mode",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-boss-mode",
        "dsh plugin --profile web add github:echoVic/boss-skill#path:/integrations/deepseek-harness"
      ],
      githubCommand: "dsh plugin --profile web add github:echoVic/boss-skill#path:/integrations/deepseek-harness"
    },
    "firstintent/ccteam--dsh-plugins-ccteam-ui": {
      installSpec: "@ccteam/ccteam-ui",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @ccteam/ccteam-ui",
        "dsh plugin --profile web add github:firstintent/ccteam#path:/dsh-plugins/ccteam-ui"
      ],
      githubCommand: "dsh plugin --profile web add github:firstintent/ccteam#path:/dsh-plugins/ccteam-ui"
    },
    "dshplugin/dsh-plugin-hub": {
      installSpec: "dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-plugin",
        "dsh plugin --profile web add github:dshplugin/dsh-plugin-hub"
      ],
      githubCommand: "dsh plugin --profile web add github:dshplugin/dsh-plugin-hub"
    },
    "Burns1028/moa-plus": {
      installSpec: "github:Burns1028/moa-plus",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Burns1028/moa-plus"
      ],
      githubCommand: "dsh plugin --profile web add github:Burns1028/moa-plus"
    },
    "Fanqi89/dsh-craft-anything": {
      installSpec: "dsh-craft-anything",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-craft-anything",
        "dsh plugin --profile web add github:Fanqi89/dsh-craft-anything"
      ],
      githubCommand: "dsh plugin --profile web add github:Fanqi89/dsh-craft-anything"
    },
    "1692775560/dsh-Mimir-Academic-research--packages-mimir": {
      installSpec: "dsh-mimir",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add dsh-mimir",
        "dsh plugin --profile web add github:1692775560/dsh-Mimir-Academic-research#path:/packages/mimir"
      ],
      githubCommand: "dsh plugin --profile web add github:1692775560/dsh-Mimir-Academic-research#path:/packages/mimir"
    },
    "dondai44423/bladebro--npm-bladebro": {
      installSpec: "bladebro",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add bladebro",
        "dsh plugin --profile web add github:dondai44423/bladebro#path:/npm/bladebro"
      ],
      githubCommand: "dsh plugin --profile web add github:dondai44423/bladebro#path:/npm/bladebro"
    },
    "aerovato/operator-memory--packages-deepseek": {
      installSpec: "@aerovato/operator-deepseek",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @aerovato/operator-deepseek",
        "dsh plugin --profile web add github:aerovato/operator-memory#path:/packages/deepseek"
      ],
      githubCommand: "dsh plugin --profile web add github:aerovato/operator-memory#path:/packages/deepseek"
    },
    "Windsander/Mebular--packages-dsh-plugin": {
      installSpec: "@mebular/dsh-plugin",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @mebular/dsh-plugin",
        "dsh plugin --profile web add github:Windsander/Mebular#path:/packages/dsh-plugin"
      ],
      githubCommand: "dsh plugin --profile web add github:Windsander/Mebular#path:/packages/dsh-plugin"
    },
    "Unclecheng-li/DeepSec--dsh-plugins-deepsec-shield": {
      installSpec: "github:Unclecheng-li/DeepSec#path:/dsh-plugins/deepsec-shield",
      installSource: "github",
      installCommands: [
        "dsh plugin --profile web add github:Unclecheng-li/DeepSec#path:/dsh-plugins/deepsec-shield"
      ],
      githubCommand: "dsh plugin --profile web add github:Unclecheng-li/DeepSec#path:/dsh-plugins/deepsec-shield"
    },
    "xiaods/k8e--plugins-deepseek-harness-packages-dsh-k8e-sandbox-bundle": {
      installSpec: "@k8e-sandbox/dsh-k8e-sandbox-bundle",
      installSource: "npm",
      installCommands: [
        "dsh plugin --profile web add @k8e-sandbox/dsh-k8e-sandbox-bundle",
        "dsh plugin --profile web add github:xiaods/k8e#path:/plugins/deepseek-harness/packages/dsh-k8e-sandbox-bundle"
      ],
      githubCommand: "dsh plugin --profile web add github:xiaods/k8e#path:/plugins/deepseek-harness/packages/dsh-k8e-sandbox-bundle"
    }
  }
};

// src/client/install.ts
var COMMANDS = install_commands_default.commands;
function installInfoFor(id) {
  return COMMANDS[id];
}
var ERROR_TEXT = {
  "already-installed": "该插件已经安装",
  "invalid-spec": "安装来源无效",
  "not-bundle": "安装目标不是 DSH 插件组合包",
  "incompatible-version": "与当前 DSH 版本不兼容",
  "unsupported-platform": "不支持当前平台",
  "unexpected-package": "实际安装的包与预期不一致，已回滚",
  "operation-error": "安装过程出错"
};
function clip(text, max = 600) {
  const t = text.trim();
  return t.length > max ? `…${t.slice(-max)}` : t;
}
async function runInstall(manager, spec) {
  if (!manager || typeof manager.installBundle !== "function") {
    return { kind: "unavailable", message: "当前环境没有可用的插件安装接口，未执行安装。请复制下面的安装命令手动安装。" };
  }
  let result;
  try {
    const requestId = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : void 0;
    result = await manager.installBundle(spec, { enabled: true, ...requestId ? { requestId } : {} });
  } catch (err) {
    return { kind: "failed", message: `安装请求失败：${err instanceof Error ? err.message : String(err)}` };
  }
  if (!result || result.ok !== true || !result.value) {
    const msg = result?.error?.message || result?.error?.code || "未知错误";
    return { kind: "failed", message: `安装请求失败：${msg}` };
  }
  const v = result.value;
  if (v.application === "failed") {
    const code = v.error?.code ?? "";
    const parts = [ERROR_TEXT[code] ?? "安装失败"];
    if (code && !ERROR_TEXT[code]) parts.push(`（${code}）`);
    const diag = v.error?.diagnostic || v.packageResult?.output || "";
    const pending = v.pendingBuilds ?? [];
    let message = parts.join("") + (diag ? `：${clip(diag)}` : "");
    if (pending.length > 0) {
      message += `。需要在该 profile 的 pnpm 设置中允许以下构建脚本后重试：${pending.join("、")}`;
    }
    return { kind: "failed", message, pendingBuilds: pending };
  }
  if (v.application === "cancelled") {
    return { kind: "cancelled", message: "安装已取消，未安装。" };
  }
  if (v.application !== "applied" && v.application !== "restart-required") {
    return { kind: "failed", message: "当前配置覆盖了安装变更，插件未生效。" };
  }
  return {
    kind: "installed",
    bundle: v.bundle,
    version: v.version,
    restartRequired: v.application === "restart-required"
  };
}

// src/client/layout.ts
var import_react = require("react");
var CARD_MIN_WIDTH = 280;
var CARD_GAP = 12;
function columnCount(width) {
  return Math.max(1, Math.floor((width + CARD_GAP) / (CARD_MIN_WIDTH + CARD_GAP)));
}
function masonryPositions(heights, columns, width) {
  const bottoms = Array(columns).fill(0);
  const items = heights.map((height) => {
    let column = 0;
    for (let i = 1; i < columns; i++) if (bottoms[i] < bottoms[column]) column = i;
    const top = bottoms[column];
    bottoms[column] = top + height + CARD_GAP;
    return { left: column * (width + CARD_GAP), top };
  });
  return { items, height: Math.max(0, ...bottoms) - (items.length ? CARD_GAP : 0) };
}
function readingTop(root, toolbar) {
  return Math.max(root.getBoundingClientRect().top + root.clientTop, toolbar?.getBoundingClientRect().bottom ?? -Infinity);
}
function setProperty(element, name2, value) {
  if (element.style.getPropertyValue(name2) !== value) element.style.setProperty(name2, value);
}
function useMarketLayout(mode, results, filterTab, root, grid, toolbar) {
  const anchor = (0, import_react.useRef)(void 0);
  const capture = () => {
    const host = root.current;
    const content = grid.current;
    if (!host || !content) return;
    const top = readingTop(host, toolbar.current);
    if (content.getBoundingClientRect().top > top || host.scrollTop === 0) return;
    const item = Array.from(content.children).find((el) => el.getBoundingClientRect().bottom > top);
    anchor.current = { id: item?.dataset.pluginId, offset: item ? item.getBoundingClientRect().top - top : 0 };
  };
  (0, import_react.useLayoutEffect)(() => {
    const host = root.current;
    const content = grid.current;
    if (!host || !content) return;
    const cards = Array.from(content.children);
    const view = content.ownerDocument.defaultView;
    const clear = () => {
      delete content.dataset.masonry;
      content.style.removeProperty("--s500-card-width");
      content.style.removeProperty("--s500-grid-height");
    };
    const layout = () => {
      const available = content.clientWidth;
      const columns = columnCount(available);
      if (columns === 1 || cards.length === 0) {
        clear();
        return;
      }
      const width = (available - (columns - 1) * CARD_GAP) / columns;
      setProperty(content, "--s500-card-width", `${width}px`);
      const sizes = cards.map((card) => card.getBoundingClientRect().height);
      const positions = masonryPositions(sizes, columns, width);
      for (const [i, { left, top }] of positions.items.entries()) {
        setProperty(cards[i], "--s500-card-left", `${left}px`);
        setProperty(cards[i], "--s500-card-top", `${top}px`);
      }
      setProperty(content, "--s500-grid-height", `${positions.height}px`);
      if (content.dataset.masonry !== "ready") content.dataset.masonry = "ready";
    };
    const updateToolbarPadding = () => {
      const height = toolbar.current?.getBoundingClientRect().height ?? 0;
      if (height) setProperty(host, "--s500-scroll-padding", `${Math.ceil(height) + 6}px`);
    };
    updateToolbarPadding();
    if (mode === "card") layout();
    else clear();
    if (!view?.ResizeObserver) return;
    let frame;
    const observer = new view.ResizeObserver(() => {
      if (frame !== void 0) return;
      frame = view.requestAnimationFrame(() => {
        frame = void 0;
        updateToolbarPadding();
        if (mode === "card") layout();
      });
    });
    if (toolbar.current) observer.observe(toolbar.current, { box: "border-box" });
    if (mode === "card") {
      observer.observe(content);
      for (const card of cards) observer.observe(card, { box: "border-box" });
    }
    return () => {
      observer.disconnect();
      if (frame !== void 0) view.cancelAnimationFrame(frame);
    };
  }, [mode, results, root, grid, toolbar]);
  (0, import_react.useLayoutEffect)(() => {
    const host = root.current;
    const content = grid.current;
    const saved = anchor.current;
    anchor.current = void 0;
    if (!host || !content || !saved) return;
    const { id, offset } = saved;
    const card = id === void 0 ? void 0 : Array.from(content.children).find((item) => item.dataset.pluginId === id);
    const rect = (card ?? content).getBoundingClientRect();
    const max = Math.max(0, host.scrollHeight - host.clientHeight);
    const top = readingTop(host, toolbar.current);
    const minReadable = Math.min(rect.height, 24);
    const keepVisible = card && offset >= minReadable - rect.height && offset < host.clientHeight - (top - host.getBoundingClientRect().top) ? offset : 0;
    host.scrollTop = Math.max(0, Math.min(max, host.scrollTop + rect.top - top - keepVisible));
  }, [mode, results, filterTab, root, grid, toolbar]);
  return capture;
}

// src/client/CuratedMarket.tsx
var import_jsx_runtime = require("react/jsx-runtime");
function ExternalLink({ href, label, name: name2 }) {
  if (!href || !isSafeHttpUrl(href)) return null;
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", { className: "s500-link", href, target: "_blank", rel: "noopener noreferrer", "aria-label": `${name2} 的${label}`, children: [
    label,
    " ↗"
  ] });
}
var IDLE = { phase: "idle" };
function InstallPanel({
  plugin,
  state,
  managerAvailable,
  onConfirm,
  onCancel
}) {
  const info = installInfoFor(plugin.id);
  const [copied, setCopied] = (0, import_react2.useState)(null);
  const copy = async (cmd) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(cmd);
    } catch {
      setCopied(null);
    }
  };
  const outcome = state.phase === "done" ? state.outcome : null;
  const showCommands = !managerAvailable || outcome !== null && outcome.kind !== "installed";
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "s500-install-panel", role: "group", "aria-label": `${plugin.name} 的安装`, children: !info ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "s500-install-msg is-error", children: "没有记录该插件的安装来源，请到「GitHub 仓库」查看安装方式。" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
    managerAvailable && state.phase === "confirm" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { className: "s500-install-msg", children: [
        "将通过 DSH 插件管理安装 ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: info.installSpec }),
        " 到当前 profile。安装插件会在本机运行第三方代码，请确认来源可信。"
      ] }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-install-actions", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-install-confirm", onClick: onConfirm, children: "确认安装" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-install-cancel", onClick: onCancel, children: "取消" })
      ] })
    ] }) : null,
    state.phase === "running" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { className: "s500-install-msg", role: "status", children: [
      "正在安装 ",
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: info.installSpec }),
      "…"
    ] }) : null,
    outcome ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
      "p",
      {
        className: `s500-install-msg ${outcome.kind === "installed" ? "is-ok" : "is-error"}`,
        role: outcome.kind === "installed" ? "status" : "alert",
        children: outcome.kind === "installed" ? `已安装${outcome.bundle ? ` ${outcome.bundle}` : ""}${outcome.version ? `@${outcome.version}` : ""}。${outcome.restartRequired ? "需要重启 DSH 后生效。" : ""}` : outcome.message
      }
    ) : null,
    !managerAvailable && state.phase === "confirm" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "s500-install-msg", children: "当前环境没有可用的插件安装接口，未执行安装。请复制下面的安装命令手动安装。" }) : null,
    showCommands ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "s500-install-cmds", children: info.installCommands.map((cmd) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: cmd }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-install-copy", onClick: () => copy(cmd), children: copied === cmd ? "已复制" : "复制" })
    ] }, cmd)) }) : null,
    state.phase === "done" || !managerAvailable && state.phase === "confirm" ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-install-actions", children: [
      managerAvailable && outcome && outcome.kind !== "installed" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-install-confirm", onClick: onConfirm, children: "重试安装" }) : null,
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-install-cancel", onClick: onCancel, children: "关闭" })
    ] }) : null
  ] }) });
}
var CARD_INTERACTIVE_SELECTOR = 'button, a, input, textarea, select, label, [role="button"], .s500-install-panel';
var INSTALL_SOURCE_LABEL = {
  npm: "npm 预构建包",
  release: "GitHub Release 预构建包",
  github: "GitHub 源码"
};
var FOCUSABLE_SELECTOR = 'a[href], button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';
function PluginDetailModal({
  plugin,
  returnFocusTo,
  onClose
}) {
  const dialogRef = (0, import_react2.useRef)(null);
  const closeRef = (0, import_react2.useRef)(null);
  const [copied, setCopied] = (0, import_react2.useState)(null);
  const info = installInfoFor(plugin.id);
  const titleId = "s500-modal-title";
  (0, import_react2.useEffect)(() => {
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE_SELECTOR)];
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || !dialogRef.current.contains(active))) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !dialogRef.current.contains(active))) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
      if (returnFocusTo && returnFocusTo.isConnected) returnFocusTo.focus();
    };
  }, []);
  const copy = async (cmd) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopied(cmd);
    } catch {
      setCopied(null);
    }
  };
  const repoSafe = Boolean(plugin.repoUrl) && isSafeHttpUrl(plugin.repoUrl);
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "div",
    {
      className: "s500-modal-backdrop",
      onMouseDown: (e) => {
        if (e.target === e.currentTarget) onClose();
      },
      children: /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
        "div",
        {
          ref: dialogRef,
          className: "s500-modal",
          role: "dialog",
          "aria-modal": "true",
          "aria-labelledby": titleId,
          "data-plugin-id": plugin.id,
          children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", { className: "s500-modal-head", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "s500-rank", title: "Star 排名第 " + plugin.rank, "aria-label": "Star 排名第 " + plugin.rank, children: [
                "#",
                plugin.rank
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: "s500-modal-title", id: titleId, children: plugin.name }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { ref: closeRef, type: "button", className: "s500-modal-close", "aria-label": "关闭详情", onClick: onClose, children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "×" }) })
            ] }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-modal-body", children: [
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-modal-meta", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "s500-tag", children: plugin.category }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "s500-stars", "aria-label": "GitHub Stars " + plugin.stars, children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "★" }),
                  " ",
                  plugin.stars.toLocaleString("en-US")
                ] })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "s500-modal-section", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h4", { className: "s500-modal-label", children: "简介" }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "s500-modal-desc", children: plugin.description })
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dl", { className: "s500-modal-fields", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "Star 排名" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("dd", { children: [
                    "#",
                    plugin.rank
                  ] })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "分类" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", { children: plugin.category })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "GitHub Stars" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", { children: plugin.stars.toLocaleString("en-US") })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "插件 ID" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: plugin.id }) })
                ] }),
                /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-modal-field-wide", children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "仓库地址" }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", { children: repoSafe ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("a", { className: "s500-link s500-modal-repo", href: plugin.repoUrl, target: "_blank", rel: "noopener noreferrer", children: [
                    plugin.repoUrl,
                    " ↗"
                  ] }) : plugin.repoUrl || "—" })
                ] }),
                info ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "安装来源" }),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", { children: INSTALL_SOURCE_LABEL[info.installSource] ?? info.installSource })
                  ] }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { children: [
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dt", { children: "安装标识" }),
                    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("dd", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: info.installSpec }) })
                  ] })
                ] }) : null
              ] }),
              /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "s500-modal-section", children: [
                /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h4", { className: "s500-modal-label", children: "安装命令" }),
                info && info.installCommands.length > 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "s500-install-cmds", children: info.installCommands.map((cmd) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("code", { children: cmd }),
                  /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-install-copy", onClick: () => copy(cmd), children: copied === cmd ? "已复制" : "复制" })
                ] }, cmd)) }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "s500-install-msg", children: "没有记录该插件的安装命令，请到「GitHub 仓库」查看安装方式。" })
              ] })
            ] })
          ]
        }
      )
    }
  );
}
function PluginCard({
  plugin,
  purposeNames,
  state,
  managerAvailable,
  onState,
  onConfirm,
  onOpenDetail
}) {
  const installed = state.phase === "done" && state.outcome.kind === "installed";
  const expanded = state.phase !== "idle" && !(state.phase === "done" && state.collapsed);
  const closeInstall = () => onState(installed ? { ...state, collapsed: true } : IDLE);
  const onInstallClick = () => {
    if (state.phase === "running") return;
    if (expanded) closeInstall();
    else onState(installed ? { ...state, collapsed: false } : { phase: "confirm" });
  };
  const onCardClick = (e) => {
    const target = e.target;
    if (target?.closest(CARD_INTERACTIVE_SELECTOR)) return;
    const selection = e.currentTarget.ownerDocument.getSelection?.();
    if (selection && !selection.isCollapsed && e.currentTarget.contains(selection.anchorNode)) return;
    onOpenDetail(plugin, e.currentTarget);
  };
  const onCardKeyDown = (e) => {
    if (e.target !== e.currentTarget) return;
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    onOpenDetail(plugin, e.currentTarget);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
    "article",
    {
      className: "s500-card",
      "data-rank": plugin.rank,
      "data-plugin-id": plugin.id,
      tabIndex: 0,
      "aria-haspopup": "dialog",
      title: "点击查看详情",
      onClick: onCardClick,
      onKeyDown: onCardKeyDown,
      children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("header", { className: "s500-card-head", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "s500-rank", title: `Star 排名第 ${plugin.rank}`, "aria-label": `Star 排名第 ${plugin.rank}`, children: [
            "#",
            plugin.rank
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { className: "s500-name", title: plugin.name, children: plugin.name }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: `s500-install${installed ? " is-installed" : ""}`,
              "aria-label": `${installed ? "已安装" : "安装"} ${plugin.name}`,
              "aria-expanded": expanded,
              disabled: state.phase === "running",
              onClick: onInstallClick,
              children: installed ? "已安装" : state.phase === "running" ? "安装中…" : "安装"
            }
          )
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-meta", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "s500-tag", children: plugin.category }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { className: "s500-purposes", "aria-label": "用途", children: plugin.purposes.map((id) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { children: purposeNames.get(id) }, id)) })
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "s500-desc", title: plugin.description, children: plugin.description }),
        expanded ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          InstallPanel,
          {
            plugin,
            state,
            managerAvailable,
            onConfirm,
            onCancel: closeInstall
          }
        ) : null,
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("footer", { className: "s500-card-foot", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "s500-stars", title: `GitHub Stars：${plugin.stars}`, "aria-label": `GitHub Stars ${plugin.stars}`, children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "★" }),
            " ",
            formatStars(plugin.stars)
          ] }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ExternalLink, { href: plugin.repoUrl, label: "GitHub 仓库", name: plugin.name })
        ] })
      ]
    }
  );
}
var FILTER_TABS = [["purpose", "用途"], ["category", "市场分类"]];
var VIEW_MODES = [["card", "卡片视图"], ["list", "列表视图"]];
function ViewIcon({ mode }) {
  return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
    "svg",
    {
      width: "18",
      height: "18",
      viewBox: "0 0 16 16",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.25",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      "aria-hidden": "true",
      focusable: "false",
      children: mode === "card" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M2 2h4.5v4.5H2zm7.5 0H14v4.5H9.5zM2 9.5h4.5V14H2zm7.5 0H14V14H9.5z" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("path", { d: "M2.25 3.5h.5m2.5 0h8.5m-11.5 4.5h.5m2.5 0h8.5m-11.5 4.5h.5m2.5 0h8.5" })
    }
  );
}
function CuratedMarket({ plugins, purposes, source, updatedAt, canReturn, onReturn, getPluginManager }) {
  const [category, setCategory] = (0, import_react2.useState)(ALL_CATEGORY);
  const [purpose, setPurpose] = (0, import_react2.useState)("");
  const [query, setQuery] = (0, import_react2.useState)("");
  const [filterTab, setFilterTab] = (0, import_react2.useState)("purpose");
  const [mode, setMode] = (0, import_react2.useState)("card");
  const [dismissViewTip, setDismissViewTip] = (0, import_react2.useState)(false);
  const [detail, setDetail] = (0, import_react2.useState)(null);
  const [installs, setInstalls] = (0, import_react2.useState)(() => /* @__PURE__ */ new Map());
  const latestInstalls = (0, import_react2.useRef)(installs);
  const inFlight = (0, import_react2.useRef)(/* @__PURE__ */ new Set());
  const mounted = (0, import_react2.useRef)(false);
  const detailOpener = (0, import_react2.useRef)(null);
  const root = (0, import_react2.useRef)(null);
  const toolbar = (0, import_react2.useRef)(null);
  const viewSwitch = (0, import_react2.useRef)(null);
  const grid = (0, import_react2.useRef)(null);
  const search = (0, import_react2.useRef)(null);
  const resultCount = (0, import_react2.useRef)(null);
  const filterId = (0, import_react2.useId)();
  const categories = (0, import_react2.useMemo)(() => categoryCounts(plugins), [plugins]);
  const purposeNames = (0, import_react2.useMemo)(() => new Map(purposes.map(({ id, label }) => [id, label])), [purposes]);
  const visible = (0, import_react2.useMemo)(() => filterPlugins(plugins, { category, purpose, query }), [plugins, category, purpose, query]);
  const capture = useMarketLayout(mode, visible, filterTab, root, grid, toolbar);
  (0, import_react2.useEffect)(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  (0, import_react2.useEffect)(() => {
    const controls = viewSwitch.current;
    if (!controls) return;
    const dismiss = (event) => {
      if (event.key === "Escape" && controls.querySelector("button:is(:hover, :focus-visible)")) setDismissViewTip(true);
    };
    controls.ownerDocument.addEventListener("keydown", dismiss);
    return () => controls.ownerDocument.removeEventListener("keydown", dismiss);
  }, []);
  const manager = () => {
    try {
      return getPluginManager?.();
    } catch {
      return void 0;
    }
  };
  const managerAvailable = Boolean(manager());
  const recordInstall = (id, state) => {
    const next = new Map(latestInstalls.current);
    if (state.phase === "idle") next.delete(id);
    else next.set(id, state);
    latestInstalls.current = next;
    setInstalls(next);
  };
  const confirmInstall = async (id, expected) => {
    const spec = installInfoFor(id)?.installSpec;
    if (!spec || inFlight.current.has(id) || latestInstalls.current.get(id) !== expected) return;
    inFlight.current.add(id);
    recordInstall(id, { phase: "running" });
    try {
      const outcome = await runInstall(manager(), spec);
      if (mounted.current) recordInstall(id, { phase: "done", outcome });
    } finally {
      inFlight.current.delete(id);
    }
  };
  const selectCategory = (value) => {
    if (value === category) return;
    capture();
    setCategory(value);
  };
  const selectPurpose = (value) => {
    if (value === purpose) return;
    capture();
    setPurpose(value);
  };
  const selectFilterTab = (tab) => {
    if (tab === filterTab) return;
    capture();
    setFilterTab(tab);
  };
  const onFilterKey = (event, tab) => {
    let next;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
        next = tab === "purpose" ? "category" : "purpose";
        break;
      case "Home":
        next = "purpose";
        break;
      case "End":
        next = "category";
        break;
      default:
        return;
    }
    event.preventDefault();
    selectFilterTab(next);
    event.currentTarget.ownerDocument.getElementById(`${filterId}-tab-${next}`)?.focus({ preventScroll: true });
  };
  const keepResultFocus = (event) => {
    if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
      resultCount.current?.focus({ preventScroll: true });
    }
  };
  const selectMode = (value) => {
    if (value === mode) return;
    capture();
    setMode(value);
  };
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-root", ref: root, children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-header", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-title-block", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { className: "s500-title", children: "精选插件" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { className: "s500-subtitle", children: [
          "GitHub Stars > 500 的 DeepSeek Harness 插件，共 ",
          plugins.length,
          " 个，按 Star 排名排列。数据来源：",
          source,
          updatedAt ? `，更新时间：${updatedAt}` : ""
        ] })
      ] }),
      canReturn ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-back", onClick: onReturn, children: "返回对话" }) : null
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-toolbar", ref: toolbar, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "input",
        {
          type: "search",
          ref: search,
          className: "s500-search",
          placeholder: "搜索插件，按名称或描述…",
          "aria-label": "搜索插件，按名称或描述",
          value: query,
          onChange: (e) => {
            capture();
            setQuery(e.currentTarget.value);
          }
        }
      ),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "s500-view-switch", ref: viewSwitch, role: "group", "aria-label": "显示方式", "data-tip-dismissed": dismissViewTip || void 0, children: VIEW_MODES.map(([viewMode, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "button",
        {
          type: "button",
          "aria-label": label,
          "data-tooltip": label,
          "aria-pressed": mode === viewMode,
          onClick: () => selectMode(viewMode),
          onMouseEnter: () => setDismissViewTip(false),
          onFocus: () => setDismissViewTip(false),
          children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)(ViewIcon, { mode: viewMode })
        },
        viewMode
      )) })
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-filters", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "s500-filter-tabs", role: "tablist", "aria-label": "插件筛选", children: FILTER_TABS.map(([tab, label]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "button",
        {
          type: "button",
          role: "tab",
          id: `${filterId}-tab-${tab}`,
          "aria-controls": `${filterId}-panel-${tab}`,
          "aria-selected": filterTab === tab,
          tabIndex: filterTab === tab ? 0 : -1,
          onClick: () => selectFilterTab(tab),
          onKeyDown: (event) => onFilterKey(event, tab),
          children: label
        },
        tab
      )) }),
      FILTER_TABS.map(([tab]) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        "div",
        {
          role: "tabpanel",
          id: `${filterId}-panel-${tab}`,
          "aria-labelledby": `${filterId}-tab-${tab}`,
          hidden: filterTab !== tab,
          children: filterTab === tab && (tab === "purpose" ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "s500-filter-options", children: [{ id: "", label: "全部用途" }, ...purposes].map(({ id, label }) => /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
            "button",
            {
              type: "button",
              className: "s500-chip",
              "data-purpose": id,
              "aria-pressed": purpose === id,
              onClick: () => selectPurpose(id),
              children: label
            },
            id
          )) }) : /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(import_jsx_runtime.Fragment, { children: [
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { className: "s500-filter-note", children: "括号内为榜单总数" }),
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "s500-filter-options", children: [{ category: ALL_CATEGORY, count: plugins.length }, ...categories].map((c) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
              "button",
              {
                type: "button",
                className: "s500-chip",
                "aria-pressed": category === c.category,
                onClick: () => selectCategory(c.category),
                children: [
                  c.category || "全部",
                  "（",
                  c.count,
                  "）"
                ]
              },
              c.category
            )) })
          ] }))
        },
        tab
      ))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-results-summary", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("span", { className: "s500-count", ref: resultCount, tabIndex: -1, "aria-live": "polite", "aria-atomic": "true", children: [
        "当前显示 ",
        visible.length,
        " 个精选插件"
      ] }),
      purpose && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
        "button",
        {
          type: "button",
          className: "s500-clear-filter",
          "aria-label": `移除用途：${purposeNames.get(purpose)}`,
          onClick: (event) => {
            keepResultFocus(event);
            selectPurpose("");
          },
          children: [
            "用途：",
            purposeNames.get(purpose),
            " ",
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "×" })
          ]
        }
      ),
      category && /* @__PURE__ */ (0, import_jsx_runtime.jsxs)(
        "button",
        {
          type: "button",
          className: "s500-clear-filter",
          "aria-label": `移除市场分类：${category}`,
          onClick: (event) => {
            keepResultFocus(event);
            selectCategory(ALL_CATEGORY);
          },
          children: [
            "市场分类：",
            category,
            " ",
            /* @__PURE__ */ (0, import_jsx_runtime.jsx)("span", { "aria-hidden": "true", children: "×" })
          ]
        }
      )
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("div", { className: "s500-grid", "data-view": mode, ref: grid, children: visible.map((p) => {
      const state = installs.get(p.id) ?? IDLE;
      return /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
        PluginCard,
        {
          plugin: p,
          purposeNames,
          state,
          managerAvailable,
          onState: (next) => {
            if (!inFlight.current.has(p.id)) recordInstall(p.id, next);
          },
          onConfirm: () => void confirmInstall(p.id, state),
          onOpenDetail: (plugin, card) => {
            detailOpener.current = card;
            setDetail(plugin);
          }
        },
        p.id
      );
    }) }),
    visible.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "s500-empty", children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "没有匹配的插件" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", className: "s500-clear-filter", onClick: (event) => {
        if (event.currentTarget === event.currentTarget.ownerDocument.activeElement) {
          search.current?.focus({ preventScroll: true });
        }
        capture();
        setQuery("");
        setPurpose("");
        setCategory(ALL_CATEGORY);
      }, children: "清除搜索与筛选" })
    ] }) : null,
    detail ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)(PluginDetailModal, { plugin: detail, returnFocusTo: detailOpener.current, onClose: () => setDetail(null) }) : null
  ] });
}

// src/client/styles.ts
var CURATED_CSS = `
.s500-panel-host {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
}
.s500-root {
  --s500-bg: var(--dsw-alias-bg-base, #ffffff);
  --s500-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --s500-surface-2: var(--dsw-alias-bg-layer-2, #f5f6f8);
  --s500-text: var(--dsw-alias-label-primary, #1f2328);
  --s500-text-2: var(--dsw-alias-label-secondary, #57606a);
  --s500-text-3: var(--dsw-alias-label-tertiary, #8b949e);
  --s500-border: var(--dsw-alias-border-l2, rgba(31, 35, 40, 0.12));
  --s500-accent: var(--dsw-alias-brand-primary, #4d6bfe);
  --s500-star: #e3a008;
  box-sizing: border-box;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overflow-anchor: none;
  scrollbar-gutter: stable;
  scroll-padding-top: var(--s500-scroll-padding, 72px);
  padding: 24px clamp(12px, 3vw, 28px) 32px;
  background: var(--s500-bg);
  color: var(--s500-text);
  font-size: 13px;
  line-height: 1.5;
}
.s500-root *,
.s500-root *::before,
.s500-root *::after {
  box-sizing: border-box;
}
.s500-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.s500-title {
  margin: 0;
  font-size: 22px;
  font-weight: 600;
  line-height: 1.3;
}
.s500-title-block { min-width: 0; overflow-wrap: anywhere; }
.s500-subtitle {
  margin: 4px 0 0;
  color: var(--s500-text-2);
  font-size: 12px;
}
.s500-back {
  flex: none;
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  border-radius: 8px;
  padding: 6px 12px;
  font: inherit;
  cursor: pointer;
}
.s500-back:hover {
  background: var(--s500-surface-2);
}
.s500-toolbar {
  position: sticky;
  top: 0;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  margin-bottom: 6px;
  background: var(--s500-bg);
}
.s500-search {
  flex: 1 1 9rem;
  min-width: 0;
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  border-radius: 10px;
  padding: 9px 14px;
  font: inherit;
  outline: none;
}
.s500-view-switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
}
.s500-view-switch button {
  position: relative;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  padding: 0;
  border: 1px solid var(--s500-border);
  border-radius: 8px;
  background: var(--s500-surface);
  color: var(--s500-text);
  font: inherit;
  cursor: pointer;
}
.s500-view-switch button:hover { background: var(--s500-surface-2); }
.s500-view-switch button[aria-pressed='true'] {
  border-color: var(--s500-accent);
  color: var(--s500-accent);
  background: color-mix(in srgb, var(--s500-accent) 10%, var(--s500-surface));
  box-shadow: inset 0 0 0 1px var(--s500-accent);
}
.s500-view-switch:not([data-tip-dismissed]) button:is(:hover, :focus-visible)::after {
  content: attr(data-tooltip);
  position: absolute;
  inset-block-start: 100%;
  inset-inline-end: 0;
  z-index: 1;
  padding: 3px 6px;
  border: 1px solid var(--s500-border);
  border-radius: 6px;
  background: var(--s500-surface);
  color: var(--s500-text);
  font-size: 12px;
  white-space: nowrap;
}
.s500-search:focus-visible, .s500-view-switch button:focus-visible,
.s500-filter-tabs button:focus-visible, .s500-chip:focus-visible,
.s500-clear-filter:focus-visible, .s500-count:focus-visible {
  outline: 2px solid var(--s500-accent);
  outline-offset: 2px;
  border-color: var(--s500-accent);
}
.s500-filter-tabs, .s500-filter-options, .s500-results-summary {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.s500-filter-tabs {
  border-bottom: 1px solid var(--s500-border);
  margin-bottom: 8px;
}
.s500-filter-tabs button {
  padding: 5px 8px;
  border: 0;
  border-bottom: 2px solid transparent;
  color: var(--s500-text-2);
  background: transparent;
  font: inherit;
  cursor: pointer;
}
.s500-filter-tabs button[aria-selected='true'] {
  border-bottom-color: var(--s500-accent);
  color: var(--s500-text);
  font-weight: 600;
}
.s500-filter-options, .s500-results-summary {
  margin-bottom: 12px;
}
.s500-filter-note { margin: 0 0 5px; color: var(--s500-text-2); font-size: 12px; }
.s500-chip {
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text-2);
  border-radius: 999px;
  padding: 4px 12px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
  max-width: 100%;
  overflow-wrap: anywhere;
}
.s500-chip:hover {
  background: var(--s500-surface-2);
}
.s500-chip[aria-pressed='true'] {
  border-color: var(--s500-accent);
  color: var(--s500-accent);
  background: color-mix(in srgb, var(--s500-accent) 10%, transparent);
}
.s500-results-summary { align-items: center; }
.s500-count {
  color: var(--s500-text-3);
  font-size: 12px;
}
.s500-clear-filter {
  max-width: 100%;
  padding: 3px 8px;
  border: 1px solid var(--s500-border);
  border-radius: 6px;
  color: var(--s500-text-2);
  background: var(--s500-surface-2);
  font: inherit;
  font-size: 12px;
  overflow-wrap: anywhere;
  cursor: pointer;
}
.s500-clear-filter:hover { color: var(--s500-accent); border-color: var(--s500-accent); }
.s500-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
}
.s500-grid[data-view='card'] > .s500-card {
  width: var(--s500-card-width, 100%);
}
.s500-grid[data-view='card'][data-masonry='ready'] {
  display: block;
  position: relative;
  height: var(--s500-grid-height);
}
.s500-grid[data-view='card'][data-masonry='ready'] > .s500-card {
  position: absolute;
  left: var(--s500-card-left);
  top: var(--s500-card-top);
}
.s500-grid[data-view='list'] { gap: 6px; }
.s500-grid[data-view='list'] > .s500-card { padding: 8px 12px; gap: 4px; border-radius: 8px; }
.s500-grid[data-view='list'] .s500-card-foot { padding-top: 0; }
.s500-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  border: 1px solid var(--s500-border);
  border-radius: 12px;
  background: var(--s500-surface);
  padding: 14px 16px;
}
.s500-card:hover {
  border-color: color-mix(in srgb, var(--s500-accent) 45%, var(--s500-border));
}
.s500-card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.s500-rank {
  flex: none;
  font-variant-numeric: tabular-nums;
  font-weight: 600;
  font-size: 12px;
  color: var(--s500-accent);
  background: color-mix(in srgb, var(--s500-accent) 10%, transparent);
  border-radius: 6px;
  padding: 1px 6px;
}
.s500-name {
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  font-size: 14px;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.s500-stars {
  flex: none;
  color: var(--s500-text-2);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.s500-stars span {
  color: var(--s500-star);
}
.s500-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.s500-purposes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 8px;
  align-items: center;
  min-width: 0;
  font-size: 11px;
  color: var(--s500-text-2);
}
.s500-tag {
  font-size: 11px;
  color: var(--s500-text-2);
  background: var(--s500-surface-2);
  border-radius: 6px;
  padding: 1px 8px;
}
.s500-desc {
  margin: 0;
  color: var(--s500-text-2);
  min-width: 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s500-grid[data-view='list'] .s500-desc { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.s500-install {
  flex: none;
  border: 1px solid var(--s500-accent);
  background: var(--s500-accent);
  color: #ffffff;
  border-radius: 8px;
  padding: 3px 12px;
  font: inherit;
  font-size: 12px;
  line-height: 1.5;
  white-space: nowrap;
  cursor: pointer;
}
.s500-install:hover {
  filter: brightness(1.06);
}
.s500-install:disabled {
  opacity: 0.7;
  cursor: default;
}
.s500-install.is-installed {
  background: var(--s500-surface);
  color: var(--s500-accent);
}
.s500-install-panel {
  border: 1px solid var(--s500-border);
  border-radius: 8px;
  background: var(--s500-surface-2);
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.s500-install-msg {
  margin: 0;
  color: var(--s500-text-2);
  overflow-wrap: anywhere;
}
.s500-install-msg.is-ok {
  color: #1a7f37;
}
.s500-install-msg.is-error {
  color: #cf222e;
}
.s500-install-cmds {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.s500-install-cmds li {
  display: flex;
  align-items: flex-start;
  gap: 6px;
}
.s500-install-cmds code,
.s500-install-msg code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  overflow-wrap: anywhere;
  user-select: all;
}
.s500-install-cmds code {
  flex: 1 1 auto;
  min-width: 0;
}
.s500-install-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.s500-install-confirm,
.s500-install-cancel,
.s500-install-copy {
  flex: none;
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  border-radius: 6px;
  padding: 2px 10px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.s500-install-confirm {
  border-color: var(--s500-accent);
  color: var(--s500-accent);
}
.s500-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-top: auto;
  padding-top: 4px;
}
.s500-link {
  color: var(--s500-accent);
  font-size: 12px;
  text-decoration: none;
}
.s500-link:hover {
  text-decoration: underline;
}
.s500-empty {
  padding: 48px 0;
  text-align: center;
  color: var(--s500-text-3);
}

.s500-card {
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.s500-card:focus-visible {
  outline: 2px solid var(--s500-accent);
  outline-offset: 2px;
}
.s500-card .s500-install,
.s500-card .s500-install-panel button {
  cursor: pointer;
}
.s500-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: rgba(0, 0, 0, 0.45);
}
.s500-modal {
  display: flex;
  flex-direction: column;
  width: min(640px, 100%);
  max-height: min(80vh, 720px);
  border: 1px solid var(--s500-border);
  border-radius: 14px;
  background: var(--s500-surface);
  color: var(--s500-text);
  box-shadow: 0 16px 48px rgba(0, 0, 0, 0.24);
  overflow: hidden;
  cursor: default;
}
.s500-modal-head {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 14px 18px;
  border-bottom: 1px solid var(--s500-border);
}
.s500-modal-title {
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  font-size: 16px;
  font-weight: 600;
  overflow-wrap: anywhere;
}
.s500-modal-close {
  flex: none;
  width: 28px;
  height: 28px;
  border: 1px solid var(--s500-border);
  border-radius: 8px;
  background: var(--s500-surface);
  color: var(--s500-text-2);
  font: inherit;
  font-size: 18px;
  line-height: 1;
  cursor: pointer;
}
.s500-modal-close:hover {
  background: var(--s500-surface-2);
  color: var(--s500-text);
}
.s500-modal-close:focus-visible,
.s500-modal .s500-install-copy:focus-visible,
.s500-modal a:focus-visible {
  outline: 2px solid var(--s500-accent);
  outline-offset: 2px;
}
.s500-modal-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 18px 20px;
  overflow: auto;
}
.s500-modal-meta {
  display: flex;
  align-items: center;
  gap: 10px;
}
.s500-modal-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.s500-modal-label {
  margin: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--s500-text-3);
}
.s500-modal-desc {
  margin: 0;
  color: var(--s500-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s500-modal-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 16px;
  margin: 0;
  padding: 12px 14px;
  border-radius: 10px;
  background: var(--s500-surface-2);
}
.s500-modal-fields > div {
  min-width: 0;
}
.s500-modal-field-wide {
  grid-column: 1 / -1;
}
.s500-modal-fields dt {
  font-size: 11px;
  color: var(--s500-text-3);
}
.s500-modal-fields dd {
  margin: 2px 0 0;
  color: var(--s500-text);
  overflow-wrap: anywhere;
}
.s500-modal-fields code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 12px;
  user-select: all;
}
.s500-modal .s500-install-cmds {
  padding: 10px 12px;
  border-radius: 10px;
  background: var(--s500-surface-2);
}
@media (max-width: 520px) {
  .s500-modal-fields {
    grid-template-columns: 1fr;
  }
}
`;

// src/client/index.tsx
var PANEL_KEY = "star500-curated";
var PANEL_LABEL = "精选插件";
var STYLE_ID = "dsh-star500-plugin-style";
var name = "star500-client";
var inject = ["slots"];
function installStyle() {
  if (typeof document === "undefined") return () => {
  };
  if (document.getElementById(STYLE_ID)) return () => {
  };
  const tag = document.createElement("style");
  tag.id = STYLE_ID;
  tag.dataset.plugin = "dsh-star500-plugin";
  tag.textContent = CURATED_CSS;
  document.head.appendChild(tag);
  return () => {
    tag.remove();
  };
}
function StarIcon({ size }) {
  const px = size ?? 16;
  return (0, import_react3.createElement)(
    "svg",
    { width: px, height: px, viewBox: "0 0 16 16", fill: "none", "aria-hidden": true, focusable: false },
    (0, import_react3.createElement)("path", {
      d: "M8 1.6l1.9 3.9 4.3.6-3.1 3 .7 4.3L8 11.4l-3.8 2 .7-4.3-3.1-3 4.3-.6L8 1.6z",
      stroke: "currentColor",
      strokeWidth: 1.3,
      strokeLinejoin: "round"
    })
  );
}
function apply(ctx) {
  const data = curated_default;
  const slots = ctx.slots;
  const getLayout = () => ctx.get?.("layout");
  const canReturn = () => {
    const layout = getLayout();
    return Boolean(layout && typeof layout.selectPanel === "function");
  };
  const returnToChat = () => {
    const layout = getLayout();
    if (!canReturn()) return;
    try {
      layout.selectPanel(null);
    } catch {
    }
  };
  const getPluginManager = () => {
    try {
      const remote = ctx.get?.("remote.pluginManager") ?? ctx.remote?.pluginManager;
      return remote && typeof remote.installBundle === "function" ? remote : void 0;
    } catch {
      return void 0;
    }
  };
  function Panel() {
    return (0, import_react3.createElement)(
      "div",
      { className: "s500-panel-host" },
      (0, import_react3.createElement)(CuratedMarket, {
        plugins: data.plugins,
        purposes: data.purposes,
        source: data.source,
        updatedAt: data.updatedAt,
        getPluginManager,
        canReturn: canReturn(),
        onReturn: returnToChat
      })
    );
  }
  ctx.effect(() => installStyle(), "star500: panel style");
  slots.inject("main", () => slots.register({ name: "main", key: PANEL_KEY, order: 0 }, Panel));
  slots.inject(
    "sidebar.panellist",
    () => slots.register(
      { name: "sidebar.panellist", id: PANEL_KEY, order: 31, label: () => PANEL_LABEL },
      StarIcon
    )
  );
}
var index_default = { name, inject, apply };

return module.exports; } });
