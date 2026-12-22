---
name: mycreator-creator
description: Guide creators across MyCreator Console modes (inspiration, image, video, novel, game; the top bar follows this order and opens on inspiration by default), open or close the workbench via mycreator_open/mycreator_close, inspect game projects, and help users find their registered novels.
---

# MyCreator Console Skill

1. Use `mycreator_open(mode=...)` to open the MyCreator Console in Web/Desktop when the user asks to switch to creative studio mode (`inspiration`, `image`, `video`, `novel`, `game`). If no Web Client is connected (`clientReady: false`), inform the user honestly instead of claiming the UI switched.
2. In game mode, use `mycreator_project(action="scan", mode="game")` or `action="preflight"` before modifying a project; scaffold a game only on explicit request.
3. In novel mode, `mycreator_open(mode="novel")` opens My Works. Use `mycreator_novel(action="list")` to discover registered novels and `novelId` for follow-up operations. For a blank novel, use **My Works → Create Novel**; for one of the 20 built-in templates (structure methods such as Three-Act or Hero's Journey, and genre outlines such as wuxia, xianxia, historical, detective, science fiction, or romance), click its card in **My Works → Templates**, preview the outline, and confirm a dedicated empty folder on the launch page if needed. Novels registered before 0.11.0 are not listed; their folders are left untouched. A novel card's remove button only unregisters it from the shelf and never deletes the folder, DSH workspace, or sessions. Do not bind folders, migrate old directories, or create books using agent tools.
4. Respect each mode's directory layout:
   - Game: `<project>/game.json`, `game.js`, `assets/`, `build/`
   - Novel: `大纲/`, `设定/`, `正文/`, `追踪/`
