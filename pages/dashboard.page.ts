/**
 * Playwright Enterprise Kit - Example Page Object: dashboard of the demo app
 */

import type { Locator } from '@playwright/test';
import { BasePage } from './base.page';

export type TaskFilter = 'All' | 'Open' | 'Done';

export class DashboardPage extends BasePage {
  readonly heading = this.page.getByRole('heading', { name: 'Dashboard' });
  readonly signedInUser = this.page.getByRole('navigation', { name: 'Account' });
  readonly signOutButton = this.page.getByRole('button', { name: 'Sign out' });
  readonly newTaskInput = this.page.getByLabel('New task');
  readonly addTaskButton = this.page.getByRole('button', { name: 'Add task' });
  readonly addTaskError = this.page.getByRole('alert');
  readonly progress = this.page.getByRole('status');
  readonly tasks = this.page.getByRole('list', { name: 'Tasks' }).getByRole('listitem');

  async goto(): Promise<void> {
    await this.navigate('/dashboard/');
  }

  /** The list item of one task, found by its title. */
  task(title: string): Locator {
    return this.tasks.filter({ hasText: title });
  }

  async addTask(title: string): Promise<void> {
    await this.newTaskInput.fill(title);
    await this.addTaskButton.click();
  }

  async completeTask(title: string): Promise<void> {
    await this.task(title).getByRole('checkbox').check();
  }

  async filterBy(filter: TaskFilter): Promise<void> {
    await this.page.getByRole('group', { name: 'Filter tasks' }).getByRole('button', { name: filter, exact: true }).click();
  }

  async signOut(): Promise<void> {
    await this.signOutButton.click();
  }
}
