
import { test, expect } from '@playwright/test';

test.describe('Clockwork Logout Tests', () => {

  test('TC_LOGOUT_001 - Verify user can log out successfully', async ({ page }) => {
    const email = process.env.CLOCKWORK_TEST_EMAIL;
    const password = process.env.CLOCKWORK_TEST_PASSWORD;

    expect(email, 'Test email must be configured').toBeTruthy();
    expect(password, 'Test password must be configured').toBeTruthy();

    // Login
    await page.goto('/');

    await page.getByRole('textbox', { name: 'Email* (required)' }).fill(email);
    await page.getByRole('textbox', { name: 'Password* (required)' }).fill(password);
    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(page).toHaveURL(/dashboard/);

    // Open profile menu and sign out
    await page.getByRole('button', { name: 'Profile menu' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();

    // Verify logout
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();

    // Verify dashboard cannot be accessed after logout
    await page.goto('/dashboard/');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  });

});
