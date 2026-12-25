/**
 * Test management: Xray Cloud (Jira).
 *
 * The single Xray path of the kit: the GitHub Actions workflow, `npm run
 * pek:publish`, other CI systems and the MCP server (pek_publish_results) all
 * go through this provider.
 *   1. scripts/add-timestamps-to-xray-report.js  (timestamps + evidence)
 *   2. scripts/remove-test-keys.js               (orphan test_key cleanup)
 *   3. POST /api/v2/authenticate + /api/v2/import/execution/junit
 *   4. optional Jira enrichment: custom fields, labels, title, HTML report
 *      attachment, remote links (CI run, grid build). Each step is
 *      non-blocking: a failure is logged and the next one still runs.
 *
 * It replaces the former PowerShell scripts (upload-xray.ps1 and
 * jira-post-execution.ps1) and sends the same requests they did.
 *
 * Docs: https://docs.getxray.app/display/XRAYCLOUD/Import+Execution+Results+-+REST+v2
 */
const fs = require('fs');
const path = require('path');
const { request, basicAuth } = require('../lib/http');

async function authenticate(endpoint, env, doFetch) {
  const token = await request(`https://${endpoint}/api/v2/authenticate`, {
    method: 'POST',
    json: { client_id: env.XRAY_CLIENT_ID, client_secret: env.XRAY_CLIENT_SECRET },
    fetch: doFetch,
  });
  const value = token && typeof token === 'object' ? token.token || token.jwt : token;
  const jwt = String(value || '').trim().replace(/^"|"$/g, '');
  if (!jwt) throw new Error('Xray authentication returned no token. Check XRAY_CLIENT_ID / XRAY_CLIENT_SECRET.');
  return jwt;
}

const ICONS = {
  github: { url16x16: 'https://github.githubassets.com/favicons/favicon.png', title: 'GitHub Actions' },
  browserstack: { url16x16: 'https://www.browserstack.com/favicon.ico', title: 'BrowserStack' },
};

/** Jira remote-link object for one run link (title and icon as the former script set them). */
function remoteLink(link, run) {
  const object = { url: link.url, title: link.label };
  let host = '';
  try {
    host = new URL(link.url).hostname;
  } catch {
    /* keep the plain link */
  }
  if (link.kind === 'ci' && run.ci && run.ci.provider === 'github-actions') {
    if (run.ci.runNumber) object.title = `GitHub Actions Run #${run.ci.runNumber}`;
    object.icon = ICONS.github;
  } else if (/(^|\.)browserstack\.com$/i.test(host)) {
    object.icon = ICONS.browserstack;
  }
  return { object };
}

async function enrichJira(key, run, ctx) {
  const { env, log } = ctx;
  const jiraUrl = env.JIRA_URL.replace(/\/$/, '');
  const headers = { Authorization: basicAuth(env.JIRA_USER, env.JIRA_API_TOKEN) };
  const issueUrl = `${jiraUrl}/rest/api/3/issue/${encodeURIComponent(key)}`;
  const device = run.environment.deviceName || 'local';
  const step = async (label, fn) => {
    try {
      await fn();
      log(`  Jira: ${label} ok`);
    } catch (e) {
      log(`  Jira: ${label} failed (non-blocking): ${e.message}`);
    }
  };

  const fields = {};
  const cf = {
    JIRA_CUSTOM_FIELD_OS: run.environment.os,
    JIRA_CUSTOM_FIELD_OS_VERSION: run.environment.osVersion,
    JIRA_CUSTOM_FIELD_BROWSER: run.environment.browser,
    JIRA_CUSTOM_FIELD_BROWSER_VERSION: run.environment.browserVersion,
    JIRA_CUSTOM_FIELD_TEST_SCOPE: run.scope,
  };
  for (const [envKey, value] of Object.entries(cf)) if (env[envKey] && value) fields[env[envKey]] = value;
  const put = (json) => request(issueUrl, { method: 'PUT', headers, json, fetch: ctx.fetch });
  const names = Object.keys(fields);
  if (names.length) {
    try {
      await put({ fields });
      log('  Jira: custom fields ok');
    } catch (e) {
      // One value Jira refuses (e.g. not an option of a select field) must not
      // cost the other fields: retry them one at a time.
      log(`  Jira: custom fields failed together (${e.message})${names.length > 1 ? ' - retrying one by one' : ''}`);
      if (names.length > 1) {
        for (const name of names) await step(`custom field ${name}`, () => put({ fields: { [name]: fields[name] } }));
      }
    }
  }

  // Labels and title are separate requests: an invalid label must not block the title
  await step('labels', async () => {
    const issue = await request(issueUrl, { headers, fetch: ctx.fetch });
    const labels = (issue.fields?.labels || []).filter((l) => l !== 'PASS' && l !== 'FAIL');
    labels.push(device.replace(/\s+/g, '-'), run.status);
    await put({ fields: { labels: [...new Set(labels)] } });
  });

  const tag = run.status === 'PASS' || run.status === 'FAIL' ? run.status : '?';
  await step('title', () => put({ fields: { summary: `[${tag}] Test Execution - ${run.scope} - ${device}` } }));

  const html = run.artifacts.html && path.join(run.artifacts.html, 'index.html');
  if (html && fs.existsSync(html) && env.PEK_XRAY_ATTACH_REPORT !== 'false') {
    await step('HTML report attachment', () => {
      const form = new FormData();
      form.append('file', new Blob([fs.readFileSync(html)], { type: 'text/html' }), 'index.html');
      return request(`${issueUrl}/attachments`, {
        method: 'POST',
        headers: { ...headers, 'X-Atlassian-Token': 'no-check' },
        body: form,
        timeoutMs: 120_000,
        fetch: ctx.fetch,
      });
    });
  }

  for (const link of run.links) {
    await step(`remote link ${link.label}`, () =>
      request(`${issueUrl}/remotelink`, { method: 'POST', headers, json: remoteLink(link, run), fetch: ctx.fetch })
    );
  }
}

/**
 * Authenticates and imports a JUnit report into Xray Cloud. The ONE place in
 * the kit that talks to the Xray import API: used by publish() below and by
 * the MCP tool pek_upload_to_xray.
 *
 * @param {{junitPath: string, projectKey: string, testPlanKey?: string, endpoint?: string,
 *          env: NodeJS.ProcessEnv, fetch?: typeof fetch}} params
 * @returns {Promise<{key: string, importUrl: string}>} the created Test Execution
 */
async function uploadJUnit(params) {
  const { junitPath, projectKey, testPlanKey, env } = params;
  const content = fs.readFileSync(junitPath, 'utf8');
  if (!content.trim()) throw new Error(`JUnit report is empty: ${junitPath}`);

  const endpoint = params.endpoint || env.XRAY_ENDPOINT || 'xray.cloud.getxray.app';
  const token = await authenticate(endpoint, env, params.fetch);

  const qs = new URLSearchParams({ projectKey });
  if (testPlanKey) qs.set('testPlanKey', testPlanKey);
  const importUrl = `https://${endpoint}/api/v2/import/execution/junit?${qs}`;
  const result = await request(importUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml', Authorization: `Bearer ${token}` },
    body: content,
    timeoutMs: 120_000,
    fetch: params.fetch,
  });

  // Normally JSON ({ key }); tolerate a body that did not parse
  const key = typeof result === 'string' ? (/"key"\s*:\s*"([^"]+)"/.exec(result) || [])[1] : result && result.key;
  if (!key) throw new Error(`Xray import succeeded but returned no key: ${JSON.stringify(result).slice(0, 300)}`);
  return { key, importUrl };
}

module.exports = {
  uploadJUnit,
  kind: 'test-management',
  name: 'xray',
  label: 'Xray Cloud (Jira)',
  description: 'Creates a Jira Test Execution from the JUnit report, optionally linked to a Test Plan.',
  docs: 'https://docs.getxray.app/display/XRAYCLOUD/Import+Execution+Results+-+REST+v2',
  env: {
    required: ['XRAY_CLIENT_ID', 'XRAY_CLIENT_SECRET', 'JIRA_PROJECT_KEY'],
    optional: [
      'XRAY_ENDPOINT',
      'XRAY_TEST_PLAN_KEY',
      'JIRA_URL',
      'JIRA_USER',
      'JIRA_API_TOKEN',
      'JIRA_CUSTOM_FIELD_OS',
      'JIRA_CUSTOM_FIELD_OS_VERSION',
      'JIRA_CUSTOM_FIELD_BROWSER',
      'JIRA_CUSTOM_FIELD_BROWSER_VERSION',
      'JIRA_CUSTOM_FIELD_TEST_SCOPE',
      'PEK_XRAY_ATTACH_REPORT',
    ],
  },

  async publish(run, ctx) {
    const { env, log } = ctx;
    const junit = run.artifacts.junit;
    if (!junit) throw new Error('JUnit report (xray-report.xml) not found - Xray needs it.');

    if (!fs.readFileSync(junit, 'utf8').trim()) throw new Error(`JUnit report is empty: ${junit}`);

    await ctx.runNodeScript('scripts/add-timestamps-to-xray-report.js', [junit]);
    await ctx.runNodeScript('scripts/remove-test-keys.js', [junit]);

    const testPlanKey = ctx.options.testPlanKey || env.XRAY_TEST_PLAN_KEY || '';
    const { key } = await uploadJUnit({ junitPath: junit, projectKey: env.JIRA_PROJECT_KEY, testPlanKey, env, fetch: ctx.fetch });
    log(`  Test Execution created: ${key}${testPlanKey ? ` (Test Plan ${testPlanKey})` : ''}`);

    const url = env.JIRA_URL ? `${env.JIRA_URL.replace(/\/$/, '')}/browse/${key}` : null;
    if (env.JIRA_URL && env.JIRA_USER && env.JIRA_API_TOKEN) await enrichJira(key, run, ctx);
    else log('  Jira enrichment skipped (JIRA_URL / JIRA_USER / JIRA_API_TOKEN not all set)');

    return { key, url, links: url ? [{ kind: 'test-management', label: `Xray ${key}`, url }] : [] };
  },
};
