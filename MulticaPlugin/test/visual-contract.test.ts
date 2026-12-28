import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/client/styles.css', import.meta.url), 'utf8');
const componentCss = css.split('/* Components */')[1] ?? '';

test('theme aliases always provide fallbacks and components only use tokens for colors', () => {
  const references = [...css.matchAll(/var\(--dsw-alias-[^)]*\)/g)];
  assert.ok(references.length >= 20, 'expected DSH theme alias chain');
  for (const reference of references) {
    assert.ok(reference[0].includes(','), `missing fallback: ${reference[0]}`);
  }
  assert.doesNotMatch(componentCss, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  assert.match(css, /body\[data-ds-dark-theme\] \.multica-plugin/);
  assert.match(css, /--multica-bg: var\(--dsw-alias-bg-base,/);
  assert.match(css, /--multica-surface: var\(--dsw-alias-bg-layer-1,/);
  assert.match(css, /--multica-surface-2: var\(--dsw-alias-bg-layer-2,/);
});

test('shared control, motion and coarse-pointer contracts are declared', () => {
  assert.match(css, /--multica-control-h: 32px/);
  assert.match(css, /--multica-control-h-lg: 36px/);
  assert.match(css, /--multica-control-h-touch: 44px/);
  assert.match(css, /@media \(pointer: coarse\)/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(css, /\.multica-plugin\[data-layout="narrow"\]/);
  assert.match(css, /box-sizing: border-box/);
  assert.match(css, /font-variant-numeric: tabular-nums/);
  assert.doesNotMatch(css, /\.multica-brand(?:\s|\{|:|\.)/);
});


test('TEST-25 token blocks and dark overrides stay on the host alias chain', () => {
  assert.match(css, /--multica-text-muted:\s*var\(--dsw-alias-label-secondary,/);
  const darkBlocks = [...css.matchAll(/body\[data-ds-dark-theme\] \.multica-plugin[^{]*\{([^}]+)\}/gs)].map((match) => match[1]!).join('\n');
  assert.match(darkBlocks, /--multica-text-muted:\s*var\(--dsw-alias-label-secondary,/);
  assert.match(darkBlocks, /--multica-danger:\s*var\(--dsw-alias-state-error-primary,/);
  assert.match(darkBlocks, /--multica-warning:\s*var\(--dsw-alias-state-warning-primary,/);
  assert.doesNotMatch(darkBlocks, /--multica-(?:danger|warning):\s*#[0-9a-f]{6}\b/i);
  assert.doesNotMatch(componentCss, /var\(--dsw-alias-/);
});

test('TEST-25b controls use scale, z tokens and container-driven narrow layouts', () => {
  assert.doesNotMatch(componentCss, /font-size:\s*(?:10|11|13|15)px\b/);
  for (const declaration of componentCss.matchAll(/z-index:\s*([^;]+);/g)) assert.match(declaration[1]!, /^var\(--multica-z-/);
  assert.doesNotMatch(componentCss, /(?:gap|padding):\s*(?:5|7|9|14)px\b/);
  assert.doesNotMatch(componentCss, /border-radius:\s*12px\b/);
  assert.match(css, /\.multica-plugin\[data-layout="narrow"\] \.multica-team-split/);
  assert.match(css, /\.multica-plugin\[data-layout="narrow"\] \.multica-form-grid/);
  assert.match(css, /\.multica-modal-backdrop\[data-layout="compact"\] > \.multica-modal\[data-size="confirm"\]/);
  const coarse = css.split('@media (pointer: coarse)')[1] ?? '';
  assert.match(coarse, /width:\s*var\(--multica-control-h-touch\)/);
  assert.match(css, /\.multica-activity-kind\s*\{/);
  assert.doesNotMatch(componentCss, /\.multica-(?:primary|danger|quiet|icon|upload)-button\b/);
  assert.doesNotMatch(componentCss, /\.multica-model-trigger code\b/);
  assert.match(css, /--multica-control-h-sm:\s*28px/);
  assert.match(css, /--multica-space-10:\s*40px/);
  assert.match(css, /--multica-space-12:\s*48px/);
  assert.match(css, /--multica-modal-inset-x:\s*var\(--multica-space-4\)/);
  const darkBlocks = [...css.matchAll(/body\[data-ds-dark-theme\] \.multica-plugin[^{]*\{([^}]+)\}/gs)].map((match) => match[1]!).join('\n');
  assert.match(darkBlocks, /--multica-red-soft:\s*rgba\(248, 113, 113, 0\.14\)/);
  assert.match(darkBlocks, /--multica-amber-soft:\s*rgba\(251, 191, 36, 0\.14\)/);
  assert.match(darkBlocks, /--multica-green-soft:\s*rgba\(94, 242, 192, 0\.12\)/);
  assert.doesNotMatch(componentCss, /\.multica-(?:form-footer|modes|mode-pill)\b/);
  assert.doesNotMatch(componentCss, /min-height:\s*26px\b/);
  assert.match(css, /\.multica-related-link\s*\{[^}]*border:\s*0/);
  assert.doesNotMatch(componentCss, /\.multica-detail-section > button/);
});

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function ruleBodies(source: string, selector: string) {
  const re = new RegExp(`(?:^|[}\\n])\\s*${escapeRegExp(selector)}\\s*\\{([^}]*)\\}`, 'g');
  return [...source.matchAll(re)].map((match) => match[1]!);
}

function businessSelectTags() {
  const offenders: string[] = [];
  const visit = (absoluteDir: string, relativeDir: string) => {
    for (const entry of readdirSync(absoluteDir)) {
      const abs = `${absoluteDir}/${entry}`;
      const rel = `${relativeDir}/${entry}`;
      if (statSync(abs).isDirectory()) visit(abs, rel);
      else if (entry.endsWith('.tsx') && /<select\b/.test(readFileSync(abs, 'utf8'))) offenders.push(rel);
    }
  };
  const root = new URL('..', import.meta.url).pathname;
  for (const dir of ['src', 'overlays']) visit(`${root}/${dir}`, dir);
  return offenders.filter((file) => file !== 'src/client/ui/Select.tsx');
}

test('Select core rules own appearance, chevron clearance and non-clipping wrapper', () => {
  const base = ruleBodies(css, '.multica-select-control > .multica-select');
  assert.equal(base.length, 1, 'exactly one base .multica-select-control > .multica-select rule');
  assert.match(base[0]!, /(?:-webkit-)?appearance:\s*none/);
  assert.match(base[0]!, /\bappearance:\s*none/);
  assert.match(base[0]!, /height:\s*var\(--multica-control-h\)/);
  assert.match(base[0]!, /min-height:\s*0\b/);
  assert.match(base[0]!, /padding:\s*0\s+32px\s+0\s+12px/);
  assert.match(base[0]!, /padding-block:\s*0\b|padding:\s*0\s/);
  assert.match(base[0]!, /border:\s*1px\s+solid\s+var\(--multica-input-border\)/);
  assert.match(base[0]!, /border-radius:\s*var\(--multica-radius-1\)/);
  assert.match(base[0]!, /color:\s*var\(--multica-text\)/);
  assert.match(base[0]!, /background(?:-color)?:\s*var\(--multica-input-bg\)/);
  assert.match(base[0]!, /text-overflow:\s*ellipsis/);

  const wrapperRules = ruleBodies(css, '.multica-select-control');
  assert.equal(wrapperRules.length, 1, 'one .multica-select-control layout rule');
  assert.doesNotMatch(wrapperRules[0]!, /overflow:\s*hidden/, 'wrapper must not clip focus ring');
  assert.match(wrapperRules[0]!, /position:\s*relative/);

  assert.ok(ruleBodies(css, '.multica-select-control > svg').some((body) => /pointer-events:\s*none/.test(body) && /position:\s*absolute/.test(body)), 'chevron svg sits above select without stealing clicks');
  assert.ok(ruleBodies(css, '.multica-select-prefix').some((body) => /pointer-events:\s*none/.test(body)), 'prefix span does not steal clicks');
  assert.ok(ruleBodies(css, '.multica-select-control:has(> select:disabled)').some((body) => /opacity:\s*0\.48/.test(body)), 'disabled wrapper dims select and chevron together to 0.48');
  const errorRules = [...ruleBodies(css, '.multica-select[aria-invalid="true"]'), ...ruleBodies(css, '.multica-select-control > select[aria-invalid="true"]')];
  assert.ok(errorRules.some((body) => /border-color:\s*var\(--multica-danger\)/.test(body)), 'error border rule targets select');
  const optionRules = ruleBodies(css, '.multica-select option');
  assert.ok(optionRules.some((body) => /color:\s*var\(--multica-text\)/.test(body) && /background(?:-color)?:\s*var\(--multica-input-bg\)/.test(body)), 'option foreground/background tokens');
});

test('Select D-03 cascade order and dead selector cleanup hold', () => {
  const baseAt = css.indexOf('\n.multica-select-control > .multica-select {');
  const compactAt = css.indexOf('\n.multica-select-control > .multica-select-compact {');
  const prefixAt = css.indexOf('\n.multica-select-control-has-prefix > .multica-select {');
  const prefixCompactAt = css.indexOf('\n.multica-select-control-has-prefix > .multica-select-compact {');
  const layoutAt = css.indexOf('.multica-plugin:is([data-layout="narrow"], [data-layout="compact"]) .multica-select-control > .multica-select {');
  assert.ok(baseAt > 0 && compactAt > baseAt, 'compact rule follows base rule');
  assert.ok(prefixAt > compactAt && prefixCompactAt > prefixAt, 'prefix rules follow compact rule');
  assert.ok(layoutAt > prefixCompactAt, 'narrow/compact layout rule follows prefix rules');
  const coarseAt = css.indexOf('@media (pointer: coarse)', layoutAt);
  assert.ok(coarseAt > layoutAt, 'coarse media block follows layout rule');
  const coarseBody = css.slice(coarseAt);
  const coarseRules = [...coarseBody.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
  const coarseBase = coarseRules.filter((m) => m[1]!.includes('.multica-plugin .multica-select-control > .multica-select')).map((m) => m[2]!).join('\n');
  assert.match(coarseBase, /height:\s*var\(--multica-control-h-touch\)/);
  assert.match(coarseBase, /min-height:\s*var\(--multica-control-h-touch\)/);
  assert.ok(coarseRules.some((m) => m[1]!.includes('.multica-plugin:is([data-layout="narrow"], [data-layout="compact"]) .multica-select-control > .multica-select') && /height:\s*var\(--multica-control-h-touch\)/.test(m[2]!) && /min-height:\s*var\(--multica-control-h-touch\)/.test(m[2]!)), 'coarse layout select rule sets 44px height and min-height');
  assert.doesNotMatch(coarseBody, /\.multica-plugin\s+button,\s*\.multica-plugin\s+select,/, 'legacy coarse select min-height selector removed');

  assert.equal(ruleBodies(css, '.multica-select-compact').length, 0, 'legacy standalone low-specificity compact block removed');
  assert.doesNotMatch(css, /\.multica-select-compact[^{]*\{[^}]*font-size:\s*(?:12px|var\(--multica-text-xs\))/, 'compact select must not declare 12px font-size');
  assert.doesNotMatch(css, />\s*label\s*>\s*select/, 'dead > label > select selector');
  assert.doesNotMatch(css, /\.multica-model-field\s*>\s*select/, 'dead .multica-model-field > select selector');
  assert.doesNotMatch(css, /\.multica-property-bar\s*>\s*label/, 'dead .multica-property-bar > label selector');
  assert.doesNotMatch(css, /\.multica-inbox-filters\s+select\s*\{/, 'old .multica-inbox-filters select flex rule removed');
  assert.doesNotMatch(css, /\.multica-agent-form\s+\.multica-form-grid\s*>\s*label/, 'dead agent form grid > label rules removed');

  const selectBlocks = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter((match) => /\.multica-select(?:\b|-control|-prefix)/.test(match[1]!) && !match[1]!.includes('--multica-'));
  assert.ok(selectBlocks.length >= 5);
  for (const block of selectBlocks) {
    const selector = block[1]!.trim();
    const declarations = block[2]!.split(';').map((part) => part.trim()).filter((part) => /^(?:color|background|background-color|border|border-color|outline|outline-color)\s*:/.test(part));
    for (const decl of declarations) {
      assert.doesNotMatch(decl, /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(|var\(--dsw-alias-/i, `non-token color in ${selector}: ${decl}`);
    }
  }
});

test('all business selects go through shared Select (no bare <select> JSX outside Select.tsx)', () => {
  assert.deepEqual(businessSelectTags(), [], 'business <select> JSX tags must be rendered by shared Select');
});

test('radius tiers: controls 8px, nested items 4px, flush structure square, pills only for status', () => {
  assert.match(css, /--multica-radius-sm:\s*4px/);
  assert.match(css, /--multica-radius-1:\s*8px/);
  for (const selector of ['.multica-btn', '.multica-modal', '.multica-popover', '.multica-status-pill', '.multica-latest-run', '.multica-search-input', '.multica-segmented', '.multica-team-tab']) {
    assert.ok(ruleBodies(css, selector).some((body) => /border-radius:\s*var\(--multica-radius-1\)/.test(body)), `${selector} should use the 8px control radius`);
  }
  for (const selector of ['.multica-multi-option', '.multica-multi-chip', '.multica-issue-card', '.multica-model-option', '.multica-segmented-item', '.multica-chat-thread-item', '.multica-related-link', '.multica-model-chips code', '.multica-squad-member-options label']) {
    assert.ok(ruleBodies(css, selector).some((body) => /border-radius:\s*var\(--multica-radius-sm\)/.test(body)), `${selector} should use the 4px nested radius`);
  }
  for (const selector of ['.multica-team-list-row', '.multica-runtime-agent-row', '.multica-chat-panel']) {
    assert.ok(ruleBodies(css, selector).some((body) => /border-radius:\s*0\b/.test(body)), `${selector} is flush and must stay square`);
  }
  assert.match(ruleBodies(css, '.multica-chat-panel')[0]!, /border:\s*0;/);
  const pillOwners = [...componentCss.matchAll(/([^{}]+)\{[^{}]*border-radius:\s*var\(--multica-radius-pill\)/g)].map((match) => match[1]!.trim());
  assert.deepEqual(pillOwners.sort(), ['.multica-badge, .multica-status-badge', '.multica-chat-running-dot', '.multica-top-nav-count, .multica-unread-badge'].sort());
  assert.doesNotMatch(componentCss, /border-radius:\s*initial/);
});
