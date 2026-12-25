/**
 * Playwright Enterprise Kit - Example Page Object: sign-in page of the demo app
 *
 * A Page Object holds the locators and the user actions of one page, so the
 * tests read like scenarios and a markup change is fixed in a single place.
 * Copy this file as a starting point for your own pages.
 */

import { BasePage } from './base.page';

export class LoginPage extends BasePage {
  readonly heading = this.page.getByRole('heading', { name: 'Sign in' });
  readonly emailInput = this.page.getByLabel('Email');
  readonly passwordInput = this.page.getByLabel('Password');
  readonly submitButton = this.page.getByRole('button', { name: 'Sign in' });
  readonly errorMessage = this.page.getByRole('alert');

  async goto(): Promise<void> {
    await this.navigate('/login/');
  }

  async login(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }
}
