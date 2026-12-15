import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SCHEMA_VERSION } from "evalshift-sdk";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));

const read = (path) => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
const guide = read("DOCS.md");
const reference = `# EvalShift SDK for TypeScript

Package: evalshift-sdk (npm) | version: ${pkg.version} | schema: ${SCHEMA_VERSION}

${guide}
${read("docs/DECISIONS.md")}`;
if (process.argv.includes("--write")) writeFileSync("llms-full.txt", reference);
const full = read("llms-full.txt");
assert.equal(/\bversion: (\S+)/.exec(full.split("\n").slice(0, 8).join("\n"))?.[1], pkg.version);
assert.ok(full === reference, "Run npm run docs:sync after editing the reference or version");

function targets(text) {
  const prose = text.replace(/^```[\s\S]*?^```/gm, "");
  return [
    /\]\(\s*<?([^)\s>]+)/g,
    /^\s*\[[^\]]+\]:\s*<?([^\s>]+)/gm,
    /(?:href|src)\s*=\s*["']([^"']+)["']/gi,
  ].flatMap((pattern) => Array.from(prose.matchAll(pattern), (m) => m[1]));
}
assert.deepEqual(targets('[a](one) ![b](two)\n[c]: <three>\n<a href="four"><img src="five">'), [
  "one",
  "two",
  "three",
  "four",
  "five",
]);
const readme = read("README.md");
const links = targets(readme);
assert.ok(links.length);
for (const link of links) assert.match(link, /^(https?:|mailto:|#)/);
mkdirSync(".build", { recursive: true });
const tmp = mkdtempSync(".build/docs-");
try {
  const files = [];
  for (const [name, text] of [
    ["README", readme],
    ["DOCS", guide],
  ]) {
    const blocks = Array.from(text.matchAll(/^```(?:ts|typescript)[ \t]*\n([\s\S]*?)^```/gm));
    assert.ok(blocks.length, `No TypeScript samples in ${name}`);
    for (const [i, block] of blocks.entries()) {
      const file = join(tmp, `${name}-${i + 1}.mts`);
      writeFileSync(file, block[1]);
      files.push(file);
    }
  }
  execFileSync(
    process.execPath,
    [
      "node_modules/typescript/bin/tsc",
      "--ignoreConfig",
      "--noEmit",
      "--strict",
      "--exactOptionalPropertyTypes",
      "--module",
      "nodenext",
      "--target",
      "es2022",
      ...files,
    ],
    { stdio: "inherit" },
  );
  console.log(`Checked ${files.length} TypeScript samples, README links and reference version`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
