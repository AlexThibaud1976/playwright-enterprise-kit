/**
 * Playwright Enterprise Kit - Sanity test
 *
 * Verifies that the framework is correctly configured and that the target
 * application answers. It makes no assumption about the application, so it
 * passes against the bundled demo app as well as against your own BASE_URL -
 * keep it as the first check of every environment.
 *
 * Select it with its tag:  npx playwright test --grep @sanity
 */

// Use the kit fixtures (not @playwright/test directly) so the same test runs
// locally or on BrowserStack depending on the credentials present.
import { test, expect } from '../../test-fixtures';
import { captureEvidence } from '../../utils/helpers';

test.describe('Sanity - Framework health check', { tag: '@sanity' }, () => {
  test('Homepage loads successfully', async ({ page }, testInfo) => {
    // '/' is resolved against baseURL (playwright.config.ts <- BASE_URL)
    const response = await page.goto('/');

    expect(response?.ok(), `GET / answered ${response?.status()}`).toBeTruthy();
    await expect(page).toHaveTitle(/.+/); // any non-empty title

    // Capture evidence (optional, for Xray reports)
    await captureEvidence(page, testInfo, 'homepage-loaded');
  });

  test('Page responds within timeout', async ({ page }) => {
    const start = Date.now();
    await page.goto('/');
    const duration = Date.now() - start;

    // The page must load in less than 30 seconds
    expect(duration, `Page load time: ${duration}ms`).toBeLessThan(30000);
  });
});
