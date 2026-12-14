export const CONSOLE_CSS = `
/* ===== 1. Theme token chain: --dsw-alias-* → .mc-root brand vars → dark fallback ===== */
.mc-root {
  --mc-bg: var(--dsw-alias-bg-base, #0b0f17);
  --mc-surface: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.045));
  --mc-surface-2: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.08));
  --mc-popover-bg: var(--dsw-alias-bg-layer-2, #141a26);
  --mc-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.18));
  --mc-text: var(--dsw-alias-label-primary, #eef3fa);
  --mc-muted: var(--dsw-alias-label-secondary, #8d9bb0);
  --mc-active: var(--dsw-alias-interactive-bg-active, rgba(94, 242, 192, 0.14));
  --mc-danger: var(--dsw-alias-state-error-primary, #f87171);
  --mc-hover: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06));
  --mc-focus: var(--dsw-alias-interactive-border-focus, rgba(94, 242, 192, 0.55));
  --mc-accent: var(--dsw-alias-interactive-border-focus, #38bdf8);
  --mc-mint: var(--dsw-alias-state-success-primary, #5ef2c0);
  --mc-on-accent: var(--dsw-alias-label-on-accent, #ffffff);
  --mc-action-green: var(--dsw-alias-state-success-primary, #087f5b);
  --mc-action-blue: var(--dsw-alias-interactive-border-focus, #0369a1);
  --mc-media-bg: var(--dsw-alias-bg-layer-3, #080b12);
  --mc-stage-bg: var(--dsw-alias-bg-base, #060910);
  --mc-editor-bg: var(--dsw-alias-bg-layer-1, rgba(0, 0, 0, 0.22));
  --mc-mask: var(--dsw-alias-bg-mask-1, rgba(4, 7, 14, 0.72));
  --mc-aurora-1: var(--dsw-alias-interactive-bg-active, rgba(94, 242, 192, 0.09));
  --mc-aurora-2: var(--dsw-alias-interactive-bg-hover, rgba(56, 189, 248, 0.07));
  --mc-badge-bg: var(--dsw-alias-bg-layer-2, rgba(8, 12, 20, 0.78));
  --mc-badge-text: var(--dsw-alias-label-primary, #e2e8f0);
  --mc-glass: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.05));
  --mc-glass-strong: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.08));
  --mc-shadow-1: 0 16px 40px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.24));
  --mc-shadow-2: 0 24px 64px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.52));
  --mc-shadow-pop: 0 16px 44px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.48));
  --mc-search-bg: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.2));
  --mc-radius-xl: 20px;
  --mc-radius-lg: 16px;
  --mc-radius-md: 12px;
  --mc-radius-sm: 9px;
  --mc-radius-pill: 999px;
  --mc-divider: var(--dsw-alias-border-l1, rgba(148, 163, 184, 0.14));
  --mc-control-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.42));
  --mc-control-focus: var(--dsw-alias-interactive-border-focus, rgba(94, 242, 192, 0.65));
  --mc-space-1: 4px;
  --mc-space-2: 8px;
  --mc-space-3: 12px;
  --mc-space-4: 16px;
  --mc-space-5: 20px;
  --mc-space-6: 24px;
  --mc-space-7: 32px;
  --mc-space-8: 40px;
  --mc-z-sticky: 20;
  --mc-z-drawer: 40;
  --mc-z-modal-mask: 60;
  --mc-z-modal: 61;
  --mc-z-popover: 90;
  --mc-z-toast: 100;
  color-scheme: light dark;
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  min-height: 0;
  background:
    radial-gradient(900px 340px at 50% -60px, var(--mc-aurora-1), transparent 70%),
    radial-gradient(700px 280px at 85% 0%, var(--mc-aurora-2), transparent 65%),
    var(--mc-bg);
  color: var(--mc-text);
  font-family: inherit;
  font-size: 13px;
  overflow: hidden;
  box-sizing: border-box;
}
.mc-root *, .mc-root *::before, .mc-root *::after { box-sizing: border-box; }

/* Light shell: same Jimeng hues, deeper readable foregrounds, no dark glass alphas */
body:not([data-ds-dark-theme]) .mc-root:not([data-mc-scheme]),
.mc-root[data-mc-scheme="light"] {
  --mc-control-border: var(--dsw-alias-border-l2, #707e91);
  --mc-control-focus: var(--dsw-alias-interactive-border-focus, #006b54);
  --mc-bg: var(--dsw-alias-bg-base, #f6f7fb);
  --mc-surface: var(--dsw-alias-bg-layer-1, #ffffff);
  --mc-surface-2: var(--dsw-alias-bg-layer-2, #eef1f6);
  --mc-popover-bg: var(--dsw-alias-bg-layer-2, #ffffff);
  --mc-border: var(--dsw-alias-border-l2, #dde3ec);
  --mc-text: var(--dsw-alias-label-primary, #0f172a);
  --mc-muted: var(--dsw-alias-label-secondary, #5a6678);
  --mc-active: var(--dsw-alias-interactive-bg-active, rgba(13, 155, 118, 0.1));
  --mc-hover: var(--dsw-alias-interactive-bg-hover, rgba(15, 23, 42, 0.05));
  --mc-focus: var(--dsw-alias-interactive-border-focus, rgba(13, 155, 118, 0.5));
  --mc-accent: var(--dsw-alias-interactive-border-focus, #0284c7);
  --mc-mint: var(--dsw-alias-state-success-primary, #0d9b76);
  --mc-media-bg: var(--dsw-alias-bg-layer-3, #e8ecf3);
  --mc-stage-bg: var(--dsw-alias-bg-base, #eef2f8);
  --mc-editor-bg: var(--dsw-alias-bg-layer-1, #ffffff);
  --mc-mask: var(--dsw-alias-bg-mask-1, rgba(15, 23, 42, 0.36));
  --mc-aurora-1: var(--dsw-alias-interactive-bg-active, rgba(13, 155, 118, 0.08));
  --mc-aurora-2: var(--dsw-alias-interactive-bg-hover, rgba(2, 132, 199, 0.07));
  --mc-badge-bg: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.86));
  --mc-badge-text: var(--dsw-alias-label-primary, #0f172a);
  --mc-glass: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.72));
  --mc-glass-strong: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.86));
  --mc-shadow-1: 0 12px 32px var(--dsw-alias-bg-mask-1, rgba(15, 23, 42, 0.08));
  --mc-shadow-2: 0 20px 48px var(--dsw-alias-bg-mask-1, rgba(15, 23, 42, 0.12));
  --mc-shadow-pop: 0 12px 36px var(--dsw-alias-bg-mask-1, rgba(15, 23, 42, 0.14));
  --mc-search-bg: var(--dsw-alias-bg-mask-1, rgba(15, 23, 42, 0.05));
  --mc-divider: var(--dsw-alias-border-l1, #e6eaf1);
  color-scheme: light;
}

body[data-ds-dark-theme] .mc-root:not([data-mc-scheme]),
.mc-root[data-mc-scheme="dark"] {
  --mc-bg: var(--dsw-alias-bg-base, #0b0f17);
  --mc-surface: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.045));
  --mc-surface-2: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.08));
  --mc-popover-bg: var(--dsw-alias-bg-layer-2, #141a26);
  --mc-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.18));
  --mc-text: var(--dsw-alias-label-primary, #eef3fa);
  --mc-muted: var(--dsw-alias-label-secondary, #8d9bb0);
  --mc-active: var(--dsw-alias-interactive-bg-active, rgba(94, 242, 192, 0.14));
  --mc-hover: var(--dsw-alias-interactive-bg-hover, rgba(255, 255, 255, 0.06));
  --mc-focus: var(--dsw-alias-interactive-border-focus, rgba(94, 242, 192, 0.55));
  --mc-accent: var(--dsw-alias-interactive-border-focus, #38bdf8);
  --mc-mint: var(--dsw-alias-state-success-primary, #5ef2c0);
  --mc-media-bg: var(--dsw-alias-bg-layer-3, #080b12);
  --mc-stage-bg: var(--dsw-alias-bg-base, #060910);
  --mc-editor-bg: var(--dsw-alias-bg-layer-1, rgba(0, 0, 0, 0.22));
  --mc-mask: var(--dsw-alias-bg-mask-1, rgba(4, 7, 14, 0.72));
  --mc-aurora-1: var(--dsw-alias-interactive-bg-active, rgba(94, 242, 192, 0.09));
  --mc-aurora-2: var(--dsw-alias-interactive-bg-hover, rgba(56, 189, 248, 0.07));
  --mc-badge-bg: var(--dsw-alias-bg-layer-2, rgba(8, 12, 20, 0.78));
  --mc-badge-text: var(--dsw-alias-label-primary, #e2e8f0);
  --mc-glass: var(--dsw-alias-bg-layer-1, rgba(255, 255, 255, 0.05));
  --mc-glass-strong: var(--dsw-alias-bg-layer-2, rgba(255, 255, 255, 0.08));
  --mc-shadow-1: 0 16px 40px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.24));
  --mc-shadow-2: 0 24px 64px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.52));
  --mc-shadow-pop: 0 16px 44px var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.48));
  --mc-search-bg: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.2));
  --mc-divider: var(--dsw-alias-border-l1, rgba(148, 163, 184, 0.14));
  --mc-control-border: var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.42));
  --mc-control-focus: var(--dsw-alias-interactive-border-focus, rgba(94, 242, 192, 0.65));
  color-scheme: dark;
}

/* ===== 2. Components ===== */

/* Top Command Header */
.mc-header {
  display: flex;
  align-items: center;
  gap: 10px;
  row-gap: var(--mc-space-2);
  padding: 10px 18px;
  border-bottom: 1px solid var(--mc-divider);
  background: var(--mc-glass);
  backdrop-filter: blur(16px);
  flex-shrink: 0;
  flex-wrap: wrap;
  position: relative;
  z-index: var(--mc-z-sticky);
}
.mc-root[data-layout="compact"] .mc-header { padding: var(--mc-space-2) var(--mc-space-3); gap: 6px; }
.mc-root[data-layout="compact"] .mc-brand-sub { display: none; }
.mc-root[data-layout="compact"] .mc-mode-pill { padding: 5px 10px; }
.mc-root[data-layout="compact"] .mc-status-pill { padding: 5px 8px; }
.mc-root[data-layout="compact"] .mc-status-pill span:last-child { display: none; }
.mc-root[data-layout="compact"] .mc-header-actions { gap: 6px; }
.mc-brand {
  display: flex;
  align-items: center;
  gap: 9px;
  font-weight: 700;
  font-size: 14.5px;
  letter-spacing: -0.015em;
}
.mc-logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border-radius: 9px;
  background: linear-gradient(135deg, rgba(94, 242, 192, 0.24), rgba(56, 189, 248, 0.26));
  color: var(--mc-mint);
  border: 1px solid rgba(94, 242, 192, 0.42);
  box-shadow: 0 2px 10px rgba(94, 242, 192, 0.16);
}
.mc-brand-sub {
  font-size: 11px;
  font-weight: 500;
  color: var(--mc-muted);
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
}

/* Segmented Mode Switcher (Jimeng Pill Bar) */
.mc-modes {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 4px;
  border-radius: 999px;
  background: var(--mc-surface-2);
  border: 1px solid var(--mc-border);
  overflow-x: auto;
  scrollbar-width: none;
  max-width: 100%;
}
.mc-modes::-webkit-scrollbar { display: none; }
.mc-mode-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 13px;
  border-radius: 999px;
  border: none;
  background: transparent;
  color: var(--mc-muted);
  font: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 150ms ease, color 150ms ease, box-shadow 150ms ease;
}
.mc-mode-pill:hover { color: var(--mc-text); background: var(--mc-hover); }
.mc-mode-pill[aria-pressed="true"] {
  background: linear-gradient(135deg, rgba(94, 242, 192, 0.22), rgba(56, 189, 248, 0.2));
  color: var(--mc-text);
  font-weight: 600;
  box-shadow: inset 0 0 0 1px var(--mc-focus);
}

.mc-spacer { flex: 1; min-width: 8px; }

.mc-header-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.mc-status-pill {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 5px 11px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  font-size: 11.5px;
  color: var(--mc-muted);
}
.mc-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--mc-muted); }
.mc-dot.ok { background: var(--mc-mint); box-shadow: 0 0 8px rgba(94, 242, 192, 0.7); }
.mc-dot.bad { background: var(--dsw-alias-state-warning-primary, #f59e0b); }

.mc-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  color: var(--mc-text);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease, transform 120ms ease;
}
.mc-btn:hover:not(:disabled) { background: var(--mc-hover); border-color: var(--mc-muted); }
.mc-btn:active:not(:disabled) { transform: scale(0.98); }
.mc-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.mc-btn.primary {
  background: linear-gradient(135deg, var(--mc-action-green), var(--mc-action-blue));
  color: var(--mc-on-accent);
  border-color: transparent;
  font-weight: 700;
  box-shadow: 0 4px 16px rgba(94, 242, 192, 0.22);
}
.mc-btn.primary:hover:not(:disabled) { filter: brightness(1.06); }
.mc-btn.active { background: var(--mc-active); border-color: var(--mc-focus); color: var(--mc-mint); }
.mc-btn.danger { color: var(--mc-danger); }
.mc-icon-btn { padding: 6px 10px; }

/* Jimeng Custom Popover Select */
.mc-select-wrap { position: relative; display: inline-flex; }
.mc-select-trigger {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 11px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface-2);
  color: var(--mc-text);
  font: inherit;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  max-width: 240px;
  transition: border-color 140ms ease, background 140ms ease;
}
.mc-select-trigger:hover:not(:disabled),
.mc-select-trigger.open {
  border-color: var(--mc-focus);
  background: var(--mc-hover);
}
.mc-select-trigger:focus-visible { outline: 2px solid var(--mc-focus); outline-offset: 2px; }
.mc-select-trigger:disabled { opacity: 0.48; cursor: not-allowed; }
.mc-select-trigger.mc-select-trigger--unknown { color: var(--mc-muted); border-style: dashed; }
.mc-select-icon { display: inline-flex; align-items: center; color: var(--mc-mint); flex-shrink: 0; }
.mc-select-label { color: var(--mc-muted); font-size: 11.5px; flex-shrink: 0; }
.mc-select-value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mc-select-chevron { flex-shrink: 0; color: var(--mc-muted); transition: transform 150ms ease; }
.mc-select-trigger.open .mc-select-chevron { transform: rotate(180deg); color: var(--mc-mint); }

.mc-popover {
  z-index: var(--mc-z-popover);
  display: flex;
  flex-direction: column;
  border-radius: var(--mc-radius-md);
  border: 1px solid var(--mc-border);
  background: var(--mc-popover-bg);
  backdrop-filter: blur(20px);
  box-shadow: var(--mc-shadow-pop);
  padding: 6px;
  overflow: hidden;
}
.mc-popover-search {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 9px;
  margin-bottom: 5px;
  border-radius: 8px;
  border: 1px solid var(--mc-border);
  background: var(--mc-search-bg);
  color: var(--mc-muted);
}
.mc-popover-search input {
  flex: 1;
  min-width: 0;
  border: none;
  outline: none;
  background: transparent;
  color: var(--mc-text);
  font: inherit;
  font-size: 12px;
}
.mc-popover-list {
  overflow-y: auto;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.mc-popover-head {
  padding: 6px 9px 3px;
  font-size: 10.5px;
  font-weight: 700;
  color: var(--mc-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.mc-popover-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: var(--mc-text);
  font: inherit;
  font-size: 12.5px;
  text-align: left;
  cursor: pointer;
}
.mc-popover-item:hover, .mc-popover-item:focus-visible { background: var(--mc-hover); outline: none; }
.mc-popover-item.active { background: var(--mc-active); color: var(--mc-mint); font-weight: 600; }
.mc-popover-item-text { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.mc-popover-item-text small { font-size: 11px; color: var(--mc-muted); font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mc-popover-check { color: var(--mc-mint); flex-shrink: 0; }
.mc-popover-empty { padding: 14px; text-align: center; font-size: 12px; color: var(--mc-muted); }

/* Banner (layout level, full row, no radius) */
.mc-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: var(--mc-space-2) 18px;
  font-size: 12px;
  border-bottom: 1px solid var(--mc-divider);
  border-radius: 0;
  background: rgba(245, 158, 11, 0.12);
  color: var(--mc-text);
}
.mc-banner.error { background: rgba(248, 113, 113, 0.14); color: var(--mc-danger); }
.mc-banner.workspace { background: var(--mc-surface); }

/* Notice (in-card / in-panel / in-dialog, rounded, variant driven) */
.mc-notice {
  display: flex;
  align-items: flex-start;
  gap: var(--mc-space-2);
  padding: var(--mc-space-2) var(--mc-space-3);
  border-radius: var(--mc-radius-md);
  border: 1px solid var(--mc-border);
  background: var(--mc-surface-2);
  color: var(--mc-muted);
  font-size: 12px;
  line-height: 1.5;
}
.mc-notice.error { border-color: var(--mc-danger); color: var(--mc-danger); background: rgba(248, 113, 113, 0.08); }
.mc-notice.warning { border-color: var(--dsw-alias-state-warning-primary, #f59e0b); color: var(--mc-text); background: rgba(245, 158, 11, 0.12); }
.mc-notice.info { border-color: var(--mc-border); color: var(--mc-muted); background: var(--mc-surface-2); }

/* Main Body + Optional Slide-over Agent Drawer */
.mc-body-wrap { position: relative; display: flex; flex: 1; min-height: 0; overflow: hidden; }
.mc-scroll { flex: 1; min-width: 0; overflow-y: auto; padding: 22px 26px 52px; }
.mc-root[data-layout="medium"] .mc-scroll { padding: 18px 20px 40px; }
.mc-root[data-layout="narrow"] .mc-scroll { padding: 14px 16px 32px; }
.mc-root[data-layout="compact"] .mc-scroll { padding: 12px 12px 24px; }
.mc-wrap { max-width: 1200px; margin: 0 auto; display: flex; flex-direction: column; gap: 20px; }

/* Hero Greeting */
.mc-hero { text-align: center; padding: 20px 12px 4px; transition: padding 180ms ease; }
.mc-hero.compact { padding: 2px 4px 0; text-align: left; }
.mc-hero h1 {
  margin: 0;
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  background: linear-gradient(115deg, var(--mc-text) 25%, var(--mc-mint) 95%);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}
.mc-hero.compact h1 { font-size: 18px; }
.mc-hero p { margin: 7px 0 0; color: var(--mc-muted); font-size: 13px; }
.mc-hero.compact p { display: none; }

/* Jimeng Elevated Composer Card */
.mc-composer {
  border-radius: var(--mc-radius-xl);
  border: none;
  background: linear-gradient(180deg, var(--mc-glass-strong), var(--mc-glass));
  backdrop-filter: blur(18px);
  padding: 16px 18px 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  box-shadow: var(--mc-shadow-1);
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.mc-composer:focus-within {
  box-shadow: var(--mc-shadow-1), 0 10px 34px var(--mc-active);
}
.mc-composer-top {
  display: flex;
  gap: 14px;
  align-items: flex-start;
  flex-wrap: wrap;
  padding: 8px 10px;
  border-radius: var(--mc-radius-md);
  background: var(--mc-search-bg);
}
.mc-ref-strip { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mc-ref-slot {
  position: relative;
  width: 64px;
  height: 64px;
  border-radius: 12px;
  border: 1px dashed var(--mc-muted);
  background: var(--mc-surface-2);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: var(--mc-muted);
  font-size: 11px;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 140ms ease, color 140ms ease;
}
.mc-ref-slot:hover { border-color: var(--mc-mint); color: var(--mc-text); }
.mc-ref-slot.filled { border-style: solid; cursor: default; }
.mc-ref-slot img { width: 100%; height: 100%; object-fit: cover; display: block; }
.mc-ref-remove {
  position: absolute;
  top: 4px;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border-radius: 50%;
  border: 1px solid var(--mc-border);
  background: var(--mc-popover-bg);
  color: var(--mc-text);
  font-size: 16px;
  cursor: pointer;
  line-height: 1;
  box-shadow: var(--mc-shadow-1);
}
.mc-ref-remove:hover { color: var(--mc-danger); border-color: var(--mc-danger); }
.mc-ref-remove:focus-visible { outline: 2px solid var(--mc-control-focus); outline-offset: 1px; }

.mc-textarea {
  flex: 1;
  min-width: 240px;
  min-height: 74px;
  resize: vertical;
  border: none;
  outline: none;
  background: transparent;
  color: var(--mc-text);
  font: inherit;
  font-size: 14.5px;
  line-height: 1.6;
}
.mc-textarea:focus, .mc-textarea:focus-visible { outline: none; border: none; }
.mc-textarea::placeholder { color: var(--mc-muted); }

.mc-composer-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding-top: 10px;
  border-top: 1px solid var(--mc-border);
}
.mc-input {
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface-2);
  color: var(--mc-text);
  font: inherit;
  font-size: 12px;
  outline: none;
}
.mc-input:focus, .mc-input:focus-visible { border-color: var(--mc-control-focus); outline: none; }
.mc-popover-search:focus-within { border-color: var(--mc-control-focus); outline: none; }
.mc-input::placeholder { color: var(--mc-muted); }
.mc-send-circle {
  margin-left: auto;
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 0 18px;
  height: 36px;
  border-radius: 999px;
  border: none;
  background: linear-gradient(135deg, var(--mc-action-green), var(--mc-action-blue));
  color: var(--mc-on-accent);
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 6px 20px rgba(94, 242, 192, 0.25);
  transition: filter 140ms ease, transform 120ms ease;
}
.mc-send-circle:hover:not(:disabled) { filter: brightness(1.07); transform: translateY(-1px); }
.mc-send-circle:disabled { opacity: 0.45; cursor: not-allowed; box-shadow: none; }

/* Ideas & Quick Cards */
.mc-ideas { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.mc-idea {
  padding: 5px 12px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  color: var(--mc-muted);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  max-width: 340px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  transition: border-color 140ms ease, color 140ms ease;
}
.mc-idea:hover { color: var(--mc-text); border-color: var(--mc-mint); }

.mc-cards-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.mc-root[data-layout="narrow"] .mc-cards-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mc-root[data-layout="compact"] .mc-cards-grid { grid-template-columns: 1fr; }

.mc-quick-card {
  text-align: left;
  padding: 15px 16px;
  border-radius: var(--mc-radius-lg);
  border: 1px solid var(--mc-border);
  background: linear-gradient(145deg, var(--mc-glass-strong), var(--mc-glass));
  color: var(--mc-text);
  font: inherit;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 6px;
  transition: transform 150ms ease, border-color 150ms ease, background 150ms ease;
}
.mc-quick-card:hover { transform: translateY(-2px); border-color: var(--mc-focus); background: var(--mc-active); }
.mc-quick-title { font-weight: 600; font-size: 13.5px; }
.mc-quick-desc { font-size: 11.5px; color: var(--mc-muted); line-height: 1.45; }

.mc-project-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--mc-space-3); }
.mc-root[data-layout="medium"] .mc-project-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.mc-root[data-layout="narrow"] .mc-project-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mc-root[data-layout="compact"] .mc-project-grid { grid-template-columns: 1fr; }
.mc-project-card {
  min-width: 0;
  padding: 0;
  border: 1px solid var(--mc-border);
  border-radius: var(--mc-radius-lg);
  background: var(--mc-surface);
  color: var(--mc-text);
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
  transition: border-color 150ms ease, transform 150ms ease, background 150ms ease;
}
.mc-project-card:hover { border-color: var(--mc-focus); transform: translateY(-2px); }
.mc-project-card.selected { border-color: var(--mc-control-focus); background: var(--mc-active); }
.mc-project-cover { position: relative; display: flex; align-items: center; justify-content: center; aspect-ratio: 16 / 9; background: var(--mc-stage-bg); overflow: hidden; }
.mc-project-cover img { width: 100%; height: 100%; object-fit: contain; }
.mc-project-monogram { font-size: 20px; font-weight: 800; letter-spacing: 0.12em; color: var(--mc-mint); }
.mc-project-body { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: var(--mc-space-3); }
.mc-project-path { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mc-muted); font-size: 10.5px; }
.mc-project-status { color: var(--mc-muted); font-size: 11px; }
.mc-project-status.ready { color: var(--mc-mint); }
.mc-project-card.novel { display: flex; align-items: stretch; min-height: 116px; }
.mc-novel-card-index { display: flex; align-items: center; justify-content: center; flex: 0 0 58px; background: var(--mc-surface-2); color: var(--mc-mint); font-size: 22px; font-weight: 750; }
.mc-project-card.novel .mc-project-body { justify-content: center; flex: 1; }

/* Works Waterfall */
.mc-gallery-head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.mc-gallery-head h2 { margin: 0; font-size: 15.5px; font-weight: 600; }
.mc-grid {
  display: grid;
  gap: 14px;
  width: 100%;
  max-width: 100%;
  margin: 0 auto;
}
.mc-waterfall-column { display: flex; flex-direction: column; gap: 14px; min-width: 0; }

.mc-tile {
  width: 100%;
  margin: 0;
  border-radius: var(--mc-radius-lg);
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  overflow: hidden;
  display: flex;
  flex-direction: column;
  transition: border-color 150ms ease, transform 150ms ease;
}
.mc-tile:hover { border-color: var(--mc-focus); transform: translateY(-1px); }
.mc-tile-media {
  position: relative;
  width: 100%;
  background: var(--mc-media-bg);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  overflow: hidden;
  line-height: 0;
}
.mc-tile-media.empty { min-height: 160px; aspect-ratio: 4 / 3; }
.mc-tile-media img, .mc-tile-media video { width: 100%; height: auto; display: block; object-fit: contain; }
.mc-tile-loading { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--mc-space-3); color: var(--mc-muted); font-size: 12px; }
.mc-loading-spinner { width: 34px; height: 34px; border: 3px solid var(--mc-border); border-top-color: var(--mc-mint); border-radius: 50%; animation: mc-loading-spin 800ms linear infinite; }
@keyframes mc-loading-spin { to { transform: rotate(360deg); } }
.mc-tile-badge {
  position: absolute;
  top: 9px;
  left: 9px;
  padding: 3px 9px;
  border-radius: 999px;
  background: var(--mc-badge-bg);
  backdrop-filter: blur(8px);
  color: var(--mc-badge-text);
  font-size: 11px;
  border: 1px solid var(--mc-border);
}
.mc-tile-media .mc-tile-badge { left: auto; right: 9px; }
.mc-work-badge { display: inline-flex; align-items: center; gap: 6px; }
.mc-tile-status-dot { width: 10px; height: 10px; flex-shrink: 0; border-radius: 50%; background: var(--mc-mint); }
.mc-tile-status-dot.failed { background: var(--mc-danger); }
.mc-tile-body { padding: 11px 12px; display: flex; flex-direction: column; gap: 7px; }
.mc-tile-prompt { font-size: 12px; line-height: 1.45; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mc-tile-meta { font-size: 11px; color: var(--mc-muted); display: flex; justify-content: space-between; gap: 6px; }
.mc-tile-actions { display: flex; gap: 5px; flex-wrap: wrap; }
.mc-lightbox-media {
  background: var(--mc-media-bg);
  border-radius: var(--mc-radius-md);
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 260px;
  overflow: hidden;
}
.mc-lightbox-media img, .mc-lightbox-media video { max-width: 100%; max-height: 65vh; width: auto; height: auto; object-fit: contain; display: block; }

/* Game & Novel Workbenches */
.mc-workbench-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  padding: 12px 15px;
  border-radius: var(--mc-radius-lg);
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  backdrop-filter: blur(12px);
}
.mc-split { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(270px, 0.9fr); gap: 14px; min-height: 480px; }
.mc-split.files-first { grid-template-columns: minmax(250px, 0.68fr) minmax(0, 1.55fr); }
.mc-root[data-layout="medium"] .mc-split { min-height: 420px; }
.mc-root[data-layout="compact"] .mc-split,
.mc-root[data-layout="narrow"] .mc-split { grid-template-columns: 1fr; min-height: 0; max-height: none; }
.mc-root[data-layout="compact"] .mc-pane,
.mc-root[data-layout="narrow"] .mc-pane { min-height: 240px; }

.mc-pane {
  border-radius: var(--mc-radius-lg);
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  display: flex;
  flex-direction: column;
  min-height: 380px;
  overflow: hidden;
}
.mc-pane-head {
  padding: 10px 14px;
  border-bottom: 1px solid var(--mc-border);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-weight: 600;
  font-size: 12.5px;
}
.mc-pane-body { padding: 14px; flex: 1; overflow: auto; display: flex; flex-direction: column; gap: 12px; }

.mc-stage-wrap {
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--mc-stage-bg);
  border-radius: 12px;
  padding: 10px;
  border: 1px solid var(--mc-border);
  min-height: 420px;
}
.mc-iframe-stage { width: 100%; height: 420px; border: none; background: var(--mc-media-bg); border-radius: 8px; }
.mc-iframe-stage.portrait { width: 290px; height: 500px; border: 2px solid var(--mc-muted); border-radius: 22px; }
.mc-iframe-stage.desktop { width: 100%; aspect-ratio: 16 / 9; height: auto; max-height: 460px; }

.mc-slot-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(112px, 1fr)); gap: 8px; }
.mc-slot-card {
  padding: 8px;
  border-radius: 10px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface-2);
  display: flex;
  flex-direction: column;
  gap: 6px;
  align-items: center;
  text-align: center;
}
.mc-slot-thumb {
  width: 64px;
  height: 64px;
  border-radius: 8px;
  border: 1px solid var(--mc-border);
  background: repeating-conic-gradient(var(--mc-hover) 0% 25%, transparent 0% 50%) 50% / 12px 12px;
  object-fit: contain;
}

.mc-group-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 8px 4px;
  font-size: 11px;
  font-weight: 700;
  color: var(--mc-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.mc-file-btn {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  width: 100%;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--mc-text);
  font: inherit;
  font-size: 12px;
  text-align: left;
  cursor: pointer;
}
.mc-file-btn:hover { background: var(--mc-hover); }
.mc-file-btn[aria-current="true"] { background: var(--mc-active); color: var(--mc-mint); border-color: var(--mc-focus); font-weight: 600; }

.mc-novel-reader {
  max-width: 720px;
  margin: 0 auto;
  width: 100%;
  padding: 12px 16px 32px;
  line-height: 1.85;
  font-size: 14.5px;
  color: var(--mc-text);
}
.mc-novel-reader h1 { font-size: 22px; margin: 0 0 16px; letter-spacing: -0.015em; border-bottom: 1px solid var(--mc-border); padding-bottom: 10px; }
.mc-novel-reader h2 { font-size: 17px; margin: 20px 0 10px; color: var(--mc-mint); }
.mc-novel-reader h3 { font-size: 14.5px; margin: 14px 0 8px; }
.mc-novel-reader p { margin: 0 0 12px; }
.mc-novel-reader blockquote { margin: 12px 0; padding: 8px 14px; border-left: 3px solid var(--mc-mint); background: var(--mc-surface-2); border-radius: 0 8px 8px 0; color: var(--mc-muted); }
.mc-novel-reader ul { margin: 8px 0 12px; padding-left: 20px; }
.mc-novel-reader hr { border: none; border-top: 1px solid var(--mc-border); margin: 18px 0; }
.mc-novel-reader code { padding: 2px 5px; border-radius: 4px; background: var(--mc-surface-2); font-size: 12.5px; }

.mc-editor {
  width: 100%;
  min-height: 360px;
  flex: 1;
  padding: 12px 14px;
  border-radius: var(--mc-radius-md);
  border: 1px solid var(--mc-border);
  background: var(--mc-editor-bg);
  color: var(--mc-text);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 13px;
  line-height: 1.65;
  resize: vertical;
  outline: none;
}
.mc-editor:focus { border-color: var(--mc-focus); }

/* DeepSeek Agent Collaboration Drawer */
.mc-drawer {
  position: relative;
  z-index: var(--mc-z-drawer);
  width: 350px;
  max-width: 92vw;
  border-left: 1px solid var(--mc-border);
  background: var(--mc-bg);
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  min-height: 0;
}
.mc-root[data-layout="compact"] .mc-drawer,
.mc-root[data-layout="narrow"] .mc-drawer {
  position: absolute; right: 0; top: 0; bottom: 0; z-index: var(--mc-z-drawer);
  box-shadow: -12px 0 36px var(--mc-mask);
}
.mc-drawer-mask {
  position: absolute;
  inset: 0;
  z-index: var(--mc-z-drawer);
  background: transparent;
  border: none;
  padding: 0;
  margin: 0;
  cursor: pointer;
}
.mc-drawer-head { padding: 12px 14px; border-bottom: 1px solid var(--mc-border); display: flex; align-items: center; justify-content: space-between; gap: 8px; font-weight: 600; }
.mc-drawer-body { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 12px; }
.mc-chip-list { display: flex; flex-wrap: wrap; gap: 6px; }
.mc-chip { padding: 5px 10px; border-radius: 999px; border: 1px solid var(--mc-border); background: var(--mc-surface); color: var(--mc-text); font: inherit; font-size: 11.5px; cursor: pointer; }
.mc-chip:hover { border-color: var(--mc-mint); color: var(--mc-mint); }
.mc-chip:disabled { opacity: 0.5; cursor: default; }

/* Settings dialog sections */
.mc-fieldset {
  border: 1px solid var(--mc-border);
  border-radius: var(--mc-radius-md);
  padding: 12px;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
  background: var(--mc-surface);
}
.mc-default-models { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; margin-bottom: 8px; }
.mc-default-models > div { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: var(--mc-radius-sm); background: var(--mc-surface-alt); }
.mc-default-models span { color: var(--mc-muted); font-size: 12px; }
.mc-default-models strong { font-size: 13px; overflow-wrap: anywhere; }
.mc-fieldset > legend {
  padding: 0 6px;
  font-size: 11.5px;
  font-weight: 700;
  color: var(--mc-muted);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.mc-channel-card {
  padding: 12px;
  border-radius: 12px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.mc-channel-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11.5px;
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px solid var(--mc-border);
  background: var(--mc-surface-2);
  color: var(--mc-muted);
}
.mc-tag-legacy {
  padding: 2px 8px;
  border-radius: 999px;
  border: 1px dashed var(--mc-muted);
  color: var(--mc-muted);
  font-size: 10.5px;
}

.mc-directory-modal { width: min(680px, 96vw); }
.mc-directory-crumbs { display: flex; align-items: center; gap: 4px; flex-wrap: wrap; }
.mc-directory-crumb { display: inline-flex; align-items: center; gap: 4px; min-width: 0; }
.mc-directory-current { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--mc-muted); font-size: 12px; }
.mc-directory-list { min-height: 180px; max-height: 320px; overflow-y: auto; border: 1px solid var(--mc-border); border-radius: var(--mc-radius-md); background: var(--mc-surface); }
.mc-directory-entry { display: flex; align-items: center; gap: 8px; width: 100%; padding: 10px 12px; border: 0; border-bottom: 1px solid var(--mc-divider); background: transparent; color: var(--mc-text); text-align: left; cursor: pointer; }
.mc-directory-entry:hover { background: var(--mc-surface-alt); }
.mc-directory-entry:last-child { border-bottom: 0; }
.mc-empty-inline { padding: 24px 12px; color: var(--mc-muted); text-align: center; font-size: 12px; }

/* Modals & Lightbox */
.mc-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: var(--mc-z-modal-mask);
  background: var(--mc-mask);
  backdrop-filter: blur(8px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 18px;
}
.mc-modal {
  position: relative;
  z-index: var(--mc-z-modal);
  width: min(880px, 100%);
  max-height: 90vh;
  border-radius: var(--mc-radius-xl);
  border: 1px solid var(--mc-border);
  background: var(--mc-popover-bg);
  color: var(--mc-text);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  box-shadow: var(--mc-shadow-2);
}
.mc-modal-head { padding: 14px 18px; border-bottom: 1px solid var(--mc-border); display: flex; align-items: center; justify-content: space-between; font-weight: 600; }
.mc-modal-body { padding: 18px; overflow-y: auto; display: flex; flex-direction: column; gap: 12px; }
.mc-modal-foot {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 18px;
  border-top: 1px solid var(--mc-border);
}
.mc-work-modal {
  width: min(1120px, 96vw);
  height: min(900px, 94vh);
  max-height: 94vh;
}
.mc-work-modal .mc-modal-body { flex: 1; min-height: 0; }
.mc-work-modal .mc-lightbox-media { min-height: 280px; height: auto; max-height: 62vh; flex: 0 0 auto; }
.mc-work-modal .mc-lightbox-media img,
.mc-work-modal .mc-lightbox-media video { max-height: 60vh; }
.mc-work-modal .mc-game-lightbox-media { height: min(56vh, 620px); min-height: 360px; max-height: none; }
.mc-game-lightbox-frame { width: 100%; height: 100%; border: none; background: var(--mc-stage-bg); }
.mc-create-modal { width: min(1040px, 96vw); max-height: 92vh; }
.mc-template-controls .mc-select-wrap, .mc-template-controls .mc-select-trigger { width: 100%; max-width: none; }
.mc-template-summary { flex-direction: column; gap: var(--mc-space-1); }
.mc-game-prompt { width: 100%; min-height: 104px; padding: 12px; border-radius: var(--mc-radius-md); background: var(--mc-search-bg); resize: vertical; }
.mc-asset-picker { display: flex; flex-direction: column; gap: var(--mc-space-2); }
.mc-asset-picker-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--mc-space-3); }
.mc-root[data-layout="medium"] .mc-asset-picker-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.mc-root[data-layout="narrow"] .mc-asset-picker-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.mc-root[data-layout="compact"] .mc-asset-picker-grid { grid-template-columns: 1fr; }
.mc-asset-option {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--mc-space-2);
  min-width: 0;
  padding: var(--mc-space-2);
  border: 1px solid var(--mc-border);
  border-radius: var(--mc-radius-md);
  background: var(--mc-surface);
  cursor: pointer;
  overflow: hidden;
}
.mc-asset-option:hover { border-color: var(--mc-focus); }
.mc-asset-option.selected { border-color: var(--mc-control-focus); background: var(--mc-active); }
.mc-asset-option input { position: absolute; top: 14px; right: 14px; width: 20px; height: 20px; margin: 0; accent-color: var(--mc-mint); cursor: pointer; }
.mc-asset-thumb { position: relative; display: block; aspect-ratio: 16 / 10; border-radius: var(--mc-radius-sm); background: var(--mc-media-bg); overflow: hidden; }
.mc-asset-thumb img, .mc-asset-thumb video { width: 100%; height: 100%; object-fit: contain; display: block; }
.mc-asset-prompt { min-height: 32px; font-size: 11.5px; line-height: 1.4; color: var(--mc-text); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.mc-empty.compact { padding: var(--mc-space-5); }
.mc-lightbox-grid { display: flex; flex-direction: column; gap: 16px; height: auto; min-height: 0; }
.mc-lightbox-grid > .mc-lightbox-media { order: 0; }
.mc-lightbox-grid > .mc-lightbox-meta { order: 1; }
.mc-lightbox-prompt { white-space: pre-wrap; overflow-wrap: anywhere; }

.mc-empty {
  text-align: center;
  padding: 46px 20px;
  border-radius: var(--mc-radius-lg);
  border: 1px dashed var(--mc-border);
  background: var(--mc-surface);
  color: var(--mc-muted);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 9px;
}

.mc-toast {
  position: fixed;
  bottom: 22px;
  right: 24px;
  z-index: var(--mc-z-toast);
  padding: 10px 16px;
  border-radius: 999px;
  border: 1px solid var(--mc-focus);
  background: var(--mc-popover-bg);
  backdrop-filter: blur(12px);
  color: var(--mc-text);
  font-size: 12.5px;
  box-shadow: var(--mc-shadow-pop);
}

.mc-tool-row {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 11px;
  border-radius: 10px;
  border: 1px solid var(--dsw-alias-border-l2, rgba(148, 163, 184, 0.25));
  background: var(--dsw-alias-bg-layer-1, rgba(148, 163, 184, 0.06));
  font-size: 12px;
}

:is(body:not([data-ds-dark-theme]) .mc-root:not([data-mc-scheme]), .mc-root[data-mc-scheme="light"])
:is(.mc-btn, .mc-chip, .mc-mode-pill, .mc-send-circle, .mc-idea, .mc-input, .mc-select-trigger, .mc-popover-search) {
  border: 1px solid var(--mc-control-border);
}
:is(body:not([data-ds-dark-theme]) .mc-root:not([data-mc-scheme]), .mc-root[data-mc-scheme="light"])
button:focus-visible {
  outline: 2px solid var(--mc-control-focus);
  outline-offset: 2px;
}

:is(.mc-root:not([data-mc-scheme]), .mc-root[data-mc-scheme="dark"])
:is(.mc-btn, .mc-chip, .mc-mode-pill, .mc-send-circle, .mc-idea, .mc-input, .mc-select-trigger, .mc-popover-search) {
  border: 1px solid var(--mc-control-border);
}
:is(.mc-root:not([data-mc-scheme]), .mc-root[data-mc-scheme="dark"])
button:focus-visible {
  outline: 2px solid var(--mc-control-focus);
  outline-offset: 2px;
}

/* Semantic layout helpers (replace static inline styles) */
.mc-row { display: flex; align-items: center; gap: var(--mc-space-2); flex-wrap: wrap; }
.mc-row.tight { gap: 5px; }
.mc-row.between { justify-content: space-between; }
.mc-stack { display: flex; flex-direction: column; gap: var(--mc-space-2); }
.mc-stack.tight { gap: 2px; }
.mc-meta { font-size: 11.5px; color: var(--mc-muted); }
.mc-hint { font-size: 12px; color: var(--mc-muted); line-height: 1.5; }
.mc-bar { display: flex; align-items: center; gap: var(--mc-space-2); flex-wrap: wrap; width: 100%; }
.mc-workspace-bar { display: flex; align-items: center; gap: var(--mc-space-2); flex-wrap: wrap; width: 100%; }
.mc-workspace-bar .mc-input { flex: 1 1 260px; }
.mc-workspace-label { font-size: 12px; font-weight: 600; }
.mc-bar-title { font-weight: 600; }
.mc-grow { flex: 1; min-width: 0; }
.mc-ellipsis { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.mc-file-meta { font-size: 11px; color: var(--mc-muted); flex-shrink: 0; }
.mc-pane-head.wrap { flex-wrap: wrap; }
.mc-btn.compact { padding: 4px 9px; font-size: 11px; }
.mc-btn.block { margin-top: auto; justify-content: center; }
.mc-empty.fill { flex: 1; }
.mc-lightbox-meta { display: flex; flex-direction: column; gap: var(--mc-space-2); font-size: 12px; color: var(--mc-muted); }
.mc-divider-top { margin-top: 6px; padding-top: 10px; border-top: 1px solid var(--mc-divider); }
.mc-slot-label { font-size: 11.5px; font-weight: 600; }
.mc-slot-state { font-size: 10.5px; color: var(--mc-danger); }
.mc-slot-state.ok { color: var(--mc-mint); }
.mc-slot-thumb.missing { display: flex; align-items: center; justify-content: center; font-size: 10px; color: var(--mc-muted); }
.mc-drawer-hint { font-size: 12px; color: var(--mc-muted); line-height: 1.5; }
.mc-novel-title { font-weight: 600; }

.mc-tool-thumb { width: 28px; height: 28px; border-radius: 5px; object-fit: cover; }
.mc-ratio-box { display: inline-block; border-radius: 2.5px; border: 1.5px solid currentColor; opacity: 0.85; }
.mc-btn.mini { padding: 2px 8px; font-size: 11px; }
.mc-btn.grow { flex: 1; justify-content: center; }
.mc-drawer-empty { font-size: 12px; color: var(--mc-muted); padding: 8px 10px; border-radius: var(--mc-radius-md); border: 1px dashed var(--mc-border); }
.mc-drawer-textarea { min-height: 140px; font-family: inherit; }
.mc-inline-note { font-size: 12px; color: var(--mc-mint); }
.mc-tile-fallback { padding: 24px; font-size: 12px; color: var(--mc-muted); text-align: center; }
.mc-lightbox-label { font-size: 12px; }
.mc-lightbox-prompt { margin-top: 4px; font-size: 12.5px; line-height: 1.5; }
.mc-lightbox-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: var(--mc-space-2); }
.mc-gallery { display: flex; flex-direction: column; gap: 12px; }
.mc-section-label { font-size: 12px; color: var(--mc-muted); }
.mc-search-input { width: 200px; }
.mc-pane-body.tight { gap: 6px; }
.mc-file-group { display: flex; flex-direction: column; gap: 2px; }
.mc-preflight-row { display: flex; justify-content: space-between; font-size: 11.5px; color: var(--mc-muted); }
.mc-preflight-state { color: var(--mc-muted); }
.mc-preflight-state.ok { color: var(--mc-mint); }
.mc-code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
.mc-stack.gap-6 { gap: 6px; }
.mc-row.gap-6 { gap: 6px; }
.mc-field-label { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; }
.mc-field-stack { display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.mc-grid-2 { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
.mc-input.tall { height: 36px; }
.mc-input.wide { flex: 1 1 220px; }
.mc-input.wide-200 { flex: 1 1 200px; }
.mc-input.fixed-180 { width: 180px; }

.mc-mirror { min-height: 0; }
.mc-mirror-scroll {
  min-height: 120px;
  max-height: 460px;
  overflow-y: auto;
  overscroll-behavior: contain;
  border: 1px solid var(--mc-divider);
  border-radius: var(--mc-radius-md);
  background: var(--mc-surface);
  padding: var(--mc-space-3);
  scroll-behavior: smooth;
}
.mc-mirror-note { padding: var(--mc-space-2); color: var(--mc-muted); font-size: 11px; text-align: center; }
.mc-mirror-foot { display: flex; justify-content: flex-end; gap: var(--mc-space-2); flex-wrap: wrap; }
.mc-msg { position: relative; max-width: 100%; margin-bottom: var(--mc-space-3); line-height: 1.65; font-size: 13px; }
.mc-msg.user { border-left: 2px solid var(--mc-control-focus); padding-left: var(--mc-space-3); }
.mc-msg.assistant { color: var(--mc-text); }
.mc-msg .mc-novel-reader { max-width: none; margin: 0; font-size: 13px; line-height: 1.65; }
.mc-msg .mc-novel-reader h1 { font-size: 17px; margin: 0 0 var(--mc-space-2); padding-bottom: var(--mc-space-2); }
.mc-msg .mc-novel-reader h2 { font-size: 15px; margin: var(--mc-space-3) 0 var(--mc-space-2); }
.mc-msg .mc-novel-reader h3 { font-size: 13px; }
.mc-msg .mc-novel-reader p { margin-bottom: var(--mc-space-2); }
.mc-msg-time { display: block; margin-left: auto; color: var(--mc-muted); font-size: 10px; white-space: nowrap; }
.mc-msg-streaming, .mc-msg-waiting { display: block; color: var(--mc-muted); font-size: 11px; }
.mc-turn-divider { display: flex; align-items: center; gap: var(--mc-space-2); margin: var(--mc-space-3) 0; color: var(--mc-muted); font-size: 10px; }
.mc-turn-divider::before, .mc-turn-divider::after { content: ''; flex: 1; border-top: 1px solid var(--mc-divider); }
.mc-mirror-scroll .mc-tool-row { display: flex; width: 100%; margin-bottom: var(--mc-space-2); }
.mc-novel-reader .mc-markdown-code { margin: var(--mc-space-2) 0; padding: var(--mc-space-3); overflow-x: auto; border: 1px solid var(--mc-divider); border-radius: var(--mc-radius-sm); background: var(--mc-editor-bg); }
.mc-novel-reader .mc-markdown-code code { display: block; padding: 0; background: transparent; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; line-height: 1.6; white-space: pre; }

.mc-drawer-modes { display: grid; grid-template-columns: 1fr 1fr; gap: 4px; padding: 4px; border: 1px solid var(--mc-border); border-radius: var(--mc-radius-md); background: var(--mc-surface); }
.mc-drawer-modes button { border: 0; border-radius: var(--mc-radius-sm); padding: 7px 8px; background: transparent; color: var(--mc-muted); font: inherit; font-size: 12px; cursor: pointer; }
.mc-drawer-modes button.active { background: var(--mc-surface-alt); color: var(--mc-text); box-shadow: var(--mc-shadow-sm); }
.mc-quick-generate { min-height: 0; }
.mc-quick-loading { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: var(--mc-space-2); padding: var(--mc-space-4); color: var(--mc-muted); font-size: 12px; }
.mc-quick-result { max-height: 420px; overflow-y: auto; padding: var(--mc-space-3); border: 1px solid var(--mc-divider); border-radius: var(--mc-radius-md); background: var(--mc-surface); }
.mc-quick-result > strong { display: block; margin-bottom: var(--mc-space-2); font-size: 12px; }
.mc-quick-result .mc-novel-reader { max-width: none; font-size: 13px; line-height: 1.65; }

.mc-doc-link { flex: 0 0 auto; color: var(--mc-accent); font-size: 12px; text-decoration: none; white-space: nowrap; }
.mc-doc-link:hover { text-decoration: underline; }
.mc-doc-link:focus-visible { outline: 2px solid var(--mc-control-focus); outline-offset: 3px; border-radius: var(--mc-radius-sm); }

@media (prefers-reduced-motion: reduce) {
  .mc-root * { transition: none !important; animation: none !important; }
}
`;
