import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
});
