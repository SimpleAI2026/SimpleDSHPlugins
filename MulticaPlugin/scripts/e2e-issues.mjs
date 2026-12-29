#!/usr/bin/env node
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openMultica } from './e2e-helpers.mjs';

const baseUrl = process.env.DSH_WEB_URL;
if (!baseUrl) throw new Error('DSH_WEB_URL is required');
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = path.join(root, '.cache/e2e');
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const title = `Issue E2E export ${crypto.randomUUID().slice(0, 8)}`;
try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.getByRole('button', { name: 'New issue', exact: true }).click();
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Description').fill('Initial **Markdown** description.');
  await page.getByLabel('Priority', { exact: true }).selectOption('high');
  await page.getByRole('button', { name: 'Create issue', exact: true }).click();
  await page.locator('.multica-issue-detail h1').filter({ hasText: title }).waitFor();
  const identifier = await page.locator('.multica-detail-header > strong').textContent();
  if (!identifier) throw new Error('Issue identifier missing');

  const description = page.getByLabel('Issue description');
  await description.fill('Updated description with **Markdown**.');
  await page.getByRole('button', { name: 'Save description' }).click();
  await page.getByText('Updated description with', { exact: false }).waitFor();
  await page.getByLabel('Leave a comment').fill('**Review complete.**');
  await page.getByRole('button', { name: 'Comment', exact: true }).click();
  await page.locator('.multica-comment').filter({ hasText: 'Review complete.' }).waitFor();
  await page.locator('input[type="file"]').setInputFiles({ name: 'notes.md', mimeType: 'text/markdown', buffer: Buffer.from('# Synthetic notes\n') });
  await page.getByRole('button', { name: 'notes.md', exact: true }).waitFor();
  await page.screenshot({ path: path.join(output, 'issue-detail.png'), fullPage: true });

  await page.getByRole('button', { name: 'Close issue' }).click();
  await page.getByRole('button', { name: 'Board', exact: true }).click();
  const card = page.locator('.multica-issue-card').filter({ hasText: title });
  const target = page.locator('.multica-board-column[aria-label^="In Progress "]');
  await card.dragTo(target);
  await target.filter({ hasText: title }).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.locator('.multica-issue-card').filter({ hasText: title }).waitFor();
  await page.locator('.multica-issue-card').filter({ hasText: title }).getByRole('button').click();
  await page.locator('.multica-comment').filter({ hasText: 'Review complete.' }).waitFor();
  await page.getByRole('button', { name: 'notes.md', exact: true }).waitFor();

  await page.locator('.multica-plugin button[aria-label="Issues"]').focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('.multica-team-tabs').waitFor();
  await page.locator('.multica-plugin button[aria-label="Team"]').focus();
  await page.keyboard.press('ArrowLeft');
  await page.locator('.multica-issue-surface').waitFor();
  await page.setViewportSize({ width: 900, height: 800 });
  await page.screenshot({ path: path.join(output, 'issue-900.png'), fullPage: true });
  await page.setViewportSize({ width: 640, height: 800 });
  await page.screenshot({ path: path.join(output, 'issue-640.png'), fullPage: true });
  const dimensions = await page.evaluate(() => ({ viewport: window.innerWidth, document: document.documentElement.scrollWidth }));
  if (dimensions.document > dimensions.viewport + 1) throw new Error(`Horizontal overflow: ${JSON.stringify(dimensions)}`);

  await page.getByRole('button', { name: 'Close issue' }).click();
  await page.getByRole('button', { name: 'New issue', exact: true }).click();
  await page.keyboard.press('Shift+Tab');
  const focusInside = await page.evaluate(() => document.querySelector('.multica-modal')?.contains(document.activeElement));
  if (!focusInside) throw new Error('Modal focus escaped the dialog');
  await page.keyboard.press('Escape');
  await page.locator('.multica-modal').waitFor({ state: 'detached' });
  const focusRestored = await page.evaluate(() => document.activeElement?.textContent?.includes('New issue'));
  if (!focusRestored) throw new Error('Modal trigger focus was not restored');

  await page.getByRole('button', { name: 'New issue', exact: true }).click();
  await page.getByLabel('Title').fill('Disposable E2E issue');
  await page.getByRole('button', { name: 'Create issue', exact: true }).click();
  await page.getByRole('button', { name: 'More issue actions', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete permanently', exact: true }).click();
  await page.locator('.multica-issue-detail').waitFor({ state: 'detached' });
  if (await page.getByText('Disposable E2E issue', { exact: true }).count()) throw new Error('Deleted issue remains visible');

  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  writeFileSync(path.join(output, 'issues-result.json'), `${JSON.stringify({ ok: true, identifier, title, checks: ['create', 'edit', 'comment', 'attachment', 'board-drag', 'reload', 'keyboard', 'focus-trap', 'responsive-900-640', 'delete'], errors }, null, 2)}\n`);
  console.log(`Multica Issue E2E passed: ${identifier}; evidence=${output}`);
} catch (cause) {
  await page.screenshot({ path: path.join(output, 'issues-failure.png'), fullPage: true }).catch(() => {});
  writeFileSync(path.join(output, 'issues-failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  await browser.close();
}
