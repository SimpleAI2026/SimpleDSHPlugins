export async function dismissPreviewNotice(page) {
  const button = page.getByRole('button', { name: /^(继续|Continue)$/ });
  const visible = await button.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false);
  if (visible) await button.click();
}

export async function dismissOnboarding(page) {
  const close = page.getByRole('button', { name: /^(关闭|Close)$/ });
  const visible = await close.waitFor({ state: 'visible', timeout: 2000 }).then(() => true).catch(() => false);
  if (visible) await close.click();
}

export async function openMultica(page) {
  await dismissPreviewNotice(page);
  await dismissOnboarding(page);
  await page.getByRole('button', { name: 'Multica', exact: true }).click({ timeout: 5000 });
  await page.locator('.multica-plugin').waitFor({ state: 'visible' });
  await dismissOnboarding(page);
}
