
import { test, expect } from '@playwright/test';

test.describe('Clockwork Dashboard Tests', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/');

    await page.getByRole('textbox', {
      name: 'Email* (required)'
    }).fill(process.env.CLOCKWORK_TEST_EMAIL);

    await page.getByRole('textbox', {
      name: 'Password* (required)'
    }).fill(process.env.CLOCKWORK_TEST_PASSWORD);

    await page.getByRole('button', {
      name: 'Sign in'
    }).click();

    await expect(page).toHaveURL(/dashboard/);
  });

  
test('TC_DASH_001 - Verify dashboard navigation', async ({ page }) => {

  await page.getByRole('link', { name: 'Dashboard' }).click();

  // Verify dashboard route
  await expect(page).toHaveURL(/dashboard/);

  // Verify dashboard title is displayed
  await expect(
    page.getByText('Dashboard', { exact: true }).first()
  ).toBeVisible();

});


  test('TC_DASH_002 - Verify dashboard widgets', async ({ page }) => {

    await expect(page.getByText('Hours by day')).toBeVisible();

    await expect(page.getByText('Monthly target')).toBeVisible();

    await expect(page.getByText('Recent sessions')).toBeVisible();

  });

});
