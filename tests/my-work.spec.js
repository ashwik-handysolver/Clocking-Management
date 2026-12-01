
import { test, expect } from '@playwright/test';

test.describe('Clockwork My Work Tests', () => {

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

  test('TC_WORK_001 - Verify My Work navigation', async ({ page }) => {

    await page.getByRole('link', { name: 'My work' }).click();

    await expect(page).toHaveURL(/my/);

    await expect(
      page.getByText('My work', { exact: true }).first()
    ).toBeVisible();

  });

  test('TC_WORK_002 - Verify My Work tabs are accessible', async ({ page }) => {

    await page.getByRole('link', { name: 'My work' }).click();

    const assignedToMe = page.getByRole('button', {
      name: 'Assigned to me'
    });

    const assignedByMe = page.getByRole('button', {
      name: 'Assigned by me'
    });

    const completed = page.getByRole('button', {
      name: 'Completed'
    });

    await expect(assignedToMe).toBeVisible();
    await expect(assignedByMe).toBeVisible();
    await expect(completed).toBeVisible();

    await assignedToMe.click();
    await assignedByMe.click();
    await completed.click();

    await expect(completed).toBeVisible();

  });

});
