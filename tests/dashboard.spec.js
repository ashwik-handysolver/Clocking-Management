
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

  // Verify and select Week filter
  await expect(weekButton).toBeVisible();
  await weekButton.click();

  // Verify and select Month filter
  await expect(monthButton).toBeVisible();
  await monthButton.click();

  // Select Custom date range
  await expect(customButton).toBeVisible();
  await customButton.click();
  await customButton.click();

  // Open the date range picker
  await page.getByRole('button', {
    name: 'Nov – 2 Dec 2026'
  }).click();

  // Navigate to the previous month
  await page.getByRole('button', {
    name: 'Previous month'
  }).click();

  // Select custom date range: 1 Nov to 30 Nov
  await page.getByRole('button', {
    name: 'Sunday, 1 Nov'
  }).click();

  await page.getByRole('button', {
    name: 'Monday, 30 Nov'
  }).click();
});

});
