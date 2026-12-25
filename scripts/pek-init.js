#!/usr/bin/env node
/**
 * Playwright Enterprise Kit - turn a fresh copy of the template into YOUR project.
 *
 * Asks a few questions, then does the "Adapting the framework" steps for you:
 * project name, .env with your application URL and the integrations you chose,
 * Jira project key in the workflow, code owners, and a project README (the kit
 * documentation is kept next to it as KIT-README.md).
 *
 * Usage:
 *   npm run pek:init                    interactive
 *   npm run pek:init -- --dry-run       show what would change, write nothing
 *   npm run pek:init -- --yes --name acme-web-tests --base-url https://staging.acme.test \
 *                       --integrations xray,slack --jira-key ACME --owner @acme/qa
 *
 * Options:
 *   --name <name>            Project name (package.json "name")
 *   --description <text>     Project description
 *   --base-url <url>         Application under test (BASE_URL)
 *   --integrations <a,b>     Providers to prepare in .env (see: npm run pek:doctor); "none" for none
 *   --jira-key <KEY>         Jira project key (Xray)
 *   --owner <@user|@org/team>  Code owner requested for review on every pull request
 *   --keep-readme            Keep the kit README as the project README
 *   --force                  Overwrite an existing .env / .env.browserstack
 *   --dry-run                Print the plan, change nothing
 *   --yes                    No questions: use the options and the defaults
 *
 * Safe to run again: existing .env files are never overwritten without --force.
 * It never asks for, reads or writes a secret - you fill those in .env yourself.
 */
const fs = require('fs');
const path = require('path');
const readline = require('readline/promises');

const KIT_NAME = 'playwright-enterprise-kit';
const KIT_README = 'KIT-README.md';
// Providers that need no setup, so there is nothing to prepare for them
const IMPLICIT = new Set(['local', 'github-summary']);

// ── Small helpers ───────────────────────────────────────────────────────────

function parseArgs(argv) {
  const opts = {};
  const value = (i, flag) => {
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new Error(`Missing value for ${flag}`);
    return argv[i + 1];
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '--name': opts.name = value(i++, a); break;
      case '--description': opts.description = value(i++, a); break;
      case '--base-url': opts.baseUrl = value(i++, a); break;
      case '--integrations': opts.integrations = value(i++, a); break;
      case '--jira-key': opts.jiraKey = value(i++, a); break;
      case '--owner': opts.owner = value(i++, a); break;
      case '--root': opts.root = value(i++, a); break;
      case '--keep-readme': opts.keepReadme = true; break;
      case '--force': opts.force = true; break;
      case '--dry-run': opts.dryRun = true; break;
      case '--yes': case '-y': opts.yes = true; break;
      case '--help': case '-h': opts.help = true; break;
      default: throw new Error(`Unknown option: ${a}`);
    }
  }
  return opts;
}

/** npm-compatible package name from free text. */
function slugify(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '-')
    .replace(/^[-._]+|[-._]+$/g, '');
}

const eolOf = (text) => (text.includes('\r\n') ? '\r\n' : '\n');
const toLf = (text) => text.replace(/\r\n/g, '\n');

/** Normalises and validates the answers. Throws with a message meant for the user. */
function validateAnswers(raw, providers) {
  const a = {};
  a.name = slugify(raw.name);
  if (!a.name) throw new Error('Project name is required (letters, digits, dashes)');

  a.description = String(raw.description || '').trim() || `End-to-end tests for ${a.name}`;

  a.baseUrl = String(raw.baseUrl || '').trim() || 'http://localhost:3000';
  let url;
  try {
    url = new URL(a.baseUrl);
  } catch {
    throw new Error(`Application URL is not a valid URL: ${a.baseUrl}`);
  }
  if (!/^https?:$/.test(url.protocol)) throw new Error(`Application URL must start with http:// or https:// (got ${a.baseUrl})`);

  const wanted = Array.isArray(raw.integrations)
    ? raw.integrations
    : String(raw.integrations || '').split(',');
  a.integrations = [...new Set(wanted.map((s) => String(s).trim().toLowerCase()).filter((s) => s && s !== 'none'))];
  const known = new Set(providers.map((p) => p.name));
  const unknown = a.integrations.filter((n) => !known.has(n));
  if (unknown.length) {
    throw new Error(`Unknown integration(s): ${unknown.join(', ')}. Available: ${providers.map((p) => p.name).join(', ')}`);
  }

  a.jiraKey = String(raw.jiraKey || '').trim().toUpperCase();
  if (a.jiraKey && !/^[A-Z][A-Z0-9_]+$/.test(a.jiraKey)) throw new Error(`Jira project key looks wrong: ${raw.jiraKey} (expected something like ACME)`);

  a.owner = String(raw.owner || '').trim();
  if (a.owner && !/^@[A-Za-z0-9][A-Za-z0-9-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)?$/.test(a.owner)) {
    throw new Error(`Code owner must be a GitHub @user or @org/team (got ${raw.owner})`);
  }

  a.keepReadme = Boolean(raw.keepReadme);
  a.force = Boolean(raw.force);
  return a;
}

// ── File builders (pure) ────────────────────────────────────────────────────

/**
 * .env from .env.example: sets `values`, and prepares every name in `empty` as
 * an EMPTY active line (kept next to its example), so the integration stays off
 * until a real value is typed - an example value is never left active.
 */
function buildEnvFile(example, { values = {}, empty = [] }) {
  const eol = eolOf(example);
  const lines = toLf(example).replace(/^\uFEFF/, '').split('\n');
  const done = new Set();

  const out = [];
  for (const line of lines) {
    const m = /^\s*#?\s*([A-Z][A-Z0-9_]*)=(.*)$/.exec(line);
    const key = m && m[1];
    if (key && !done.has(key) && values[key] !== undefined) {
      out.push(`${key}=${values[key]}`);
      done.add(key);
    } else if (key && !done.has(key) && empty.includes(key)) {
      const sample = m[2].replace(/\s+#.*$/, '').trim();
      if (sample) out.push(`# example: ${sample}`);
      out.push(`${key}=`);
      done.add(key);
    } else {
      out.push(line);
    }
  }

  const missing = [...Object.keys(values), ...empty].filter((k) => !done.has(k));
  if (missing.length) {
    if (out[out.length - 1] !== '') out.push('');
    out.push('# ── Added by pek:init ────────────────────────────────────────────────────────');
    for (const key of missing) out.push(`${key}=${values[key] !== undefined ? values[key] : ''}`);
    out.push('');
  }
  return out.join(eol);
}

function buildReadme({ name, description }) {
  return `# ${name}

${description}

End-to-end tests built on the Playwright Enterprise Kit. The kit documentation
is kept in this repository: [${KIT_README}](${KIT_README}).

## Quick start

\`\`\`bash
npm install
npx playwright install
npm run pek:doctor     # which integrations are on, and what the others need
npm test               # run the tests against BASE_URL (see .env)
npm run test:report    # open the HTML report
\`\`\`

Settings live in \`.env\` (not committed). Copy \`.env.example\` to \`.env\` if you do not have one yet.

## Useful commands

| Command | What it does |
|---|---|
| \`npm test\` | All tests, headless |
| \`npm run test:headed\` | With a visible browser |
| \`npm run test:ui\` | Playwright interactive mode |
| \`npx playwright test --grep @smoke\` | Only the tests tagged \`@smoke\` |
| \`npm run pek:publish\` | Send the last run to the active integrations |
| \`npm run test:demo\` | The kit's example tests against its demo app |

## Where things are

- \`tests/\` — the tests (\`tests/example/\` are the kit's examples: replace them with yours)
- \`pages/\` — Page Objects
- \`.github/workflows/playwright.yml\` — CI runs
- [docs/integrations.md](docs/integrations.md) — connecting Jira/Xray, BrowserStack, Slack, TestRail…
`;
}

function buildCodeowners(owner) {
  return `# Requested for review automatically on every pull request.
# Docs: https://docs.github.com/articles/about-code-owners
*       ${owner}
`;
}

// ── Plan ────────────────────────────────────────────────────────────────────

/**
 * Computes every change without touching the disk.
 * @returns {Array<{file: string, action: 'write'|'rename'|'skip', why: string, content?: string, to?: string}>}
 */
function planInit(root, answers, providers) {
  const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  const exists = (rel) => fs.existsSync(path.join(root, rel));
  const plan = [];
  const chosen = providers.filter((p) => answers.integrations.includes(p.name));

  // package.json
  const pkgText = read('package.json');
  const pkg = JSON.parse(pkgText);
  if (pkg.name !== answers.name || pkg.description !== answers.description) {
    pkg.name = answers.name;
    pkg.description = answers.description;
    plan.push({
      file: 'package.json',
      action: 'write',
      why: `name "${answers.name}", description`,
      content: JSON.stringify(pkg, null, 2).replace(/\n/g, eolOf(pkgText)) + eolOf(pkgText),
    });
  }

  // .env - BrowserStack credentials live in their own opt-in file
  const envVars = chosen.filter((p) => p.name !== 'browserstack').flatMap((p) => (p.env && p.env.required) || []);
  const values = { BASE_URL: answers.baseUrl };
  if (answers.jiraKey) values.JIRA_PROJECT_KEY = answers.jiraKey;
  const empty = [...new Set(envVars)].filter((k) => values[k] === undefined);
  if (exists('.env') && !answers.force) {
    plan.push({ file: '.env', action: 'skip', why: 'already exists (use --force to regenerate it)' });
  } else {
    plan.push({
      file: '.env',
      action: 'write',
      why: `BASE_URL=${answers.baseUrl}` + (empty.length ? `; to fill in: ${empty.join(', ')}` : ''),
      content: buildEnvFile(read('.env.example'), { values, empty }),
    });
  }

  if (answers.integrations.includes('browserstack')) {
    if (exists('.env.browserstack') && !answers.force) {
      plan.push({ file: '.env.browserstack', action: 'skip', why: 'already exists (use --force to regenerate it)' });
    } else {
      plan.push({
        file: '.env.browserstack',
        action: 'write',
        why: 'to fill in: BROWSERSTACK_USERNAME, BROWSERSTACK_ACCESS_KEY',
        content: buildEnvFile(read('.env.browserstack.example'), {
          values: { BS_PROJECT_NAME: answers.name },
          empty: ['BROWSERSTACK_USERNAME', 'BROWSERSTACK_ACCESS_KEY'],
        }),
      });
    }
  }

  // Jira project key used by the CI workflow
  const workflow = '.github/workflows/playwright.yml';
  if (answers.jiraKey && exists(workflow)) {
    const text = read(workflow);
    // "jiraProjectKey:" in the call to the reusable pipeline; "JIRA_PROJECT_KEY:" in workflows copied before it existed
    const next = text.replace(/^(\s*(?:jiraProjectKey|JIRA_PROJECT_KEY):\s*)\S+(.*)$/m, (_, head) => `${head}${answers.jiraKey}`);
    if (next !== text) plan.push({ file: workflow, action: 'write', why: `Jira project key: ${answers.jiraKey}`, content: next });
  }

  if (answers.owner) {
    plan.push({ file: '.github/CODEOWNERS', action: 'write', why: `* ${answers.owner}`, content: buildCodeowners(answers.owner) });
  }

  // README: the kit's becomes KIT-README.md (same folder, so its links keep working)
  if (!answers.keepReadme && exists('README.md')) {
    if (exists(KIT_README)) {
      plan.push({ file: 'README.md', action: 'skip', why: `${KIT_README} already exists - project README left as is` });
    } else {
      plan.push({ file: 'README.md', action: 'rename', to: KIT_README, why: 'kit documentation kept next to your README' });
      plan.push({ file: 'README.md', action: 'write', why: 'project README', content: buildReadme(answers) });
    }
  }

  return plan;
}

function applyPlan(root, plan) {
  for (const step of plan) {
    const file = path.join(root, step.file);
    if (step.action === 'rename') fs.renameSync(file, path.join(root, step.to));
    else if (step.action === 'write') {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, step.content);
    }
  }
}

// ── Questions ───────────────────────────────────────────────────────────────

async function ask(opts, root, providers) {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const defaults = {
    name: opts.name || (pkg.name !== KIT_NAME ? pkg.name : slugify(path.basename(root))),
    description: opts.description || '',
    baseUrl: opts.baseUrl || 'http://localhost:3000',
    integrations: opts.integrations || '',
    jiraKey: opts.jiraKey || '',
    owner: opts.owner || '',
    keepReadme: opts.keepReadme,
    force: opts.force,
  };
  if (opts.yes) return defaults;

  if (!process.stdin.isTTY) {
    throw new Error('Not an interactive terminal: pass --yes with the options you need (see --help)');
  }

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const q = async (label, fallback) => (await rl.question(`${label}${fallback ? ` (${fallback})` : ''}: `)).trim() || fallback || '';
  try {
    console.log('\nPlaywright Enterprise Kit - project setup. Press Enter to accept the value in brackets.\n');
    const a = { keepReadme: defaults.keepReadme, force: defaults.force };
    a.name = await q('Project name', defaults.name);
    a.description = await q('Short description', defaults.description || `End-to-end tests for ${slugify(a.name)}`);
    a.baseUrl = await q('URL of the application under test', defaults.baseUrl);

    console.log('\nIntegrations you plan to use (all optional, you can add them later in .env):');
    for (const kind of ['grid', 'test-management', 'publisher']) {
      const names = providers.filter((p) => p.kind === kind).map((p) => p.name);
      console.log(`  ${kind.padEnd(16)} ${names.join(', ')}`);
    }
    a.integrations = await q('Names separated by commas, or Enter for none', defaults.integrations);

    const wantsXray = a.integrations.split(',').map((s) => s.trim().toLowerCase()).includes('xray');
    a.jiraKey = wantsXray ? await q('Jira project key, e.g. ACME', defaults.jiraKey) : defaults.jiraKey;
    a.owner = await q('GitHub code owner for pull requests, e.g. @acme/qa (Enter to skip)', defaults.owner);
    if (!a.keepReadme) {
      const answer = await q(`Replace the kit README with a project README (kit docs kept as ${KIT_README})? [Y/n]`, '');
      a.keepReadme = /^n/i.test(answer);
    }
    return a;
  } finally {
    rl.close();
  }
}

// ── Main ────────────────────────────────────────────────────────────────────

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(fs.readFileSync(__filename, 'utf8').split('*/')[0].replace(/^#!.*\n/, ''));
    return;
  }
  const root = path.resolve(opts.root || path.join(__dirname, '..'));

  // The registry describes each provider and the variables it needs
  process.env.PEK_ENV_FILE = 'none'; // setup must not depend on (or echo) local credentials
  const { createRegistry } = require('../integrations');
  const providers = createRegistry({ env: {}, rootDir: root })
    .list()
    .filter((p) => !IMPLICIT.has(p.name));

  const answers = validateAnswers(await ask(opts, root, providers), providers);
  const plan = planInit(root, answers, providers);

  console.log(opts.dryRun ? '\nDry run - nothing is written. Planned changes:\n' : '\nChanges:\n');
  const verb = { write: 'write ', rename: 'rename', skip: 'skip  ' };
  for (const step of plan) {
    console.log(`  ${verb[step.action]}  ${step.file}${step.to ? ` -> ${step.to}` : ''}  (${step.why})`);
  }
  if (!plan.length) console.log('  nothing to change');

  if (opts.dryRun) return;
  applyPlan(root, plan);

  const toFill = plan.filter((s) => s.action === 'write' && /to fill in:/.test(s.why));
  console.log('\nNext steps:');
  for (const s of toFill) console.log(`  -> Open ${s.file} and fill in: ${s.why.split('to fill in: ')[1]}`);
  console.log('  -> npm run pek:doctor     check what is active');
  console.log('  -> npm test               run the tests against your application');
  console.log('  -> Replace tests/example/ with your own tests when you are ready');
  console.log('     (the "Standalone smoke" CI job runs them against the demo app until then)');
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`[pek-init] ${err.message}`);
    process.exit(1);
  });
}

module.exports = { main, parseArgs, slugify, validateAnswers, buildEnvFile, buildReadme, planInit, applyPlan, KIT_README };
