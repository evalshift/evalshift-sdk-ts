// Every family in the vendored manifest has a test file that runs it, or is named in
// test/conformance/pending.json. `--none-pending` also fails while that list is not empty.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const DIR = join("test", "conformance");
const families = JSON.parse(readFileSync(join("conformance", "manifest.json"), "utf8")).families;
const pending = JSON.parse(readFileSync(join(DIR, "pending.json"), "utf8"));
const problems = [];

for (const family of families) {
  const file = join(DIR, `${family}.test.ts`);
  const runs = existsSync(file) && readFileSync(file, "utf8").includes(`runFamily("${family}"`);
  if (runs && pending.includes(family))
    problems.push(`${family}: has a test, remove it from pending.json`);
  if (!runs && !pending.includes(family))
    problems.push(`${family}: no ${file} that calls runFamily("${family}", ...)`);
}
for (const name of pending) {
  if (!families.includes(name)) problems.push(`pending.json names ${name}, which is not a family`);
}
for (const name of readdirSync(join("conformance", "fixtures"))) {
  if (!families.includes(name.replace(/\.json$/, "")))
    problems.push(`fixtures/${name} is not in the manifest`);
}
if (process.argv.includes("--none-pending") && pending.length > 0) {
  problems.push(`still pending: ${pending.join(", ")}`);
}

if (problems.length > 0) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(
  `${families.length - pending.length} of ${families.length} families run; ${pending.length} pending`,
);
