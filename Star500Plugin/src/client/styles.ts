export const CURATED_CSS = `
.s500-panel-host {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  --s500-bg: var(--dsw-alias-bg-base, #ffffff);
  --s500-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --s500-surface-2: var(--dsw-alias-bg-layer-2, #f5f6f8);
  --s500-text: var(--dsw-alias-label-primary, #1f2328);
  --s500-text-2: var(--dsw-alias-label-secondary, #57606a);
  --s500-text-3: var(--dsw-alias-label-tertiary, #8b949e);
  --s500-border: var(--dsw-alias-border-l2, rgba(31, 35, 40, 0.12));
  --s500-accent: var(--dsw-alias-brand-primary, #4d6bfe);
  --s500-star: #e3a008;
  --s500-gutter: clamp(12px, 3vw, 28px);
  background: var(--s500-bg);
  color: var(--s500-text);
  font-size: 13px;
  line-height: 1.5;
}
.s500-panel-header {
  padding: 16px var(--s500-gutter) 0;
}
.s500-panel-header .s500-market-tabs { margin-bottom: 0; }
.s500-market-page:not([hidden]) {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}
.s500-root {
  box-sizing: border-box;
  flex: 1 1 auto;
  min-height: 0;
  overflow: auto;
  overflow-anchor: none;
  scrollbar-gutter: stable;
  scroll-padding-top: var(--s500-scroll-padding, 72px);
  padding: 12px var(--s500-gutter) 32px;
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
.s500-subtitle {
  margin: 0 0 8px;
  color: var(--s500-text-2);
  font-size: 12px;
  overflow-wrap: anywhere;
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
  border-width: 1px;
  border-style: solid;
  border-color: var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  border-radius: 10px;
  padding: 9px 14px;
  font: inherit;
  outline: none;
}
.s500-panel-host .s500-search:focus {
  border-color: var(--s500-accent);
  outline: none;
  box-shadow: none;
}
@media (forced-colors: active) {
  .s500-panel-host .s500-search:focus { border-color: Highlight; }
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
.s500-back:focus-visible, .s500-view-switch button:focus-visible,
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
.s500-grid[data-view='card'] .s500-tag {
  border-width: 1px;
  border-style: solid;
  border-color: var(--dsw-alias-border-l1, var(--s500-border));
  background: transparent;
  overflow-wrap: anywhere;
}
.s500-repo-root .s500-name {
  white-space: normal;
  overflow-wrap: anywhere;
}
.s500-repo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}
.s500-repo-tags .s500-tag, .s500-modal-repo { overflow-wrap: anywhere; }
.s500-skill-count {
  font-size: 12px;
  color: var(--s500-text-2);
  font-variant-numeric: tabular-nums;
}
.s500-tag-filter { margin: 4px 0 12px; }
.s500-tag-filter > .s500-filter-options { margin-bottom: 0; }
.s500-tag-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
}
.s500-tag-trigger[aria-expanded='true'] {
  border-color: var(--s500-accent);
  color: var(--s500-accent);
}
.s500-tag-picker {
  margin-top: 8px;
  padding: 12px;
  border: 1px solid var(--s500-border);
  border-radius: 8px;
  background: var(--s500-surface);
}
.s500-tag-search { width: min(100%, 24rem); margin-bottom: 8px; }
.s500-tag-picker .s500-filter-options { margin-bottom: 8px; }
.s500-page-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.s500-repo-root .s500-count { color: var(--s500-text-2); }
.s500-page-controls button:disabled { opacity: 0.55; cursor: default; }
.s500-page-range { font-variant-numeric: tabular-nums; }
.s500-repo-pagination { margin: 8px 0 12px; }
.s500-grid + .s500-repo-pagination { margin: 12px 0 0; }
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
@media (prefers-reduced-motion: reduce) {
  .s500-card { transition: none; }
}
`;
