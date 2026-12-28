# Skill 仓库表：GitHub 仓库 Stars > 1000 的 skill 所在仓库

- 数据日期：2026-12-22（北京时间）
- 表格：`docs/skill-market/skill-market-2026-12-22.csv`（UTF-8 带 BOM、CRLF 换行）
- 整理方式：**按仓库一行**，共 **1,581 个 GitHub 仓库**，不再按 skill 分行
- 这 1,581 个仓库就是此前 skill 表（46,127 个 skill，来自 1,581 个仓库）中的全部仓库，没有增减。这些仓库合计包含 **46,127 个 skill**
- 本轮在原文件名上原地改写了 `docs/skill-market/skill-market-2026-12-22.csv` 和 `docs/skill-market/skill-market-2026-12-22.md`。此前按 skill 分行的表格没有另存到 docs 中。没有改动 `Star500Plugin`，没有提交，也没有推送

## 筛选条件

只要求一条：

1. **GitHub 仓库 Stars > 1000**。Stars 是仓库本身的 GitHub star 数，不是任何市场站点的 star、收藏数或下载量。

**不使用市场数据。** 表格不包含 skills.sh、ClawHub、SkillHub 等市场的下载量、来源市场或市场页面。仓库范围沿用此前的 skill 表：候选仓库清单来自 GitHub 搜索（star > 500 的 skill 相关仓库），并用 skills.sh 站点地图补充了一些不以 skill 命名、但含有 `SKILL.md` 的仓库；补充只用于找到仓库。

awesome 列表、教程、聚合、镜像或翻译副本类仓库沿用此前的排除规则，没有进入此前的 skill 表，因此也不在本表中。

## 数据读取

GitHub Stars、Description 和 Tags 于 **2026-12-22 20:59（北京时间）** 用 GitHub GraphQL API 重新读取，1,581 个仓库全部成功。没有仓库在 GitHub 上不存在，也没有仓库改名。与 19:37 的读取结果相比，有 602 个仓库的 star 数发生变化，但没有仓库降到 1000 或以下。表中最低的仓库 Stars 为 1,001，最高为 507,404。

## 表格列

`排名, 仓库, GitHub Stars, Description, Tags, Skill 数量, GitHub 仓库`

- **排名**：排序后的行号。
- **仓库**：`owner/name`。
- **GitHub Stars**：2026-12-22 20:59（北京时间）读取的仓库 star 数。
- **Description**：GitHub 仓库的 description 原文。「每个仓库的简介」就是这一列。没有 description 的仓库留空，共 **53 个**。
- **Tags**：GitHub 仓库的 topics，多个 tag 用英文逗号加空格连接，保持 GitHub 返回的顺序。没有 topics 的仓库留空，共 **432 个**。
- **Skill 数量**：该仓库在此前按 skill 分行的表中的 skill 行数，用来对照原来的 46,127 个 skill。它按仓库中的 `SKILL.md` 统计，同一仓库内目录名相同的多份副本只算一个。
- **GitHub 仓库**：仓库地址。

排序：先按 GitHub Stars 从高到低，Stars 相同时按仓库名排序（不区分大小写）。

## 前 30 个仓库

| 排名 | 仓库 | GitHub Stars | Description | Tags | Skill 数量 |
|---|---|---|---|---|---|
| 1 | morluto/rea | 507,404 | Reverse engineer anything, Reimagine everything. RE anything from app behavior down to native binaries.   Discord:                  https://discord.gg/reatools | cli, mcp, agent-skills, dsh-plugin, claude-code, rea, touhou, android, javascript, python, typescript, nodejs, linux, ai, security, java, cpp, rust, react, html | 7 |
| 2 | openclaw/openclaw | 396,612 | The AI that really does things. Any OS. Any Platform. The lobster way. 🦞 | ai, assistant, own-your-data, personal, crustacean, molty, openclaw | 117 |
| 3 | mattpocock/skills | 355,114 | Skills for Real Engineers. Straight from my .agents directory. |  | 39 |
| 4 | obra/superpowers | 342,130 | An agentic skills framework & software development methodology that works. | ai, brainstorming, coding, obra, sdlc, skills, superpowers, subagent-driven-development | 15 |
| 5 | affaan-m/ECC | 326,600 | The agent harness performance optimization system. Skills, instincts, memory, security, and research-first development for Claude Code, Codex, Opencode, Cursor and beyond. | ai-agents, anthropic, claude, claude-code, developer-tools, llm, mcp, productivity | 332 |
| 6 | NousResearch/hermes-agent | 275,374 | The agent that grows with you | ai, ai-agent, ai-agents, llm, anthropic, chatgpt, claude, claude-code, codex, hermes, hermes-agent, nous-research, openai | 185 |
| 7 | react/react | 251,572 | The library for web and native user interfaces. | javascript, react, frontend, declarative, ui, library | 13 |
| 8 | multica-ai/andrej-karpathy-skills | 242,591 | A single CLAUDE.md file to improve Claude Code behavior, derived from Andrej Karpathy's observations on LLM coding pitfalls. |  | 1 |
| 9 | firecrawl/firecrawl | 222,913 | Firecrawl is the knowledge infrastructure to make your agents smarter. It connects your agents to the web, and to Alexandria, our library of everything else. | ai, crawler, markdown, scraper, html-to-markdown, llm, scraping, web-crawler, ai-scraping, webscraping, web-scraping, web-data, web-data-extraction, ai-agents, data-extraction, ai-crawler, ai-search, web-scraper, web-search | 5 |
| 10 | DietrichGebert/ponytail | 218,074 | Makes your AI agent think like the laziest senior dev in the room. The best code is the code you never wrote. | agent-skills, ai-agents, claude, claude-code, claude-code-plugin, cursor-rules, developer-tools, llm, prompt-engineering, yagni | 7 |
| 11 | anthropics/skills | 210,756 | Public repository for Agent Skills | agent-skills | 20 |
| 12 | stablyai/orca | 203,978 | Orca lets you run a fleet of bots with your own subscription (e.g. Claude Code, Grok, Agy, Codex). Available on desktop, mobile and remote runtime. | claude-code, codex, ghostty, terminal, opencode, orchestration, worktrees, pi, mobile-app, agent-ide, ai-agents, yc-backed, automation, bot, grok-bot, hermes-agent, openclaw, runtime, swarm, ade | 12 |
| 13 | microsoft/vscode | 194,648 | Visual Studio Code | editor, electron, visual-studio-code, typescript, microsoft | 85 |
| 14 | f/prompts.chat | 180,541 | f.k.a. Awesome ChatGPT Prompts. Share, discover, and collect prompts from the community. Free and open source — self-host for your organization with complete privacy. | chatgpt, ai, artificial-intelligence, awesome-list, chatgpt-prompts, claude, gemini, gpt, gpt-4, llm, machine-learning, nextjs, open-source, openai, prompt-engineering, prompts, typescript, prompts-chat | 4 |
| 15 | nextlevelbuilder/ui-ux-pro-max-skill | 166,754 | An AI skill that provides design intelligence for building professional UI/UX across multiple platforms. | ai-skills, antigravity, claude, claude-code, command-line, copilot, cursor-ai, html5, kiro, landing-page, mobile-ui, react, tailwindcss, ui-design, uikit, windsurf-ai, codex, qoder, trae | 7 |
| 16 | Graphify-Labs/graphify | 163,794 | Turn any codebase, with its docs, SQL schemas, configs, and PDFs, into a queryable knowledge graph. A /graphify skill for Claude Code, Cursor, Codex, and Gemini CLI: local deterministic AST parsing, every edge explained, no vector store. | claude-code, graphrag, knowledge-graph, codex, openclaw, skills, antigravity, gemini, leiden, rag, tree-sitter, ai-agents, ast, code-analysis, code-search, cursor, developer-tools, llm, mcp, graphify | 1 |
| 17 | langgenius/dify | 163,534 | Build Agentic workflows, RAG pipelines, with rich AI model and tool support on one collaborative workspace. Deploy on cloud, VPC, or self-hosted, so teams move from prototype to production without rebuilding the stack. | ai, gpt, llm, openai, python, agent, nextjs, workflow, genai, automation, low-code, mcp, no-code, agentic-ai, agentic-framework, agentic-workflow, claude, skills, deepseek | 12 |
| 18 | harry0703/MoneyPrinterTurbo | 150,274 | 利用 AI 大模型和自动化工作流，根据主题或关键词一键生成高清短视频。Generate HD short videos from a topic or keyword with an automated AI workflow. | python, tiktok, ai-video-generator, content-creation, ffmpeg, instagram-reels, llm, short-video, subtitles, text-to-speech, video-automation, video-workflow, workflow-automation, youtube-shorts | 1 |
| 19 | Shubhamsaboo/awesome-llm-apps | 148,871 | 100+ AI Agents, Agent Skills and RAG Apps - Free and Open Source. | llms, rag, python, agents | 19 |
| 20 | garrytan/gstack | 145,360 | Ship agent-written code you can trust: review, QA, a destructive-command guard and PRs that carry their own evidence, for Claude Code and other coding agents. | agent-skills, ai-agents, claude-code, code-review, codex | 74 |
| 21 | vercel/next.js | 144,129 | The React Framework | react, server-rendering, universal, node, components, browser, nextjs, vercel, static-site-generator, hybrid, ssg, static, blog, compiler | 32 |
| 22 | openai/codex | 139,616 | Coding agent that runs in your terminal |  | 7 |
| 23 | debpalash/VoiceStudio | 133,906 | VoiceStudio is the open-source, fully-local ElevenLabs alternative — voice cloning, voice design, video dubbing, dictation, transcription & audiobook creation in 646 languages. | tts, voice-cloning, voice-generation, voice-ai, ai, cuda, mlx, huggingface, transcription, translate, workflow, omnivoice-studio, dubbing, audiobook, elevenlabs-alternative, local-first, speech-to-text, text-to-speech, voicestudio | 4 |
| 24 | Leonxlnx/taste-skill | 132,281 | Agent skills that give coding agents taste: art direction, reference images and a browser check instead of generic AI pages | claude-code, codex, frontend, agent-skills, ai-agents, anti-slop, cursor, design-system, landing-page, ui-design, web-design | 17 |
| 25 | shadcn-ui/ui | 131,298 | Composable, accessible components with thoughtful defaults. Build your own component library with code you can customize, extend, and make your own. | components, nextjs, radix-ui, react, tailwindcss, ui, shadcn, base-ui, laravel, tanstack, vite, react-aria, react-aria-components, ai, gen-ui, generative-ai, generative-ui | 2 |
| 26 | pbakaus/impeccable | 129,523 | The design vocabulary for your coding agent. Steer with polish and bolder, review with critique and audit, catch AI slop before it ships. | agent-skills, ai, anti-slop, design, slop | 1 |
| 27 | JuliusBrussee/caveman | 128,183 | why use many token when few token do trick. Skill + local proxy for coding agents: shorter answers, smaller tool output, every original recoverable. | ai, anthropic, caveman, claude, claude-code, llm, meme, prompt-engineering, skill, tokens | 22 |
| 28 | addyosmani/agent-skills | 126,191 | Production-grade engineering skills for AI coding agents. | agent-skills, antigravity, claude-code, cursor, skills, codex | 26 |
| 29 | browser-use/browser-use | 124,103 | Stealth browser infrastructure for AI agents. 90.5% through bot walls on Stealth Bench V2, #1 of 7. | llm, ai-agents, ai-tools, browser-automation, python, browser-use, playwright, browser-agent, cdp, cloud-browser, computer-use, headless-browser, mcp, remote-browser, stealth-browser, web-automation, web-scraping, browser-infrastructure | 6 |
| 30 | thedotmack/claude-mem | 123,805 | Persistent Context Across Sessions for Every Agent –  Captures everything your agent does during sessions, compresses it with AI, and injects relevant context back into future sessions. Works with Claude Code, OpenClaw, Codex, Gemini, Hermes, Copilot, OpenCode + More | ai, ai-agents, ai-memory, anthropic, artificial-intelligence, claude, claude-agent-sdk, claude-agents, claude-code, claude-code-plugin, claude-skills, long-term-memory, mem0, openmemory, supermemory, chromadb, sqlite, embeddings, memory-engine, rag | 42 |
