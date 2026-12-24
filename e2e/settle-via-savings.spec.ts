import { test, expect } from '@playwright/test';

// Requires (env): ADMIN_EMAIL, ADMIN_PASSWORD — a fund-admin account.
// Requires (DB): migrations 0033/0034 applied, and a seeded test member with
// savings + an approved personal loan to settle.
test('Admin settles a defaulted loan via savings and sees it marked repaid', async ({ page }) => {
  await page.goto('/auth');
  await page.locator("input[type='email']").fill(process.env.ADMIN_EMAIL!);
  await page.locator("input[type='password']").fill(process.env.ADMIN_PASSWORD!);
  await page.locator("button[type='submit']").click();

  await page.goto('/admin/personal-loans');
  await page.getByRole('tab', { name: 'Settle' }).click();
  await page.getByRole('button', { name: 'Settle via Savings' }).click();
  await page.getByRole('button', { name: 'Settle', exact: true }).click();

  await expect(page.getByText('Settlement complete')).toBeVisible();
});
