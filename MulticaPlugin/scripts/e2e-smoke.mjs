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

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.screenshot({ path: path.join(output, 'initial.png'), fullPage: true });
  await openMultica(page);
  await page.screenshot({ path: path.join(output, 'workbench-1280.png'), fullPage: true });
  await page.locator('.multica-plugin button[aria-label="Team"]').click();
  await page.getByRole('tab', { name: 'Runtimes', exact: true }).click();
  await page.getByText(/尚未检测到 Runtime|No runtimes detected/).waitFor();
  const language = page.locator('.multica-plugin button[aria-label="Switch to English"], .multica-plugin button[aria-label="切换到中文"]');
  await language.click();
  await page.getByText(/No runtimes detected|尚未检测到 Runtime/).waitFor();
  await page.getByRole('button', { name: /Return to DSH conversation|返回 DSH 对话/ }).click();
  await page.locator('.multica-plugin').waitFor({ state: 'detached' });
  await openMultica(page);
  await page.getByRole('tab', { name: 'Runtimes', exact: true }).waitFor();
  await page.reload({ waitUntil: 'domcontentloaded' });
  await openMultica(page);
  await page.setViewportSize({ width: 375, height: 720 });
  await page.screenshot({ path: path.join(output, 'workbench-375.png'), fullPage: true });
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    panels: document.querySelectorAll('.multica-plugin').length,
  }));
  if (dimensions.document > dimensions.viewport + 1) throw new Error(`Horizontal overflow: ${JSON.stringify(dimensions)}`);
  if (dimensions.panels !== 1) throw new Error(`Duplicate Multica panels: ${dimensions.panels}`);
  if (errors.length) throw new Error(`Browser errors: ${errors.join('\n')}`);
  writeFileSync(path.join(output, 'result.json'), `${JSON.stringify({ ok: true, dimensions, errors, screenshots: ['workbench-1280.png', 'workbench-375.png'] }, null, 2)}\n`);
  console.log(`DSH workbench smoke passed; evidence=${output}`);
} catch (cause) {
  await page.screenshot({ path: path.join(output, 'failure.png'), fullPage: true }).catch(() => {});
  writeFileSync(path.join(output, 'failure.txt'), String(cause instanceof Error ? cause.stack : cause));
  throw cause;
} finally {
  await browser.close();
}
