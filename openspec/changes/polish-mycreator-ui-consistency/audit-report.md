# MyCreator plugin — UI / visual audit (read-only)

Scope: every screen of the MyCreator web client **except the settings modal** (`.mc-settings-*`).
Target: `/Volumes/my/github/SimpleDSHPlugins/MyCreatorPlugin` (`src/client/**`, built `lib/client.js`).
Nothing in the repository was modified; all artefacts live under `/tmp/mc-audit`.

---

## 1. Method

| Item | Detail |
| --- | --- |
| Harness | `/tmp/mc-audit/{harness.html,harness.js,server.mjs,audit.mjs,scenes.mjs}` (copied from `/tmp/mc-visual` and extended) |
| Bundle | the already-built `lib/client.js`, served read-only by `server.mjs` at `/lib/client.js` |
| Shell tokens | `design-platform.css` (the DSH theme, extracted read-only from the installed app's `app.asar`) is linked into the harness page, so every `--dsw-alias-*` resolves to the value a real user sees |
| "Light" / "dark" | DSH shell light (`body` without `data-ds-dark-theme`) / dark (`body[data-ds-dark-theme]`), plugin appearance `auto` — i.e. the default path for both themes |
| Extra theme cases | `override-dark-on-light-shell` and `override-light-on-dark-shell` (plugin appearance forced against the shell) |
| Viewports | 1280×900 for every scene; 520×900 (layout `narrow`) for representative scenes; 460×900 (layout `compact`) for the top bar |
| Seeds | `mycreator.mode_visibility.v1 = {"game":true,"novel":true}`, `mycreator.active_mode.v1`, `mycreator.active_workspace.v1`, `mycreator.works.v1` |
| Fixtures | host actions stubbed in `harness.js` (works, submissions, chat works, inspiration catalog/libraries, game scan/read/preflight, novel library/status/scan/files/runs, directory listing, session dispatch). Shapes copied from `test/client-contract.test.mjs` |
| Measurements | `probe/<scene>__<scheme>__<width>.json` (element rects + computed styles + resolved `--mc-*` tokens), ad-hoc DOM checks via `inspect.mjs`, trusted mouse/keyboard checks via `interact.mjs`, pixel contrast sampling via `contrast.py` |
| Screenshots | `shots/<scene>__<scheme>__<width>__<segment>.png` (122 scene captures + 4 interaction captures in the same folder, plus 3 crops at the root); every visual claim below was checked on a screenshot and/or a computed value |

Caveats worth knowing when reading the evidence:

* The harness clicks with `element.click()`. Chrome then treats the session as "keyboard", so `:focus-visible` rings appear in screenshots where a real mouse click would show none. The two places where this matters (dialog close buttons, novel detail heading) were re-checked with trusted mouse/keyboard input (`interact.mjs`).
* A few states are fixture-induced and are **not** product defects: the draft-issue warning in `media-picker__*__2.png` (fixture image URLs are relative, so the client reports an unsupported source), the wording of the injected "查询失败：上游网关超时（504）" message, and the identical game preview HTML for every project.
* Inspiration categories in the fixture hold 1–2 cases, so the gallery grid looks sparse; the real libraries have hundreds of cases per category.

---

## 2. Summary

| Screen | High | Medium | Low | Total |
| --- | --- | --- | --- | --- |
| Top bar (brand, mode pills, workspace bar, status pill, settings entry) | 0 | 1 | 1 | 2 |
| Media studio (composer, works cards, lightbox) | 2 | 5 | 4 | 11 |
| Dialogs (image picker, directory picker, work/game modals, confirmations) | 0 | 6 | 2 | 8 |
| Inspiration mode | 0 | 2 | 4 | 6 |
| Game workbench | 1 | 3 | 3 | 7 |
| Novel mode (shelf, dialogs, template launch, pipeline, files, reader, cover) | 2 | 4 | 6 | 12 |
| Themes / tokens (light + dark, cross-cutting) | 2 | 3 | 4 | 9 |
| Chat tool cards | 0 | 1 | 2 | 3 |
| **Total** | **7** | **25** | **26** | **58** |

Ten most important findings (details in §3–§9):

1. **MS-2 / NV-1** — `.mc-btn.active` is invisible in the light theme (white on white): gallery status filters, audio toggle, game viewport switcher, novel read/edit toggle and the run panel's *采用 draft.md / revision.md* choice all look unselected.
2. **TH-1** — white labels on the `#22c55e → #0369a1` primary gradient measure 2.5–4.4:1 (below 4.5:1) in both themes.
3. **TH-2** — mint/success text is `#22c55e` on white = 2.28:1 in the light theme (stage "完成", "已构建，可试玩", "3200 字", reader `h2`, …).
4. **MS-1** — the works waterfall is pinned to 260px columns and never fills its row (118px gutter at 1280px, 228px at 520px).
5. **NV-2** — `--dsw-alias-state-warning-primary` is used without a fallback in four rules; the DSH theme has no such token, so "等待作者裁决", "重要" findings and the waiting stage render black instead of amber.
6. **GM-1** — the asset-picker checkbox is painted under the thumbnail (`elementFromPoint` returns the `<img>`), so the selection affordance is invisible.
7. **TH-3** — the plugin's 浅色/深色 override is a no-op: it renders whatever the DSH shell is.
8. **TH-4** — in the light shell every surface token resolves to `#fff`, so nested surfaces are white-on-white (success banner, prompt box, blockquote, slot cards, thumbnails).
9. **GM-2** — the 玩法需求 textarea has no border and a white background on a white dialog.
10. **NV-3** — the reader prints the chapter title twice, with the page heading (20px) smaller than the content `h1` (22px).

---

## 3. Top bar

### TB-1 (medium) — at 500–780px the header collapses into three rows and the actions are left-aligned
* **Element:** `.mc-header` / `.mc-modes` / `.mc-header-actions`.
* **Observed:** at 520px the header is 135px tall (brand row, mode row, action row). The mode switcher is 372px wide inside a 484px content width and the status pill + 设置 + 返回对话 sit left-aligned on their own row with ~230px of empty space to their right. Only the `compact` layout (<500px) gets the intended two-row treatment.
* **Evidence:** `shots/topbar-narrow__light__520__0.png`, `shots/media-narrow__light__520__0.png`, `shots/insp-narrow__light__520__0.png`; `probe/media-narrow__light__520.json` (header h=135, modes w=372, actions x=18…252.5); `shots/topbar-narrow__light__460__0.png` shows the compact variant that works; `src/client/styles/style.css:147-168` (the two-row rules are scoped to `[data-layout="compact"]`), `src/client/app/ConsoleShell.tsx:492-546`.
* **Fix direction:** give `[data-layout="narrow"]` the same explicit two-row rule (brand + actions on row 1 with `margin-left:auto` on `.mc-header-actions`, modes on row 2 with `flex-basis:100%`), or derive the row split from a container query on `.mc-header` instead of the root width.

### TB-2 (low) — three different control heights in the header action row
* **Element:** `.mc-status-pill` (28px, 11.5px text) next to `.mc-btn` (31px, 12px text).
* **Observed:** the pill's top/bottom edges are 1.5px inside the buttons' edges; the text sizes differ by 0.5px. The same 28px-vs-31px pair recurs in the game pane heads, the novel files toolbar and the AI veil.
* **Evidence:** `probe/topbar-image-empty__light__1280.json` (`statusPill` h=28, `btn` h=31), `probe/novel-workbench__light__1280.json` (`novelFilesToolbarChildren` 31/28/28/31); `shots/topbar-image-empty__light__1280__0.png`; `style.css:235-245` vs `250-264`.
* **Fix direction:** one shared control-height token (e.g. `--mc-control-h: 32px`) applied to `.mc-btn`, `.mc-status-pill`, `.mc-select-trigger`, `.mc-input`; keep `compact`/`mini` as explicit variants.

---

## 4. Media studio (image + video)

### MS-1 (high) — the works waterfall never fills its container
* **Element:** `.mc-grid` / `.mc-waterfall-column` / `.mc-tile`.
* **Observed:** columns are fixed at 260px. At 1280px the four columns end at x=1122 while the gallery head, composer and empty state end at x=1240 (118px gutter). At 520px the grid collapses to one 260px column in a 488px row (228px, 47% of the width, empty). At 1000px (medium layout, 960px row) it would be three columns = 808px.
* **Evidence:** `shots/media-image-works__light__1280__1.png`, `shots/media-narrow__light__520__1.png`, `shots/media-video-narrow__light__520__0.png`; `probe/media-image-works__light__1280.json` (tiles at x=40/314/588/862, w=260; `galleryHead` right=1240), `probe/media-narrow__light__520.json` (tile x=16, right=276, gallery right=504); `src/client/domain/works.ts:2-8`, `src/client/features/media/MediaStudio.tsx:1126-1129`, `style.css:741-748`.
* **Fix direction:** keep the column *count* from `waterfallColumnCount` but size the tracks with `minmax(0, 1fr)` inside a `max-width` per column (e.g. `repeat(n, minmax(0, 300px))` with `justify-content: space-between`, or `1fr` on narrow layouts), so the last column's right edge always matches the gallery head.

### MS-2 (high) — `.mc-btn.active` cannot be distinguished in the light theme
* **Element:** gallery status filters (全部/已完成/进行中/异常), the audio toggle (静音画面/开启配音).
* **Observed:** active, hovered and idle buttons all compute to `background rgb(255,255,255)`, `border rgba(0,0,0,0.1)`, `color rgb(15,17,21)`, no shadow; pixel samples on the screenshot are `(255,255,255)` for both 全部 (active) and 已完成 (idle). The same class is used by the game viewport switcher, the novel 阅读排版/写作编辑 toggle and the run panel's artifact choice (see NV-1).
* **Evidence:** `shots/media-image-works__light__1280__1.png`, `shots/media-image-works__dark__1280__1.png` (dark: active = `rgb(56,56,58)` vs idle `rgb(35,35,36)`), `shots/novel-workbench__light__1280__3.png`, `shots/game-projects__light__1280__1.png`; trusted-hover check `shots/hover-light-filter.png` + `interact.mjs` output; `style.css:121-122` (light `--mc-button-bg` and `--mc-button-bg-hover` are both `var(--dsw-alias-bg-layer-1, #ffffff)`), `style.css:265-269`, `style.css:285`; `MediaStudio.tsx:1091-1100`, `1015-1025`.
* **Fix direction:** give the light block a distinct `--mc-button-bg-hover` / `--mc-button-bg-active` (e.g. `var(--dsw-alias-interactive-bg-hover)` and `var(--dsw-alias-interactive-bg-active)`), and express `.mc-btn.active` with the active token plus `border-color: var(--mc-control-focus)` and `font-weight: 600` so it is not colour-only.

### MS-3 (medium) — the retry button inside the tile's query-error notice wraps to two lines
* **Element:** `.mc-tile-body > .mc-notice.warning` + its `.mc-btn.mini`.
* **Observed:** the notice is 234×57; the text span gets 157px and the "重试查询" button is squeezed to 42.6×39px, so its label breaks into "重试 / 查询" and the button is taller than the notice's other content.
* **Evidence:** `shots/media-image-works__light__1280__2.png` (bottom of column 3); `inspect.mjs` measurement (`noticeBtn` 42.6×39, `whiteSpace: normal`, `flexShrink: 1`); `MediaStudio.tsx:1193-1198`; `style.css:436-447` (`.mc-notice` is a flex row with no shrink guard) and `style.css:250-264` (`.mc-btn` sets no `white-space`).
* **Fix direction:** add `flex: 0 0 auto; white-space: nowrap` to `.mc-btn` (or to `.mc-notice > button`), and let the notice's text element take `flex: 1 1 auto; min-width: 0`.

### MS-4 (medium) — error / unknown / cancelled tiles read as empty cards
* **Element:** `.mc-tile-media.empty` + `.mc-tile-fallback` + `.mc-work-badge`.
* **Observed:** a failed tile shows a 160px-tall blank media area with the error message in `--mc-muted` grey; nothing distinguishes it from a cancelled or "待提交" tile except a 6px dot inside a 20×12 white pill that looks like an empty chip on the white media area. "已取消" also gets the red dot.
* **Evidence:** `shots/media-image-works__light__1280__1.png`, `shots/media-image-works__light__1280__2.png`, `shots/media-video-works__dark__1280__1.png`; `probe/media-image-works__light__1280.json` (`tileBadge` 20×12, `tileFallback` centred in a 160px box); `style.css:774`, `793-809`, `1324-1333`; `MediaStudio.tsx:1179-1190`.
* **Fix direction:** give the fallback a variant class (`error` / `unknown` / `cancelled`) with a tinted background (`--mc-danger` at 8% for errors), an icon and `--mc-text` colour, and render the status badge as a labelled chip ("失败" / "结果未知") instead of a bare dot.

### MS-5 (medium) — the 删除 action always wraps onto its own row
* **Element:** `.mc-tile-actions`.
* **Observed:** the card body is 236px wide; 设为参考 (64) + 再次编辑 (64) + 保存到本地 (75) + two 5px gaps = 213px, so 删除 (42px) never fits and always starts a second row. Every card is ~29px taller and ends with a lone red button.
* **Evidence:** `probe/media-image-works__light__1280.json` (`tileActionBtn` rects: row 1 y=-110.1, 删除 at y=-81.1); `shots/media-image-works__light__1280__2.png`, `shots/media-narrow__light__520__1.png`; `style.css:810-814`; `MediaStudio.tsx:1205-1233`.
* **Fix direction:** keep the primary actions on one row and move 删除 into the tile's badge corner or a `⋯` menu, or reduce `.mc-tile-actions` gap/padding so four buttons fit at 260px.

### MS-6 (medium) — three control heights in the composer bar, two in the gallery head
* **Element:** `.mc-composer-bar` children.
* **Observed:** selects 32px, "✦ AI 润色" (`.mc-btn`) 31px, "立即生成" (`.mc-send-circle`) 36px, all centre-aligned, so their top/bottom edges differ by 0.5px and 2.5px. The gallery head mixes a 32px search input with 31px filter buttons.
* **Evidence:** `probe/media-image-works__light__1280.json` (`composerBarChildren` 32/32/32/32/32/31/36; `galleryHeadChildren` input 32, buttons 31); `shots/media-image-works__light__1280__0.png`, `shots/media-video-works__light__1280__0.png`; `style.css:290-294`, `250-264`, `625-635`, `640-646`.
* **Fix direction:** shared `--mc-control-h` (32px) for select/input/button and `--mc-control-h-lg` (36px) for the send button, applied through one rule.

### MS-7 (medium) — the AI wait veil covers only the textarea and is inset from the input box
* **Element:** `.mc-ai-input` / `.mc-ai-veil`.
* **Observed:** the composer input box is 1164×207 (x=58…1222, y=145…352); the veil is 1142×111 (x=69…1211, y=232…343) — 11px inside the box on the left and right and 87px below its top edge — so it reads as a separate grey panel floating inside the input rather than an overlay. Inside the veil the status pill is 31px and its two buttons are 26px.
* **Evidence:** `shots/media-dispatch__dark__1280__1.png`, `shots/media-dispatch__light__1280__1.png`, `shots/media-banner-incomplete__light__1280__1.png`; `inspect.mjs` measurement; `style.css:581-615`; `MediaStudio.tsx:877-899`.
* **Fix direction:** move the veil to `.mc-composer-top` (or `.mc-composer-input`) so `inset: 0` matches the box, and reuse `--mc-control-h` for the pill and its buttons.

### MS-8 (low) — the idea chips are hard-clipped at the container edge
* **Element:** `.mc-ideas` / `.mc-idea`.
* **Observed:** chips are 340px wide in a non-wrapping scroller; at 1280px the fourth chip shows 84 of its 340px and chips 5–6 are invisible, cut exactly at the content edge with no fade or end padding.
* **Evidence:** `probe/media-image-works__light__1280.json` (`idea` 4 at x=1155.6…1495.6 vs `galleryHead` right=1240); `shots/topbar-image-empty__light__1280__0.png`, `shots/media-video-works__light__1280__0.png`; `style.css:668-684`, `1751-1752`.
* **Fix direction:** either let the row wrap (drop `flex-wrap: nowrap`) or add a right fade mask / `scroll-padding` so a partially visible chip reads as "more".

### MS-9 (low) — retry buttons inside notices come in three sizes
* **Element:** notices' action buttons.
* **Observed:** the catalog-failed notice uses a full `.mc-btn` (31px), the directory error and the state-error banner use `.mc-btn.compact` (26px), the tile query error uses `.mc-btn.mini` (20.5px).
* **Evidence:** `shots/media-catalog-failed__light__1280__0.png`, `shots/media-dir-picker-error__light__1280__0.png`, `shots/media-image-works__light__1280__2.png`; `MediaStudio.tsx:917` vs `1196`, `DirectoryPickerDialog.tsx:103`, `ConsoleShell.tsx:558`.
* **Fix direction:** one `.mc-notice > .mc-btn` rule (compact size) for all in-notice actions.

### MS-10 (low) — a catalog failure is labelled "未配置渠道"
* **Element:** the model trigger (`.mc-select-trigger--unknown`) next to the catalog-failed notice.
* **Observed:** when `models` fails, the composer shows a dashed "未配置渠道" trigger (and no reference slot) directly above a notice that says the catalogue could not be loaded — two contradictory statements about the same state.
* **Evidence:** `shots/media-catalog-failed__light__1280__0.png`; `MediaStudio.tsx:917`, `934-946`.
* **Fix direction:** drive the trigger's label from `catalogStatus` (loading / failed / not configured) instead of `noModels` alone.

### MS-11 (low) — video works have no type affordance in the gallery
* **Element:** `.mc-tile-media` for `kind: video`.
* **Observed:** a video tile is indistinguishable from an image tile until it is hovered (no play glyph, no 视频 badge), while the game asset picker badges every thumb 图片/视频.
* **Evidence:** `shots/media-video-works__light__1280__1.png`, `shots/media-video-works__dark__1280__1.png` vs `shots/game-create__light__1280__1.png`; `MediaStudio.tsx:1151-1190`.
* **Fix direction:** reuse `.mc-tile-badge` with the existing `kindVideo` label (or a play icon) on video tiles.

---

## 5. Dialogs (image picker, directory picker, work / game modals, confirmations)

### DL-1 (medium) — the directory picker is 880px wide, not the declared 680px
* **Element:** `.mc-directory-modal` vs `.mc-modal`.
* **Observed:** `.mc-directory-modal { width: min(680px, 96vw) }` is declared *before* `.mc-modal { width: min(880px, 100%) }`; with equal specificity the later rule wins, so the picker renders 880px (measured) in both the media and novel flows.
* **Evidence:** `shots/media-dir-picker__light__1280__0.png`, `shots/novel-create-picker__light__1280__0.png`; `probe/media-dir-picker__light__1280.json` (modal w=880); `style.css:971` vs `style.css:993-996`.
* **Fix direction:** move the width variants after the base `.mc-modal` rule (or use `:where(.mc-modal)` for the base) so the variants win.

### DL-2 (medium) — the directory picker's footer lives inside the scrolling body
* **Element:** `.mc-directory-modal .mc-modal-foot` (nested in `.mc-modal-body`).
* **Observed:** the footer's top border spans only the 842px content width (inset 18px from the modal edges) and the footer scrolls with the list; every other dialog has the footer as a direct child of `.mc-modal` with a full-width border.
* **Evidence:** `shots/media-dir-picker__light__1280__0.png`, `shots/media-dir-picker-error__light__1280__0.png`; `probe/media-dir-picker__light__1280.json` (`modalBody` x=201 w=878, `modalFoot` x=219 w=842); `DirectoryPickerDialog.tsx:100-147`.
* **Fix direction:** hoist `.mc-modal-foot` out of `.mc-modal-body` (body = crumbs + list + new-folder row) so the dialog shares one head/body/foot contract.

### DL-3 (medium) — the remove/clear confirmation uses the 880px default modal for one sentence
* **Element:** `RemoveWorksDialog` (`<Modal label=…>` without a width class).
* **Observed:** the dialog is 880×183; 取消 (x=219) and 确认移除 (x=987) sit 718px apart at opposite edges, and the single sentence occupies the left third.
* **Evidence:** `shots/media-clear-dialog__light__1280__0.png`, `shots/media-remove-dialog__light__1280__0.png`; `probe/media-clear-dialog__light__1280.json`; `MediaStudio.tsx:84-96`; `style.css:993-996`.
* **Fix direction:** add a `.mc-confirm-modal { width: min(480px, 96vw) }` class (the same one the session dialog effectively has at 560px) and use it for all confirmations.

### DL-4 (medium) — dialog footers use three different layouts for the same cancel/confirm pair
* **Element:** `.mc-modal-foot` across dialogs.
* **Observed:** (a) `justify-content: space-between` with 取消 at the far left (remove/clear dialogs); (b) an empty `<span/>` spacer with 取消 + confirm adjacent on the right (session dispatch, image picker, directory picker, cover settings); (c) a right-aligned `.mc-row` (novel library dialogs) or 取消 + spacer + two buttons (game create).
* **Evidence:** `shots/media-clear-dialog__light__1280__0.png`, `shots/media-dispatch__light__1280__0.png`, `shots/media-picker__light__1280__1.png`, `shots/novel-create__light__1280__0.png`, `shots/game-create__light__1280__0.png`; `MediaStudio.tsx:91-94`, `SessionDispatchDialog.tsx:88-101`, `ImagePickerDialog.tsx:287-302`, `novel-library.css:122-123`, `GameWorkbench.tsx:987-996`.
* **Fix direction:** one footer contract: `.mc-modal-foot { justify-content: flex-end; gap: 8px }` with an optional `.mc-modal-foot-note` pushed left by `margin-right: auto`.

### DL-5 (medium) — fixed-height lightboxes leave a ~90px void under short content
* **Element:** `.mc-work-modal` (work details, game details).
* **Observed:** the modal is 1120×846 (94vh) with a 784px body; a single landscape image plus its meta ends ~90px above the bottom edge, leaving an empty band.
* **Evidence:** `shots/media-lightbox__dark__1280__0.png`, `shots/game-details__dark__1280__0.png`; `probe/media-lightbox__dark__1280.json` (modal 1120×846, body 784); `style.css:1102-1106`, `1208-1212`.
* **Fix direction:** `height: auto; max-height: 94vh` with the body as the only scroller, or let the media area grow (`flex: 1 1 auto`) so it absorbs the extra height.

### DL-6 (medium) — `object-fit: contain` thumbnails are unframed in the light theme
* **Element:** `.mc-image-picker-thumb`, `.mc-project-cover`, `.mc-asset-thumb`.
* **Observed:** thumbs use `contain` on `--mc-media-bg` / `--mc-stage-bg`, which resolve to `#fff` in the light shell — the same white as the card — so portrait and square images float with white bands and no visible frame (see also TH-4).
* **Evidence:** `shots/media-picker__light__1280__1.png`, `shots/game-projects__light__1280__0.png`, `shots/game-create__light__1280__1.png`; `probe/media-image-works__light__1280.json` (`--mc-media-bg: rgb(255,255,255)`); `style.css:1166-1167`, `727-728`, `1239-1240`.
* **Fix direction:** give media wells a dedicated `--mc-media-well` token that is darker than the card in light (e.g. `var(--dsw-alias-bg-layer-2)` with a fallback of `#eef1f6`), or switch to `object-fit: cover` for fixed-ratio wells.

### DL-7 (low) — a failed directory listing shows an empty box and the raw endpoint path
* **Element:** `.mc-directory-list` + `.mc-notice.error`.
* **Observed:** the list keeps its 180px min-height and shows nothing; the error text reads `/api/mycreator · list_output_directory 失败…`, i.e. the internal endpoint is exposed to the user.
* **Evidence:** `shots/media-dir-picker-error__light__1280__0.png`; `DirectoryPickerDialog.tsx:114-123`; `src/client/api/host-client.ts:51`.
* **Fix direction:** render the directory-empty message in the failure state, and wrap transport errors with a user-facing message in `host-client.ts` (keep the URL in the console).

### DL-8 (low) — breadcrumb root reads "//" and hidden entries are listed like the rest
* **Element:** `.mc-directory-crumbs` / `.mc-directory-entry`.
* **Observed:** the root crumb is `/` and the separator is also `/`, so the row starts with `/ /`; `.DS_Store` is rendered at full opacity next to real folders.
* **Evidence:** `shots/novel-create-picker__light__1280__0.png`; `DirectoryPickerDialog.tsx:105-119`.
* **Fix direction:** skip the separator before the root crumb and add a muted style for `hidden` entries.

---

## 6. Inspiration mode

### IN-1 (medium) — the inspector's action grid leaves an empty cell
* **Element:** `.mc-insp-actions` (2 columns).
* **Observed:** when a case has no `sourceUrl`, the "查看原来源" link is replaced by an empty `<span/>`, so "复制 Prompt" sits alone in the left cell with a blank right half above the full-width 做同款.
* **Evidence:** `shots/insp-video-library__light__1280__0.png`; `InspirationView.tsx:864-891` (`: <span />` at line 882); `style.css:1483-1487`.
* **Fix direction:** let the copy button span both columns when there is no source link (`grid-column: 1 / -1` on a `.solo` modifier), or collapse to a single-column grid.

### IN-2 (medium) — the same action has two shapes, and inspector buttons are not pills
* **Element:** `.mc-insp-make` (card) vs `.mc-insp-actions button` (inspector).
* **Observed:** 做同款 is a 999px pill on cards and a 9px-radius rectangle in the inspector; 复制 Prompt / 查看原来源 are 34px rectangles while every other secondary button in the plugin is a pill.
* **Evidence:** `shots/insp-default__light__1280__0.png`, `shots/insp-default__dark__1280__1.png`; `style.css:1454`, `1484`, `1486`.
* **Fix direction:** reuse `.mc-btn` (pill, shared height) for the inspector actions and keep `.mc-insp-make` as the compact card variant of the same class.

### IN-3 (low) — error/empty states are 1200×260 boxes with one grey line and no recovery action
* **Element:** `.mc-insp-empty` (+ `.error`).
* **Observed:** the catalog error is a full-width dashed box whose only signal is a red border (the text stays `--mc-muted`); the no-results state offers no "clear filters" button, although the media gallery's empty state does.
* **Evidence:** `shots/insp-error__light__1280__0.png`, `shots/insp-library-error__light__1280__0.png`, `shots/insp-empty-search__light__1280__0.png`, `shots/insp-favorites-empty__light__1280__0.png`; `style.css:1491-1493`; `InspirationView.tsx:690-691`, `904-910`.
* **Fix direction:** share the `.mc-empty` pattern (title + hint + action), cap the width (e.g. `max-width: 560px; margin: 0 auto`), and give the error variant `--mc-danger` text.

### IN-4 (low) — mixed icon system
* **Element:** search glyph `⌕`, star `☆`, source tabs (text), mode pills (SVG).
* **Observed:** the search icon is a 12px Unicode glyph in muted colour (barely visible) while the select popover uses an SVG magnifier; the star is a text glyph; the mode pills are SVG icons.
* **Evidence:** `shots/insp-default__light__1280__0.png` (search field), `shots/media-picker__light__1280__1.png` (popover search); `InspirationView.tsx:639`, `741`; `JimengSelect.tsx:426-429`; `Icons.tsx:14-29`.
* **Fix direction:** one icon component (the existing SVG set) with a `size` prop, used for search, star and media-type glyphs.

### IN-5 (low) — video cases have no affordance beyond a 10.5px meta line
* **Element:** `.mc-insp-card` for `type: video`.
* **Observed:** video cards look exactly like image cards; the only cue is "视频·场景故事" in the 10.5px meta row.
* **Evidence:** `shots/insp-video-library__light__1280__0.png`; `InspirationView.tsx:753-754`.
* **Fix direction:** add a small play glyph badge (reuse `.mc-tile-badge`) on `type === 'video'` cards.

### IN-6 (low) — chip counts are 10px at 75% opacity; a no-match search washes the whole row out
* **Element:** `.mc-insp-chip` / `.mc-insp-chip em`.
* **Observed:** counts are 10px and 0.75 opacity of the muted colour; with zero results every chip is disabled at 40% opacity, so the row reads as a grey smear.
* **Evidence:** `shots/insp-empty-search__light__1280__0.png`, `shots/insp-default__light__1280__0.png`; `style.css:1426-1430`.
* **Fix direction:** bump the count to 11px with `--mc-muted` at full opacity, and hide (not disable) zero-count chips when a search is active.

---

## 7. Game workbench

### GM-1 (high) — the asset-picker checkbox is painted under the thumbnail
* **Element:** `.mc-asset-option input[type=checkbox]` + `.mc-asset-thumb`.
* **Observed:** the checkbox is absolutely positioned at `top:14px; right:14px` (20×20), but the thumb that follows it in the DOM is `position: relative`, so it paints on top; `document.elementFromPoint` at the checkbox centre returns the thumbnail `<img>`. The card can still be clicked (label), but the selection affordance is invisible.
* **Evidence:** `shots/game-create__light__1280__0.png`, `shots/game-create__light__1280__1.png`, `/tmp/mc-audit/crop-asset-card.png`; `inspect.mjs` (`topAtInputCenter: IMG`, input 345.5,187 20×20, thumb 148,181 223.5×139.7); `GameWorkbench.tsx:967-979`; `style.css:1223-1240`.
* **Fix direction:** give the input `z-index: 1` (or move it after the thumb in the DOM) and keep it inside the thumb's top-right corner with a contrasting chip background.

### GM-2 (medium) — the 玩法需求 textarea has no border and is white-on-white in the light theme
* **Element:** `.mc-textarea.mc-game-prompt` inside `.mc-ai-input`.
* **Observed:** computed `border: 0px none`, `background: rgb(255,255,255)` on a dialog whose body is also white — the field is only identifiable by its text and the resize handle.
* **Evidence:** `shots/game-create__light__1280__0.png`, `/tmp/mc-audit/crop-game-prompt.png`; `inspect.mjs` (`gamePrompt` border/background); `GameWorkbench.tsx:939-950`; `style.css:559-571`, `1217`.
* **Fix direction:** reuse the composer's input treatment (`.mc-composer-top.mc-composer-input` border + focus ring) or give `.mc-game-prompt` `border: 1px solid var(--mc-input-border)`.

### GM-3 (medium) — the workspace bar is one 1024px input next to a 74px select
* **Element:** `.mc-workspace-bar`.
* **Observed:** the path input takes `flex: 1 1 260px` and grows to 1024px, while the workspace `JimengSelect` shrinks to its content (74px) even though it is given `width={260}` (that prop only sizes the popover).
* **Evidence:** `shots/game-projects__light__1280__0.png`, `shots/game-empty__light__1280__0.png`; `probe/game-projects__light__1280.json` (`workspaceBarChildren`: select 73.9, input 1024.1, button 86); `style.css:1304-1307`, `289-306`; `ConsoleShell.tsx:622-631`.
* **Fix direction:** cap the path input (`flex: 1 1 260px; max-width: 520px`) and give the select trigger an explicit width in this bar (`.mc-workspace-bar .mc-select-trigger { width: 220px }`).

### GM-4 (medium) — two primary buttons in one toolbar; the empty state repeats the toolbar CTA
* **Element:** `.mc-workbench-bar` and the empty state.
* **Observed:** "+ 新建小游戏项目" and "构建试玩" are both `.mc-btn.primary` 260px apart in the same bar; with no projects, the empty card shows a third identical primary button ~40px below the first.
* **Evidence:** `shots/game-projects__light__1280__0.png`, `shots/game-empty__light__1280__0.png`; `probe/game-projects__light__1280.json` (both `mc-btn primary`); `GameWorkbench.tsx:586-592`, `632-639`.
* **Fix direction:** keep 新建 as the only primary in the bar (构建试玩 becomes `.mc-btn` or an icon+label), and drop the toolbar button when the empty state is visible (or vice versa).

### GM-5 (low) — English FILE/MISSING in slot thumbs, duplicated by Chinese below; uppercased group labels
* **Element:** `.mc-slot-thumb.missing`, `.mc-slot-state`, `.mc-group-head`.
* **Observed:** a missing slot prints "MISSING" in the thumb and "缺失" underneath; the tracking group label is uppercased to "追踪（STATE.JSON 与派生视图）".
* **Evidence:** `shots/game-projects__light__1280__1.png`; `GameWorkbench.tsx:762-772`; `src/client/i18n.ts:498-500`; `style.css:902-912`.
* **Fix direction:** drop the in-thumb text (keep the checkerboard) or use the Chinese labels in both places; remove `text-transform: uppercase` from group heads that contain CJK.

### GM-6 (low) — the 游戏 badge is invisible on white letterbox areas in the light theme
* **Element:** `.mc-project-cover .mc-tile-badge` (and `.mc-work-badge` on tiles).
* **Observed:** `--mc-badge-bg` is `#fff` in the light shell, so a white pill with a 10%-black border on a white cover area is nearly invisible (same for the status dot pill on tiles without media).
* **Evidence:** `shots/game-projects__light__1280__0.png`, `shots/media-image-works__light__1280__1.png`; `probe/…` (`--mc-badge-bg: rgb(255,255,255)`); `style.css:727-728`, `793-805`.
* **Fix direction:** use a scrim-backed badge (`background: rgba(15,23,42,0.55); color: #fff`) for badges that sit on media, independent of the theme.

### GM-7 (low) — pills and buttons of three heights share the pane heads
* **Element:** `.mc-pane-head` rows.
* **Observed:** the telemetry pill and build pill are 28px, the viewport buttons (`.mc-btn.compact`) 26px and other pane-head buttons 31px.
* **Evidence:** `probe/game-projects__light__1280.json` (`statusPill` h=28 at y=317.1; viewport buttons h=26 at y=318.1); `shots/game-projects__light__1280__1.png`; `style.css:235-245`, `1311`.
* **Fix direction:** shared `--mc-control-h` (see TB-2) with a `compact` variant that pills also use.

---

## 8. Novel mode

### NV-1 (high) — the selected manuscript cannot be seen in the run panel (light theme)
* **Element:** `.mc-novel-artifact-choice` buttons (采用 draft.md / 采用 revision.md).
* **Observed:** the chosen artifact is marked only with `.mc-btn.active`, which is invisible in the light theme (see MS-2), so the author cannot tell which manuscript will be committed; the same applies to 阅读排版 / 写作编辑 in the file viewer.
* **Evidence:** `shots/novel-run-revision__light__1280__0.png`, `shots/novel-workbench__light__1280__3.png`; `NovelRunPanel.tsx:406-423`; `NovelWorkbench.tsx:604-619`; `style.css:285`, `121-122`.
* **Fix direction:** as MS-2, plus a check glyph or `aria-pressed` styling that does not rely on colour alone for this decision.

### NV-2 (high) — warning colour falls back to `currentColor` because the token has no fallback
* **Element:** `.mc-status-badge.awaiting_commit`, `.mc-novel-finding.major`, `.mc-finding-severity.major`, `.mc-novel-stage.waiting .mc-novel-stage-state`.
* **Observed:** the installed DSH theme defines no `--dsw-alias-state-warning-*` token. These four rules use `var(--dsw-alias-state-warning-primary)` **without** a fallback, so the declarations are invalid at computed-value time and `color`/`border-color` fall back to `currentColor`: "等待作者裁决" renders as a black badge, the 重要 severity pill and the R-002 card border are black, and the waiting stage state is bold black — while `.mc-notice.warning`, which has the `#f59e0b` fallback, renders amber in the same view.
* **Evidence:** `shots/novel-run-awaiting__light__1280__0.png`, `shots/novel-run-awaiting__light__1280__1.png`; `/tmp/mc-audit/design-platform.css` (no `state-warning` alias); `style.css:1620`, `1635`, `1685`, `1697` vs `449`.
* **Fix direction:** add a `--mc-warning` token on `.mc-root` (`var(--dsw-alias-state-warning-primary, #f59e0b)`, darker in light) and use it in all four rules plus `.mc-notice.warning` and `.mc-banner`.

### NV-3 (medium) — the reader prints the chapter title twice, with inverted hierarchy
* **Element:** `.mc-novel-library-reader-page > h2` + the chapter's own `h1`.
* **Observed:** the page heading reads "第 1 章 · 第1章 雪夜渡口" (20px) and the file's own H1 "第1章 雪夜渡口" (22px, with a rule) sits directly below it. The page heading is smaller than the content heading, and the option label in the chapter select repeats "第 1 章" twice for the same reason.
* **Evidence:** `shots/novel-reader__light__1280__0.png`; `NovelLibraryReader.tsx:86-89`, `125-127`; `novel-library.css:204-211`; `style.css:941`.
* **Fix direction:** drop the page heading when the first block of the chapter is an `h1` (or strip a leading `# ` title from the rendered content), and make the option label `第 N 章 · <title without the 第N章 prefix>`.

### NV-4 (medium) — the create dialog's 书名 input is 158px wide in a 580px dialog
* **Element:** `.mc-novel-library-field` (grid, `justify-items: start`) + `.mc-input.wide`.
* **Observed:** the input measures 158×32 inside a 542px field; the same form on the template page stretches to 542px because `.mc-novel-create-inline .mc-input { width: 100% }` applies there.
* **Evidence:** `shots/novel-create__light__1280__0.png`, `shots/novel-template-launch__light__1280__0.png`; `inspect.mjs` (input 158×32, field 542, `justify-items: start`); `novel-library.css:124`, `159`; `style.css:1395`; `NovelCreateForm.tsx:148-152`.
* **Fix direction:** `.mc-novel-library-field .mc-input { width: 100%; box-sizing: border-box }` (or `justify-items: stretch` with the button kept at `justify-self: start`).

### NV-5 (medium) — cover settings: stacked layout with a large void, and an unstyled native file input
* **Element:** `.mc-novel-library-cover-settings` + `input[type=file]`.
* **Observed:** the 160×237 preview sits alone on its row with ~380px of empty space to its right because the 542px row cannot fit the controls beside it; the file input is the browser default (computed `border: 0px none`, `border-radius: 0px`, `font-size: 13.33px`, 253×25).
* **Evidence:** `shots/novel-cover-settings__light__1280__0.png`; `inspect.mjs` (preview 369,288 160×237; field 369,541 541×75; file input 253×25); `novel-library.css:179-182`; `NovelCoverSettings.tsx:124-147`.
* **Fix direction:** widen the dialog to ~680px (or lay the preview and controls out as a 2-column grid), and replace the native input with a `.mc-btn` that triggers a hidden input.

### NV-6 (medium) — the detail heading shows the browser's default focus ring after keyboard navigation
* **Element:** `.mc-novel-detail-head h1[tabindex="-1"]`.
* **Observed:** the heading is focused programmatically when a work opens. With a real mouse click the computed outline is `none`; after keyboard activation it is `outline: auto 1px rgb(0,95,204)`, i.e. Chrome's default blue ring around the book title, because the plugin only styles `button:focus-visible`.
* **Evidence:** `shots/focus-keyboard-novel-head.png`, `shots/focus-mouse-novel-head.png` (trusted input via `interact.mjs`), `shots/novel-workbench__light__1280__0.png` (synthetic click shows the same ring); `ConsoleShell.tsx:289-291`, `709`; `style.css:1280-1294`.
* **Fix direction:** add a focus style for the heading (e.g. `h1:focus-visible { outline: 2px solid var(--mc-control-focus); outline-offset: 4px; border-radius: 4px }`) or focus a visually quiet element instead.

### NV-7 (low) — the same cover is framed 4:3 on the shelf and 3:4 in the settings preview
* **Element:** `.mc-novel-library-cover` (shelf) vs `.mc-novel-library-preview .mc-novel-library-cover`.
* **Observed:** a 3:4 cover is letterboxed on the shelf but fills the preview, so the author previews a different crop from the one the shelf shows.
* **Evidence:** `shots/novel-library__light__1280__0.png`, `shots/novel-cover-settings__light__1280__0.png`; `novel-library.css:72-83`, `181`.
* **Fix direction:** one cover aspect token (3:4) used by both, or `object-fit: cover` on the shelf.

### NV-8 (low) — the quick-generate empty state names a button that is not there
* **Element:** `.mc-empty` in the run panel for template works.
* **Observed:** the text says "可直接点击上方的「生成首章」" while the button above reads "生成下一章（第 4 章）".
* **Evidence:** `shots/novel-quick__light__1280__0.png`; `NovelRunPanel.tsx:529`; `src/client/i18n.ts:709`; `NovelQuickGenerate.tsx:167-170`.
* **Fix direction:** pass the actual button label into the empty-state string (or drop the quoted label).

### NV-9 (low) — library errors expose the internal endpoint path
* **Element:** `.mc-novel-library-card-notice`.
* **Observed:** "/api/mycreator · novel_library_list 失败（…）" is shown to the author (same root cause as DL-7).
* **Evidence:** `shots/novel-library-error__light__1280__0.png`; `NovelLibrary.tsx:196-202`; `api/host-client.ts:51`.
* **Fix direction:** as DL-7.

### NV-10 (low) — heading sizes are not a scale
* **Element:** `h1` / `h2` across screens.
* **Observed:** shelf `h1` 30px, media hero 28px (18px compact), detail `h1` 20px, template/section `h2` 16px, gallery `h2` 15.5px, run-card `h2` 14px / `h3` 13.5px, inspiration inspector `h2` 14px.
* **Evidence:** `shots/novel-library__light__1280__0.png`, `shots/novel-workbench__light__1280__0.png`, `shots/media-image-works__light__1280__0.png`, `shots/insp-default__light__1280__0.png`; `novel-library.css:1-6`; `style.css:463-473`, `740`, `1535`, `1595`, `1467`.
* **Fix direction:** a small type-scale token set (`--mc-font-h1/-h2/-h3`, `--mc-font-body`, `--mc-font-meta`) used by all headings.

### NV-11 (low) — at 520px the shelf packs three 155px cards
* **Element:** `.mc-novel-library-grid` (≤640px media query).
* **Observed:** cards are 154.7px wide; titles clamp after ~8 characters, the unavailable card's warning wraps to four lines and its 重试 button sits between the text and the actions.
* **Evidence:** `shots/novel-narrow-library__light__520__0.png`; `probe/novel-narrow-library__light__520.json`; `novel-library.css:291-294`.
* **Fix direction:** two columns at ≤640px (`minmax(min(100%, 200px), 1fr)`), or one column below 480px.

### NV-12 (low) — the chapter card's index column is invisible in the light theme
* **Element:** `.mc-novel-card-index` (`--mc-surface-2`) on `.mc-project-card.novel` (`--mc-surface`).
* **Observed:** both resolve to white, so "01" floats in the card with no column separation unless the card is selected.
* **Evidence:** `shots/novel-workbench__light__1280__0.png` vs `shots/novel-run-awaiting__dark__1280__2.png`; `style.css:734-736`; `probe/…` (`--mc-surface-2: rgb(255,255,255)`).
* **Fix direction:** use the same media-well token as DL-6 for the index column.

---

## 9. Themes and tokens (cross-cutting)

### TH-1 (high) — primary CTA labels are below 4.5:1 in both themes
* **Element:** `.mc-btn.primary`, `.mc-send-circle`, `.mc-insp-actions .primary`.
* **Observed:** `--mc-action-green` resolves to the shell's success colour `#22c55e` and `--mc-action-blue` to `#0369a1`, so the gradient is `rgb(34,197,94) → rgb(3,105,161)` with `#ffffff` text. Sampling the rendered gradient above the glyphs gives 2.49:1 at the left end, 3.32:1 mid and 4.42:1 at the right end — the centred label sits in the 3.0–3.7:1 band (12px/700 and 13px/700 text need 4.5:1). Identical in light and dark.
* **Evidence:** `shots/topbar-image-empty__light__1280__0.png`, `shots/topbar-image-empty__dark__1280__0.png` (sampled with `contrast.py`), `shots/media-dispatch__light__1280__0.png`, `shots/insp-default__light__1280__0.png`, `shots/game-projects__light__1280__0.png`; `probe/*.json` (`--mc-action-green`, `--mc-action-blue`, `--mc-on-accent`); `style.css:16-19`, `272-284`, `640-665`, `1486`.
* **Fix direction:** either darken the green end for light (e.g. `--mc-action-green: #0d9b76` in the light block) or use `--mc-on-accent` = a dark ink on the bright end; a single `--mc-cta-bg` / `--mc-cta-text` pair keeps the fix in one place.

### TH-2 (high) — mint/success text is 2.28:1 on white in the light theme
* **Element:** anything coloured with `--mc-mint` on a light surface.
* **Observed:** `--mc-mint` resolves to `#22c55e` in both themes; sampled text pixels are `rgb(37,198,96)`. On white that is 2.28:1 (8.0:1 on the dark background, so dark is fine). Affected: pipeline stage "完成", "已构建，可试玩", chapter "3200 字", preflight "可用 (1.49.1)", slot sizes, "修订已处理", reader `h2` headings, active popover items, the hero gradient's right end.
* **Evidence:** `shots/novel-run-awaiting__light__1280__0.png`, `shots/game-projects__light__1280__0.png`, `shots/novel-workbench__light__1280__0.png`, `shots/novel-template-launch__light__1280__0.png`; `probe/*.json` (`--mc-mint: rgb(34, 197, 94)`); `style.css:16`, `733`, `942`, `1044`, `1344`, `1618`, `1636`, `1702`.
* **Fix direction:** split the token: `--mc-mint` (fills/icons, may stay the shell success colour) and `--mc-success-text` (text; light fallback `#0b7a5c`, dark `#5ef2c0`) and use the latter wherever the colour is applied to text.

### TH-3 (medium) — the 浅色/深色 override does not change anything
* **Element:** `.mc-root[data-mc-scheme="light"|"dark"]`.
* **Observed:** with a light shell and plugin appearance 深色 the workbench renders light; with a dark shell and 浅色 it renders dark. Every token in the light block is `var(--dsw-alias-*, fallback)`, so the shell's aliases win in both directions; only `--mc-ai-veil` and `color-scheme` differ.
* **Evidence:** `shots/override-dark-on-light-shell__light__1280__0.png` (identical to `shots/topbar-image-empty__light__1280__0.png`), `shots/override-light-on-dark-shell__dark__1280__0.png` (identical to `shots/topbar-image-empty__dark__1280__0.png`); `style.css:88-142`; `src/client/app/useConsoleTheme.ts:136-151`.
* **Fix direction:** when `data-mc-scheme` is set, the block must not defer to shell aliases — define the palette with literal values (or scope the alias lookups to `:not([data-mc-scheme])`).

### TH-4 (medium) — in the light shell every surface token is the same white
* **Element:** `--mc-surface`, `--mc-surface-2`, `--mc-popover-bg`, `--mc-glass`, `--mc-glass-strong`, `--mc-input-bg`, `--mc-button-bg`, `--mc-media-bg`, `--mc-stage-bg`, `--mc-editor-bg`.
* **Observed:** all resolve to `rgb(255,255,255)` (the shell's `bg-layer-1/2/3` are all white), so nested surfaces are white-on-white and only 10%-black borders separate them: the success banner on the page, the prompt box in the inspector, the blockquote and table header in the reader, slot cards and the stage inside panes, thumbnails (DL-6), the chapter index column (NV-12).
* **Evidence:** `probe/*__light__1280.json` (token dump); `shots/media-banner-success__light__1280__1.png`, `shots/insp-default__light__1280__0.png`, `shots/novel-workbench__light__1280__3.png`, `shots/game-projects__light__1280__1.png`; `style.css:91-135`, `429`, `945`, `1757-1759`, `882-900`.
* **Fix direction:** keep the alias chain but add a light-only differentiation step (e.g. `--mc-surface-2: color-mix(in srgb, var(--mc-surface) 92%, var(--mc-text))`), or map `--mc-surface-2` to `bg-layer-3`/`--dsw-alias-bg-multi-select` which is tinted in the light shell.

### TH-5 (medium) — in the dark shell secondary text is almost as loud as primary text
* **Element:** `--mc-muted` (hints, descriptions, meta, placeholders).
* **Observed:** dark `--mc-muted` is `rgb(207,211,214)` against `--mc-text` `rgb(249,250,251)` — a 1.43:1 step; in light the same pair (`#61666b` vs `#0f1115`) gives 3.3:1. Hints and card descriptions therefore read as body copy in dark.
* **Evidence:** `probe/*__dark__1280.json`; `shots/topbar-image-empty__dark__1280__0.png`, `shots/insp-default__dark__1280__0.png`, `shots/novel-workbench__dark__1280__3.png`; `style.css:9-10`, `98-99`.
* **Fix direction:** in the dark block map `--mc-muted` to `var(--dsw-alias-label-tertiary, #8d9bb0)` (or a `color-mix` of the secondary label with the background) so the hierarchy matches light.

### TH-6 (low) — the radius scale is not a scale
* **Element:** small surfaces across the plugin.
* **Observed:** 8px literals (popover search and items, file buttons, iframe), 9px token `--mc-radius-sm` (inspiration action buttons/tags, logo, finding-waiver input), 10px (slot card), 12px `--mc-radius-md` (reference slot, stage wrap, game prompt, directory list), 11px/6px/4px one-offs; the same `.mc-input` is a pill everywhere except the finding waiver, where it is 9px.
* **Evidence:** `shots/media-picker__light__1280__1.png` (8px popover items), `shots/insp-default__light__1280__0.png` (9px inspector buttons), `shots/novel-run-awaiting__light__1280__0.png` (9px waiver input), `shots/media-image-works__light__1280__0.png` (12px reference slot); `style.css:35-39`, `339`, `398`, `509`, `883-884`, `920`, `1217`, `1718`.
* **Fix direction:** collapse to the four existing tokens and replace the 8px/10px/11px/6px/4px literals with `--mc-radius-sm`/`--mc-radius-md`; decide whether inputs are pills everywhere (and drop the waiver override).

### TH-7 (low) — half-pixel font sizes blur at 1×
* **Element:** all `font-size` declarations.
* **Observed:** 10.5px (17 uses), 11.5px (19), 12.5px (11), 13.5px (3), 14.5px (4), 15.5px (1) — at 1× device pixel ratio these land on half pixels and render with uneven stem weights.
* **Evidence:** `style.css` (10.5px at 363, 377, 731, 1178, 1317, 1438, 1451, 1452, 1457, 1471, 1481, 1494, 1614, 1622, 1672, 1692, 1746; 11.5px at 243, 316, 676, 706, 1137, 1143, 1241, 1302, 1316, 1342, 1413, 1422, 1433, 1478, 1484, 1489, 1525, 1669, 1687; 12.5px at 214, 403, 610, 863, 948, 1272, 1335, 1651, 1715, 1731, 1757; 13.5px at 168, 705, 1594; 14.5px at 174, 569, 938, 943; 15.5px at 740).
* **Fix direction:** round to whole pixels (11/12/13/14) and express them as type-scale tokens (see NV-10).

### TH-8 (low) — brand colours hard-coded outside the token chain
* **Element:** `.mc-logo`, `.mc-dot.ok`, `.mc-banner`.
* **Observed:** the logo's background, border and shadow are literal mint/sky rgba while its glyph uses `--mc-mint` (`#22c55e`), so the mark is mint-on-green; the status dot pairs a `#22c55e` fill with a mint glow; the layout banner uses a literal amber background.
* **Evidence:** `shots/topbar-image-empty__light__1280__0.png`, `shots/topbar-image-empty__dark__1280__0.png`; `style.css:177-188`, `246-248`, `424-429`.
* **Fix direction:** derive these from `--mc-mint` / `--mc-accent` / `--mc-warning` (with `color-mix` for the tints) so they follow the theme.

### TH-9 (low) — `.mc-btn` has no hover feedback in the light theme
* **Element:** `.mc-btn:hover:not(:disabled)`.
* **Observed:** with a trusted mouse hover the computed background, border and colour of the hovered button are identical to the idle one (all white / `rgba(0,0,0,0.1)` / `#0f1115`); only `.mc-btn.primary` changes (`filter: brightness(1.06)`). Mode pills and inspiration chips do show a hover tint.
* **Evidence:** `shots/hover-light-filter.png`, `shots/hover-light-header.png`, `interact.mjs` output; `style.css:121-122`, `265-269`, `279-284`.
* **Fix direction:** same token fix as MS-2 (`--mc-button-bg-hover` must differ from `--mc-button-bg` in light).

---

## 10. Chat tool cards

### TC-1 (medium) — failed tool calls look exactly like successful ones
* **Element:** `.mc-tool-row` for `isError` / `meta.ok === false`.
* **Observed:** "生成失败", "Web 控制台未连接" and "MyCreator 项目操作失败：…" render in the same neutral chip as success rows; there is no error colour, icon or border change.
* **Evidence:** `shots/tool-views__light__1280__0.png`, `shots/tool-views__dark__1280__0.png`; `ToolViews.tsx:50-53`, `72-75`; `tool-views.css:2-15`.
* **Fix direction:** add a `.mc-tool-row--error` variant (`border-color: var(--dsw-alias-state-error-primary)`, error glyph) and apply it when `isError`/`ok === false`.

### TC-2 (low) — the glyph set mixes thin and solid characters
* **Element:** `✦` (open/close), `◈` (image), `▶` (video), `⌘` (project).
* **Observed:** at the same 12px the four glyphs have visibly different weights and optical sizes (thin star vs solid triangle vs heavy command symbol).
* **Evidence:** `shots/tool-views__light__1280__0.png`; `ToolViews.tsx:36`, `58`, `79`.
* **Fix direction:** one inline SVG icon set with a shared stroke width and 14px box.

### TC-3 (low) — in the light theme the card's fill equals the chat background
* **Element:** `.mc-tool-row`.
* **Observed:** the card's background (`--dsw-alias-bg-layer-1`) and the chat background (`--dsw-alias-bg-base`) are both `#fff` in the light shell, so the card is only a 10%-black hairline; in dark it is a filled chip (`#232324` on `#151517`).
* **Evidence:** `shots/tool-views__light__1280__0.png` vs `shots/tool-views__dark__1280__0.png`; `probe/tool-views__light__1280.json` (row bg `rgb(255,255,255)`, border `rgba(0,0,0,0.1)`); `tool-views.css:10-11`.
* **Fix direction:** use `--dsw-alias-interactive-bg-hover` (or `bg-multi-select`) for the fill so it is tinted in both themes.

---

## 11. Screenshot index

All files are under `/tmp/mc-audit/shots/`, named `<scene>__<scheme>__<width>__<segment>.png`.

| Scene | Files |
| --- | --- |
| Top bar | `topbar-image-empty__{light,dark}__1280__0`, `topbar-unconfigured__light__1280__0`, `topbar-game-bar__{light,dark}__1280__0`, `topbar-narrow__light__{520,460}__0`, `override-dark-on-light-shell__light__1280__0`, `override-light-on-dark-shell__dark__1280__0` |
| Media | `media-image-works__{light,dark}__1280__{0,1,2}`, `media-video-works__{light,dark}__1280__{0,1}`, `media-picker__{light,dark}__1280__{0,1,2}`, `media-picker-empty__light__1280__0`, `media-lightbox__{light,dark}__1280__0`, `media-dir-picker__light__1280__0`, `media-dir-picker-error__light__1280__0`, `media-remove-dialog__light__1280__0`, `media-clear-dialog__light__1280__0`, `media-catalog-failed__light__1280__0`, `media-toast__light__1280__0`, `media-narrow__light__520__{0,1}`, `media-video-narrow__light__520__0` |
| Dispatch / veil / banners | `media-dispatch__{light,dark}__1280__{0,1}`, `media-banner-success__light__1280__{0,1}`, `media-banner-incomplete__light__1280__{0,1}` |
| Inspiration | `insp-default__{light,dark}__1280__{0,1,2}`, `insp-lightbox__light__1280__0`, `insp-empty-search__light__1280__0`, `insp-favorites-empty__light__1280__0`, `insp-error__light__1280__0`, `insp-library-error__light__1280__0`, `insp-video-library__light__1280__0`, `insp-narrow__light__520__{0,1}` |
| Game | `game-empty__{light,dark}__1280__0`, `game-noworkspace__light__1280__0`, `game-projects__{light,dark}__1280__{0,1}`, `game-details__{light,dark}__1280__0`, `game-create__{light,dark}__1280__{0,1}`, `game-narrow__light__520__{0,1}` |
| Novel | `novel-library__{light,dark}__1280__{0,1}`, `novel-library-error__light__1280__0`, `novel-library-empty__light__1280__0`, `novel-create__{light,dark}__1280__0`, `novel-create-picker__light__1280__0`, `novel-reader__{light,dark}__1280__0`, `novel-cover-settings__{light,dark}__1280__0`, `novel-delete__light__1280__0`, `novel-template-launch__{light,dark}__1280__{0,1}`, `novel-template-choose__light__1280__0`, `novel-workbench__{light,dark}__1280__{0,1,2,3}`, `novel-run-awaiting__{light,dark}__1280__{0,1,2}`, `novel-run-revision__light__1280__{0,1}`, `novel-run-running__light__1280__0`, `novel-run-failed__light__1280__0`, `novel-run-history__light__1280__0`, `novel-quick__{light,dark}__1280__{0,1}`, `novel-narrow-library__light__520__0`, `novel-narrow-workbench__light__520__{0,1}` |
| Tool cards | `tool-views__{light,dark}__1280__0` |
| Interaction / crops | `hover-light-filter.png`, `hover-light-header.png`, `focus-mouse-novel-head.png`, `focus-keyboard-novel-head.png`, `/tmp/mc-audit/crop-asset-card.png`, `/tmp/mc-audit/crop-game-prompt.png`, `/tmp/mc-audit/crop-novel-head.png` |

Supporting files: `run.log` (log of the full 79-run pass; `run-summary.json` only covers the last partial re-run), `probe/*.json` (79 measurement dumps), `audit.mjs` / `scenes.mjs` / `harness.js` / `server.mjs` / `inspect.mjs` / `interact.mjs` / `contrast.py` / `make-assets.py`, `design-platform.css` (theme reference).

Screens captured but not individually discussed because nothing stood out: `game-noworkspace`, `novel-delete`, `novel-library-empty`, `novel-template-choose`, `novel-run-history`, `insp-favorites-empty`, `insp-library-error`, `media-remove-dialog`, `topbar-unconfigured` (beyond MS-10 / DL-3), `media-video-narrow`.
