import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { PEK_ROOT } from "../constants.js";

/**
 * Xray upload for the pek_upload_to_xray tool.
 *
 * The upload itself (authenticate, then POST /api/v2/import/execution/junit) is
 * the kit's: integrations/test-management/xray.js `uploadJUnit`, the same code
 * the GitHub Actions workflow and `npm run pek:publish` run. This module only
 * adds what a tool call needs around it: path resolution, early checks with
 * actionable messages, and hints on the two errors a user can fix.
 */

export interface XrayUploadResult {
  execKey: string;
  reportPath: string;
  importUrl: string;
}

interface KitXray {
  uploadJUnit?: (params: {
    junitPath: string;
    projectKey: string;
    testPlanKey?: string;
    endpoint?: string;
    env: NodeJS.ProcessEnv;
  }) => Promise<{ key: string; importUrl: string }>;
}

function kitUpload(): NonNullable<KitXray["uploadJUnit"]> {
  const require = createRequire(import.meta.url);
  const provider = require(path.join(PEK_ROOT, "integrations", "test-management", "xray.js")) as KitXray;
  if (typeof provider.uploadJUnit !== "function") {
    throw new Error(
      `The kit at ${PEK_ROOT} is older than this MCP server (no uploadJUnit in integrations/test-management/xray.js). Update the kit.`
    );
  }
  return provider.uploadJUnit;
}

export async function uploadJUnitToXray(params: {
  reportPath: string;
  testPlanKey: string;
  projectKey: string;
  endpoint?: string;
}): Promise<XrayUploadResult> {
  const resolvedPath = path.isAbsolute(params.reportPath)
    ? params.reportPath
    : path.join(PEK_ROOT, params.reportPath);

  if (!fs.existsSync(resolvedPath)) {
    throw new Error(
      `JUnit report not found: ${resolvedPath}. ` +
        "Run the tests first (pek_run_tests) and make sure " +
        "@xray-app/playwright-junit-reporter is configured in playwright.config."
    );
  }

  if (!process.env.XRAY_CLIENT_ID || !process.env.XRAY_CLIENT_SECRET) {
    throw new Error(
      "XRAY_CLIENT_ID and/or XRAY_CLIENT_SECRET are not set. " +
        "Export them (or add them to your MCP client config 'env') before calling this tool."
    );
  }

  try {
    const { key, importUrl } = await kitUpload()({
      junitPath: resolvedPath,
      projectKey: params.projectKey,
      testPlanKey: params.testPlanKey,
      endpoint: params.endpoint,
      env: process.env,
    });
    return { execKey: key, reportPath: resolvedPath, importUrl };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/\/api\/v2\/authenticate\b/.test(message) || /returned no token/.test(message)) {
      throw new Error(`Xray authentication failed: ${message}. Check XRAY_CLIENT_ID / XRAY_CLIENT_SECRET.`);
    }
    if (/\/api\/v2\/import\/execution\b/.test(message)) {
      throw new Error(
        `Xray import failed: ${message}. ` +
          `Check that project '${params.projectKey}' and Test Plan '${params.testPlanKey}' exist ` +
          "and that the Xray client has import permissions."
      );
    }
    throw error;
  }
}
