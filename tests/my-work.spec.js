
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

  
test('TC_WORK_002 - Verify My Work tabs are accessible and selectable', async ({ page }) => {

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

  // Verify all tabs are visible
  await expect(assignedToMe).toBeVisible();
  await expect(assignedByMe).toBeVisible();
  await expect(completed).toBeVisible();

  // Verify Assigned to me selection
  await assignedToMe.click();
  await expect(assignedToMe).toHaveAttribute('aria-pressed', 'true');
  await expect(assignedByMe).toHaveAttribute('aria-pressed', 'false');
  await expect(completed).toHaveAttribute('aria-pressed', 'false');

  // Verify Assigned by me selection
  await assignedByMe.click();
  await expect(assignedByMe).toHaveAttribute('aria-pressed', 'true');

  // Verify Completed selection
  await completed.click();
  await expect(completed).toHaveAttribute('aria-pressed', 'true');

});
test('TC_WORK_003 - Verify My Work filters', async ({ page }) => {

  // Navigate to My Work
  await page.getByRole('link', { name: 'My work' }).click();

  // Search subtasks
  await page.getByRole('textbox', { name: 'Search subtasks' }).fill('test');

  // Open Client filter
  await page.getByRole('button', { name: 'Client' }).click();

  // Select Client option
  await page.locator('.flex.cursor-pointer.items-center.gap-2.rounded-xl.px-2\\.5.py-2.text-sm.transition-colors.bg-stone-100 > .min-w-0').click();

  // Open Due date filter
  await page.getByRole('button', { name: 'Due date' }).click();

  // Select Status
  await page.getByText('Status').click();

});
});
