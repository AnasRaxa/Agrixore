import { expect, test, type Page } from '@playwright/test';

async function onboard(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: /English/ }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Skip' }).click();
}

test('a field can be added and survives a reload', async ({ page }) => {
  await onboard(page);
  await page.getByRole('link', { name: 'My fields' }).click();
  await page.getByLabel('Field name').fill('North field');
  await page.getByLabel('Area').fill('2.5');
  await page.getByRole('button', { name: 'Add field' }).click();
  await expect(page.getByText('North field')).toBeVisible(); // saved before reloading
  await page.reload();
  await expect(page.getByText('North field')).toBeVisible();
  await page.screenshot({ path: 'test-results/fields-en.png', fullPage: true });
});

test('main screens open without crashing', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await onboard(page);
  for (const path of ['/', '/scan', '/weather', '/mandi', '/history', '/settings', '/fields']) {
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
  }
  expect(errors).toEqual([]);
});
