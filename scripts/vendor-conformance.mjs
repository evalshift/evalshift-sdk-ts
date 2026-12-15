// The vendored copy of the Python SDK's conformance export.
//
//   node scripts/vendor-conformance.mjs --from ../evalshift-sdk          copy it and record its commit
//   node scripts/vendor-conformance.mjs --check                          fail if conformance/ was edited
//   node scripts/vendor-conformance.mjs --check --from ../evalshift-sdk  fail if that checkout has moved on
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cpSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TARGET = "conformance";
const SOURCE_FILE = join(TARGET, "SOURCE.json");

function hashes(dir) {
  const out = {};
  for (const name of readdirSync(dir, { recursive: true }).map(String).sort()) {
    const path = join(dir, name);
    if (name === "SOURCE.json" || !/\.(json|md)$/.test(name)) continue;
    out[name.split("\\").join("/")] = createHash("sha256").update(readFileSync(path)).digest("hex");
  }
  return out;
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

const args = process.argv.slice(2);
const check = args.includes("--check");
const from = args.includes("--from") ? args[args.indexOf("--from") + 1] : undefined;
const upstream = from === undefined ? undefined : join(from, "conformance");
if (upstream !== undefined && !existsSync(join(upstream, "manifest.json"))) {
  fail(`${upstream} has no manifest.json: is ${from} an evalshift-sdk checkout?`);
}

if (check) {
  const recorded = JSON.parse(readFileSync(SOURCE_FILE, "utf8"));
  const want = upstream === undefined ? recorded.files : hashes(upstream);
  const got = hashes(TARGET);
  const names = [...new Set([...Object.keys(want), ...Object.keys(got)])].sort();
  const differing = names.filter((name) => want[name] !== got[name]);
  if (differing.length > 0) {
    const against = upstream === undefined ? SOURCE_FILE : upstream;
    fail(`conformance/ differs from ${against}:\n  ${differing.join("\n  ")}`);
  }
  console.log(`conformance/ matches ${upstream ?? SOURCE_FILE} (${names.length} files)`);
} else {
  if (upstream === undefined)
    fail("usage: vendor-conformance.mjs [--check] [--from <evalshift-sdk checkout>]");
  const git = (...argv) => execFileSync("git", ["-C", from, ...argv], { encoding: "utf8" }).trim();
  if (git("status", "--porcelain", "--", "conformance") !== "") {
    fail(`${upstream} has uncommitted changes; vendor from a commit`);
  }
  rmSync(TARGET, { recursive: true, force: true });
  cpSync(upstream, TARGET, { recursive: true });
  const manifest = JSON.parse(readFileSync(join(TARGET, "manifest.json"), "utf8"));
  const source = {
    repository: "evalshift/evalshift-sdk",
    commit: git("rev-parse", "HEAD"),
    sdk_version: manifest.sdk_version,
    files: hashes(TARGET),
  };
  writeFileSync(SOURCE_FILE, `${JSON.stringify(source, null, 2)}\n`);
  console.log(`vendored ${Object.keys(source.files).length} files from ${source.commit}`);
}
