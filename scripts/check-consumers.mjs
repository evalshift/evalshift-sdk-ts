import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// Run outside the repository so self-references and local dependencies cannot mask packaging errors.
const root = mkdtempSync(join(tmpdir(), "evalshift-consumers-"));
const tsc = resolve("node_modules/typescript/bin/tsc");
const npm = process.env.npm_execpath;
if (!npm) throw new Error("Use npm run check:consumers");
try {
  const [pack] = JSON.parse(
    execFileSync(
      process.execPath,
      [npm, "pack", "--ignore-scripts", "--json", "--pack-destination", root],
      { encoding: "utf8" },
    ),
  );
  if (!pack.files.some((file) => file.path === "README.md"))
    throw new Error("Missing packaged README");
  for (const format of ["cjs", "esm"]) {
    const cwd = join(root, format);
    cpSync(join("test/consumers", format), cwd, { recursive: true });
    const run = (...args) => execFileSync(process.execPath, args, { cwd, stdio: "inherit" });
    run(
      npm,
      "install",
      "--offline",
      "--no-audit",
      "--no-fund",
      "--ignore-scripts",
      join(root, pack.filename),
    );
    run(
      tsc,
      "--module",
      "nodenext",
      "--target",
      "es2022",
      "--strict",
      "--exactOptionalPropertyTypes",
      "index.ts",
    );
    run("index.js");
    if (format === "esm") run("dual.mjs");
  }
  console.log("Packed ESM, CommonJS and dual-load consumers passed");
} finally {
  rmSync(root, { recursive: true, force: true });
}
