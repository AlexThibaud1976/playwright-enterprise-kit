const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { createRegistry } = require('..');
const { renderDoctor, wantsColor } = require('../lib/doctor-view');

const ROOT = path.resolve(__dirname, '..', '..');
const describe = (env, config = {}) => createRegistry({ env, rootDir: ROOT, config }).describe();
const NO_ENV_FILES = { disabled: false, files: [] };

test('standalone: local grid active, every integration off, points to the demo', () => {
  const view = renderDoctor(describe({}), NO_ENV_FILES);
  assert.match(view, /● local\s+Local browsers\s+active/);
  assert.match(view, /○ slack\s+Slack\s+needs SLACK_WEBHOOK_URL/);
  assert.match(view, /○ xray\s+Xray Cloud \(Jira\)\s+needs XRAY_CLIENT_ID, XRAY_CLIENT_SECRET, JIRA_PROJECT_KEY/);
  assert.match(view, /Env files\s+none found/);
  assert.match(view, /Standalone mode, no account needed\. Try it: npm run test:demo/);
  assert.ok(!view.includes('\u001b['), 'no ANSI codes unless colour is requested');
});

test('active integrations are listed and the dry-run hint names them', () => {
  const view = renderDoctor(
    describe({ SLACK_WEBHOOK_URL: 'https://hooks.test/x', QASE_API_TOKEN: 't', QASE_PROJECT_CODE: 'DEMO' }),
    { disabled: false, files: [{ file: '.env', loaded: ['SLACK_WEBHOOK_URL', 'QASE_API_TOKEN', 'QASE_PROJECT_CODE'], ignoredPlaceholders: [] }] }
  );
  assert.match(view, /● slack\s+Slack\s+active/);
  assert.match(view, /● qase\s+Qase\s+active/);
  assert.match(view, /Env files\s+\.env \(3 variables\)/);
  assert.match(view, /See what would be sent to qase, slack, without sending it: npm run pek:publish -- --dry-run/);
  assert.ok(!view.includes('Standalone mode'));
});

test('configured but not selected -> ready', () => {
  const view = renderDoctor(describe({ SLACK_WEBHOOK_URL: 'https://hooks.test/x', PEK_PUBLISHERS: 'none' }), NO_ENV_FILES);
  assert.match(view, /◐ slack\s+Slack\s+ready \(configured, not selected\)/);
  assert.match(view, /Publishers — who gets notified\s+none \(PEK_PUBLISHERS\)/);
});

test('a remote grid is announced with the way back to local browsers', () => {
  const view = renderDoctor(describe({ BROWSERSTACK_USERNAME: 'u', BROWSERSTACK_ACCESS_KEY: 'k' }), NO_ENV_FILES);
  assert.match(view, /● browserstack\s+BrowserStack Automate\s+active/);
  assert.match(view, /Tests will run on BrowserStack Automate\. Force local browsers with PEK_GRID=local/);
});

test('grid error and ignored placeholders are surfaced, values never are', () => {
  const view = renderDoctor(
    describe({ PEK_GRID: 'lambdatest', SLACK_WEBHOOK_URL: 'https://hooks.test/secret-path' }),
    { disabled: false, files: [{ file: '.env', loaded: [], ignoredPlaceholders: ['XRAY_CLIENT_ID', 'JIRA_URL'] }] }
  );
  assert.match(view, /✖ Grid 'lambdatest' \(set by PEK_GRID\) is not configured: missing LT_USERNAME, LT_ACCESS_KEY/);
  assert.match(view, /! \.env: placeholder values ignored for XRAY_CLIENT_ID, JIRA_URL/);
  assert.match(view, /Fix the grid selection above/);
  assert.ok(!view.includes('secret-path'));
});

test('PEK_ENV_FILE=none is reported', () => {
  assert.match(renderDoctor(describe({}), { disabled: true, files: [] }), /Env files\s+disabled \(PEK_ENV_FILE=none\)/);
});

test('colours: only on a TTY, NO_COLOR and FORCE_COLOR are honoured', () => {
  assert.strictEqual(wantsColor({ isTTY: true }, {}), true);
  assert.strictEqual(wantsColor({ isTTY: false }, {}), false);
  assert.strictEqual(wantsColor({ isTTY: true }, { NO_COLOR: '1' }), false);
  assert.strictEqual(wantsColor({ isTTY: false }, { FORCE_COLOR: '1' }), true);
  assert.ok(renderDoctor(describe({}), NO_ENV_FILES, { color: true }).includes('\u001b[32m●'));
});
