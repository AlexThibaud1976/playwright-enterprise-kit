<h1 align="center">Playwright Enterprise Kit</h1>

<p align="center">
  <strong>A Playwright test framework your whole organisation can start from.</strong><br>
  Runs on its own in two minutes. Plugs into Jira/Xray, BrowserStack, Confluence, Slack and more as soon as it finds their credentials.
</p>

<p align="center">
  <a href="https://github.com/AlexThibaud1976/playwright-enterprise-kit/actions/workflows/ci-check.yml"><img alt="CI" src="https://github.com/AlexThibaud1976/playwright-enterprise-kit/actions/workflows/ci-check.yml/badge.svg?branch=main"></a>
  <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/github/license/AlexThibaud1976/playwright-enterprise-kit"></a>
  <img alt="Playwright version" src="https://img.shields.io/github/package-json/dependency-version/AlexThibaud1976/playwright-enterprise-kit/dev/%40playwright%2Ftest?label=playwright">
  <img alt="Node.js 22 or later" src="https://img.shields.io/badge/node-%E2%89%A5%2022-339933">
  <a href="https://github.com/AlexThibaud1976/playwright-enterprise-kit/generate"><img alt="Use this template" src="https://img.shields.io/badge/use%20this-template-2ea44f"></a>
</p>

<p align="center">
  <img src="docs/images/test-run.png" width="860" alt="Terminal: npm run test:demo runs the 12 example tests against the bundled demo app, all passing">
</p>

## Why this kit

- **Works with nothing.** No account, no application: a bundled demo app and example tests give you a green run, an HTML report and a machine-readable result right after `npm install`.
- **Connects to anything.** Each integration switches on by itself when its credentials are present. Adding your own tool is one small plugin file — the existing code is not touched.
- **Ready for a team.** TypeScript, Page Object Model, evidence screenshots, a parameterised GitHub Actions workflow, and an MCP server to drive the whole pipeline in natural language.

## Try it in two minutes

Requires **Node.js 22+**. No account and no application needed.

```bash
git clone https://github.com/AlexThibaud1976/playwright-enterprise-kit.git
cd playwright-enterprise-kit
npm install
npx playwright install chromium

npm run test:demo      # starts the demo app and runs the example tests
npm run test:report    # opens the HTML report
npm run pek:doctor     # shows which integrations are on (none yet - that's fine)
```

Nothing to install at all? Open the kit in a ready-made cloud environment (Node, Chromium and the Playwright extension included), then run `npm run test:demo` in its terminal:

[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/AlexThibaud1976/playwright-enterprise-kit)

The same definition ([`.devcontainer/`](.devcontainer/devcontainer.json)) works locally with the VS Code Dev Containers extension.

| The demo app under test | The report you get |
|---|---|
| <img src="docs/images/demo-dashboard.png" alt="Demo app dashboard: a release checklist with tasks, filters and a progress counter"> | <img src="docs/images/html-report.png" alt="Playwright HTML report listing the 12 passed example tests with their tags"> |

`pek:doctor` tells you where you stand and what each integration still needs:

<p align="center">
  <img src="docs/images/pek-doctor.png" width="860" alt="Terminal: pek:doctor lists the execution grids, test management tools and publishers, with the variables each one needs">
</p>

## What is included

| Area | What you get |
|---|---|
| **Test framework** | TypeScript, Page Object Model (`pages/`), example tests with tags, evidence screenshots, HTML + JUnit + JSON reports |
| **Execution grids** | local browsers (default), BrowserStack, LambdaTest, any Playwright server (Docker, Browserless, Moon…) |
| **Test management** | Xray (Jira), Zephyr Scale, TestRail, Qase |
| **Notifications and dashboards** | GitHub job summary, Confluence, Slack, Microsoft Teams, generic webhook (n8n, Zapier, Power Automate…) |
| **CI/CD** | GitHub Actions: parameterised manual runs, push/PR runs, PR checks |
| **AI** | MCP server exposing the pipeline as tools for Claude Code, Claude Desktop or any MCP client |
| **Your own tool** | one plugin file — see [Connecting any other system](docs/integrations.md#11-connecting-any-other-system-write-your-own-provider) |

Everything except the test framework is **optional**. Full operating guide: [docs/integrations.md](docs/integrations.md) · [mode opératoire FR](docs/integrations-fr.md).

---

## Start your own project

### 1. Create your repo from this template

On GitHub, click **[Use this template](https://github.com/AlexThibaud1976/playwright-enterprise-kit/generate)** → **Create a new repository**.

### 2. Clone and install

Requires **Node.js 22+** (the CI runs on Node 24 LTS).

```bash
git clone https://github.com/yourorg/your-project-tests.git
cd your-project-tests
npm install
npx playwright install
```

### 3. Set up your project

```bash
npm run pek:init
```

A few questions (project name, URL of your application, the integrations you plan to use), then the wizard renames the project, writes your `.env`, sets the Jira project key and the code owners, and gives you a project README — the kit documentation stays next to it as `KIT-README.md`. It never asks for a secret, and `npm run pek:init -- --dry-run` shows the plan without writing anything.

Prefer doing it by hand? Copy the template and edit it:

```bash
cp .env.example .env
# Edit .env with your values (BASE_URL, then uncomment the integrations you use)
```

`.env` is loaded automatically by every kit command, on Windows, macOS and Linux — no `source`, no `export`. A variable already set in your shell or in CI always wins over the file. This step is optional: without a `.env` the kit runs standalone.

### 4. Run the tests

```bash
npm test                    # All tests (headless)
npm run test:headed         # With visible browser
npm run test:ui             # Playwright interactive mode
npm run test:example        # Example tests only
npm run test:demo           # Example tests against the bundled demo app
npm run test:unit           # Unit tests of the integration layer
```

### 5. View the report and publish

```bash
npm run test:report
npm run pek:publish         # builds run-result.json and feeds every active integration
```

---

## Adding your own tests

### 1. Create a Page Object

```typescript
// pages/login.page.ts
import { BasePage } from './base.page';

export class LoginPage extends BasePage {
  // User-facing locators survive markup changes better than CSS selectors
  readonly emailInput = this.page.getByLabel('Email');
  readonly passwordInput = this.page.getByLabel('Password');
  readonly submitButton = this.page.getByRole('button', { name: 'Sign in' });

  async login(email: string, password: string) {
    await this.navigate('/login');
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }
}
```

Working examples to copy: [`pages/login.page.ts`](pages/login.page.ts) and [`pages/dashboard.page.ts`](pages/dashboard.page.ts), used by the tests in [`tests/example/`](tests/example/).

### 2. Write the tests

```typescript
// tests/auth/login.spec.ts
// Import from test-fixtures (not @playwright/test) so the test runs
// locally or on BrowserStack depending on the credentials present.
import { test, expect } from '../../test-fixtures';
import { LoginPage } from '../../pages/login.page';
import { captureEvidence } from '../../utils/helpers';

test.describe('Login', () => {
  test('User can login with valid credentials', async ({ page }, testInfo) => {
    // Link to Jira (optional)
    testInfo.annotations.push({ type: 'test_key', description: 'MYPROJECT-1' });

    const loginPage = new LoginPage(page);
    await loginPage.login('user@example.com', 'password');

    await captureEvidence(page, testInfo, 'after-login');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });
});
```

No `waitForLoadState('networkidle')` and no fixed delays: Playwright actions and `expect(locator)` assertions wait on their own.

### 3. Tag the tests you want to run together

```typescript
test('User can pay by card', { tag: '@checkout' }, async ({ page }) => { /* ... */ });

test.describe('Catalog', { tag: ['@catalog', '@smoke'] }, () => { /* ... */ });
```

```bash
npx playwright test --grep @checkout          # locally
npx playwright test --grep "@smoke|@sanity"   # several tags
```

In GitHub Actions, type the tag in the **testTag** field when you start the workflow — nothing to edit in the workflow file. The tag is added to the run title everywhere it is published (Jira, Confluence, Slack…).

<details>
<summary>Selecting by folder or file instead (<code>testScope</code>)</summary>

The `testScope` list selects a folder or a file, and can be combined with `testTag`. To add an entry, edit `.github/workflows/playwright.yml` in two places:

```yaml
# In workflow_dispatch.inputs.testScope.options:
          - login

# In the "scope" job, "Map the scope to a test path" step:
            "login")
              PATTERN="tests/auth/login.spec.ts"
              DESCRIPTION="Login Tests"
              ;;
```

</details>

---

## Keeping your pipeline up to date

A repository created from a template never receives the template's later changes. For the CI pipeline there is a way around it: the pipeline is a **reusable workflow**, [`pek-run.yml`](.github/workflows/pek-run.yml), and your `playwright.yml` only calls it. Out of the box it calls the copy in your own repository. To follow the kit instead, point the call at a release of the kit — in `.github/workflows/playwright.yml`, job `test-browserstack`:

```yaml
  test-browserstack:
    name: Tests (manual dispatch)
    needs: scope
    if: ${{ github.event_name == 'workflow_dispatch' }}
    uses: AlexThibaud1976/playwright-enterprise-kit/.github/workflows/pek-run.yml@v1.3.0
    with:
      kitRef: v1.3.0
      jiraProjectKey: MYPROJECT
      # ...the other inputs, unchanged
    secrets: inherit
```

v1.3.0 is the first release that contains the reusable workflow; use it or any later release tag, and the same one on both lines: `uses: …@tag` selects the pipeline steps, `kitRef` the scripts those steps run. Updating is then a matter of changing the tag.

What this updates is the **pipeline**: grid selection, test run, Xray, Confluence and the other publishers. The code your tests import at run time (`test-fixtures.js`, the Playwright configs, `integrations/`) stays the copy in your repository. If your repository belongs to another organisation than the kit and `secrets: inherit` is refused, pass the secrets you use by name.

---

## Integrations

Everything below (Jira/Xray, BrowserStack, Confluence) is **optional**. Selection rules, every provider's variables, CI setup and how to add your own tool are in the operating guide: **[docs/integrations.md](docs/integrations.md)** · **[docs/integrations-fr.md](docs/integrations-fr.md)**.

```bash
npm run pek:doctor                                   # what is configured / active
npm run pek:publish -- --scope "Smoke" --dry-run     # what would be published
PEK_GRID=local npm test                              # force local browsers
PEK_PUBLISHERS=slack,teams npm run pek:publish       # choose publishers
```

---

## Jira / Xray configuration

### Prerequisites

- Jira Cloud account with Xray installed
- An existing Jira project (e.g. `MYPROJECT`)
- Xray Cloud credentials (client_id + client_secret)

### Environment variables

In `.env`:

```env
JIRA_URL=https://yourcompany.atlassian.net
JIRA_USER=your.email@example.com
JIRA_API_TOKEN=your_jira_api_token
JIRA_PROJECT_KEY=MYPROJECT
XRAY_CLIENT_ID=your_xray_client_id
XRAY_CLIENT_SECRET=your_xray_client_secret
```

> Jira API tokens can be created at: https://id.atlassian.com/manage-profile/security/api-tokens
> Xray Cloud credentials are created in: Xray → API Keys

### Linking a test to Jira

In a test, add the `test_key` annotation:

```typescript
test('User can login', async ({ page }, testInfo) => {
  testInfo.annotations.push({ type: 'test_key', description: 'MYPROJECT-42' });
  // ...
});
```

> If the test does not yet have a test_key (new test), do not add the annotation.
> Xray will automatically create a new Test in Jira.

### Test workflow

1. Create a **Test Plan** in Jira (e.g. `MYPROJECT-100`)
2. Trigger the GitHub Actions workflow with the Test Plan key
3. Xray automatically creates a **Test Execution** linked to the Test Plan
4. The Test Execution is enriched: title, labels, custom fields, HTML report, GitHub/BrowserStack links

---

## BrowserStack configuration

### Prerequisites

- BrowserStack Automate account
- Credentials: `BROWSERSTACK_USERNAME` + `BROWSERSTACK_ACCESS_KEY`

### Locally

```bash
cp .env.browserstack.example .env.browserstack
# Edit .env.browserstack with your credentials
npm run test:browserstack
```

`.env.browserstack` is read by the BrowserStack commands only, so credentials stored there never turn a plain `npm test` into a BrowserStack run. Put them in `.env` instead if you want BrowserStack to be selected automatically.

### Via GitHub Actions (workflow_dispatch)

Parameters available when triggering manually:

| Parameter      | Description                           | Examples                    |
|---------------|---------------------------------------|------------------------------|
| `issueKey`    | Jira Test Plan key (optional — Xray upload only when set) | `MYPROJECT-100` |
| `grid`        | Execution grid (`auto` = BrowserStack > LambdaTest > local depending on the secrets) | `auto`, `browserstack`, `lambdatest`, `local` |
| `os`          | Operating system                      | `Windows`, `Mac`            |
| `osVersion`   | OS version                            | `11`, `Sequoia`, `Tahoe`    |
| `browser`     | Browser                               | `chrome`, `firefox`, `safari`, `edge` |
| `browserVersion` | Browser version                   | `latest`, `latest-1`, `140` |
| `testScope`   | Test scope (folder or file)           | `all`, `sanity`, `example`  |
| `testTag`     | Tag or title filter (optional), passed to `--grep` | `@smoke`, `@checkout` |
| `confluenceReport` | Publish to Confluence          | `true` / `false`            |

### GitHub Actions secrets to configure

In **Settings > Secrets and variables > Actions** — all optional: without any secret a manual run executes locally (against the demo app when the `BASE_URL` variable is not set) and still publishes the GitHub summary. Secrets for LambdaTest, TestRail, Qase, Zephyr Scale, Slack, Teams and webhooks: see [docs/integrations.md §8](docs/integrations.md#8-github-actions).

**Jira/Xray (for upload):**
```
JIRA_URL
JIRA_USER
JIRA_API_TOKEN
XRAY_CLIENT_ID
XRAY_CLIENT_SECRET
```

**BrowserStack (for BrowserStack runs):**
```
BROWSERSTACK_USERNAME
BROWSERSTACK_ACCESS_KEY
```

**Confluence (optional):**
```
CONFLUENCE_URL          # e.g. https://yourco.atlassian.net/wiki
CONFLUENCE_USER
CONFLUENCE_API_TOKEN
CONFLUENCE_SPACE_KEY    # e.g. QA
CONFLUENCE_PAGE_TITLE   # e.g. Test Execution Dashboard
CONFLUENCE_PARENT_PAGE_ID  # optional
```

**Jira custom fields (optional):**
```
JIRA_CUSTOM_FIELD_OS
JIRA_CUSTOM_FIELD_OS_VERSION
JIRA_CUSTOM_FIELD_BROWSER
JIRA_CUSTOM_FIELD_BROWSER_VERSION
JIRA_CUSTOM_FIELD_TEST_SCOPE
```

> To retrieve Jira custom field IDs, call:
> `GET https://yourco.atlassian.net/rest/api/3/field`

---

## Reporting

### Playwright report (HTML)

Generated automatically after each run in `playwright-report/`.

```bash
npm run test:report
```

### GitHub Actions report

A visual summary is displayed in the **Summary** tab of the GitHub Actions job (via `@estruyf/github-actions-reporter`).

### Jira/Xray report

Each run creates a **Test Execution** in Jira with:
- Title: `[PASS/FAIL] Test Execution - <scope> - <device>`
- Labels: device name + result (PASS/FAIL)
- Custom fields: OS, browser, version, scope
- Attachment: Playwright HTML report
- Links: GitHub Actions + BrowserStack

### Confluence dashboard (optional)

Enable `confluenceReport: true` when triggering the workflow.
The Confluence page is created automatically if it does not exist, and updated with a new row after each run.

Columns: Date | Result | Scope | OS | Browser | Jira Test Execution | GitHub | BrowserStack

---

## MCP Server — drive the kit in natural language

The kit ships with an **MCP (Model Context Protocol) server** that exposes the whole pipeline as tools for AI assistants — Claude Code, Claude Desktop, or any MCP-compatible client. One prompt chains the full workflow:

> *"Run the smoke tests on Chrome latest / Windows 11 via BrowserStack, upload the results to Xray under Test Plan MYPROJECT-100 and update the Confluence dashboard."*

| Tool | Purpose |
|---|---|
| `pek_run_tests` | Run the Playwright suite (config reporters preserved) |
| `pek_get_last_run_summary` | Inspect last-run artefacts (read-only) |
| `pek_resolve_browserstack_config` | Validate an OS/browser combo via the BrowserStack API |
| `pek_get_browserstack_build_link` | Find the Automate dashboard URL for a build |
| `pek_upload_to_xray` | Create a Jira Test Execution from JUnit results |
| `pek_update_confluence_report` | Append a row to the Confluence dashboard |
| `pek_list_integrations` | List the kit integrations and which are active |
| `pek_publish_results` | Publish the last run to every active integration (TestRail, Slack, Teams…) |

### Quick start

```bash
npm run mcp:setup      # installs and builds mcp-server/
```

**Claude Code**: nothing else to do. The repository ships a [`.mcp.json`](.mcp.json) that declares the server; open the folder in Claude Code and approve it. **Claude Desktop** and other clients: declare the server in their configuration file — full examples in the guides below.

The server reads the kit's `.env`, so the credentials you already put there are all it needs; a variable set in the MCP client configuration wins over the file.

Design principles: the existing kit scripts remain the **single source of truth** (the server wraps them), and **credentials never transit through the model** — they stay in `.env`, the MCP client configuration or your shell environment, and are read by the server process only.

**Full documentation:**
- 🇬🇧 [MCP Server User Guide](docs/mcp-server-user-guide.md)
- 🇫🇷 [Guide utilisateur du serveur MCP](docs/mcp-server-user-guide-fr.md)
- Short version: [mcp-server/README.md](mcp-server/README.md)

---

## Adapting the framework to your project

### Minimum steps

`npm run pek:init` does steps 2, 3 (Jira key), 5 and 8 for you.

1. **`playwright.config.ts`**: adjust `workers`, `retries`, `projects` (browsers)
2. **`package.json`**: update `name`, `description`, `author`
3. **`.github/workflows/playwright.yml`**: change `jiraProjectKey`
4. **`browserstack.config.js`**: change `projectName`
5. **`.env.example`**: adapt `BASE_URL`, `JIRA_PROJECT_KEY`
6. **Tests**: replace `tests/example/` with your actual tests
7. **`pek.config.js`** *(optional)*: pin the integrations you want instead of `auto`
8. **`.github/CODEOWNERS`** *(optional)*: name the team that reviews pull requests

### Recommendations

- Organize tests by feature: `tests/auth/`, `tests/checkout/`, `tests/catalog/`
- Create one Page Object per page/component: `pages/login.page.ts`, `pages/header.page.ts`
- Use `generateUserData()` for dynamic test data
- Use `captureEvidence()` for screenshots attached to Xray
- Never commit `.env` or `.env.browserstack` (already in `.gitignore`)
- Link tests to your test-management tool: `test_key` (Xray), `C123` in the title or a `testrail_case` annotation (TestRail), `qase_id` (Qase), `PROJ-T12` in the title (Zephyr Scale)

<details>
<summary><strong>Project structure</strong></summary>

```
playwright-enterprise-kit/
├── .github/
│   ├── workflows/
│   │   ├── playwright.yml          # Your triggers, run parameters and scopes; calls pek-run.yml
│   │   ├── pek-run.yml             # Reusable pipeline: grid, tests, Xray, Confluence, publishers
│   │   ├── ci-check.yml            # PR checks (typecheck, unit tests, standalone smoke, MCP build)
│   │   └── devcontainer.yml        # Builds the dev container and runs the demo tests in it
│   └── dependabot.yml              # Weekly dependency / GitHub Actions updates
├── demo-site/                      # Demo app (sign-in + dashboard) to try the kit without any application
├── docs/
│   ├── integrations.md             # Integrations operating guide (EN)
│   ├── integrations-fr.md          # Mode opératoire des intégrations (FR)
│   ├── mcp-server-user-guide.md    # MCP server user guide (EN)
│   ├── mcp-server-user-guide-fr.md # Guide utilisateur du serveur MCP (FR)
│   └── images/                     # README screenshots (+ generate.js to refresh them)
├── integrations/                   # Pluggable providers (grids, test management, publishers)
│   ├── index.js                    # Registry: selection, auto-detection, plugins
│   ├── grids/                      # local, browserstack, lambdatest, remote
│   ├── test-management/            # xray, zephyr-scale, testrail, qase
│   ├── publishers/                 # github-summary, confluence, slack, teams, webhook
│   ├── lib/                        # run-result.json builder, publication engine, .env loader, HTTP helper
│   └── _template/                  # Starting point for your own provider
├── .devcontainer/                  # Dev container / GitHub Codespaces definition
├── .mcp.json                       # Declares the MCP server to Claude Code
├── mcp-server/                     # MCP server: the kit as AI-drivable tools
│   ├── src/                        # TypeScript sources (8 pek_* tools)
│   └── README.md                   # Short setup guide
├── pages/
│   ├── base.page.ts               # Base class for your Page Objects
│   ├── login.page.ts              # Example Page Object (demo app)
│   └── dashboard.page.ts          # Example Page Object (demo app)
├── scripts/
│   ├── update-confluence-report.js # Update Confluence dashboard
│   ├── resolve-browserstack-config.js  # Validate BrowserStack configuration
│   ├── get-browserstack-build-link.js  # Retrieve BrowserStack build link
│   ├── add-timestamps-to-xray-report.js # Post-process Xray XML report
│   ├── remove-test-keys.js         # Remove orphan test_keys
│   ├── pek-init.js                 # Project setup wizard (npm run pek:init)
│   ├── pek-publish.js              # Publish the last run to every active integration
│   ├── pek-doctor.js               # Show which integrations are configured / active
│   └── demo-server.js              # Static server for demo-site/
├── tests/
│   └── example/
│       ├── 01-sanity.spec.ts       # Sanity check, works against any application (@sanity)
│       ├── 02-login.spec.ts        # Sign-in scenarios with a Page Object
│       └── 03-dashboard.spec.ts    # User journey: steps, lists, filters
├── utils/
│   └── helpers.ts                  # Generic utilities
├── browserstack.config.js          # Centralized BrowserStack configuration
├── browserstack-fixtures.js        # Playwright fixtures for BrowserStack
├── browserstack-reporter.js        # Custom BrowserStack reporter
├── playwright.config.ts            # Main Playwright configuration
├── playwright.config.browserstack.js  # BrowserStack Playwright configuration
├── playwright.config.grid.js       # Generic cloud grid configuration (LambdaTest...)
├── playwright.config.demo.ts       # Runs the example tests against demo-site/
├── pek.config.js                   # Optional integration selection (no secrets)
├── test-fixtures.js                # Auto fixture selector (active grid)
├── test-fixtures.d.ts              # Types for test-fixtures.js
├── tsconfig.json
├── package.json
├── .env.example                    # Environment variables template
└── .env.browserstack.example       # BrowserStack configuration template
```

</details>

---

## Support and license

For any question or contribution, open an issue on the repository.

Released under the [MIT License](LICENSE).
