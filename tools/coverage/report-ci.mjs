import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

if (process.env.GITHUB_EVENT_NAME === "pull_request") {
  const cwd = fileURLToPath(new URL("../../", import.meta.url));
  const npm = process.env.npm_execpath;
  const commands = npm
    ? [
        [npm, "--prefix", "tools/coverage", "ci", "--ignore-scripts", "--no-audit", "--no-fund"],
        ["tools/coverage/run.mjs"],
      ]
    : [];
  for (const args of commands) {
    const result = spawnSync(process.execPath, args, { cwd, stdio: "inherit", timeout: 120_000 });
    if (result.error || result.status !== 0) {
      console.warn("Coverage report unavailable; regular test results are unchanged.");
      break;
    }
  }
}
