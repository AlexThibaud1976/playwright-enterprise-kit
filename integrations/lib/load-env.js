/**
 * Playwright Enterprise Kit - .env loader
 *
 * Loads the kit's env files into process.env so that `cp .env.example .env`
 * is all a user has to do - no `source`, no `export`, same on every OS.
 *
 * Rules:
 *   - Variables already present in the environment ALWAYS win (CI secrets,
 *     shell exports, MCP client config are never overridden).
 *   - Default files, relative to the kit root: .env.local, then .env
 *     (the first file that defines a variable wins).
 *   - `extra` files (e.g. .env.browserstack) are opt-in: only the BrowserStack
 *     entry points ask for them, so BrowserStack credentials kept in that file
 *     never turn a plain `npm test` into a BrowserStack run.
 *   - Placeholder values copied from the *.example files (your_xxx,
 *     https://yourcompany...) are ignored, so an unedited copy never
 *     "configures" an integration with fake credentials.
 *   - PEK_ENV_FILE=none disables loading; PEK_ENV_FILE=a,b replaces the
 *     default file list.
 *
 * Never logs values - only file names and variable names are reported.
 */

const fs = require('fs');
const path = require('path');
const { parseEnv } = require('util');

const DEFAULT_FILES = ['.env.local', '.env'];
const PLACEHOLDER = /^your[_.]|yourcompany\./i;

// Files already processed in this process: absolute path -> report entry
const processed = new Map();

function isPlaceholder(value) {
  return PLACEHOLDER.test(String(value).trim());
}

/**
 * @param {object} [options]
 * @param {string} [options.rootDir] kit root (default: PEK_ROOT or the repo root)
 * @param {NodeJS.ProcessEnv} [options.env] target environment (default: process.env)
 * @param {string[]} [options.extra] opt-in files loaded before the default ones
 * @returns {{disabled: boolean, files: Array<{file: string, loaded: string[], ignoredPlaceholders: string[]}>}}
 */
function loadEnvFiles(options = {}) {
  const env = options.env || process.env;
  const rootDir =
    options.rootDir || (env.PEK_ROOT ? path.resolve(env.PEK_ROOT) : path.resolve(__dirname, '..', '..'));

  const setting = String(env.PEK_ENV_FILE || '').trim();
  if (setting.toLowerCase() === 'none') return { disabled: true, files: [] };

  const defaults = setting
    ? setting.split(',').map((s) => s.trim()).filter(Boolean)
    : DEFAULT_FILES;
  const names = [...(options.extra || []), ...defaults];

  // A caller-supplied env (unit tests) gets its own bookkeeping: the cache only
  // protects process.env from being re-read by every module that requires us.
  const cache = env === process.env ? processed : new Map();

  for (const name of names) {
    const file = path.isAbsolute(name) ? name : path.join(rootDir, name);
    if (cache.has(file) || !fs.existsSync(file)) continue;

    const entry = { file: path.relative(rootDir, file) || name, loaded: [], ignoredPlaceholders: [] };
    cache.set(file, entry);

    // Strip a UTF-8 BOM: Windows editors add one and it would corrupt the first key
    const parsed = parseEnv(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    for (const [key, value] of Object.entries(parsed)) {
      if (value === '') continue;
      if (isPlaceholder(value)) {
        entry.ignoredPlaceholders.push(key);
        continue;
      }
      if (env[key] !== undefined && env[key] !== '') continue; // the environment wins
      env[key] = value;
      entry.loaded.push(key);
    }
  }

  return { disabled: false, files: [...cache.values()] };
}

/** What has been loaded into process.env so far (file and variable NAMES only). */
function getEnvReport() {
  const setting = String(process.env.PEK_ENV_FILE || '').trim().toLowerCase();
  return { disabled: setting === 'none', files: [...processed.values()] };
}

module.exports = { loadEnvFiles, getEnvReport, isPlaceholder, DEFAULT_FILES };
