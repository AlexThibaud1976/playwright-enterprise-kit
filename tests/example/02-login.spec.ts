/**
 * Playwright Enterprise Kit - Example: sign-in scenarios with a Page Object
 *
 * Runs against the bundled demo app:  npm run test:demo
 * It is an example to copy, not a test of your application: once your own
 * tests exist, delete tests/example/ and the demo Page Objects in pages/.
 *
 * What it shows:
 *   - a Page Object (pages/login.page.ts) instead of selectors in the test
 *   - user-facing locators (getByRole, getByLabel) and web-first assertions
 *   - tags (@smoke) to select scenarios:  npx playwright test --grep @smoke
 *   - evidence screenshots attached to the report (and to Xray when enabled)
 *   - credentials read from the environment, never hard-coded real ones
 */

// Import from the kit fixtures (not @playwright/test) so the same test runs on
// local browsers or on a cloud grid, depending on the active configuration.
import { test, expect } from '../../test-fixtures';
import { LoginPage } from '../../pages/login.page';
import { DashboardPage } from '../../pages/dashboard.page';
import { captureEvidence, generateUserData } from '../../utils/helpers';

// The demo account. For your application, put real test accounts in .env
// (TEST_USER_EMAIL / TEST_USER_PASSWORD) or in your CI secrets.
const EMAIL = process.env.TEST_USER_EMAIL || 'demo@example.com';
const PASSWORD = process.env.TEST_USER_PASSWORD || 'demo1234';

test.describe('Sign in', () => {
  let loginPage: LoginPage;

  test.beforeEach(async ({ page }) => {
    loginPage = new LoginPage(page);
    await loginPage.goto();
  });

  test('shows the sign-in form', async () => {
    await expect(loginPage.heading).toBeVisible();
    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
    await expect(loginPage.submitButton).toBeEnabled();
    await expect(loginPage.errorMessage).toBeHidden();
  });

  test('signs in with valid credentials', { tag: '@smoke' }, async ({ page }, testInfo) => {
    // To link this scenario to your test management tool, see the
    // "Linking a test" section of the README (test_key, qase_id, C123...).
    await loginPage.login(EMAIL, PASSWORD);

    const dashboard = new DashboardPage(page);
    await expect(dashboard.heading).toBeVisible();
    await expect(dashboard.signedInUser).toContainText(EMAIL);
    await captureEvidence(page, testInfo, 'signed-in');
  });

  test('rejects invalid credentials', async ({ page }, testInfo) => {
    const { email } = generateUserData(); // unique, unknown account
    await loginPage.login(email, 'wrong-password');

    await expect(loginPage.errorMessage).toHaveText('Invalid email or password.');
    await expect(loginPage.heading).toBeVisible(); // still on the sign-in page
    await captureEvidence(page, testInfo, 'sign-in-rejected');
  });

  test('requires both fields', async () => {
    await loginPage.submitButton.click();
    await expect(loginPage.errorMessage).toHaveText('Email and password are required.');
  });

  test('sends anonymous visitors back to the sign-in page', async ({ page }) => {
    await new DashboardPage(page).goto();
    await expect(loginPage.heading).toBeVisible();
  });
});
