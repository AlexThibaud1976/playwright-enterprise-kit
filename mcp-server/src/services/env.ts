import { createRequire } from "node:module";
import path from "node:path";
import { PEK_ROOT } from "../constants.js";

/**
 * Loads the kit's env files (.env.local, .env) into the server process, with
 * the kit's own loader so the rules are the same everywhere:
 *   - a variable already set (MCP client config, shell) always wins;
 *   - placeholder values copied from .env.example are ignored;
 *   - PEK_ENV_FILE=none disables loading.
 *
 * This lets the server start from a bare `.mcp.json` (no `env` block): the
 * credentials stay in the kit's git-ignored .env, read by this process and
 * never sent to the model. .env.browserstack is NOT loaded here: it stays
 * opt-in, read only by the BrowserStack scripts the tools wrap.
 *
 * Never throws: an older kit without the loader simply loads nothing.
 *
 * @returns names of the files that were read (for the startup log)
 */
export function loadKitEnv(): string[] {
  try {
    const require = createRequire(import.meta.url);
    const loader = require(path.join(PEK_ROOT, "integrations", "lib", "load-env.js")) as {
      loadEnvFiles: (options: { rootDir: string }) => { files: Array<{ file: string }> };
    };
    return loader.loadEnvFiles({ rootDir: PEK_ROOT }).files.map((f) => f.file);
  } catch {
    return [];
  }
}
