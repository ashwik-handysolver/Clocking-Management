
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

test('TC_DASH_003 - Verify Hours by day date filters', async ({ page }) => {

  const weekButton = page.getByRole('button', {
    name: 'Week',
    exact: true
  });

  const monthButton = page.getByRole('button', {
    name: 'Month',
    exact: true
  });

  const customButton = page.getByRole('button', {
    name: 'Custom',
    exact: true
  });

  // Verify Week filter
  await expect(weekButton).toBeVisible();
  await weekButton.click();

  // Verify Month filter
  await expect(monthButton).toBeVisible();
  await monthButton.click();

  // Open Custom date filter
  await expect(customButton).toBeVisible();
  await customButton.click();

  // Locate the dynamically displayed date range
  const dateRangeButton = page.getByRole('button', {
    name: /^\d{1,2} \w+ – \d{1,2} \w+ \d{4}$/
  });

  await expect(dateRangeButton).toBeVisible();
  await dateRangeButton.click();

  // Verify calendar navigation
  const previousMonthButton = page.getByRole('button', {
    name: 'Previous month'
  });

  await expect(previousMonthButton).toBeVisible();
  await previousMonthButton.click();

  await expect(previousMonthButton).toBeVisible();

});
});