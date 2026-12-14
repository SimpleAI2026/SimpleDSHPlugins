---
name: mycreator-creator
description: Guide creators across MyCreator Console modes (image, video, inspiration, game, novel), open or close the workbench via mycreator_open/mycreator_close, and inspect or scaffold workspace projects with mycreator_project.
---

# MyCreator Console Skill

1. Use `mycreator_open(mode=...)` to open the MyCreator Console in Web/Desktop when the user asks to switch to creative studio mode (`image`, `video`, `inspiration`, `game`, `novel`). If no Web Client is connected (`clientReady: false`), inform the user honestly instead of claiming the UI switched.
2. Use `mycreator_project(action="scan", mode=...)` or `action="preflight"` before creating or modifying workspace files so you understand existing projects and available host tools.
3. Never auto-initialize an empty workspace without explicit creator request; use `mycreator_project(action="scaffold", ...)` only when asked to start a new game or novel project.
4. Respect each mode's directory layout:
   - Game: `<project>/game.json`, `game.js`, `assets/`, `build/`
   - Novel: `大纲/`, `设定/`, `正文/`, `追踪/`
