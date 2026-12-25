/**
 * Playwright Enterprise Kit - Example: a user journey on the demo dashboard
 *
 * Runs against the bundled demo app:  npm run test:demo
 *
 * What it shows:
 *   - a shared precondition (signed-in user) in test.beforeEach
 *   - test.step() to make the report read like the scenario
 *   - assertions on lists, counters and state (checked, pressed)
 *   - independent tests: each one starts from the same four tasks
 */

import { test, expect } from '../../test-fixtures';
import { LoginPage } from '../../pages/login.page';
import { DashboardPage } from '../../pages/dashboard.page';
import { captureEvidence } from '../../utils/helpers';

const EMAIL = process.env.TEST_USER_EMAIL || 'demo@example.com';
const PASSWORD = process.env.TEST_USER_PASSWORD || 'demo1234';

test.describe('Dashboard', () => {
  let dashboard: DashboardPage;

  test.beforeEach(async ({ page }) => {
    const loginPage = new LoginPage(page);
    await loginPage.goto();
    await loginPage.login(EMAIL, PASSWORD);
    dashboard = new DashboardPage(page);
    await expect(dashboard.heading).toBeVisible();
  });

  test('lists the release tasks with their progress', { tag: '@smoke' }, async () => {
    await expect(dashboard.tasks).toHaveCount(4);
    await expect(dashboard.progress).toHaveText('2 of 4 tasks done');
    await expect(dashboard.task('Run the regression suite').getByRole('checkbox')).toBeChecked();
    await expect(dashboard.task('Deploy to staging').getByRole('checkbox')).not.toBeChecked();
  });

  test('adds a task and completes it', async ({ page }, testInfo) => {
    const title = 'Update the changelog';

    await test.step('Add the task', async () => {
      await dashboard.addTask(title);
      await expect(dashboard.tasks).toHaveCount(5);
      await expect(dashboard.task(title)).toBeVisible();
      await expect(dashboard.progress).toHaveText('2 of 5 tasks done');
      await expect(dashboard.newTaskInput).toBeEmpty();
    });

    await test.step('Mark it as done', async () => {
      await dashboard.completeTask(title);
      await expect(dashboard.task(title)).toContainText('Done');
      await expect(dashboard.progress).toHaveText('3 of 5 tasks done');
    });

    await captureEvidence(page, testInfo, 'task-completed');
  });

  test('refuses a task without a title', async () => {
    await dashboard.addTaskButton.click();
    await expect(dashboard.addTaskError).toHaveText('A task needs a title.');
    await expect(dashboard.tasks).toHaveCount(4);
  });

  test('filters open and done tasks', async () => {
    await dashboard.filterBy('Open');
    await expect(dashboard.tasks).toHaveText(['Deploy to staging', 'Notify the support team']);

    await dashboard.filterBy('Done');
    await expect(dashboard.tasks).toHaveCount(2);
    await expect(dashboard.task('Deploy to staging')).toBeHidden();

    await dashboard.filterBy('All');
    await expect(dashboard.tasks).toHaveCount(4);
  });

  test('signs out', async ({ page }) => {
    await dashboard.signOut();
    await expect(new LoginPage(page).heading).toBeVisible();

    // The session is gone: the dashboard is no longer reachable
    await dashboard.goto();
    await expect(new LoginPage(page).heading).toBeVisible();
  });
});
