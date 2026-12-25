#!/usr/bin/env node
/**
 * Regenerates the screenshots used by the README, from the real thing:
 *
 *   demo-dashboard.png                   the bundled demo app, signed in
 *   pek-doctor.png                       the pek:doctor view of a fresh clone (no credentials), drawn as a terminal
 *   test-run.png                         actual output of the example tests, drawn as a terminal
 *   html-report.png                      the Playwright HTML report of that run
 *
 * Usage (from the kit root, Chromium installed):  node docs/images/generate.js
 * Documentation tooling only - nothing in the kit depends on this file.
 */
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..', '..');
const OUT = __dirname;
const PORT = '4188';
const SIDE_BY_SIDE = { width: 700, height: 500 };
const BASE = `http://localhost:${PORT}`;

// Same result on every machine: no local .env, no colour detection surprises
const ENV = { ...process.env, PEK_ENV_FILE: 'none', FORCE_COLOR: '1', CI: 'true', DEMO_PORT: PORT };
delete ENV.NO_COLOR;

/** Runs a Node script of the kit and returns its combined output. */
function runNode(args) {
  const r = spawnSync(process.execPath, args, { cwd: ROOT, env: ENV, encoding: 'utf8' });
  return (r.stdout || '') + (r.stderr || '');
}

// ── ANSI -> HTML ────────────────────────────────────────────────────────────
const COLORS = {
  30: '#5c6370', 31: '#ff7b72', 32: '#56d364', 33: '#e3b341', 34: '#79c0ff', 35: '#d2a8ff', 36: '#76e3ea', 37: '#e6edf3',
  90: '#8b949e', 91: '#ffa198', 92: '#7ee787', 93: '#f2cc60', 94: '#a5d6ff', 95: '#e2c5ff', 96: '#b3f0ff', 97: '#ffffff',
};
const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function ansiToHtml(text) {
  let state = {};
  const style = () => {
    const css = [];
    if (state.color) css.push(`color:${state.color}`);
    if (state.bold) css.push('font-weight:700');
    if (state.dim) css.push('opacity:.6');
    return css.join(';');
  };
  return text
    .split(/(\u001b\[[0-9;]*m)/)
    .map((part) => {
      const m = /^\u001b\[([0-9;]*)m$/.exec(part);
      if (!m) return part ? `<span style="${style()}">${escapeHtml(part)}</span>` : '';
      for (const code of (m[1] || '0').split(';').map(Number)) {
        if (code === 0) state = {};
        else if (code === 1) state.bold = true;
        else if (code === 2) state.dim = true;
        else if (code === 22) { state.bold = false; state.dim = false; }
        else if (code === 39) delete state.color;
        else if (COLORS[code]) state.color = COLORS[code];
      }
      return '';
    })
    .join('');
}

function terminalPage(title, command, output) {
  return `<!doctype html><meta charset="utf-8"><style>
    /* Transparent page: the rounded corners must not carry a page colour, the README is read on light and dark themes */
    html, body { background: transparent; }
    body { margin: 0; padding: 28px; font-family: system-ui, sans-serif; }
    .win { display: inline-block; min-width: 760px; background: #0d1117; border-radius: 12px; overflow: hidden; }
    .bar { display: flex; align-items: center; gap: 8px; padding: 12px 16px; background: #161b22; color: #8b949e; font-size: 13px; }
    .dot { width: 12px; height: 12px; border-radius: 50%; }
    .bar span.title { margin-left: 10px; }
    pre { margin: 0; padding: 18px 22px 22px; color: #e6edf3; font: 14px/1.55 "Cascadia Mono", Consolas, "DejaVu Sans Mono", monospace; white-space: pre; }
    .prompt { color: #56d364; } .cmd { color: #e6edf3; font-weight: 700; }
  </style><div class="win" id="shot">
    <div class="bar"><i class="dot" style="background:#ff5f57"></i><i class="dot" style="background:#febc2e"></i><i class="dot" style="background:#28c840"></i><span class="title">${escapeHtml(title)}</span></div>
    <pre><span class="prompt">$</span> <span class="cmd">${escapeHtml(command)}</span>\n\n${ansiToHtml(output.trim())}</pre>
  </div>`;
}

async function shootTerminal(browser, file, title, command, output) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 });
  await page.setContent(terminalPage(title, command, output));
  await page.locator('#shot').screenshot({ path: path.join(OUT, file), omitBackground: true });
  await page.close();
  console.log('wrote', file);
}

async function waitForServer(url) {
  for (let i = 0; i < 50; i++) {
    try {
      if ((await fetch(url)).ok) return;
    } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Demo server did not start on ${url}`);
}

(async () => {
  const browser = await chromium.launch();

  // 1. Terminal: pek-doctor as a fresh clone shows it - same renderer as the
  //    command, fed with an empty environment so local credentials never leak in.
  const { createRegistry } = require(path.join(ROOT, 'integrations'));
  const { renderDoctor } = require(path.join(ROOT, 'integrations', 'lib', 'doctor-view'));
  const standalone = createRegistry({ env: {}, rootDir: ROOT }).describe();
  await shootTerminal(browser, 'pek-doctor.png', 'pek-doctor', 'npm run pek:doctor',
    renderDoctor(standalone, { disabled: false, files: [] }, { color: true }));

  // 2. Terminal: the example tests against the demo app (also produces the HTML report)
  const testOutput = runNode([require.resolve('@playwright/test/cli'), 'test', '--config=playwright.config.demo.ts']);
  const lines = testOutput
    .split(/\r?\n/)
    .filter((l) => !/\[evidence\]/.test(l))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n');
  await shootTerminal(browser, 'test-run.png', 'test:demo', 'npm run test:demo', lines);

  // 3. The demo app itself
  const server = spawn(process.execPath, ['scripts/demo-server.js'], { cwd: ROOT, env: ENV, stdio: 'ignore' });
  try {
    await waitForServer(BASE);
    // Shown at half the README width: a narrow viewport keeps the text readable there
    const page = await browser.newPage({ viewport: SIDE_BY_SIDE, deviceScaleFactor: 2 });
    await page.goto(`${BASE}/login/`);
    await page.getByLabel('Email').fill('demo@example.com');
    await page.getByLabel('Password').fill('demo1234');
    await page.getByRole('button', { name: 'Sign in' }).click();
    await page.getByLabel('New task').fill('Update the changelog');
    await page.getByRole('button', { name: 'Add task' }).click();
    await page.getByRole('heading', { name: 'Dashboard' }).waitFor();
    await page.screenshot({ path: path.join(OUT, 'demo-dashboard.png') });
    console.log('wrote demo-dashboard.png');
    await page.close();
  } finally {
    server.kill();
  }

  // 4. The Playwright HTML report of the run above
  const report = path.join(ROOT, 'playwright-report', 'index.html');
  if (!fs.existsSync(report)) throw new Error('playwright-report/index.html not found - did the test run fail?');
  const reportPage = await browser.newPage({ viewport: SIDE_BY_SIDE, deviceScaleFactor: 2 });
  await reportPage.goto(pathToFileURL(report).href);
  await reportPage.getByText('Sign in', { exact: false }).first().waitFor();
  await reportPage.screenshot({ path: path.join(OUT, 'html-report.png') });
  console.log('wrote html-report.png');

  await browser.close();
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
