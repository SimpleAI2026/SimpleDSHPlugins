export const CURATED_CSS = `
.s500-panel-host {
  height: 100%;
  min-height: 0;
  display: flex;
  flex-direction: column;
  --s500-space-1: 4px;
  --s500-space-2: 8px;
  --s500-space-3: 12px;
  --s500-space-4: 16px;
  --s500-space-5: 20px;
  --s500-space-6: 24px;
  --s500-space-8: 32px;
  --s500-radius-sm: 8px;
  --s500-radius-md: 12px;
  --s500-radius-lg: 16px;
  --s500-radius-pill: 999px;
  --s500-text-xs: 12px;
  --s500-text-sm: 13px;
  --s500-text-md: 15px;
  --s500-text-lg: 16px;
  --s500-text-title: 24px;
  --s500-bg: var(--dsw-alias-bg-base, #ffffff);
  --s500-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --s500-surface-2: var(--dsw-alias-bg-layer-2, #f4f5f7);
  --s500-text: var(--dsw-alias-label-primary, #1f2328);
  --s500-text-2: var(--dsw-alias-label-secondary, #57606a);
  --s500-text-3: var(--dsw-alias-label-secondary, #68707d);
  --s500-border: var(--dsw-alias-border-l2, rgba(31, 35, 40, 0.12));
  --s500-border-strong: var(--dsw-alias-border-l1, rgba(31, 35, 40, 0.2));
  --s500-accent: var(--dsw-alias-brand-primary, #3d55d9);
  --s500-accent-strong: #344cc9;
  --s500-accent-soft: #eef1ff;
  --s500-action-bg: #3d55d9;
  --s500-action-hover: #2f46bd;
  --s500-on-action: #ffffff;
  --s500-star: #9a5a00;
  --s500-success: var(--dsw-alias-state-success-primary, #177a3e);
  --s500-error: var(--dsw-alias-state-error-primary, #c92a35);
  --s500-shadow-card: 0 1px 2px rgba(31, 35, 40, 0.04), 0 8px 24px rgba(31, 35, 40, 0.06);
  --s500-shadow-toolbar: 0 8px 20px rgba(31, 35, 40, 0.06);
  --s500-shadow-modal: 0 24px 64px rgba(0, 0, 0, 0.28), 0 2px 8px rgba(0, 0, 0, 0.16);
  --s500-dur-fast: 150ms;
  --s500-ease-out: cubic-bezier(0.2, 0.8, 0.2, 1);
  --s500-gutter: clamp(12px, 3vw, 28px);
  background: var(--s500-bg);
  color: var(--s500-text);
  font-size: var(--s500-text-sm);
  line-height: 1.5;
  color-scheme: light;
}
body[data-ds-dark-theme] .s500-panel-host {
  --s500-accent-strong: #a9b8ff;
  --s500-accent-soft: color-mix(in srgb, var(--s500-accent) 18%, var(--s500-surface));
  --s500-star: #f4c95d;
  --s500-success: var(--dsw-alias-state-success-primary, #57c785);
  --s500-error: var(--dsw-alias-state-error-primary, #ff7b86);
  color-scheme: dark;
}
.s500-panel-host,
.s500-panel-host *,
.s500-panel-host *::before,
.s500-panel-host *::after {
  box-sizing: border-box;
}
.s500-panel-host button,
.s500-panel-host input {
  font: inherit;
}
.s500-panel-host button {
  -webkit-tap-highlight-color: transparent;
}
.s500-panel-host ::selection {
  background: color-mix(in srgb, var(--s500-accent) 24%, transparent);
  color: var(--s500-text);
}
.s500-panel-header {
  flex: none;
  padding: var(--s500-space-4) var(--s500-gutter) 0;
  background: var(--s500-bg);
}
.s500-panel-header .s500-market-tabs {
  margin-bottom: 0;
}
.s500-market-page:not([hidden]) {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
}
.s500-root {
  flex: 1 1 auto;
  min-height: 0;
  min-width: 0;
  overflow: auto;
  overflow-anchor: none;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: var(--s500-border-strong) transparent;
  scroll-padding-top: var(--s500-scroll-padding, 72px);
  padding: var(--s500-space-3) var(--s500-gutter) var(--s500-space-8);
  background: var(--s500-bg);
  color: var(--s500-text);
  font-size: var(--s500-text-sm);
  line-height: 1.5;
}
.s500-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--s500-space-4);
  margin-bottom: var(--s500-space-3);
}
.s500-title {
  margin: 0;
  font-size: var(--s500-text-title);
  font-weight: 650;
  line-height: 1.25;
  letter-spacing: -0.02em;
  text-wrap: balance;
}
.s500-subtitle {
  margin: 0 0 var(--s500-space-3);
  color: var(--s500-text-2);
  font-size: var(--s500-text-xs);
  line-height: 1.6;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.s500-back,
.s500-clear-filter,
.s500-install-copy,
.s500-install-confirm,
.s500-install-cancel {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: var(--s500-space-2);
  border: 1px solid var(--s500-border-strong);
  background: var(--s500-surface);
  color: var(--s500-text);
  border-radius: var(--s500-radius-sm);
  font-size: var(--s500-text-xs);
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--s500-dur-fast) var(--s500-ease-out), border-color var(--s500-dur-fast) var(--s500-ease-out), color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-back {
  flex: none;
  min-height: 36px;
  padding: var(--s500-space-2) var(--s500-space-3);
}
.s500-back:hover,
.s500-clear-filter:hover,
.s500-install-copy:hover,
.s500-install-cancel:hover {
  background: var(--s500-surface-2);
  border-color: var(--s500-accent-strong);
}
.s500-back:active,
.s500-clear-filter:active,
.s500-install-copy:active,
.s500-install-cancel:active {
  background: var(--s500-accent-soft);
}
.s500-back svg {
  flex: none;
}
.s500-toolbar {
  position: sticky;
  top: 0;
  z-index: 4;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2);
  padding: var(--s500-space-2) 0;
  margin: 0 0 var(--s500-space-2);
  border-bottom: 1px solid var(--s500-border);
  background: var(--s500-bg);
}
.s500-search {
  flex: 1 1 9rem;
  min-width: 0;
  min-height: 40px;
  border-width: 1px;
  border-style: solid;
  border-color: var(--s500-border-strong);
  background: var(--s500-surface);
  color: var(--s500-text);
  caret-color: var(--s500-accent-strong);
  border-radius: var(--s500-radius-sm);
  padding: var(--s500-space-2) var(--s500-space-3);
  font: inherit;
  outline: none;
  transition: border-color var(--s500-dur-fast) var(--s500-ease-out), background-color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-search::placeholder {
  color: var(--s500-text-2);
  opacity: 1;
}
.s500-search:hover {
  border-color: color-mix(in srgb, var(--s500-accent-strong) 50%, var(--s500-border-strong));
}
.s500-panel-host .s500-search:focus {
  border-color: var(--s500-accent-strong);
  outline: none;
  box-shadow: none;
}
.s500-view-switch {
  display: inline-flex;
  align-items: center;
  gap: var(--s500-space-1);
  max-width: 100%;
  padding: var(--s500-space-1);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface-2);
}
.s500-view-switch button {
  position: relative;
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--s500-radius-sm);
  background: transparent;
  color: var(--s500-text-2);
  cursor: pointer;
  transition: background-color var(--s500-dur-fast) var(--s500-ease-out), border-color var(--s500-dur-fast) var(--s500-ease-out), color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-view-switch button:hover {
  background: var(--s500-surface);
  color: var(--s500-text);
}
.s500-view-switch button[aria-pressed='true'] {
  border-color: var(--s500-border-strong);
  color: var(--s500-accent-strong);
  background: var(--s500-surface);
  box-shadow: 0 1px 2px rgba(31, 35, 40, 0.06);
}
.s500-view-switch:not([data-tip-dismissed]) button:is(:hover, :focus-visible)::after {
  content: attr(data-tooltip);
  position: absolute;
  inset-block-start: calc(100% + var(--s500-space-2));
  inset-inline-end: 0;
  z-index: 8;
  padding: var(--s500-space-1) var(--s500-space-2);
  border: 1px solid var(--s500-border-strong);
  border-radius: var(--s500-radius-sm);
  background: var(--s500-surface);
  color: var(--s500-text);
  box-shadow: var(--s500-shadow-card);
  font-size: var(--s500-text-xs);
  font-weight: 400;
  white-space: nowrap;
  pointer-events: none;
}
.s500-panel-host button:focus-visible,
.s500-panel-host a:focus-visible,
.s500-card:focus-visible {
  outline-width: 2px;
  outline-style: solid;
  outline-color: var(--s500-accent-strong);
  outline-offset: 2px;
}
.s500-filter-tabs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-1) var(--s500-space-4);
  border-bottom: 1px solid var(--s500-border);
  margin: 0 0 var(--s500-space-3);
}
.s500-filter-tabs button {
  position: relative;
  min-height: 36px;
  margin-bottom: -1px;
  padding: var(--s500-space-2) var(--s500-space-1);
  border: 0;
  border-bottom: 2px solid transparent;
  color: var(--s500-text-2);
  background: transparent;
  font: inherit;
  font-weight: 500;
  cursor: pointer;
}
.s500-filter-tabs button:hover {
  color: var(--s500-text);
}
.s500-filter-tabs button[aria-selected='true'] {
  border-bottom-color: var(--s500-accent-strong);
  color: var(--s500-text);
  font-weight: 650;
}
.s500-market-tabs button {
  min-height: 40px;
  font-size: var(--s500-text-md);
}
.s500-filter-options,
.s500-results-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2);
}
.s500-filter-options {
  margin-bottom: var(--s500-space-3);
}
.s500-results-summary {
  margin-bottom: var(--s500-space-3);
  padding-top: var(--s500-space-1);
}
.s500-filter-note {
  margin: 0 0 var(--s500-space-2);
  color: var(--s500-text-2);
  font-size: var(--s500-text-xs);
}
.s500-chip {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  max-width: 100%;
  min-height: 32px;
  padding: var(--s500-space-1) var(--s500-space-3);
  border: 1px solid var(--s500-border-strong);
  background: var(--s500-surface);
  color: var(--s500-text-2);
  border-radius: var(--s500-radius-pill);
  font: inherit;
  font-size: var(--s500-text-xs);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
  cursor: pointer;
  transition: background-color var(--s500-dur-fast) var(--s500-ease-out), border-color var(--s500-dur-fast) var(--s500-ease-out), color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-chip:hover {
  background: var(--s500-surface-2);
  color: var(--s500-text);
  border-color: color-mix(in srgb, var(--s500-accent-strong) 45%, var(--s500-border-strong));
}
.s500-chip[aria-pressed='true'] {
  border-color: var(--s500-accent-strong);
  color: var(--s500-accent-strong);
  background: var(--s500-accent-soft);
  font-weight: 600;
}
.s500-count {
  color: var(--s500-text-3);
  font-size: var(--s500-text-xs);
  font-variant-numeric: tabular-nums;
}
.s500-count:focus {
  outline: none;
}
.s500-count:focus-visible {
  outline-width: 2px;
  outline-style: solid;
  outline-color: var(--s500-accent-strong);
  outline-offset: 4px;
  border-radius: var(--s500-radius-sm);
}
.s500-clear-filter {
  min-height: 32px;
  max-width: 100%;
  padding: var(--s500-space-1) var(--s500-space-3);
  overflow-wrap: anywhere;
}
.s500-clear-filter:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.s500-clear-filter:disabled:hover {
  background: var(--s500-surface);
  border-color: var(--s500-border-strong);
  color: var(--s500-text);
}
.s500-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s500-space-3);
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
.s500-grid[data-view='list'] {
  gap: var(--s500-space-2);
}
.s500-grid[data-view='list'] > .s500-card {
  padding: var(--s500-space-3) var(--s500-space-4);
  gap: var(--s500-space-2);
}
.s500-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-width: 0;
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface);
  padding: var(--s500-space-4);
  cursor: pointer;
  transition: border-color var(--s500-dur-fast) var(--s500-ease-out), box-shadow var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-card:hover {
  border-color: color-mix(in srgb, var(--s500-accent-strong) 36%, var(--s500-border));
  box-shadow: var(--s500-shadow-card);
}
.s500-card-head {
  display: flex;
  align-items: flex-start;
  gap: var(--s500-space-2);
  min-width: 0;
}
.s500-rank {
  flex: none;
  min-width: 2.5rem;
  text-align: center;
  font-variant-numeric: tabular-nums;
  font-weight: 650;
  font-size: var(--s500-text-xs);
  line-height: 1.5;
  color: var(--s500-accent-strong);
  background: var(--s500-accent-soft);
  border-radius: var(--s500-radius-sm);
  padding: 2px var(--s500-space-2);
}
.s500-name {
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  font-size: var(--s500-text-md);
  font-weight: 650;
  line-height: 1.4;
  letter-spacing: -0.01em;
  white-space: normal;
  overflow-wrap: break-word;
}
.s500-grid[data-view='list'] .s500-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  overflow-wrap: normal;
}
.s500-stars {
  flex: none;
  color: var(--s500-text-2);
  font-size: var(--s500-text-xs);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.s500-stars span {
  color: var(--s500-star);
}
.s500-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-1) var(--s500-space-2);
}
.s500-purposes {
  display: flex;
  flex-wrap: wrap;
  gap: 2px var(--s500-space-2);
  align-items: center;
  min-width: 0;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-purposes > span + span::before {
  content: '·';
  margin-right: var(--s500-space-2);
  color: var(--s500-text-3);
}
.s500-tag {
  font-size: var(--s500-text-xs);
  line-height: 1.4;
  color: var(--s500-text-2);
  border-color: transparent;
  background: var(--s500-surface-2);
  border-radius: var(--s500-radius-sm);
  padding: 2px var(--s500-space-2);
}
.s500-grid[data-view='card'] .s500-tag {
  border-width: 1px;
  border-style: solid;
  border-color: var(--dsw-alias-border-l1, var(--s500-border));
  background: transparent;
  overflow-wrap: anywhere;
}
.s500-repo-tags {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s500-space-1);
  min-width: 0;
}
.s500-repo-tags .s500-tag,
.s500-modal-repo {
  overflow-wrap: anywhere;
}
.s500-skill-count {
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
  font-variant-numeric: tabular-nums;
}
.s500-tag-filter {
  margin: var(--s500-space-1) 0 var(--s500-space-3);
}
.s500-tag-filter > .s500-filter-options {
  margin-bottom: 0;
}
.s500-tag-trigger {
  display: inline-flex;
  align-items: center;
  gap: var(--s500-space-1);
}
.s500-tag-trigger[aria-expanded='true'] {
  border-color: var(--s500-accent-strong);
  color: var(--s500-accent-strong);
}
.s500-tag-picker {
  margin-top: var(--s500-space-2);
  padding: var(--s500-space-3);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface);
}
.s500-tag-search {
  width: min(100%, 24rem);
  margin-bottom: var(--s500-space-2);
}
.s500-tag-picker .s500-filter-options {
  margin-bottom: var(--s500-space-2);
}
.s500-page-controls {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2);
}
.s500-page-range {
  font-variant-numeric: tabular-nums;
}
.s500-repo-pagination {
  margin: var(--s500-space-2) 0 var(--s500-space-3);
}
.s500-grid + .s500-repo-pagination {
  margin: var(--s500-space-3) 0 0;
}
.s500-desc {
  margin: 0;
  color: var(--s500-text-2);
  min-width: 0;
  line-height: 1.6;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s500-grid[data-view='list'] .s500-desc {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.s500-card-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--s500-space-2);
}
.s500-grid[data-view='list'] .s500-card-actions {
  gap: var(--s500-space-2);
}
.s500-panel-host .s500-card-action-btn {
  flex: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 2px var(--s500-space-2);
  border-width: 1px;
  border-style: solid;
  border-radius: var(--s500-radius-sm);
  font-family: inherit;
  font-size: var(--s500-text-xs);
  font-weight: 500;
  line-height: 1.4;
  white-space: nowrap;
  cursor: pointer;
  transition: background-color var(--s500-dur-fast) var(--s500-ease-out), border-color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-prompt-copy {
  border-color: var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
}
.s500-prompt-copy:hover {
  background: var(--s500-surface-2);
  border-color: var(--s500-accent-strong);
}
.s500-prompt-copy:disabled,
.s500-skill-prompt-install:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.s500-skill-prompt-install {
  border-color: var(--s500-accent-strong);
  background: var(--s500-accent-soft);
  color: var(--s500-accent-strong);
}
.s500-skill-prompt-install:hover {
  background: color-mix(in srgb, var(--s500-accent) 16%, var(--s500-surface));
}
.s500-prompt-feedback {
  padding: var(--s500-space-3);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-sm);
  background: var(--s500-surface-2);
  font-size: var(--s500-text-xs);
  cursor: default;
}
.s500-prompt-text {
  display: block;
  margin-top: var(--s500-space-2);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--s500-text-xs);
  line-height: 1.5;
  color: var(--s500-text);
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  user-select: all;
}
.s500-install {
  border-color: var(--s500-action-bg);
  background: var(--s500-action-bg);
  color: var(--s500-on-action);
}
.s500-install:hover {
  border-color: var(--s500-action-hover);
  background: var(--s500-action-hover);
}
.s500-install:active {
  background: var(--s500-accent-strong);
  border-color: var(--s500-accent-strong);
}
.s500-install:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}
.s500-install.is-installed {
  border-color: var(--s500-accent-strong);
  background: var(--s500-accent-soft);
  color: var(--s500-accent-strong);
}
.s500-install.is-installed:hover {
  border-color: var(--s500-accent-strong);
  background: color-mix(in srgb, var(--s500-accent) 16%, var(--s500-surface));
}
.s500-install-panel {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-2);
  padding: var(--s500-space-3);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-sm);
  background: var(--s500-surface-2);
  font-size: var(--s500-text-xs);
  cursor: default;
}
.s500-install-msg {
  margin: 0;
  color: var(--s500-text-2);
  line-height: 1.55;
  overflow-wrap: anywhere;
}
.s500-install-msg.is-ok {
  color: var(--s500-success);
  font-weight: 500;
}
.s500-install-msg.is-error {
  color: var(--s500-error);
}
.s500-install-msg.is-status {
  color: var(--s500-text);
}
.s500-install-cmds {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-2);
}
.s500-install-cmds li {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: var(--s500-space-2);
}
.s500-install-cmds code,
.s500-install-msg code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--s500-text-xs);
  line-height: 1.5;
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
  gap: var(--s500-space-2);
}
.s500-install-confirm,
.s500-install-cancel,
.s500-install-copy {
  min-height: 32px;
  padding: var(--s500-space-1) var(--s500-space-3);
}
.s500-install-confirm {
  border-color: var(--s500-accent-strong);
  background: var(--s500-accent-soft);
  color: var(--s500-accent-strong);
}
.s500-install-confirm:hover {
  border-color: var(--s500-accent-strong);
  background: color-mix(in srgb, var(--s500-accent) 16%, var(--s500-surface));
}
.s500-copy-error {
  flex: 1 0 100%;
  color: var(--s500-error);
  font-size: var(--s500-text-xs);
  line-height: 1.45;
}
.s500-card-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--s500-space-3);
  margin-top: auto;
  padding-top: var(--s500-space-3);
  border-top: 1px solid var(--s500-border);
}
.s500-grid[data-view='list'] .s500-card-foot {
  padding-top: 0;
  border-top-color: transparent;
}
.s500-link {
  display: inline-flex;
  align-items: center;
  gap: var(--s500-space-1);
  min-width: 0;
  color: var(--s500-accent-strong);
  font-size: var(--s500-text-xs);
  font-weight: 500;
  text-decoration: none;
  text-underline-offset: 3px;
  overflow-wrap: anywhere;
}
.s500-link svg {
  flex: none;
}
.s500-link:hover {
  text-decoration: underline;
}
.s500-empty {
  margin-top: var(--s500-space-3);
  padding: var(--s500-space-8) var(--s500-space-6);
  border: 1px dashed var(--s500-border-strong);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface);
  text-align: center;
  color: var(--s500-text-2);
}
.s500-empty p {
  margin: 0 0 var(--s500-space-4);
}
.s500-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--s500-space-6);
  background: rgba(0, 0, 0, 0.48);
  overscroll-behavior: contain;
}
.s500-modal {
  display: flex;
  flex-direction: column;
  width: min(680px, 100%);
  max-height: min(84vh, 760px);
  border: 1px solid var(--s500-border-strong);
  border-radius: var(--s500-radius-lg);
  background: var(--s500-surface);
  color: var(--s500-text);
  box-shadow: var(--s500-shadow-modal);
  overflow: hidden;
  cursor: default;
}
.s500-modal-head {
  display: flex;
  align-items: flex-start;
  gap: var(--s500-space-3);
  padding: var(--s500-space-4) var(--s500-space-5);
  border-bottom: 1px solid var(--s500-border);
}
.s500-modal-title {
  margin: 0;
  flex: 1 1 auto;
  min-width: 0;
  font-size: var(--s500-text-lg);
  font-weight: 650;
  line-height: 1.4;
  overflow-wrap: anywhere;
}
.s500-modal-close {
  flex: none;
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-sm);
  background: var(--s500-surface);
  color: var(--s500-text-2);
  cursor: pointer;
}
.s500-modal-close:hover {
  background: var(--s500-surface-2);
  color: var(--s500-text);
  border-color: var(--s500-border-strong);
}
.s500-modal-body {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-4);
  padding: var(--s500-space-5);
  overflow: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: var(--s500-border-strong) transparent;
}
.s500-modal-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-3);
}
.s500-modal-section {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-2);
  min-width: 0;
}
.s500-modal-label {
  margin: 0;
  font-size: var(--s500-text-xs);
  font-weight: 600;
  color: var(--s500-text-2);
}
.s500-modal-desc {
  margin: 0;
  color: var(--s500-text);
  line-height: 1.65;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.s500-modal-fields {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s500-space-3) var(--s500-space-4);
  margin: 0;
  padding: var(--s500-space-4);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface-2);
}
.s500-modal-fields > div {
  min-width: 0;
}
.s500-modal-field-wide {
  grid-column: 1 / -1;
}
.s500-modal-fields dt {
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-modal-fields dd {
  margin: var(--s500-space-1) 0 0;
  color: var(--s500-text);
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.s500-modal-fields code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: var(--s500-text-xs);
  user-select: all;
}
.s500-modal .s500-install-cmds {
  padding: var(--s500-space-3);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface-2);
}
@media (max-width: 520px) {
  .s500-panel-header {
    padding-top: var(--s500-space-3);
  }
  .s500-title {
    font-size: var(--s500-text-lg);
  }
  .s500-modal-backdrop {
    padding: var(--s500-space-3);
  }
  .s500-modal-head,
  .s500-modal-body {
    padding: var(--s500-space-4);
  }
  .s500-modal-fields {
    grid-template-columns: 1fr;
  }
}
@media (pointer: coarse) {
  .s500-panel-host button {
    min-width: 44px;
    min-height: 44px;
  }
  .s500-panel-host .s500-search {
    min-height: 44px;
  }
  .s500-view-switch button,
  .s500-modal-close {
    width: 44px;
    height: 44px;
    min-width: 44px;
    min-height: 44px;
  }
  .s500-chip,
  .s500-card-action-btn,
  .s500-prompt-copy,
  .s500-skill-prompt-install,
  .s500-install,
  .s500-install-confirm,
  .s500-install-cancel,
  .s500-install-copy,
  .s500-clear-filter {
    min-height: 44px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .s500-panel-host .s500-card,
  .s500-panel-host .s500-search,
  .s500-panel-host .s500-model-select,
  .s500-panel-host .s500-select-chevron,
  .s500-panel-host button {
    transition: none;
  }
}
@media (forced-colors: active) {
  .s500-panel-host .s500-search:focus,
  .s500-panel-host button:focus-visible,
  .s500-panel-host a:focus-visible,
  .s500-card:focus-visible {
    outline-width: 2px;
    outline-style: solid;
    outline-color: Highlight;
    outline-offset: 2px;
    border-color: Highlight;
  }
  .s500-chip[aria-pressed='true'],
  .s500-filter-tabs button[aria-selected='true'],
  .s500-view-switch button[aria-pressed='true'] {
    border-color: Highlight;
  }
}
.s500-models-root {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-4);
}
.s500-models-head {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-1);
}
.s500-models-heading {
  margin: 0;
  font-size: var(--s500-text-lg);
  font-weight: 650;
  line-height: 1.3;
  color: var(--s500-text);
}
.s500-model-sources,
.s500-model-domains {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s500-space-2);
}
.s500-chip-count {
  margin-left: var(--s500-space-1);
  font-size: var(--s500-text-xs);
  opacity: 0.78;
  font-variant-numeric: tabular-nums;
}
.s500-source-chip[data-status='excluded'] {
  opacity: 0.8;
}
.s500-model-controls {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-3);
  padding: var(--s500-space-3);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface);
}
.s500-model-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2);
}
.s500-model-label {
  flex: none;
  font-size: var(--s500-text-xs);
  font-weight: 600;
  color: var(--s500-text-2);
}
.s500-select-control {
  position: relative;
  display: inline-flex;
  align-items: center;
  min-width: 0;
  max-width: 100%;
}
.s500-model-select {
  appearance: none;
  -webkit-appearance: none;
  flex: 0 1 auto;
  min-width: 0;
  max-width: 100%;
  height: 32px;
  min-height: 32px;
  padding: 0 30px 0 10px;
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-sm);
  background-color: var(--s500-surface);
  color: var(--s500-text);
  font: inherit;
  font-size: var(--s500-text-sm);
  font-weight: 500;
  line-height: 1.5;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  transition: border-color var(--s500-dur-fast) var(--s500-ease-out), background-color var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-select-chevron {
  position: absolute;
  right: 9px;
  top: 50%;
  width: 14px;
  height: 14px;
  transform: translateY(-50%);
  color: var(--s500-text-2);
  pointer-events: none;
  transition: color var(--s500-dur-fast) var(--s500-ease-out), transform var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-select-control:hover > .s500-model-select:not(:disabled) {
  border-color: var(--s500-aa-primary, var(--s500-accent));
}
.s500-select-control:hover > .s500-model-select:not(:disabled) ~ .s500-select-chevron {
  color: var(--s500-aa-primary, var(--s500-accent));
}
.s500-model-select:focus-visible {
  outline: 2px solid var(--s500-aa-primary, var(--s500-accent));
  outline-offset: 2px;
  border-color: var(--s500-aa-primary, var(--s500-accent));
}
.s500-model-select:disabled {
  cursor: not-allowed;
}
.s500-select-control:has(> .s500-model-select:disabled) {
  opacity: 0.5;
}
.s500-select-control > .s500-model-select:open {
  border-color: var(--s500-aa-primary, var(--s500-accent));
}
.s500-select-control:has(> .s500-model-select:open) > .s500-select-chevron {
  color: var(--s500-aa-primary, var(--s500-accent));
  transform: translateY(-50%) rotate(180deg);
}
.s500-model-select option {
  background-color: var(--s500-surface);
  color: var(--s500-text);
}
.s500-model-search {
  flex: 1 1 200px;
  min-width: 0;
}
.s500-model-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--s500-space-3);
}
.s500-stat-card {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-1);
  padding: var(--s500-space-3) var(--s500-space-4);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface);
  box-shadow: var(--s500-shadow-card);
  min-width: 0;
}
.s500-stat-label {
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-stat-value {
  font-size: var(--s500-text-md);
  font-weight: 650;
  color: var(--s500-text);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.s500-stat-sub {
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.s500-model-charts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--s500-space-4);
  min-width: 0;
}
.s500-model-aux-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--s500-space-4);
  min-width: 0;
}
.s500-chart-card {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-3);
  padding: var(--s500-space-4);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-md);
  background: var(--s500-surface);
  box-shadow: var(--s500-shadow-card);
  min-width: 0;
}
.s500-chart-card-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--s500-space-2);
  min-width: 0;
}
.s500-chart-title {
  margin: 0;
  font-size: var(--s500-text-md);
  font-weight: 650;
  color: var(--s500-text);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2);
}
.s500-chart-sub {
  margin: var(--s500-space-1) 0 0;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.s500-direction-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px var(--s500-space-2);
  border-radius: var(--s500-radius-pill);
  background: var(--s500-accent-soft);
  color: var(--s500-accent-strong);
  font-size: var(--s500-text-xs);
  font-weight: 600;
}
.s500-limit-toggle {
  display: inline-flex;
  gap: var(--s500-space-1);
  flex: none;
}
.s500-chart-canvas {
  width: 100%;
  min-width: 0;
  overflow: hidden;
}
.s500-chart-fallback {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 140px;
  padding: var(--s500-space-4);
  border: 1px dashed var(--s500-border-strong);
  border-radius: var(--s500-radius-sm);
  background: var(--s500-surface-2);
  color: var(--s500-text-2);
  font-size: var(--s500-text-sm);
}
.s500-model-attribution {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2) var(--s500-space-3);
  padding-top: var(--s500-space-2);
  border-top: 1px solid var(--s500-border);
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
  font-variant-numeric: tabular-nums;
}
.s500-model-note-badge {
  display: inline-flex;
  align-items: center;
  padding: 1px var(--s500-space-2);
  border: 1px solid var(--s500-border);
  border-radius: var(--s500-radius-pill);
  background: var(--s500-surface-2);
  color: var(--s500-text-2);
}
.s500-model-table-wrap {
  width: 100%;
  max-width: 100%;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
}
.s500-model-table {
  width: 100%;
  border-collapse: collapse;
  font-size: var(--s500-text-xs);
  font-variant-numeric: tabular-nums;
}
.s500-model-table th,
.s500-model-table td {
  padding: var(--s500-space-2) var(--s500-space-3);
  border-bottom: 1px solid var(--s500-border);
  text-align: left;
  vertical-align: top;
}
.s500-model-table th {
  font-weight: 600;
  color: var(--s500-text-2);
  background: var(--s500-surface-2);
  white-space: nowrap;
}
.s500-td-num {
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}
.s500-model-name-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--s500-accent-strong);
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  overflow-wrap: anywhere;
}
.s500-model-name-btn:hover {
  text-decoration: underline;
}
.s500-model-name-btn:focus-visible {
  outline: 2px solid var(--s500-accent);
  outline-offset: 2px;
  border-radius: 4px;
}
.s500-model-notice {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--s500-space-2);
  text-align: center;
}
.s500-model-notice-title {
  margin: 0;
  font-size: var(--s500-text-md);
  font-weight: 650;
  color: var(--s500-text);
}
.s500-model-notice-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--s500-space-3);
  margin-top: var(--s500-space-2);
}
.s500-hf-index-summary {
  cursor: pointer;
  font-size: var(--s500-text-md);
  font-weight: 650;
  color: var(--s500-text);
}
.s500-hf-index-note {
  margin-top: 0;
}
@media (max-width: 860px) {
  .s500-model-charts-grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .s500-model-stats {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (pointer: coarse) {
  .s500-model-select {
    height: 44px;
    min-height: 44px;
  }
}


/* Artificial Analysis 实测配色语义层（融合 Star500 --s500-* 壳层） */
.s500-panel-host {
  --s500-aa-primary: #8842fd;
  --s500-aa-primary-deep: #6c1bfd;
  --s500-aa-primary-soft: rgba(136, 66, 253, 0.11);
  --s500-aa-open-weights: #0089f4;
  --s500-aa-open-soft: rgba(0, 137, 244, 0.12);
  --s500-aa-series-3: #004c43;
  --s500-aa-series-4: #ff7734;
  --s500-aa-series-5: #cc785c;
  --s500-aa-grid: #e7e7e7;
}
:is([data-theme="dark"], .dark) .s500-panel-host {
  --s500-aa-primary: #c394ff;
  --s500-aa-primary-deep: #8842fd;
  --s500-aa-primary-soft: rgba(195, 148, 255, 0.18);
  --s500-aa-open-weights: #4fb5ff;
  --s500-aa-open-soft: rgba(79, 181, 255, 0.18);
  --s500-aa-series-3: #0fd9d2;
  --s500-aa-series-4: #ff8f57;
  --s500-aa-series-5: #e676fd;
  --s500-aa-grid: rgba(255, 255, 255, 0.1);
}
.s500-ml-root {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-4);
  min-width: 0;
  max-width: 100%;
}
.s500-ml-banner {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-3);
  padding: var(--s500-space-4);
}
.s500-ml-banner-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--s500-space-3);
}
.s500-ml-banner-title {
  margin: 0;
  font-size: var(--s500-text-lg);
  font-weight: 700;
  color: var(--s500-text);
}
.s500-ml-banner-sub {
  margin: 4px 0 0;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-source-pills {
  display: flex;
  flex-wrap: wrap;
  gap: var(--s500-space-2);
}
.s500-ml-source-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px;
  border-radius: var(--s500-radius-pill);
  border: 1px solid var(--s500-border);
  background: var(--s500-surface-2);
  font-size: var(--s500-text-xs);
  color: var(--s500-text);
}
.s500-ml-source-pill.is-muted {
  color: var(--s500-text-2);
  opacity: 0.78;
}
.s500-ml-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}
.s500-ml-dot-aa, .s500-ml-dot-aa_time { background: var(--s500-aa-primary); }
.s500-ml-dot-aa_ttft { background: var(--s500-aa-series-5); }
.s500-ml-dot-lmarena { background: var(--s500-aa-open-weights); }
.s500-ml-dot-github { background: var(--s500-aa-series-3); }
.s500-ml-dot-openrouter { background: var(--s500-aa-series-4); }
.s500-ml-notice-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-2);
  padding: var(--s500-space-2) var(--s500-space-3);
  border-radius: var(--s500-radius-sm);
  background: var(--s500-aa-primary-soft);
  font-size: var(--s500-text-xs);
  color: var(--s500-text);
}
.s500-ml-mode-badge {
  display: inline-flex;
  align-items: center;
  padding: 2px 8px;
  border-radius: var(--s500-radius-pill);
  background: var(--s500-aa-primary);
  color: #ffffff;
  font-weight: 600;
  font-size: var(--s500-text-xs);
}
:is([data-theme="dark"], .dark) .s500-ml-mode-badge {
  color: #161b22;
}
.s500-ml-board-tabs {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--s500-space-2);
}
.s500-ml-board-tab {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--s500-radius-md);
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  cursor: pointer;
  text-align: left;
  transition: border-color var(--s500-dur-fast) var(--s500-ease-out), background var(--s500-dur-fast) var(--s500-ease-out);
}
.s500-ml-board-tab:hover {
  border-color: var(--s500-aa-primary);
}
.s500-ml-board-tab.is-active {
  border-color: var(--s500-aa-primary);
  background: var(--s500-aa-primary-soft);
  box-shadow: inset 0 0 0 1px var(--s500-aa-primary);
}
.s500-ml-board-tab-title {
  font-size: var(--s500-text-sm);
  font-weight: 650;
  color: var(--s500-text);
}
.s500-ml-board-tab-sub {
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 100%;
}
.s500-ml-toolbar {
  display: flex;
  flex-direction: column;
  gap: var(--s500-space-3);
  padding: var(--s500-space-3) var(--s500-space-4);
}
.s500-ml-filter-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--s500-space-3);
}
.s500-ml-filter-row-meta {
  justify-content: space-between;
  padding-top: var(--s500-space-2);
  border-top: 1px solid var(--s500-border);
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-seg {
  display: inline-flex;
  padding: 2px;
  border-radius: var(--s500-radius-sm);
  border: 1px solid var(--s500-border);
  background: var(--s500-surface-2);
}
.s500-ml-seg-btn {
  padding: 5px 10px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--s500-text-2);
  font-size: var(--s500-text-xs);
  font-weight: 500;
  cursor: pointer;
}
.s500-ml-seg-btn.is-active {
  background: var(--s500-aa-primary);
  color: #ffffff;
  font-weight: 600;
}
:is([data-theme="dark"], .dark) .s500-ml-seg-btn.is-active {
  color: #161b22;
}
.s500-ml-field {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-field-label {
  white-space: nowrap;
}
.s500-ml-search {
  flex: 1 1 180px;
  min-width: 140px;
  padding: 6px 10px;
  border-radius: var(--s500-radius-sm);
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  font-size: var(--s500-text-xs);
}
.s500-ml-check {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  color: var(--s500-text);
}
.s500-ml-weight-hint {
  color: var(--s500-text-2);
  font-variant-numeric: tabular-nums;
}
.s500-ml-chart-card,
.s500-ml-table-card {
  padding: var(--s500-space-4);
  min-width: 0;
}
.s500-ml-chart-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--s500-space-2);
  margin-bottom: var(--s500-space-3);
}
.s500-ml-chart-title {
  margin: 0;
  font-size: var(--s500-text-md);
  font-weight: 650;
  color: var(--s500-text);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.s500-ml-chart-desc {
  margin: 4px 0 0;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-dir-tag {
  display: inline-flex;
  padding: 2px 8px;
  border-radius: var(--s500-radius-pill);
  background: var(--s500-aa-primary-soft);
  color: var(--s500-aa-primary);
  font-size: var(--s500-text-xs);
  font-weight: 600;
}
.s500-ml-legend-inline {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-legend-item {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.s500-ml-swatch {
  width: 10px;
  height: 10px;
  border-radius: 3px;
  display: inline-block;
}
.s500-ml-swatch-prop { background: var(--s500-aa-primary); }
.s500-ml-swatch-open { background: var(--s500-aa-open-weights); }
.s500-ml-sort-btn {
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
.s500-ml-sort-btn:hover {
  color: var(--s500-aa-primary);
}
.s500-ml-score-cell {
  font-weight: 700;
  color: var(--s500-aa-primary);
}
.s500-ml-type-pill {
  display: inline-flex;
  padding: 2px 8px;
  border-radius: var(--s500-radius-pill);
  font-size: var(--s500-text-xs);
  font-weight: 600;
  white-space: nowrap;
}
.s500-ml-type-pill.is-prop {
  background: var(--s500-aa-primary-soft);
  color: var(--s500-aa-primary);
}
.s500-ml-type-pill.is-open {
  background: var(--s500-aa-open-soft);
  color: var(--s500-aa-open-weights);
}
.s500-ml-badge-new,
.s500-ml-badge-low {
  display: inline-flex;
  margin-left: 6px;
  padding: 1px 6px;
  border-radius: var(--s500-radius-pill);
  font-size: var(--s500-text-xs);
  font-weight: 600;
  vertical-align: middle;
}
.s500-ml-badge-new {
  background: var(--s500-aa-series-4);
  color: #ffffff;
}
.s500-ml-badge-low {
  background: var(--s500-surface-2);
  border: 1px solid var(--s500-border);
  color: var(--s500-text-2);
}
.s500-ml-muted {
  margin: 4px 0 0;
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-modal {
  max-width: 680px;
  width: calc(100vw - 32px);
}
.s500-ml-modal .s500-modal-body > * {
  flex-shrink: 0;
}
.s500-ml-modal-head-text {
  flex: 1 1 auto;
  min-width: 0;
}
.s500-ml-kpi-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: var(--s500-space-2);
  margin: 0;
}
.s500-ml-kpi {
  padding: var(--s500-space-2) var(--s500-space-3);
  border-radius: var(--s500-radius-sm);
  border: 1px solid var(--s500-border);
  background: var(--s500-surface-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.s500-ml-kpi span {
  font-size: var(--s500-text-xs);
  color: var(--s500-text-2);
}
.s500-ml-kpi strong {
  font-size: var(--s500-text-md);
  color: var(--s500-text);
}
.s500-ml-detail-sub {
  margin: 0;
  font-size: var(--s500-text-sm);
  font-weight: 650;
  color: var(--s500-text);
}
@media (max-width: 960px) {
  .s500-ml-board-tabs {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 560px) {
  .s500-ml-board-tabs {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .s500-ml-kpi-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .s500-ml-filter-row:not(.s500-ml-filter-row-meta) {
    column-gap: var(--s500-space-2);
  }
  .s500-ml-filter-row > .s500-ml-field {
    gap: 4px;
    white-space: nowrap;
  }
  .s500-ml-field .s500-select-control > .s500-model-select {
    width: 100%;
  }
  .s500-select-control-vendor {
    width: 124px;
  }
  .s500-select-control-limit {
    width: 84px;
  }
}

`;
