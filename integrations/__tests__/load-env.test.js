const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { loadEnvFiles, isPlaceholder } = require('../lib/load-env');

function kitRoot(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-env-'));
  for (const [name, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), content);
  return dir;
}

test('.env is loaded into the environment', () => {
  const rootDir = kitRoot({ '.env': 'BASE_URL=https://app.test\nSLACK_WEBHOOK_URL="https://hooks.test/x"\n' });
  const env = {};
  const report = loadEnvFiles({ rootDir, env });
  assert.strictEqual(env.BASE_URL, 'https://app.test');
  assert.strictEqual(env.SLACK_WEBHOOK_URL, 'https://hooks.test/x');
  assert.deepStrictEqual(report.files.map((f) => f.file), ['.env']);
  assert.deepStrictEqual(report.files[0].loaded, ['BASE_URL', 'SLACK_WEBHOOK_URL']);
});

test('variables already set in the environment always win', () => {
  const rootDir = kitRoot({ '.env': 'BASE_URL=https://from-file.test\nHEADLESS=false\n' });
  const env = { BASE_URL: 'https://from-ci.test' };
  const report = loadEnvFiles({ rootDir, env });
  assert.strictEqual(env.BASE_URL, 'https://from-ci.test');
  assert.strictEqual(env.HEADLESS, 'false');
  assert.deepStrictEqual(report.files[0].loaded, ['HEADLESS']);
});

test('.env.local takes precedence over .env', () => {
  const rootDir = kitRoot({ '.env': 'BASE_URL=https://shared.test\nA=1\n', '.env.local': 'BASE_URL=https://mine.test\n' });
  const env = {};
  loadEnvFiles({ rootDir, env });
  assert.strictEqual(env.BASE_URL, 'https://mine.test');
  assert.strictEqual(env.A, '1');
});

test('placeholders copied from the example files are ignored, never used as credentials', () => {
  const rootDir = kitRoot({
    '.env': [
      'JIRA_URL=https://yourcompany.atlassian.net',
      'JIRA_USER=your.email@example.com',
      'XRAY_CLIENT_ID=your_xray_client_id',
      'XRAY_CLIENT_SECRET=your_xray_client_secret',
      'JIRA_PROJECT_KEY=MYPROJECT',
      'TEST_USER_EMAIL=test@example.com',
    ].join('\n'),
  });
  const env = {};
  const report = loadEnvFiles({ rootDir, env });
  assert.deepStrictEqual(report.files[0].ignoredPlaceholders, [
    'JIRA_URL', 'JIRA_USER', 'XRAY_CLIENT_ID', 'XRAY_CLIENT_SECRET',
  ]);
  assert.strictEqual(env.XRAY_CLIENT_ID, undefined);
  assert.strictEqual(env.JIRA_PROJECT_KEY, 'MYPROJECT');
  assert.strictEqual(env.TEST_USER_EMAIL, 'test@example.com');

  // ...so an unedited copy of .env.example does not switch Xray on
  const { createRegistry } = require('..');
  const registry = createRegistry({ env, rootDir: path.resolve(__dirname, '..', '..'), config: {} });
  assert.deepStrictEqual(registry.resolveList('test-management'), []);
});

test('.env.browserstack is opt-in (extra), not loaded by default', () => {
  const rootDir = kitRoot({
    '.env': 'BASE_URL=https://app.test\n',
    '.env.browserstack': 'BROWSERSTACK_USERNAME=alice\nBROWSERSTACK_ACCESS_KEY=k3y\nBS_PROJECT_NAME=My Project\n',
  });

  const plain = {};
  loadEnvFiles({ rootDir, env: plain });
  assert.strictEqual(plain.BROWSERSTACK_USERNAME, undefined);

  const browserstack = {};
  loadEnvFiles({ rootDir, env: browserstack, extra: ['.env.browserstack'] });
  assert.strictEqual(browserstack.BROWSERSTACK_USERNAME, 'alice');
  assert.strictEqual(browserstack.BS_PROJECT_NAME, 'My Project'); // unquoted value with a space
  assert.strictEqual(browserstack.BASE_URL, 'https://app.test');
});

test('PEK_ENV_FILE=none disables loading, a list replaces the defaults', () => {
  const rootDir = kitRoot({ '.env': 'A=1\n', '.env.staging': 'A=staging\nB=2\n' });

  const off = { PEK_ENV_FILE: 'none' };
  assert.deepStrictEqual(loadEnvFiles({ rootDir, env: off }), { disabled: true, files: [] });
  assert.strictEqual(off.A, undefined);

  const custom = { PEK_ENV_FILE: '.env.staging' };
  loadEnvFiles({ rootDir, env: custom });
  assert.strictEqual(custom.A, 'staging');
  assert.strictEqual(custom.B, '2');
});

test('a UTF-8 BOM, comments, empty values and a missing file are handled', () => {
  const rootDir = kitRoot({ '.env': '\uFEFF# comment\nFIRST=one\nEMPTY=\n  # another\nLAST=two # trailing\n' });
  const env = {};
  loadEnvFiles({ rootDir, env });
  assert.strictEqual(env.FIRST, 'one');
  assert.strictEqual(env.LAST, 'two');
  assert.ok(!('EMPTY' in env));

  const none = {};
  assert.deepStrictEqual(loadEnvFiles({ rootDir: kitRoot({}), env: none }).files, []);
  assert.deepStrictEqual(none, {});
});

test('isPlaceholder only matches the example-file patterns', () => {
  for (const v of ['your_token', 'your.email@example.com', 'https://yourcompany.atlassian.net', 'Your_Key']) {
    assert.ok(isPlaceholder(v), v);
  }
  for (const v of ['test@example.com', 'MYPROJECT', 'https://acme.atlassian.net', 'yourself', 'password123']) {
    assert.ok(!isPlaceholder(v), v);
  }
});
