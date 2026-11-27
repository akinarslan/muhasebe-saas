import assert from "node:assert/strict";
import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";

// Only the explicit HR acceptance commands may choose a new disposable workspace.
// Production code never imports this helper. No URLs, credentials or existing data are moved.
export function hrLocalWorkspace(required = false) {
  const config = resolve(".data/hr-ledger01/local-workspace.json");
  if (!existsSync(config)) {
    assert.ok(!required, "HR_LOCAL_WORKSPACE_REQUIRED");
    return null;
  }
  const read = (p: string) =>
    JSON.parse(readFileSync(p, "utf8").replace(/^\uFEFF/, ""));
  const m: unknown = read(config);
  assert.ok(
    m &&
      typeof m === "object" &&
      "directory" in m &&
      "sourceRoot" in m &&
      "purpose" in m,
  );
  assert.equal(m.sourceRoot, process.cwd());
  assert.equal(m.purpose, "HR_LEDGER01_DISPOSABLE_ONLY");
  assert.equal(typeof m.directory, "string");
  const directory = resolve(m.directory as string);
  assert.match(
    directory,
    /^[A-Za-z]:\\PUSULA-Local-Tests\\HR_LEDGER01_[a-zA-Z0-9_]+$/,
  );
  assert.equal(realpathSync(directory), directory);
  assert.equal(lstatSync(directory).isSymbolicLink(), false);
  assert.deepEqual(read(join(directory, "hr-ledger01-workspace.json")), m);
  return directory;
}
export function localR2Workspace() {
  const hr = process.argv.some((a) =>
    ["--hr-ledger", "--hr-regression", "--hr-reentry", "--hr-ledger02"].includes(a),
  );
  return hr ? (hrLocalWorkspace(true) as string) : process.cwd();
}
