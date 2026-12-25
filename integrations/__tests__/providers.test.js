const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { fromJUnit, computeStats, computeStatus } = require('../lib/run-result');
const { publish } = require('../lib/publish');

const DIR = __dirname;

function sampleRun(extra = {}) {
  const parsed = fromJUnit(fs.readFileSync(path.join(DIR, 'fixture-junit.xml'), 'utf8'));
  const stats = computeStats(parsed.tests, parsed.durationMs);
  return {
    schemaVersion: 1,
    status: computeStatus(stats),
    scope: 'Login',
    stats,
    environment: { grid: 'local', deviceName: 'local', projects: [] },
    ci: null,
    tests: parsed.tests,
    links: [{ kind: 'ci', label: 'CI run #3', url: 'https://ci/3' }],
    testManagement: {},
    artifacts: { junit: path.join(DIR, 'fixture-junit.xml'), json: null, html: null },
    ...extra,
  };
}

/** Records calls and answers from a route table: [method, urlRegex, responseBody, status = 200] */
function mockFetch(routes) {
  const calls = [];
  const fn = async (url, init = {}) => {
    calls.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body });
    const route = routes.find(([m, re]) => m === (init.method || 'GET') && re.test(url));
    if (!route) return new Response('not found', { status: 404 });
    return new Response(typeof route[2] === 'string' ? route[2] : JSON.stringify(route[2]), { status: route[3] || 200 });
  };
  fn.calls = calls;
  return fn;
}

const ctx = (env, fetch) => ({ env, fetch, log: () => {}, options: {}, rootDir: DIR, runNodeScript: async () => '' });

test('slack: header + failed tests + links, honours SLACK_NOTIFY_ON', async () => {
  const slack = require('../publishers/slack');
  const fetch = mockFetch([['POST', /hooks/, 'ok']]);
  await slack.publish(sampleRun(), ctx({ SLACK_WEBHOOK_URL: 'https://hooks.slack.com/services/x' }, fetch));
  const payload = JSON.parse(fetch.calls[0].body);
  assert.match(payload.blocks[0].text.text, /FAIL - Login/);
  assert.ok(JSON.stringify(payload).includes('Login & logout fails'));
  const passRun = sampleRun({ status: 'PASS' });
  const r = await slack.publish(passRun, ctx({ SLACK_WEBHOOK_URL: 'x', SLACK_NOTIFY_ON: 'failure' }, fetch));
  assert.strictEqual(r.skipped, true);
});

test('teams: adaptive card envelope', () => {
  const card = require('../publishers/teams').buildPayload(sampleRun());
  assert.strictEqual(card.attachments[0].contentType, 'application/vnd.microsoft.card.adaptive');
  assert.strictEqual(card.attachments[0].content.actions[0].url, 'https://ci/3');
});

test('webhook: bearer token and HMAC signature', async () => {
  const webhook = require('../publishers/webhook');
  const fetch = mockFetch([['POST', /example/, '']]);
  await webhook.publish(sampleRun(), ctx({ PEK_WEBHOOK_URL: 'https://example.com/h', PEK_WEBHOOK_TOKEN: 't', PEK_WEBHOOK_SECRET: 's' }, fetch));
  const call = fetch.calls[0];
  assert.strictEqual(call.headers.Authorization, 'Bearer t');
  assert.strictEqual(call.headers['X-PEK-Signature'], webhook.sign(call.body, 's'));
});

test('testrail: case ids from title and annotation, run created, results posted', async () => {
  const testrail = require('../test-management/testrail');
  const fetch = mockFetch([
    ['POST', /add_run\/1$/, { id: 55 }],
    ['POST', /add_results_for_cases\/55$/, []],
  ]);
  const run = sampleRun();
  run.tests[1].annotations.push({ type: 'testrail_case', description: 'C202, 203' });
  const out = await testrail.publish(run, ctx({ TESTRAIL_URL: 'https://tr.example', TESTRAIL_USER: 'u', TESTRAIL_API_KEY: 'k', TESTRAIL_PROJECT_ID: '1' }, fetch));
  assert.strictEqual(out.key, 'R55');
  const runBody = JSON.parse(fetch.calls[0].body);
  assert.deepStrictEqual(runBody.case_ids, [101, 202, 203]);
  const results = JSON.parse(fetch.calls[1].body).results;
  assert.deepStrictEqual(results.map((r) => [r.case_id, r.status_id]), [[101, 1], [202, 5], [203, 5]]);
});

test('testrail/qase: no linked case -> skipped, no HTTP call', async () => {
  const fetch = mockFetch([]);
  const run = sampleRun({ tests: [{ title: 'x', titlePath: ['x'], status: 'passed', durationMs: 1, annotations: [] }] });
  const env = { TESTRAIL_URL: 'u', TESTRAIL_USER: 'u', TESTRAIL_API_KEY: 'k', TESTRAIL_PROJECT_ID: '1', QASE_API_TOKEN: 't', QASE_PROJECT_CODE: 'P' };
  assert.strictEqual((await require('../test-management/testrail').publish(run, ctx(env, fetch))).skipped, true);
  assert.strictEqual((await require('../test-management/qase').publish(run, ctx(env, fetch))).skipped, true);
  assert.strictEqual(fetch.calls.length, 0);
});

test('qase: run + bulk results + complete', async () => {
  const qase = require('../test-management/qase');
  const fetch = mockFetch([
    ['POST', /\/run\/DEMO$/, { status: true, result: { id: 12 } }],
    ['POST', /\/result\/DEMO\/12\/bulk$/, { status: true }],
    ['POST', /\/run\/DEMO\/12\/complete$/, { status: true }],
  ]);
  const out = await qase.publish(sampleRun(), ctx({ QASE_API_TOKEN: 't', QASE_PROJECT_CODE: 'DEMO' }, fetch));
  assert.strictEqual(out.url, 'https://app.qase.io/run/DEMO/dashboard/12');
  assert.strictEqual(fetch.calls[0].headers.Token, 't');
  assert.deepStrictEqual(JSON.parse(fetch.calls[1].body).results.map((r) => [r.case_id, r.status]), [[7, 'passed']]);
  assert.strictEqual(fetch.calls.length, 3);
});

test('zephyr-scale: multipart JUnit upload returns the test cycle', async () => {
  const z = require('../test-management/zephyr-scale');
  const fetch = mockFetch([['POST', /automations\/executions\/junit\?projectKey=PROJ&autoCreateTestCases=true/, { testCycle: { key: 'PROJ-R1', url: 'https://z/PROJ-R1' } }]]);
  const out = await z.publish(sampleRun(), ctx({ ZEPHYR_API_TOKEN: 't', ZEPHYR_PROJECT_KEY: 'PROJ' }, fetch));
  assert.strictEqual(out.key, 'PROJ-R1');
  assert.ok(fetch.calls[0].body instanceof FormData);
});

test('xray: auth + import with test plan, Jira enrichment skipped without Jira creds', async () => {
  const xray = require('../test-management/xray');
  const fetch = mockFetch([
    ['POST', /authenticate$/, '"jwt-token"'],
    ['POST', /import\/execution\/junit\?projectKey=PROJ&testPlanKey=PROJ-100$/, { key: 'PROJ-142' }],
  ]);
  const c = ctx({ XRAY_CLIENT_ID: 'a', XRAY_CLIENT_SECRET: 'b', JIRA_PROJECT_KEY: 'PROJ' }, fetch);
  c.options.testPlanKey = 'PROJ-100';
  const scripts = [];
  c.runNodeScript = async (s) => scripts.push(s);
  const out = await xray.publish(sampleRun(), c);
  assert.strictEqual(out.key, 'PROJ-142');
  assert.strictEqual(fetch.calls[1].headers.Authorization, 'Bearer jwt-token');
  assert.deepStrictEqual(scripts, ['scripts/add-timestamps-to-xray-report.js', 'scripts/remove-test-keys.js']);
});

// ── Xray: the single path that replaced upload-xray.ps1 / jira-post-execution.ps1 ──

const XRAY_ENV = {
  XRAY_CLIENT_ID: 'a', XRAY_CLIENT_SECRET: 'b', JIRA_PROJECT_KEY: 'PROJ',
  JIRA_URL: 'https://jira.example/', JIRA_USER: 'qa@acme.test', JIRA_API_TOKEN: 'tok',
  JIRA_CUSTOM_FIELD_OS: 'customfield_1', JIRA_CUSTOM_FIELD_BROWSER: 'customfield_2', JIRA_CUSTOM_FIELD_TEST_SCOPE: 'customfield_3',
};
const XRAY_ROUTES = [
  ['POST', /authenticate$/, '"jwt-token"'],
  ['POST', /import\/execution\/junit/, { key: 'PROJ-142' }],
  ['GET', /issue\/PROJ-142$/, { fields: { labels: ['regression', 'PASS', 'FAIL'] } }],
  ['PUT', /issue\/PROJ-142$/, ''],
  ['POST', /issue\/PROJ-142\/remotelink$/, { id: 1 }],
  ['POST', /issue\/PROJ-142\/attachments$/, [{ id: '1' }]],
];
/** A GitHub Actions run on BrowserStack, with an HTML report on disk. */
function xrayRun(extra = {}) {
  const html = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-html-'));
  fs.writeFileSync(path.join(html, 'index.html'), '<html>report</html>');
  const run = sampleRun({
    status: 'PASS',
    scope: 'All Tests (@smoke)',
    environment: { grid: 'browserstack', os: 'Windows', osVersion: '11', browser: 'chrome', browserVersion: 'latest', deviceName: 'win-11-chrome-latest', projects: [] },
    ci: { provider: 'github-actions', runNumber: '42', runUrl: 'https://github.com/acme/web-tests/actions/runs/777' },
    links: [
      { kind: 'ci', label: 'CI run #42', url: 'https://github.com/acme/web-tests/actions/runs/777' },
      { kind: 'grid', label: 'BrowserStack Build', url: 'https://automate.browserstack.com/dashboard/v2/builds/abc' },
      { kind: 'docs', label: 'Release notes', url: 'https://example.com/notes' },
    ],
    ...extra,
  });
  run.artifacts.html = html;
  return run;
}
const jiraCalls = (fetch) => fetch.calls.filter((c) => /jira\.example/.test(c.url));
const body = (call) => JSON.parse(call.body);

test('xray: Jira enrichment sends what the former PowerShell scripts sent, in the same order', async () => {
  const xray = require('../test-management/xray');
  const fetch = mockFetch(XRAY_ROUTES);
  const out = await xray.publish(xrayRun(), ctx(XRAY_ENV, fetch));
  assert.deepStrictEqual(out, { key: 'PROJ-142', url: 'https://jira.example/browse/PROJ-142', links: [{ kind: 'test-management', label: 'Xray PROJ-142', url: 'https://jira.example/browse/PROJ-142' }] });

  const calls = jiraCalls(fetch);
  assert.deepStrictEqual(calls.map((c) => `${c.method} ${c.url.replace('https://jira.example/rest/api/3/issue/PROJ-142', 'issue')}`), [
    'PUT issue', 'GET issue', 'PUT issue', 'PUT issue', 'POST issue/attachments', 'POST issue/remotelink', 'POST issue/remotelink', 'POST issue/remotelink',
  ]);
  for (const c of calls) assert.strictEqual(c.headers.Authorization, 'Basic ' + Buffer.from('qa@acme.test:tok').toString('base64'));

  assert.deepStrictEqual(body(calls[0]), { fields: { customfield_1: 'Windows', customfield_2: 'chrome', customfield_3: 'All Tests (@smoke)' } });
  assert.deepStrictEqual(body(calls[2]), { fields: { labels: ['regression', 'win-11-chrome-latest', 'PASS'] } });
  assert.deepStrictEqual(body(calls[3]), { fields: { summary: '[PASS] Test Execution - All Tests (@smoke) - win-11-chrome-latest' } });

  assert.strictEqual(calls[4].headers['X-Atlassian-Token'], 'no-check');
  assert.ok(calls[4].body instanceof FormData);
  assert.strictEqual(calls[4].body.get('file').name, 'index.html');

  assert.deepStrictEqual(body(calls[5]), { object: {
    url: 'https://github.com/acme/web-tests/actions/runs/777', title: 'GitHub Actions Run #42',
    icon: { url16x16: 'https://github.githubassets.com/favicons/favicon.png', title: 'GitHub Actions' },
  } });
  assert.deepStrictEqual(body(calls[6]), { object: {
    url: 'https://automate.browserstack.com/dashboard/v2/builds/abc', title: 'BrowserStack Build',
    icon: { url16x16: 'https://www.browserstack.com/favicon.ico', title: 'BrowserStack' },
  } });
  assert.deepStrictEqual(body(calls[7]), { object: { url: 'https://example.com/notes', title: 'Release notes' } });
});

test('xray: every enrichment step is non-blocking and isolated from the others', async () => {
  const xray = require('../test-management/xray');
  const logs = [];
  // Jira refuses: the custom-field batch, then field 2 on its own, then the labels
  const fetch = async (url, init = {}) => {
    const method = init.method || 'GET';
    fetch.calls.push({ url, method, headers: init.headers || {}, body: init.body });
    if (/authenticate$/.test(url)) return new Response('"jwt"');
    if (/import\/execution/.test(url)) return new Response(JSON.stringify({ key: 'PROJ-142' }));
    if (method === 'GET') return new Response(JSON.stringify({ fields: { labels: [] } }));
    if (method === 'PUT') {
      const fields = JSON.parse(init.body).fields;
      const refused = Object.keys(fields).length > 1 || 'customfield_2' in fields || 'labels' in fields;
      return new Response(refused ? '{"errors":{"x":"not allowed"}}' : null, { status: refused ? 400 : 204 });
    }
    return new Response('{}');
  };
  fetch.calls = [];
  const c = ctx(XRAY_ENV, fetch);
  c.log = (m) => logs.push(m);
  const out = await xray.publish(xrayRun(), c);
  assert.strictEqual(out.key, 'PROJ-142', 'the Test Execution is still reported');

  const puts = jiraCalls(fetch).filter((x) => x.method === 'PUT').map((x) => Object.keys(body(x).fields).join('+'));
  assert.deepStrictEqual(puts, ['customfield_1+customfield_2+customfield_3', 'customfield_1', 'customfield_2', 'customfield_3', 'labels', 'summary']);
  assert.strictEqual(jiraCalls(fetch).filter((x) => /remotelink$/.test(x.url)).length, 3, 'links still added');
  assert.strictEqual(jiraCalls(fetch).filter((x) => /attachments$/.test(x.url)).length, 1, 'report still attached');

  const text = logs.join('\n');
  assert.match(text, /custom fields failed together .* retrying one by one/);
  assert.match(text, /custom field customfield_1 ok/);
  assert.match(text, /custom field customfield_2 failed \(non-blocking\)/);
  assert.match(text, /labels failed \(non-blocking\)/);
  assert.match(text, /title ok/);
});

test('xray: token as an object, unknown status, missing token, empty report', async () => {
  const xray = require('../test-management/xray');

  // token wrapped in an object, as the former script tolerated; status UNKNOWN -> [?]
  const fetch = mockFetch([['POST', /authenticate$/, { token: 'jwt-in-object' }], ...XRAY_ROUTES.slice(1)]);
  await xray.publish(xrayRun({ status: 'UNKNOWN' }), ctx(XRAY_ENV, fetch));
  assert.strictEqual(fetch.calls[1].headers.Authorization, 'Bearer jwt-in-object');
  const summary = jiraCalls(fetch).map((c) => c.body && typeof c.body === 'string' && JSON.parse(c.body).fields?.summary).find(Boolean);
  assert.strictEqual(summary, '[?] Test Execution - All Tests (@smoke) - win-11-chrome-latest');

  // no usable token -> clear error, nothing imported
  const noToken = mockFetch([['POST', /authenticate$/, '""'], ...XRAY_ROUTES.slice(1)]);
  await assert.rejects(xray.publish(xrayRun(), ctx(XRAY_ENV, noToken)), /returned no token/);
  assert.strictEqual(noToken.calls.length, 1);

  // empty report -> error before any request
  const empty = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'pek-empty-')), 'xray-report.xml');
  fs.writeFileSync(empty, '  \n');
  const none = mockFetch(XRAY_ROUTES);
  const run = xrayRun();
  run.artifacts.junit = empty;
  await assert.rejects(xray.publish(run, ctx(XRAY_ENV, none)), /JUnit report is empty/);
  assert.strictEqual(none.calls.length, 0);
});

test('xray: import failure is an error with the HTTP status (the workflow step uses --strict)', async () => {
  const xray = require('../test-management/xray');
  const fetch = mockFetch([['POST', /authenticate$/, '"jwt"'], ['POST', /import\/execution\/junit/, '{"error":"Test Plan not found"}', 400]]);
  await assert.rejects(xray.publish(xrayRun(), ctx(XRAY_ENV, fetch)), /HTTP 400: \{"error":"Test Plan not found"\}/);
  assert.strictEqual(jiraCalls(fetch).length, 0, 'no enrichment without a Test Execution');
});

test('pek-publish exports the created key to GITHUB_OUTPUT (exec_key for xray)', () => {
  const { spawnSync } = require('child_process');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-out-'));
  fs.writeFileSync(
    path.join(tmp, 'fake-xray.js'),
    "module.exports = [{ kind: 'test-management', name: 'xray', publish: async () => ({ key: 'PROJ-9' }) }," +
      " { kind: 'test-management', name: 'zephyr-scale', publish: async () => ({ key: 'PROJ-R2' }) }];"
  );
  const output = path.join(tmp, 'github-output.txt');
  const r = spawnSync(process.execPath, [path.join(DIR, '..', '..', 'scripts', 'pek-publish.js'), '--only', 'xray,zephyr-scale', '--strict'], {
    env: { ...process.env, PEK_ROOT: tmp, PEK_PLUGINS: './fake-xray.js', PEK_ENV_FILE: 'none', GITHUB_OUTPUT: output },
    encoding: 'utf8',
  });
  assert.strictEqual(r.status, 0, r.stderr);
  const lines = fs.readFileSync(output, 'utf8').trim().split('\n');
  assert.ok(lines.includes('exec_key=PROJ-9'));
  assert.ok(lines.includes('xray_key=PROJ-9'));
  assert.ok(lines.includes('zephyr_scale_key=PROJ-R2'));
  assert.ok(lines.includes('status=UNKNOWN'));
});

test('engine: the kit scripts run from the kit, against a project that does not contain them', async () => {
  // A project folder with results only - no scripts/, no integrations/ (reusable workflow, "kit mode")
  const project = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-project-'));
  fs.copyFileSync(path.join(DIR, 'fixture-junit.xml'), path.join(project, 'xray-report.xml'));
  assert.ok(!fs.existsSync(path.join(project, 'scripts')));
  const before = fs.readFileSync(path.join(project, 'xray-report.xml'), 'utf8');

  const fetch = mockFetch([['POST', /authenticate$/, '"jwt"'], ['POST', /import\/execution\/junit/, { key: 'PROJ-7' }]]);
  const env = { PEK_ROOT: project, XRAY_CLIENT_ID: 'a', XRAY_CLIENT_SECRET: 'b', JIRA_PROJECT_KEY: 'PROJ' };
  const { results, outPath } = await publish({ env, rootDir: project, fetch, log: () => {}, only: ['xray'] });

  assert.deepStrictEqual(results.map((r) => [r.provider, r.status, r.key]), [['xray', 'ok', 'PROJ-7']]);
  // the kit's post-processing scripts ran on the PROJECT's report...
  const after = fs.readFileSync(path.join(project, 'xray-report.xml'), 'utf8');
  assert.notStrictEqual(after, before);
  assert.match(after, /started-at="/);
  // ...which is what was uploaded, and the result was written in the project
  assert.strictEqual(fetch.calls[1].body, after);
  assert.strictEqual(outPath, path.join(project, 'run-result.json'));
});

test('engine: one failing provider does not stop the others; keys flow to publishers', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-'));
  fs.copyFileSync(path.join(DIR, 'fixture-junit.xml'), path.join(tmp, 'xray-report.xml'));
  const fetch = mockFetch([
    ['POST', /authenticate$/, '"jwt"'],
    ['POST', /import\/execution\/junit/, { key: 'PROJ-1' }],
    ['POST', /example\.com/, ''],
  ]);
  const env = {
    PEK_ROOT: tmp,
    XRAY_CLIENT_ID: 'a', XRAY_CLIENT_SECRET: 'b', JIRA_PROJECT_KEY: 'PROJ', JIRA_URL: 'https://jira.example',
    TEAMS_WEBHOOK_URL: 'https://broken.invalid/x',
    PEK_WEBHOOK_URL: 'https://example.com/hook',
  };
  const { run, results } = await publish({ env, rootDir: tmp, fetch, log: () => {}, links: [{ label: 'BrowserStack', url: 'https://bs/1', kind: 'grid' }] });
  const byName = Object.fromEntries(results.map((r) => [r.provider, r.status]));
  // Teams points at an unreachable webhook: it errors, and that must not stop the rest
  assert.strictEqual(byName.teams, 'error');
  assert.strictEqual(byName.xray, 'ok');
  assert.strictEqual(byName.webhook, 'ok');
  const delivered = JSON.parse(fetch.calls.find((c) => /example\.com/.test(c.url)).body);
  assert.strictEqual(delivered.status, 'FAIL');
  assert.ok(delivered.links.some((l) => l.kind === 'grid'));
  // the key created by the test-management tool reaches the publishers that run after it
  assert.deepStrictEqual(delivered.testManagement.xray, { key: 'PROJ-1', url: 'https://jira.example/browse/PROJ-1' });
  assert.ok(delivered.links.some((l) => l.label === 'Xray PROJ-1'));
  assert.ok(fs.existsSync(path.join(tmp, 'run-result.json')));
  assert.strictEqual(run.stats.total, 3);
});

test('engine: --only and dry run', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pek-'));
  const fetch = mockFetch([]);
  const env = { PEK_ROOT: tmp, SLACK_WEBHOOK_URL: 'https://hooks.slack.com/x', PEK_WEBHOOK_URL: 'https://example.com' };
  const { results } = await publish({ env, rootDir: tmp, fetch, log: () => {}, only: ['slack'], dryRun: true });
  assert.deepStrictEqual(results.map((r) => [r.provider, r.status]), [['slack', 'skipped']]);
  assert.strictEqual(fetch.calls.length, 0);
});
