// Compile the sources and tests, then run every compiled *.test.js with node:test.
// The test files are listed here because Node 20 does not expand globs for --test.
import { spawnSync } from "node:child_process";
import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";

const run = (command, args) => spawnSync(command, args, { stdio: "inherit" }).status ?? 1;

rmSync(".build", { recursive: true, force: true });
const compiled = run(process.execPath, ["node_modules/typescript/bin/tsc", "-p", "tsconfig.json"]);
if (compiled !== 0) process.exit(compiled);

const files = readdirSync(join(".build", "test"), { recursive: true })
  .filter((name) => name.endsWith(".test.js"))
  .map((name) => join(".build", "test", name))
  .sort();
if (files.length === 0) {
  console.error("no test files were compiled");
  process.exit(1);
}
process.exit(run(process.execPath, ["--test", ...process.argv.slice(2), ...files]));
