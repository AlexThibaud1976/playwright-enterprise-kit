# Playwright Enterprise Kit

Enterprise-ready Playwright framework, ready to use and distributable across all teams.

**Works standalone, connects to anything.** With no account at all the kit runs on local browsers and produces HTML, JUnit and JSON reports. Every integration switches on by itself as soon as its credentials are present — and you can plug in any other tool without touching the existing code.

**Included out-of-the-box:**
- Jira/Xray (results upload, automatic Test Execution creation)
- BrowserStack (desktop + mobile, dynamic OS/browser selection)
- Confluence (automatic historical reporting)
- GitHub Actions (parameterized workflow with visual summary)
- TypeScript + POM (Page Object Model)
- Automatic evidence (screenshots attached to Xray reports)
- MCP server (drive the whole pipeline in natural language from Claude Code / Claude Desktop)

**Optional integrations** ([operating guide](docs/integrations.md) · [mode opératoire FR](docs/integrations-fr.md)):

| Kind | Providers |
|---|---|
| Execution grid | local (default), BrowserStack, LambdaTest, any Playwright server (Docker, Browserless, Moon…) |
| Test management | Xray, Zephyr Scale, TestRail, Qase |
| Notifications / dashboards | GitHub job summary, Confluence, Slack, Microsoft Teams, generic webhook (n8n, Zapier, Power Automate…) |
| Your own tool | one small plugin file — see [Connecting any other system](docs/integrations.md#11-connecting-any-other-system-write-your-own-provider) |

---

## Project structure

```
playwright-enterprise-kit/
├── .github/
│   └── workflows/
│       ├── playwright.yml          # Parameterized CI/CD (local / BrowserStack / LambdaTest + integrations)
│       └── ci-check.yml            # PR checks (typecheck, unit tests, standalone smoke, MCP build)
│   └── dependabot.yml              # Weekly dependency / GitHub Actions updates
├── demo-site/                      # Demo app (sign-in + dashboard) to try the kit without any application
├── docs/
│   ├── integrations.md             # Integrations operating guide (EN)
│   ├── integrations-fr.md          # Mode opératoire des intégrations (FR)
│   ├── mcp-server-user-guide.md    # MCP server user guide (EN)
│   └── mcp-server-user-guide-fr.md # Guide utilisateur du serveur MCP (FR)
├── integrations/                   # Pluggable providers (grids, test management, publishers)
│   ├── index.js                    # Registry: selection, auto-detection, plugins
│   ├── grids/                      # local, browserstack, lambdatest, remote
│   ├── test-management/            # xray, zephyr-scale, testrail, qase
│   ├── publishers/                 # github-summary, confluence, slack, teams, webhook
│   ├── lib/                        # run-result.json builder, publication engine, HTTP helper
│   └── _template/                  # Starting point for your own provider
├── mcp-server/                     # MCP server: the kit as AI-drivable tools
│   ├── src/                        # TypeScript sources (8 pek_* tools)
│   └── README.md                   # Short setup guide
├── pages/
│   ├── base.page.ts               # Base class for your Page Objects
│   ├── login.page.ts              # Example Page Object (demo app)
│   └── dashboard.page.ts          # Example Page Object (demo app)
├── scripts/
│   ├── upload-xray.ps1             # Upload JUnit XML to Xray Cloud
│   ├── jira-post-execution.ps1     # Enrich the Jira Test Execution
│   ├── update-confluence-report.js # Update Confluence dashboard
│   ├── resolve-browserstack-config.js  # Validate BrowserStack configuration
│   ├── get-browserstack-build-link.js  # Retrieve BrowserStack build link
│   ├── add-timestamps-to-xray-report.js # Post-process Xray XML report
│   ├── remove-test-keys.js         # Remove orphan test_keys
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

---

## Quick start

### 1. Create your repo from this template

On GitHub, click **"Use this template"** → **"Create a new repository"**.

### 2. Clone and install

Requires **Node.js 22+** (the CI runs on Node 24 LTS).

```bash
git clone https://github.com/yourorg/your-project-tests.git
cd your-project-tests
npm install
npx playwright install
```

### 3. Configure the environment

```bash
cp .env.example .env
# Edit .env with your values (BASE_URL, then uncomment the integrations you use)
```

`.env` is loaded automatically by every kit command, on Windows, macOS and Linux — no `source`, no `export`. A variable already set in your shell or in CI always wins over the file. This step is optional: without a `.env` the kit runs standalone.

### 4. Run tests locally

No application yet, no account? Try the kit on the bundled demo app:

```bash
npx playwright install chromium
npm run test:demo           # starts demo-site/ and runs the example tests
npm run pek:doctor          # which integrations are active (none yet - that's fine)
```

Against your application:

```bash
npm test                    # All tests (headless)
npm run test:headed         # With visible browser
npm run test:ui             # Playwright interactive mode
npm run test:example        # Example tests only
npm run test:unit           # Unit tests of the integration layer
```

### 5. View the report

```bash
npm run test:report
npm run pek:publish         # builds run-result.json and feeds every active integration
```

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
  testInfo.annotations.push({ type: 'test_key', value: 'MYPROJECT-42' });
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
| `testScope`   | Test scope                            | `all`, `sanity`, `login`    |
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
    testInfo.annotations.push({ type: 'test_key', value: 'MYPROJECT-1' });

    const loginPage = new LoginPage(page);
    await loginPage.login('user@example.com', 'password');

    await captureEvidence(page, testInfo, 'after-login');
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  });
});
```

No `waitForLoadState('networkidle')` and no fixed delays: Playwright actions and `expect(locator)` assertions wait on their own.

### 3. Add the scope to the workflow

In `.github/workflows/playwright.yml`, add the scope in both sections:

```yaml
# In workflow_dispatch.inputs.testScope.options:
          - login

# In the "Determine test pattern" step:
            "login")
              echo "pattern=tests/auth/login.spec.ts" >> $GITHUB_OUTPUT
              echo "description=Login Tests" >> $GITHUB_OUTPUT
              ;;
```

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
cd mcp-server
npm install
npm run build
```

Then declare the server in your MCP client (`.mcp.json` for Claude Code, `claude_desktop_config.json` for Claude Desktop — full examples in the guides below).

Design principles: the existing kit scripts remain the **single source of truth** (the server wraps them), and **credentials never transit through the model** — they live in the MCP client configuration or your shell environment.

**Full documentation:**
- 🇬🇧 [MCP Server User Guide](docs/mcp-server-user-guide.md)
- 🇫🇷 [Guide utilisateur du serveur MCP](docs/mcp-server-user-guide-fr.md)
- Short version: [mcp-server/README.md](mcp-server/README.md)

---

## Adapting the framework to your project

### Minimum steps

1. **`playwright.config.ts`**: adjust `workers`, `retries`, `projects` (browsers)
2. **`package.json`**: update `name`, `description`, `author`
3. **`.github/workflows/playwright.yml`**: change `JIRA_PROJECT_KEY`, add your scopes
4. **`browserstack.config.js`**: change `projectName`
5. **`.env.example`**: adapt `BASE_URL`, `JIRA_PROJECT_KEY`
6. **Tests**: replace `tests/example/` with your actual tests
7. **`pek.config.js`** *(optional)*: pin the integrations you want instead of `auto`

### Recommendations

- Organize tests by feature: `tests/auth/`, `tests/checkout/`, `tests/catalog/`
- Create one Page Object per page/component: `pages/login.page.ts`, `pages/header.page.ts`
- Use `generateUserData()` for dynamic test data
- Use `captureEvidence()` for screenshots attached to Xray
- Never commit `.env` or `.env.browserstack` (already in `.gitignore`)
- Link tests to your test-management tool: `test_key` (Xray), `C123` in the title or a `testrail_case` annotation (TestRail), `qase_id` (Qase), `PROJ-T12` in the title (Zephyr Scale)

---

## Support

For any question or contribution, open an issue on the repository.
