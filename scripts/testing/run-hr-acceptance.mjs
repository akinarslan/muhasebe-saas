import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
const mode = process.argv[2];
const browserSmoke=process.argv.includes('--hr02-browser-smoke');
if(browserSmoke && mode!=='reentry02')throw Error('BROWSER_SMOKE_REENTRY_ONLY');
const runName=browserSmoke?`${mode}-browser-smoke`:mode;
if (!["acceptance", "regression", "reentry", "acceptance02", "regression02", "reentry02"].includes(mode))
  throw Error("MODE_REQUIRED");
const environment = {};
for (const key of [
  "PATH",
  "SystemRoot",
  "WINDIR",
  "COMSPEC",
  "TEMP",
  "TMP",
  "USERPROFILE",
  "APPDATA",
  "LOCALAPPDATA",
  "ProgramFiles",
  "ProgramFiles(x86)",
  "NUMBER_OF_PROCESSORS",
])
  if (process.env[key]) environment[key] = process.env[key];
environment.NEXT_TELEMETRY_DISABLED = "1";
environment.NODE_OPTIONS = `--require="${path.resolve("scripts/testing/local-network-only.cjs").replaceAll("\\", "/")}"`;
if(mode.endsWith('02'))environment.NODE_OPTIONS+=' --max-old-space-size=768';
const args = [
  "--conditions=react-server",
  "--import",
  "tsx",
  mode === "reentry02" ? "scripts/db/verify-hr02-reentry.ts" : mode === "reentry"
    ? "scripts/db/verify-hr-reentry.ts"
    : "scripts/db/verify-r2-local.ts",
  "--approve-local-fixture",
  ...(process.argv.includes('--hr02-browser')?['--hr02-browser']:[]),
  ...(browserSmoke?['--hr02-browser-smoke']:[]),
  ...(process.argv.includes('--legacy-browser')?['--browser','--hr-browser']:[]),
  ...(mode === "reentry02"?["--hr-ledger02","--hr02-development-reentry"]:mode === "acceptance02"?["--hr-ledger02",...(process.argv.includes("--smoke")?["--hr-smoke"]:[])]:mode==="regression02"?["--hr-regression","--hr-ledger02-regression"]:mode === "acceptance"
    ? ["--hr-ledger", "--browser", "--hr-browser"]
    : mode === "reentry"
      ? ["--hr-reentry"]
      : ["--hr-regression"]),
];
const outputDirectory=mode.endsWith('02')?'.data/hr-ledger02':'.data/hr-ledger01';
const log = fs.createWriteStream(`${outputDirectory}/${runName}-console.log`);
const child = spawn(process.execPath, args, {
  env: environment,
  windowsHide: true,
  stdio: ["ignore", "pipe", "pipe"],
});
for (const stream of [child.stdout, child.stderr])
  stream.on("data", (value) => log.write(value));
child.on("error", (error) => {
  console.error(error.code);
  process.exitCode = 1;
});
child.on("exit", (code, signal) => {
  const result = {
    code,
    signal,
    realEnvironmentPassed: false,
    externalNetworkBlocked: true,
  };
  fs.writeFileSync(
    `${outputDirectory}/${runName}-result.json`,
    JSON.stringify(result, null, 2),
  );
  console.log(JSON.stringify(result));
  log.end();
  process.exitCode = code ?? 1;
});
