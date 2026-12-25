#!/usr/bin/env node
/**
 * Playwright Enterprise Kit - show which integrations are available / active.
 *
 * Usage:
 *   node scripts/pek-doctor.js          # human-readable view (colours on a terminal; NO_COLOR=1 disables them)
 *   node scripts/pek-doctor.js --json   # machine-readable (used by the MCP server)
 *
 * Never prints secret values: only the NAMES of missing variables.
 */
const { createRegistry } = require('../integrations');
const { getEnvReport } = require('../integrations/lib/load-env');
const { renderDoctor, wantsColor } = require('../integrations/lib/doctor-view');

try {
  const info = createRegistry().describe();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(info));
    process.exit(0);
  }
  console.log(renderDoctor(info, getEnvReport(), { color: wantsColor() }));
} catch (err) {
  console.error(`[pek-doctor] ${err.message}`);
  process.exit(1);
}
