const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseEnv } = require('util');
const { createRegistry } = require('..');
const { loadEnvFiles } = require('../lib/load-env');
const init = require('../../scripts/pek-init');

const ROOT = path.resolve(__dirname, '..', '..');
const providers = createRegistry({ env: {}, rootDir: ROOT, config: {} })
  .list()
  .filter((p) => !['local', 'github-summary'].includes(p.name));

/** A throw-away copy of the files pek:init touches. */
function freshKit() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-init-'));
  for (const rel of ['package.json', '.env.example', '.env.browserstack.example', 'README.md', '.github/CODEOWNERS', '.github/workflows/playwright.yml']) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
    fs.copyFileSync(path.join(ROOT, rel), path.join(dir, rel));
  }
  return dir;
}
const answers = (raw) => init.validateAnswers(raw, providers);
const read = (dir, rel) => fs.readFileSync(path.join(dir, rel), 'utf8');

test('validateAnswers: normalises and rejects bad input', () => {
  const a = answers({ name: 'Acme Web Tests!', baseUrl: 'https://staging.acme.test', integrations: 'Xray, slack ,xray', jiraKey: 'acme', owner: '@acme/qa' });
  assert.strictEqual(a.name, 'acme-web-tests');
  assert.deepStrictEqual(a.integrations, ['xray', 'slack']);
  assert.strictEqual(a.jiraKey, 'ACME');
  assert.strictEqual(a.description, 'End-to-end tests for acme-web-tests');

  assert.strictEqual(answers({ name: 'x' }).baseUrl, 'http://localhost:3000');
  assert.deepStrictEqual(answers({ name: 'x', integrations: 'none' }).integrations, []);
  assert.throws(() => answers({ name: '!!!' }), /Project name is required/);
  assert.throws(() => answers({ name: 'x', baseUrl: 'not a url' }), /not a valid URL/);
  assert.throws(() => answers({ name: 'x', baseUrl: 'ftp://a.test' }), /http:\/\/ or https:\/\//);
  assert.throws(() => answers({ name: 'x', integrations: 'jira' }), /Unknown integration\(s\): jira/);
  assert.throws(() => answers({ name: 'x', jiraKey: '12' }), /Jira project key/);
  assert.throws(() => answers({ name: 'x', owner: 'acme' }), /Code owner/);
});

test('full run: every file is adapted and no example value is left active', () => {
  const dir = freshKit();
  const a = answers({ name: 'acme-web-tests', baseUrl: 'https://staging.acme.test', integrations: 'xray,slack,browserstack', jiraKey: 'ACME', owner: '@acme/qa' });
  const plan = init.planInit(dir, a, providers);
  init.applyPlan(dir, plan);

  const pkg = JSON.parse(read(dir, 'package.json'));
  assert.strictEqual(pkg.name, 'acme-web-tests');
  assert.ok(pkg.scripts.test, 'the rest of package.json is preserved');

  const env = parseEnv(read(dir, '.env'));
  assert.strictEqual(env.BASE_URL, 'https://staging.acme.test');
  assert.strictEqual(env.JIRA_PROJECT_KEY, 'ACME');
  assert.strictEqual(env.XRAY_CLIENT_ID, '');
  assert.strictEqual(env.XRAY_CLIENT_SECRET, '');
  assert.strictEqual(env.SLACK_WEBHOOK_URL, '');
  assert.ok(!('TEAMS_WEBHOOK_URL' in env), 'integrations that were not chosen stay commented');
  assert.match(read(dir, '.env'), /# example: your_xray_client_id\r?\nXRAY_CLIENT_ID=\r?\n/);

  const bs = parseEnv(read(dir, '.env.browserstack'));
  assert.strictEqual(bs.BROWSERSTACK_USERNAME, '');
  assert.strictEqual(bs.BS_PROJECT_NAME, 'acme-web-tests');

  // Loaded for real: nothing is switched on until the user types real values
  const loaded = {};
  loadEnvFiles({ rootDir: dir, env: loaded, extra: ['.env.browserstack'] });
  const registry = createRegistry({ env: loaded, rootDir: ROOT, config: {} });
  assert.strictEqual(registry.resolveGrid().name, 'local');
  assert.deepStrictEqual(registry.resolveList('test-management'), []);
  assert.deepStrictEqual(registry.resolveList('publisher'), []);

  assert.match(read(dir, '.github/workflows/playwright.yml'), /^\s*jiraProjectKey: ACME$/m);
  assert.ok(!/MYPROJECT/.test(read(dir, '.github/workflows/playwright.yml').replace(/^\s*#.*$/gm, '')), 'no placeholder key left outside comments');

  // a workflow copied before the reusable pipeline existed still gets its key
  const legacy = freshKit();
  fs.writeFileSync(path.join(legacy, '.github/workflows/playwright.yml'), 'env:\n  JIRA_PROJECT_KEY: MYPROJECT   # <-- replace\njobs: {}\n');
  init.applyPlan(legacy, init.planInit(legacy, a, providers));
  assert.match(read(legacy, '.github/workflows/playwright.yml'), /^  JIRA_PROJECT_KEY: ACME$/m);
  assert.match(read(dir, '.github/CODEOWNERS'), /^\*\s+@acme\/qa$/m);

  assert.match(read(dir, 'README.md'), /^# acme-web-tests/);
  assert.strictEqual(read(dir, init.KIT_README), read(ROOT, 'README.md'), 'the kit README is kept, unchanged');
});

test('minimal run: only what was asked for changes', () => {
  const dir = freshKit();
  const plan = init.planInit(dir, answers({ name: 'solo', keepReadme: true }), providers);
  assert.deepStrictEqual(plan.map((s) => `${s.action} ${s.file}`), ['write package.json', 'write .env']);
  init.applyPlan(dir, plan);
  assert.strictEqual(read(dir, 'README.md'), read(ROOT, 'README.md'));
  assert.strictEqual(read(dir, '.github/CODEOWNERS'), read(ROOT, '.github/CODEOWNERS'));
  assert.ok(!fs.existsSync(path.join(dir, '.env.browserstack')));
});

test('running it again never overwrites .env or the README', () => {
  const dir = freshKit();
  const a = answers({ name: 'acme', integrations: 'browserstack' });
  init.applyPlan(dir, init.planInit(dir, a, providers));
  fs.writeFileSync(path.join(dir, '.env'), 'BASE_URL=https://mine.test\nSECRET=keep-me\n');
  fs.writeFileSync(path.join(dir, 'README.md'), '# mine\n');

  const second = init.planInit(dir, a, providers);
  assert.deepStrictEqual(second.map((s) => `${s.action} ${s.file}`), ['skip .env', 'skip .env.browserstack', 'skip README.md']);
  init.applyPlan(dir, second);
  assert.match(read(dir, '.env'), /SECRET=keep-me/);
  assert.strictEqual(read(dir, 'README.md'), '# mine\n');

  const forced = init.planInit(dir, { ...a, force: true }, providers);
  assert.ok(forced.some((s) => s.action === 'write' && s.file === '.env'));
});

test('buildEnvFile: variables missing from the example are appended, line endings kept', () => {
  const out = init.buildEnvFile('# header\r\nBASE_URL=http://localhost:3000\r\n# FOO=sample # note\r\n', {
    values: { BASE_URL: 'https://a.test', NEW_ONE: 'x' },
    empty: ['FOO', 'BAR'],
  });
  assert.ok(out.includes('\r\n') && !/[^\r]\n/.test(out), 'CRLF preserved');
  const env = parseEnv(out);
  assert.deepStrictEqual({ ...env }, { BASE_URL: 'https://a.test', FOO: '', NEW_ONE: 'x', BAR: '' });
  assert.match(out, /# example: sample\r\nFOO=\r\n/);
});

test('parseArgs', () => {
  assert.deepStrictEqual(init.parseArgs(['--yes', '--name', 'a', '--integrations', 'slack', '--dry-run']), {
    yes: true, name: 'a', integrations: 'slack', dryRun: true,
  });
  assert.throws(() => init.parseArgs(['--name']), /Missing value for --name/);
  assert.throws(() => init.parseArgs(['--nope']), /Unknown option/);
});
