/**
 * Playwright Enterprise Kit - Base Page Object
 *
 * All Page Objects in your project should extend this class.
 * It provides common behaviours: navigation, waiting, screenshots.
 *
 * Usage:
 *   import { BasePage } from './base.page';
 *
 *   export class LoginPage extends BasePage {
 *     readonly emailInput = this.page.getByLabel('Email');
 *     readonly passwordInput = this.page.getByLabel('Password');
 *     readonly submitButton = this.page.getByRole('button', { name: 'Sign in' });
 *
 *     async login(email: string, password: string) {
 *       await this.emailInput.fill(email);
 *       await this.passwordInput.fill(password);
 *       await this.submitButton.click();
 *     }
 *   }
 *
 * A complete example lives next to this file: login.page.ts, dashboard.page.ts.
 *
 * Locators: prefer the user-facing ones (getByRole, getByLabel, getByText) to
 * CSS selectors - they survive markup changes and double as accessibility checks.
 * Waiting: do not wait for 'networkidle' or fixed delays; Playwright actions and
 * web-first assertions (expect(locator).toBeVisible()...) wait on their own.
 */

import { Page, Locator, expect } from '@playwright/test';
import { wait } from '../utils/helpers';

export abstract class BasePage {
  constructor(protected readonly page: Page) {}

  /**
   * Navigates to a relative path or absolute URL.
   */
  async navigate(path: string): Promise<void> {
    await this.page.goto(path);
  }

  /**
   * Asserts that the page title matches the given pattern.
   */
  async expectTitle(pattern: string | RegExp): Promise<void> {
    await expect(this.page).toHaveTitle(pattern);
  }

  /**
   * Asserts that the current URL matches the given pattern.
   */
  async expectUrl(pattern: string | RegExp): Promise<void> {
    await expect(this.page).toHaveURL(pattern);
  }

  /**
   * Waits for an element to become visible.
   */
  async waitForElement(locator: Locator, timeout = 10000): Promise<void> {
    await locator.waitFor({ state: 'visible', timeout });
  }

  /**
   * Takes a screenshot of the current page.
   * @returns Screenshot buffer
   */
  async screenshot(options?: { fullPage?: boolean }): Promise<Buffer> {
    return this.page.screenshot({ fullPage: options?.fullPage ?? false });
  }

  /**
   * Waits for a fixed delay.
   * @deprecated Prefer explicit assertions whenever possible.
   */
  protected async wait(ms: number): Promise<void> {
    await wait(ms);
  }

  /**
   * Returns the current URL.
   */
  get url(): string {
    return this.page.url();
  }
}
