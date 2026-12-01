
import { test, expect } from '@playwright/test';

test.describe('Clockwork Login Tests', () => {

  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

 test('TC_LOGIN_001 - Verify login with valid credentials', async ({ page }) => {
  const email = process.env.CLOCKWORK_TEST_EMAIL;
  const password = process.env.CLOCKWORK_TEST_PASSWORD;

  expect(email, 'Test email must be configured').toBeTruthy();
  expect(password, 'Test password must be configured').toBeTruthy();

  await page.getByRole('textbox', { name: 'Email* (required)' })
    .fill(email);

  await page.getByRole('textbox', { name: 'Password* (required)' })
    .fill(password);

  await page.getByRole('button', { name: 'Sign in' }).click();

  // Verify dashboard loads after successful login
  await expect(page).toHaveURL(/dashboard/);
  await expect(page.getByText('Hours by day')).toBeVisible();
});

  test('TC_LOGIN_002 - Verify login with invalid credentials', async ({ page }) => {
  await page.getByRole('textbox', { name: 'Email* (required)' })
    .fill('invalid@example.com');

  await page.getByRole('textbox', { name: 'Password* (required)' })
    .fill('WrongPassword123');

  await page.getByRole('button', { name: 'Sign in' }).click();

  // Verify the actual authentication error
  await expect(
  page.getByText(/email.*password.*match/i)
).toBeVisible();

  // Verify user remains on login page
  await expect(page.getByRole('button', { name: 'Sign in' }))
    .toBeVisible();
});
  test('TC_LOGIN_003 - Verify empty field validation', async ({ page }) => {
    const email = page.getByRole('textbox', {
      name: 'Email* (required)'
    });

    const password = page.getByRole('textbox', {
      name: 'Password* (required)'
    });

    await page.getByRole('button', { name: 'Sign in' }).click();

    await expect(email).toBeVisible();
    await expect(password).toBeVisible();

    // Verify browser required-field validation
    const emailIsRequired = await email.evaluate(
      element => element.validity.valueMissing
    );

    expect(emailIsRequired).toBeTruthy();
  });

});
