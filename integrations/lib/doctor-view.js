/**
 * Playwright Enterprise Kit - human-readable view for `npm run pek:doctor`.
 *
 * Pure function of the registry description (createRegistry().describe()) and
 * of the env-file report, so it can be unit-tested without a terminal.
 * Only variable NAMES are ever shown, never values.
 */

const KINDS = [
  { kind: 'grid', title: 'Execution grid', hint: 'where the browsers run', selection: 'grid' },
  { kind: 'test-management', title: 'Test management', hint: 'where the results are kept', selection: 'testManagement' },
  { kind: 'publisher', title: 'Publishers', hint: 'who gets notified', selection: 'publishers' },
];

const ANSI = { reset: 0, bold: 1, dim: 2, red: 31, green: 32, yellow: 33, cyan: 36 };

function painter(color) {
  const wrap = (code) => (text) => (color ? `\u001b[${code}m${text}\u001b[${ANSI.reset}m` : String(text));
  return Object.fromEntries(Object.entries(ANSI).map(([name, code]) => [name, wrap(code)]));
}

/** Colours only on an interactive terminal; NO_COLOR and FORCE_COLOR are honoured. */
function wantsColor(stream = process.stdout, env = process.env) {
  if (env.NO_COLOR) return false;
  if (env.FORCE_COLOR && env.FORCE_COLOR !== '0') return true;
  return Boolean(stream && stream.isTTY);
}

/**
 * @param {object} info       createRegistry().describe()
 * @param {object} envReport  getEnvReport() from load-env.js
 * @param {{color?: boolean}} [options]
 * @returns {string}
 */
function renderDoctor(info, envReport = { disabled: false, files: [] }, options = {}) {
  const c = painter(Boolean(options.color));
  const out = [];
  const nameWidth = Math.max(...info.providers.map((p) => p.name.length)) + 2;
  const labelWidth = Math.max(...info.providers.map((p) => p.label.length)) + 2;

  out.push(c.bold('Playwright Enterprise Kit') + c.dim(' · integrations'));
  out.push('');
  out.push(`  ${c.dim('Config file')}   ${info.configFile || 'none (defaults)'}`);

  let envLine;
  if (envReport.disabled) envLine = 'disabled (PEK_ENV_FILE=none)';
  else if (!envReport.files.length) envLine = 'none found ' + c.dim('(optional: copy .env.example to .env)');
  else envLine = envReport.files.map((f) => `${f.file} (${f.loaded.length} variable${f.loaded.length === 1 ? '' : 's'})`).join(', ');
  out.push(`  ${c.dim('Env files')}     ${envLine}`);

  const placeholders = envReport.files.filter((f) => f.ignoredPlaceholders.length);
  for (const f of placeholders) {
    out.push(`  ${c.yellow('!')} ${f.file}: placeholder values ignored for ${f.ignoredPlaceholders.join(', ')}`);
  }

  if (info.gridError) {
    out.push('');
    out.push(`  ${c.red('✖ ' + info.gridError)}`);
  }

  for (const { kind, title, hint, selection } of KINDS) {
    const sel = info.selection[selection];
    out.push('');
    out.push(`  ${c.bold(title)} ${c.dim(`— ${hint}`)}   ${c.dim(`${sel.value} (${sel.source})`)}`);
    for (const p of info.providers.filter((x) => x.kind === kind)) {
      let mark;
      let state;
      if (p.active) {
        mark = c.green('●');
        state = c.green('active');
      } else if (p.configured) {
        mark = c.yellow('◐');
        state = c.yellow('ready') + c.dim(' (configured, not selected)');
      } else {
        mark = c.dim('○');
        state = c.dim(`needs ${p.missingEnv.join(', ')}`);
      }
      out.push(`    ${mark} ${p.name.padEnd(nameWidth)}${p.label.padEnd(labelWidth)}${state}`);
    }
  }

  out.push('');
  out.push(`  ${c.green('●')} active   ${c.yellow('◐')} ready   ${c.dim('○')} off`);

  // ── Next steps ────────────────────────────────────────────────────────────
  const active = info.providers.filter((p) => p.active);
  const activeGrid = active.find((p) => p.kind === 'grid');
  const others = active.filter((p) => p.kind !== 'grid');
  const steps = [];

  if (info.gridError) {
    steps.push('Fix the grid selection above, or force local browsers: PEK_GRID=local');
  }
  if (placeholders.length) {
    steps.push('Replace the placeholder values in your env file with real ones (or comment the lines out)');
  }
  if (!others.length && (!activeGrid || activeGrid.name === 'local')) {
    steps.push(`Standalone mode, no account needed. Try it: ${c.cyan('npm run test:demo')}`);
    steps.push(`To switch an integration on, set the variables listed after "needs" in ${c.cyan('.env')} (template: .env.example)`);
  } else {
    const names = others.map((p) => p.name).join(', ');
    if (activeGrid && activeGrid.name !== 'local') steps.push(`Tests will run on ${activeGrid.label}. Force local browsers with PEK_GRID=local`);
    if (names) steps.push(`See what would be sent to ${names}, without sending it: ${c.cyan('npm run pek:publish -- --dry-run')}`);
  }
  steps.push('Guide: docs/integrations.md');

  out.push('');
  out.push(c.bold('Next steps'));
  for (const s of steps) out.push(`  ${c.cyan('→')} ${s}`);

  return out.join('\n');
}

module.exports = { renderDoctor, wantsColor };
