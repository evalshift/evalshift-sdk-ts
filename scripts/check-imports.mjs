// The import boundary (design D2). A file under src/ may import a relative path or a node:
// builtin. An entry point may also import its own peer, and nothing else may.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Entry-point directory under src/ -> the packages it alone may import. Stages 3 to 5 fill this in.
const PEERS = {};

const SPECIFIER =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\brequire\s*\(\s*|^\s*import\s+)(["'])([^"']+)\1/gm;
const problems = [];

for (const name of readdirSync("src", { recursive: true }).map(String)) {
  if (!/\.[cm]?ts$/.test(name)) continue;
  const entry = name.split(/[\\/]/)[0];
  const allowed = PEERS[entry] ?? [];
  for (const [, , specifier] of readFileSync(join("src", name), "utf8").matchAll(SPECIFIER)) {
    if (specifier.startsWith(".")) {
      if (!/\.js$/.test(specifier))
        problems.push(`src/${name}: "${specifier}" needs its .js extension`);
      continue;
    }
    if (specifier.startsWith("node:")) continue;
    const pkg = specifier.startsWith("@")
      ? specifier.split("/").slice(0, 2).join("/")
      : specifier.split("/")[0];
    if (!allowed.includes(pkg)) problems.push(`src/${name}: imports "${specifier}"`);
  }
}

if (problems.length > 0) {
  console.error(`import boundary:\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log("import boundary holds");
