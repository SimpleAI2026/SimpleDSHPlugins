export const CURATED_CSS = `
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
  padding: 24px 28px 32px;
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
  margin-bottom: 12px;
}
.s500-search {
  width: 100%;
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text);
  border-radius: 10px;
  padding: 9px 14px;
  font: inherit;
  outline: none;
}
.s500-search:focus {
  border-color: var(--s500-accent);
}
.s500-categories {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 12px;
}
.s500-chip {
  border: 1px solid var(--s500-border);
  background: var(--s500-surface);
  color: var(--s500-text-2);
  border-radius: 999px;
  padding: 4px 12px;
  font: inherit;
  font-size: 12px;
  cursor: pointer;
}
.s500-chip:hover {
  background: var(--s500-surface-2);
}
.s500-chip.is-active {
  border-color: var(--s500-accent);
  color: var(--s500-accent);
  background: color-mix(in srgb, var(--s500-accent) 10%, transparent);
}
.s500-count {
  color: var(--s500-text-3);
  font-size: 12px;
  margin-bottom: 10px;
}
.s500-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 12px;
}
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
  gap: 6px;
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
  display: -webkit-box;
  -webkit-line-clamp: 3;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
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
